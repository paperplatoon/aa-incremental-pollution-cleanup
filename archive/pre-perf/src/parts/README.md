# Scene parts: the contract

One part = one file here, `<name>.js`, exporting one factory `create<Name>(ctx)`. The list and draw order live in `PARTS` in
`../gfx/stage.js`: sky, ground, fence, trees, collector, litter, broom, air. Replace a file and nothing else has to change.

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
- `quality.msaa` (0 on low), `norm3 cross dot3 scale3 mix mix3 clamp01 mul4`.

## Shared GLSL
Both stages: `uVP uV uP uSunVP uEye uTime uCamRight uCamUp uProg uSunDir uSunColor uSkyAmbient uGroundAmbient uFogColor uFogDensity uZenith uResolution`,
`MSAA` (0/1), `hash21(vec2)`, `vnoise(vec2)`. These names are taken: do not declare them yourself, and do not set them.

Fragment only:
- `vec3 lit(albedo, n, worldPos)`: sun × shadow + hemisphere ambient. What most parts want.
- `float sunShadow(worldPos, n)`, `vec3 shade(albedo, n, shadow)`, `vec3 hemisphere(n)`: the pieces, for special cases.
- `vec3 applyFog(colour, worldPos)`, `float fogAmount(worldPos)`: always last.

In `drawShadow` use `gl_Position = uSunVP * vec4(world, 1.0)` and an empty fragment `main` (or `discard` for cut-outs).
The ground is not a caster, and depth from litter is that of a flat quad.

## frame
`view, VP, V, P, eye, camRight, camUp, camFwd, fov` (radians, vertical)`, aspect, width, height, sunDir` (towards the sun)`, sunVP, shadowTex, sunColor`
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
`prog=0..1`, `cam=x,y,z,yawDeg,pitchDeg,fovDeg` (leave a slot empty to keep it), `t=seconds`, `hud=0`, `seed=n`, `q=low|high`. In a browser: `/?pose=start&hud=0`.
Poses are in `../poses.js`: start, sweep, flick, collector, half, restored, wide. Yaw 0 looks along +x, 90 along +y (which is to the left).
Tests: `node --test tools/`.
