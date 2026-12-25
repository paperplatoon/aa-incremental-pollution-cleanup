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
  const ev = (type, o) => ({ type, strength: 1, litter: 0, organic: true, kind: 0, afterFlick: false, pan: 0, ...o });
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
    return { peak: dB(peak), rms: dB(Math.sqrt(sum / n)), loudest: dB(Math.sqrt(loudest / W)), dc: +Math.max(Math.abs(dcL), Math.abs(dcR)).toFixed(6) / n, clipped, bad, centroid: Math.round(num / (den || 1)), above6k: +(100 * high / (den || 1)).toFixed(1) };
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
  window.__render = async ({ place = 1, prog = 0, seconds = 4, music = false, ambience = false, mode = 'cue', event, act, frame, grounded, held, seed = 5 }) => {
    const fly = mode === 'flight' ? await flight(prog, grounded, held) : null;
    const ctx = new OfflineAudioContext(2, seconds * SR, SR), random = rng(seed), audio = createAudio({ context: ctx, random, place, music }), seen = new Set(), dt = 1 / FPS; audio.setAmbience(ambience); let k = 0;
    const tick = () => {
      if (fly) { fly.frame(audio, dt); return; }
      const t = k++ * dt; let f = mode === 'play' ? play(t, dt, prog, seen, random) : frameOf({ prog, suction: 0, x: 500, y: 400, ...(frame && t < (frame.until || 1e9) ? frame : {}) });
      if (mode === 'cue' && k === 3) { if (event) f.events = [ev(event.type, event)]; if (act) audio[act[0]](...act.slice(1)); } if (act && act[2] && t >= act[2] && !seen.has('off')) { seen.add('off'); audio.hold(false); }
      audio.run(f, dt);
    };
    audio.resume(); for (let t = dt; t < seconds; t += dt) ctx.suspend(t).then(() => { tick(); ctx.resume(); });
    const b = await ctx.startRendering();
    return { ...measure(b, Math.pow(10, SOUND.master.ceiling / 20) + 1e-4), ...(music && mode === 'still' ? tuning(b, SOUND.music.levels[place].scale) : {}), peakNodes: audio.stats().peak, peakVoices: audio.stats().peakVoices, left: audio.stats().voices, ...(fly ? { heard: fly.heard } : {}), wav: wav(b) };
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

const page = await openPage(`${a.base}/src/audio/audition.html`, { width: 800, height: 600 }); let failed = 0; const table = [];
try {
  for (let i = 0; !(await page.evaluate('!!window.__audition')); i++) { if (i > 100) throw new Error('the audition page did not load: ' + page.errors.join('; ')); await page.sleep(100); }
  await page.evaluate(`(${kit})()`);
  for (const [name, o] of jobs) {
    if (a.only && !name.includes(a.only)) continue;
    const { wav, ...m } = await page.evaluate(`window.__render(${JSON.stringify(o)})`, 180000); writeFileSync(join(out, `${name}.wav`), Buffer.from(wav, 'base64'));
    const wrong = []; if (m.bad) wrong.push('NaN'); if (m.clipped) wrong.push('clips'); if (m.rms < -75) wrong.push('silent'); if (Math.abs(m.dc) > 1e-3) wrong.push('DC'); if (m.checked && m.inKey < m.checked * 0.97) wrong.push('off key');
    failed += wrong.length ? 1 : 0; table.push({ name, ...m }); console.log(name.padEnd(26), `peak ${m.peak}  rms ${m.rms}  loudest 0.4s ${m.loudest}  dc ${m.dc.toExponential(0)}  clipped ${m.clipped}  centroid ${m.centroid} Hz  >6k ${m.above6k}%  nodes ${m.peakNodes}  voices ${m.peakVoices}${m.checked ? `  in key ${m.inKey}/${m.checked}` : ''}${m.heard ? '\n    heard: ' + m.heard.join(', ') : ''}${wrong.length ? '  WRONG: ' + wrong.join(', ') : ''}`);
  }
  if (page.errors.length) { failed++; console.log('page errors:', page.errors); }
} finally { await page.close(); }
writeFileSync(join(out, 'measurements.json'), JSON.stringify(table, null, 1)); console.log(failed ? `${failed} wrong` : 'all fine'); process.exit(failed ? 1 : 0);
