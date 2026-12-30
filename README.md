# Pollution cleanup (working title)

A first-person incremental game about sweeping up a polluted landscape and
restoring it. Plain ES modules and raw WebGL2: no libraries, no build step.

## Run

```bash
python3 tools/serve.py
```

Then open http://localhost:8123/ in Chrome.

Three games share the code, picked by the address:

- `/` — the clearings: four outdoor levels in a chain
- `/?tower` — the pyramid: indoor floors, top down. Floor n has n × n rooms round a lift
  shaft; a floor's lift opens when nine tenths of its litter is swept (`LIFT_SHARE` in
  `src/sim.js`). Finishing the top floor lets the player carry the collector (`E`). It has
  its own save.
  Nearly everything is told and done in the room itself, not on the HUD (which keeps only
  scrap, organic matter, the oxygen bank, oxygen and health, and for a couple of seconds
  after sweeping the share of the room that is left):
  - a plant shelf on a wall of every room with three pots: look at an empty one and click
    to plant it (10 scrap and 50 organic matter, a fixed price). Each plant makes 1 oxygen/s,
    which eats its room's pollution, then the next room's, then fills the oxygen bank. The
    screen above the shelf shows the room's smog, and once it is gone the oxygen made per second;
  - a sign over every doorway with the litter left in the room it looks into;
  - a board over each of the lift's doors with how much is swept of what the lift asks for;
  - the broom's bench and the console beside the oxygen unit: look at a button and click to
    buy that upgrade (40 scrap, then 20 more each level, small steps; boots from the second
    floor down);
  - a chute in the middle of every outside wall, a tenth of the wall wide: click beside one
    to open it for 6 scrap, and from then on it pulls in and swallows litter within 120 cm
    (`SLIT` in `src/sim.js`). The collector stands beside the lift.
  Where these hang and how big they are is `FIT` in `src/building.js`; `view.aim` in
  `src/sim.js` is what a click would work.
  The smog is pollution, a number per room that sweeping does not change. The player
  breathes from a tank (60, −1/s in foul air) refilled at the oxygen unit on the wall
  (+20/s); an empty tank drains health, and at none they black out, wake at the unit and
  lose a fifth of their scrap. As the tank empties the screen edges mist over, and pulse
  red below a quarter of a tank. Every piece is worth 1; the top floor has exactly 100 scrap
  and 100 organic, enough to cover the floor (`scrap` / `organic` per room in `src/levels.js`).
  The camera is low here (90 cm, `src/layout.js`; a slider on the pause screen changes it),
  the broom is pushed right at the feet, the litter is twice the usual size and starts at
  least 30 cm from walls.
  All the numbers are `AIR` in `src/sim.js` and `pollution` / `charger` / `bench` in `src/levels.js`.
- `/?level=5` — the office: an earlier indoor experiment with potted plants

The start screen says only how to move and sweep; `Esc` pauses (nothing moves) and shows the
full list of controls and the settings. In the clearings and the office `Tab` opens the
upgrades menu. Add `&run` to the address to keep the game going without the mouse caught
(for driving the page from a script). Levels are data in `src/levels.js`; indoor floor plans are
worked out from that data in `src/building.js`.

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
