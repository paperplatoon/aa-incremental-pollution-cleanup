// The staff lockers of the pyramid and its notice boards: steel cabinets with a number, a combination lock and a paper on the shelf inside; cork
// boards caked in soot, each with a planter under it for the soot ivy (_building_ivy.js: the vines, and when which soot goes). Used by
// building.js only. Draws: opaque 1 (and 1 for ivy once planted), shadow 1, transparent 1 (the crust of soot, soft darkness on wall and floor,
// the light out of an open locker).
//
// One mesh in the things' own directions, u to the right for someone facing it, d out of the wall, z up from the floor; the vertex shader puts
// each thing (`item`: the lockers first, then the boards) on its wall and swings its door. All lettering is drawn once with the Canvas 2D API
// into one texture. THE CODE: it stands only on the note, and the shader that paints the note paints the soot over it, all or nothing.
import { createIvy } from './_building_ivy.js';

const ART = {
  body: { sheet: 1, flange: 2.4, plinth: 7, front: 39, foot: 2.5 },                // cm: thickness of the sides; the frame round the door; the dark foot; how far out the front lies; how far the foot stands back
  door: { gap: 0.35, thick: 1.6, edge: 0.35, open: 100, time: 0.5, snag: 14 },     // gap round it; degrees; s; cm it needs beside the locker: it hinges on the right, or on the left where that is not free on the right
  hinge: { r: 0.75, half: 4, at: [26, 96, 166] },
  vent: { z: [157, 171], half: 13, rows: 5, high: 1.5, out: 0.9 },                 // the louvres
  plate: { z: 132, w: 17, h: 13, proud: 0.35 },                                    // the number: its figures are about 10 cm tall
  tape: { z: 117, w: 27, h: 4.6 },                                                 // the player's own
  handle: { u: 14.5, z: 92, w: 6, h: 13, rim: 0.8, proud: 0.8, bar: 1.1 },         // u: from the middle, away from the hinge; bar: how far the latch stands out
  lock: { u: 13, z: 110, w: 9, h: 6, proud: 2.0, r: 1.9, drum: 1.7, pitch: 2.25 }, // the three drums; drum: width of one
  inside: { shelf: 102, thick: 1, deep: 30, hook: 92, lamp: { z: 143, r: 2.6, out: 1.4 } },          // shelf: its top; hook: under it; lamp: a push light stuck to the back wall
  paper: { u: -7, w: 24, h: 31, d: [12, 4.5], thick: 0.7 },                        // the folder on the shelf; u: away from the hinge when below 0; d: of its foot and of its top
  props: ['mug', 'jacket', 'lunchbox'], propCount: [1, 2],                         // drawn from the locker's own seed
  board: { frame: 2.2, front: 2.3, cork: 1.5 },                                    // the aluminium: width, how far out; the cork
  note: { u: 5, up: 3, size: 15, tilt: 3.5, digit: [4.1, 6.8, 4.3, 5.9], title: [2.9, 1.3] },        // from the board's middle; cm; degrees at most; digit: width, height, pitch, top; title: height, top
  planter: { thick: 1.1, taper: [3.5, 4], soil: 2.5, lip: 1.0, rim: 3.4 },                   // how much narrower and shallower at the foot
  crust: { step: 1.7, least: 0.25, thick: 1.3, off: 0.2, wall: 0.35 },             // the soot's own surface, cm: grid; thinnest, how much more; above the frame; on the bare wall
  dark: { wall: [9, 0.42], floor: [11, 0.5], planter: [7, 0.4] },                  // soft darkness round things: cm it reaches, at its edge
  glow: { reach: 34, falloff: 2.4 },                                               // the light out of an open locker, in the air
  caster: { inset: 2.5, top: 70 },
  aimed: 0.08,                                                                     // s for a thing to brighten when it is looked at
  sheet: { width: 2048, gutter: 8, levels: 3, density: { papers: 8, note: 26, plate: 22, tape: 22, doc: 14, drum: 24 } },            // texels per cm
};
const STRIDE = 16, TAU = Math.PI * 2;
const M = { PAINT: 0, INNER: 1, DARK: 2, STEEL: 3, SHEET: 4, TAPE: 5, PAPER: 6, FRAME: 7, BOARD: 8, ZINC: 9, SOIL: 10, CLOTH: 11, MUG: 12, BOX: 13, LAMP: 14, DRUM: 15 };

// ───────────── Handwriting: strokes in a box 0.62 wide and 1 high, y down
const PEN = {
  0: 'M.33 .01C.1 0 .04 .3 .05 .55C.06 .85 .2 1.01 .32 1C.5 .98 .58 .7 .57 .45C.56 .2 .48 0 .3 .02', 1: 'M.14 .22L.35 .01L.33 1', 2: 'M.06 .22C.1 -.07 .58 -.07 .55 .28C.52 .5 .2 .72 .04 .99L.6 .96', 3: 'M.06 .1C.3 -.08 .57 .03 .52 .25C.48 .41 .32 .46 .21 .46C.5 .44 .63 .62 .56 .8C.47 1.05 .15 1.03 .03 .85',
  4: 'M.4 0L.04 .66L.62 .63M.46 .36L.42 1', 5: 'M.56 .02L.15 .03L.1 .43C.3 .33 .6 .42 .58 .7C.56 1 .2 1.06 .04 .88', 6: 'M.47 .01C.2 .16 .04 .48 .06 .73C.08 1.04 .54 1.06 .56 .74C.56 .46 .2 .43 .07 .69', 7: 'M.04 .05L.58 .02C.42 .3 .27 .62 .22 1M.16 .5L.5 .47',
  8: 'M.5 .14C.42 -.06 .08 -.03 .1 .21C.12 .45 .54 .5 .56 .75C.56 1.06 .06 1.06 .06 .76C.06 .5 .5 .43 .5 .14', 9: 'M.54 .26C.5 -.07 .06 -.05 .07 .27C.08 .54 .48 .54 .54 .23C.56 .5 .5 .8 .38 1',
  L: 'M.12 0L.1 .99L.54 .96', O: 'M.33 .01C.08 0 .03 .3 .04 .52C.05 .85 .2 1 .33 1C.52 .98 .6 .7 .58 .45C.56 .18 .48 0 .28 .03', C: 'M.55 .14C.4 -.06 .06 .02 .05 .5C.05 1 .38 1.08 .57 .84', K: 'M.1 0L.1 1M.55 .02L.12 .56L.58 1', E: 'M.54 .03L.1 .02L.1 .99L.57 .96M.1 .48L.46 .47', R: 'M.1 1L.1 .02C.4 -.04 .58 .1 .54 .28C.5 .48 .3 .52 .12 .53L.57 1',
  F: 'M.55 .02L.1 .02L.1 1M.1 .5L.46 .48', A: 'M.03 1L.31 0L.6 1M.12 .66L.5 .64', I: 'M.31 0L.31 1', T: 'M.02 .03L.6 .02M.31 .03L.3 1', S: 'M.53 .13C.4 -.05 .08 -.02 .09 .24C.1 .5 .54 .46 .55 .76C.54 1.06 .16 1.04 .04 .86', ' ': '',
};
function hand(c, s, x, y, w, h, pitch, width, color, rnd) {      // written by hand: x, y the top left; cm
  c.strokeStyle = color; c.lineCap = c.lineJoin = 'round';
  [...s].forEach((k, i) => { const p = new Path2D(), m = new DOMMatrix([w / 0.62, 0, 0, h, x + i * pitch + (rnd() - 0.5) * 0.04 * h, y + (rnd() - 0.5) * 0.05 * h]); p.addPath(new Path2D(PEN[k] || ''), m); c.lineWidth = width * (0.93 + 0.14 * rnd()); c.stroke(p); });
}
const line = (c, color, width, ...p) => { c.beginPath(); p.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.strokeStyle = color; c.lineWidth = width; c.lineCap = 'round'; c.stroke(); };
const scribble = (c, x, y, w, rnd, color, width = 0.16) => { c.beginPath(); c.moveTo(x, y); for (let q = x; q < x + w; q += 0.42) c.lineTo(q, y + (rnd() - 0.5) * 0.55); c.strokeStyle = color; c.lineWidth = width; c.lineJoin = 'round'; c.stroke(); };      // a line of writing nobody can read

