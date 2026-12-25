# Pollution cleanup (working title)

A first-person incremental game about sweeping up a polluted landscape and
restoring it. Plain ES modules and raw WebGL2: no libraries, no build step.

## Run

```bash
python3 -m http.server 8123
```

Then open http://localhost:8123/ in Chrome.

## Test

```bash
node --test tools/
```

## Layout

- `index.html` — the page and HUD markup
- `src/` — the game (`sim.js` is the simulation, `parts/` the scene parts, `audio/` the synthesised sound)
- `tools/` — tests, screenshot runner, benchmarks
- `archive/` — a copy of the source from before the performance pass
- `shots/` — screenshots (not in git)
