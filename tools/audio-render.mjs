#!/usr/bin/env node
// Renders the game's sound offline in headless Chrome, measures it and checks it. Nobody has to listen. Usage:
//   node tools/audio-render.mjs [--base http://localhost:8123] [--out dir] [--only text]
// Writes one WAV per render. Exits 1 if one clips, holds a NaN, is silent where it should not be, or plays outside its scale.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { openPage } from './chrome.mjs';

const { values: a } = parseArgs({ options: { base: { type: 'string', default: 'http://localhost:8123' }, out: { type: 'string', default: 'shots/audio' }, only: { type: 'string', default: '' } } });
const out = resolve(a.out); mkdirSync(out, { recursive: true });

// Runs in the page
function kit() {
  const { createAudio, frameOf, SOUND } = window.__audition, SR = 48000, FPS = 60;
  const rng = seed => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const ev = (type, o) => ({ type, strength: 1, litter: 0, organic: true, rare: false, kind: 0, afterFlick: false, pan: 0, ...o });
  // A minute of play, repeated every 20 s: sweep, flick, bank, buy, plant, blow, hedgehogs, a milestone
  function play(t, dt, prog, seen, random) {
    const s = t % 20, f = frameOf({ prog, suction: 0.25, suctionDist: 300, suctionPan: 0.3, x: 500, y: 400, blowPower: 1.5 }), once = (at, ...e) => { const key = Math.floor(t / 20) + ':' + at; if (s >= at && !seen.has(key)) { seen.add(key); f.events.push(...e); } };
    if (s < 6 || s > 13 && s < 17) f.walkSpeed = 220; if (s > 1 && s < 5) { f.pushSpeed = 220; f.load = s / 6; f.movingPieces = 8 + s * 5; f.movingMix = f.movingMix.map((_, k) => f.movingPieces * [0.3, 0.2, 0.2, 0.15, 0.15][k]); }
    once(1, ev('sweep-down')); once(5, ev('flick', { strength: 0.6 })); once(5.3, ev('sweep-lift', { afterFlick: true }));
    if (s > 6 && s < 9) { f.suction = 1; f.suctionDist = 150; if (random() < 9 * dt) f.events.push(ev('banked', { organic: random() < 0.45 })); }
    once(9.4, ev('bought')); once(10, ev('ghost', { kind: 0 })); once(10.5, ev('ghost', { kind: 1 })); once(11, ev('planted', { kind: Math.floor(t / 20) })); once(12.2, ev('tool-swap', { kind: 1 }));
    f.blowing = s > 13 && s < 17 ? 1 : 0; f.blownPieces = f.blowing * 30; if (f.blowing) { f.movingPieces = 25; f.movingMix = Float32Array.from([8, 4, 7, 2, 4]); }
    f.pawNear = s > 8 ? 0.6 : 0; f.pawPan = 0.4; f.pawWalked = 60 * dt; f.napNear = s < 8 ? 0.4 : 0; f.napPan = -0.4;
    once(17.5, ev('helper-banked', { strength: 0.7 })); once(18, ev('milestone', { kind: 1 + Math.floor(t / 20) })); once(19.4, ev('tool-swap', { kind: 0 }));
    return f;
  }
  function fft(re, im) { const n = re.length; for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
    for (let l = 2; l <= n; l <<= 1) { const w = -2 * Math.PI / l; for (let i = 0; i < n; i += l) for (let k = 0; k < l / 2; k++) { const c = Math.cos(w * k), s = Math.sin(w * k), p = i + k, q = p + l / 2, x = re[q] * c - im[q] * s, y = re[q] * s + im[q] * c; re[q] = re[p] - x; im[q] = im[p] - y; re[p] += x; im[p] += y; } } }
  const dB = v => +(20 * Math.log10(Math.max(1e-9, v))).toFixed(1);
  function measure(b, ceiling) {
    const L = b.getChannelData(0), R = b.getChannelData(1), n = L.length; let peak = 0, sum = 0, dcL = 0, dcR = 0, bad = 0, clipped = 0, loudest = 0, window_ = 0; const W = SR * 0.4 | 0;
    for (let i = 0; i < n; i++) { const l = L[i], r = R[i]; if (!Number.isFinite(l + r)) { bad++; continue; } const p = Math.max(Math.abs(l), Math.abs(r)), e = (l * l + r * r) / 2; if (p > peak) peak = p; if (p > ceiling) clipped++; sum += e; dcL += l; dcR += r; window_ += e; if (i >= W) window_ -= (L[i - W] ** 2 + R[i - W] ** 2) / 2; if (window_ > loudest) loudest = window_; }
    const N = 4096, spec = new Float64Array(N / 2), hop = Math.max(N, Math.floor(n / 400));
    for (let at = 0; at + N < n; at += hop) { const re = new Float64Array(N), im = new Float64Array(N); for (let i = 0; i < N; i++) re[i] = (L[at + i] + R[at + i]) / 2 * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / N)); fft(re, im); for (let k = 1; k < N / 2; k++) spec[k] += re[k] ** 2 + im[k] ** 2; }
    let num = 0, den = 0, high = 0; for (let k = 1; k < N / 2; k++) { const f = k * SR / N; num += f * spec[k]; den += spec[k]; if (f > 6000) high += spec[k]; }
    const M = SOUND.master, k = 10 ** (M.ceilingKnee / 20), room = 10 ** (M.ceiling / 20) - k; let bent = 0; for (let i = 0; i < n; i++) if (Math.max(Math.abs(L[i]), Math.abs(R[i])) > k) bent++;
    // The output can never exceed the ceiling, so "clipped" alone says little. into: the peak before the ceiling bent it; bent: ms spent above its knee
    // lasts: s from the first to the last moment within 40 dB of the peak, the room's own echo included
    let first = -1, last = -1; for (let i = 0; i < n; i++) if (Math.max(Math.abs(L[i]), Math.abs(R[i])) > peak * 0.01) { if (first < 0) first = i; last = i; }
    return { lasts: +((last - first) / SR).toFixed(2), peak: dB(peak), into: dB(peak <= k ? peak : k + room * Math.atanh(Math.min(0.999999, (peak - k) / room))), bent: +(1000 * bent / SR).toFixed(2), rms: dB(Math.sqrt(sum / n)), loudest: dB(Math.sqrt(loudest / W)), dc: +Math.max(Math.abs(dcL), Math.abs(dcR)).toFixed(6) / n, clipped, bad, centroid: Math.round(num / (den || 1)), above6k: +(100 * high / (den || 1)).toFixed(1) };
  }
  // The strongest spectral peak of each half second, in cents from the nearest note of the scale
  function tuning(b, scale) {
    const L = b.getChannelData(0), R = b.getChannelData(1), N = 32768; let inside = 0, all = 0;
    for (let at = 0; at + N < L.length; at += SR / 2) {
      const re = new Float64Array(N), im = new Float64Array(N); for (let i = 0; i < N; i++) re[i] = (L[at + i] + R[at + i]) * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / N)); fft(re, im);
      let best = 0, k0 = 0; const lo = Math.ceil(150 * N / SR), hi = 1500 * N / SR; for (let k = lo; k < hi; k++) { const e = re[k] ** 2 + im[k] ** 2; if (e > best) { best = e; k0 = k; } } if (best < 1e-3) continue;
      const m = k => Math.log(Math.hypot(re[k], im[k]) + 1e-12), d = 0.5 * (m(k0 - 1) - m(k0 + 1)) / (m(k0 - 1) - 2 * m(k0) + m(k0 + 1)), midi = 69 + 12 * Math.log2((k0 + d) * SR / N / 440), off = Math.min(...[-1, 0, 1].map(o => Math.round(midi) + o).filter(q => scale.includes(((q % 12) + 12) % 12)).map(q => Math.abs(q - midi) * 100), 999);
      all++; if (off < 45) inside++;
    }
    return { checked: all, inKey: inside };
  }
  function wav(b) { const L = b.getChannelData(0), R = b.getChannelData(1), n = L.length, v = new DataView(new ArrayBuffer(44 + n * 4)), txt = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
    txt(0, 'RIFF'); v.setUint32(4, 36 + n * 4, true); txt(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 2, true); v.setUint32(24, SR, true); v.setUint32(28, SR * 4, true); v.setUint16(32, 4, true); v.setUint16(34, 16, true); txt(36, 'data'); v.setUint32(40, n * 4, true);
    for (let i = 0; i < n; i++) { v.setInt16(44 + i * 4, Math.max(-1, Math.min(1, L[i])) * 32767, true); v.setInt16(46 + i * 4, Math.max(-1, Math.min(1, R[i])) * 32767, true); } const u = new Uint8Array(v.buffer); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s); }
  // A real flight: the game itself, stepped as main.js steps it, heard through the real director. Up at 1 s until the tank is dry, down, refill, a short second flight and a restart in mid-air
  async function flight(prog, grounded, held) {
    const sim = await import('/src/sim.js'), { view, economy } = sim, heard = []; sim.seedRandom(7); sim.restart(); sim.set({ lvl: { jet: 1 }, x: 300, y: 500, yaw: 0, keys: ['KeyW'] }); sim.forceRestoration(prog); let k = 0;
    return { heard, frame(audio, dt) {
      const t = k++ * dt; if (k === 61 && !grounded) sim.setThrust(true); if (k === 341 && !held) { sim.setThrust(false); sim.set({ keys: [] }); } if (k === 720 && !grounded) sim.setThrust(true); if (k === 800) { sim.restart(); }
      for (let s = 2; s > 0; s--) sim.step(s); sim.collect(dt); sim.updatePlants(dt); sim.updateGround(dt); sim.updateFalling(dt); sim.easeVisuals();
      for (const e of audio.update(view, economy, dt).events) heard.push(`${t.toFixed(2)} ${e.type}`);
    } };
  }
  // The office, the same way (this page has to be opened with ?level=5). script: [[second, what to set in the sim], …]; kept: the state the page starts in, as if loaded from a save
  async function office(script, kept) {
    const sim = await import('/src/sim.js'), { view, economy } = sim, heard = [], todo = script.slice(); if (!view.building) throw new Error('not in the office'); sim.seedRandom(7); sim.restart(); sim.set({ keys: [], acting: false }); if (kept) sim.set(kept); sim.snapVisuals(); let k = 0;
    return { heard, frame(audio, dt) {
      const t = k++ * dt; while (todo.length && t >= todo[0][0]) sim.set(todo.shift()[1]);
      for (let s = 2; s > 0; s--) sim.step(s); sim.collect(dt); sim.updatePlants(dt); sim.updateGround(dt); sim.updateFalling(dt); sim.easeVisuals(); if (k % 12 === 0) sim.checkCleared();
      const f = audio.update(view, economy, dt); for (const e of f.events) heard.push(`${t.toFixed(2)} ${e.type}${e.type === 'pulse' ? ` (threw ${view.pulse.hit})` : ''}`); if (k % 120 === 1) heard.push(`${t.toFixed(0)} s: room ${f.room} foul ${f.foul.toFixed(2)}`);
    } };
  }
  window.__render = async ({ place = 1, prog = 0, seconds = 4, music = false, ambience = false, mode = 'cue', event, act, frame, grounded, held, script, kept, solo, seed = 5, events = [], frames = [] }) => {
    const was = {}; if (solo) for (const k of ['vent', 'buzz', 'drone', 'tick', 'breath']) if (!solo.includes(k)) { was[k] = SOUND.indoor[k].db; SOUND.indoor[k].db = -200; }      // solo: only these layers of the office's air
    const fly = mode === 'flight' ? await flight(prog, grounded, held) : mode === 'office' ? await office(script, kept) : null;
    const ctx = new OfflineAudioContext(2, seconds * SR, SR), random = rng(seed), audio = createAudio({ context: ctx, random, place, music }), seen = new Set(), dt = 1 / FPS, due = events.slice().sort((p, q) => p[0] - q[0]); audio.setAmbience(ambience); let k = 0;
    const tick = () => {
      if (fly) { fly.frame(audio, dt); return; }
      const t = k++ * dt; let f = mode === 'play' ? play(t, dt, prog, seen, random) : frameOf({ prog, suction: 0, x: 500, y: 400, ...(frame && t < (frame.until || 1e9) ? frame : {}) });
      if (mode === 'cue' && k === 3) { if (event) f.events = [ev(event.type, event)]; if (act) audio[act[0]](...act.slice(1)); } if (act && act[2] && t >= act[2] && !seen.has('off')) { seen.add('off'); audio.hold(false); }
      while (due.length && t >= due[0][0]) { const [, type, o] = due.shift(); f.events.push(ev(type, o)); }      // events: [[second, type, what], …]
      for (const [from, to, o] of frames) if (t >= from && t < to) Object.assign(f, o);                             // frames: [[from, to, what the frame holds], …]
      audio.run(f, dt);
    };
    audio.resume(); for (let t = dt; t < seconds; t += dt) ctx.suspend(t).then(() => { tick(); ctx.resume(); });
    const b = await ctx.startRendering(); for (const k in was) SOUND.indoor[k].db = was[k];
    return { ...measure(b, Math.pow(10, SOUND.master.ceiling / 20) + 1e-4), ...(music && mode === 'still' ? tuning(b, (SOUND.music.levels[place] || SOUND.music.levels[1]).scale) : {}), peakNodes: audio.stats().peak, peakVoices: audio.stats().peakVoices, left: audio.stats().voices, ...(fly ? { heard: fly.heard } : {}), wav: wav(b) };
  };
  return true;
}

