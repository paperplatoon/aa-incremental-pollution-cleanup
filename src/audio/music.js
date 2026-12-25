// The composer: endless quiet music, as plain notes. Pure: no Web Audio, no DOM; all randomness comes from the generator it is given.
// A phrase is 8 bars of 4 beats over a fixed cycle of 4 chords. Every note says from which restoration on it is played, so one phrase
// serves the whole way from a bare clearing to a restored one. The settings are SOUND.music in engine.js.
export const BEATS = 32, PER_CHORD = 8;
export const hz = midi => 440 * Math.pow(2, (midi - 69) / 12);
const pc = midi => ((midi % 12) + 12) % 12;
export const chordAt = (level, beat) => { const c = level.chords.length; return level.chords[((Math.floor(beat / PER_CHORD) % c) + c) % c]; };
export function ladder([lo, hi], classes) { const out = []; for (let m = lo; m <= hi; m++) if (classes.includes(pc(m))) out.push(m); return out; }

// Where the notes of a two-bar statement fall, in beats
const RHYTHMS = [[0, 1.5, 3], [0, 1, 2.5, 4], [0, 2, 3, 4.5], [0.5, 2, 3.5, 5], [0, 3, 4], [0, 1.5, 2, 4, 5.5], [1, 2, 3.5], [0, 0.5, 2, 4.5], [0, 2.5, 3, 5]];

// L: one of SOUND.music.levels; M: SOUND.music.layers (which voice comes in when)
export function createComposer(L, M, random) {
  const rand = (a, b) => a + random() * (b - a), pick = list => list[Math.floor(random() * list.length)], int = (a, b) => Math.floor(rand(a, b + 1));
  const steps = ladder(L.range, L.scale), high = ladder(L.fluteRange, L.scale);
  const tonesOf = c => c.pad.map(pc);
  const nearest = (m, classes, [lo, hi]) => { for (let d = 0; d < 12; d++) for (const s of random() < 0.5 ? [d, -d] : [-d, d]) if (m + s >= lo && m + s <= hi && classes.includes(pc(m + s))) return m + s; return m; };
  let before = '', beforeLonely = '';

  function line(voice, at, rhythm, contour, start, needs, vel) {      // a rhythm and a walk along the scale, made to fit the chords it meets
    let i = start; const out = [];
    rhythm.forEach((r, k) => {
      i += k ? contour[k - 1] : 0; if (i < 0) i = -i; if (i >= steps.length) i = 2 * (steps.length - 1) - i; i = Math.max(0, Math.min(steps.length - 1, i));
      const beat = at + r, strong = r % 1 === 0, midi = strong || k === rhythm.length - 1 ? nearest(steps[i], tonesOf(chordAt(L, beat)), L.range) : steps[i];
      out.push({ voice, beat, midi, vel: vel * (strong ? 1 : 0.8) * rand(0.85, 1), from: needs[k], detune: 0 });
    });
    return out;
  }
  function attempt() {
    const notes = [], [m0, m1] = M.motif, sparse = random() < 0.2;
    // The statement, a rest, its variation, and an ending
    const rhythm = pick(RHYTHMS), contour = rhythm.map(() => pick([-2, -1, -1, 1, 1, 2])), start = int(steps.length * 0.3 | 0, steps.length * 0.7 | 0);
    const needs = rhythm.map((_, k) => (k === 0 ? m0 : k === rhythm.length - 1 ? m0 + 0.02 : rand(m1 * 0.7, 0.75)));
    notes.push(...line('motif', 0, rhythm, contour, start, needs, 1));
    if (!sparse) {
      const turned = contour.slice(); turned[int(0, turned.length - 1)] *= -1;
      notes.push(...line('motif', 16, rhythm, turned, start + pick([-1, 0, 1]), needs.map(n => n + 0.04), 0.9));
      const end = 24 + pick([0, 1, 2]); notes.push({ voice: 'motif', beat: end, midi: nearest(pick(steps), tonesOf(chordAt(L, end)), L.range), vel: 0.75, from: 0.45, detune: 0 });
    }
    // The second voice picks up the tail of what it heard, in the rests
    for (const at of sparse ? [10] : [9, 26]) {
      const n = int(2, 3), r = [0, 1.5, 3].slice(0, n), c = contour.slice(-n);
      notes.push(...line('answer', at + pick([0, 0.5]), r, c, start + pick([-2, 1, 2]), r.map((_, k) => M.answer[0] + k * 0.1), 0.9));
    }
    for (let c = 0; c < BEATS / PER_CHORD; c++) {
      const chord = L.chords[c % L.chords.length], at = c * PER_CHORD;
      notes.push({ voice: 'pad', beat: at, midi: chord.pad[0], chord: chord.pad, length: PER_CHORD, vel: 1, from: M.pad[0], detune: 0 });
      notes.push({ voice: 'bass', beat: at, midi: chord.bass, length: 5, vel: 1, from: M.bass[0], detune: 0 });
      if (random() < 0.4 && tonesOf(chord).includes(pc(chord.bass + 7))) notes.push({ voice: 'bass', beat: at + pick([5, 6]), midi: chord.bass + 7, length: 2, vel: 0.6, from: M.bass[1], detune: 0 });
    }
    if (random() < L.fluteChance) {
      let at = pick([8, 16, 17]), i = int(2, high.length - 3);
      for (let k = int(2, 4); k > 0 && at < 30; k--) { const length = pick([2, 3, 4]); notes.push({ voice: 'flute', beat: at, midi: nearest(high[i], tonesOf(chordAt(L, at)), L.fluteRange), length, vel: rand(0.8, 1), from: M.flute[0], detune: 0 }); at += length; i = Math.max(0, Math.min(high.length - 1, i + pick([-1, -1, 1, 2]))); }
    }
    // Nothing restored yet: now and then a single note, not quite in tune
    let at = rand(2, 8); for (let k = int(2, 3); k > 0 && at < 30; k--) { const beat = Math.round(at * 2) / 2; notes.push({ voice: 'lonely', beat, midi: nearest(int(L.range[0], L.range[0] + 12), tonesOf(chordAt(L, beat)), L.range), vel: rand(0.7, 1), from: 0, to: M.lonely[1], detune: -rand(18, 34) }); at += rand(7, 13); }
    return notes;
  }
  const signature = (notes, test) => notes.filter(test).map(n => `${n.beat}:${n.midi}`).join(' ');
  return {
    // The next 8 bars, in order of time. The part of it heard at any restoration differs from the phrase before.
    next() {
      for (;;) {
        const notes = attempt(), core = signature(notes, n => n.voice === 'motif' && n.from <= M.motif[0]), lonely = signature(notes, n => n.voice === 'lonely');
        if (core === before || lonely === beforeLonely) continue;
        before = core; beforeLonely = lonely; return notes.sort((a, b) => a.beat - b.beat);
      }
    },
  };
}
