// Every aesthetic value in the game, as plain data. Nothing else in src/ holds a colour or a light level.
//
// Conventions
//   srgb(r, g, b) or srgb('#rrggbb')   a colour as you would pick it on screen; stored linear, which is what shaders use.
//   gain(k)                            a brightness multiplier authored in display terms, converted to linear.
//   { polluted, restored }             blended by overall restoration (view.prog, 0 → 1). Colours blend in linear light.
//   TODO(art)                          a number the port had to invent; everything else is the old game's value.
const lin = c => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
export const srgb = (r, g, b) => (typeof r === 'string'
  ? [1, 3, 5].map(i => lin(parseInt(r.slice(i, i + 2), 16) / 255))
  : [lin(r), lin(g), lin(b)]);
export const gain = k => Math.pow(k, 2.2);
const same = v => ({ polluted: v, restored: v });

export const look = {
  // ───────────── Camera ─────────────
  camera: { fov: 75, near: 4, far: 40000 },            // vertical degrees; cm

  // ───────────── Art direction (read this first) ─────────────
  // A forest glade that was used as a dump, in low late-afternoon sun that comes from ahead-left of the player's
  // starting view, so shadows rake towards the player and wet things glint.
  //   polluted (prog 0): ochre haze, weak orange sun, bare mud, oily brown puddles, dead trees. Desaturated, heavy.
  //   restored (prog 1): clear golden hour, blue sky with warm horizon, clear puddles, short grass and flowers. Saturated, airy.
  // The litter must stay the most readable thing on screen in both states: the ground is mid-to-dark and quiet,
  // litter is light and crisp, detail and colour go to the frame (fence, trees, sky).
  // Light values are HDR: a sunlit white surface is well above 1.0 before tone mapping.

  // ───────────── Sky (base colours; fog fades to `horizon`) ─────────────
  sky: {
    horizon: { polluted: srgb(0.70, 0.60, 0.42), restored: srgb(0.74, 0.82, 0.86) },
    zenith:  { polluted: srgb(0.40, 0.38, 0.33), restored: srgb(0.20, 0.42, 0.82) },
    zenithAt: 0.55,
    glow: srgb(1.0, 0.86, 0.62),
    disc: { polluted: 0.5, restored: 1.6 }, discSharpness: 900,
    halo: { polluted: 0.22, restored: 0.10 }, haloSharpness: 10,
  },

  // ───────────── Fog ─────────────
  fog: { density: { polluted: 0.00030, restored: 0.00004 } },

  // ───────────── Sun and ambient ─────────────
  sun: {
    dir: [0.62, 0.45, 0.42],                           // towards the sun: ahead-left, about 29° up
    color: { polluted: srgb(1.0, 0.74, 0.50), restored: srgb(1.0, 0.86, 0.64) },
    intensity: { polluted: 2.0, restored: 3.2 },
  },
  ambient: {                                           // hemisphere: sky from above, ground bounce from below
    sky:    { polluted: [0.30, 0.27, 0.21], restored: [0.32, 0.42, 0.60] },
    ground: { polluted: [0.15, 0.13, 0.09], restored: [0.20, 0.24, 0.11] },
  },
  shadow: {
    size: 2048, sizeLow: 1024,
    slopeBias: 1.5, constBias: 2,
    normalBias: 1.0,
    softness: 1.4,
  },

  // ───────────── Ground ─────────────
  ground: {
    dirt: [srgb(0.33, 0.29, 0.24), srgb(0.43, 0.39, 0.32)],
    dirtShade: [gain(0.85), gain(1.15)],               // fine-grain darkest … lightest
    stain: srgb(0.15, 0.14, 0.14), stainAmount: 0.65,  // oily patches
    deadGrass: srgb(0.50, 0.46, 0.30), deadGrassAmount: 0.35,
    grass: [srgb(0.19, 0.44, 0.13), srgb(0.40, 0.63, 0.20)],
    grassShade: [gain(0.8), gain(1.2)],
    flowers: [srgb(0.95, 0.45, 0.62), srgb(1.0, 0.88, 0.28), srgb(0.97, 0.97, 0.95)],
    flowerCell: 14,                                    // cm; at most one flower per cell
    flowerThresholds: [0.985, 0.968, 0.95],            // cell hash above which each colour appears
  },

  // ───────────── Litter, in sim TYPES order ─────────────
  // lump: how far the outline is dented. ambient: multiplies the ambient light. spec: highlight strength.
  litter: {
    specPower: 28,
    paper: { color: srgb(0.93, 0.91, 0.85), shade: [gain(0.9), gain(1.1)], lump: 0.16, ambient: 0.6, spec: 0 },                 // TODO(art) ambient, all five
    can:   { metal: srgb(0.72, 0.74, 0.77), paint: [srgb(0.80, 0.15, 0.12), srgb(0.15, 0.35, 0.75), srgb(0.15, 0.55, 0.25)], lump: 0.10, ambient: 0.6, spec: 0.7 },
    bag:   { colors: [srgb(0.90, 0.92, 0.95), srgb(0.55, 0.75, 0.90), srgb(0.93, 0.80, 0.45)], lump: 0.24, ambient: 0.9, spec: 0.4 },
    apple: { skin: srgb(0.62, 0.12, 0.08), rot: srgb(0.34, 0.22, 0.08), stem: srgb(0.12, 0.08, 0.04), lump: 0.05, ambient: 0.6, spec: 0.25 },
    foam:  { color: srgb(0.96, 0.96, 0.94), pit: gain(0.80), lump: 0.20, ambient: 1.1, spec: 0 },
  },

  // ───────────── Fence ─────────────
  fence: { wood: srgb(0.47, 0.35, 0.23) },

  // ───────────── Trees: bare at first, each leafs out at its own moment ─────────────
  trees: {
    trunk: { polluted: srgb(0.30, 0.27, 0.25), restored: srgb(0.40, 0.28, 0.17) },
    leaf:  { polluted: srgb(0.33, 0.28, 0.23), restored: [srgb(0.14, 0.40, 0.15), srgb(0.14, 0.54, 0.15)] },   // restored: per-tree range
    leafOut: { rate: 1.6, span: 0.45 },                // life = (prog * rate - tree.th) / span, clamped 0..1
  },

  // ───────────── Collector ─────────────
  collector: {
    pitFloor: srgb(0.03, 0.04, 0.04), pitWall: srgb(0.09, 0.11, 0.12),
    rim: srgb(0.55, 0.58, 0.60), hazard: [srgb(0.96, 0.78, 0.12), srgb(0.13, 0.13, 0.13)],
    ring: srgb(1, 1, 1), ringOpacity: 0.55,
    base: srgb(0.30, 0.33, 0.36), pole: srgb(0.62, 0.65, 0.68),
    lampOff: srgb(0.10, 0.45, 0.22), lampOn: srgb(0.45, 1.0, 0.55), lampIdle: 0.25,   // unlit (glows)
  },

  // ───────────── Broom and blower in hand ─────────────
  broom: {
    bristles: srgb(0.88, 0.68, 0.25), bristlesLoaded: srgb(0.96, 0.33, 0.20),        // blends with view.broom.load
    block: srgb(0.45, 0.29, 0.16), handle: srgb(0.60, 0.42, 0.24),
  },
  blower: { body: srgb(0.91, 0.46, 0.17), tube: srgb(0.16, 0.17, 0.19) },

  // ───────────── Moving air ─────────────
  air: {
    suction: { color: srgb(1, 1, 1), opacity: 0.45, speed: 1.1, swirl: 1.6 },         // speed: cycles per second
    blower:  { color: srgb(1, 1, 1), opacity: 0.5, speed: 2.4 },
  },

  // ───────────── Final image ─────────────
  post: {
    exposure: 0.60,
    bloom: { on: true, strength: 0.10, threshold: 1.3, knee: 0.5, levels: 4 },
    lift: [0, 0, 0], gamma: [1, 1, 1], gain: [1, 1, 1],
    saturation: 1.0,
    vignette: { strength: 0.22, start: 0.45, end: 1.0 },
    grain: 0.008,
  },
};