const jobs = [], add = (name, o) => jobs.push([name, o]);
for (const place of [1, 2, 3, 4]) for (const prog of [0, 0.5, 1]) add(`play-L${place}-${prog * 100}`, { place, prog, seconds: 60, music: true, ambience: true, mode: 'play' });
for (const place of [1, 2, 3, 4]) for (const prog of [0, 0.3, 0.6, 1]) add(`music-L${place}-${prog * 100}`, { place, prog, seconds: 60, music: true, mode: 'still' });
for (const place of [1, 2, 3, 4]) for (const prog of [0, 1]) add(`ambience-L${place}-${prog * 100}`, { place, prog, seconds: 60, ambience: true, mode: 'still' });
const cue = (name, type, o = {}, extra = {}) => add(`cue-${name}`, { event: { type, ...o }, ...extra });
cue('tool-broom', 'tool-swap', { kind: 0 }, { seconds: 1 }); cue('tool-blower', 'tool-swap', { kind: 1 }, { seconds: 1 }); cue('gate-prompt-open', 'gate-prompt', {}, { seconds: 2 }); cue('gate-prompt-shut', 'gate-prompt', { strength: 0.5 }, { seconds: 2 });
cue('gate-leaving', 'leaving', {}, { seconds: 2.5 }); for (const place of [1, 2, 3, 4]) cue(`arrived-L${place}`, 'arrived', {}, { place, seconds: 4 });
cue('preview-ok', 'ghost', { kind: 1 }, { seconds: 1 }); cue('preview-no', 'ghost', { kind: 0 }, { seconds: 1 }); for (const k of [1, 2, 3]) cue(`milestone-${k * 25}`, 'milestone', { kind: k }); cue('won', 'won', {}, { seconds: 8 }); cue('cleared', 'cleared', {}, { seconds: 4 });
add('cue-wipe-complete', { act: ['hold', true], seconds: 3.5 }); add('cue-wipe-let-go', { act: ['hold', true, 0.8], seconds: 2 });
cue('burrow-dug', 'dug', {}, { seconds: 1.5 }); cue('helper-banked', 'helper-banked', {}, { seconds: 1 });
for (const k of ['frog', 'dragonfly', 'rabbit', 'rats']) add(`cue-${k}`, { act: ['animal', k], seconds: 2.5 }); add('cue-lark', { act: ['far', 'lark'], seconds: 5 });
add('blower-power-1', { frame: { blowing: 1, blowPower: 1, until: 3 }, seconds: 5 }); add('blower-power-3-litter', { frame: { blowing: 1, blowPower: 1.75, blownPieces: 40, until: 3 }, seconds: 5 });
add('helper-walking', { frame: { pawNear: 0.8, pawWalked: 1, pawPan: -0.5 }, seconds: 10 }); add('helper-asleep', { frame: { napNear: 0.8, napPan: 0.5 }, seconds: 10 });

