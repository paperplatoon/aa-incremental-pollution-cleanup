// The lit faces of the pyramid's screens, signs, price tags and buttons: pictograms, bars and a few digits; the only words are the stations' names. Used by building.js only.
// Draws: opaque 1 (every face), transparent 1 (their glow in the smog, the outline of what is aimed at) and up to 3 rings of light round pots.
//
// Pictograms and digits are drawn with the Canvas 2D API, one cell of one texture per different content (all price tags share a cell, so do the
// boards over the lift and the signs of one room), and only when what a cell says changes. What moves (bars, dimming, flashes, the
// aim) is in the instance data and drawn by the shader. Frame on a wall, as everywhere: u to the right as seen by someone facing it
// = (-ny, nx); d out of the wall = (nx, ny); z up.
import { srgb, gain } from '../look.js';

const ART = {
  atlas: { width: 2048, gutter: 8, levels: 3 },                                    // texels; empty rim round a cell (filled with its background); smaller copies
  density: { shelf: 5.2, sign: 4.1, board: 5.9, tag: 15, tall: 8.6, wide: 9.8 },   // texels per cm
  out: { screen: 3.5, button: 4, tag: 0.5 },                                       // cm off the wall; the tag: off the shelf's front
  tag: { w: 34, h: 9, below: 6 }, inset: 2,                                        // cm; its middle below the board's top; how much smaller than its key a button's face is
  bar: {                                                                           // middle u, z and half sizes, cm from the face's middle
    smog: [-5.5, 0, 17, 8], litter: [-9, 0, 23, 7], lift: [12, -9.5, 36, 5.5],
    ease: 0.12, least: 0.03,                                                       // s; shortest bar that is not empty, share of the whole
    shimmer: { every: 16, speed: 14, gain: 0.55 },                                 // cm between the waves; cm/s; how much brighter they are
  },
  label: {                                                                         // the stations' names. cm: middle along the wall (u, from the station's or shelf's middle) and up (z), size; em: height of the type (it shrinks to fit)
    out: 4.5, border: 0.9, density: 8, halo: 0.35,                                 // off the wall, in front of its neighbours' glow; its dark rim; texels per cm; its glow, share of a screen's
    shelf: { u: 0, z: 163, w: 96, h: 12, em: 11, text: ['POLLUTION STATION'] },
    broom: { u: 0, z: 169, w: 120, h: 14, em: 13, text: ['BROOM UPGRADES'] },
    oxygen: { u: 0, z: 171, w: 44, h: 10, em: 10, text: ['OXYGEN'] },
    console: { u: -60, z: 167, w: 56, h: 18, em: 8.4, text: ['OXYGEN', 'UPGRADES'] },
  },
  gain: { clear: 1.35, foul: 6.0 },                                                // brightness with nothing in between, and behind so much smog that nothing else shows (as the oxygen unit's sign)
  dim: { tag: gain(0.5), button: gain(0.55) },                                    // a face that cannot be paid for: linear 0.22 and 0.27; the tone map lifts it again on screen
  halo: { reach: 34, gain: 0.30, clear: 0.06, falloff: 3 },                        // the faces' glow in the smog: cm; strength; share left in clear air; how fast it fades outwards
  aim: { width: 1.5, off: 1.4, corner: 2.5, gain: 2.4, soft: 5, pulse: [0.72, 1.0], rate: 1.1 },   // the outline: cm wide, its middle that far outside the face; its glow, cm; dimmest and brightest; pulses per second
  ring: { r: 17, z: 22, width: 1.6, soft: 7, size: 30, gain: 1.7 },                // the ring of light round a pot, cm; z above the board
  flash: { denied: srgb(1.0, 0.12, 0.08), bought: srgb(0.72, 1.0, 0.78), share: 0.9, ground: 0.40 },
  light: { smog: srgb(0.60, 0.43, 0.14), litter: srgb(0.93, 0.87, 0.72), lift: srgb(1.0, 0.54, 0.06), good: srgb(0.36, 0.92, 0.45), button: srgb(0.75, 0.82, 0.90), aim: srgb(1.0, 0.90, 0.42) },   // bars and halos
};
// Canvas colours
const INK = {
  back: '#0a0f17', rim: '#20252b', goodBack: '#0b3319', edge: '#ffffff1c', track: '#2b3442', goodTrack: '#1c5a30', white: '#f4f6f3', good: '#7df797', smog: '#97814f', smogDark: '#4b3a1c', gold: '#ffd766', grey: '#a9b0b8',
  wood: '#d88f45', bristle: '#f6dc9c', arrow: '#6fe3ff', steel: '#cdd6dc', can: '#e2574a', paper: '#f3ead2', card: '#d2a56c', tank: '#8fe3a6', tankDark: '#3f9d63', boot: '#d9813c', pipOff: '#66727f',
};
const TAU = Math.PI * 2;

