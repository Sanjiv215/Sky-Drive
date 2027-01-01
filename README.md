# Sky Drive · V1.0.0

An original offline cinematic arcade flight game. Pilot a fictional aerial craft through four scenic worlds and six luminous route gates per expedition. No weapons, targeting, real aircraft systems or multiplayer. No dependency installation, account, downloaded asset, music, or online service.

## Play

Open **index.html** in a browser with WebGL2. All scripts are local. If local file restrictions interfere, use:

~~~sh
python3 -m http.server 8787 --bind 127.0.0.1
~~~

Open http://127.0.0.1:8787/ and select a route. Your most recently selected route is remembered locally, alongside graphics and camera preferences. When your system requests reduced motion, the menu’s scenic preview stays still; explicit flight remains fully playable. The fallback local server is optional and must stay local.

Controls: W/S or Up/Down to pitch; A/D or Left/Right to turn and bank; R/F or +/- to adjust thrust; Shift or Space to boost; C cycles cinematic chase, wide chase and nose camera; Escape pauses. Touch buttons support pitch, turn, boost and pause. Supported controllers use the left stick, A for boost, triggers for throttle. A physical controller has not yet been tested. Flight assist recovers from terrain contact or reaching the world boundary, deducts some points, and preserves cleared gates.

## Worlds

- Crimson Divide: seeded fractal sandstone canyon and rock strata.
- Cerulean Passage: rugged forested coast, sea stacks and blended 30-component wave spectrum.
- Thunder Crown: snowy ridge, high cloud density and an elevated fly-through route.
- Lumen District: generated building blocks, shaded window interiors, roads and animated traffic around a river.

## Renderer

Original WebGL 2 code: detailed fictional procedural jet geometry; GGX-inspired metal/paint roughness lighting and glass-like canopy; fBm terrain, forest geometry, emissive window interiors; ocean displacement via thirty wave components and screen-space raymarch reflection with sky fallback. Full-screen depth-bounded cloud integration creates volumetric fly-through storm volumes, with directional light/procedural lighting, screen-space god-ray approximation and horizontal bright-light streaks; jet vapor shell is ray-marched in a bounded cone. Point-sprite smoke and glow particles trail the virtual craft. Effects are deliberately visual approximations, not a full physically accurate atmospheric or aircraft simulation.

Low Medium High trade off internal resolution, terrain subdivision, procedural forest density, cloud samples and reflection steps. High is more expensive. The game can recover from a lost WebGL context; it pauses until the player resumes. The quality pass adds corridor-weighted terrain sampling, distance-graded trees, refined surface normals/material detail, perspective-style recessed city window shading and improved ocean wave sampling/SSR.

## Local verification

~~~sh
node tests.cjs
~~~

The deterministic tests cover route progression, controls, bounded and forgiving physics, timer/pause behavior, reset, all four procedural worlds, geometry, and 30-component wave spectrum. No external assets are copied and all geometry, shaders and colors are authored in the source.

V1.0.0 is a playable source release. No game-portal integration or hosted deployment. Visual quality remains a stylized original procedural approximation, not photorealism. A short native Apple M4 headless Chromium benchmark verified all 12 world-by-preset combinations; real mobile/controller, longer thermal performance and user visual acceptance remain to be tested. The prior three-second sampling window measured 59.9–60.0 FPS on an Apple M4 native adapter across four worlds and three quality presets. Those short samples do not establish sustained performance. Browser QA also covered keyboard and emulated touch controls, pause and camera switching, and forced WebGL context recovery, without console/page errors or external HTTP(S) requests.

Optional browser QA uses an already installed Playwright and Chromium. Run from this directory; generated screenshots and performance logs are ignored:

~~~sh
SKY_NATIVE=1 PLAYWRIGHT_MODULE=/path/to/playwright CHROMIUM_EXECUTABLE=/path/to/chromium node browser-qa.cjs
mkdir -p qa-native
PLAYWRIGHT_MODULE=/path/to/playwright CHROMIUM_EXECUTABLE=/path/to/chromium node benchmark-native.cjs
~~~

## Sky League — aerial racing prototype
Open **race/index.html**, or use the Sky League link on the original scenic menu. This independent offline Canvas game keeps the Flight Atlas expedition and its original mechanics intact. Two laps around Cinnabar Circuit, five fictional pilots, four automatic sectors per lap, dynamic position, lap timing, overtakes, and a device-local best time. Follow the gold line with A/D or Left/Right for better speed, and use Shift or Space for short boosts. Staying close behind a rival increases reserve recovery. The small-screen left/right/boost buttons support held and simultaneous control. Escape or Pause freezes time and input; leaving the browser tab pauses the race. No obstacles, collisions, weapons, real-world flight controls or network services. Rivals use deterministic simplified arcade steering, not multiplayer. Artwork is original stylized 2.5D Canvas; no external assets or music.

`node race/tests.cjs` verifies laps, position, reserve, drafting, bounds, deterministic timing, and that strategic steering/boost beats idle play. Open on desktop or touch browser to try the separate mode.

## Copyright

Copyright © 2027 Sanjiv Prasad. All rights reserved. See [COPYRIGHT.md](COPYRIGHT.md) for permitted personal gameplay and applicable exceptions.