cue('jet-ignite', 'jet-ignite', {}, { seconds: 1.5 }); cue('jet-landing', 'landing', {}, { seconds: 1.5 }); cue('jet-landing-softest', 'landing', { strength: 0.5 }, { seconds: 1.5 }); cue('jet-touch-down', 'touch-down', {}, { seconds: 1 }); cue('jet-dry', 'jet-dry', {}, { seconds: 1.5 }); cue('jet-full', 'jet-full', {}, { seconds: 2 });
add('jet-hovering', { frame: { jet: 1, height: 400, until: 3 }, seconds: 5 }); add('jet-climbing', { frame: { jet: 1, height: 400, climb: 300, until: 3 }, seconds: 5 }); add('jet-on-the-ground', { frame: { jet: 1, wash: 1, until: 3 }, seconds: 5 });
add('jet-wind-ceiling', { frame: { height: 650, aloft: 1, until: 3 }, seconds: 5 }); add('jet-wind-falling', { frame: { height: 325, aloft: 0.5, climb: -640, until: 3 }, seconds: 5 });
add('jet-flight-dry', { mode: 'flight', seconds: 16 }); add('jet-flight-key-held', { mode: 'flight', held: true, seconds: 13 }); for (const place of [3, 4]) for (const prog of [0, 0.95]) for (const grounded of [false, true]) add(`jet-mix-L${place}-${prog * 100}${grounded ? '-no-flight' : ''}`, { place, prog, grounded, mode: 'flight', seconds: 16, music: true, ambience: true });

