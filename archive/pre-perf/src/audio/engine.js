// All of the game's sound, synthesised with Web Audio: no files, no libraries. Nothing exists before the first resume(),
// which must come from a click or key press. director.js says what happened; this file only makes the noise.
import { createDirector } from './director.js';

// ───────────── Every level, pitch and timing ─────────────
// db: level in decibels (0 = full scale). Unless a comment says otherwise: Hz, seconds, cm/s; [a, b] = from a to b.
// "decay" is the time a note takes to fall 40 dB. Partials are [frequency ratio, db, decay]; together they add up to the note's level.
// Not here, because they are shapes rather than settings: how each envelope is drawn, the filters that colour the noise,
// the recipes of the hand-made grains, and the random spread between repeats (about ±20 %, or a few db).
export const SOUND = {
  master: {
    db: 0,                                 // everything: the one volume knob
    fade: 0.03,                            // how quickly mute closes and opens
    rumbleCut: 28,                         // nothing below this leaves the game
    threshold: -9, knee: 6, ratio: 6, attack: 0.002, release: 0.16,   // compressor: only the big moments and pile-ups reach it
    makeup: -3.31,                         // db: cancels the gain the browser's compressor adds by itself (measured)
    ceiling: -1,                           // db: hard ceiling of the output
    ceilingKnee: -4.4,                      // below this the ceiling changes nothing
  },
  reverb: {
    length: 0.9, decay: 0.55,              // a glade: short; decay = time to fall 40 dB
    preDelay: 0.012, lowCut: 350, highCut: 5200,   // airy: no boom, soft top
    near: -17, far: -7, ambience: -22,     // db sent by effects close by / by distant birds, crows, clanks / by wind, leaves, water, drone
  },
  noiseTrim: 8,                            // db added to every short noise burst so that its db reads like a note's
  voices: {                                // most voices at once; the oldest is faded out to make room
    'sweep-down': 2, 'sweep-lift': 2, flick: 2, banked: 8, bought: 2, planted: 2, refused: 1, cleared: 1, won: 1, 'mess-arrived': 1,
    knock: 12, step: 3, bird: 5, bee: 1, crow: 1, clank: 1, chorus: 14,
    steal: 0.012,                          // fade of a voice that is cut short
  },

  // Ambience. Everything here follows prog (0 polluted … 1 restored); [a, b] under "prog" = fades between these.
  wind: { db: -7.5, prog: [0.1, 0.95], band: [190, 420], q: 0.7, whistleDb: -5, whistle: [430, 640], whistleQ: 9 },   // band / whistle: pitch in a lull … in a gust
  gust: { every: [1.6, 4.5], lullDb: -10.5, glide: 0.9 },   // new gust strength (lullDb … 0) this often, eased over glide
  drone: { db: -42, prog: [0, 0.5], pitches: [57, 57.4] }, // the 0.4 Hz difference is the slow beating
  distant: { every: [8, 20], first: [4, 10], crows: 0.55, prog: [0, 0.5] },   // one far-off sound this often: a crow with this chance, else a clank; they fade out over prog
  clank: { db: -28, pitch: [310, 460], lowpass: 2200, hits: [1, 3], gap: [0.22, 0.5],
    partials: [[1, -1.9, 1.3], [2.32, -4.4, 1.0], [3.87, -6, 0.7], [5.21, -9.1, 0.45], [7.43, -14, 0.25]] },
  crow: { db: -15.5, caws: [2, 4], length: [0.2, 0.32], gap: 0.17, pitch: [540, 350], scoop: 0.85, scoopTime: 0.18,   // scoop: starts this much lower, for this part of the caw; each caw bends from … to
    formants: [[1150, 4, 0], [1900, 6, -3.1], [2900, 7, -10.5]], rasp: 68, raspDepth: 0.45 },            // formants: [Hz, Q, db]
  breeze: { db: -9.5, lullDb: -5.2, prog: [0.1, 0.9], lowCut: 1300, highCut: 6500, flutterEvery: [0.12, 0.4], flutterDb: -6.9, flutterGlide: 0.12 },
  trickle: { db: -28, prog: [0.35, 0.9], loop: 7, drops: 22, pitch: [480, 1500], rise: 1.35, length: [0.02, 0.07], hissDb: -26, hissBand: 1100 },   // drops per second
  bee: { db: -37, fromProg: 0.45, every: [12, 26], pitch: [228, 192], length: [3.2, 5], lowpass: 950, flutter: 23, flutterDepth: 5, second: 1.012 },   // pitch: coming … going; second: ratio of the second wing
  birds: { full: 0.85, arriveDb: -4.4, first: [0.5, 2.5],                  // full chorus at this prog; a newly arrived species calls within `first`, and quieter by arriveDb
    // every: seconds between calls when it has just arrived … in full chorus
    chirper: { db: -23, fromProg: 0.25, every: [9, 3.5], notes: [2, 5], pitch: [5600, 3700], length: 0.055, gap: 0.095, wave: 'sine', far: false },
    cuckoo:  { db: -29, fromProg: 0.42, every: [22, 13], pitch: [698, 554], length: [0.2, 0.3], gap: 0.33, repeats: [2, 3], pause: 1.25, sag: 0.985, far: true },
    triller: { db: -27, fromProg: 0.55, every: [16, 6.5], pitch: [3300, 4100], rate: 17, edgeDb: -9, length: [0.5, 1], wave: 'triangle', far: true },
    warbler: { db: -26, fromProg: 0.68, every: [18, 7], notes: [8, 15], pitch: [2300, 4600], length: [0.06, 0.14], wave: 'sine', far: false },
  },

  // Following the player's hands and feet
  scrape: {                                // bristles on the ground
    db: -6.5, fullSpeed: 330, speedCurve: 0.8,              // level at fullSpeed; below 1 the curve makes slow strokes louder
    loadDb: 4, loadPitch: 0.34,                            // a full load: this much louder, this fraction lower
    mud: { band: 2300, q: 0.55, depth: 0.95, db: 0 }, grass: { band: 4300, q: 0.4, depth: 0.55, db: -4 },   // depth: how much the catching chops the sound
    lowCut: 900, highCut: 6500, catches: [25, 40], catchSpeed: [0.85, 1.2], chopDb: 4, loop: 5, glide: 0.035,   // bristles catch this many times a second; catchSpeed: slow … fast strokes; chopDb: makes up for the chopping
  },
  knocks: {                                // litter bumping along
    db: -24, perPiece: 0.9, maxRate: 40, minPieces: 0.4,   // db: peak of an average grain; grains per second = perPiece × moving pieces, up to maxRate
    spread: 0.55, pitchVary: 0.16, levelVary: 8,           // pan, ± playback speed, db below
    variants: 6,
    paper: { length: 0.015, band: [4000, 9000], db: 0 },
    can: { decay: 0.06, pitch: [1800, 2300], partials: [[1, 0, 1], [1.47, -3.1, 0.8], [1.83, -5.2, 0.6]], db: -4 },   // inharmonic; here decay is relative
    plastic: { length: 0.05, ticks: 7, band: [2200, 6000], db: -2 },
    apple: { decay: 0.075, pitch: [235, 160], db: -2 },
    foam: { length: 0.03, pitch: [1150, 1650], db: -7 },
  },
  suction: {
    db: -20, curve: 1.4,                                   // level right at the machine with suction 1
    near: 110, rolloff: 1.5, pan: 0.75, centre: 120,                    // full level up to `near` cm, then 1/distance^rolloff; nearer than centre it moves to the middle
    air: [420, 900], airQ: 0.6, airDb: 12, hum: [76, 92], humDb: -9, harmonics: [0, -8, -13.2], glide: 0.15,   // pitches: idle … full suction
  },
  steps: {
    db: -18, rate: 1.9, atSpeed: 220, rateCurve: 0.6, minSpeed: 45, pan: 0.14, vary: 0.1, slowDb: -4.4,   // steps per second at atSpeed
    thump: { pitch: [98, 56], decay: 0.12 },
    squelch: { db: -5, delay: 0.035, band: [380, 1050], q: 3.5, length: 0.13 },
    brush: { db: 2, band: [2600, 4200], q: 0.7, length: 0.16 }, thumpOnGrassDb: -8,
  },

  // Moments
  sweepDown: { db: -11.5, thump: { db: -2, pitch: [135, 72], decay: 0.11 }, bristle: { db: -1, band: [3000, 1700], q: 0.7, length: 0.13 } },
  sweepLift: { db: -15, afterFlickDb: -5, band: [1700, 4200], q: 0.9, length: 0.2 },   // quieter when it only ends a flick
  flick: { db: -8, weakDb: -8, band: [650, 3900], q: 1, length: 0.17, snapDb: -3, snapAt: 0.13, snaps: 6, snapSpread: 0.03, snapLength: 0.012, snapCut: 3200, faster: 0.25, weakTop: 0.7 },   // weakDb: strength 0; faster: a strong one is this much shorter; weakTop: a weak one rises only this far
  banked: {
    db: -11.3, gap: 0.042, backlog: 0.2,                   // pieces swallowed together are played this far apart, never later than backlog
    slurp: { db: -4, band: [2100, 330], q: 2.2, length: 0.09 }, pluckAt: 0.07, attack: 0.002,
    scale: [293.66, 329.63, 369.99, 440, 493.88, 587.33, 659.26, 739.99, 880, 987.77, 1174.66],   // D major pentatonic
    turn: 5, comboReset: 1.2,                              // at the top it wanders down `turn` notes and back; quiet for comboReset starts over
    wood: [[1, 0, 0.2], [4, -11.1, 0.07], [9.2, -23.1, 0.03]], metal: [[1, -1.4, 0.24], [2.76, -11.7, 0.17], [4, -12.4, 0.14], [5.4, -15.9, 0.1]],
    duckFrom: 4, duckPerDoubling: 2.6, rateMemory: 0.5,    // above duckFrom pieces per second: this many db quieter each time the rate doubles
  },
  bought: { db: -12.3, clicks: 4, clickGap: 0.038, clickBand: 2700, clickRise: 0.08, clickLength: 0.014, clickDb: -1, noteDb: -0.9, notes: [880, 1174.66], noteAt: 0.17, noteGap: 0.13, attack: 0.003,
    partials: [[1, 0, 0.75], [2, -10.5, 0.45], [3.01, -15.9, 0.28], [5.42, -23.1, 0.12]] },
  planted: { db: -15, patDb: 0, pat: { pitch: [150, 78], decay: 0.12, band: 520, length: 0.1 }, noteDb: -3.1, noteAt: 0.2, noteGap: 0.16, ring: 1.5, bright: 0.35, brightAt: 900,   // bright: how much edge the pluck of a string at brightAt Hz has; lower strings are duller
    rustle: { db: -4.5, band: [3200, 5200], length: 1, at: 0.3 },
    flower: { db: 0, notes: [587.33, 739.99, 880], underDb: null },         // underDb: the same note an octave lower, against the note
    bush: { db: 0.5, notes: [440, 587.33, 739.99], underDb: -4 },
    tree: { db: 1, notes: [293.66, 440, 587.33], underDb: 1 } },
  refused: { db: -10.3, gap: 0.13, secondDb: -2.5, knockDb: -0.9, pitch: [205, 150], decay: 0.1, noiseDb: -3, noiseLength: 0.05, band: 520 },
  mallet: { db: -2.5, attack: 0.004, partials: [[1, 0, 1.1], [2, -14.9, 0.7], [4, -14, 0.25]] },   // the fanfares' voice…
  pad: { attack: 0.35, release: 0.9, lowpass: 1500, detune: 5, db: -7 },              // …and the soft chords beneath it (detune in cents)
  cleared: { db: -12, notes: [[0, 440], [0.17, 587.33], [0.34, 659.26], [0.51, 739.99], [0.85, 880]],   // [when, pitch]
    chords: [[0, 2.1, [146.83, 220, 369.99]]], swell: { db: -15, length: 2.4, band: [900, 2600] } },                        // [when, how long, pitches]
  won: { db: -15.8, notes: [[0, 440], [0.2, 587.33], [0.4, 739.99], [0.8, 659.26], [1.0, 783.99], [1.2, 987.77], [1.6, 880], [1.8, 1108.73], [2.0, 987.77], [2.4, 1174.66], [2.4, 880], [2.4, 739.99], [2.9, 1479.98]],
    chords: [[0, 0.9, [146.83, 220, 369.99]], [0.8, 0.9, [98, 246.94, 392]], [1.6, 0.9, [110, 277.18, 329.63]], [2.4, 3, [146.83, 220, 293.66, 369.99]]],
    swell: { db: -14, length: 5, band: [900, 2600] }, birds: { from: 2.2, over: 3.6, calls: 13 } },
  messArrived: { db: -13.5, length: 2.2, band: [260, 850], q: 0.8, hiss: { db: -9, band: [700, 1900], delay: 0.15, length: 1.75 }, knocks: 18, knocksOver: [0.35, 2], knockDb: 1 },
};

