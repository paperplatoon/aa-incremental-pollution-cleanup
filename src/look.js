// Every aesthetic value in the game, as plain data. Nothing else in src/ holds a colour or a light level.
//
// Conventions
//   srgb(r, g, b) or srgb('#rrggbb')   a colour as you would pick it on screen; stored linear, which is what shaders use.
//   gain(k)                            a brightness multiplier authored in display terms, converted to linear.
//   { polluted, restored }             blended by overall restoration (view.prog, 0 → 1). Colours blend in linear light.
//   TODO(art)                          a number the port had to invent; everything else is the old game's value.
import { LEVEL } from './levels.js';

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
    horizon: { polluted: srgb(0.70, 0.60, 0.42), restored: srgb(0.62, 0.76, 0.86) },
    zenith:  { polluted: srgb(0.40, 0.38, 0.33), restored: srgb(0.20, 0.42, 0.82) },
    zenithAt: 0.55,
    glow: srgb(1.0, 0.86, 0.62),
    disc: { polluted: 0.5, restored: 1.6 }, discSharpness: 900,
    halo: { polluted: 0.22, restored: 0.10 }, haloSharpness: 10,
  },

  skyArt: {},                                          // changes to the ART block of parts/sky.js (clouds, smog, sun, hills); per level, below

  // ───────────── Fog ─────────────
  fog: { density: { polluted: 0.00022, restored: 0.00003 } },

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
    size: 2048, sizeLow: 1024,                         // no longer read: map sizes are in gfx/quality.js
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