// The office, level 5. air-*: the bed alone; broom, litter: those alone, to compare it with; scene-*: the real game and director, everything on
for (const [name, foul] of [['foul', 1], ['swept', 0.3], ['clear', 0]]) add(`office-air-${name}`, { place: 5, prog: 0.8, frame: { foul }, ambience: true, mode: 'still', seconds: 30 });
for (const solo of ['drone', 'tick', 'breath']) add(`office-layer-${solo}`, { place: 5, frame: { foul: 1 }, solo: [solo], ambience: true, mode: 'still', seconds: 30 });
add('office-broom', { place: 5, frame: { pushSpeed: 220, load: 0.4 }, seconds: 5 }); add('office-litter', { place: 5, frame: { movingPieces: 25, movingMix: [10, 3.5, 3, 3, 5.5] }, seconds: 5 }); add('office-steps', { place: 5, frame: { walkSpeed: 220 }, seconds: 5 });
for (const type of ['banked', 'room-clean', 'potted', 'milestone', 'won', 'cleared']) cue(`office-${type}`, type, { kind: 2 }, { place: 5, seconds: type === 'won' ? 8 : 4 });
const here = { x: 240, y: 60, yaw: 1.2 }, sweeping = { ...here, acting: true, keys: ['KeyW'] }, full = { place: 5, level: 5, mode: 'office', music: true, ambience: true };
add('office-scene-foul', { ...full, seconds: 16, script: [[3, sweeping], [5, sweeping], [7, sweeping], [9, { keys: [], acting: false }]], kept: here });
add('office-scene-clearing', { ...full, seconds: 16, script: [[3, sweeping], [4.5, { keys: [] }], [5, { acting: false }], [6, { sweptRooms: [1] }]], kept: here });
add('office-scene-potting', { ...full, seconds: 20, script: [[4, { pots: [[2, 0]] }], [7, { pots: [[3, 0]] }]], kept: { ...here, sweptRooms: [1] } });
add('office-scene-walking', { ...full, seconds: 14, script: [[3, { x: 240, y: 200, yaw: Math.PI / 2, keys: ['KeyW'] }]], kept: { ...here, sweptRooms: [1], pots: [[2, 1], [3, 1]] } });
add('office-rooms-swapped', { ...full, music: false, solo: ['vent', 'buzz', 'drone'], seconds: 12, script: [[4, { x: 800, y: 200 }], [8, here]], kept: { ...here, sweptRooms: [1], pots: [[2, 1], [3, 1]] } });      // clear, thick, clear: the bed alone, to look for clicks
add('office-scene-last-piece', { ...full, seconds: 16, script: [[4, { sweptRooms: [0, 1, 2, 3, 4, 5, 6] }], [8, { pots: Array.from({ length: 15 }, (_, i) => [i, 1]) }]], kept: here });

