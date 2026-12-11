#!/usr/bin/env node
// innocrafted-render: turn any innocrafted codes design into a video on your own machine.
//
//   npx innocrafted-render ./pocket-breaker                     → renders/pocket-breaker-two-brick-gate.mp4
//   npx innocrafted-render ./woodcut-worlds night-train --seconds 12
//   npx innocrafted-render ./impossible-instruments moth-orrery --size 1080x1920 --fps 60
//   npx innocrafted-render ./maths-in-motion fibonacci-spiral   → runs the design's own Python renderer
//   npx innocrafted-render ./pencil-films --list                → the examples you can render
//
// Browser designs (canvas, WebGL, three.js) are opened in Chrome on a stepped clock: the page only moves
// when the renderer says so, so every frame is exact however slow your machine is. Python designs are
// rendered by the command in their skill.json. Needs Node 20+, FFmpeg, and Google Chrome (or Chromium).
// SPDX-License-Identifier: MIT · © 2026 innoCrafted / Augustbuilds
import { spawn, spawnSync } from 'node:child_process';
import { createReadStream, existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { basename, dirname, extname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';

const { values: opt, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    seconds: { type: 'string' },
    fps: { type: 'string', default: '30' },
    size: { type: 'string' },
    out: { type: 'string' },
    warmup: { type: 'string', default: '1' },
    chrome: { type: 'string' },
    selector: { type: 'string', default: 'canvas' },
    list: { type: 'boolean', default: false },
    help: { type: 'boolean', short: 'h', default: false },
  },
});

const HELP = `innocrafted-render <design folder> [example] [options]

  --list            show the examples this design has, and how each renders
  --seconds N       length of the video (browser designs; default 12)
  --fps N           frames per second (default 30)
  --size WxH        output size (default: the design's own shape, 1080 on the short side)
  --out FILE        where to write the video (default renders/<design>-<example>.mp4)
  --warmup N        seconds the design runs before recording starts (default 1)
  --chrome PATH     use this Chrome or Chromium instead of finding one
  --selector CSS    which element to record (default: the largest canvas)`;

if (opt.help || !positionals.length) { console.log(HELP); process.exit(positionals.length ? 0 : 1); }

const folder = resolve(positionals[0]);
const skillFile = join(folder, 'skill.json');
if (!existsSync(skillFile)) fail(`No skill.json in ${folder}. Point me at a design folder, such as a clone of github.com/Augustbuilds/pocket-breaker.`);
const skill = JSON.parse(readFileSync(skillFile, 'utf8'));
const examples = skill.examples || [];

if (opt.list) {
  console.log(`${skill.title} — ${examples.length} example${examples.length === 1 ? '' : 's'}\n`);
  for (const ex of examples) console.log(`  ${ex.id.padEnd(22)} ${ex.render ? `runs: ${ex.render.run}` : 'browser capture'}`);
  process.exit(0);
}

const exampleId = positionals[1] || skill.cover?.example || examples[0]?.id;
const example = examples.find((e) => e.id === exampleId) || fail(`Unknown example "${exampleId}". Try --list.`);

// ---- Python (or any command-line) designs: run their own renderer ----------------------------------------
if (example.render) {
  const cwd = join(folder, example.render.cwd || '.');
  console.log(`${skill.title} · ${example.id}\n  in ${cwd}\n  $ ${example.render.run}\n`);
  const run = spawnSync(example.render.run, { cwd, shell: true, stdio: 'inherit' });
  if (run.status !== 0) fail(`The renderer stopped (exit ${run.status}). Check the design's README for what it needs installed.`);
  console.log(`\nDone. ${example.render.output ? `The video is at ${join(cwd, example.render.output)}` : 'See the design README for where the video was written.'}`);
  process.exit(0);
}