const LITTER = ['paper', 'can', 'plastic', 'apple', 'foam'];   // same order as TYPES in sim.js
const amp = db => Math.pow(10, db / 20);
const clamp01 = v => (v < 0 ? 0 : v > 1 ? 1 : v);
const mix = (a, b, t) => a + (b - a) * t;
const fade = ([a, b], v) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };   // 0 before a, 1 after b

// context: an OfflineAudioContext to render into (tests); random: a seeded generator for repeatable renders.
export function createAudio({ context = null, random = Math.random, levels } = {}) {
  const S = SOUND, director = createDirector(levels ? { levels } : {});
  let ctx = null, G = null, muted = false, ambience = true, disposed = false, idleAt = 0, visibility = null;
  const live = { nodes: 0, peak: 0, voices: 0, peakVoices: 0 };
  const rand = (a, b) => a + random() * (b - a), pick = r => rand(r[0], r[1]), count = r => Math.floor(rand(r[0], r[1] + 1));

  // ───────────── Building blocks ─────────────
  const node = (made, set) => { live.nodes++; if (live.nodes > live.peak) live.peak = live.nodes; if (set) set(made); return made; };
  const gain = v => node(ctx.createGain(), n => { n.gain.value = v; });
  const filter = (type, f, q = 0.7) => node(ctx.createBiquadFilter(), n => { n.type = type; n.frequency.value = f; n.Q.value = q; });
  const chain = (...ns) => { for (let i = 1; i < ns.length; i++) ns[i - 1].connect(ns[i]); return ns[0]; };
  function buffer(channels, seconds, fill) {
    const b = ctx.createBuffer(channels, Math.max(1, Math.round(seconds * ctx.sampleRate)), ctx.sampleRate);
    for (let c = 0; c < channels; c++) fill(b.getChannelData(c), ctx.sampleRate, c);
    return b;
  }
  function level(data, rms) { let s = 0, m = 0; for (const v of data) m += v; m /= data.length; for (const v of data) s += (v - m) ** 2; const k = rms / Math.sqrt(s / data.length || 1); for (let i = 0; i < data.length; i++) data[i] = (data[i] - m) * k; }
  function peakTo(data, peak) { let p = 0; for (const v of data) p = Math.max(p, Math.abs(v)); if (p) for (let i = 0; i < data.length; i++) data[i] *= peak / p; }
  // Seamless loop: the overhang past the end is faded into the start.
  function noiseLoop(channels, seconds, make) {
    return buffer(channels, seconds, (out, sr) => {
      const lap = Math.round(sr * 0.2), raw = new Float32Array(out.length + lap); make(raw);
      for (let i = 0; i < out.length; i++) { const t = i / lap; out[i] = t < 1 ? raw[i] * Math.sqrt(t) + raw[out.length + i] * Math.sqrt(1 - t) : raw[i]; }
      level(out, 0.2);
    });
  }
  const white = d => { for (let i = 0; i < d.length; i++) d[i] = random() * 2 - 1; };
  const brown = d => { let v = 0; for (let i = 0; i < d.length; i++) d[i] = v = v * 0.996 + (random() * 2 - 1) * 0.1; };
  const pink = d => { let a = 0, b = 0, c = 0; for (let i = 0; i < d.length; i++) { const w = random() * 2 - 1; a = 0.99765 * a + w * 0.099046; b = 0.963 * b + w * 0.2965164; c = 0.57 * c + w * 1.0526913; d[i] = a + b + c + w * 0.1848; } };
  function bandpass(d, sr, f, q) {                           // the usual second-order band-pass, for buffers made by hand
    const w = 2 * Math.PI * f / sr, al = Math.sin(w) / (2 * q), a0 = 1 + al, b0 = al / a0, a1 = -2 * Math.cos(w) / a0, a2 = (1 - al) / a0;
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (let i = 0; i < d.length; i++) { const x = d[i], y = b0 * (x - x2) - a1 * y1 - a2 * y2; x2 = x1; x1 = x; y2 = y1; y1 = y; d[i] = y; }
  }
  const closeEnds = (d, sr, a = 0.0008, b = 0.003) => { const A = Math.round(a * sr), B = Math.round(b * sr); for (let i = 0; i < A && i < d.length; i++) d[i] *= i / A; for (let i = 0; i < B && i < d.length; i++) d[d.length - 1 - i] *= i / B; };

  // A parameter that follows the game: glides there, and only when the target really changed.
  function knob(param, start = 0) {
    param.value = start; let last = start;
    return (v, tau = 0.08) => { if (Math.abs(v - last) <= 0.01 * Math.max(Math.abs(last), 1e-4)) return; last = v; param.setTargetAtTime(v, ctx.currentTime, tau); };
  }
  function looped(buf, rate = 1) { const s = node(ctx.createBufferSource()); s.buffer = buf; s.loop = true; s.playbackRate.value = rate; s.start(0, rand(0, buf.duration)); G.running.push(s); return s; }

  // ───────────── Voices: short-lived sounds, counted, capped and cleaned up by the clock ─────────────
  const voices = new Map();
  function voice(name, start, length, { db = 0, pan = 0, far = false } = {}) {
    const list = voices.get(name) || voices.set(name, []).get(name), now = ctx.currentTime;
    let oldest = null, active = 0;
    for (const v of list) if (!v.stolen && v.end > now) { active++; if (!oldest || v.start < oldest.start) oldest = v; }
    if (active >= S.voices[name]) {
      const g = oldest.out.gain, off = now + S.voices.steal; oldest.stolen = true; oldest.end = off;
      g.setValueAtTime(g.value, now); g.linearRampToValueAtTime(0, off);
      for (const s of oldest.sources) s.stop(off + 0.005);
    }
    const v = { start, end: start + length, stolen: false, out: null, panner: null, nodes: [], sources: [] };
    v.out = gain(amp(db)); v.panner = node(ctx.createStereoPanner()); v.panner.pan.value = pan;
    v.out.connect(v.panner); v.panner.connect(far ? G.far : G.near); v.nodes.push(v.out, v.panner);
    list.push(v); if (++live.voices > live.peakVoices) live.peakVoices = live.voices;
    return v;
  }
  function sweepUp(now) {
    for (const list of voices.values()) for (let i = list.length - 1; i >= 0; i--) {
      const v = list[i]; if (v.end + 0.06 > now) continue;
      for (const n of v.nodes) n.disconnect();
      live.nodes -= v.nodes.length; live.voices--; list[i] = list[list.length - 1]; list.pop();
    }
  }
  const own = (v, ...ns) => { v.nodes.push(...ns); return ns[0]; };
  function envelope(p, t, attack, peak, decay) {             // up in a straight line, down by 40 dB, then to exactly nothing
    p.setValueAtTime(0, t); p.linearRampToValueAtTime(peak, t + attack);
    p.exponentialRampToValueAtTime(peak * 0.01, t + attack + decay); p.linearRampToValueAtTime(0, t + attack + decay * 1.15 + 0.004);
    return t + attack + decay * 1.15 + 0.01;
  }
  function hump(p, t, length, peak, at = 0.4) {              // swells and dies away
    p.setValueAtTime(0, t); p.linearRampToValueAtTime(peak, t + length * at);
    p.setTargetAtTime(0, t + length * at, length * (1 - at) / 4.5); p.setValueAtTime(peak * 0.0111, t + length); p.linearRampToValueAtTime(0, t + length + 0.02);
    return t + length + 0.03;
  }
  function tone(v, t, pitch, { peak = 1, attack = 0.002, decay = 0.2, wave = 'sine', bend = 0, dest = v.out }) {   // pitch: Hz or [from, to]
    const o = node(ctx.createOscillator()), g = gain(0); o.type = wave;
    const [f0, f1] = Array.isArray(pitch) ? pitch : [pitch, pitch];
    o.frequency.setValueAtTime(f0, t); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + (bend || decay * 0.6));
    const end = envelope(g.gain, t, attack, peak, decay);
    chain(o, g, dest); o.start(t); o.stop(end); own(v, o, g); v.sources.push(o); v.end = Math.max(v.end, end); return o;
  }
  const partials = (v, t, f, list, { peak = 1, attack = 0.002 } = {}) => { let sum = 0; for (const p of list) sum += amp(p[1]); for (const [r, a, d] of list) if (f * r < 15000) tone(v, t, f * r, { peak: peak * amp(a) / sum, attack, decay: d }); };
  function noise(v, t, length, { buf = G.white, band = 1000, q = 0.7, peak = 1, type = 'bandpass', at = 0.12, dest = v.out }) {   // band: Hz or [from, to]
    const s = node(ctx.createBufferSource()), f = filter(type, 1000, q), g = gain(0);
    s.buffer = buf; s.loop = true; const [f0, f1] = Array.isArray(band) ? band : [band, band];
    f.frequency.setValueAtTime(f0, t); if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(f1, t + length);
    const end = hump(g.gain, t, length, peak * amp(S.noiseTrim) * (type === 'bandpass' ? Math.sqrt(Math.min(3, 1 + q)) : 1), at);
    chain(s, f, g, dest); s.start(t, rand(0, buf.duration - 0.1)); s.stop(end); own(v, s, f, g); v.sources.push(s); v.end = Math.max(v.end, end); return s;
  }
  function sample(v, t, buf, { peak = 1, rate = 1, dest = v.out } = {}) {
    const s = node(ctx.createBufferSource()), g = gain(peak); s.buffer = buf; s.playbackRate.value = rate;
    chain(s, g, dest); s.start(t); own(v, s, g); v.sources.push(s); v.end = Math.max(v.end, t + buf.duration / rate + 0.005);
  }

  // ───────────── The standing part of the graph ─────────────
  function build() {
    G = { running: [] };
    const M = S.master;
    G.master = gain(muted ? 0 : amp(M.db));
    const comp = node(ctx.createDynamicsCompressor(), c => { c.threshold.value = M.threshold; c.knee.value = M.knee; c.ratio.value = M.ratio; c.attack.value = M.attack; c.release.value = M.release; });
    // The ceiling: a curve that is a straight line up to ceilingKnee and can never exceed ceiling. It covers inputs up to ±4.
    const top = node(ctx.createWaveShaper()), n = 8193, curve = new Float32Array(n), k = amp(M.ceilingKnee), room = amp(M.ceiling) - k;
    for (let i = 0; i < n; i++) { const x = (i / (n - 1) * 2 - 1) * 4, a = Math.abs(x); curve[i] = Math.sign(x) * (a <= k ? a : k + room * Math.tanh((a - k) / room)); }
    top.curve = curve; G.output = top;
    chain(G.master, filter('highpass', M.rumbleCut, 0.6), comp, gain(amp(M.makeup) / 4), top, ctx.destination);

    // The glade: a synthesised impulse, sparse at first, duller as it dies.
    const R = S.reverb, conv = node(ctx.createConvolver());
    conv.buffer = buffer(2, R.length, (d, sr) => {
      let lp = 0; const pre = R.preDelay * sr;
      for (let i = 0; i < d.length; i++) {
        const t = i / sr, dense = clamp01((t - R.preDelay) / 0.12), w = i < pre || random() > 0.04 + 0.96 * dense ? 0 : (random() * 2 - 1) * (1 + 2.5 * (1 - dense));
        lp += (w - lp) * mix(0.85, 0.25, i / d.length); d[i] = lp * Math.pow(10, -2 * t / R.decay) * Math.min(1, (d.length - i) / (0.05 * sr));
      }
    });
    const wet = gain(1); chain(wet, filter('highpass', R.lowCut), filter('lowpass', R.highCut), conv, G.master);
    G.near = gain(1); G.far = gain(1); G.amb = gain(ambience ? 1 : 0); G.ambient = knob(G.amb.gain, ambience ? 1 : 0);
    G.near.connect(G.master); chain(G.near, gain(amp(R.near)), wet);
    G.far.connect(G.master); chain(G.far, gain(amp(R.far)), wet);
    G.amb.connect(G.master); chain(G.amb, gain(amp(R.ambience)), wet);

    G.white = noiseLoop(1, 3, white); G.pink = noiseLoop(2, 7, pink); G.brown = noiseLoop(2, 9, brown);
    G.grains = LITTER.map(name => Array.from({ length: S.knocks.variants }, () => grain(name)));
    G.harp = new Map();

    // Wind, and the thin whistle inside it
    const wind = filter('bandpass', S.wind.band[0], S.wind.q), windG = gain(0), whistle = filter('bandpass', S.wind.whistle[0], S.wind.whistleQ), whistleG = gain(amp(S.wind.whistleDb));
    const brownS = looped(G.brown); chain(brownS, wind, windG, G.amb); chain(brownS, whistle, whistleG, windG);
    G.wind = knob(windG.gain); G.windPitch = knob(wind.frequency, S.wind.band[0]); G.whistlePitch = knob(whistle.frequency, S.wind.whistle[0]);
    const droneG = gain(0); droneG.connect(G.amb); G.drone = knob(droneG.gain);
    for (const f of S.drone.pitches) { const o = node(ctx.createOscillator()); o.frequency.value = f; o.connect(droneG); o.start(); G.running.push(o); }
    // Leaves
    const breezeG = gain(0); chain(looped(G.pink), filter('highpass', S.breeze.lowCut), filter('lowpass', S.breeze.highCut), breezeG, G.amb); G.breeze = knob(breezeG.gain);
    // Water: a loop of tiny rising bubbles
    const trickleG = gain(0); chain(looped(trickleLoop()), trickleG, G.amb); G.trickle = knob(trickleG.gain);
    // Broom: noise, chopped by an irregular 25–40 Hz pattern of bristles catching
    const C = S.scrape, band = filter('bandpass', C.mud.band, C.mud.q), chop = gain(1), catches = looped(catchLoop()), depth = gain(0), scrapeG = gain(0);
    chain(looped(G.white), band, filter('highpass', C.lowCut), filter('lowpass', C.highCut), chop, scrapeG, G.near); chain(catches, depth); depth.connect(chop.gain);
    G.scrape = knob(scrapeG.gain); G.scrapeBand = knob(band.frequency, C.mud.band); G.scrapeQ = knob(band.Q, C.mud.q);
    G.chop = knob(chop.gain, 1); G.chopDepth = knob(depth.gain); G.catchRate = knob(catches.playbackRate, 1);
    // Collector
    const U = S.suction, air = filter('bandpass', U.air[0], U.airQ), hum = node(ctx.createOscillator()), suckG = gain(0), suckPan = node(ctx.createStereoPanner());
    hum.setPeriodicWave(ctx.createPeriodicWave(new Float32Array(U.harmonics.length + 1), Float32Array.from([0, ...U.harmonics.map(amp)]))); hum.frequency.value = U.hum[0]; hum.start(); G.running.push(hum);
    chain(looped(G.pink), air, gain(amp(U.airDb)), suckG, suckPan, G.near); chain(hum, gain(amp(U.humDb)), suckG);
    G.suck = knob(suckG.gain); G.air = knob(air.frequency, U.air[0]); G.hum = knob(hum.frequency, U.hum[0]); G.suckPan = knob(suckPan.pan);

    G.t = { gust: 0, gustV: 0.6, flutter: 0, flutterV: 0.7, distant: ctx.currentTime + pick(S.distant.first), bee: 0, knock: 0, birds: {} };
    G.step = 0.6; G.foot = 1; G.combo = -1; G.lastBank = -9; G.lastBankAt = 0; G.bankRate = 0;
  }

  function trickleLoop() {
    const T = S.trickle;
    return buffer(2, T.loop, (d, sr) => {
      white(d); bandpass(d, sr, T.hissBand, 0.5); level(d, amp(T.hissDb));
      for (let k = T.drops * T.loop; k > 0; k--) {           // written round the end, so the loop has no seam
        const at = Math.floor(random() * d.length), len = pick(T.length) * sr, f = pick(T.pitch), a = 0.2 + 0.8 * random() ** 2; let ph = 0;
        for (let i = 0; i < len * 2; i++) { const u = i / len; ph += 2 * Math.PI * f * (1 + (T.rise - 1) * u) / sr; d[(at + i) % d.length] += a * Math.sin(ph) * Math.min(1, i / 40) * Math.exp(-3.5 * u) * (1 - u / 2); }
      }
      level(d, 0.15);
    });
  }
  function catchLoop() {                                     // values 0..1, average about a third
    const C = S.scrape;
    return buffer(1, C.loop, (d, sr) => {
      for (let at = 0; at < d.length;) {
        const len = sr / pick(C.catches), a = 0.35 + 0.65 * random(), up = 0.12 + 0.2 * random();
        for (let i = 0; i < len && at + i < d.length; i++) { const u = i / len; d[at + i] = a * (u < up ? Math.sin(u / up * Math.PI / 2) : Math.exp(-4 * (u - up)) * Math.min(1, (1 - u) * 8)); }
        at += Math.floor(len);
      }
      closeEnds(d, sr, 0.002, 0.002);
    });
  }
  function grain(name) {
    const K = S.knocks, g = K[name], length = { paper: g.length, can: g.decay * 1.3, plastic: g.length, apple: g.decay * 1.3, foam: g.length }[name];
    return buffer(1, length, (d, sr) => {
      const n = d.length;
      if (name === 'paper' || name === 'plastic') {
        const f = Math.sqrt(g.band[0] * g.band[1]) * rand(0.85, 1.15), q = f / (g.band[1] - g.band[0]);
        if (name === 'paper') for (let i = 0; i < n; i++) d[i] = (random() * 2 - 1) * (0.35 + 0.65 * random() ** 3) * Math.exp(-3 * i / n);
        else for (let k = 0; k < g.ticks; k++) { const at = Math.floor(random() ** 1.3 * n * 0.85), a = 0.3 + 0.7 * random(); for (let i = 0; i < sr * 0.0025 && at + i < n; i++) d[at + i] += a * (random() * 2 - 1) * Math.exp(-i / (sr * 0.0006)); }
        bandpass(d, sr, f, q); bandpass(d, sr, f, q);
      } else if (name === 'can') {
        const f = pick(g.pitch);
        for (const [r, a, k] of g.partials) { const w = 2 * Math.PI * f * r * rand(0.985, 1.015) / sr, tau = g.decay * k / 4.6 * sr; for (let i = 0; i < n; i++) d[i] += amp(a) * Math.sin(w * i) * Math.exp(-i / tau); }
      } else if (name === 'apple') {
        const f = rand(0.92, 1.08); let ph = 0, lp = 0;
        for (let i = 0; i < n; i++) { const u = i / sr / g.decay, h = mix(g.pitch[0], g.pitch[1], Math.min(1, u * 2)) * f; ph += 2 * Math.PI * h / sr; lp += (random() * 2 - 1 - lp) * 0.035; d[i] = (Math.sin(ph) + lp * 1.6 * Math.exp(-u * 12)) * Math.exp(-4.6 * u); }
      } else {
        const f = rand(0.85, 1.15); let ph = 0, lp = 0;
        for (let i = 0; i < n; i++) { const u = i / n; ph += 2 * Math.PI * mix(g.pitch[0], g.pitch[1], u) * f / sr; lp += (random() * 2 - 1 - lp) * 0.3; d[i] = (Math.sin(ph + 0.6 * Math.sin(ph * 2.7)) * 0.6 + lp * 0.7) * Math.sin(Math.PI * u) ** 1.5; }
      }
      closeEnds(d, sr, name === 'apple' ? 0.002 : 0.0004); peakTo(d, 1);
    });
  }
  function harpString(f) {                                   // a plucked string: noise going round a delay line, losing its top each lap
    if (G.harp.has(f)) return G.harp.get(f);
    const b = buffer(1, S.planted.ring, (d, sr) => {
      const P = sr / f, L = Math.floor(P - 0.6), frac = P - L - 0.5, c = (1 - frac) / (1 + frac), ring = new Float32Array(L), keep = Math.pow(10, -2.6 * P / (sr * S.planted.ring));
      let lp = 0; for (let i = 0; i < L; i++) { lp += (random() * 2 - 1 - lp) * S.planted.bright * Math.min(1, f / S.planted.brightAt); ring[i] = lp; }
      level(ring, 0.3);
      let prev = 0, inp = 0, ap = 0;
      for (let i = 0, k = 0; i < d.length; i++, k = (k + 1) % L) { const o = ring[k], av = 0.5 * (o + prev); prev = o; ap = c * av + inp - c * ap; inp = av; ring[k] = ap * keep; d[i] = o; }
      closeEnds(d, sr, 0.0015, 0.15); peakTo(d, 1);
    });
    G.harp.set(f, b); return b;
  }

  // ───────────── Far-off things ─────────────
  function clank(t, w) {
    const C = S.clank, v = voice('clank', t, 0.1, { db: C.db + 20 * Math.log10(w), pan: rand(-0.7, 0.7), far: true }), lp = own(v, filter('lowpass', C.lowpass, 0.5)); lp.connect(v.out);
    const f = pick(C.pitch); let at = t, a = 1;
    for (let k = count(C.hits); k > 0; k--) { for (const [r, l, d] of C.partials) tone(v, at, f * r, { peak: a * amp(l), attack: 0.003, decay: d, dest: lp }); at += pick(C.gap); a *= rand(0.35, 0.7); }
  }
  function crow(t, w) {
    const C = S.crow, v = voice('crow', t, 0.1, { db: C.db + 20 * Math.log10(w), pan: rand(-0.8, 0.8), far: true });
    const o = node(ctx.createOscillator()), g = gain(0), am = gain(1 - C.raspDepth), rasp = node(ctx.createOscillator()), dep = gain(C.raspDepth);
    o.type = 'sawtooth'; rasp.type = 'triangle'; rasp.frequency.value = C.rasp * rand(0.9, 1.1); chain(rasp, dep); dep.connect(am.gain); chain(o, g, am);
    for (const [f, q, l] of C.formants) { const b = filter('bandpass', f * rand(0.94, 1.06), q), lg = gain(amp(l)); chain(am, b, lg, v.out); own(v, b, lg); }
    let at = t; o.frequency.setValueAtTime(C.pitch[0], t);
    for (let k = count(C.caws); k > 0; k--) {
      const len = pick(C.length), p = rand(0.95, 1.05);
      o.frequency.setValueAtTime(C.pitch[0] * p * C.scoop, at); o.frequency.linearRampToValueAtTime(C.pitch[0] * p, at + len * C.scoopTime); o.frequency.exponentialRampToValueAtTime(C.pitch[1] * p, at + len);
      g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(rand(0.75, 1), at + 0.025); g.gain.linearRampToValueAtTime(0.6, at + len * 0.7); g.gain.linearRampToValueAtTime(0, at + len);
      at += len + C.gap * rand(0.8, 1.3);
    }
    for (const s of [o, rasp]) { s.start(t); s.stop(at); v.sources.push(s); } own(v, o, g, am, rasp, dep); v.end = at + 0.01;
  }
  function bee(t) {
    const B = S.bee, len = pick(B.length), side = random() < 0.5 ? 1 : -1, v = voice('bee', t, len + 0.05, { db: B.db });
    const lp = filter('lowpass', B.lowpass, 0.6), g = gain(0), lfo = node(ctx.createOscillator()), dep = gain(B.flutterDepth); lfo.frequency.value = B.flutter;
    chain(lp, g, v.out); lfo.connect(dep); own(v, lp, g, lfo, dep); v.sources.push(lfo);
    for (const r of [1, B.second]) { const o = node(ctx.createOscillator()); o.type = 'sawtooth'; const f = o.frequency; f.setValueAtTime(B.pitch[0] * r, t); f.setTargetAtTime(B.pitch[1] * r, t + len * 0.42, len * 0.07); dep.connect(f); o.connect(lp); o.start(t); o.stop(t + len + 0.03); own(v, o); v.sources.push(o); }
    lfo.start(t); lfo.stop(t + len + 0.03);
    const p = v.panner.pan; p.setValueAtTime(-0.95 * side, t); p.linearRampToValueAtTime(-0.5 * side, t + len * 0.35); p.linearRampToValueAtTime(0.5 * side, t + len * 0.6); p.linearRampToValueAtTime(0.95 * side, t + len);
    const curve = new Float32Array(64); for (let i = 0; i < 64; i++) curve[i] = Math.sin(Math.PI * i / 63) ** 3; g.gain.setValueCurveAtTime(curve, t, len);
  }
  function bird(kind, t, w = 1, group = 'bird') {
    const B = S.birds[kind], v = voice(group, t, 0.1, { db: B.db + 20 * Math.log10(w), pan: rand(-0.85, 0.85), far: B.far });
    const o = node(ctx.createOscillator()), g = gain(0), f = o.frequency, e = g.gain; o.type = B.wave || 'sine'; chain(o, g, v.out); own(v, o, g); v.sources.push(o);
    const key = rand(0.92, 1.08); let at = t; f.setValueAtTime(1000, t); e.setValueAtTime(0, t);
    const note = (len, f0, f1, a = 1, soft = 0.22) => { f.setValueAtTime(f0, at); f.exponentialRampToValueAtTime(f1, at + len); e.setValueAtTime(0, at); e.linearRampToValueAtTime(a, at + len * soft); e.linearRampToValueAtTime(a * 0.6, at + len * 0.65); e.linearRampToValueAtTime(0, at + len); };
    if (kind === 'chirper') for (let n = count(B.notes), k = 0; k < n; k++) { note(B.length * rand(0.85, 1.2), B.pitch[0] * key * (1 - 0.02 * k), B.pitch[1] * key, rand(0.7, 1)); at += B.gap * rand(0.95, 1.1); }
    else if (kind === 'cuckoo') for (let n = count(B.repeats); n > 0; n--) { note(B.length[0], B.pitch[0] * key, B.pitch[0] * key * B.sag, 0.9, 0.2); at += B.gap; note(B.length[1], B.pitch[1] * key, B.pitch[1] * key * B.sag, 1, 0.2); at += B.pause; }
    else if (kind === 'triller') { const len = pick(B.length), n = Math.round(len * B.rate); for (let k = 0; k < n; k++) { const sw = Math.sin(Math.PI * (k + 0.7) / (n + 0.4)); note(0.8 / B.rate, B.pitch[k % 2] * key, B.pitch[1 - k % 2] * key, mix(amp(B.edgeDb), 1, sw)); at += 1 / B.rate; } }
    else { let p = random(); for (let n = count(B.notes); n > 0; n--) { const q = clamp01(p + rand(-0.55, 0.55)), len = pick(B.length), hz = x => B.pitch[0] * Math.pow(B.pitch[1] / B.pitch[0], x) * key; note(len, hz(p), hz(q), rand(0.5, 1)); p = random() < 0.6 ? q : random(); at += len * rand(1.02, 1.3); } }
    o.start(t); o.stop(at + 0.3); v.end = at + 0.35;
  }

  // ───────────── Moments ─────────────
  const mallet = (v, t, f, peak) => partials(v, t, f, S.mallet.partials, { peak, attack: S.mallet.attack });
  function pad(v, t, length, notes, peak) {
    const P = S.pad, lp = own(v, filter('lowpass', P.lowpass, 0.5)), g = own(v, gain(0)); chain(lp, g, v.out);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak / notes.length, t + P.attack); g.gain.setValueAtTime(peak / notes.length, t + length); g.gain.linearRampToValueAtTime(0, t + length + P.release);
    const end = t + length + P.release + 0.02;
    for (const f of notes) for (const c of [-P.detune, P.detune]) { const o = node(ctx.createOscillator()); o.type = 'triangle'; o.frequency.value = f; o.detune.value = c; o.connect(lp); o.start(t); o.stop(end); own(v, o); v.sources.push(o); }
    v.end = Math.max(v.end, end);
  }
  function fanfare(name, t) {
    const F = S[name], v = voice(name, t, 0.5, { db: F.db });
    for (const [at, f] of F.notes) mallet(v, t + at, f, amp(S.mallet.db));
    for (const [at, len, notes] of F.chords) pad(v, t + at, len, notes, amp(S.pad.db));
    noise(v, t, F.swell.length, { buf: G.pink, band: F.swell.band, q: 0.5, peak: amp(F.swell.db), at: 0.45 });
  }
  const moments = {
    'sweep-down'(t) {
      const D = S.sweepDown, v = voice('sweep-down', t, 0.1, { db: D.db }), B = D.bristle;
      tone(v, t, D.thump.pitch, { peak: amp(D.thump.db), attack: 0.004, decay: D.thump.decay }); noise(v, t, B.length, { band: B.band, q: B.q, peak: amp(B.db), at: 0.08 });
    },
    'sweep-lift'(t, e) { const L = S.sweepLift, v = voice('sweep-lift', t, 0.1, { db: L.db + (e.afterFlick ? L.afterFlickDb : 0) }); noise(v, t, L.length, { band: L.band, q: L.q, at: 0.35 }); },
    flick(t, e) {
      const F = S.flick, v = voice('flick', t, 0.1, { db: F.db + F.weakDb * (1 - e.strength) }), k = 1 - F.faster * e.strength;
      noise(v, t, F.length * k, { band: [F.band[0], F.band[1] * mix(F.weakTop, 1, e.strength)], q: F.q, at: 0.72 });
      for (let i = 0; i < F.snaps; i++) noise(v, t + F.snapAt * k + rand(0, F.snapSpread), F.snapLength, { band: F.snapCut, type: 'highpass', peak: amp(F.snapDb) * rand(0.3, 1), at: 0.1 });
    },
    banked(t, e) {
      const B = S.banked, n = B.scale.length, since = t - G.lastBank;
      G.combo = since > B.comboReset ? 0 : G.combo + 1; G.bankRate = G.bankRate * Math.exp(-Math.max(0, since) / B.rateMemory) + 1 / B.rateMemory; G.lastBank = t;
      const over = G.combo - (n - 1), lap = Math.abs(over) % (2 * B.turn), step = over <= 0 ? G.combo : n - 1 - (lap <= B.turn ? lap : 2 * B.turn - lap);
      const at = Math.min(Math.max(t, G.lastBankAt + B.gap), t + B.backlog); G.lastBankAt = at;
      const duck = Math.max(0, Math.log2(G.bankRate / B.duckFrom)) * B.duckPerDoubling;
      const v = voice('banked', at, 0.1, { db: B.db - duck, pan: rand(-0.15, 0.15) });
      noise(v, at, B.slurp.length, { band: B.slurp.band, q: B.slurp.q, peak: amp(B.slurp.db), at: 0.3 });
      partials(v, at + B.pluckAt, B.scale[step], e.organic ? B.wood : B.metal, { peak: 1, attack: B.attack });
    },
    bought(t) {
      const B = S.bought, v = voice('bought', t, 0.1, { db: B.db });
      for (let i = 0; i < B.clicks; i++) noise(v, t + i * B.clickGap, B.clickLength, { band: B.clickBand * (1 + B.clickRise * i), q: 2.5, peak: amp(B.clickDb) * (0.6 + 0.4 * i / B.clicks), at: 0.08 });
      B.notes.forEach((f, i) => partials(v, t + B.noteAt + i * B.noteGap, f, B.partials, { peak: amp(B.noteDb), attack: B.attack }));
    },
    planted(t, e) {
      const P = S.planted, K = P[['flower', 'bush', 'tree'][e.kind] || 'flower'], v = voice('planted', t, 0.1, { db: P.db + K.db }), pat = amp(P.patDb);
      tone(v, t, P.pat.pitch, { peak: pat, attack: 0.004, decay: P.pat.decay }); noise(v, t, P.pat.length, { band: P.pat.band, type: 'lowpass', peak: pat, at: 0.1 });
      K.notes.forEach((f, i) => { const at = t + P.noteAt + i * P.noteGap, low = K.underDb === null ? 0 : amp(K.underDb), a = amp(P.noteDb) / (1 + low * 0.6); sample(v, at, harpString(f), { peak: a }); if (low) sample(v, at, harpString(f / 2), { peak: a * low }); });
      const R = P.rustle; for (let i = 0; i < 4; i++) noise(v, t + R.at + i * R.length * 0.2 * rand(0.8, 1.2), R.length * 0.35, { buf: G.pink, band: R.band, q: 0.6, peak: amp(R.db) * rand(0.5, 1), at: 0.4 });
    },
    refused(t) {
      const R = S.refused, v = voice('refused', t, 0.1, { db: R.db });
      for (const [at, a] of [[0, 1], [R.gap, amp(R.secondDb)]]) { tone(v, t + at, R.pitch, { peak: amp(R.knockDb) * a, attack: 0.004, decay: R.decay }); noise(v, t + at, R.noiseLength, { band: R.band, type: 'lowpass', peak: a * amp(R.noiseDb), at: 0.1 }); }
    },
    cleared(t) { fanfare('cleared', t); },
    won(t) {
      fanfare('won', t); const B = S.won.birds, kinds = ['chirper', 'warbler', 'triller', 'chirper', 'cuckoo'];
      for (let i = 0; i < B.calls; i++) bird(kinds[i % kinds.length], t + B.from + B.over * i / B.calls + rand(0, 0.3), 1, 'chorus');
    },
    'mess-arrived'(t) {
      const M = S.messArrived, v = voice('mess-arrived', t, M.length, { db: M.db });
      noise(v, t, M.length, { buf: G.brown, band: M.band, q: M.q, peak: 1, at: 0.4 });
      noise(v, t + M.hiss.delay, M.hiss.length, { buf: G.pink, band: M.hiss.band, q: 0.6, peak: amp(M.hiss.db), at: 0.4 });
      for (let i = 0; i < M.knocks; i++) { const k = Math.floor(random() * 5); sample(v, t + mix(M.knocksOver[0], M.knocksOver[1], Math.pow(i / M.knocks, 1.3)) + rand(0, 0.05), G.grains[k][Math.floor(random() * S.knocks.variants)], { peak: amp(M.knockDb + S.knocks[LITTER[k]].db) * rand(0.3, 0.8) * (1 - 0.5 * i / M.knocks), rate: rand(0.8, 1.2) }); }
    },
  };
  function knock(t, litter, boost = 0) {
    const K = S.knocks, name = LITTER[litter], v = voice('knock', t, 0.1, { db: K.db + K[name].db + boost - random() * K.levelVary, pan: rand(-1, 1) * K.spread });
    sample(v, t, G.grains[litter][Math.floor(random() * K.variants)], { rate: 1 + rand(-1, 1) * K.pitchVary });
  }
  function footstep(t, green, strength = 1) {
    const F = S.steps; G.foot = -G.foot;
    const v = voice('step', t, 0.1, { db: F.db + 20 * Math.log10(strength) - random() * 2, pan: G.foot * F.pan }), k = 1 + rand(-1, 1) * F.vary;
    tone(v, t, [F.thump.pitch[0] * k, F.thump.pitch[1] * k], { peak: amp(F.thumpOnGrassDb * green), attack: 0.006, decay: F.thump.decay });
    if (green < 0.95) noise(v, t + F.squelch.delay, F.squelch.length * k, { band: [F.squelch.band[0] * k, F.squelch.band[1] * k], q: F.squelch.q, peak: amp(F.squelch.db) * (1 - green), at: 0.45 });
    if (green > 0.05) noise(v, t, F.brush.length * k, { buf: G.pink, band: F.brush.band, q: F.brush.q, peak: amp(F.brush.db) * green, at: 0.35 });
  }

  // ───────────── Everything that follows the game continuously ─────────────
  function drive(f, dt) {
    const now = ctx.currentTime, T = G.t, p = f.prog;
    if (now >= T.gust) { T.gust = now + pick(S.gust.every); T.gustV = rand(amp(S.gust.lullDb), 1); }
    if (now >= T.flutter) { T.flutter = now + pick(S.breeze.flutterEvery); T.flutterV = rand(amp(S.breeze.flutterDb), 1); }
    const gust = T.gustV, windy = 1 - fade(S.wind.prog, p), droning = 1 - fade(S.drone.prog, p);
    G.wind(amp(S.wind.db) * gust * windy, S.gust.glide); G.windPitch(mix(...S.wind.band, gust), S.gust.glide); G.whistlePitch(mix(...S.wind.whistle, gust), S.gust.glide);
    G.drone(amp(S.drone.db) * droning, 0.5);
    G.breeze(amp(S.breeze.db) * fade(S.breeze.prog, p) * mix(amp(S.breeze.lullDb), 1, gust) * T.flutterV, S.breeze.flutterGlide);
    G.trickle(amp(S.trickle.db) * fade(S.trickle.prog, p), 0.5);
    if (ambience) {
      const heard = 1 - fade(S.distant.prog, p);
      if (now >= T.distant) { T.distant = now + pick(S.distant.every); if (heard > 0.02) (random() < S.distant.crows ? crow : clank)(now + 0.01, heard); }
      if (p < S.bee.fromProg) T.bee = 0; else if (!T.bee) T.bee = now + pick(S.bee.every) * 0.4; else if (now >= T.bee) { T.bee = now + pick(S.bee.every); bee(now + 0.01); }
      for (const kind of ['chirper', 'cuckoo', 'triller', 'warbler']) {
        const B = S.birds[kind], full = clamp01((p - B.fromProg) / (S.birds.full - B.fromProg));
        if (p < B.fromProg) T.birds[kind] = 0; else if (!T.birds[kind]) T.birds[kind] = now + pick(S.birds.first);
        else if (now >= T.birds[kind]) { T.birds[kind] = now + mix(B.every[0], B.every[1], full) * rand(0.6, 1.5); bird(kind, now + 0.01, mix(amp(S.birds.arriveDb), 1, full)); }
      }
    }

    const C = S.scrape, green = f.headGreen, sp = f.pushSpeed > 1 ? Math.pow(Math.min(1.3, f.pushSpeed / C.fullSpeed), C.speedCurve) : 0, depth = mix(C.mud.depth, C.grass.depth, green);
    G.scrape(sp * amp(C.db + mix(C.mud.db, C.grass.db, green) + C.loadDb * f.load), C.glide);
    if (sp) { G.scrapeBand(mix(C.mud.band, C.grass.band, green) * (1 - C.loadPitch * f.load)); G.scrapeQ(mix(C.mud.q, C.grass.q, green)); G.chop(1 - depth); G.chopDepth(depth * amp(C.chopDb)); G.catchRate(mix(...C.catchSpeed, Math.min(1, sp))); }

    const K = S.knocks, rate = f.movingPieces > K.minPieces ? Math.min(K.maxRate, f.movingPieces * K.perPiece) : 0;
    for (let due = rate * dt; due > 0; due--) if (due >= 1 || random() < due) {     // a random stream: start times are spread inside the frame
      let u = random() * f.movingPieces, k = 0; while (k < 4 && u > f.movingMix[k]) u -= f.movingMix[k++];
      knock(now + 0.004 + random() * dt, k);
    }

    const U = S.suction, su = Math.pow(f.suction, U.curve), away = Math.pow(U.near / Math.max(U.near, f.suctionDist), U.rolloff);
    G.suck(amp(U.db) * su * away, U.glide); G.air(mix(...U.air, f.suction), U.glide); G.hum(mix(...U.hum, f.suction), U.glide);
    G.suckPan(f.suctionPan * U.pan * Math.min(1, f.suctionDist / U.centre), 0.05);

    const F = S.steps;
    if (f.walkSpeed > F.minSpeed) { G.step += F.rate * Math.pow(f.walkSpeed / F.atSpeed, F.rateCurve) * dt; if (G.step >= 1) { G.step %= 1; footstep(now + 0.004, f.footGreen, clamp01(mix(amp(F.slowDb), 1, f.walkSpeed / F.atSpeed))); } }
    else G.step = 0.6;
  }

  // ───────────── What the game calls ─────────────
  const audible = () => !!ctx && !disposed && !muted && (!!context || ctx.state === 'running');   // an offline context is always live
  function resume() {                                        // from a click or a key press
    if (disposed) return;
    if (!ctx) {
      const Context = globalThis.AudioContext || globalThis.webkitAudioContext;
      if (!context && !Context) return;
      ctx = context || new Context(); build();
      if (!context && globalThis.document) { visibility = () => { if (document.hidden) ctx.suspend(); else wake(); }; document.addEventListener('visibilitychange', visibility); }
    }
    wake();
  }
  function wake() { if (!context && !muted && !disposed && ctx.state !== 'running') { const p = ctx.resume(); if (p && p.catch) p.catch(() => {}); } }
  function play(event) { if (audible() && moments[event.type]) moments[event.type](ctx.currentTime + 0.005, event); }
  function run(frame, dt) {
    if (ctx && !context && muted && ctx.state === 'running' && ctx.currentTime > idleAt) ctx.suspend();   // muted costs nothing
    if (!audible()) return;
    sweepUp(ctx.currentTime); drive(frame, dt);
    for (const e of frame.events) play(e);
  }
  function update(view, economy, dt) { const f = director.update(view, economy, dt); run(f, dt); return f; }   // the director always watches, so unmuting is silent
  function setMuted(on) {
    muted = !!on; if (!ctx || disposed) return;
    const g = G.master.gain, t = ctx.currentTime; g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(muted ? 0 : amp(S.master.db), t + S.master.fade);
    idleAt = t + S.master.fade * 2; if (!muted) wake();
  }
  function dispose() {
    if (disposed) return; disposed = true; if (visibility) document.removeEventListener('visibilitychange', visibility);
    if (!ctx) return; for (const s of G.running) s.stop();
    if (!context) ctx.close().catch(() => {});
  }
  return { resume, update, setMuted, dispose,
    get muted() { return muted; }, get context() { return ctx; }, get output() { return G && G.output; },
    // For the audition page and the measurements only
    play, run, knock: k => audible() && knock(ctx.currentTime + 0.005, k, 0), step: green => audible() && footstep(ctx.currentTime + 0.005, green), far: kind => { if (!audible()) return; const t = ctx.currentTime + 0.005; kind === 'clank' ? clank(t, 1) : kind === 'crow' ? crow(t, 1) : kind === 'bee' ? bee(t) : bird(kind, t); },
    setAmbience(on) { ambience = !!on; if (G) G.ambient(on ? 1 : 0, 0.15); }, stats: () => ({ ...live }) };
}