// The pyramid, level 6: the pulse and uranium. busy-*: sweeping a full load, everything on the move, 12 swallowed pieces a second and the music, with and without the pulse on top
const P6 = { place: 6, seconds: 3 }, uranium = { organic: false, rare: true, litter: 4 };
cue('pyramid-pulse', 'pulse', {}, P6); cue('pyramid-pulse-nothing-hit', 'pulse', { strength: 0 }, P6); cue('pyramid-pulse-ready', 'pulse-ready', {}, P6); cue('pyramid-pulse-bought', 'pulse-bought', {}, P6); cue('pyramid-uranium', 'banked', uranium, P6);
cue('pyramid-piece-can', 'banked', { organic: false, litter: 1 }, P6); cue('pyramid-piece-paper', 'banked', {}, P6);
const stream = Array.from({ length: 30 }, (_, i) => [1 + i / 12, 'banked', i % 10 === 5 ? uranium : { organic: i % 2 === 0 }]), busy = { place: 6, seconds: 5, music: true, ambience: true, prog: 0.6, frames: [[0.3, 4, { pushSpeed: 330, load: 1, walkSpeed: 220, movingPieces: 60, movingMix: [20, 15, 10, 10, 5] }]] };
for (const seed of [5, 6, 7]) { add(`pyramid-busy-${seed}-no-pulse`, { ...busy, seed, events: stream }); add(`pyramid-busy-${seed}-pulse`, { ...busy, seed, events: [...stream, [2, 'pulse', {}]] }); add(`pyramid-busy-${seed}-pulse-and-flick`, { ...busy, seed, events: [...stream, [2, 'pulse', {}], [2, 'flick', {}], [2.05, 'room-clean', {}]] }); }
add('pyramid-busy-5-ready', { ...busy, seed: 5, events: [...stream, [2, 'pulse-ready', {}]] });
add('pyramid-scene', { place: 6, level: 6, mode: 'office', music: true, ambience: true, seconds: 25, kept: { lvl: { pulse: 1 }, x: 200, y: 200, yaw: 1 }, script: [[2, { pulse: 1 }]] });      // the real game and director: fired once, ready 20 s later

