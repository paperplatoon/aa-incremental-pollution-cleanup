// Technical quality, all of it, as plain data. Nothing here is a colour, a light or a size of anything in the scene: see look.js for those.
// `high` is the reference picture. Parts read the live values from kit.quality in every frame, so a tier can change while the game runs.
//
//   scale           rendered pixels per device pixel, each way; the final pass enlarges with bilinear filtering
//   msaa            samples per pixel in the scene target (0, 2, 4)
//   packed          scene and bloom targets in R11F_G11F_B10F, half the memory traffic of RGBA16F. Off in every tier: it saves
//                   much, but smooth gradients get a little coarser, which is for the art director to decide. Try ?packed=1
//   shadow          size of the sun's shadow map; pcf: comparisons per lookup, 9 or 4
//   bloom           most mip levels of bloom, 0 = off (look.post.bloom.levels is the upper limit)
//   floraDensity    share of grass, reeds and clover tufts drawn
//   farLeaves       share of the leaves drawn on the coarse, distant tree crowns (1 or 0.5)
//   motes           share of the floating dust and pollen drawn
//   anisotropy      texture filtering on the ground at grazing angles
export const TIERS = {
  high:   { scale: 1,    msaa: 4, packed: false, shadow: 2048, pcf: 9, bloom: 9, floraDensity: 1,    farLeaves: 1,   motes: 1,   anisotropy: 4 },
  medium: { scale: 0.75, msaa: 2, packed: false, shadow: 1024, pcf: 9, bloom: 3, floraDensity: 0.75, farLeaves: 1,   motes: 0.7, anisotropy: 2 },
  low:    { scale: 0.5,  msaa: 0, packed: false, shadow: 1024, pcf: 4, bloom: 0, floraDensity: 0.5,  farLeaves: 0.5, motes: 0.4, anisotropy: 1 },
};
export const MIN_RATIO = 0.67;           // never fewer rendered pixels than this per CSS pixel, so that `low` stays legible on a 1x screen
export const MAX_RATIO = 2;              // never more device pixels than this per CSS pixel

const { high, medium, low } = TIERS;
// The governor's ladder, best first. cost: GPU time relative to the top, measured on an Apple M2 at 3024x1964 (see tools/bench.mjs).
export const LADDER = [
  { name: 'high', cost: 1, ...high },
  { name: 'high 85%', cost: 0.79, ...high, scale: 0.85 },
  { name: 'high 75%', cost: 0.71, ...high, scale: 0.75 },
  { name: 'high 67%', cost: 0.60, ...high, scale: 0.67 },
  { name: 'high 67% msaa2', cost: 0.53, ...high, scale: 0.67, msaa: 2 },
  { name: 'high 67% msaa0', cost: 0.44, ...high, scale: 0.67, msaa: 0 },
  { name: 'high 67% msaa0 shadow1024', cost: 0.435, ...high, scale: 0.67, msaa: 0, shadow: 1024 },
  { name: 'medium', cost: 0.41, ...medium, scale: 0.67, msaa: 0 },
  { name: 'low', cost: 0.26, ...low },
];

// ?q=high | medium | low, or a rung number; single values can be overridden for measuring, e.g. ?q=high&msaa=0&scale=0.75
export function fromUrl(search) {
  const q = new URLSearchParams(search), name = q.get('q');
  const forced = TIERS[name] ? { name, ...TIERS[name] } : /^\d+$/.test(name || '') && LADDER[+name] ? { ...LADDER[+name] } : null;
  const over = Object.fromEntries(Object.entries(high).filter(([k]) => q.has(k)).map(([k, v]) => [k, typeof v === 'boolean' ? q.get(k) !== '0' : +q.get(k)]));
  return forced || Object.keys(over).length ? { name: 'high', ...high, ...forced, ...over } : null;
}
