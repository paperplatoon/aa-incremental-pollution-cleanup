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
- `/?tower` — the pyramid: five indoor floors, top down (levels 6 to 10). Each is a few rooms
  round a lift shaft: one, then 2 × 2 alike, then rooms of different sizes, larger on the
  whole the further down (`cols` and `rows` in `src/levels.js` are their widths and depths,
  `coreAt` the crossing of walls the shaft stands on). A floor holds at most about 3,000
  pieces, 12 to 13 per m² of free floor. A floor's lift opens when nine tenths of its litter is swept (`LIFT_SHARE` in
  `src/sim.js`). There is no collector here (`noCollector` in `src/levels.js`): what is
  swept goes down the chutes in the walls. The floor starts nearly covered in litter of four
  round kinds (paper wads, crushed cans, rotten oranges, rotten apples), all close to one
  size; `&fill=2&size=2.6&fresh=1` in the address tries other amounts and sizes. It has its
  own save, in its own slot (`TOWER_SLOT` in `src/save.js`). The slot carries the pyramid's
  generation: a save of an earlier pyramid is left where it is and not read, so whoever
  played that one starts this one from the top.
  Nearly everything is told and done in the room itself, not on the HUD (which keeps only
  scrap, organic matter, the oxygen bank, oxygen and health, and for a couple of seconds
  after sweeping the share of the room that is left):
  - a supply closet on every floor (`closet` in `src/levels.js`): a small room with sliding
    doors that open as the player comes near. The oxygen unit, the broom's bench and a plant
    shelf are inside. Its air is clean, the tank fills anywhere in it, and a sill keeps the
    litter out. The loop: sweep until the tank runs low, come back to fill it, and spend;
  - the pollution station: a plant shelf with room for three pots, in the closet (from the
    second floor down the other rooms have one each on a wall). Its menu sells potted plants
    (25 scrap and 125 organic matter, a fixed price); a bought plant stands on the shelf. Each plant makes 1 oxygen/s,
    which eats its room's pollution, then the next room's, then fills the oxygen bank. The
    screen above the shelf shows the room's smog, and once it is gone the oxygen made per second;
  - lockers and notice boards (`lockers` and `boards` in `src/levels.js`, sizes in `FIT` in
    `src/building.js`): every locker holds a document of the pyramid's story and a small reward
    (`src/lore.js`). The player's own, in the first closet, has no lock; the others want a
    three-digit code on a keypad (`tryLocker` in `src/sim.js`). The code is on a note under the
    soot of a notice board in another room. Soot ivy, planted there for 40 organic matter, eats
    the soot, but grows only while its room has no pollution: 20 s of clean air and the note can
    be read. The code may be entered without having read it. Documents found are kept in the
    save (`papers`) and can be read again on the pause screen, under Papers;
  - a sign over every doorway with the litter left in the room it looks into;
  - a board over each of the lift's doors with how much is swept of what the lift asks for.
    The page says nothing about a locked lift; when it unlocks a note says so once, and
    beside the open lift a prompt offers G;
  - the workbench (broom) and the upgrades console beside the oxygen unit, and the pollution
    station above: each is one thing to click. Click one, or press E beside
    it, and its menu opens on the page (`#station` in `index.html`, drawn by `src/hud.js`):
    a card per upgrade with a picture, a line on what it does, a pip per level and the
    price (100 scrap, then 50 more each level; eight levels of each, `MAX_LEVEL` in
    `src/sim.js`; boots from the second floor down). E, Esc or a click outside closes it;
  - a chute in the middle of every outside wall, a tenth of the wall wide (the player's word
    for it is "vent"): click beside one
    to open it for 15 scrap, and from then on it pulls in and swallows litter within 120 cm
    (`SLIT` in `src/sim.js`). One stands open on the top floor from the start, with no litter
    within its reach, so nothing moves until the player does; the first on any floor is free.
    The workbench's Vents tab betters all of them at once, on every floor, for scrap at the
    broom's prices (`VENT`, `VENT_ITEMS`). "Wider vents" adds an eighth of the first width
    a level: twice as wide at level 8, as far as the wall lets it. The plan works out how
    much wall every slot can take on either side (`room` on each of `plan().slits`, keeping
    `FIT.chute.clear` from windows, shelves, lockers, the closet and corners), and what one
    side cannot take the other does, so the five slots that stand close to a closet or a
    shelf grow away from it and end 1.85 to 1.9 times as wide (`applyStats`). A widened
    slot pulls litter towards the nearest part of its opening, not its very middle, so its
    pull is as much wider as it is (`flat`), and the ring on the floor is flat in front of
    it. "Stronger suction" adds 15 cm of pull a level (240 cm at level 8) and is much the
    stronger of the two: on the second floor all eight vents, open, take in 11% of the
    litter on their own, 14% at the widest, 45% with the longest pull, half with both.
    A scatter of litter keeps clear of every open vent's pull, and where open vents leave
    no still place a piece is put on free floor all the same, never in a wall or the closet.
  - uranium: a rare third material (30 glowing green pieces on the top floor, `rare` per room
    in `src/levels.js`), swept into the chutes like the rest, with a purse of its own. The
    workbench builds the special abilities from it. The first is the pulse (25 uranium): F or
    the right mouse button sends a ring out from the player that throws the litter it can see
    away from them, then recharges for 20 s. Before any upgrade it is a modest one: a ring
    of 110 cm that, on a covered floor, clears a metre round the player and throws little
    further than that (a lone piece at their feet rolls two or three metres). From the
    second floor down the workbench also
    sells a wider pulse (+30 cm), a stronger one (+12% a level) and a faster recharge (10
    uranium, then 5 more each level); four levels of the first two about double its ring and
    its throw. All its numbers are `PULSE` in `src/sim.js`.
    The second is the gust (25 uranium as well: the top floor has enough for one of the three):
    while Q is held the left hand blows a fan of air along the floor ahead, and what lies in
    the fan takes up the speed of the air there (light pieces soonest), but not through walls.
    A piece takes some of the wind out of what lies behind it (`lanes`, `shade`), so the air
    digs into a heap from the front and its push on a jam stays bounded however long the fan.
    (And `walls()` now puts back any piece that a crush has shoved across a wall in one step.)
    It runs on a charge: 4 s of air, which fills again whenever the hand is down (12 s from
    empty); one that ran out wants the key let go and half a second of air before it blows
    again. From the second floor down the workbench sells a longer gust (+0.75 s), a stronger
    one (faster air), a further one (+35 cm) and a faster recharge, priced like the pulse's.
    All its numbers are `GUST` in `src/sim.js`; the picture is `src/parts/gust.js`.
    The third is the black hole (25 uranium again): C tosses a small dark ball 190 cm ahead,
    where it lands 0.45 s later and opens a hole in the floor for 5 s. Litter within three
    times the hole's radius, and in its line of sight, is drawn in on a spiral; what crosses
    the rim rolls down the funnel and is banked like what goes down a chute, each piece in
    the purse of its kind (the falling pieces are `view.F*`; `FK` says which fall, and
    `updateFalling` rolls these down the funnel `wellZ`). The broom can sweep more into it
    while it is open. The ball stops short of a wall and is moved off one beside it; where it
    still does not fit (a corner, the gap between the closet and the lift), or would have had
    to fly through a wall to get there, it lands nearer, at the player's feet if it must, and
    in a nook too small even for that at the nearest spot that has room (`throwHole`,
    `clearOf`, `clearNear`): from open floor a throw is never refused. The hole does not pull
    through walls, and it never opens inside the supply closet: thrown from in there it goes
    out through the doorway, and a press that cannot do that is refused. It recharges for
    30 s from the throw.
    Before any upgrade it is a modest one: a hole 26 cm in radius that takes 21 to 31 pieces
    of a covered floor. From the second floor down the workbench sells a bigger hole (+4.5 cm
    of radius a level, its pull reaching three times that: 115 to 139 pieces at level 8) and
    a faster recharge (a tenth less each level: 12.9 s at level 8), priced like the pulse's.
    All its numbers are `HOLE` in `src/sim.js`; the picture is `src/parts/hole.js` (colours
    in `look.hole`); the opening in the floor and the litter's contact shadows follow
    `view.pit`; its sounds are the `hole*` settings in `src/audio/engine.js`, where the hum
    follows the hole itself (`frame.hole`), so a pause or a reset leaves none behind. The
    workbench's menu has three tabs, Broom, Abilities and Vents (`tabs` in `stationMenu`;
    Tab or the arrow keys switch, the digits 1 to 9 buy the cards in order). The abilities
    take a row each; a menu that is larger than the window is drawn smaller, whole
    (`drawStation` in `src/hud.js`).
  - windows in the outside walls (`view.building.windows`), 190 cm wide from a 50 cm sill
    nearly to the ceiling, or, where that
    does not fit, one narrower (at least 100 cm), wherever a stretch of wall is clear of corners, chutes,
    shelves, stations, lockers, boards and the closet (the rules are `FIT.window`).
    The glass (`src/parts/_building_windows.js`) is caked with grime while its room is foul and
    clears with the room's air. Outside (`src/parts/vista.js`, colours in `look.vista`): a smog
    deck far below, megatowers baked once into a cube map at load, one landmark per side, and
    the pyramid's own terraces drawn from the true eye position.
  Where these hang and how big they are is `FIT` in `src/building.js`; `view.aim` in
  `src/sim.js` is what a click would work.
  The smog is pollution, a number per room that sweeping does not change. The player
  breathes from a tank (60, −1/s in foul air) refilled in the supply closet
  (+10/s, slow on purpose: the pump upgrade is worth buying); an empty tank drains health, and at none they black out, wake at the unit and
  lose a fifth of their scrap. As the tank empties the screen edges mist over, and pulse
  red below a quarter of a tank. Every piece is worth 1; the top floor has exactly 210 scrap
  and 210 organic, enough to cover the floor (`scrap` / `organic` per room in `src/levels.js`).
  The camera is low here (90 cm, `src/layout.js`; a slider on the pause screen changes it),
  the broom is pushed right at the feet, the litter is twice the usual size and starts at
  least 30 cm from walls.
  All the numbers are `AIR` in `src/sim.js` and `pollution` / `closet` / `charger` / `bench` / `shelfAt` in `src/levels.js`.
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