// ───────────── Pictograms. Units are cm on the face, y down; each is drawn round (0, 0)
const path = (c, fill, f) => { c.beginPath(); f(c); c.fillStyle = fill; c.fill(); };
const line = (c, color, width, f) => { c.beginPath(); f(c); c.strokeStyle = color; c.lineWidth = width; c.lineCap = c.lineJoin = 'round'; c.stroke(); };
const disc = (c, x, y, r, fill) => path(c, fill, () => c.arc(x, y, r, 0, TAU));
const slab = (c, x, y, w, h, r, fill) => path(c, fill, () => c.roundRect(x, y, w, h, r));
const put = (c, x, y, k, f, turn = 0) => { c.save(); c.translate(x, y); c.rotate(turn); c.scale(k, k); f(c); c.restore(); };
// The currencies, as the HUD's .dot.scrap, .dot.organic and .dot.oxygen in index.html; radius 1
const DOT = {
  scrap(c) { const g = c.createConicGradient(20 / 360 * TAU - TAU / 4, 0, 0); ['#e5c66f', '#a9832f', '#e5c66f', '#a9832f', '#e5c66f'].forEach((k, i) => g.addColorStop(i / 4, k)); disc(c, 0, 0, 1, '#7d6224'); disc(c, 0, 0, 0.79, g); },
  organic(c) { const g = c.createRadialGradient(-0.3, -0.4, 0, -0.3, -0.4, 1.7); g.addColorStop(0, '#a6dc7c'); g.addColorStop(1, '#4d8a3a'); c.save(); c.rotate(8 / 360 * TAU); path(c, g, () => c.roundRect(-1, -1, 2, 2, [1.18, 0.1, 1.18, 0.1])); c.restore(); },
  oxygen(c) { const g = c.createRadialGradient(-0.3, -0.4, 0, -0.3, -0.4, 1.7); g.addColorStop(0, '#d9f6ff'); g.addColorStop(1, '#3aa7c9'); disc(c, 0, 0, 1, g); },
};
const cloud = c => {                       // 20 × 17: a dirty cloud, with fumes under it
  const puff = (g, k) => { for (const [x, y, r] of [[-5.6, 0, 4.2], [-0.6, -3.4, 5.6], [5.4, -0.4, 4.4]]) disc(c, x, y + g, r, k); slab(c, -9.6, -1 + g, 19.2, 5.4, 2.7, k); };
  puff(0, INK.smog);
  line(c, INK.smogDark, 1.3, () => { c.arc(-0.8, -3.4, 2.9, Math.PI * 0.9, Math.PI * 1.9); c.moveTo(-3.8, 1.3); c.arc(-5.7, 0.8, 2, 0, Math.PI, true); c.moveTo(7.6, 1); c.arc(5.4, 0.6, 2.2, 0, Math.PI, true); });
  for (const [x, w] of [[-7.6, 6], [0.4, 7]]) line(c, INK.smog, 1.5, () => { c.moveTo(x, 7.6); c.bezierCurveTo(x + w / 3, 5.8, x + w * 2 / 3, 9.4, x + w, 7.6); });
};
const leaf = c => { c.save(); c.scale(8, 8); DOT.organic(c); c.restore(); line(c, '#e6ffd4', 1.1, () => { c.moveTo(-5.4, 6.4); c.quadraticCurveTo(-1, 1, 4.6, -5.2); c.moveTo(-2.2, 2.4); c.lineTo(-2.4, -1.8); c.moveTo(-2.2, 2.4); c.lineTo(2, 2.6); c.moveTo(0.9, -1.2); c.lineTo(0.8, -4.6); c.moveTo(0.9, -1.2); c.lineTo(4.3, -1); }); };
const ball = (c, x, y, r, k, crease = '#00000038') => { disc(c, x, y, r, k); line(c, crease, r * 0.17, () => { c.moveTo(x - r * 0.55, y - r * 0.35); c.lineTo(x - r * 0.05, y - r * 0.15); c.lineTo(x + r * 0.2, y - r * 0.6); c.moveTo(x + r * 0.6, y + r * 0.05); c.lineTo(x + r * 0.2, y + r * 0.5); c.moveTo(x - r * 0.45, y + r * 0.35); c.lineTo(x - r * 0.1, y + r * 0.55); }); };
const litter = c => {                      // 20 × 16: a dented can and two balls of paper
  put(c, -3.6, -1.6, 1, () => { slab(c, -3.6, -6, 7.2, 12, 1.4, INK.can); slab(c, -3.6, -1.5, 7.2, 3, 0, INK.white); slab(c, -3.1, -6.6, 6.2, 1.7, 0.8, INK.steel); slab(c, -3.1, 4.9, 6.2, 1.7, 0.8, INK.steel); }, -0.42);
  ball(c, 4.7, 3, 4.6, INK.paper); ball(c, -3.4, 5.2, 2.7, INK.card);
};
const tick = (c, k = INK.good) => line(c, k, 4.4, () => { c.moveTo(-8, 0.5); c.lineTo(-2.4, 6.2); c.lineTo(8.4, -6); });
const padlock = c => { line(c, INK.steel, 2.7, () => { c.moveTo(-4.6, 0); c.lineTo(-4.6, -5); c.arc(0, -5, 4.6, Math.PI, 0); c.lineTo(4.6, 0); }); slab(c, -8, -1.6, 16, 13, 2.2, INK.gold); disc(c, 0, 3.6, 2, INK.back); slab(c, -0.9, 4, 1.8, 4.4, 0.8, INK.back); };
const downArrow = c => path(c, INK.good, () => { c.moveTo(-3.8, -13); c.lineTo(3.8, -13); c.lineTo(3.8, 0); c.lineTo(10.5, 0); c.lineTo(0, 13); c.lineTo(-10.5, 0); c.lineTo(-3.8, 0); c.closePath(); });
const arrow = (c, x0, y0, x1, y1, k, w = 1.7, head = 3.4) => { const a = Math.atan2(y1 - y0, x1 - x0), t = s => [x1 - Math.cos(a + s) * head, y1 - Math.sin(a + s) * head]; line(c, k, w, () => { c.moveTo(x0, y0); c.lineTo(x1, y1); c.moveTo(...t(0.75)); c.lineTo(x1, y1); c.lineTo(...t(-0.75)); }); };
const head = (c, w, stick = 7) => {        // a broom's head from above, pushing up; the bristles' tips at y = -3
  slab(c, -1.1, 2, 2.2, stick, 1, INK.steel); slab(c, -w / 2, 0, w, 3.6, 1.2, INK.wood);
  for (let n = Math.round(w / 2), i = 0; i < n; i++) slab(c, -w / 2 + 0.4 + i * (w - 0.8) / n, -3.4, (w - 0.8) / n - 0.55, 3.8, 0.5, INK.bristle);
};
const cylinder = c => {                    // 9 × 19: one of the oxygen unit's
  slab(c, -1.3, -9.6, 2.6, 4, 0.5, INK.steel); slab(c, -3, -10, 6, 2.2, 0.9, INK.tankDark); slab(c, -4.4, -6.8, 8.8, 16.4, [4.2, 4.2, 1.6, 1.6], INK.tank); slab(c, -4.4, -1.6, 8.8, 2, 0, INK.tankDark); slab(c, -2.8, 1.8, 1.4, 5.8, 0.7, '#ffffff8c');
};
const ICON = {                             // the tall ones 32 × 24, the wide ones 20 × 18
  width(c) { put(c, 0, 0, 1, () => head(c, 14)); arrow(c, -9, 0.3, -15, 0.3, INK.arrow, 2, 3.8); arrow(c, 9, 0.3, 15, 0.3, INK.arrow, 2, 3.8); },
  cap(c) {
    put(c, 0, 5.5, 1, () => head(c, 24, 4));
    for (const [x, y, r, k] of [[-8.6, -0.9, 3, INK.card], [-2.9, -1, 3.1, INK.paper], [3, -0.9, 3, INK.steel], [8.7, -1, 3, INK.paper], [-5.8, -5.9, 3, INK.paper], [0.1, -6.1, 3.1, INK.can], [6, -5.9, 3, INK.card]]) ball(c, x, y, r, k);
  },
  flick(c) {
    put(c, -8, 5.4, 0.86, () => head(c, 13, 7), 0.55);
    line(c, INK.arrow, 1.6, () => { c.moveTo(-3.4, -1.6); c.quadraticCurveTo(0.2, -9.4, 6.2, -8.6); }); line(c, INK.arrow, 1.2, () => { c.moveTo(0.4, 1); c.quadraticCurveTo(3.4, -4.4, 7.4, -4.8); });
    ball(c, 11.4, -6.8, 3.9, INK.paper);
  },
  walk(c) {
    put(c, 2.6, 0, 1.25, () => {
      path(c, INK.boot, () => { c.moveTo(-4, -8); c.lineTo(2.2, -8); c.lineTo(2.4, -1.4); c.quadraticCurveTo(3.4, 0.4, 6.4, 0.9); c.quadraticCurveTo(8.8, 1.5, 8.8, 4.6); c.lineTo(-4, 4.6); c.closePath(); });
      slab(c, -4.6, -9, 7.4, 2.4, 1, INK.bristle); slab(c, -4.4, 4.9, 13.6, 2.4, 0.9, INK.white); line(c, INK.bristle, 0.9, () => { c.moveTo(0.4, -3.4); c.lineTo(2.6, -3.7); c.moveTo(0.8, -1); c.lineTo(3, -1.6); });
    });
    line(c, INK.arrow, 1.8, () => { c.moveTo(-14.5, -5); c.lineTo(-6.5, -5); c.moveTo(-12, 0.5); c.lineTo(-6.5, 0.5); c.moveTo(-15.5, 6); c.lineTo(-6.5, 6); });
  },
  tank(c) { put(c, -4.4, 0, 1, cylinder); line(c, INK.arrow, 2.5, () => { c.moveTo(2.8, 0); c.lineTo(9.8, 0); c.moveTo(6.3, -3.5); c.lineTo(6.3, 3.5); }); },
  saver(c) {                               // a single drop, and a clock: it lasts longer
    put(c, -4.4, 0, 1, cylinder); path(c, INK.arrow, () => { c.moveTo(6.2, -9.6); c.bezierCurveTo(7.4, -7, 9, -5.6, 9, -3.8); c.arc(6.2, -3.8, 2.8, 0, Math.PI); c.bezierCurveTo(3.4, -5.6, 5, -7, 6.2, -9.6); });
    line(c, INK.white, 1.3, () => { c.arc(6.2, 5, 3.9, 0, TAU); c.moveTo(6.2, 2.6); c.lineTo(6.2, 5); c.lineTo(8, 6); });
  },
  pump(c) { put(c, -4.4, 0, 1, cylinder); for (let k = 0; k < 3; k++) line(c, INK.arrow, 2.2, () => { const y = 7 - k * 5.4; c.moveTo(2.6, y); c.lineTo(6.3, y - 3.7); c.lineTo(10, y); }); },
};