// ---- Browser designs ------------------------------------------------------------------------------------
if (!skill.play) fail(`${skill.title} has no playable page and no render command for "${example.id}".`);
if (spawnSync('ffmpeg', ['-version']).error) fail('FFmpeg was not found. Install it (macOS: brew install ffmpeg · Windows: winget install ffmpeg · Linux: apt install ffmpeg).');

const fps = Number(opt.fps);
const seconds = Number(opt.seconds || 12);
const [aw, ah] = skill.aspect || [9, 16];
const size = opt.size ? parseSize(opt.size) : aw >= ah ? [even(1080 * aw / ah), 1080] : [1080, even(1080 * ah / aw)];
const out = resolve(opt.out || join('renders', `${skill.id}-${example.id}.mp4`));
mkdirSync(dirname(out), { recursive: true });

const { root, entry } = prepare(skill);
const server = await serveStatic(root);
const url = `${server.url}/${entry}${example.play || ''}`;
console.log(`${skill.title} · ${example.id}\n  ${url}\n  ${size[0]}×${size[1]} · ${fps} fps · ${seconds} s → ${out}`);

const browser = await launchChrome();
try {
  // A first visit finds the element to record; the second sets the pixel density so it records sharp.
  let page = await openPage(browser, size, 1);
  const first = await target(page);
  const scale = Math.min(3, Math.max(1, Math.ceil(Math.max(size[0] / first.width, size[1] / first.height) - 0.05)));
  if (scale > 1) { await page.context().close(); page = await openPage(browser, size, scale); }
  await step(page, Number(opt.warmup) * 1000, fps, true);
  const clip = await target(page);

  const frames = Math.round(seconds * fps);
  const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'png', '-i', '-',
    '-vf', `scale=${size[0]}:${size[1]}:force_original_aspect_ratio=decrease:flags=lanczos,pad=${size[0]}:${size[1]}:(ow-iw)/2:(oh-ih)/2,format=yuv420p`,
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-movflags', '+faststart', out], { stdio: ['pipe', 'inherit', 'inherit'] });
  const started = Date.now();
  for (let i = 0; i < frames; i++) {
    await page.evaluate((ms) => window.__icAdvance(ms), 1000 / fps);
    const png = await page.screenshot({ clip, type: 'png', animations: 'allow', caret: 'initial' });
    if (!ff.stdin.write(png)) await new Promise((r) => ff.stdin.once('drain', r));
    if (i % fps === 0) process.stdout.write(`\r  frame ${i + 1}/${frames}`);
  }
  ff.stdin.end();
  const code = await new Promise((r) => ff.on('close', r));
  if (code) fail('FFmpeg could not write the video.');
  console.log(`\r  ${frames} frames in ${((Date.now() - started) / 1000).toFixed(0)} s.\nDone: ${out}`);
} finally {
  await browser.close();
  server.close();
}

// ---- helpers ----------------------------------------------------------------------------------------------
function prepare(s) {
  if (s.play === 'engine') {
    // Woodcut-style engines: build the single-file gallery first (no dependencies needed).
    const build = spawnSync(process.execPath, [join(folder, 'engine/tools/build.mjs')], { cwd: join(folder, 'engine'), stdio: 'inherit' });
    if (build.status !== 0) fail('The engine build failed.');
    return { root: join(folder, 'engine/dist'), entry: 'index.html' };
  }
  if (typeof s.play === 'string') return { root: folder, entry: s.play };
  const dir = join(folder, s.play.dir);
  if (s.play.build) {
    const built = join(dir, s.play.output, 'index.html');
    if (!existsSync(built)) {
      console.log(`  building ${basename(folder)} once: ${s.play.build}`);
      const b = spawnSync(s.play.build, { cwd: dir, shell: true, stdio: 'inherit' });
      if (b.status !== 0) fail('The build failed. See the design README.');
    }
    return { root: join(dir, s.play.output), entry: 'index.html' };
  }
  return { root: dir, entry: 'index.html' };
}

