# Scene parts: the contract

One part = one file here, `<name>.js`, exporting one factory `create<Name>(ctx)` (it may be `async`, see `kit.breathe`). The list and the
order of building, updating, shadows and transparent drawing live in `PARTS` in `../gfx/stage.js`; opaque drawing follows `OPAQUE` there
(ground late, sky last on the far plane, so hidden pixels are not shaded). Replace a file and nothing else has to change.

```js
export function createFence({ gl, look, layout, kit }) {
  return {
    update(view, dt) {},          // once per frame, before any drawing; upload buffers and textures here
    drawShadow(frame) {},         // depth only, into the sun's map
    drawOpaque(frame) {},         // into the HDR scene
    drawTransparent(frame) {},    // after every opaque part
    dispose() {},
  };                              // every method is optional
}
```

Rules
- Read only `view`, `look`, `layout`. Never import `sim.js`, never write to any of them. Own nothing outside your file.
- Colours and light levels go in `look.js`, sizes and positions in `layout.js`. Entries marked GAMEPLAY in `layout.js` change the rules: leave them.
- Output linear light. No tone mapping, no gamma: `post.js` does that once.
- All light, shadow and fog comes from the shared GLSL below, never your own copy.
- `view.greenPix`, `view.X` … are the live arrays; do not keep copies between frames. `X/Y/R/SH` reorder when a piece is collected.
- If a factory or method throws, or raises a GL error in pose mode (or in the first two frames of play), the part is logged once and
  skipped for the session. The rest of the scene still draws.

## GL state you can rely on (reset before every call)
Scene or shadow framebuffer and viewport bound, no program, no VAO, texture unit 0 active, culling off, colour writes on, depth test LEQUAL.
`drawOpaque`: depth writes on, blending off. `drawTransparent`: `SRC_ALPHA, ONE_MINUS_SRC_ALPHA`, depth writes off.
`drawShadow`: slope-scaled polygon offset on. Change what you like; no need to restore it. **Do not** rebind the framebuffer.
Texture units 0–5 are yours. Unit 7 is the shadow map.

## ctx.kit
- `program(name, vs, fs)` → `{ p, u }`; `u.<uniform>` is a location. Compile errors name the program and quote the lines.
  Leave out `#version` and `precision`: they, and everything under "Shared GLSL", are prepended.
- `mesh({ attributes: [{ loc, size, data | buffer, stride, offset, divisor }], index, mode, count })` → `{ vao, count, draw(instances?), dispose() }`. Strides and offsets in floats.
- `buffer(data, usage)`; `quad` (a −1..1 strip at location 0) and its raw `QUAD` array.
- `boxes()` → the grey-box brush: `clear() box() turned() upright() rod() draw() drawShadow() dispose()`. Options per box: `{ glow, alpha }`.
- `glsl(value)` writes a look.js number or colour into shader source: `` `vec3 c = ${kit.glsl(look.fence.wood)};` ``
- `quality`: the live technical settings of `../gfx/quality.js` (`floraDensity motes anisotropy farLeaves msaa …`). Read them while drawing,
  not while building: they change during play. At `high` every one of them must leave the picture as it is.
- `await kit.breathe()` in an async factory, every 50 ms of work or so: lets the browser take input and draw during start-up.
- `norm3 cross dot3 scale3 mix mix3 clamp01 mul4`.

## Shared GLSL
Both stages: `uVP uV uP uSunVP uEye uTime uCamRight uCamUp uProg uSunDir uSunColor uSkyAmbient uGroundAmbient uFogColor uFogDensity uZenith uResolution`,
`MSAA` (0/1, follows the current quality), `hash21(vec2)`, `vnoise(vec2)`. These names are taken: do not declare them yourself, and do not set them.

Fragment only:
- `vec3 lit(albedo, n, worldPos)`: sun × shadow + hemisphere ambient. What most parts want.
- `float sunShadow(worldPos, n)`, `vec3 shade(albedo, n, shadow)`, `vec3 hemisphere(n)`: the pieces, for special cases.
- `vec3 applyFog(colour, worldPos)`, `float fogAmount(worldPos)`: always last.

In `drawShadow` use `gl_Position = uSunVP * vec4(world, 1.0)` and an empty fragment `main` (or `discard` for cut-outs).
The ground is not a caster, and depth from litter is that of a flat quad.

## frame
`view, VP, V, P, eye, camRight, camUp, camFwd, fov` (radians, vertical)`, aspect, width, height` (of the scene as rendered, not the canvas)`, frustum` (of the current pass, for `../gfx/cull.js`)`, sunDir` (towards the sun)`, sunVP, shadowTex, sunColor`
(colour × intensity)`, skyAmbient, groundAmbient, skyHorizon, skyZenith, fogColor, fogDensity, time` (s)`, dt, prog, pass` (`'shadow' | 'opaque' | 'transparent'`).
Matrices are column-major Float32Array(16). Everything that depends on restoration is already mixed.

## view
- `W H GW GH`, `greenPix` (GW×GH bytes, 0 bare … 255 regrown), `prog` 0..1, `time` s
- litter: `X Y R SH` with count `N`; `SH` = type index + per-piece seed in the fraction. Falling into the pit: `FX FY FZ FR FSH`, count `NF`
- `col`: `x y intakeR suctionR strength capacity throughput` (`suctionR` grows with upgrades: read it every frame)
- `player`: `x y yaw yawSim pitch eye`. Things in hand follow `yawSim`
- `broom`: `down thrust halfWidth lift` (0 on the ground … 1 carried) `load` (0..1). `tool` (`layout.TOOL`), `acting`
- `lamp` (1 when a piece is banked, fades), `suckCount`, `suckVis` (0.25..1, eased)

## Looking at it
`node tools/shots.mjs --poses start,half --out shots` (exits 1 and prints the error if a part failed). Extra URL parameters via `--extra`:
`prog=0..1`, `cam=x,y,z,yawDeg,pitchDeg,fovDeg` (leave a slot empty to keep it), `t=seconds`, `hud=0`, `seed=n`, `q=low|medium|high` or a ladder rung `0`–`8`, and any single value of `quality.js` (`msaa=0`, `scale=0.75` …). Pose mode is `high`
unless told otherwise; the real page adapts by itself (`../gfx/governor.js`; `?dev` shows the rung). Frame times: `node tools/bench.mjs`. In a browser: `/?pose=start&hud=0`.
Poses are in `../poses.js`: start, sweep, flick, collector, half, restored, wide. Yaw 0 looks along +x, 90 along +y (which is to the left).
Tests: `node --test tools/`.

## The jetpack (added after the above)

- `view.player.z`: the feet above the ground, cm (0 on foot). The camera is at `eye + z`. Anything drawn relative to the player must add it.
- `view.jet`: `{ owned, thrust (0…1, eased), on, fuel (0…1), seconds (tank size), height, ceiling (650), climb (cm/s), landings (count of hard ones), washHeight }`.
- Rules (all in `JET` in `src/sim.js`): Shift thrusts; the climb fades out over the last 170 cm below the ceiling, so flight goes on level;
  fuel only comes back on the ground; tools, planting and the vacuum's cannon rest above 12 cm; the fence line, the collector's machine and
  planted trees stop the player at any height; the pit, burrows (above 40 cm) and bushes (above 150 cm) can be flown over; below 320 cm the
  jets push light litter away from under the feet.
- Keys: `J` buys it (from level 3, 1000 scrap), `K` bigger tank, `L` hotter jets. Poses: `fly`, `hover`. Flames and dust: `ART.jet` in `fx.js`.