// ───────────── Digits, each in the middle of a place as wide as a nought, so that a number does not shiver as it counts
const FONT = '800 100px system-ui, sans-serif';
function measure(c, s, em) { c.font = FONT; const nought = c.measureText('0').width; let w = 0; for (const k of s) w += /\d/.test(k) ? nought : c.measureText(k).width; return w * em / 100; }
function write(c, s, x, y, em, color, { max = 1e9, align = 0 } = {}) {      // align: 0 the middle at x, 1 the right end, -1 the left; no wider than max
  s = String(s); let w = measure(c, s, em); if (w > max) { em *= max / w; w = max; }
  c.save(); c.translate(x - w * (align + 1) / 2, y + em * 0.355); c.scale(em / 100, em / 100); c.fillStyle = color; c.textAlign = 'center'; c.textBaseline = 'alphabetic'; const nought = c.measureText('0').width; let at = 0;
  for (const k of s) { const a = /\d/.test(k) ? nought : c.measureText(k).width; c.fillText(k, at + a / 2, 0); at += a; }
  c.restore(); return w;
}
function prices(c, x, y, em, list, max) {   // [[currency, amount, colour]] in a row round x
  const R = em * 0.38, gap = em * 0.2, apart = em * 0.5, wide = list.reduce((s, [, n]) => s + 2 * R + gap + measure(c, String(n), em), apart * (list.length - 1)), k = Math.min(1, max / wide); let at = -wide / 2;
  put(c, x, y, k, () => { for (const [kind, n, color] of list) { put(c, at + R, 0, R, DOT[kind]); at += 2 * R + gap; at += write(c, n, at, 0, em, color, { align: -1 }) + apart; } });
}
function pips(c, x, y, n) {                // what has been bought: one lit pip each and a hollow one to come; past five a pip and the number
  if (n > 5) { disc(c, x - 3.2, y, 1.5, INK.good); write(c, n, x - 0.6, y, 5.6, INK.good, { align: -1 }); return; }
  const m = Math.min(5, n + 1); for (let i = 0; i < m; i++) { const px = x + (i - (m - 1) / 2) * 4.6; if (i < n) disc(c, px, y, 1.5, INK.good); else line(c, INK.pipOff, 0.6, () => c.arc(px, y, 1.2, 0, TAU)); }
}
// Where a bar will be: its empty track. The shader fills it
const track = (c, w, h, [u, z, a, b], k) => slab(c, w / 2 + u - a - 0.8, h / 2 - z - b - 0.8, 2 * a + 1.6, 2 * b + 1.6, 2.6, k);