// ───────────── What is drawn in the texture. w, h in cm
const FACE = {
  papers(c, w, h, rnd, note) {             // everything pinned to a board but the note, and the shadows, that of the note too. Nothing round them: there the cork shows
    const sheet = (x, y, a, b, turn, fill, f) => { c.save(); c.translate(x, y); c.rotate(turn); c.shadowColor = '#000000a0'; c.shadowBlur = 0.7 * ART.sheet.density.papers; c.shadowOffsetX = 2; c.shadowOffsetY = 4; c.fillStyle = fill; c.fillRect(-a / 2, -b / 2, a, b); c.shadowColor = 'transparent'; const g = c.createLinearGradient(0, -b / 2, 0, b / 2); g.addColorStop(0, '#00000014'); g.addColorStop(0.5, '#ffffff10'); g.addColorStop(1, '#0000001c'); c.fillStyle = g; c.fillRect(-a / 2, -b / 2, a, b); if (f) f(a, b); c.restore(); };
    const pin = (x, y, k) => { c.save(); c.shadowColor = '#000000b0'; c.shadowBlur = 3; c.shadowOffsetX = 3; c.shadowOffsetY = 5; c.beginPath(); c.arc(x, y, 0.62, 0, TAU); c.fillStyle = k; c.fill(); c.restore(); c.beginPath(); c.arc(x - 0.18, y - 0.2, 0.2, 0, TAU); c.fillStyle = '#ffffffa0'; c.fill(); };
    const rows = (n, ink) => (a, b) => { for (let i = 0; i < n; i++) scribble(c, -a / 2 + 1.2, -b / 2 + 2.4 + i * (b - 3.4) / n, (a - 2.6) * (i === n - 1 ? 0.55 : 0.8 + 0.2 * rnd()), rnd, ink); }, t = k => (rnd() - 0.5) * k, pins = ['#c8402f', '#2f6fb0', '#e8e4d8', '#3c8a52'], some = () => pins[Math.floor(rnd() * 4)];
    const list = [
      [15 + t(2), 20 + t(2), 14, 19, '#e9e5d6', rows(8, '#55585c')], [15 + t(3), 45 + t(2), 17, 11, '#d9dfe2', rows(4, '#5a5f70')],
      [66 + t(2), 17 + t(2), 13, 17, '#efe9d2', (a, b) => { line(c, '#a34836', 0.5, [-a / 2 + 1.5, -b / 2 + 2.4], [a / 2 - 4, -b / 2 + 2.4]); rows(6, '#6a655c')(a, b - 1); }], [66 + t(3), 44 + t(3), 11, 8, '#c9d8c0', null], [36 + t(3), 50 + t(1), 12, 9, '#e6dccb', rows(3, '#7a6a55')], [34 + t(2), 10 + t(1), 9, 7, '#dfc9c0', null],
    ];
    for (const [x, y, a, b, fill, f] of list) { const turn = t(0.16); sheet(x, y, a, b, turn, fill, f); pin(x + Math.sin(turn) * (b / 2 - 1), y - (b / 2 - 1.1), some()); }
    sheet(w / 2 + note.du, h / 2 - note.dz, note.size, note.size, -note.turn, '#8a7a2c');      // covered by the note itself, which is painted from its own, finer picture
  },
  note(c, w, h, rnd, number, code) {
    const N = ART.note, g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#e9c93a'); g.addColorStop(0.16, '#f6dc55'); g.addColorStop(0.75, '#fbe673'); g.addColorStop(1, '#e6cb4c'); c.fillStyle = g; c.fillRect(-2, -2, w + 4, h + 4);
    const [th, ty] = N.title, title = `LOCKER ${number}`, tp = (w - 2) / title.length, [dw, dh, dp, dy] = N.digit, x0 = (w - dw - dp * (code.length - 1)) / 2;
    hand(c, title, 1.1, ty, tp * 0.78, th, tp, 0.46, '#23262e', rnd); hand(c, code, x0, dy, dw, dh, dp, 0.78, '#1b1d26', rnd); line(c, '#1b1d26', 0.34, [x0 + 0.4, 13.75], [w / 2, 13.6], [w - x0 - 0.2, 13.85]);
  },
  plate(c, w, h, rnd, number, own) {       // enamel: dark figures on cream
    c.fillStyle = '#5a5e60'; c.fillRect(-2, -2, w + 4, h + 4); c.fillStyle = own ? '#f4f0e2' : '#e9e6da'; c.beginPath(); c.roundRect(0.5, 0.5, w - 1, h - 1, 0.9); c.fill(); c.strokeStyle = '#22262a'; c.lineWidth = 0.28; c.beginPath(); c.roundRect(1.1, 1.1, w - 2.2, h - 2.2, 0.6); c.stroke();
    c.fillStyle = '#16191c'; c.textAlign = 'center'; c.textBaseline = 'alphabetic'; c.font = '800 13.6px system-ui, sans-serif'; const s = String(number), k = Math.min(1, (w - 5) / c.measureText(s).width); c.save(); c.translate(w / 2, h / 2 + 4.85); c.scale(k, 1); c.fillText(s, 0, 0); c.restore();
    for (const x of [2.2, w - 2.2]) { c.beginPath(); c.arc(x, h / 2, 0.42, 0, TAU); c.fillStyle = '#8d9294'; c.fill(); line(c, '#3a3e40', 0.12, [x - 0.25, h / 2 - 0.15], [x + 0.25, h / 2 + 0.15]); }
  },
  tape(c, w, h, rnd) {                     // masking tape, torn at both ends; around it nothing
    const y0 = 0.25, y1 = h - 0.25; c.beginPath(); c.moveTo(1, y0); c.lineTo(w - 1, y0); for (let i = 1; i <= 9; i++) c.lineTo(w - 0.4 - rnd() * 0.9, y0 + (y1 - y0) * i / 9); c.lineTo(1, y1); for (let i = 8; i >= 0; i--) c.lineTo(0.4 + rnd() * 0.9, y0 + (y1 - y0) * i / 9); c.closePath(); c.fillStyle = '#e7dcb4'; c.fill(); c.save(); c.clip();
    for (let i = 0; i < 46; i++) line(c, rnd() < 0.5 ? '#c9ba8a50' : '#fff6d860', 0.1 + 0.2 * rnd(), [rnd() * w, -1], [rnd() * w * 0.02 + i * w / 46, h + 1]); c.restore();
    const s = 'FACILITIES', p = (w - 3.4) / s.length; hand(c, s, 1.9, 0.95, p * 0.72, h - 1.95, p, 0.46, '#1d2026', rnd);
  },
  doc(c, w, h, rnd) {                      // a folder, a typed sheet clipped to it, a red stamp
    c.fillStyle = '#c79d5e'; c.fillRect(-2, -2, w + 4, h + 4); line(c, '#a57d43', 0.2, [0.5, 0.3], [0.5, h]); c.save(); c.shadowColor = '#00000090'; c.shadowBlur = 8; c.shadowOffsetY = 4; c.fillStyle = '#f7f4ea'; c.fillRect(1.8, 1.6, w - 3.2, h - 3); c.restore();
    c.fillStyle = '#262b33'; c.fillRect(3.6, 4.2, 9, 1.1); c.fillStyle = '#7d858c'; c.fillRect(3.6, 6, 6, 0.5); for (let i = 0; i < 13; i++) { if (i === 5) continue; let x = 3.6; const y = 8.4 + i * 1.32, end = i === 4 || i === 12 ? 11 : w - 3.6; while (x < end) { const l = 0.7 + 2.2 * rnd(); c.fillStyle = '#4d5359'; c.fillRect(x, y, Math.min(l, end - x), 0.42); x += l + 0.4; } }
    c.save(); c.translate(w - 7.2, h - 5.6); c.rotate(-0.24); c.strokeStyle = '#b3271fd0'; c.lineWidth = 0.4; c.strokeRect(-3.8, -1.7, 7.6, 3.4); c.fillStyle = '#b3271fc0'; c.fillRect(-2.9, -0.75, 5.8, 1.5); c.restore();
    c.strokeStyle = '#8b9196'; c.lineWidth = 0.24; c.beginPath(); c.roundRect(w - 7, 0.3, 1.7, 4.6, 0.85); c.stroke(); c.beginPath(); c.roundRect(w - 6.7, 1.1, 1.1, 3, 0.55); c.stroke();
  },
  drum(c, w, h) {                          // half a drum, a nought in the middle
    c.fillStyle = '#e4e2d6'; c.fillRect(-2, -2, w + 4, h + 4); c.fillStyle = '#16181b'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = '800 1.12px system-ui, sans-serif'; [8, 9, 0, 1, 2].forEach((k, i) => { c.fillText(String(k), w / 2, (i + 0.5) * h / 5 + 0.04); line(c, '#8a8a80', 0.05, [0, i * h / 5], [w, i * h / 5]); }); },
};