On Node 22 that runs `tools/index.js`, which lists the test files: add a new one there.

## Speed

The game keeps its own frame rate. `src/gfx/governor.js` watches the time between frames and
steps down, or back up, a ladder of settings in `src/gfx/quality.js` (resolution first, then
anti-aliasing, shadows and bloom). Add `&dev` to the address to see frames per second, the
time the simulation takes and the rung in use; `&q=high`, or a rung number, holds one setting.

Nearly all of a frame is the graphics card's work. With the local server running:

```bash
node tools/bench.mjs --poses summit --extra "level=10&cam=60,1365,120,-39,-12"
```

times a view as the page draws it (here the great hall of the fifth floor from a corner), and

```bash
node tools/cost.mjs --extra "level=10&cam=60,1365,120,-39,-12"
```

times it again with one scene part left out each time, which shows where the time goes. At
full quality on an Apple M2 at 3024×1964, a littered floor takes the graphics card about
18.5 ms. Over two fifths of that are passes that every frame pays for whatever is in view
(four-times anti-aliasing 4.8 ms, bloom 1.2 ms, the final pass 1.9 ms), a third is the litter
and the rest the room. How litter, floor and walls are drawn so that what is hidden costs
nothing is in `src/parts/README.md`, under "Litter, floor, contact shadows".

## Layout

- `index.html` — the page and HUD markup
- `src/` — the game (`sim.js` is the simulation, `parts/` the scene parts, `audio/` the synthesised sound)
- `tools/` — tests, screenshot runner, benchmarks
- `archive/` — a copy of the source from before the performance pass
- `shots/` — screenshots (not in git)

## Mouse look

Every mouse movement goes through `src/lookguard.js` before it turns the view: browsers
(mostly on Windows) now and then report a movement of hundreds of pixels that never
happened, and the guard throws those away. Off the Mac the mouse is asked for raw.
`&mouselog` in the address shows how many movements were seen and thrown away. The player
is only ever put somewhere by `place()` in `src/sim.js`; `tools/steady.test.mjs` holds the
rest of the simulation to one step at a time.
