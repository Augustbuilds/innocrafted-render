# innocrafted-render

**Render any [innocrafted codes](https://codes.innocrafted.com) design to video on your own machine.**

Every design by innocrafted codes is code: a canvas page, a WebGL shader, a three.js game or a Python film. This tool
turns any of them into an MP4 you can post, edit or loop, frame-exact and at the size you choose.

```bash
npx innocrafted-render ./pocket-breaker solid-walls
# → renders/pocket-breaker-solid-walls.mp4  (1080 × 1920, 30 fps, 12 s)
```

## How it works

- **Browser designs** (canvas, WebGL, three.js) open in Chrome on a *stepped clock*. The page only moves when the
  renderer says so, so every frame is captured exactly, even on a slow machine. The frames go straight into FFmpeg.
- **Python designs** have their own renderer. The tool runs the command listed in the design's `skill.json` and tells
  you where the video landed.

| Design | Repository | How it renders |
|---|---|---|
| Woodcut Worlds | [woodcut-worlds](https://github.com/Augustbuilds/woodcut-worlds) | Browser (WebGL2) |
| Impossible Instruments | [impossible-instruments](https://github.com/Augustbuilds/impossible-instruments) | Browser (canvas) |
| Pocket Breaker | [pocket-breaker](https://github.com/Augustbuilds/pocket-breaker) | Browser (canvas) |
| Skyfire | [skyfire](https://github.com/Augustbuilds/skyfire) | Browser (three.js, built once with Vite) |
| Skyfire: Afterglow | [skyfire-afterglow](https://github.com/Augustbuilds/skyfire-afterglow) | Browser (three.js) |
| Pencil Films | [pencil-films](https://github.com/Augustbuilds/pencil-films) | Python (OpenCV) |
| Maths in Motion | [maths-in-motion](https://github.com/Augustbuilds/maths-in-motion) | Python (Manim) |
| Stickman Faces | [stickman-faces](https://github.com/Augustbuilds/stickman-faces) | Python (Skia) |
| Lamplight | [lamplight](https://github.com/Augustbuilds/lamplight) | A website template, so there's nothing to render |

## What you need

**For every design**

| Tool | Version | Install |
|---|---|---|
| Node.js | 20 or newer | [nodejs.org](https://nodejs.org) |
| FFmpeg | any recent | macOS `brew install ffmpeg` · Windows `winget install ffmpeg` · Linux `sudo apt install ffmpeg` |
| Google Chrome | any recent | Already installed on most machines. No Chrome? Run `npx playwright install chromium` |

**For the Python designs**

| Design | Also needs |
|---|---|
| Pencil Films | Python 3.10+, `pip install numpy scipy opencv-python pillow` |
| Maths in Motion | Python 3.10+, [Manim Community](https://docs.manim.community/en/stable/installation.html) with LaTeX, and the Poppins font |
| Stickman Faces | Python 3.11+, `pip install -r engine/requirements.txt` in the design |

**Hardware.** Any laptop from the last five years renders the 2D designs. The 3D designs (Skyfire, Woodcut Worlds at 4K) want a
real graphics chip: Apple M-series, or a recent NVIDIA, AMD or Intel GPU. Without one, Chrome falls back to software
rendering, which works but is many times slower. A 12-second 1080 × 1920 clip of a 2D design takes about a minute.

## Use it

```bash
git clone https://github.com/Augustbuilds/innocrafted-render.git
cd innocrafted-render && npm install

git clone https://github.com/Augustbuilds/woodcut-worlds.git ../woodcut-worlds
node render.mjs ../woodcut-worlds --list                   # the examples you can render
node render.mjs ../woodcut-worlds night-train --seconds 12 # a 12-second loop
node render.mjs ../woodcut-worlds deep-bell --size 2160x3840 --fps 60 --out deep-bell-4k.mp4
```

| Option | Meaning | Default |
|---|---|---|
| `--list` | Show a design's examples and how each renders | |
| `--seconds N` | Video length | 12 |
| `--fps N` | Frames per second | 30 |
| `--size WxH` | Output size | The design's shape, 1080 on the short side |
| `--out FILE` | Where to write | `renders/<design>-<example>.mp4` |
| `--warmup N` | Seconds the design runs before recording | 1 |
| `--chrome PATH` | A specific Chrome or Chromium | Finds one |
| `--selector CSS` | The element to record | The largest canvas |

## No setup? Let your AI agent render it

If you use an AI agent that can run code in the cloud — Claude, ChatGPT with Codex, Gemini, or your company's own
agent — it can do all of this for you. Paste:

> Clone https://github.com/Augustbuilds/innocrafted-render and https://github.com/Augustbuilds/pocket-breaker. Install
> Node 20, FFmpeg and Chromium if they're missing, run `npm install` in innocrafted-render, then
> `node render.mjs ../pocket-breaker solid-walls --seconds 12`, and send me the MP4.

Swap in any design and example. Cloud machines usually have no graphics chip, so expect 3D designs to render slowly there.

## Troubleshooting

- **"No Chrome found"**: install Google Chrome, or run `npx playwright install chromium`, or pass `--chrome /path/to/chrome`.
- **"FFmpeg was not found"**: install it (see above) and open a new terminal.
- **A blank or frozen video**: raise `--warmup` so the design finishes loading before recording starts. 3D designs may need 3–5 seconds.
- **A Python design fails**: its README lists exactly what it needs. Run the command `--list` shows by hand to see the full error.

## Licence

MIT. Each design keeps its own licence and asset credits; see its repository.