async function launchChrome() {
  let chromium;
  try { ({ chromium } = await import('playwright-core')); } catch { fail('Run "npm install" in this folder first.'); }
  const args = ['--ignore-gpu-blocklist', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required', '--mute-audio'];
  const tries = [
    opt.chrome || process.env.CHROME_PATH ? { executablePath: opt.chrome || process.env.CHROME_PATH } : null,
    { channel: 'chrome' },
    { channel: 'msedge' },
    {},
  ].filter(Boolean);
  for (const t of tries) {
    try { return await chromium.launch({ ...t, args }); } catch { /* try the next one */ }
  }
  fail('No Chrome found. Install Google Chrome, or run "npx playwright install chromium", or pass --chrome /path/to/chrome.');
}

async function openPage(browser, [w, h], scale) {
  const context = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: scale });
  // The stepped clock: requestAnimationFrame, performance.now and Date.now only move when we advance them.
  await context.addInitScript(() => {
    let now = 0;
    const epoch = Date.now();
    let queue = [];
    window.requestAnimationFrame = (cb) => { queue.push(cb); return queue.length; };
    window.cancelAnimationFrame = () => {};
    performance.now = () => now;
    Date.now = () => epoch + now;
    window.__icAdvance = (ms) => {
      now += ms;
      const due = queue;
      queue = [];
      for (const cb of due) { try { cb(now); } catch (e) { console.error(e); } }
    };
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(url, { waitUntil: 'load' });
  await step(page, 300, fps, true);
  if (errors.length) console.warn(`  page warnings: ${errors.slice(0, 3).join(' | ')}`);
  return page;
}

// Advance the clock while letting real time pass, so workers, images and shaders can finish loading.
async function step(page, ms, rate, realtime) {
  const dt = 1000 / rate;
  for (let t = 0; t < ms; t += dt) {
    await page.evaluate((d) => window.__icAdvance(d), dt);
    if (realtime) await page.waitForTimeout(dt);
  }
}

async function target(page) {
  const box = await page.evaluate((selector) => {
    const all = [...document.querySelectorAll(selector)].map((el) => el.getBoundingClientRect()).filter((r) => r.width > 40 && r.height > 40);
    if (!all.length) return null;
    const r = all.sort((a, b) => b.width * b.height - a.width * a.height)[0];
    return { x: Math.max(0, r.left), y: Math.max(0, r.top), width: Math.min(r.width, innerWidth - Math.max(0, r.left)), height: Math.min(r.height, innerHeight - Math.max(0, r.top)) };
  }, opt.selector);
  if (!box) fail(`Nothing matching "${opt.selector}" to record. Pass --selector.`);
  return box;
}

function serveStatic(dir) {
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml',
    '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.glb': 'model/gltf-binary', '.hdr': 'application/octet-stream', '.wasm': 'application/wasm',
    '.mp3': 'audio/mpeg', '.mp4': 'video/mp4', '.ktx2': 'image/ktx2', '.bin': 'application/octet-stream', '.glsl': 'text/plain' };
  const server = createServer((req, res) => {
    let path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    let file = join(dir, path);
    if (!file.startsWith(dir)) { res.writeHead(403).end(); return; }
    if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
    if (!existsSync(file)) { res.writeHead(404).end(); return; }
    res.writeHead(200, { 'Content-Type': types[extname(file)] || 'application/octet-stream' });
    createReadStream(file).pipe(res);
  });
  return new Promise((r) => server.listen(0, '127.0.0.1', () => r(Object.assign(server, { url: `http://127.0.0.1:${server.address().port}` }))));
}

function parseSize(v) {
  const m = /^(\d+)x(\d+)$/.exec(v || '');
  if (!m) fail(`--size must look like 1080x1920, got "${v}"`);
  return [Math.round(+m[1] / 2) * 2, Math.round(+m[2] / 2) * 2];
}
function even(n) { return Math.round(n / 8) * 8; } // codec-friendly: a multiple of 8
function fail(message) { console.error(`\n✗ ${message}`); process.exit(1); }