// ───────────── The faces. key: what it says; paint(c, w, h)
const FACE = {
  smog(c, w, h, n) { put(c, 13, h / 2 + 0.5, 0.94, cloud); track(c, w, h, ART.bar.smog, INK.track); write(c, n, w - 3.5, h / 2, 20, INK.white, { align: 1, max: 29 }); },
  oxygen(c, w, h, n) { put(c, 16, h / 2, 1.35, leaf); write(c, `+${n}`, 45, h / 2, 26, INK.good, { max: 31 }); put(c, 70.5, h / 2, 5.8, DOT.oxygen); write(c, '/s', 86, h / 2 + 0.5, 15, INK.good); },
  sign(c, w, h, n) { put(c, 14, h / 2, 1.2, litter); track(c, w, h, ART.bar.litter, INK.track); write(c, n, w - 3.5, h / 2, 21, INK.white, { align: 1, max: 37 }); },
  swept(c, w, h) { put(c, w / 2, h / 2, 1.35, tick); },
  shut(c, w, h, a, b) { put(c, 14.5, h / 2 + 0.5, 1.35, padlock); put(c, 36, 12.5, 0.9, litter); write(c, `${a}/${b}`, 101, 12.5, 19, INK.white, { align: 1, max: 54 }); track(c, w, h, ART.bar.lift, INK.track); },
  open(c, w, h) { put(c, 15, h / 2, 1.2, downArrow); put(c, 64, 13, 1, tick); track(c, w, h, ART.bar.lift, INK.goodTrack); },
  name(c, w, h, em, ...text) {              // a station's name, one line or more, in its own dark rim
    const b = ART.label.border, step = (h - 2 * b - 1) / text.length; c.fillStyle = INK.rim; c.fillRect(-2, -2, w + 4, h + 4); c.fillStyle = INK.back; c.fillRect(b, b, w - 2 * b, h - 2 * b);
    const k = Math.min(1, ...text.map(t => (w - 2 * b - 5) / measure(c, t, em))); text.forEach((t, i) => write(c, t, w / 2, h / 2 + (i - (text.length - 1) / 2) * step, em * k, INK.white));
  },
  tag(c, w, h, a, b, can) { prices(c, w / 2, h / 2, 7.6, [['scrap', a, INK.white], ['organic', b, INK.white]], w - 3); },
  tall(c, w, h, id, n, price, can) { put(c, w / 2, 14, 1, ICON[id]); pips(c, w / 2, 28.6, n); prices(c, w / 2, 37.4, 11, [['scrap', price, can ? INK.gold : INK.grey]], w - 4); },
  wide(c, w, h, id, n, price, can) { put(c, 10.6, 10.4, 0.8, ICON[id]); prices(c, 31, 10.4, 10, [['scrap', price, can ? INK.gold : INK.grey]], 18); pips(c, w / 2, 22.6, n); },
};