// ───────────── What other levels do differently: only the entries that change ─────────────
// `sun.dir` is one direction for the whole level (trees and shadows are built for it), so both ends of the blend share it.
export const LEVEL_LOOK = {
  // Creek Bend. Polluted: cold grey-green industrial smog. Restored: late golden evening, the sun low behind the player's left shoulder.
  2: {
    sky: {
      horizon: { polluted: srgb(0.52, 0.56, 0.46), restored: srgb(1.0, 0.71, 0.57) },
      zenith:  { polluted: srgb(0.30, 0.33, 0.30), restored: srgb(0.10, 0.33, 0.64) },
    },
    sun: {
      dir: [-0.55, 0.30, 0.26],                        // about 23° up
      color: { polluted: srgb(0.86, 0.88, 0.70), restored: srgb(1.0, 0.76, 0.50) },
    },
    ambient: {
      sky:    { polluted: [0.25, 0.28, 0.24], restored: [0.38, 0.38, 0.50] },
      ground: { polluted: [0.11, 0.13, 0.10], restored: [0.22, 0.20, 0.11] },
    },
    skyArt: {
      air: {
        falloff: { restored: 0.17 },
        mid:  { polluted: srgb(0.44, 0.49, 0.41), restored: srgb(0.68, 0.68, 0.82) }, midAmount: { restored: 0.65 },
        lobe: { polluted: srgb(0.62, 0.68, 0.44), restored: srgb(1.0, 0.70, 0.36) },
        lobeTight: { restored: 4.0 }, lobeHug: { restored: 0.38 }, away: { restored: 0.96 },
        halfway: [0.92, 1.0, 0.92],
      },
      sun: {
        radius: 1.5, core: { polluted: srgb(0.88, 0.94, 0.62), restored: srgb(1.0, 0.80, 0.46) }, coreGain: { polluted: 1.7, restored: 8.0 },
        halo: { polluted: srgb(0.74, 0.82, 0.48), restored: srgb(1.0, 0.74, 0.36) }, haloGain: { polluted: 0.40, restored: 1.1 }, haloSize: { restored: 10.0 },
      },
      smog: {
        dark: srgb(0.27, 0.31, 0.27), light: srgb(0.51, 0.56, 0.46), tatter: srgb(0.70, 0.75, 0.66),
        glow: srgb(0.74, 0.84, 0.42), glowGain: 0.45,
      },
      cumulus: {
        lit: srgb(1.0, 0.80, 0.58), litGain: 1.5, shade: srgb(0.60, 0.56, 0.76), shadeGain: 0.72,
        rim: srgb(1.0, 0.78, 0.46), rimGain: 2.4,
      },
      cirrus: { color: srgb(1.0, 0.80, 0.70) },
      hills: {
        far:  { color: { polluted: srgb(0.33, 0.37, 0.32), restored: srgb(0.42, 0.46, 0.62) }, haze: { restored: 0.30 } },
        near: { color: { polluted: srgb(0.24, 0.28, 0.23), restored: srgb(0.29, 0.35, 0.49) }, haze: { restored: 0.16 } },
        sunny: srgb(0.95, 0.72, 0.52), sunnyGain: { polluted: 0.0, restored: 0.08 }, mottle: { restored: 0.24 },
        mist: 0.8, foot: { meadow: { polluted: srgb(0.33, 0.31, 0.26), restored: srgb(0.33, 0.48, 0.13) }, haze: { polluted: 1.0, restored: 0.25 }, reach: 22000 },
      },
      chimneys: { color: srgb(0.23, 0.26, 0.23), smoke: srgb(0.32, 0.36, 0.30) },
    },
  },
  // Old Quarry. Polluted: rust-red dust, a pale white sun in it. Restored: a crisp bright morning, the sun in the east (+x is taken as east),
  // ahead and to the right of the player's starting view, thin high cloud.
  3: {
    sky: {
      horizon: { polluted: srgb(0.64, 0.43, 0.34), restored: srgb(0.66, 0.80, 0.90) },
      zenith:  { polluted: srgb(0.40, 0.26, 0.21), restored: srgb(0.13, 0.38, 0.80) },
    },
    fog: { density: { restored: 0.00002 } },
    sun: {
      dir: [0.71, -0.41, 0.574],                       // 35° up, 30° to the right of the starting view
      color: { polluted: srgb(1.0, 0.80, 0.70), restored: srgb(1.0, 0.95, 0.86) },
    },
    ambient: {
      sky:    { polluted: [0.31, 0.24, 0.20], restored: [0.34, 0.45, 0.62] },
      ground: { polluted: [0.17, 0.11, 0.08], restored: [0.22, 0.23, 0.16] },
    },
    skyArt: {
      air: {
        mid:  { polluted: srgb(0.55, 0.36, 0.28), restored: srgb(0.42, 0.67, 0.91) },
        lobe: { polluted: srgb(0.80, 0.56, 0.45), restored: srgb(0.95, 0.95, 0.90) }, lobeLevel: { restored: 1.0 }, lobeAmount: { restored: 0.55 },
        halfway: [0.88, 1.0, 1.0],
      },
      sun: {
        core: { polluted: srgb(1.0, 0.95, 0.90), restored: srgb(1.0, 0.97, 0.90) }, coreGain: { polluted: 2.2 },
        halo: { polluted: srgb(1.0, 0.78, 0.66), restored: srgb(1.0, 0.96, 0.84) }, haloGain: { polluted: 0.40, restored: 0.7 },
      },
      smog: {
        dark: srgb(0.37, 0.23, 0.18), light: srgb(0.64, 0.43, 0.33), tatter: srgb(0.80, 0.68, 0.61),
        glow: srgb(0.95, 0.74, 0.62), glowGain: 0.40,
      },
      cumulus: {
        lit: srgb(1.0, 0.97, 0.92), litGain: 1.5, shade: srgb(0.62, 0.72, 0.86), rim: srgb(1.0, 0.95, 0.84), rimGain: 2.0,
        rows: [
          { count: 22, base: 5.2, half: 4.6, height: 2.2, present: 0.35, haze: 0.55 },
          { count: 13, base: 9.5, half: 8.2, height: 4.0, present: 0.15, haze: 0.35 },
          { count: 8, base: 17.0, half: 13.0, height: 6.0, present: 0.0, haze: 0.10 },
        ],
      },
      cirrus: { color: srgb(1.0, 1.0, 1.0), opacity: 0.70, threshold: [0.30, 0.90], fade: [5, 15] },
      hills: {
        far:  { color: { polluted: srgb(0.42, 0.27, 0.21), restored: srgb(0.30, 0.46, 0.58) } },
        near: { color: { polluted: srgb(0.32, 0.19, 0.15), restored: srgb(0.24, 0.42, 0.30) } },
        sunny: srgb(0.95, 0.86, 0.66),
        mist: 0.8, foot: { meadow: { polluted: srgb(0.33, 0.29, 0.24), restored: srgb(0.31, 0.485, 0.17) }, haze: { polluted: 1.0, restored: 0.30 }, reach: 22000 },
      },
      chimneys: { color: srgb(0.30, 0.19, 0.15), smoke: srgb(0.42, 0.29, 0.23) },
    },
  },
  // Tidewater Flats. Polluted: heavy violet-grey sea fog at dusk, a dim orange sun in it. Restored: a luminous clear late afternoon by
  // the sea, the horizon tinged with turquoise, big soft cumulus. The sun is in the south-west (behind the player's right shoulder).
  4: {
    sky: {
      horizon: { polluted: srgb(0.47, 0.43, 0.50), restored: srgb(0.66, 0.86, 0.87) },
      zenith:  { polluted: srgb(0.27, 0.25, 0.33), restored: srgb(0.12, 0.40, 0.74) },
    },
    fog: { density: { polluted: 0.00030, restored: 0.00002 } },
    sun: {
      dir: [-0.612, -0.612, 0.5],                      // 30° up, south-west with +x taken as east
      color: { polluted: srgb(1.0, 0.70, 0.56), restored: srgb(1.0, 0.90, 0.72) },
      intensity: { polluted: 1.8 },
    },
    ambient: {
      sky:    { polluted: [0.28, 0.25, 0.33], restored: [0.34, 0.47, 0.60] },
      ground: { polluted: [0.13, 0.11, 0.13], restored: [0.23, 0.23, 0.15] },
    },
    skyArt: {
      air: {
        falloff: { restored: 0.26 },
        mid:  { polluted: srgb(0.39, 0.35, 0.44), restored: srgb(0.43, 0.75, 0.86) },
        lobe: { polluted: srgb(0.74, 0.52, 0.42), restored: srgb(1.0, 0.92, 0.72) }, lobeLevel: { restored: 1.0 }, lobeAmount: { polluted: 0.50, restored: 0.6 },
        lobeTight: { polluted: 4.0 }, lobeHug: { polluted: 0.55 },
        away: { polluted: 0.90, restored: 0.90 },
        halfway: [0.95, 1.0, 0.95],
      },
      sun: {
        radius: 1.6, core: { polluted: srgb(1.0, 0.46, 0.20), restored: srgb(1.0, 0.94, 0.78) }, coreGain: { polluted: 1.9, restored: 12.0 },
        halo: { polluted: srgb(1.0, 0.52, 0.30), restored: srgb(1.0, 0.93, 0.70) }, haloGain: { polluted: 0.45, restored: 0.8 },
      },
      smog: {
        dark: srgb(0.27, 0.25, 0.32), light: srgb(0.46, 0.43, 0.51), tatter: srgb(0.74, 0.73, 0.80),
        relief: 1.7, glow: srgb(0.95, 0.52, 0.30), glowGain: 0.50,
      },
      cumulus: {
        lit: srgb(1.0, 0.95, 0.85), litGain: 1.45, shade: srgb(0.62, 0.75, 0.86), shadeGain: 0.95, rim: srgb(1.0, 0.94, 0.78), rimGain: 2.2, relief: 1.6,
        rows: [
          { count: 20, base: 4.2, half: 5.4, height: 3.6, present: 0.65, haze: 0.50 },
          { count: 12, base: 8.5, half: 9.4, height: 7.4, present: 0.60, haze: 0.26 },
          { count: 7, base: 16.5, half: 15.5, height: 10.0, present: 0.60, haze: 0.10 },
        ],
      },
      cirrus: { color: srgb(1.0, 0.98, 0.94), opacity: 0.35 },
      hills: {                                         // a low coast
        far:  { height: 1.7, swell: 0.6, color: { polluted: srgb(0.32, 0.29, 0.38), restored: srgb(0.34, 0.60, 0.66) }, haze: { polluted: 0.88, restored: 0.42 } },
        near: { height: 0.95, swell: 0.35, color: { polluted: srgb(0.24, 0.21, 0.28), restored: srgb(0.28, 0.52, 0.42) }, haze: { polluted: 0.80, restored: 0.26 }, trees: 0.12 },
        sunny: srgb(1.0, 0.90, 0.66),
        mist: 0.6, foot: { meadow: { polluted: srgb(0.32, 0.30, 0.27), restored: srgb(0.32, 0.485, 0.16) }, haze: { polluted: 1.0, restored: 0.35 }, reach: 22000 },
      },
      chimneys: { color: srgb(0.24, 0.21, 0.28), smoke: srgb(0.35, 0.31, 0.39) },
    },
  },
  // The Office, indoors. Polluted: dim, green-yellow fumes under failing tubes. Restored: bright, neutral-warm, full of plants.
  // Every room has its own air (airMap below); `polluted`/`restored` is the building as a whole.
  5: {
    sky: {                                             // no sky is drawn: these are what steel, enamel and tins mirror
      horizon: { polluted: srgb(0.60, 0.59, 0.36), restored: srgb(0.80, 0.79, 0.74) },
      zenith:  { polluted: srgb(0.56, 0.56, 0.42), restored: srgb(0.92, 0.91, 0.87) },
    },
    fog: { density: { polluted: 0.00004, restored: 0.00002 } },      // everywhere, on top of the rooms' own haze
    sun: {                                             // the ceiling light: nearly straight down
      dir: [0.26, 0.19, 0.945],
      color: { polluted: srgb(0.98, 0.97, 0.88), restored: srgb(1.0, 0.96, 0.89) },
      intensity: { polluted: 1.0, restored: 1.65 },
    },
    ambient: {                                         // sky: on floors; ground: on ceilings; walls get the middle
      sky:    { polluted: [0.70, 0.69, 0.63], restored: [0.96, 0.94, 0.89] },
      ground: { polluted: [0.66, 0.65, 0.57], restored: [0.94, 0.89, 0.79] },
    },
    shadow: { softness: 2.4 },
    ground: {                                          // the floor's colour as litter reflects it
      dirt: [srgb(0.36, 0.40, 0.36), srgb(0.44, 0.47, 0.42)], grass: [srgb(0.36, 0.40, 0.36), srgb(0.44, 0.47, 0.42)],
    },
    airMap: {                                          // the haze map's effect on every part of the scene (gfx/gl.js)
      color: srgb(0.69, 0.69, 0.47),                   // fumes, sickly yellow-green
      density: 0.0018,                                 // per cm in a foul room: 0.0017 loses half of what is 4 m away
      lightClear: [1.0, 1.0, 1.0], lightFoul: [0.74, 0.76, 0.57],      // multiplies all light in a clear / a foul room
    },
    office: {
      carpet: [srgb(0.40, 0.425, 0.405), srgb(0.48, 0.50, 0.475)], vinyl: srgb(0.58, 0.58, 0.52), stain: srgb(0.21, 0.19, 0.12), strip: srgb(0.62, 0.60, 0.55),
      wall: srgb(0.87, 0.86, 0.80), grime: srgb(0.42, 0.38, 0.24), skirting: srgb(0.33, 0.35, 0.34), wallTop: srgb(0.30, 0.31, 0.31),
      timber: srgb(0.60, 0.47, 0.34), metal: srgb(0.80, 0.81, 0.80), doorMetal: srgb(0.27, 0.34, 0.34), concrete: srgb(0.60, 0.59, 0.55),
      ceiling: srgb(0.86, 0.86, 0.82), ceilingGrid: srgb(0.93, 0.93, 0.90), ceilingStain: srgb(0.52, 0.42, 0.24),
      lampClear: srgb(1.0, 0.96, 0.88), lampClearGain: 2.6, lampFoul: srgb(0.80, 0.92, 0.55), lampFoulGain: 1.25,
      day: {                                           // seen through the panes and the way out; follows view.prog
        horizon: { polluted: srgb(0.80, 0.77, 0.52), restored: srgb(0.88, 0.94, 0.98) }, zenith: { polluted: srgb(0.62, 0.61, 0.45), restored: srgb(0.52, 0.74, 0.95) },
        roofs: { polluted: srgb(0.52, 0.50, 0.36), restored: srgb(0.52, 0.62, 0.68) }, gain: { polluted: 1.1, restored: 1.9 },
        wash: { polluted: 0.18, restored: 0.55 },      // light it lays on the floor and walls nearby
      },
      pots: [srgb(0.88, 0.86, 0.80), srgb(0.20, 0.42, 0.44), srgb(0.76, 0.42, 0.28), srgb(0.28, 0.33, 0.46)], soil: srgb(0.20, 0.145, 0.10),
      leaf: [srgb(0.15, 0.42, 0.17), srgb(0.36, 0.60, 0.22)], leafVein: srgb(0.60, 0.76, 0.42), stem: srgb(0.36, 0.42, 0.20),
      fume: srgb(0.72, 0.78, 0.30), dust: srgb(1.0, 0.96, 0.86),
      ringOk: srgb(0.30, 1.0, 0.42), ringNo: srgb(1.0, 0.26, 0.18),
    },
  },
  // The Summit, the pyramid's top floor. Built like the office (`like`: starts from that level's look), in pale sandstone and warm grey
  // stone. Same fumes. A clean room is crisp and warm.
  6: {
    like: 5,
    sky: {                                             // what steel, enamel and tins mirror
      horizon: { polluted: srgb(0.61, 0.58, 0.38), restored: srgb(0.84, 0.79, 0.70) },
      zenith:  { polluted: srgb(0.57, 0.55, 0.42), restored: srgb(0.95, 0.91, 0.84) },
    },
    sun: { color: { restored: srgb(1.0, 0.94, 0.84) } },
    ambient: {
      sky:    { restored: [0.97, 0.93, 0.86] },
      ground: { restored: [0.95, 0.88, 0.76] },
    },
    ground: {                                          // the floor's colour as litter reflects it
      dirt: [srgb(0.45, 0.43, 0.40), srgb(0.53, 0.50, 0.46)], grass: [srgb(0.45, 0.43, 0.40), srgb(0.53, 0.50, 0.46)],
    },
    office: {
      slab: [srgb(0.475, 0.440, 0.395), srgb(0.555, 0.515, 0.460)],            // stone floor tiles, darkest and lightest
      grout: srgb(0.34, 0.32, 0.29), sill: srgb(0.60, 0.55, 0.47),             // joints; the slab in a doorway
      stain: srgb(0.22, 0.19, 0.12),
      wall: srgb(0.88, 0.81, 0.69), wallBand: srgb(0.80, 0.70, 0.56),          // sandstone, and the darker layers in it
      grime: srgb(0.40, 0.35, 0.22), skirting: srgb(0.47, 0.40, 0.32), wallTop: srgb(0.36, 0.31, 0.25),
      timber: srgb(0.44, 0.33, 0.24),                                          // door casings: dark walnut
      ceiling: srgb(0.89, 0.86, 0.79), ceilingGrid: srgb(0.95, 0.92, 0.86),
      lampClear: srgb(1.0, 0.94, 0.83),
      lift: {                                          // the shaft in the middle
        drum: srgb(0.36, 0.35, 0.34), leaf: srgb(0.29, 0.285, 0.28), frame: srgb(0.52, 0.49, 0.45), ring: srgb(0.44, 0.42, 0.39),       // brushed metals
        shut: srgb(0.78, 0.26, 0.08), shutGain: 0.55, open: srgb(0.26, 1.0, 0.42), openGain: 1.25,          // the bar above a door: colour, brightness
        cabin: srgb(1.0, 0.83, 0.62), cabinGain: 1.25, cabinLamp: 1.6,                                      // the cabin's light; at its brightest on the walls; the panel in its ceiling (bloom starts at 1.3)
        pool: srgb(1.0, 0.72, 0.42), poolGain: 1.6,                                                         // the light it throws on the floor
      },
    },
  },
  // The pyramid's second floor: the same stone.
  7: { like: 6 },
};
const overlay = (base, over) => { for (const [k, v] of Object.entries(over)) if (v && typeof v === 'object' && !Array.isArray(v)) overlay(base[k] ??= {}, v); else base[k] = v; };
function dress(n) { const { like, ...own } = LEVEL_LOOK[n]; if (like) dress(like); overlay(look, own); }
if (LEVEL_LOOK[LEVEL]) dress(LEVEL);