// The gust, level 6: its moments alone; its stream steady, at power 2, with 40 pieces in the fan, and running out; the stream and the broom over the same time, to compare; then in the middle of the busy sweeping, at its loudest from 1 s on, and started again at the very moment the pulse goes off
for (const name of ['start', 'dry', 'refused', 'full', 'bought']) cue(`gust-${name}`, `gust-${name}`, {}, P6);
const blow = (name, o) => add(`gust-stream-${name}`, { place: 6, seconds: 5, frame: { gust: 1, ...o } }); blow('steady', {}); blow('power-2', { gustPower: 2 }); blow('hit-40', { gustHit: 40 }); blow('loudest', { gustPower: 2, gustHit: 40 }); blow('last-of-it', { gustEnd: 1 });
add('gust-stream-running-out', { place: 6, seconds: 5, frames: [[0.5, 4, { gust: 1 }], ...Array.from({ length: 30 }, (_, i) => [4 + i / 60, 4 + (i + 1) / 60, { gust: 1, gustEnd: i / 30 }])] }); add('gust-stream-let-go', { place: 6, seconds: 3, frames: [[0.5, 2, { gust: 1 }]] }); add('gust-broom-alone', { place: 6, seconds: 5, frame: { pushSpeed: 330, load: 1 } });
const gale = { ...busy, frames: [...busy.frames, [1, 3.9, { gust: 1, gustPower: 2, gustHit: 40 }]] }, puff = [2, 'gust-start', {}];
for (const seed of [5, 6, 7]) { add(`gust-busy-${seed}-no-pulse`, { ...gale, seed, events: [...stream, puff] }); add(`gust-busy-${seed}-pulse`, { ...gale, seed, events: [...stream, [2, 'pulse', {}], puff] }); add(`gust-busy-${seed}-pulse-and-flick`, { ...gale, seed, events: [...stream, [2, 'pulse', {}], puff, [2, 'flick', {}], [2.05, 'room-clean', {}]] }); }
for (const name of ['dry', 'refused', 'full', 'bought']) add(`gust-busy-5-${name}`, { ...busy, seed: 5, events: [...stream, [2, `gust-${name}`, {}]] });
add('gust-scene', { place: 6, level: 6, mode: 'office', music: true, ambience: true, seconds: 24, kept: { lvl: { gust: 1, pulse: 1 }, x: 200, y: 200, yaw: 1 }, script: [[1, { gust: true }], [2, { pulse: 1 }], [6, { gust: false }], [19, { gustLeft: 0.2 }], [19.2, { gust: true }], [20, { gust: false }]] });      // the real game and director: held until it runs dry, full 12 s later, then asked for with too little air