export function createScreens({ gl, kit }, building, boards) {
  const g = kit.glsl, A = ART, { shelves, signs, buttons, rooms, fit } = building, cells = new Map(), faces = [];
  // ── cells: one per different content; faces: where they hang
  const cell = (name, w, h, density) => { if (!cells.has(name)) cells.set(name, { w, h, pw: Math.round(w * density), ph: Math.round(h * density), key: '', x: 0, y: 0 }); return cells.get(name); };
  const face = (o, z, w, h, out, c, more) => { const f = { x: o.x + o.nx * out, y: o.y + o.ny * out, z, nx: o.nx, ny: o.ny, w, h, cell: c, fill: -1, ...more }; faces.push(f); return f; };
  for (const S of shelves) { const { z, w, h } = S.screen; face(S, z, w, h, A.out.screen, cell('shelf' + S.zone, w, h, A.density.shelf), { kind: 'shelf', zone: S.zone }); }
  const slots = [];                        // the pots' places on their shelves, in the order of view.building.pots
  shelves.forEach(S => { for (let j = 0; j < fit.shelf.pots; j++) { const u = (j - (fit.shelf.pots - 1) / 2) * fit.shelf.pitch, o = { x: S.x - S.ny * u, y: S.y + S.nx * u, nx: S.nx, ny: S.ny }, T = A.tag;
    slots.push({ x: o.x + S.nx * S.depth / 2, y: o.y + S.ny * S.depth / 2 }); face(o, S.z - T.below, T.w, T.h, S.depth + A.out.tag, cell('tag', T.w, T.h, A.density.tag), { kind: 'pot', i: slots.length - 1 }); } });
  for (const S of signs) face(S, S.z, S.w, S.h, A.out.screen, cell('sign' + S.zone, S.w, S.h, A.density.sign), { kind: 'sign', zone: S.zone });
  for (const S of boards) face(S, S.z, S.w, S.h, A.out.screen, cell('board', S.w, S.h, A.density.board), { kind: 'board' });
  buttons.forEach((b, i) => { const w = b.w - A.inset, h = b.h - A.inset, tall = h > w; face(b, b.z, w, h, A.out.button, cell('button' + i, w, h, tall ? A.density.tall : A.density.wide), { kind: 'buy', i, tall }); });

  const label = (S, name) => { const T = A.label[name]; face({ x: S.x - S.ny * T.u, y: S.y + S.nx * T.u, nx: S.nx, ny: S.ny }, T.z, T.w, T.h, A.label.out, cell('label ' + name, T.w, T.h, A.label.density), { kind: 'label', label: T }); };
  for (const S of shelves) label(S, 'shelf'); for (const S of building.stations) if (S.kind === 'broom') label(S, 'broom'); else { label(S, 'oxygen'); label(S, 'console'); }

  // ── the texture: cells in rows, the highest first
  const G = A.atlas.gutter, W = A.atlas.width; let x = 0, y = 0, row = 0;
  for (const c of [...cells.values()].sort((a, b) => b.ph - a.ph)) { const w = c.pw + 2 * G, h = c.ph + 2 * G; if (x + w > W) { x = 0; y += row; row = 0; } c.x = x + G; c.y = y + G; x += w; row = Math.max(row, h); }
  const H = Math.max(8, Math.ceil((y + row) / 8) * 8), sheet = document.createElement('canvas'), c2 = sheet.getContext('2d', { alpha: false });
  const tex = gl.createTexture(), aniso = gl.getExtension('EXT_texture_filter_anisotropic'); let sharp = 0;
  gl.bindTexture(gl.TEXTURE_2D, tex); gl.texStorage2D(gl.TEXTURE_2D, A.atlas.levels + 1, gl.SRGB8_ALPHA8, W, H);
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  if (aniso) sharp = Math.min(8, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)), gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, sharp);      // signs are read from the side as well
  let stale = false;
  function say(c, what, good, ...args) {   // draws the cell if it does not say this yet
    const key = what + '|' + args.join('|'); if (c.key === key) return; c.key = key; stale = true;
    sheet.width = c.pw + 2 * G; sheet.height = c.ph + 2 * G;                       // which also clears it and its settings
    c2.fillStyle = good ? INK.goodBack : INK.back; c2.fillRect(0, 0, sheet.width, sheet.height);
    c2.setTransform(c.pw / c.w, 0, 0, c.ph / c.h, G, G); c2.strokeStyle = good ? '#7df79750' : INK.edge; c2.lineWidth = 0.5; c2.strokeRect(0.5, 0.5, c.w - 1, c.h - 1); FACE[what](c2, c.w, c.h, ...args);
    gl.bindTexture(gl.TEXTURE_2D, tex); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, c.x - G, c.y - G, gl.RGBA, gl.UNSIGNED_BYTE, sheet);
  }

  // ── instances: place 3; normal 2, half size 2; cell 4; bar 4; fill, shimmer, brightness, halo; colour 3; aimed at, denied, bought
  const STRIDE = 24, data = new Float32Array(Math.max(1, faces.length) * STRIDE), buf = kit.buffer(data, gl.DYNAMIC_DRAW); let count = 0;
  const at = (loc, size, offset) => ({ loc, size, buffer: buf, stride: STRIDE, offset, divisor: 1 });
  const mesh = kit.mesh({ attributes: [{ loc: 0, size: 2, data: kit.QUAD }, at(1, 3, 0), at(2, 4, 3), at(3, 4, 7), at(4, 4, 11), at(5, 4, 15), at(6, 3, 19), at(7, 2, 22)], mode: gl.TRIANGLE_STRIP });
  const VS = (grow, out) => `layout(location=0) in vec2 aQ; layout(location=1) in vec3 aAt; layout(location=2) in vec4 aDir; layout(location=3) in vec4 aCell; layout(location=4) in vec4 aBar; layout(location=5) in vec4 aFill; layout(location=6) in vec3 aTint; layout(location=7) in vec2 aFx;
out vec3 vW; out vec2 vP; out vec2 vUv; flat out vec2 vHalf; flat out vec4 vBar; flat out vec4 vFill; flat out vec3 vTint; flat out vec2 vFx;
void main(){ vHalf = aDir.zw; vP = aQ*(vHalf + ${g(grow)}); vUv = mix(aCell.xy, aCell.zw, vec2(aQ.x, -aQ.y)*0.5 + 0.5); vBar = aBar; vFill = aFill; vTint = aTint; vFx = aFx;
  vW = aAt + vec3(vec2(-aDir.y, aDir.x)*vP.x + aDir.xy*${g(out)}, vP.y); gl_Position = dot(uEye.xy - aAt.xy, aDir.xy) > 0.0 ? uVP*vec4(vW, 1.0) : vec4(2.0, 2.0, 2.0, 1.0); }`;      // nothing to see from behind
  // aFx.x: aimed at. aFx.y: above 0 bought, below 0 denied
  const IN = 'in vec3 vW; in vec2 vP; in vec2 vUv; flat in vec2 vHalf; flat in vec4 vBar; flat in vec4 vFill; flat in vec3 vTint; flat in vec2 vFx; out vec4 o;\nfloat box(vec2 p, vec2 b, float r){ vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }\n';
  const S = A.bar.shimmer, lit = kit.program('screens', VS(0, 0), IN + `uniform sampler2D uSheet;
void main(){
  vec3 c = texture(uSheet, vUv).rgb; float px = max(length(dFdx(vP)), length(dFdy(vP)));
  if (vFill.x > 0.0) {                                         // the bar
    float w = vBar.z*vFill.x; vec2 q = vP - vBar.xy - vec2(w - vBar.z, 0.0); float d = box(q, vec2(w, vBar.w), min(2.0, w));
    float wave = fract((vP.x + uTime*${g(S.speed)})/${g(S.every)}), shine = vFill.y*${g(S.gain)}*smoothstep(0.0, 0.35, wave)*smoothstep(0.8, 0.35, wave);
    c = mix(c, vTint*(0.82 + 0.22*q.y/vBar.w + shine), clamp(0.5 - d/max(px, 0.05), 0.0, 1.0));
  }
  c *= vFill.z; float bright = max(c.r, max(c.g, c.b)), t = abs(vFx.y);
  vec3 f = vFx.y < 0.0 ? ${g(A.flash.denied)} : ${g(A.flash.bought)}; c = mix(c, mix(f*${g(A.flash.ground)}, vec3(1.0), smoothstep(0.02, 0.5, bright/vFill.z)), t*${g(A.flash.share)});      // what it says stays readable, in white
  o = vec4(applyHaze(c*mix(${g(A.gain.clear)}, ${g(A.gain.foul)}, fogAmount(vW)), vW), 1.0);
}`);
  const K = A.halo, M = A.aim, glow = kit.program('screens glow', VS(K.reach, 0.3), IN + `uniform float uPulse;
void main(){
  float d = box(vP, vHalf, 0.5), px = max(length(dFdx(vP)), length(dFdy(vP))), see = 1.0 - fogAmount(vW), k = clamp(1.0 - max(d, 0.0)/${g(K.reach)}, 0.0, 1.0);
  vec3 c = vTint*(vFill.w*step(0.0, d)*${g(K.gain)}*pow(k, ${g(K.falloff)})*mix(${g(K.clear)}, 1.0, airAt(vW.xy).r)*see); float a = 0.0;
  if (vFx.x > 0.0) {                                           // the outline of what is aimed at
    float e = abs(box(vP, vHalf + ${g(M.off)}, ${g(M.corner)})), l = clamp((${g(M.width / 2)} - e)/max(px, 0.05) + 0.5, 0.0, 1.0), s = step(0.0, d)*exp(-e/${g(M.soft / 3)})*0.35; vec3 k2 = ${g(A.light.aim)}*(${g(M.gain)}*uPulse*mix(1.0, 2.0, 1.0 - see)*see);
    a = l; c = mix(c + k2*s, k2, l);
  }
  o = vec4(c, a);
}`);
  const R = A.ring, ring = kit.program('screens pot ring', `layout(location=0) in vec2 aQ; uniform vec3 uAt; out vec2 vP; out vec3 vW;
void main(){ vP = aQ*${g(R.size)}; vW = uAt + vec3(vP, 0.0); gl_Position = uVP*vec4(vW, 1.0); }`, `in vec2 vP; in vec3 vW; uniform vec3 uTint; out vec4 o;
void main(){ float e = abs(length(vP) - ${g(R.r)}), px = max(length(dFdx(vP)), length(dFdy(vP))); float a = clamp((${g(R.width / 2)} - e)/max(px, 0.05) + 0.5, 0.0, 1.0) + 0.45*pow(clamp(1.0 - e/${g(R.soft)}, 0.0, 1.0), 2.0);
  o = vec4(uTint*(a*(1.0 - fogAmount(vW))), 0.0); }`);

  const NONE = [0, 0, 1, 1], L = A.light, rings = []; let pulse = 1;
  return {
    update(view, dt) {
      const B = view.building, P = B.pots, { aim, denied, bought } = view, step = dt > 0 ? 1 - Math.exp(-dt / A.bar.ease) : 1; count = 0; rings.length = 0;
      pulse = dt > 0 ? A.aim.pulse[0] + (A.aim.pulse[1] - A.aim.pulse[0]) * (0.5 + 0.5 * Math.sin(view.time * A.aim.rate * TAU)) : 1;
      for (const f of faces) {
        const c = f.cell; let to = 0, bar = NONE, tint = L.good, shimmer = 0, bright = 1, halo = 1, aimed = 0, fx = 0;
        if (f.kind === 'shelf') {
          const r = B.rooms[f.zone]; if (r.pollution > 0) { say(c, 'smog', false, Math.ceil(r.pollution)); bar = A.bar.smog; to = Math.min(1, r.pollution / r.pollution0); tint = L.smog; shimmer = r.rate > 0 ? 1 : 0; } else say(c, 'oxygen', true, r.rate);
        } else if (f.kind === 'sign') {
          const r = B.rooms[f.zone]; if (r.left > 0) { say(c, 'sign', false, r.left); bar = A.bar.litter; to = Math.min(1, r.left / r.total); tint = L.litter; } else say(c, 'swept', true);
        } else if (f.kind === 'label') { say(c, 'name', false, f.label.em, ...f.label.text); tint = L.button; halo = A.label.halo;
        } else if (f.kind === 'board') {
          const l = B.lift; bar = A.bar.lift; if (l.open) { say(c, 'open', true); to = 1; } else { say(c, 'shut', false, l.swept, l.need); to = Math.min(1, l.swept / l.need); tint = L.lift; }
        } else {
          const was = (m, t = m.kind === f.kind && m.i === f.i ? m.t : 0) => (t > 0.01 ? Math.min(1, t) : 0), no = was(denied), yes = was(bought); aimed = aim.kind === f.kind && aim.i === f.i ? 1 : 0; fx = yes > no ? yes : -no;
          if (f.kind === 'pot') {
            if (aimed || fx) rings.push(slots[f.i], fx, aimed);
            if (P.G[f.i] >= 0) continue; say(c, 'tag', false, P.scrap, P.organic); bright = P.can ? 1 : A.dim.tag;
          } else { const b = B.buttons[f.i]; say(c, f.tall ? 'tall' : 'wide', false, b.id, b.level, b.cost, b.can); bright = b.can ? 1 : A.dim.button; }
          tint = L.button; halo = 0.35 * bright;
        }
        if (to > 0) to = Math.max(A.bar.least, to); f.fill = f.fill < 0 ? to : f.fill + (to - f.fill) * step;
        data.set([f.x, f.y, f.z, f.nx, f.ny, f.w / 2, f.h / 2, c.x / W, c.y / H, (c.x + c.pw) / W, (c.y + c.ph) / H, ...bar, bar === NONE ? 0 : f.fill, shimmer, bright, halo, ...tint, aimed, fx], count++ * STRIDE);
      }
      if (stale) { stale = false; gl.bindTexture(gl.TEXTURE_2D, tex); gl.generateMipmap(gl.TEXTURE_2D); }
      gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, count * STRIDE);
    },
    drawOpaque() { if (!count) return; gl.useProgram(lit.p); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(lit.u.uSheet, 0); mesh.draw(count); },
    drawTransparent() {
      if (!count && !rings.length) return;
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.useProgram(glow.p); gl.uniform1f(glow.u.uPulse, pulse); mesh.draw(count);
      if (rings.length) gl.useProgram(ring.p);
      for (let k = 0; k < rings.length; k += 3) {
        const s = rings[k], fx = rings[k + 1], t = Math.abs(fx), to = fx < 0 ? A.flash.denied : A.flash.bought, base = rings[k + 2] * pulse;
        gl.uniform3f(ring.u.uAt, s.x, s.y, fit.shelf.z + R.z); gl.uniform3f(ring.u.uTint, ...L.aim.map((v, e) => R.gain * (v * base * (1 - t) + to[e] * t))); kit.quad.draw();
      }
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    },
    dispose() { mesh.dispose(); gl.deleteBuffer(buf); gl.deleteTexture(tex); for (const p of [lit, glow, ring]) gl.deleteProgram(p.p); },
  };
}