export function createLockers(ctx, view) {      // view: the game's; only what never changes is read here
  const { gl, look, layout, kit } = ctx, B = view.building, { lockers, boards } = B, A = ART, g = kit.glsl, C = look.office.lockers, N = look.office.notice, { norm3, cross } = kit, nL = lockers.length, nB = boards.length, nI = nL + nB, P = B.fit.notice.planter, S = A.board;
  const first = B.stations.length + B.shelves.length;      // the number of the first locker, as view.aim counts them: stations, shelves, lockers, boards

  // ───────────── Which side each door hinges on: the right, if nothing stands where it swings to
  const { W, H } = layout.world, blocked = (x, y) => x < 0 || y < 0 || x > W || y > H || B.walls.some(w => x > w.x0 && x < w.x1 && y > w.y0 && y < w.y1);
  const hinge = lockers.map(L => { const free = s => { let k = 0; for (; k < A.door.snag; k++) for (const d of [L.depth + 4, L.depth + 24, L.depth + 44]) { const u = s * (L.w / 2 + k); if (blocked(L.x - L.ny * u + L.nx * d, L.y + L.nx * u + L.ny * d)) return k; } return k; }; const [r, l] = [free(1), free(-1)]; return r >= A.door.snag || r >= l ? 1 : -1; });

  // ───────────── The notes: where they hang, and where on the wall their digits are
  const K = A.note, notes = boards.map((o, b) => {
    const rnd = layout.rng(31 + b * 17 + Math.round(o.x + o.y)), du = K.u + (rnd() - 0.5) * 3, dz = K.up + (rnd() - 0.5) * 2, turn = (rnd() - 0.5) * 2 * K.tilt * Math.PI / 180, c = Math.cos(turn), s = Math.sin(turn), [w, h, pitch, top] = K.digit, x0 = (K.size - w - pitch * 2) / 2;
    const digits = [0, 1, 2].map(i => { const x = x0 + i * pitch + w / 2 - K.size / 2, y = K.size / 2 - top - h / 2; return [du + x * c - y * s, o.z + dz + x * s + y * c, w / 2 + 0.6, h / 2 + 0.5]; });
    return { u: du, z: o.z + dz, half: K.size / 2, digits, du, dz, turn, size: K.size };
  });
  const ivy = nB ? createIvy(ctx, boards, P, notes) : null;

  // ───────────── The texture: cells in rows, the highest first
  const cells = {}, D = A.sheet.density, cell = (name, w, h, density, kind, ...args) => { cells[name] = { w, h, pw: Math.round(w * density), ph: Math.round(h * density), kind, args, x: 0, y: 0 }; };
  boards.forEach((o, b) => { cell('papers' + b, o.w, o.h, D.papers, 'papers', notes[b]); cell('note' + b, K.size, K.size, D.note, 'note', o.number, o.code); });
  lockers.forEach((o, k) => cell('plate' + k, A.plate.w, A.plate.h, D.plate, 'plate', o.number, !o.lock)); cell('tape', A.tape.w, A.tape.h, D.tape, 'tape'); cell('doc', A.paper.w, A.paper.h, D.doc, 'doc'); cell('drum', A.lock.drum, Math.PI * A.lock.r, D.drum, 'drum');
  const G = A.sheet.gutter, SW = A.sheet.width; let px = 0, py = 0, row = 0;
  for (const c of Object.values(cells).sort((a, b) => b.ph - a.ph)) { const w = c.pw + 2 * G, h = c.ph + 2 * G; if (px + w > SW) { px = 0; py += row; row = 0; } c.x = px + G; c.y = py + G; px += w; row = Math.max(row, h); }
  const SH = Math.ceil((py + row) / 8) * 8, sheet = document.createElement('canvas'), c2 = sheet.getContext('2d'), tex = gl.createTexture(); sheet.width = SW; sheet.height = SH;
  Object.values(cells).forEach((c, i) => { c2.save(); c2.beginPath(); c2.rect(c.x - G, c.y - G, c.pw + 2 * G, c.ph + 2 * G); c2.clip(); c2.translate(c.x, c.y); c2.scale(c.pw / c.w, c.ph / c.h); FACE[c.kind](c2, c.w, c.h, layout.rng(500 + i * 13), ...c.args); c2.restore(); });
  gl.bindTexture(gl.TEXTURE_2D, tex); gl.texStorage2D(gl.TEXTURE_2D, A.sheet.levels + 1, gl.SRGB8_ALPHA8, SW, SH); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, sheet); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.generateMipmap(gl.TEXTURE_2D); sheet.width = sheet.height = 1;
  const aniso = gl.getExtension('EXT_texture_filter_anisotropic'); for (const [k, q] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, q); if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
  const uvOf = name => { const c = cells[name]; return [c.x / SW, (c.y + c.ph) / SH, (c.x + c.pw) / SW, c.y / SH]; };      // left, foot, right, top

  // ───────────── Geometry. Vertex: place 3, normal 3 | item, material, how open to the light, on the door | place in the texture 2, place on the note 2 | colour or seed, spare
  const v = [], ix = []; let item = 0, onDoor = 0;
  const put = (p, n, m, open = 1, uv = [0, 0], q = [0, 0], k = 0) => { v.push(...p, ...n, item, m, open, onDoor, uv[0], uv[1], q[0], q[1], k, 0); return v.length / STRIDE - 1; };
  const quad = (p, n, m, open = 1, uv = null, q = null, k = 0) => { const i = p.map((e, j) => put(e, n, m, Array.isArray(open) ? open[j] : open, uv ? uv[j] : undefined, q ? q[j] : undefined, k)); ix.push(i[0], i[1], i[2], i[0], i[2], i[3]); };
  const pic = (u0, u1, d, z0, z1, m, name, open = 1, d1 = d) => { const [a, b, c, t] = uvOf(name), l = Math.hypot(d1 - d, z1 - z0); quad([[u0, d, z0], [u1, d, z0], [u1, d1, z1], [u0, d1, z1]], [0, (z1 - z0) / l, (d - d1) / l], m, open, [[a, b], [c, b], [c, t], [a, t]]); };
  function box(u0, u1, d0, d1, z0, z1, m, e = 0, { back = false, open = 1, k = 0 } = {}) {      // as in _building_fittings.js: the front's edges bevelled by e
    if (u0 > u1) [u0, u1] = [u1, u0]; const f = d1 - e, a = u0 + e, b = u1 - e, c = z0 + e, t = z1 - e, h = Math.SQRT1_2, q = (p, n) => quad(p, n, m, open, null, null, k);
    q([[a, d1, c], [b, d1, c], [b, d1, t], [a, d1, t]], [0, 1, 0]); q([[u0, d0, z0], [u0, f, z0], [u0, f, z1], [u0, d0, z1]], [-1, 0, 0]); q([[u1, d0, z0], [u1, f, z0], [u1, f, z1], [u1, d0, z1]], [1, 0, 0]);
    q([[u0, d0, z0], [u1, d0, z0], [u1, f, z0], [u0, f, z0]], [0, 0, -1]); q([[u0, d0, z1], [u1, d0, z1], [u1, f, z1], [u0, f, z1]], [0, 0, 1]); if (back) q([[u0, d0, z0], [u1, d0, z0], [u1, d0, z1], [u0, d0, z1]], [0, -1, 0]);
    if (e) { q([[u0, f, z0], [a, d1, c], [a, d1, t], [u0, f, z1]], [-h, h, 0]); q([[u1, f, z0], [b, d1, c], [b, d1, t], [u1, f, z1]], [h, h, 0]); q([[u0, f, z0], [u1, f, z0], [b, d1, c], [a, d1, c]], [0, h, -h]); q([[u0, f, z1], [u1, f, z1], [b, d1, t], [a, d1, t]], [0, h, h]); }
  }
  function tube(path, r, sides, m, open = 1, k = 0) {      // closed at both ends; r: one radius, or one for each point
    let side = [0.36, 0.48, 0.8], was = null; const R = i => (Array.isArray(r) ? r[i] : r), n = path.length;
    path.forEach((p, i) => { const a = path[Math.max(0, i - 1)], b = path[Math.min(n - 1, i + 1)], t = norm3(b.map((e, j) => e - a[j])), y = norm3(cross(t, side)); side = cross(y, t); const x = side, now = Array.from({ length: sides + 1 }, (_, j) => { const q = j / sides * TAU, w = [0, 1, 2].map(e => x[e] * Math.cos(q) + y[e] * Math.sin(q)); return put(p.map((e, h) => e + w[h] * R(i)), w, m, open, undefined, undefined, k); });
      if (was) for (let j = 0; j < sides; j++) ix.push(was[j], was[j + 1], now[j + 1], was[j], now[j + 1], now[j]); was = now;
      if (!i || i === n - 1) { const w = t.map(e => (i ? e : -e)), o = put(p, w, m, open, undefined, undefined, k), rim = now.map(j => put(v.slice(j * STRIDE, j * STRIDE + 3), w, m, open, undefined, undefined, k)); for (let j = 0; j < sides; j++) ix.push(o, rim[j], rim[j + 1]); } });
  }
  const rod = (a, b, r, sides, m, open, k) => tube([a, b], r, sides, m, open, k);

  // ── the lockers
  const F = A.body, hu = B.fit.locker.w / 2 - F.flange + A.door.gap, foot = F.plinth + F.flange, head = L => L.h - F.flange;
  lockers.forEach((L, k) => {
    item = k; onDoor = 0; const w = L.w / 2, t = F.sheet, f = F.front, s = hinge[k], top = head(L), rnd = layout.rng(4400 + L.number * 31 + Math.round(L.x * 3 + L.y * 7)), I = A.inside, in0 = -w + t, in1 = w - t;
    // the cabinet: outside, the frame round the door, inside
    quad([[-w, 0, F.plinth], [-w, f, F.plinth], [-w, f, L.h], [-w, 0, L.h]], [-1, 0, 0], M.PAINT); quad([[w, 0, F.plinth], [w, f, F.plinth], [w, f, L.h], [w, 0, L.h]], [1, 0, 0], M.PAINT); quad([[-w, 0, L.h], [w, 0, L.h], [w, f, L.h], [-w, f, L.h]], [0, 0, 1], M.PAINT);
    for (const q of [-1, 1]) quad([[q * w, f, F.plinth], [q * (w - F.flange), f, F.plinth], [q * (w - F.flange), f, L.h], [q * w, f, L.h]], [0, 1, 0], M.PAINT);
    for (const [a, b] of [[F.plinth, foot], [top, L.h]]) quad([[-w + F.flange, f, a], [w - F.flange, f, a], [w - F.flange, f, b], [-w + F.flange, f, b]], [0, 1, 0], M.PAINT);
    box(-w + 1, w - 1, 0, f - F.foot, 0, F.plinth, M.DARK); quad([[-w, 0, F.plinth], [w, 0, F.plinth], [w, f, F.plinth], [-w, f, F.plinth]], [0, 0, -1], M.DARK);
    const e = w - F.flange, r = f - 2.2; for (const q of [-1, 1]) { quad([[q * e, f, foot], [q * e, r, foot], [q * e, r, top], [q * e, f, top]], [-q, 0, 0], M.INNER, 0.7); quad([[q * e, r, foot], [q * in1, r, foot], [q * in1, r, top], [q * e, r, top]], [0, -1, 0], M.INNER, 0.5); quad([[q * in1, 0, F.plinth], [q * in1, r, F.plinth], [q * in1, r, L.h - t], [q * in1, 0, L.h - t]], [-q, 0, 0], M.INNER, [0.55, 0.95, 0.95, 0.55]); }
    for (const [z, q] of [[foot, 1], [top, -1]]) quad([[-e, f, z], [e, f, z], [e, r, z], [-e, r, z]], [0, 0, q], M.INNER, 0.7);
    quad([[in0, t, F.plinth], [in1, t, F.plinth], [in1, t, L.h - t], [in0, t, L.h - t]], [0, 1, 0], M.INNER, 0.62); quad([[in0, 0, foot - 0.4], [in1, 0, foot - 0.4], [in1, r, foot - 0.4], [in0, r, foot - 0.4]], [0, 0, 1], M.INNER, [0.45, 0.45, 0.8, 0.8]); quad([[in0, 0, L.h - t], [in1, 0, L.h - t], [in1, r, L.h - t], [in0, r, L.h - t]], [0, 0, -1], M.INNER, 0.45);
    // shelf, hook, the push light, the papers
    box(in0, in1, 0, I.deep, I.shelf - I.thick, I.shelf, M.INNER, 0.2, { open: 0.85 }); tube([[0, t, I.hook], [0, 5, I.hook - 0.6], [0, 7, I.hook - 0.4], [0, 7.8, I.hook + 1.4]], 0.45, 8, M.STEEL, 0.8); box(-1.4, 1.4, t, t + 0.5, I.hook - 2.4, I.hook + 2.4, M.STEEL, 0.1, { open: 0.8 });
    const Q = A.paper, pu = s * Q.u; rod([pu, t, I.lamp.z], [pu, t + I.lamp.out, I.lamp.z], I.lamp.r + 0.5, 20, M.STEEL, 0.8); rod([pu, t + I.lamp.out - 0.2, I.lamp.z], [pu, t + I.lamp.out + 0.35, I.lamp.z], I.lamp.r, 20, M.LAMP);
    { const z0 = I.shelf + 0.05, z1 = z0 + Math.sqrt(Q.h ** 2 - (Q.d[0] - Q.d[1]) ** 2), a = pu - Q.w / 2, b = pu + Q.w / 2, [d0, d1] = Q.d, h = Q.thick; pic(a, b, d0, z0, z1, M.PAPER, 'doc', 1, d1);
      quad([[a, d0, z0], [a, d0 - h, z0], [a, d1 - h, z1], [a, d1, z1]], [-1, 0, 0], M.BOX, 0.8, null, null, 3); quad([[b, d0, z0], [b, d0 - h, z0], [b, d1 - h, z1], [b, d1, z1]], [1, 0, 0], M.BOX, 0.8, null, null, 3); quad([[a, d1, z1], [b, d1, z1], [b, d1 - h, z1], [a, d1 - h, z1]], [0, 0, 1], M.BOX, 1, null, null, 3); }
    // one or two things of its owner
    const bag = A.props.slice(), many = A.propCount[0] + Math.floor(rnd() * (A.propCount[1] - A.propCount[0] + 1)), tint = rnd() * 3 | 0;
    const PROP = {
      mug() { const u = s * 13.5, d = 17, z = I.shelf, p = [[2.6, 0], [3.7, 0.4], [3.9, 1], [3.9, 9]]; tube(p.map(q => [u, d, z + q[1]]), p.map(q => q[0]), 20, M.MUG, 1, tint); rod([u, d, z + 8.6], [u, d, z + 9.05], 3.35, 20, M.DARK, 0.5); tube(Array.from({ length: 9 }, (_, i) => { const a = -1.3 + i / 8 * 2.6; return [u + s * (3.6 + Math.cos(a) * 2.3), d, z + 5 + Math.sin(a) * 2.7]; }), 0.5, 7, M.MUG, 1, tint); },
      jacket() { let z = foot - 0.4; for (const [x, y, h, o] of [[15, 25, 4.4, 0], [14.6, 24, 4, 0.7], [14, 23, 3.4, -0.6]]) { box(o - x, o + x, 31 - y, 31 + o * 0.6, z, z + h, M.CLOTH, 1.3, { k: tint, open: 0.9 }); z += h - 0.3; } tube([[-9, 27, z + 0.2], [-3, 29.5, z + 0.9], [3, 29.5, z + 0.9], [9, 27, z + 0.2]], 1.5, 8, M.CLOTH, 1, tint); },
      lunchbox() { const u = -s * 6, z = foot - 0.4, d0 = 14, d1 = 30; box(u - 12, u + 12, d0, d1, z, z + 9.5, M.BOX, 0.9, { k: tint }); box(u - 12.3, u + 12.3, d0, d1 + 0.4, z + 9.5, z + 14, M.BOX, 1.2, { k: tint }); for (const q of [-7, 7]) box(u + q - 1.3, u + q + 1.3, d1, d1 + 1.1, z + 7.6, z + 11.4, M.STEEL, 0.2); tube([[u - 5, 22, z + 13.8], [u - 5, 22, z + 16], [u + 5, 22, z + 16], [u + 5, 22, z + 13.8]], 0.7, 8, M.DARK); },
    };
    const chosen = []; for (let i = 0; i < many; i++) chosen.push(bag.splice(Math.floor(rnd() * bag.length), 1)[0]); if (chosen.includes('jacket') && chosen.includes('lunchbox')) chosen[chosen.indexOf('lunchbox')] = 'mug'; for (const q of chosen) PROP[q]();      // both would lie on the floor

    // the door, as it is when shut
    const O = A.door, a = -e + O.gap, b = e - O.gap, z0 = foot + O.gap, z1 = top - O.gap, Y = A.plate, V = A.vent, J = A.handle, X = A.lock, away = -s; onDoor = 1;
    box(a, b, f - O.thick, f, z0, z1, M.PAINT, O.edge); quad([[a, f - O.thick, z0], [b, f - O.thick, z0], [b, f - O.thick, z1], [a, f - O.thick, z1]], [0, -1, 0], M.INNER, 1);
    for (let i = 0; i < V.rows; i++) { const z = V.z[0] + (V.z[1] - V.z[0]) * i / (V.rows - 1), h = V.high, l = Math.hypot(h, V.out); quad([[-V.half, f + 0.05, z - h / 2 - 0.9], [V.half, f + 0.05, z - h / 2 - 0.9], [V.half, f + 0.05, z - h / 2], [-V.half, f + 0.05, z - h / 2]], [0, 1, 0], M.DARK); quad([[-V.half, f + V.out, z - h / 2], [V.half, f + V.out, z - h / 2], [V.half, f, z + h / 2], [-V.half, f, z + h / 2]], [0, h / l, V.out / l], M.PAINT); quad([[-V.half, f, z - h / 2], [V.half, f, z - h / 2], [V.half, f + V.out, z - h / 2], [-V.half, f + V.out, z - h / 2]], [0, 0, -1], M.PAINT, 0.5);
      for (const q of [-1, 1]) quad([[q * V.half, f, z - h / 2], [q * V.half, f + V.out, z - h / 2], [q * V.half, f, z + h / 2], [q * V.half, f, z + h / 2]], [q, 0, 0], M.PAINT, 0.8); }
    box(-Y.w / 2, Y.w / 2, f, f + Y.proud - 0.02, Y.z - Y.h / 2, Y.z + Y.h / 2, M.STEEL, 0.1); pic(-Y.w / 2 + 0.1, Y.w / 2 - 0.1, f + Y.proud, Y.z - Y.h / 2 + 0.1, Y.z + Y.h / 2 - 0.1, M.SHEET, 'plate' + k);
    { const u = away * J.u, x = J.w / 2, y = J.h / 2, m = J.rim; quad([[u - x, f + 0.05, J.z - y], [u + x, f + 0.05, J.z - y], [u + x, f + 0.05, J.z + y], [u - x, f + 0.05, J.z + y]], [0, 1, 0], M.DARK, [1, 1, 0.3, 0.3]); for (const q of [-1, 1]) { box(u + q * (x + m / 2) - m / 2, u + q * (x + m / 2) + m / 2, f, f + J.proud, J.z - y - m, J.z + y + m, M.STEEL, 0.2); box(u - x, u + x, f, f + J.proud, J.z + q * (y + m / 2) - m / 2, J.z + q * (y + m / 2) + m / 2, M.STEEL, 0.2); } box(u - x + 0.7, u + x - 0.7, f, f + J.bar, J.z - 1.5, J.z + y - 0.5, M.STEEL, 0.35); }
    if (L.lock) {                          // its lock. The drums stand at noughts: the code is not to be had here
      const u = away * X.u, x = X.w / 2, y = X.h / 2, q0 = X.pitch * 1.5 + 0.1, front = f + X.proud, slot = 1.35; box(u - x, u + x, f, front - 0.5, X.z - y, X.z + y, M.STEEL, 0.3);      // its plate, and a cover with a window
      for (const q of [-1, 1]) { box(u - x + 0.4, u + x - 0.4, front - 0.5, front + 0.3, X.z + q * (slot + (y - slot - 0.3) / 2) - (y - slot - 0.3) / 2, X.z + q * (slot + (y - slot - 0.3) / 2) + (y - slot - 0.3) / 2, M.STEEL, 0.25); box(u + q * (q0 + (x - 0.4 - q0) / 2) - (x - 0.4 - q0) / 2, u + q * (q0 + (x - 0.4 - q0) / 2) + (x - 0.4 - q0) / 2, front - 0.5, front + 0.3, X.z - slot, X.z + slot, M.STEEL, 0.1); }
      const [l, z9, rr, zt] = uvOf('drum'), mid = (zt + z9) / 2; for (let i = -1; i <= 1; i++) { const c = u + i * X.pitch, h = X.drum / 2, was = []; for (let j = 0; j <= 14; j++) { const q = (j - 7) / 14 * 2.3, n = [0, Math.cos(q), Math.sin(q)], p = [c, f + X.proud + 0.75 - X.r + n[1] * X.r, X.z + n[2] * X.r]; was.push([p, n, mid - (z9 - zt) * q / Math.PI]); } for (let j = 0; j < 14; j++) { const [p, n, t0] = was[j], [p1, n1, t1] = was[j + 1], o = [put([p[0] - h, p[1], p[2]], n, M.DRUM, 1, [l, t0]), put([p[0] + h, p[1], p[2]], n, M.DRUM, 1, [rr, t0]), put([p1[0] + h, p1[1], p1[2]], n1, M.DRUM, 1, [rr, t1]), put([p1[0] - h, p1[1], p1[2]], n1, M.DRUM, 1, [l, t1])]; ix.push(o[0], o[1], o[2], o[0], o[2], o[3]); } }
    } else pic(-A.tape.w / 2, A.tape.w / 2, f + 0.12, A.tape.z - A.tape.h / 2, A.tape.z + A.tape.h / 2, M.TAPE, 'tape');
    onDoor = 0; for (const z of A.hinge.at) rod([s * hu, f + 0.35, z - A.hinge.half], [s * hu, f + 0.35, z + A.hinge.half], A.hinge.r, 10, M.STEEL);
  });

  // ── the boards, their planters
  boards.forEach((o, b) => {
    item = nL + b; const w = o.w / 2, h = o.h / 2, z = o.z, y = S.frame, n = notes[b], c = Math.cos(n.turn), s = Math.sin(n.turn), [l, d0, r, t] = uvOf('papers' + b);
    const on = (u, q) => { const x = u - n.du, e = q - n.dz; return [(x * c + e * s) / n.half, (-x * s + e * c) / n.half]; }, P4 = [[-w, -h], [w, -h], [w, h], [-w, h]];      // place on the note: -1 … 1 over it
    quad(P4.map(([u, q]) => [u, S.cork, z + q]), [0, 1, 0], M.BOARD, 1, [[l, d0], [r, d0], [r, t], [l, t]], P4.map(p => on(...p)));
    for (const q of [-1, 1]) { box(q * w, q * (w - y), 0, S.front, z - h, z + h, M.FRAME, 0.3); box(-w + y, w - y, 0, S.front, z + q * (h - y / 2) - y / 2, z + q * (h - y / 2) + y / 2, M.FRAME, 0.3); }
    // the trough, open at the top: outside, rim, inside, soil
    const T = A.planter, zb = P.z - P.h / 2, zt = P.z + P.h / 2, W2 = P.w / 2, Wb = W2 - T.taper[0], D1 = P.depth, Db = P.depth - T.taper[1], ln = (a, q) => norm3(a.map((e, i) => e * q[i])), m = T.thick, zs = zt - T.soil;
    quad([[-Wb, Db, zb], [Wb, Db, zb], [W2, D1, zt], [-W2, D1, zt]], norm3([0, P.h, -T.taper[1]]), M.ZINC); for (const q of [-1, 1]) quad([[q * Wb, 0, zb], [q * Wb, Db, zb], [q * W2, D1, zt], [q * W2, 0, zt]], norm3([q * P.h, 0, -T.taper[0]]), M.ZINC); quad([[-Wb, 0, zb], [Wb, 0, zb], [Wb, Db, zb], [-Wb, Db, zb]], [0, 0, -1], M.ZINC, 0.6);
    const L2 = T.lip; box(-W2 - L2, W2 + L2, D1 - m, D1 + L2, zt - T.rim, zt, M.ZINC, 0.35, { back: true }); for (const q of [-1, 1]) box(q * (W2 - m), q * (W2 + L2), 0, D1 - m, zt - T.rim, zt, M.ZINC, 0, { back: true }); box(-W2 + m, W2 - m, 0, m, zt - T.rim, zt, M.ZINC, 0);
    const G2 = 14; for (let i = 0; i < G2; i++) for (let j = 0; j < 4; j++) { const X2 = i2 => -W2 + m + (P.w - 2 * m) * i2 / G2, Y2 = j2 => m + (D1 - 2 * m) * j2 / 4, up = (a, e) => (a % G2 && e % 4 ? 0.9 * Math.sin(a * 2.7 + b) * Math.cos(e * 2.1 + a) + 0.5 : -0.2), p = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]]; quad(p.map(([a, e]) => [X2(a), Y2(e), zs + up(a, e)]), norm3([(up(i, j) - up(i + 1, j)) / 5, (up(i, j) - up(i, j + 1)) / 4.5, 1]), M.SOIL, p.map(([a, e]) => (a % G2 && e % 4 ? 1 : 0.5))); }
    for (const u of [-24, 24]) { box(u - 1.3, u + 1.3, 0, 0.6, zb - 5, zt - 2, M.FRAME, 0.1); box(u - 1.3, u + 1.3, 0.6, Db - 1, zb - 0.6, zb - 0.02, M.FRAME, 0.1); }      // what it stands on
  });

  const buf = kit.buffer(new Float32Array(v)), at = (b, stride) => (loc, size, offset) => ({ loc, size, buffer: b, stride, offset }), va = at(buf, STRIDE);
  const mesh = kit.mesh({ attributes: [va(0, 3, 0), va(1, 3, 3), va(2, 4, 6), va(3, 4, 10), va(4, 2, 14)], index: new Uint32Array(ix) });

  // What casts shadows: plain boxes a little inside the things, or they would shade their own fronts. Lockers no taller than the walls count for shadows (ART.casterHeight in building.js)
  const cv = [], ci = [], cast = (n, x, y0, y1, z0, z1) => { const o = cv.length / 4; for (let i = 0; i < 8; i++) cv.push(i & 1 ? x : -x, i & 2 ? y1 : y0, i & 4 ? z1 : z0, n); for (const [a, b, c, d] of [[0, 1, 3, 2], [4, 5, 7, 6], [0, 1, 5, 4], [2, 3, 7, 6], [0, 2, 6, 4], [1, 3, 7, 5]]) ci.push(o + a, o + b, o + c, o + a, o + c, o + d); };
  lockers.forEach((L, k) => cast(k, L.w / 2 - A.caster.inset, 0, F.front - A.caster.inset, 0, A.caster.top)); boards.forEach((o, b) => cast(nL + b, P.w / 2 - A.planter.taper[0], 0, P.depth - A.planter.taper[1], P.z - P.h / 2 + 1, P.z + P.h / 2 - A.planter.soil - 1));
  const castMesh = kit.mesh({ attributes: [{ loc: 0, size: 4, data: new Float32Array(cv) }], index: new Uint16Array(ci) });

  // ───────────── What lies over it, see-through. Vertex: place 3; item, kind; 4 numbers for the shader
  const s = [], si = [], T = { CRUST: 0, DARK: 1, GLOW: 2 }, lay = (p, n, k, q) => { s.push(...p, n, k, ...q); return s.length / 9 - 1; }, sheetOf = (P4, n, k, Q4) => { const i = P4.map((p, j) => lay(p, n, k, Q4[j])); si.push(i[0], i[1], i[2], i[0], i[2], i[3]); };
  const round = (n, x0, x1, y0, y1, [r, a], place) => { const hx = (x1 - x0) / 2, hy = (y1 - y0) / 2, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, X2 = hx + 3 * r, Y2 = hy + 3 * r, q = [[-X2, -Y2], [X2, -Y2], [X2, Y2], [-X2, Y2]]; sheetOf(q.map(([x, y]) => place(cx + x, cy + y)), n, T.DARK + (a + r * 10) / 1000, q.map(([x, y]) => [x, y, hx, hy])); };      // kind carries reach and strength behind the point
  lockers.forEach((L, k) => { const w = L.w / 2; round(k, -w, w, -40, L.h, A.dark.wall, (u, z) => [u, 0.3, z]); round(k, -w + 1, w - 1, -30, F.front - 1, A.dark.floor, (u, d) => [u, d, 0.5]); });
  boards.forEach((o, b) => {
    const n = nL + b, w = o.w / 2, h = o.h / 2, z0 = o.z - h, z1 = o.z + h; round(n, -P.w / 2, P.w / 2, P.z - P.h / 2, P.z + P.h / 2, A.dark.planter, (u, z) => [u, 0.25, z]);
    // the crust: a cloth over board and wall, steep at the board's edges
    const lines = (lo, a, c, hi) => { const q = [], span = (x, y, d) => { const m = Math.max(1, Math.round((y - x) / d)); for (let i = 0; i < m; i++) q.push(x + (y - x) * i / m); }; span(lo, a - 0.3, 6); q.push(a - 0.3); span(a - 0.05, c + 0.05, A.crust.step); q.push(c + 0.05); span(c + 0.3, hi, 6); q.push(hi); return q; };
    const us = lines(-55, -w, w, 55), zs = lines(55, z0, z1, 187), id = zs.map(z => us.map(u => { const on = Math.abs(u) <= w + 0.06 && Math.abs(z - o.z) <= h + 0.06; return lay([u, on ? S.front + A.crust.off : A.crust.wall, z], n, T.CRUST, [on ? 1 : 0, 0, 0, 0]); }));
    for (let j = 0; j + 1 < zs.length; j++) for (let i = 0; i + 1 < us.length; i++) si.push(id[j][i], id[j][i + 1], id[j + 1][i + 1], id[j][i], id[j + 1][i + 1], id[j + 1][i]);
  });
  lockers.forEach((L, k) => { const w = L.w / 2 - 3, h = 26, z = A.inside.shelf + 17, r = A.glow.reach, q = [[-w - r, -h - r], [w + r, -h - r], [w + r, h + r], [-w - r, h + r]]; sheetOf(q.map(([x, y]) => [x, F.front + 0.8, z + y]), k, T.GLOW, q.map(([x, y]) => [x, y, w, h])); });
  const buf2 = kit.buffer(new Float32Array(s)), sa = at(buf2, 9), over = kit.mesh({ attributes: [sa(0, 3, 0), sa(1, 2, 3), sa(2, 4, 5)], index: new Uint32Array(si) });

  // ───────────── Shaders
  const turn = A.door.open * Math.PI / 180, PLACE = `uniform vec4 uAt[${nI}]; uniform vec4 uItem[${nI}];      // where: x, y, the way it faces | a locker: how far open 0…1, side of its hinge, its own seed (below 0: the player's), looked at; a board: growth, how clear its air is, -, looked at
vec3 turnTo(vec3 q, vec4 at){ return vec3(vec2(-at.w, at.z)*q.x + at.zw*q.y, q.z); }
vec2 swing(vec2 p, vec4 I){ float a = -I.y*I.x*${g(turn)}, c = cos(a), s = sin(a); return vec2(p.x*c - p.y*s, p.x*s + p.y*c); }
`, SOOT = ivy ? ivy.soot : 'uniform highp sampler2D uSoot;\nvec4 sootAt(vec2 p, float b){ return vec4(0.0); }\nfloat sootLeft(float t, vec2 p, float G){ return 0.0; }\nvec3 sootColor(vec2 p, float k){ return vec3(0.0); }\n';
  const DOOR = `vec3 q = aPos; if (aM.w > 0.5) { vec2 h = vec2(I.y*${g(hu)}, ${g(F.front)}); q.xy = h + swing(q.xy - h, I); }`;
  const noteCells = boards.flatMap((_, b) => uvOf('note' + b)), Jb = A.paper, lampAt = [14, A.inside.lamp.z - 8];
  const prog = kit.program('lockers', PLACE + `layout(location=0) in vec3 aPos; layout(location=1) in vec3 aN; layout(location=2) in vec4 aM; layout(location=3) in vec4 aUv; layout(location=4) in vec2 aK;
out vec3 vW; out vec3 vN; out vec3 vP; out vec3 vQ; out vec4 vUv; out float vA; flat out ivec3 vM;
void main(){
  int i = int(aM.x + 0.5); vec4 I = uItem[i], at = uAt[i]; ${DOOR} vec3 n = aN; if (aM.w > 0.5) n.xy = swing(n.xy, I);
  vP = aPos; vQ = q; vN = turnTo(n, at); vW = vec3(at.xy, 0.0) + turnTo(q, at); vUv = aUv; vA = aM.z; vM = ivec3(i, int(aM.y + 0.5), int(aK.x + 0.5)); gl_Position = uVP*vec4(vW, 1.0);
}`, PLACE + SOOT + `
uniform sampler2D uSheet; uniform vec4 uNote[${Math.max(1, nB)}];
in vec3 vW; in vec3 vN; in vec3 vP; in vec3 vQ; in vec4 vUv; in float vA; flat in ivec3 vM; out vec4 o;
void main(){
  vec4 I = uItem[vM.x]; int m = vM.y; vec3 n = normalize(vN), v = normalize(uEye - vW), c, glow = vec3(0.0); float px = max(length(dFdx(vP)), length(dFdy(vP))), near = 1.0 - smoothstep(0.3, 1.2, px), gloss = ${g(C.gloss.paint)}, ao = vA, z = vP.z;
  vec2 dU = dFdx(vUv.xy), dV = dFdy(vUv.xy), nU = dFdx(vUv.zw), nV = dFdy(vUv.zw);
  float seed = abs(I.z), dirt = vnoise(vP.xz/9.0 + vP.y*0.3 + seed)*0.6 + 0.4*vnoise(vP.xz/2.3 + vP.y*0.4 + seed), lift = I.w;
  if (m == ${M.PAINT} || m == ${M.INNER}) {
    bool own = I.z < 0.0; c = own ? ${g(C.own)} : ${g(C.paint)}; vec2 f = abs(vN.z) > 0.7 ? vP.xy : vec2(vP.x + vP.y*1.7, z);
    if (m == ${M.INNER}) { c = mix(c, vec3(dot(c, vec3(0.33))), 0.25)*0.92; gloss *= 0.6; if (vP.y > ${g(F.front - A.door.thick - 0.1)} && abs(vN.z) < 0.5) { float rib = max(abs(vP.x) - 15.0, abs(z - 96.0) - 74.0); ao *= 1.0 - 0.22*exp(-abs(rib)/0.7); } }
    c *= 1.0 - ${g(C.wear)}*dirt*1.2;
    // dents: shallow bowls, seen by how they turn the light; more of them low down
    vec2 bow = vec2(0.0); for (int k = 0; k < 5; k++) { vec2 h = vec2(hash21(vec2(float(k), seed)), hash21(vec2(seed, float(k) + 7.0))), at = vec2((h.x - 0.5)*34.0, 14.0 + 130.0*h.y*h.y), e = (f - at)/(4.0 + 6.0*h.x); bow += e*exp(-dot(e, e)*1.6); }
    if (abs(vN.z) < 0.5) { vec3 side = normalize(cross(vec3(0.0, 0.0, 1.0), n)); n = normalize(n + (side*bow.x + vec3(0.0, 0.0, bow.y))*${g(C.dent)}); }
    // grime from the floor up, a scrape or two, bare steel and rust where shoes have been
    float low = exp(-max(z - ${g(F.plinth)}, 0.0)/22.0), streak = vnoise(vec2(f.x*0.9 + seed, z*0.07)); c = mix(c, ${g(C.grime)}, clamp(low*(0.35 + 0.9*dirt) + 0.16*smoothstep(0.55, 0.9, streak)*smoothstep(60.0, 0.0, z - 20.0), 0.0, 1.0)*${g(C.grimeShare)});
    float chip = smoothstep(0.70, 0.78, vnoise(f*vec2(0.9, 0.55) + seed*3.0)*0.55 + 0.45*vnoise(f*2.3))*smoothstep(46.0, 8.0, z)*(m == ${M.PAINT} ? 1.0 : 0.3); c = mix(c, mix(${g(C.rust)}, ${g(C.steel)}*0.7, vnoise(f*1.7)), chip);
    float scratch = smoothstep(0.93, 0.97, vnoise(vec2(f.x*0.12 + f.y*0.05, f.y*2.6 - f.x*0.5) + seed*9.0))*near; c = mix(c, c*1.45, 0.5*scratch);
    if (m == ${M.PAINT} && abs(vP.y - ${g(F.front)}) < 0.02) { vec2 e = abs(vec2(vP.x, z - ${g((foot + B.fit.locker.h - F.flange) / 2)})) - ${g([B.fit.locker.w / 2 - F.flange - A.door.gap / 2, (B.fit.locker.h - F.flange - foot) / 2 - A.door.gap / 2])}; ao *= 1.0 - 0.45*exp(-abs(max(e.x, e.y))/0.55); }      // the gap round the door
    if (abs(vN.z) < 0.5) ao *= 0.62 + 0.38*smoothstep(0.0, 34.0, z);
  } else if (m == ${M.DARK}) { c = ${g(C.dark)}*(0.6 + 0.8*vA); gloss = 0.05; ao = 1.0; }
  else if (m == ${M.STEEL}) { c = ${g(C.steel)}*(0.90 + 0.14*vnoise(vP.xz*vec2(0.6, 4.0)))*(1.0 - 0.25*dirt); gloss = ${g(C.gloss.metal)}; }
  else if (m == ${M.SHEET} || m == ${M.PAPER} || m == ${M.DRUM}) { c = textureGrad(uSheet, vUv.xy, dU, dV).rgb*(1.0 - 0.10*dirt); gloss = m == ${M.SHEET} ? 0.2 : m == ${M.DRUM} ? 0.3 : 0.05; if (m == ${M.PAPER}) glow = c*${g(C.docGain)}*${g(C.light)}*smoothstep(0.15, 0.9, I.x); if (m == ${M.DRUM}) ao = smoothstep(1.5, 0.75, abs(z - ${g(A.lock.z)}))*0.75 + 0.25; }
  else if (m == ${M.TAPE}) { vec4 t = textureGrad(uSheet, vUv.xy, dU, dV); if (t.a < 0.5) discard; c = t.rgb/t.a*(1.0 - 0.12*dirt); gloss = 0.08; }
  else if (m == ${M.CLOTH}) { c = (vM.z == 0 ? ${g(C.cloth[0])} : vM.z == 1 ? ${g(C.cloth[1])} : ${g(C.cloth[2])})*(0.72 + 0.35*vnoise(vP.xz*0.35 + vP.y*0.2) + 0.25*(vnoise(vec2(vP.x + vP.y, z)*3.0) - 0.5)*near); gloss = 0.0; }
  else if (m == ${M.MUG}) { c = vM.z == 0 ? ${g(C.mug[0])} : vM.z == 1 ? ${g(C.mug[1])} : ${g(C.mug[2])}; gloss = 0.8; }
  else if (m == ${M.BOX}) { c = (vM.z == 0 ? ${g(C.box[0])} : vM.z == 1 ? ${g(C.box[1])} : vM.z == 2 ? ${g(C.box[2])} : ${g(C.folder)})*(1.0 - 0.2*dirt); }
  else if (m == ${M.LAMP}) { o = vec4(applyHaze(${g(C.light)}*mix(${g(C.lampGain)}, ${g(C.lampFoul)}, fogAmount(vW))*smoothstep(0.1, 0.6, I.x), vW), 1.0); return; }
  else if (m == ${M.ZINC}) { vec2 q = vec2(vP.x, z + vP.y)/3.2, i = floor(q); float cellv = 9.0, id = 0.0; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 k = i + vec2(x, y), w = k + vec2(hash21(k), hash21(k + 19.0)); float e = dot(q - w, q - w); if (e < cellv) { cellv = e; id = hash21(k + 5.0); } }      // the crystals of galvanized steel
    c = ${g(N.zinc)}*mix(1.0, 0.86 + 0.28*id, 1.0 - smoothstep(0.8, 2.5, px))*(1.0 - 0.35*dirt); c = mix(c, ${g(N.soot[1])}, 0.35*smoothstep(0.45, 0.85, vnoise(vP.xz/6.0 + 3.0))); gloss = 0.55; if (vN.z < 0.5) ao *= 0.80 + 0.20*smoothstep(0.0, 8.0, vP.y); }
  else if (m == ${M.SOIL}) { c = ${g(N.soil)}*(0.55 + 0.6*vnoise(vP.xy*1.3) + 0.5*(vnoise(vP.xy*4.1) - 0.3)*near); gloss = 0.0; }
  else {                                                       // the board: frame, or cork with all that is pinned to it. The soot is painted last and hides all of it
    if (m == ${M.FRAME}) { c = ${g(N.frame)}*(0.94 + 0.08*vnoise(vec2(vP.x + z, vP.x - z)*vec2(0.3, 6.0))*near); gloss = 0.8; }
    else {
      float grain = vnoise(vP.xz*2.1)*0.5 + 0.5*vnoise(vP.xz*5.3 + 9.0), fleck = smoothstep(0.70, 0.80, vnoise(vP.xz*3.3 + 40.0)); c = mix(${g(N.cork[0])}, ${g(N.cork[1])}, mix(0.55, grain, near))*(1.0 - 0.45*fleck*near)*(0.93 + 0.14*vnoise(vP.xz/8.0)); gloss = 0.03;
      vec4 t = textureGrad(uSheet, vUv.xy, dU, dV); c = c*(1.0 - t.a) + t.rgb;
      vec4 K = uNote[vM.x - ${nL}]; vec2 q = vUv.zw, w = max(abs(nU) + abs(nV), 1e-4), e = clamp((1.0 - abs(q))/w + 0.5, 0.0, 1.0); c = mix(c, textureGrad(uSheet, mix(K.xy, K.zw, clamp(q, -1.0, 1.0)*0.5 + 0.5), nU*0.5*(K.zw - K.xy), nV*0.5*(K.zw - K.xy)).rgb, e.x*e.y);
      vec2 b = ${g([40 - S.frame, 30 - S.frame])} - abs(vec2(vP.x, z - ${g(B.fit.notice.z)})); ao *= 1.0 - 0.40*exp(-max(min(b.x, b.y), 0.0)/1.1);
    }
    vec4 K = sootAt(vP.xz, float(vM.x - ${nL})); float left = m == ${M.FRAME} && z < ${g(B.fit.notice.z - B.fit.notice.h / 2 - 1)} ? 0.0 : sootLeft(K.r, vP.xz, I.x);
    c = mix(c, sootColor(vP.xz, K.a), max(left, 0.45*(1.0 - smoothstep(K.r, K.r + 0.14, I.x))*smoothstep(1.0, 0.9, I.x)*K.b));      // a grey bloom stays for a while where it went
    gloss *= 1.0 - left; ao = mix(ao, 1.0, left);
  }
  // the push light inside an open locker
  if (vM.x < ${nL} && m != ${M.PAPER}) { vec3 L = vec3(I.y*${g(Jb.u)}, ${g(lampAt)}); vec3 to = L - vQ; float d = length(to), in1 = m == ${M.PAINT} ? 0.0 : smoothstep(${g(F.front + 3)}, ${g(F.front - 6)}, vQ.y); vec3 l = turnTo(to/d, uAt[vM.x]); glow += c*${g(C.light)}*(${g(C.lightGain)}*in1*smoothstep(0.1, 0.9, I.x)*(0.35 + 0.65*max(dot(n, l), 0.0))/(1.0 + d*d/520.0)); }
  if (n.z < -0.5) ao *= 0.75;
  bool within = vM.x < ${nL} && vQ.y < ${g(F.front - 1)} && abs(vP.x) < ${g(B.fit.locker.w / 2 - 0.5)} && vP.y == vQ.y && vP.z < ${g(B.fit.locker.h - 0.5)};      // in the cabinet, under its top
  float ndl = dot(n, uSunDir), sh = ndl <= 0.0 ? 0.0 : within ? ${g(C.within)} : sunShadow(vW, n); vec3 r = reflect(-v, n), col = shade(c, n, sh); vec2 out2 = normalize(n.xy + 1e-4);
  float f = 0.05 + 0.5*pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 5.0); col += gloss*(f*mix(uGroundAmbient*0.4, uZenith, smoothstep(-0.1, 0.8, r.z)) + uSunColor*(0.25 + 0.75*sh)*0.35*pow(max(dot(r, normalize(uSunDir + vec3(out2*0.9, 0.0))), 0.0), ${g(C.gloss.power)}));      // the lamps hang out in the room, not over the wall
  col = (col*ao*(1.0 + ${g(C.aimed)}*lift) + ${g(C.aimedAdd)}*lift)*roomLight(vW.xy) + glow*mix(1.0, ${g(C.glowFoul)}, fogAmount(vW)); o = vec4(applyHaze(col, vW), 1.0);
}`);
  const depth = kit.program('lockers depth', PLACE + `layout(location=0) in vec4 aPos;
void main(){ int i = int(aPos.w + 0.5); gl_Position = uSunVP*vec4(vec3(uAt[i].xy, 0.0) + turnTo(aPos.xyz, uAt[i]), 1.0); }`, 'void main(){}');
  const Z = A.crust, veil = kit.program('soot', PLACE + SOOT + `layout(location=0) in vec3 aPos; layout(location=1) in vec2 aM; layout(location=2) in vec4 aQ; out vec3 vW; out vec3 vP; out vec4 vQ; flat out vec2 vM;
void main(){
  int i = int(aM.x + 0.5); vec4 I = uItem[i]; vec3 q = aPos; bool hide = false; int k = int(aM.y + 0.01);
  if (k == ${T.CRUST}) { vec4 K = sootAt(q.xz, aM.x - ${g(nL)}); q.y += (${g(Z.least)} + ${g(Z.thick)}*K.a*K.a)*sootLeft(K.r, q.xz, I.x)*aQ.x; } else if (k == ${T.GLOW}) hide = I.x < 0.02;
  vP = q; vQ = aQ; vM = aM; vW = vec3(uAt[i].xy, 0.0) + turnTo(q, uAt[i]); gl_Position = hide ? vec4(2.0, 2.0, 2.0, 1.0) : uVP*vec4(vW, 1.0);
}`, PLACE + SOOT + `in vec3 vW; in vec3 vP; in vec4 vQ; flat in vec2 vM; out vec4 o;      // colour times cover, cover
void main(){
  int i = int(vM.x + 0.5), k = int(vM.y + 0.01); vec4 I = uItem[i], at = uAt[i]; float see = 1.0 - fogAmount(vW);
  if (k == ${T.DARK}) { float pack = fract(vM.y)*100.0, r = floor(pack + 1e-3), a = (pack - r)*10.0; vec2 q = max(abs(vQ.xy) - vQ.zw, 0.0); float d = length(q); a *= exp(-d/r*1.4)*smoothstep(3.0*r, 1.5*r, d); o = vec4(0.0, 0.0, 0.0, a*see); return; }
  if (k == ${T.GLOW}) { vec2 q = max(abs(vQ.xy) - vQ.zw, 0.0); float d = length(q), h = clamp(1.0 - d/${g(A.glow.reach)}, 0.0, 1.0); vec2 e = abs(vQ.xy)/(vQ.zw + ${g(A.glow.reach)}); o = vec4(${g(C.light)}*(smoothstep(0.0, 1.0, I.x)*pow(h, ${g(A.glow.falloff)})*(1.0 - 0.6*max(e.x, e.y))*mix(${g(C.haloClear)}, ${g(C.haloFoul)}, airAt(vW.xy).r)*see), 0.0); return; }
  float b = vM.x - ${g(nL)}; vec2 p = vP.xz; vec4 K = sootAt(p, b); float left = sootLeft(K.r, p, I.x), cover = left*smoothstep(0.02, 0.55, K.b - 0.25*vnoise(p*1.9)*(1.0 - K.b)); float leaf = K.g*smoothstep(K.r - 0.05, K.r + 0.12, I.x)*${g(N.leafShade)};
  if (cover < 0.004 && leaf < 0.004) discard;
  // the lie of the crust: from its thickness, coarse from the map, fine from noise; it falls away at its edge
  const float e = 0.7; float hu = sootAt(p + vec2(e, 0.0), b).a - sootAt(p - vec2(e, 0.0), b).a, hz = sootAt(p + vec2(0.0, e), b).a - sootAt(p - vec2(0.0, e), b).a, px = max(length(dFdx(vP)), length(dFdy(vP))), fine = 1.0 - smoothstep(0.15, 0.6, px); vec2 s = vec2(hu, hz)*1.3; float f0 = vnoise(p*2.9); s += vec2(vnoise((p + vec2(0.12, 0.0))*2.9) - f0, vnoise((p + vec2(0.0, 0.12))*2.9) - f0)*2.2*fine;
  vec3 n = normalize(turnTo(vec3(-s.x, 1.0, -s.y), at)), c = sootColor(p, K.a)*(0.8 + 0.4*left); float ndl = dot(n, uSunDir), sh = ndl > 0.0 ? sunShadow(vW, n) : 0.0; vec3 col = applyFog(shade(c, n, sh)*(0.6 + 0.6*K.a)*(1.0 + ${g(C.aimed)}*I.w) + ${g(C.aimedAdd)}*0.6*I.w, vW);
  o = vec4(col*cover, 1.0 - (1.0 - cover)*(1.0 - leaf*see));
}`);

  // ───────────── State
  const where = new Float32Array([...lockers, ...boards].flatMap(o => [o.x, o.y, o.nx, o.ny])), state = new Float32Array(nI * 4), swing = new Float32Array(nL).fill(-1), green = new Float32Array(Math.max(1, nB) * 3); let planted = false;
  lockers.forEach((L, k) => { state[k * 4 + 1] = hinge[k]; state[k * 4 + 2] = (L.lock ? 1 : -1) * (1 + (L.number * 3.7 + L.x * 0.013 + L.y * 0.029) % 7); });
  const use = p => { gl.useProgram(p.p); gl.uniform4fv(p.u.uAt, where); if (p.u.uItem) gl.uniform4fv(p.u.uItem, state); if (ivy && p.u.uSoot) { gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, ivy.tex); gl.uniform1i(p.u.uSoot, 1); gl.activeTexture(gl.TEXTURE0); } };
  return {
    maps: ivy && ivy.maps, notes, hinge,    // for tests
    update(view, dt) {
      const Q = view.building, seen = view.aim.kind === 'station' ? view.aim.i - first : -1, k = dt > 0 ? 1 - Math.exp(-dt / A.aimed) : 1; planted = false;
      for (let i = 0; i < nI; i++) state[i * 4 + 3] += ((i === seen ? 1 : 0) - state[i * 4 + 3]) * k;
      for (let i = 0; i < nL; i++) { const to = Q.lockers[i].open ? 1 : 0; swing[i] = swing[i] < 0 || !(dt > 0) || to < swing[i] ? to : Math.min(to, swing[i] + dt / A.door.time); const t = swing[i]; state[i * 4] = t * t * (3 - 2 * t); }
      for (let b = 0; b < nB; b++) { const o = (nL + b) * 4, G = Q.boards[b].ivy; state[o] = G; state[o + 1] = Q.rooms[boards[b].zone].air; if (G >= 0) planted = true; green[b * 3] = G; green[b * 3 + 1] = state[o + 1]; green[b * 3 + 2] = state[o + 3]; }
    },
    drawShadow() { use(depth); castMesh.draw(); },
    drawOpaque() {
      use(prog); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(prog.u.uSheet, 0); if (prog.u.uNote && nB) gl.uniform4fv(prog.u.uNote, noteCells); mesh.draw();
      if (ivy && planted) ivy.draw(green);
    },
    drawTransparent() { gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); use(veil); over.draw(); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); },
    dispose() { mesh.dispose(); castMesh.dispose(); over.dispose(); if (ivy) ivy.dispose(); gl.deleteBuffer(buf); gl.deleteBuffer(buf2); gl.deleteTexture(tex); for (const p of [prog, depth, veil]) gl.deleteProgram(p.p); },
  };
}