// The black hole, level 6. Its moments alone (the throw holds the flight and the landing; the closing is a cue of its own), at its first size and at its largest; its hum, steady, and over a
// whole hole (opening, 5 s with its time running out, closing); then all of it in the middle of the busy sweeping, alone and landing at the very moment the pulse goes off; then in the real game
const small = 26 / 62, thrown = { fly: 0.45, strength: small }, shut = { shut: 0.35, strength: small };
cue('hole', 'hole', thrown, P6); cue('hole-largest', 'hole', { fly: 0.45 }, P6); cue('hole-shut', 'hole-shut', shut, { place: 6, seconds: 1.5 }); cue('hole-shut-largest', 'hole-shut', { shut: 0.35 }, { place: 6, seconds: 1.5 });
for (const name of ['ready', 'bought', 'refused']) cue(`hole-${name}`, `hole-${name}`, {}, P6);
add('hole-hum', { place: 6, seconds: 5, frame: { hole: 1, holeSize: small } }); add('hole-hum-largest', { place: 6, seconds: 5, frame: { hole: 1, holeSize: 1 } });
// from: the second it is thrown. Its frames: opening over 0.3 s, open, closing over 0.35 s
const whole = (from, size) => { const land = from + 0.45, close = land + 4.65, step = 1 / 60, at = [];
  for (let t = land; t < close + 0.35; t += step) { const up = Math.min(1, (t - land) / 0.3), down = Math.min(1, (close + 0.35 - t) / 0.35), ease = v => v * v * (3 - 2 * v); at.push([t, t + step, { hole: ease(Math.min(up, down)), holeSize: size, holeLeft: 1 - (t - land) / 5 }]); }
  return { frames: at, events: [[from, 'hole', { fly: 0.45, strength: size }], [close, 'hole-shut', { shut: 0.35, strength: size }]] }; };
for (const [name, size] of [['hole-whole', small], ['hole-whole-largest', 1]]) { const W = whole(0.5, size); add(name, { place: 6, seconds: 7.5, frames: W.frames, events: W.events }); }
const long = { ...busy, seconds: 8, frames: [[0.3, 7, busy.frames[0][2]]] }, falling = Array.from({ length: 40 }, (_, i) => [2.5 + i / 9, 'banked', i % 10 === 5 ? uranium : { organic: i % 2 === 0 }]), open = whole(2, small);
for (const seed of [5, 6, 7]) { const all = { ...long, seed, frames: [...long.frames, ...open.frames] }; add(`hole-busy-${seed}`, { ...all, events: [...stream, ...open.events, ...falling] }); add(`hole-busy-${seed}-pulse`, { ...all, events: [...stream, ...open.events, [2.45, 'pulse', {}], ...falling] }); add(`hole-busy-${seed}-none`, { ...long, seed, events: [...stream, ...falling] }); }
for (const name of ['ready', 'bought', 'refused']) add(`hole-busy-5-${name}`, { ...busy, seed: 5, events: [...stream, [2, `hole-${name}`, {}]] });
add('hole-scene', { place: 6, level: 6, mode: 'office', music: true, ambience: true, seconds: 36, kept: { lvl: { hole: 1 }, x: 330, y: 200, yaw: Math.PI }, script: [[2, { hole: 1 }], [4, { hole: 1 }]] });      // the real game and director: thrown once, asked for again while it recharges, closing 5.1 s after the throw, ready 30 s after it

// Lockers and notice boards: alone, then in the middle of the same busy sweeping as above, then in the real game (level 7: a board and a locker in two rooms)
cue('found-locker', 'locker-open', { kind: 1 }, P6); cue('found-locker-own', 'locker-open', { kind: 0 }, P6); cue('found-wrong-code', 'locker-wrong', {}, P6); for (const k of [0, 1, 2]) cue(`found-wheel-${k + 1}`, 'wheel-tick', { kind: k }, P6);
cue('found-ivy-planted', 'ivy-planted', {}, P6); cue('found-note', 'note-clear', {}, P6); cue('found-note-far', 'note-clear', { strength: 0.35, pan: -0.6 }, P6); add('found-ivy-growing', { place: 6, frame: { ivyNear: 1 }, seconds: 20 });
for (const seed of [5, 6, 7]) { add(`found-busy-${seed}-locker`, { ...busy, seed, events: [...stream, [2, 'locker-open', { kind: 1 }]] }); add(`found-busy-${seed}-locker-pulse`, { ...busy, seed, events: [...stream, [2, 'pulse', {}], [2, 'locker-open', { kind: 1 }]] }); add(`found-busy-${seed}-note`, { ...busy, seed, events: [...stream, [2, 'note-clear', {}]] }); }
const floor7 = { place: 7, level: 7, mode: 'office', music: true, ambience: true }, clean7 = { poll: [0, 0, 0, 0] };
add('found-scene', { ...floor7, seconds: 26, kept: { ...clean7, organic: 100, x: 700, y: 110, yaw: Math.PI }, script: [[2, { lockers: [0] }], [4, { x: 540, y: 1110, yaw: 0 }], [5, { ivy: [[0, 0]] }], [6, { ivy: [[0, 0.94]] }]] });
add('found-scene-kept', { ...floor7, seconds: 8, kept: { ...clean7, lockers: [0, 1], ivy: [[0, 1], [1, 1]], x: 700, y: 110, yaw: Math.PI }, script: [] });      // as if loaded: nothing of theirs may be heard
for (const place of [8, 9, 10]) { add(`floor-${place}-music`, { place, prog: 0.6, seconds: 60, music: true, mode: 'still' }); add(`floor-${place}-air`, { place, prog: 0.6, frame: { foul: 0.5 }, seconds: 30, ambience: true, mode: 'still' }); cue(`floor-${place}-arrived`, 'arrived', {}, { place, seconds: 4 }); }
add('floor-6-music', { place: 6, prog: 0.6, seconds: 60, music: true, mode: 'still' });

const pages = {}, table = []; let failed = 0;
async function pageFor(level) {              // the sim is one level's for as long as its page lives
  if (pages[level]) return pages[level]; const page = pages[level] = await openPage(`${a.base}/src/audio/audition.html?level=${level}`, { width: 800, height: 600 });
  for (let i = 0; !(await page.evaluate('!!window.__audition')); i++) { if (i > 100) throw new Error('the audition page did not load: ' + page.errors.join('; ')); await page.sleep(100); }
  await page.evaluate(`(${kit})()`); return page;
}
try {
  for (const [name, o] of jobs) {
    if (a.only && !name.includes(a.only)) continue;
    const { wav, ...m } = await (await pageFor(o.level || 1)).evaluate(`window.__render(${JSON.stringify(o)})`, 180000); writeFileSync(join(out, `${name}.wav`), Buffer.from(wav, 'base64'));
    const wrong = []; if (m.bad) wrong.push('NaN'); if (m.clipped) wrong.push('clips'); if (m.rms < -75) wrong.push('silent'); if (Math.abs(m.dc) > 1e-3) wrong.push('DC'); if (m.checked && m.inKey < m.checked * 0.97) wrong.push('off key');
    failed += wrong.length ? 1 : 0; table.push({ name, ...m }); console.log(name.padEnd(26), `peak ${m.peak}  into the ceiling ${m.into} (${m.bent} ms over its knee)  lasts ${m.lasts} s  rms ${m.rms}  loudest 0.4s ${m.loudest}  dc ${m.dc.toExponential(0)}  clipped ${m.clipped}  centroid ${m.centroid} Hz  >6k ${m.above6k}%  nodes ${m.peakNodes}  voices ${m.peakVoices}${m.checked ? `  in key ${m.inKey}/${m.checked}` : ''}${m.heard ? '\n    heard: ' + m.heard.join(', ') : ''}${wrong.length ? '  WRONG: ' + wrong.join(', ') : ''}`);
  }
  for (const page of Object.values(pages)) if (page.errors.length) { failed++; console.log('page errors:', page.errors); }
} finally { for (const page of Object.values(pages)) await page.close(); }
writeFileSync(join(out, 'measurements.json'), JSON.stringify(table, null, 1)); console.log(failed ? `${failed} wrong` : 'all fine'); process.exit(failed ? 1 : 0);
