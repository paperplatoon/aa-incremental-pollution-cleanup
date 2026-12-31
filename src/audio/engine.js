// All of the game's sound, synthesised with Web Audio: no files, no libraries. Nothing exists before the first resume(),
// which must come from a click or key press. director.js says what happened; this file only makes the noise.
import { createDirector } from './director.js';
import { createComposer, chordAt, ladder, hz, BEATS } from './music.js';
import { LEVELS, LEVEL } from '../levels.js';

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
    'tool-swap': 1, 'gate-prompt': 1, leaving: 1, arrived: 1, ghost: 2, milestone: 1, wiping: 1, dug: 1, 'helper-banked': 2,
    'banked-rare': 4, pulse: 1, 'pulse-ready': 1, 'pulse-bought': 1,
    'gust-start': 1, 'gust-dry': 1, 'gust-refused': 1, 'gust-full': 1, 'gust-bought': 1,      // the stream itself is no voice: it always runs, see gustAir
    hole: 1, 'hole-shut': 1, 'hole-ready': 1, 'hole-bought': 1, 'hole-refused': 1,      // its hum is no voice: see holeHum
    'locker-open': 1, 'locker-wrong': 1, 'wheel-tick': 3, 'ivy-planted': 1, 'note-clear': 2, 'ivy-rustle': 1,
    'room-clean': 1, potted: 2, tick: 5, breath: 2,
    'jet-ignite': 1, landing: 1, 'touch-down': 1, 'jet-dry': 1, 'jet-full': 1,
    paw: 6, sniff: 1, snore: 1, frog: 2, dragonfly: 1, rabbit: 1, rats: 1,
    motif: 8, answer: 5, lonely: 2, bass: 2, pad: 2, flute: 2,
    knock: 12, step: 3, bird: 5, bee: 1, crow: 1, clank: 1, chorus: 14,
    steal: 0.012,                          // fade of a voice that is cut short
  },

  // Ambience. Everything here follows prog (0 polluted … 1 restored); [a, b] under "prog" = fades between these.
  wind: { db: -7.5, prog: [0.1, 0.95], band: [190, 420], q: 0.7, whistleDb: -5, whistle: [430, 640], whistleQ: 9 },   // band / whistle: pitch in a lull … in a gust
  gust: { every: [1.6, 4.5], lullDb: -10.5, glide: 0.9 },   // new gust strength (lullDb … 0) this often, eased over glide
  drone: { db: -42, prog: [0, 0.5], pitches: [55, 55.4] }, // the 0.4 Hz difference is the slow beating; an A, in key with the music of every level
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
    lark:    { db: -30, fromProg: 0.5, every: [20, 9], notes: [26, 44], pitch: [2700, 4900], length: [0.045, 0.1], wave: 'sine', far: true },   // only where places says so
  },
  // Animals heard, not seen: they follow prog, not the ones the picture shows
  frog: { db: -15, fromProg: 0.6, every: [6, 16], croaks: [2, 4], length: [0.16, 0.26], gap: 0.13, pulse: [34, 26], body: [620, 1250], near: 220, farthest: 1300, big: 0.5 },   // pulses per second, start … end; full level within near cm of the water; big: this share of the puddles, the largest, has frogs
  dragonfly: { db: -31, fromProg: 0.5, every: [16, 34], length: [0.7, 1.4], pitch: 142, flutter: 31, lowpass: 1300, farthest: 600 },
  rabbit: { db: -20, fromProg: 0.45, every: [40, 90], pitch: [88, 52], decay: 0.1, gap: 0.16 },
  rats: { db: -17, untilProg: 0.3, every: [12, 28], ticks: [7, 14], gap: [0.035, 0.07], band: [1900, 3600], length: 0.014 },
  // What only one level has. at: where it comes from, as shares of the field (outside it: beyond the fence)
  places: {
    1: { birds: 1 },                       // birds: × the time between two calls of the usual birds
    2: { birds: 1.7, crickets: { db: -25, prog: [0.5, 0.95], loop: 8, singers: [[3950, 0.62], [4230, 0.81], [4480, 1.07]], pulses: 3, pulse: 0.017, gap: 0.031 },     // singers: [Hz, seconds between chirps]
      mill: { db: -20, prog: [0.5, 0.85], at: [1.35, 0.2], turn: 0.42, depth: 0.5, rate: 0.62, lowpass: 1100, pan: 0.6 } },   // turn: paddles per second
    3: { birds: 1.15, lark: true, falls: { db: -23, prog: [0.35, 0.9], at: [1.3, 0.35], band: [240, 1300], pan: 0.5 },
      echo: { db: -9, delay: 0.29, again: 0.3, lowpass: 1500 } },          // of knocks, off the quarry's walls; again: what is left each time round
    4: { birds: 1.5, surf: { db: -17, prog: [0.2, 0.9], at: [1.3, 0.5], band: [160, 1100], pan: 0.4, turn: 0.105, depth: 0.42 } },         // the sea, a long way out; turn: waves per second
    5: { indoor: true },                   // none of the outdoors: see indoor, below. It borrows the music of level 1
    6: { indoor: true }, 7: { indoor: true }, 8: { indoor: true }, 9: { indoor: true }, 10: { indoor: true },             // the pyramid: the same
  },

  // Indoors. foul: the air of the room the player stands in, 0 clear … 1 thick with fumes; [a, b] under "foul" = fades in between these
  indoor: {
    vent: { db: -31, band: [70, 240], sway: 0.25, glide: 1.2 },            // the ventilation; sway: share of it that comes and goes
    buzz: { db: -69, pitch: 123.47, harmonics: 24, lowCut: 900, highCut: 4200 },      // the strip lights; the pitch is a B, in the music's scale
    drone: { db: -39, curve: 1.2, glide: 0.4, voices: [[73.42, -3], [73.95, -3], [103.83, -7], [104.55, -7], [146.83, -9], [147.8, -9]], lowpass: 400, sway: 0.11, swayDepth: 110 },   // [Hz, db]: a D and its octave, and a G sharp that does not belong; each pair beats. sway: Hz, ± Hz of the low-pass
    tick: { db: -24, most: 4, from: 0.1, curve: 1.5, vary: 7, length: 0.008, band: [1700, 3100], q: 2.2, pan: 0.35 },      // most: per second at foul 1; none below from; vary: db
    breath: { db: -30, perMinute: 14, foul: [0.1, 0.75], glide: 0.35, first: 0.5, vary: 0.05, q: 1.5, in: { length: 1.3, band: [560, 1050], db: 0 }, out: { at: 1.8, length: 1.7, band: [520, 270], db: 1 } },
    music: { db: -11, foul: [0.35, 0.85], glide: 0.6 },    // the music in thick fumes; a swept room has it back at 0.3
    room: { db: 0, length: 0.45, decay: 0.32, lowCut: 220, highCut: 4600 },   // hard walls, for everything close by
    step: { thump: { db: -5, pitch: [135, 82], decay: 0.06 }, tap: { db: -3, band: [1500, 2300], q: 1, length: 0.02 }, scuff: { db: -13, band: [2400, 3600], length: 0.09, at: 0.03 } },      // on a hard floor; level and pace: steps
  },

  // Music: composed by music.js, note by note. Pitches are MIDI numbers (69 = A4, 440 Hz); scales are pitch classes (0 = C).
  // All levels draw on the seven notes of D major, each with another home, so every cue below fits all of them.
  music: {
    db: -1.5,                              // the music's own volume knob
    duck: { milestone: [-7, 2.2], cleared: [-9, 3.2], won: [-15, 6.2], arrived: [-15, 2.8], leaving: [-14, 3], 'room-clean': [-8, 1.9], pulse: [-7, 0.55], hole: [-5, 1.4] }, duckIn: 0.07, duckOut: 0.7,   // [db, seconds]
    ahead: 0.22, first: 1.6, late: 0.3, loose: 0.014,      // s: how early notes are handed over; when the first phrase starts; a note later than this is dropped; how far players drift apart
    layers: { drone: [0.2, 0.7], lonely: [0.14, 0.32], motif: [0.15, 0.36], pad: [0.42, 0.72], answer: [0.5, 0.7], bass: [0.68, 0.92], flute: [0.82, 0.98] },   // over prog: drone and lonely fade out, the rest fade in
    drone: { db: -43, overtones: [0, -90, -13], beat: 0.23, lowpass: 420 },      // the root and its twelfth, nothing between: hollow, and in every mode; beat: Hz between its two voices
    lonely: { db: -27, wow: 6, wowRate: 3.1, decay: 2.6 }, // wow: cents
    motif: { db: -21.5, pan: -0.22 }, answer: { db: -27, pan: 0.38 },
    bass: { db: -23, attack: 0.05, decay: 3.2, overtone: -13 },
    pad: { db: -26, attack: 2.4, release: 3, detune: 5, breath: -18 },
    flute: { db: -29, attack: 0.16, release: 0.45, vibrato: 5.1, depth: 11, breath: -17, overtones: [-17, -27], pan: 0.12 },       // depth: cents
    levels: {
      1: { name: 'D major pentatonic', bpm: 66, scale: [2, 4, 6, 9, 11], range: [62, 81], fluteRange: [74, 88], fluteChance: 0.45, tail: 1, lowpass: 950, reverb: { length: 1.8, decay: 1.5, db: -11 },
        chords: [{ name: 'D', bass: 38, pad: [50, 57, 62, 66], pops: [2, 4, 6, 9, 11] }, { name: 'Bm7', bass: 47, pad: [54, 57, 59, 62], pops: [2, 4, 6, 9, 11] }, { name: 'Esus', bass: 40, pad: [52, 57, 59, 64], pops: [2, 4, 6, 9, 11] }, { name: 'Asus2', bass: 45, pad: [52, 57, 59, 64], pops: [2, 4, 6, 9, 11] }],
        voice: { attack: 0.004, partials: [[1, 0, 1.5], [2, -19, 0.7], [5.4, -27, 0.1]] }, second: { attack: 0.008, partials: [[1, 0, 1.6], [3, -23, 0.5]] },     // kalimba, and a softer one
        sting: [[0, 62], [0.17, 66], [0.34, 69], [0.62, 76], [0.95, 74]] },
      2: { name: 'E dorian', bpm: 60, scale: [4, 6, 7, 9, 11, 1, 2], range: [59, 76], fluteRange: [71, 85], fluteChance: 0.35, tail: 1.7, lowpass: 680, reverb: { length: 2.6, decay: 2.3, db: -9 },
        chords: [{ name: 'Em9', bass: 40, pad: [55, 59, 64, 66], pops: [4, 6, 7, 11, 2] }, { name: 'A', bass: 45, pad: [52, 57, 61, 64], pops: [9, 11, 1, 4, 6] }, { name: 'Gmaj7', bass: 43, pad: [54, 55, 59, 62], pops: [6, 7, 9, 11, 2] }, { name: 'Bm7', bass: 47, pad: [54, 57, 59, 62], pops: [11, 2, 4, 6, 9] }],
        voice: { attack: 0.011, partials: [[1, 0, 1.5], [2, -15, 1], [3, -29, 0.5]] }, second: { attack: 0.02, partials: [[1, 0, 1.7], [2, -21, 0.9]] },         // an electric piano far away
        sting: [[0, 64], [0.24, 67], [0.48, 71], [0.8, 73], [1.2, 71]] },
      3: { name: 'G lydian', bpm: 72, scale: [7, 9, 11, 1, 2, 4, 6], range: [67, 86], fluteRange: [79, 93], fluteChance: 0.55, tail: 1.15, lowpass: 1500, reverb: { length: 2.2, decay: 1.9, db: -9 },
        chords: [{ name: 'Gmaj7', bass: 43, pad: [55, 59, 62, 66], pops: [6, 7, 9, 11, 2] }, { name: 'A/G', bass: 43, pad: [57, 61, 64, 69], pops: [9, 11, 1, 4, 6] }, { name: 'Em9', bass: 40, pad: [55, 59, 64, 66], pops: [4, 6, 7, 11, 2] }, { name: 'D/F#', bass: 42, pad: [57, 62, 64, 66], pops: [2, 4, 6, 9, 11] }],
        voice: { attack: 0.003, partials: [[1, 0, 1.3], [3, -20, 0.5], [6.3, -30, 0.09]] }, second: { attack: 0.006, partials: [[1, 0, 1.5], [2, -16, 0.6]] },     // small glass bells
        sting: [[0, 67], [0.14, 71], [0.28, 73], [0.42, 74], [0.7, 78]] },
      4: { name: 'A mixolydian', bpm: 63, scale: [9, 11, 1, 2, 4, 6, 7], range: [64, 81], fluteRange: [76, 90], fluteChance: 0.6, tail: 1.4, lowpass: 1050, reverb: { length: 2.6, decay: 2.2, db: -8.5 },
        chords: [{ name: 'A', bass: 45, pad: [52, 57, 61, 64], pops: [9, 11, 1, 4, 6] }, { name: 'G6', bass: 43, pad: [55, 59, 62, 64], pops: [7, 9, 11, 2, 4] }, { name: 'D', bass: 38, pad: [50, 57, 62, 66], pops: [2, 4, 6, 9, 11] }, { name: 'Em7', bass: 40, pad: [55, 59, 62, 64], pops: [4, 7, 9, 11, 2] }],
        voice: { attack: 0.005, partials: [[1, 0, 1.5], [2, -17, 0.8], [4, -28, 0.2]] }, second: { attack: 0.01, partials: [[1, 0, 1.7], [3, -21, 0.6]] },          // marimba over water
        sting: [[0, 69], [0.2, 73], [0.4, 76], [0.72, 79], [1.05, 76]] },
    },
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
  blower: {
    db: -19, powerDb: 1.1, mostDb: 4,                    // per level of blower power, and no more than
    up: 0.22, down: 0.5,                                   // s: spinning up and down
    motor: [58, 116], motorDb: -8, overtones: [0, -5, -9, -15, -17, -24], lowpass: 820,   // Hz: starting … full speed
    wobble: 0.022, wobbleEvery: [0.12, 0.45], throb: 6.3, throbDepth: 1.1,                  // ± share of the pitch; Hz, ± Hz
    air: [380, 980], airQ: 0.55, airDb: 9, hiss: [2300, 6200], hissDb: -3,
    rattle: { perPiece: 0.22, most: 12, db: -5 },          // grains per second and piece in the cone, on top of the knocks
  },
  // The jetpack. Its level is a little under the blower's
  jet: {
    db: -9.5, up: 0.03, down: 0.17,                         // s: time constants on top of the game's own easing (about 0.06): some 0.1 s to catch, 0.3 s to die away
    body: [90, 300], bodyDb: 0, hiss: [1900, 5200], hissDb: -17,   // Hz: the roar and the hiss lie between these
    climbFull: 300, climbPitch: 0.18, climbDb: 1.5,        // at this climb, cm/s, the roar and the hiss lie this fraction higher, and the hiss is this much louder
    ground: { band: 105, db: -7 },                         // the jets hitting the ground: below this many Hz; full on the ground, gone at the wash's height
    wobble: 0.07, wobbleEvery: [0.06, 0.2],                // ± share of the roar's top, new this often
  },
  // The gust's stream: compressed air through a flat slot. (SOUND.gust, above, is the wind's.) All of it follows the frame's gust… fields
  gustAir: {
    db: -16.2, up: 0.022, down: 0.07,                      // s: time constants; some 60 ms to open, 180 ms to die away
    lowCut: 280, top: 2100,                                // Hz: the body lies between these
    slot: { pitch: 950, q: 0.9, db: 5 },                   // the slot's own colour: a broad bump on the body
    air: [2800, 9000], airDb: -9,                          // Hz: the hiss above it lies between these; db against the body
    flutter: [[4.3, 0.1], [6.7, 0.08]],                    // unsteadiness: [Hz, ± share of the level]
    powerDb: 0.8, powerAirDb: 2.5, powerPitch: 0.25,       // at power 2: all of it this much louder, the hiss so much more again, slot and top this fraction higher
    hitFull: 40, hitDb: 2, hitGlide: 0.15,                 // with this many pieces in the fan: this much louder; s
    forPulse: { db: -20, in: 0.004, hold: 0.36, out: 0.1 }, // makes way for the pulse, gust-start too: this much quieter; s: how fast, for how long, and back
    last: { db: -4, airDb: -4, pitch: 0.3 },               // as the charge runs out (the last half second, see GUST in director.js): the level, the hiss on top of that, and slot and top this fraction lower
  },
  jetWind: { db: -25, band: [450, 2600], heightDb: -3, fallDb: 0, fallFull: 640, most: 1, pitch: 0.5, flutter: 0.35, glide: 0.18 },   // air in the ears: at the ceiling / at the fastest fall (cm/s), and never more than most; pitch: this fraction higher when falling fastest; flutter: share of it that comes and goes
  helpers: { paw: { db: -19, every: 6.5, band: [1500, 2600], length: 0.016 },              // every: cm walked
    sniff: { db: -18, every: [1.6, 4.5], sniffs: [2, 4], gap: 0.12, length: 0.07, band: [1700, 2900] },
    snore: { db: -20, every: 3.6, in: { length: 1.15, band: [330, 560], rasp: 27 }, out: { at: 1.5, length: 0.95, pitch: [740, 600], db: -13 } } },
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
    range: [62, 86],                                       // MIDI: the ladder it climbs, on the five notes ("pops") of the chord the music is at
    turn: 5, comboReset: 1.2,                              // at the top it wanders down `turn` notes and back; quiet for comboReset starts over
    wood: [[1, 0, 0.2], [4, -11.1, 0.07], [9.2, -23.1, 0.03]], metal: [[1, -1.4, 0.24], [2.76, -11.7, 0.17], [4, -12.4, 0.14], [5.4, -15.9, 0.1]],
    duckFrom: 4, duckPerDoubling: 2.6, rateMemory: 0.5,    // above duckFrom pieces per second: this many db quieter each time the rate doubles
  },
  bankedRare: { db: -13, up: 12, attack: 0.002, partials: [[1, 0, 0.95], [2, -9, 0.7], [2.76, -13, 0.5], [5.4, -19, 0.2]],     // uranium: the same run, `up` semitones higher, as a small bell on top of the same slurp
    beat: { cents: 7, db: -7 }, duck: 0.5 },               // beat: a second bell this far off makes it glow; duck: share of the ordinary notes' ducking in a pile-up
  // The pulse. The whoosh rises while the ring is on its way (0.35 s: PULSE.wave in sim.js) and falls after it
  pulse: { db: -3, weakDb: -3.5, weakBodyDb: -4,           // strength 0, nothing thrown: this much quieter, and its body by so much more
    sub: { db: -1, pitch: [118, 41], bend: 0.13, attack: 0.004, decay: 0.5 }, body: { db: -9, pitch: [236, 88], bend: 0.09, decay: 0.2 }, hit: { db: -7, band: 900, length: 0.06 },      // body: for speakers that have no sub
    whoosh: { db: -1, band: [240, 2900, 520], q: 0.8, length: 0.55, at: 0.6 }, air: { db: -16, band: [5200, 2600], at: 0.22, length: 0.95 },
    shimmer: { db: -14, range: [81, 101], notes: 5, at: 0.03, gap: 0.045, attack: 0.004, partials: [[1, 0, 0.8], [2.76, -12, 0.45], [5.4, -20, 0.2]] } },
  pulseReady: { db: -20.5, range: [76, 93], steps: [0, 2], gap: 0.095, scoop: 0.95, attack: 0.008, decay: [0.16, 0.42], overtone: -18 },     // steps: rungs of the chord's ladder; scoop: each note starts this much lower
  pulseBought: { db: -17, swell: { db: -5, band: [220, 1800], length: 0.6, at: 0.8 }, notes: [0, 2, 4], range: [69, 93], at: 0.42, gap: 0.09, sub: { db: -4, pitch: [82, 55], decay: 0.4 } },      // the pulse, whispered: a breath in, a soft thump and its glass
  // The black hole. Its throw: it flies and lands `fly` s later. While it is open it hums (holeHum: no voice, it follows the game, as the gust's stream does);
  // that it begins to close is a cue of its own, so a pause, a reset or a load in between leaves no sound behind
  hole: { db: -6, smallDb: -3,                             // the smallest hole: this much quieter than the largest
    toss: { db: -10, band: [500, 1700, 800], q: 0.9, length: 0.42, at: 0.55 }, wind: { db: -17, pitch: [150, 320], decay: 0.4 },      // on its way: air, and a note that rises
    sub: { db: -1, pitch: [96, 37], bend: 0.22, attack: 0.004, decay: 0.75 }, body: { db: -10, pitch: [192, 74], bend: 0.16, decay: 0.3 },      // it lands. body: for speakers that have no sub
    suck: { db: -7, band: [2600, 1200, 260], q: 1.3, length: 1.2, at: 0.22 },      // the air goes down it
    glass: { db: -15, range: [57, 77], notes: [4, 2, 0], at: 0.04, gap: 0.09, partials: [[1, 0, 0.9], [2.76, -13, 0.5], [5.4, -22, 0.2]] } },      // three notes of the chord, going down
  holeHum: { db: -23, smallDb: -3, pitch: [55, 110, 165], dbs: [0, -3, -10], detune: 7,      // while it is open: A and E, as loud as the hole is open. detune: cents either way, so that it beats slowly
    air: { db: -13, band: [640, 430], q: 2.4 } },           // the air it draws, a narrow band of noise that sinks while the hole's time runs out: what small speakers have of it
  holeShut: { db: -6, air: { db: -9, band: [320, 900, 3400], q: 1.5, at: 0.85 }, pop: { db: -6, pitch: [300, 720], decay: 0.05 }, thud: { db: -5, pitch: [84, 50], decay: 0.16 } },      // it closes: air the other way, then a pop and a soft thud as it is gone
  holeReady: { db: -20.5, range: [69, 86], steps: [2, 0], gap: 0.1, scoop: 1.06, attack: 0.008, decay: [0.16, 0.45], overtone: -21 },      // as pulseReady, but lower, and its two notes go down
  holeBought: { db: -17, swell: { db: -5, band: [1800, 240], length: 0.6, at: 0.8 }, notes: [4, 2, 0], range: [57, 81], at: 0.42, gap: 0.1, sub: { db: -3, pitch: [74, 42], decay: 0.5 } },      // as pulseBought: a breath (downwards, this time), a soft thump, three notes going down
  holeRefused: { db: -18.5, at: [0, 0.06], secondDb: -2, click: { pitch: [560, 420], decay: 0.02 }, tick: { db: -5, band: 1300, length: 0.012 }, breath: { db: -8, band: [520, 300], length: 0.1 } },      // as gustRefused, duller
  // The gust's moments
  gustStart: { db: -10.8, chuff: { db: 0, band: [420, 1900, 900], q: 0.6, length: 0.12, at: 0.15 }, spit: { db: -9, band: 4200, length: 0.05 }, valve: { db: -7, pitch: [420, 230], decay: 0.025 } },      // band: from, at the loudest, to
  gustDry: { db: -14.2, wheeze: { db: 0, band: [1500, 360], q: 3, length: 0.25, at: 0.12 }, breath: { db: -8, band: [3000, 800], length: 0.22 }, click: { db: -3, at: 0.25, pitch: 1350, decay: 0.014, band: 2600, length: 0.01 } },
  gustRefused: { db: -18.2, at: [0, 0.052], secondDb: -2, click: { pitch: [1250, 960], decay: 0.013 }, tick: { db: -3, band: 2500, length: 0.009 }, breath: { db: -7, band: [1000, 520], length: 0.09 } },
  gustFull: { db: -20, tick: { db: -3, pitch: 1650, decay: 0.012 }, rise: { db: 0, band: [800, 3000], q: 1, length: 0.2, at: 0.65 } },      // all noise but the tick
  gustBought: { db: -14, swell: { db: -3, band: [260, 2300], q: 0.7, length: 0.6, at: 0.8 }, at: 0.42, sub: { db: -5, pitch: [88, 60], decay: 0.3 },      // as pulseBought: a breath in, a soft thump…
    notes: [0, 2, 4], range: [69, 93], gap: 0.11, blown: { db: 4, q: 16, length: 0.5, at: 0.2 }, tone: { db: -14, attack: 0.05, decay: 0.4 }, sigh: { db: -7, at: 0.5, band: [3600, 1100], length: 0.8 } },      // …and its three notes, blown rather than struck: noise through a narrow band, a little tone inside it; then a breath out
  bought: { db: -12.3, clicks: 4, clickGap: 0.038, clickBand: 2700, clickRise: 0.08, clickLength: 0.014, clickDb: -1, noteDb: -0.9, notes: [880, 1174.66], noteAt: 0.17, noteGap: 0.13, attack: 0.003,
    partials: [[1, 0, 0.75], [2, -10.5, 0.45], [3.01, -15.9, 0.28], [5.42, -23.1, 0.12]] },
  planted: { db: -15, patDb: 0, pat: { pitch: [150, 78], decay: 0.12, band: 520, length: 0.1 }, noteDb: -3.1, noteAt: 0.2, noteGap: 0.16, ring: 1.5, bright: 0.35, brightAt: 900,   // bright: how much edge the pluck of a string at brightAt Hz has; lower strings are duller
    rustle: { db: -4.5, band: [3200, 5200], length: 1, at: 0.3 },
    flower: { db: 0, notes: [587.33, 739.99, 880], underDb: null },         // underDb: the same note an octave lower, against the note
    bush: { db: 0.5, notes: [440, 587.33, 739.99], underDb: -4 },
    tree: { db: 1, notes: [293.66, 440, 587.33], underDb: 1 } },
  potted: { db: -14.5, patDb: 0, second: { at: 0.13, db: -6 }, rustle: { db: -4, band: [3000, 5400], length: 0.55, at: 0.2 }, note: { db: -4, at: 0.3, pitch: 587.33 } },      // the pat and the string are those of planted
  roomClean: { db: -20, range: [69, 93], notes: 8, gap: [0.115, 0.075], attack: 0.004, rise: 3, partials: [[1, 0, 0.9], [2, -13, 0.5], [4.1, -24, 0.18]], last: { decay: 1.7, db: 0 },      // gap: first … last; rise: db from the first note to the last; last: the one it lands on
    pad: 0.9, padDb: -11, whoosh: { db: 0, band: [260, 5200], q: 0.6, length: 1.5, at: 0.5 }, tail: { db: -9, band: [5200, 2600], length: 1.3, from: 0.8 } },
  // Lockers. The lock lets go, the thin steel door swings: clang, a few rattles, the hinge
  lockerOpen: { db: -12, ownDb: -3.5, ownFrom: 0.11,         // ownDb: the player's own, which has no lock, is this much quieter; and it starts this far in, at the door
    lock: { db: -6, at: [0, 0.05], pitch: [2650, 1840], partials: [[1, 0, 0.05], [1.73, -5, 0.035], [2.9, -11, 0.02]], click: { db: -5, band: 3800, length: 0.012 } },      // the shackle: out, and against its body
    door: { at: 0.12, db: 0, pitch: 148, partials: [[1, 0, 0.3], [1.58, -2, 0.27], [2.41, -4, 0.22], [3.9, -8, 0.15], [6.2, -13, 0.09]], hit: { db: -6, band: 700, length: 0.05 } },      // a sheet of steel: hollow, no clean pitch
    rattle: { at: 0.2, hits: 4, gap: [0.045, 0.075], db: -7, fades: 0.7, pitch: [520, 830], decay: 0.035, band: 1500, length: 0.018 },      // the door shaking; fades: each hit against the one before
    creak: { at: 0.26, db: -8, length: 0.42, pitch: [205, 290, 232], slip: 23, bands: [[760, 7, 0], [1480, 9, -4], [2350, 9, -11]] } },      // the hinge: as the gate's in leaving
  lockerWrong: { db: -16, at: [0, 0.11], secondDb: -2, knock: 0.026, knockDb: -4,      // two tugs, each a knock and its bounce so much later, so much quieter
    thud: { pitch: [205, 150], decay: 0.05 }, plate: { db: -4, pitch: 437, decay: 0.04 }, noise: { db: -3, band: 1100, length: 0.028 } },      // the bolt in its slot, the steel round it, the slack; all dull
  wheelTick: { db: -23, pitch: [1900, 2130, 2390], decay: 0.014, click: { db: -2, band: 4200, length: 0.006 } },      // pitch: of the first, second and third wheel
  // Soot ivy
  ivyPlanted: { db: -15, patDb: 0, rustle: { db: -3, at: 0.09, bursts: 4, over: 0.2, band: [2900, 5600], length: 0.1 } },      // the pat is that of planted; bursts of leaves, their starts spread over `over`
  noteClear: { db: -18.5, range: [69, 88], steps: [0, 2], gap: 0.19, attack: 0.006, decay: [0.42, 0.6], partials: [[1, 0, 1], [2, -14, 0.55], [4.1, -25, 0.2]],      // steps: rungs of the chord's ladder; decay: of each note; those of the partials are shares of it
    leaves: { db: -13, bursts: 6, over: 0.5, band: [4200, 7200], length: 0.13 } },
  ivyRustle: { db: -31, every: [2.2, 5.5], bursts: [1, 3], gap: [0.07, 0.16], band: [2600, 5200], length: 0.12 },      // while it grows, within 3 m
  refused: { db: -10.3, gap: 0.13, secondDb: -2.5, knockDb: -0.9, pitch: [205, 150], decay: 0.1, noiseDb: -3, noiseLength: 0.05, band: 520 },
  mallet: { db: -2.5, attack: 0.004, partials: [[1, 0, 1.1], [2, -14.9, 0.7], [4, -14, 0.25]] },   // the fanfares' voice…
  pad: { attack: 0.35, release: 0.9, lowpass: 1500, detune: 5, db: -7 },              // …and the soft chords beneath it (detune in cents)
  cleared: { db: -12, notes: [[0, 440], [0.17, 587.33], [0.34, 659.26], [0.51, 739.99], [0.85, 880]],   // [when, pitch]
    chords: [[0, 2.1, [146.83, 220, 369.99]]], swell: { db: -15, length: 2.4, band: [900, 2600] } },                        // [when, how long, pitches]
  won: { db: -15.8, notes: [[0, 440], [0.2, 587.33], [0.4, 739.99], [0.8, 659.26], [1.0, 783.99], [1.2, 987.77], [1.6, 880], [1.8, 1108.73], [2.0, 987.77], [2.4, 1174.66], [2.4, 880], [2.4, 739.99], [2.9, 1479.98]],
    chords: [[0, 0.9, [146.83, 220, 369.99]], [0.8, 0.9, [98, 246.94, 392]], [1.6, 0.9, [110, 277.18, 329.63]], [2.4, 3, [146.83, 220, 293.66, 369.99]]],
    swell: { db: -14, length: 5, band: [900, 2600] }, birds: { from: 2.2, over: 3.6, calls: 13 } },
  messArrived: { db: -13.5, length: 2.2, band: [260, 850], q: 0.8, hiss: { db: -9, band: [700, 1900], delay: 0.15, length: 1.75 }, knocks: 18, knocksOver: [0.35, 2], knockDb: 1 },
  toolSwap: { db: -16, at: [0, 0.085], broom: [[520, 0.05], [760, 0.045]], blower: [[310, 0.06], [1450, 0.03]], clickDb: -5, rustle: { db: -7, band: [1500, 3400], length: 0.2 } },   // two taps [Hz, decay] and a sleeve
  gatePrompt: { db: -21, open: [[0, 69], [0.13, 74]], shut: [[0, 57]], tap: { db: -4, pitch: [340, 230], decay: 0.05 } },
  leaving: { db: -13, wait: 1.15,                          // s: the page is held this long
    creak: { db: -3, length: 0.55, pitch: [118, 176, 142], slip: 17, bands: [[640, 7, 0], [1320, 9, -5], [2150, 9, -13]] }, latch: { at: 0.5, gap: 0.07, db: -2, pitch: [1250, 690], decay: 0.05 },
    whoosh: { db: 0, at: 0.52, length: 1.15, band: [260, 1700] } },
  arrived: { db: -15, pad: 2.1, padDb: -8 },               // the notes: music.levels[n].sting
  ghost: { db: -21, ok: [1175, 1568], no: [392, 330], decay: 0.045, gap: 0.05, rest: 0.09 },     // rest: s between two at least
  milestone: { db: -18, stepDb: 0.5, range: [74, 103], notes: [6, 3], gap: 0.085, partials: [[1, 0, 1], [2, -13, 0.6], [4.1, -24, 0.2]], pad: 1.6, padDb: -13, air: { db: -7, band: [1300, 6000], length: 1.7 } },   // notes: at 25 %, and so many more each time
  wiping: { db: -20, length: 1.5, pitch: [147, 587], wobble: 5, done: [[0, 74], [0.09, 69], [0.2, 62]], sigh: { db: -5, band: [1900, 300], length: 0.8 } },
  dug: { db: -10, scoops: 3, gap: 0.17, band: [900, 480], length: 0.12, thump: { db: -3, pitch: [130, 74], decay: 0.1 } },
  jetIgnite: { db: -14, whoomp: { db: 0, band: [620, 130], q: 0.7, length: 0.34 }, thump: { db: -3, pitch: [96, 44], decay: 0.24 }, air: { db: -11, band: [1200, 3600], length: 0.22 } },
  landing: { db: -10.5, weakDb: -5, second: { at: 0.095, db: -5 }, thump: { pitch: [125, 64], decay: 0.13 }, ground: { db: 3, band: 520, length: 0.09 } },   // weakDb: the softest of the hard ones; heels, then the pack settling
  touchDown: { db: -21, pitch: [150, 95], decay: 0.05, ground: { db: -3, band: 700, length: 0.035 } },
  jetDry: { db: -7, puffs: [3, 4], gap: [0.1, 0.16], length: 0.055, pitch: [620, 300], q: 1.3, fades: 0.8, thump: { db: -15, share: 0.22, decay: 0.05 } },   // pitch: first … last puff; fades: each puff against the one before; share: of the puff's pitch
  jetFull: { db: -21, range: [74, 90], notes: 3, gap: 0.075, partials: [[1, 0, 0.45], [2, -14, 0.25], [4.1, -26, 0.08]] },   // MIDI: climbs on the chord the music is at
  helperBanked: { db: -19.5, notes: 2, gap: 0.085, length: 0.07, scoop: 0.8 },
};

const BIRDS = ['chirper', 'cuckoo', 'triller', 'warbler'], BIRDS_LARK = [...BIRDS, 'lark'];
const LITTER = ['paper', 'can', 'plastic', 'apple', 'foam'];   // same order as TYPES in sim.js
const amp = db => Math.pow(10, db / 20);
const clamp01 = v => (v < 0 ? 0 : v > 1 ? 1 : v);
const mix = (a, b, t) => a + (b - a) * t;
const fade = ([a, b], v) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };   // 0 before a, 1 after b

// context: an OfflineAudioContext to render into (tests); random: a seeded generator for repeatable renders.
// place: the level to sound like; the rest is for the audition page, which has a game of its own.
export function createAudio({ context = null, random = Math.random, levels, place = LEVEL, music, goal, gate, helped } = {}) {
  const S = SOUND, director = createDirector({ levels, goal, gate, helped }), M = S.music, L = M.levels[place] || M.levels[1], here = S.places[place] || S.places[1], In = here.indoor ? S.indoor : null, { world, puddles } = LEVELS[place] || LEVELS[1];
  const tab = (() => { try { return !context && music === undefined ? globalThis.sessionStorage || null : null; } catch { return null; } })();      // what this tab remembers from level to level
  const recall = key => { try { return tab && tab.getItem('sweep.' + key); } catch { return null; } }, jot = (key, v) => { try { if (tab) tab.setItem('sweep.' + key, v); } catch { /* storage switched off */ } };
  let ctx = null, G = null, built = false, early = [], muted = recall('muted') === '1', musicOn = music === undefined ? recall('music') !== '0' : music, ambience = true, disposed = false, idleAt = 0, visibility = null;
  const live = { nodes: 0, peak: 0, voices: 0, peakVoices: 0 };
  const cameFrom = recall('level'); jot('level', place); if (cameFrom && +cameFrom !== place) early.push({ type: 'arrived' });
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
  function looped(buf, rate = 1, from = rand(0, buf.duration)) { const s = node(ctx.createBufferSource()); s.buffer = buf; s.loop = true; s.playbackRate.value = rate; s.start(0, from); G.running.push(s); return s; }

  // ───────────── Voices: short-lived sounds, counted, capped and cleaned up by the clock ─────────────
  const voices = new Map();
  function cut(v, now, over) {                               // fades a voice out before its time
    const g = v.out.gain, off = now + over; v.stolen = true; v.end = off;
    g.cancelScheduledValues(now); g.setValueAtTime(g.value, now); g.linearRampToValueAtTime(0, off);
    for (const s of v.sources) s.stop(off + 0.005);
  }
  function voice(name, start, length, { db = 0, pan = 0, far = false, to = far ? G.far : G.near } = {}) {
    const list = voices.get(name) || voices.set(name, []).get(name), now = ctx.currentTime;
    let oldest = null, active = 0;
    for (const v of list) if (!v.stolen && v.end > now) { active++; if (!oldest || v.start < oldest.start) oldest = v; }
    if (active >= S.voices[name]) cut(oldest, now, S.voices.steal);
    const v = { start, end: start + length, stolen: false, out: null, panner: null, nodes: [], sources: [] };
    v.out = gain(amp(db)); v.panner = node(ctx.createStereoPanner()); v.panner.pan.value = pan;
    v.out.connect(v.panner); v.panner.connect(to); v.nodes.push(v.out, v.panner);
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
  function noise(v, t, length, { buf = G.white, band = 1000, q = 0.7, peak = 1, type = 'bandpass', at = 0.12, dest = v.out }) {   // band: Hz, [from, to] or [from, at the loudest, to]
    const s = node(ctx.createBufferSource()), f = filter(type, 1000, q), g = gain(0);
    s.buffer = buf; s.loop = true; const [f0, f1, f2] = Array.isArray(band) ? band : [band, band];
    f.frequency.setValueAtTime(f0, t); if (f2) { f.frequency.exponentialRampToValueAtTime(f1, t + length * at); f.frequency.exponentialRampToValueAtTime(f2, t + length); } else if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(f1, t + length);
    const end = hump(g.gain, t, length, peak * amp(S.noiseTrim) * (type === 'bandpass' ? Math.sqrt(Math.min(3, 1 + q)) : 1), at);
    chain(s, f, g, dest); s.start(t, rand(0, buf.duration - 0.1)); s.stop(end); own(v, s, f, g); v.sources.push(s); v.end = Math.max(v.end, end); return s;
  }
  function sample(v, t, buf, { peak = 1, rate = 1, dest = v.out } = {}) {
    const s = node(ctx.createBufferSource()), g = gain(peak); s.buffer = buf; s.playbackRate.value = rate;
    chain(s, g, dest); s.start(t); own(v, s, g); v.sources.push(s); v.end = Math.max(v.end, t + buf.duration / rate + 0.005);
  }

  // ───────────── The standing part of the graph ─────────────
  // A generator: each yield is a place where a live page may take a breath, because the noise takes about 0.2 s to compute.
  function* build() {
    G = { running: [] };
    const M = S.master, periodic = dbs => ctx.createPeriodicWave(new Float32Array(dbs.length + 1), Float32Array.from([0, ...dbs.map(amp)]), { disableNormalization: true });
    G.master = gain(muted ? 0 : amp(M.db));
    const comp = node(ctx.createDynamicsCompressor(), c => { c.threshold.value = M.threshold; c.knee.value = M.knee; c.ratio.value = M.ratio; c.attack.value = M.attack; c.release.value = M.release; });
    // The ceiling: a curve that is a straight line up to ceilingKnee and can never exceed ceiling. It covers inputs up to ±4.
    const top = node(ctx.createWaveShaper()), n = 8193, curve = new Float32Array(n), k = amp(M.ceilingKnee), room = amp(M.ceiling) - k;
    for (let i = 0; i < n; i++) { const x = (i / (n - 1) * 2 - 1) * 4, a = Math.abs(x); curve[i] = Math.sign(x) * (a <= k ? a : k + room * Math.tanh((a - k) / room)); }
    top.curve = curve; G.output = top;
    chain(G.master, filter('highpass', M.rumbleCut, 0.6), comp, gain(amp(M.makeup) / 4), top, ctx.destination);

    // The glade: a synthesised impulse, sparse at first, duller as it dies.
    const R = S.reverb, conv = node(ctx.createConvolver()), room2 = (length, decay) => buffer(2, length, (d, sr) => {
      let lp = 0; const pre = R.preDelay * sr;
      for (let i = 0; i < d.length; i++) {
        const t = i / sr, dense = clamp01((t - R.preDelay) / 0.12), w = i < pre || random() > 0.04 + 0.96 * dense ? 0 : (random() * 2 - 1) * (1 + 2.5 * (1 - dense));
        lp += (w - lp) * mix(0.85, 0.25, i / d.length); d[i] = lp * Math.pow(10, -2 * t / decay) * Math.min(1, (d.length - i) / (0.05 * sr));
      }
    });
    conv.buffer = room2(R.length, R.decay);
    const wet = gain(1); chain(wet, filter('highpass', R.lowCut), filter('lowpass', R.highCut), conv, G.master);
    G.near = gain(1); G.far = gain(1); G.amb = gain(ambience ? 1 : 0); G.ambient = knob(G.amb.gain, ambience ? 1 : 0);
    G.near.connect(G.master); chain(G.near, gain(amp(R.near)), wet);
    G.far.connect(G.master); chain(G.far, gain(amp(R.far)), wet);
    G.amb.connect(G.master); chain(G.amb, gain(amp(R.ambience)), wet);

    yield; G.white = noiseLoop(1, 3, white);
    yield; G.pink = noiseLoop(2, 7, pink);
    yield; G.brown = noiseLoop(2, 9, brown);
    yield; G.grains = LITTER.map(name => Array.from({ length: S.knocks.variants }, () => grain(name)));
    yield;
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
    yield; const drops = yield* trickleLoop(), trickleG = gain(0); chain(looped(drops), trickleG, G.amb); G.trickle = knob(trickleG.gain);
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
    // Leaf blower: a motor and the air it throws
    const B = S.blower, motor = node(ctx.createOscillator()), throb = node(ctx.createOscillator()), throbG = gain(0), motorG = gain(0), blowAir = filter('bandpass', B.air[0], B.airQ), airG = gain(0), hissG = gain(0), blowG = gain(1);
    motor.setPeriodicWave(periodic(B.overtones)); motor.frequency.value = B.motor[0]; throb.frequency.value = B.throb; chain(throb, throbG, motor.frequency); motor.start(); throb.start(); G.running.push(motor, throb);
    chain(motor, filter('lowpass', B.lowpass, 0.6), motorG, blowG, G.near); chain(looped(G.pink), blowAir, airG, blowG); chain(looped(G.white), filter('highpass', B.hiss[0]), filter('lowpass', B.hiss[1]), hissG, blowG);
    G.motor = knob(motor.frequency, B.motor[0]); G.throb = knob(throbG.gain); G.motorG = knob(motorG.gain); G.blowAir = knob(blowAir.frequency, B.air[0]); G.airG = knob(airG.gain); G.hissG = knob(hissG.gain); G.spin = 0;
    // Jetpack: a roar, a hiss, the ground underneath and the air going past
    const J = S.jet, roar = filter('lowpass', J.body[1], 0.6), roarG = gain(0), jHiss = filter('highpass', J.hiss[0]), jHissG = gain(0), groundG = gain(0), jetNoise = looped(G.pink);
    chain(jetNoise, filter('highpass', J.body[0], 0.6), roar, roarG, G.near); chain(looped(G.white), jHiss, filter('lowpass', J.hiss[1]), jHissG, G.near); chain(looped(G.brown), filter('lowpass', J.ground.band, 0.6), groundG, G.near);
    G.roar = knob(roar.frequency, J.body[1]); G.roarG = knob(roarG.gain); G.jHiss = knob(jHiss.frequency, J.hiss[0]); G.jHissG = knob(jHissG.gain); G.groundG = knob(groundG.gain); G.burn = 0;
    const earG = gain(0), ear = filter('lowpass', S.jetWind.band[1], 0.5); chain(looped(G.pink), filter('highpass', S.jetWind.band[0], 0.5), ear, earG, G.near); G.ear = knob(ear.frequency, S.jetWind.band[1]); G.earG = knob(earG.gain);
    // Gust: a body and the hiss above it, both unsteady together. Its loops start at fixed places: a new random number here would change every seeded render
    const A = S.gustAir, unsteady = gain(1), aside = gain(1), slot = filter('peaking', A.slot.pitch, A.slot.q), gustTop = filter('lowpass', A.top), gustBodyG = gain(0), gustAirG = gain(0); slot.gain.value = A.slot.db;
    chain(looped(G.pink, 1, 1.7), filter('highpass', A.lowCut), slot, gustTop, gustBodyG, unsteady, aside, G.near); G.gustOut = aside; chain(looped(G.white, 1, 0.9), filter('highpass', A.air[0]), filter('lowpass', A.air[1]), gustAirG, unsteady);
    for (const [f, d] of A.flutter) { const o = node(ctx.createOscillator()); o.frequency.value = f; chain(o, gain(d), unsteady.gain); o.start(); G.running.push(o); }
    G.gustBody = knob(gustBodyG.gain); G.gustAir = knob(gustAirG.gain); G.gustSlot = knob(slot.frequency, A.slot.pitch); G.gustTop = knob(gustTop.frequency, A.top); G.gale = G.galeHit = G.galeEnd = G.galePower = 0;

    // The level's own surroundings
    const far = () => { const g = gain(0), p = node(ctx.createStereoPanner()); chain(g, p, G.amb); return { in: g, db: knob(g.gain), pan: knob(p.pan) }; };
    if (here.crickets) { yield; const g = gain(0); chain(looped(cricketLoop(here.crickets)), g, G.amb); G.crickets = knob(g.gain); }
    if (here.mill) { const H = here.mill, wheel = gain(1 - H.depth), turn = node(ctx.createOscillator()), d = gain(H.depth); G.mill = far(); turn.frequency.value = H.turn; chain(turn, d, wheel.gain); turn.start(); G.running.push(turn); chain(looped(drops, H.rate), filter('lowpass', H.lowpass), wheel, G.mill.in); }
    if (here.falls) { G.falls = far(); chain(looped(G.pink), filter('highpass', here.falls.band[0]), filter('lowpass', here.falls.band[1], 0.5), G.falls.in); }
    if (here.surf) { const H = here.surf, swell = gain(1 - H.depth), wave = node(ctx.createOscillator()), d = gain(H.depth); G.surf = far(); wave.frequency.value = H.turn; chain(wave, d, swell.gain); wave.start(); G.running.push(wave); chain(looped(G.pink), filter('highpass', H.band[0]), filter('lowpass', H.band[1], 0.5), swell, G.surf.in); }
    if (here.echo) { const E = here.echo, d = node(ctx.createDelay(1)), back = gain(E.again), lp = filter('lowpass', E.lowpass, 0.4); d.delayTime.value = E.delay; G.echo = gain(amp(E.db)); chain(G.echo, d, lp, G.master); chain(lp, back, d); }

    if (In) {
      const N = In.vent, Z = In.buzz, D = In.drone, Q = In.room, ventG = gain(0), buzzG = gain(0), foulG = gain(0), lp = filter('lowpass', D.lowpass, 0.6), sway = node(ctx.createOscillator()), swayG = gain(D.swayDepth);
      chain(looped(G.brown), filter('highpass', N.band[0]), filter('lowpass', N.band[1]), ventG, G.amb); G.vent = knob(ventG.gain);
      const lamp = node(ctx.createOscillator()); lamp.setPeriodicWave(periodic(Array.from({ length: Z.harmonics }, (_, i) => (i % 2 ? 0 : -8)))); lamp.frequency.value = Z.pitch; chain(lamp, filter('highpass', Z.lowCut), filter('lowpass', Z.highCut), buzzG, G.amb); G.buzz = knob(buzzG.gain);
      for (const [f, db] of D.voices) { const o = node(ctx.createOscillator()); o.type = 'triangle'; o.frequency.value = f; chain(o, gain(amp(db)), lp); o.start(); G.running.push(o); }
      sway.frequency.value = D.sway; chain(sway, swayG, lp.frequency); chain(lp, foulG, G.amb); G.foul = knob(foulG.gain); lamp.start(); sway.start(); G.running.push(lamp, sway);
      G.breath = gain(0); G.breath.connect(G.amb); G.breathG = knob(G.breath.gain);
      yield; const walls = node(ctx.createConvolver()); walls.buffer = room2(Q.length, Q.decay); chain(G.near, gain(amp(Q.db)), filter('highpass', Q.lowCut), filter('lowpass', Q.highCut), walls, G.master);
    }

    // Music: its own bus, volume, duck and room
    yield; const hall = node(ctx.createConvolver()), hallG = gain(amp(L.reverb.db)), out = gain(musicOn ? amp(S.music.db) : 0); hall.buffer = room2(L.reverb.length, L.reverb.decay);
    G.music = gain(1); G.duck = gain(1); chain(G.music, out, G.duck); if (In) { const d = gain(1); chain(G.duck, d, G.master); G.foulDuck = knob(d.gain, 1); } else G.duck.connect(G.master); chain(G.music, filter('highpass', 260), hall, hallG, out); G.musicOut = knob(out.gain, musicOn ? amp(S.music.db) : 0);
    const D = S.music.drone, hollowG = gain(0), wave = periodic(D.overtones), root = hz(L.chords[0].bass); chain(hollowG, filter('lowpass', D.lowpass), G.music); G.hollow = knob(hollowG.gain);
    for (const f of [root, root + D.beat]) { const o = node(ctx.createOscillator()); o.setPeriodicWave(wave); o.frequency.value = f; o.connect(hollowG); o.start(); G.running.push(o); }
    G.song = { composer: createComposer(L, S.music.layers, random), beat: 60 / L.bpm, start: ctx.currentTime + S.music.first, notes: null, i: 0 };
    G.ladders = new Map(L.chords.map(c => [c, ladder(S.banked.range, c.pops)])); G.lastGhost = -9;

    G.t = { gust: 0, gustV: 0.6, flutter: 0, flutterV: 0.7, distant: ctx.currentTime + pick(S.distant.first), bee: 0, knock: 0, birds: {}, wobble: 0, wobbleV: 0, jet: 0, jetV: 0, paw: 0, sniff: 0, snore: 0, frog: 0, dragonfly: 0, rabbit: 0, rats: 0, breath: 0, ivy: 0 };
    G.step = 0.6; G.foot = 1; G.combo = -1; G.lastBank = -9; G.lastBankAt = 0; G.bankRate = 0;
  }

  function* trickleLoop() {                                  // the longest to compute: a breath after each ear
    const T = S.trickle, b = ctx.createBuffer(2, Math.round(T.loop * ctx.sampleRate), ctx.sampleRate), sr = b.sampleRate;
    for (const d of [b.getChannelData(0), b.getChannelData(1)]) {
      white(d); bandpass(d, sr, T.hissBand, 0.5); level(d, amp(T.hissDb));
      for (let k = T.drops * T.loop; k > 0; k--) {           // written round the end, so the loop has no seam
        const at = Math.floor(random() * d.length), len = pick(T.length) * sr, f = pick(T.pitch), a = 0.2 + 0.8 * random() ** 2; let ph = 0;
        for (let i = 0; i < len * 2; i++) { const u = i / len; ph += 2 * Math.PI * f * (1 + (T.rise - 1) * u) / sr; d[(at + i) % d.length] += a * Math.sin(ph) * Math.min(1, i / 40) * Math.exp(-3.5 * u) * (1 - u / 2); }
      }
      level(d, 0.15); yield;
    }
    return b;
  }
  function cricketLoop(C) {                                  // every singer keeps its own time; written round the end like the water
    return buffer(2, C.loop, (d, sr, c) => {
      C.singers.forEach(([f, every], k) => {
        const n = Math.round(C.loop / every), side = [0.9, 0.45, 0.7][(k + c) % 3], w = 2 * Math.PI * f / sr, len = C.pulse * sr;
        for (let j = 0; j < n; j++) { const a = side * (0.6 + 0.4 * Math.sin(j * 1.7 + k)); for (let q = 0; q < C.pulses; q++) { const at = Math.floor((j / n * C.loop + k * 0.21 + q * C.gap) * sr); for (let i = 0; i < len; i++) d[(at + i) % d.length] += a * Math.sin(w * i) * Math.sin(Math.PI * i / len) ** 2; } }
      });
      level(d, 0.1);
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

  // ───────────── Animals that live here once it is clean (or while it is not) ─────────────
  function frog(t, w, pan) {
    const F = S.frog, v = voice('frog', t, 0.1, { db: F.db + 20 * Math.log10(w), pan }), o = node(ctx.createOscillator()), g = gain(0), k = rand(0.88, 1.12);
    o.setPeriodicWave(G.croak || (G.croak = ctx.createPeriodicWave(new Float32Array(33), Float32Array.from({ length: 33 }, (_, i) => (i ? 1 : 0)))));      // a train of clicks
    F.body.forEach((f, i) => { const b = filter('bandpass', f * k, 5), l = gain(i ? 1.4 : 3); chain(o, b, l, g); own(v, b, l); }); g.connect(v.out); own(v, o, g); v.sources.push(o);
    let at = t; g.gain.setValueAtTime(0, t); for (let n = count(F.croaks); n > 0; n--) { const len = pick(F.length); o.frequency.setValueAtTime(F.pulse[0] * k * 1.3, at); o.frequency.linearRampToValueAtTime(F.pulse[1] * k * 1.3, at + len); g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(rand(0.7, 1), at + len * 0.45); g.gain.linearRampToValueAtTime(0, at + len); at += len + F.gap * rand(0.8, 1.6); }
    o.start(t); o.stop(at); v.end = at + 0.01;
  }
  function dragonfly(t, w, pan) {
    const D = S.dragonfly, len = pick(D.length), v = voice('dragonfly', t, len, { db: D.db + 20 * Math.log10(w) }), o = node(ctx.createOscillator()), am = gain(0.6), lfo = node(ctx.createOscillator()), dep = gain(0.4), lp = filter('lowpass', D.lowpass), g = gain(0), side = random() < 0.5 ? 1 : -1;
    o.type = 'sawtooth'; o.frequency.setValueAtTime(D.pitch * 0.95, t); o.frequency.linearRampToValueAtTime(D.pitch * 1.08, t + len * 0.4); o.frequency.linearRampToValueAtTime(D.pitch * 0.9, t + len); lfo.frequency.value = D.flutter;
    chain(o, lp, am, g, v.out); chain(lfo, dep, am.gain); hump(g.gain, t, len - 0.05, 1, 0.5); own(v, o, am, lfo, dep, lp, g); for (const s of [o, lfo]) { s.start(t); s.stop(t + len); v.sources.push(s); }
    v.panner.pan.setValueAtTime(clampPan(pan - 0.45 * side), t); v.panner.pan.linearRampToValueAtTime(clampPan(pan + 0.45 * side), t + len);
  }
  function rabbit(t) { const R = S.rabbit, v = voice('rabbit', t, 0.1, { db: R.db, pan: rand(-0.7, 0.7), far: true }); for (const [at, a] of [[0, 1], [R.gap, 0.75]]) { tone(v, t + at, R.pitch, { peak: a, attack: 0.005, decay: R.decay }); noise(v, t + at, 0.05, { band: 420, type: 'lowpass', peak: a * 0.4, at: 0.1 }); } }
  function rats(t, w) {                                      // little claws, running across
    const R = S.rats, v = voice('rats', t, 0.1, { db: R.db + 20 * Math.log10(w), far: true }), from = rand(-0.8, 0.8); let at = t;
    for (let k = count(R.ticks); k > 0; k--) { noise(v, at, R.length, { band: pick(R.band), q: 1.8, peak: rand(0.4, 1), at: 0.12 }); at += pick(R.gap) * (random() < 0.12 ? 4 : 1); }
    v.panner.pan.setValueAtTime(from, t); v.panner.pan.linearRampToValueAtTime(-from, at);
  }
  const clampPan = v => Math.max(-1, Math.min(1, v));
  // Where something is for the player: { d: cm, pan: -1 left … 1 right }
  const heard = { d: 0, pan: 0 };
  function bearing(f, x, y) { const dx = x - (f.x || 0), dy = y - (f.y || 0), d = Math.hypot(dx, dy) || 1, yaw = f.yaw || 0; heard.d = d; heard.pan = (dx * Math.sin(yaw) - dy * Math.cos(yaw)) / d; return heard; }
  const ponds = puddles.slice().sort((a, b) => b.rx * b.ry - a.rx * a.ry).slice(0, Math.ceil(puddles.length * S.frog.big));
  function pond(f) { let best = ponds[0], bd = 1e9; for (const p of ponds) { const d = Math.hypot(p.x - (f.x || 0), p.y - (f.y || 0)); if (d < bd) { bd = d; best = p; } } return bearing(f, best.x, best.y); }

  // ───────────── Music ─────────────
  const chordNow = t => chordAt(L, (t - G.song.start) / G.song.beat);
  function strike(name, V, n, t, w) {                        // a struck note of the motif or its answer
    const v = voice(name, t, 0.1, { db: M[name].db + 20 * Math.log10(n.vel * w), pan: M[name].pan + rand(-0.08, 0.08), to: G.music });
    partials(v, t, hz(n.midi), L.tail === 1 ? V.partials : V.partials.map(([r, a, d]) => [r, a, d * L.tail]), { attack: V.attack });
  }
  const players = {
    motif: (n, t, w) => strike('motif', L.voice, n, t, w), answer: (n, t, w) => strike('answer', L.second, n, t, w),
    lonely(n, t, w) {
      const Y = M.lonely, v = voice('lonely', t, 0.1, { db: Y.db + 20 * Math.log10(n.vel * w), pan: rand(-0.4, 0.4), to: G.music }), lfo = node(ctx.createOscillator()), dep = gain(Y.wow); lfo.frequency.value = Y.wowRate; lfo.connect(dep); own(v, lfo, dep);
      for (const [r, a, d] of [[1, 1, Y.decay], [3, 0.09, Y.decay * 0.3]]) { const o = tone(v, t, hz(n.midi) * r, { peak: a, attack: 0.01, decay: d }); o.detune.value = n.detune; dep.connect(o.detune); }
      lfo.start(t); lfo.stop(v.end); v.sources.push(lfo);
    },
    bass(n, t, w) { const B = M.bass, f = hz(n.midi), v = voice('bass', t, 0.1, { db: B.db + 20 * Math.log10(n.vel * w), to: G.music }); tone(v, t, f, { attack: B.attack, decay: B.decay }); tone(v, t, f * 2, { peak: amp(B.overtone), attack: B.attack, decay: B.decay * 0.6 }); },
    pad(n, t, w) {
      const P = M.pad, len = n.length * G.song.beat, end = t + len + P.release, v = voice('pad', t, len + P.release + 0.05, { db: P.db + 20 * Math.log10(w), to: G.music }), lp = filter('lowpass', L.lowpass, 0.4), g = gain(0); chain(lp, g, v.out); own(v, lp, g);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(1, t + P.attack); g.gain.setValueAtTime(1, t + len); g.gain.linearRampToValueAtTime(0, end);
      n.chord.forEach((m, k) => { for (const side of [-1, 1]) { const o = node(ctx.createOscillator()), a = gain(1 / n.chord.length); o.type = 'triangle'; o.frequency.value = hz(m); o.detune.value = side * P.detune * (1 + 0.25 * k); chain(o, a, lp); o.start(t); o.stop(end + 0.02); own(v, o, a); v.sources.push(o); } });
      const s = node(ctx.createBufferSource()), b = filter('bandpass', hz(n.chord[n.chord.length - 1]) * 2, 1.2), a = gain(amp(P.breath + S.noiseTrim)); s.buffer = G.pink; s.loop = true; chain(s, b, a, g); s.start(t, rand(0, 5)); s.stop(end + 0.02); own(v, s, b, a); v.sources.push(s);
    },
    flute(n, t, w) {
      const F = M.flute, f = hz(n.midi), len = n.length * G.song.beat * 0.92, end = t + len + F.release, v = voice('flute', t, len + F.release + 0.05, { db: F.db + 20 * Math.log10(n.vel * w), pan: F.pan, to: G.music }), g = gain(0), lfo = node(ctx.createOscillator()), dep = gain(0); g.connect(v.out); own(v, g, lfo, dep);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(1, t + F.attack); g.gain.linearRampToValueAtTime(0.75, t + len); g.gain.linearRampToValueAtTime(0, end);
      lfo.frequency.value = F.vibrato; lfo.connect(dep); dep.gain.setValueAtTime(0, t + len * 0.25); dep.gain.linearRampToValueAtTime(F.depth, t + len * 0.7);
      for (const [r, a] of [[1, 1], [2, amp(F.overtones[0])], [3, amp(F.overtones[1])]]) { const o = node(ctx.createOscillator()), l = gain(a); o.frequency.value = f * r; dep.connect(o.detune); chain(o, l, g); o.start(t); o.stop(end + 0.01); own(v, o, l); v.sources.push(o); }
      const s = node(ctx.createBufferSource()), b = filter('bandpass', f, 3), a = gain(amp(F.breath + S.noiseTrim)); s.buffer = G.white; s.loop = true; chain(s, b, a, g); s.start(t, rand(0, 2)); s.stop(end + 0.01); own(v, s, b, a); v.sources.push(s);
      lfo.start(t); lfo.stop(end + 0.01); v.sources.push(lfo);
    },
  };
  function conduct(now, p) {                                 // keeps time even when the music is off: the banked notes follow its chords
    const song = G.song, whole = BEATS * song.beat; G.hollow(musicOn ? amp(M.drone.db) * (1 - fade(M.layers.drone, p)) : 0, 1.5);
    if (!song.notes || song.i >= song.notes.length && now + M.ahead >= song.start + whole) { if (song.notes) song.start += whole; if (song.start + whole < now) song.start = now + 0.1; song.notes = song.composer.next(); song.i = 0; }
    for (let at; song.i < song.notes.length && (at = song.start + song.notes[song.i].beat * song.beat) < now + M.ahead;) {
      const n = song.notes[song.i++], w = n.voice === 'lonely' ? 1 - fade(M.layers.lonely, p) : p < n.from ? 0 : fade(M.layers[n.voice], p);
      if (musicOn && w > 0.03 && (at > now - M.late || n.voice === 'pad')) players[n.voice](n, Math.max(at + rand(0, M.loose), now + 0.003), w);
    }
  }
  function duck(name) {                                      // makes room for a cue
    const [db, seconds] = M.duck[name], g = G.duck.gain, now = ctx.currentTime; g.cancelScheduledValues(now); g.setValueAtTime(g.value, now); g.setTargetAtTime(amp(db), now, M.duckIn); g.setTargetAtTime(1, now + seconds, M.duckOut);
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
    duck(name); const F = S[name], v = voice(name, t, 0.5, { db: F.db });
    for (const [at, f] of F.notes) mallet(v, t + at, f, amp(S.mallet.db));
    for (const [at, len, notes] of F.chords) pad(v, t + at, len, notes, amp(S.pad.db));
    noise(v, t, F.swell.length, { buf: G.pink, band: F.swell.band, q: 0.5, peak: amp(F.swell.db), at: 0.45 });
  }
  function shimmer(t, step, pitches) {                       // 1 … 3: a quarter, half, three quarters restored; 4: all of it
    const W = S.milestone, v = voice('milestone', t, 0.1, { db: W.db + W.stepDb * (step - 1) }), n = Math.min(pitches.length, W.notes[0] + W.notes[1] * (step - 1)), from = Math.max(0, Math.min(pitches.length - n, 4 - step));
    for (let i = 0; i < n; i++) partials(v, t + i * W.gap, hz(pitches[from + i]), W.partials, { peak: mix(1, 0.45, i / n), attack: 0.006 });
    pad(v, t, W.pad + 0.3 * step, [pitches[0], pitches[2], pitches[4]].map(m => hz(m - 12)), amp(W.padDb)); noise(v, t, W.air.length * (0.8 + 0.2 * step), { buf: G.pink, band: W.air.band, q: 0.6, peak: amp(W.air.db + step), at: 0.55 });
  }
  const loss = e => 20 * Math.log10(Math.max(0.05, e.strength ?? 1));      // db: how far off it happened
  function creak(v, t, C, peak) {                            // wood or iron that sticks and slips
    const o = node(ctx.createOscillator()), slip = node(ctx.createOscillator()), dep = gain(0.45), am = gain(0.55), g = gain(0);
    o.type = 'sawtooth'; o.frequency.setValueAtTime(C.pitch[0], t); o.frequency.linearRampToValueAtTime(C.pitch[1], t + C.length * 0.6); o.frequency.linearRampToValueAtTime(C.pitch[2], t + C.length);
    slip.type = 'triangle'; slip.frequency.setValueAtTime(C.slip * 0.6, t); slip.frequency.linearRampToValueAtTime(C.slip * 1.5, t + C.length); chain(slip, dep, am.gain); chain(o, am); own(v, o, slip, dep, am, g);
    for (const [f, q, l] of C.bands) { const b = filter('bandpass', f, q), a = gain(amp(l)); chain(am, b, a, g); own(v, b, a); } g.connect(v.out); v.end = Math.max(v.end, hump(g.gain, t, C.length, peak, 0.35)); for (const s of [o, slip]) { s.start(t); s.stop(t + C.length + 0.03); v.sources.push(s); }
  }
  function leaves(v, t, R, n, over, peak = 1) { for (let i = 0; i < n; i++) noise(v, t + over * (i + rand(-0.3, 0.3) + 0.3) / n, R.length * rand(0.8, 1.2), { buf: G.pink, band: R.band, q: 0.7, peak: peak * rand(0.5, 1), at: 0.4 }); }
  const moments = {
    'tool-swap'(t, e) {
      const W = S.toolSwap, v = voice('tool-swap', t, 0.1, { db: W.db, pan: 0.15 }); (e.kind ? W.blower : W.broom).forEach(([f, d], i) => { tone(v, t + W.at[i], [f, f * 0.8], { attack: 0.001, decay: d, peak: 0.8 }); noise(v, t + W.at[i], 0.014, { band: f * 2.5, q: 1.5, peak: amp(W.clickDb), at: 0.1 }); });
      noise(v, t, W.rustle.length, { buf: G.pink, band: W.rustle.band, q: 0.6, peak: amp(W.rustle.db), at: 0.4 });
    },
    'gate-prompt'(t, e) { const P = S.gatePrompt, v = voice('gate-prompt', t, 0.1, { db: P.db }); tone(v, t, P.tap.pitch, { peak: amp(P.tap.db), attack: 0.002, decay: P.tap.decay }); for (const [at, m] of e.strength > 0.9 ? P.open : P.shut) partials(v, t + 0.03 + at, hz(m), L.voice.partials, { attack: 0.005 }); },
    leaving(t) {
      duck('leaving'); const Q = S.leaving, v = voice('leaving', t, 0.1, { db: Q.db }); creak(v, t, Q.creak, amp(Q.creak.db) * 1.6);
      for (let i = 0; i < 2; i++) { const at = t + Q.latch.at + i * Q.latch.gap; tone(v, at, Q.latch.pitch[i], { peak: amp(Q.latch.db) * 0.6, attack: 0.001, decay: Q.latch.decay }); noise(v, at, 0.012, { band: 2600, q: 1.2, peak: amp(Q.latch.db), at: 0.1 }); }
      noise(v, t + Q.whoosh.at, Q.whoosh.length, { buf: G.pink, band: Q.whoosh.band, q: 0.7, peak: amp(Q.whoosh.db), at: 0.5 });
    },
    arrived(t) { duck('arrived'); const A = S.arrived, v = voice('arrived', t, 0.1, { db: A.db }); for (const [at, m] of L.sting) partials(v, t + at, hz(m), L.voice.partials, { attack: L.voice.attack }); pad(v, t, A.pad, L.chords[0].pad.slice(0, 3).map(hz), amp(A.padDb)); },
    ghost(t, e) { const Q = S.ghost; if (t - G.lastGhost < Q.rest) return; G.lastGhost = t; const v = voice('ghost', t, 0.1, { db: Q.db }); (e.kind ? Q.ok : Q.no).forEach((f, i) => tone(v, t + i * Q.gap, f, { attack: 0.002, decay: Q.decay * (e.kind ? 1 : 1.6), wave: e.kind ? 'sine' : 'triangle' })); },
    milestone(t, e) { duck('milestone'); shimmer(t, e.kind, ladder(S.milestone.range, chordNow(t).pops)); },
    wiping(t) {
      const W = S.wiping, v = voice('wiping', t, 0.1, { db: W.db }), o = node(ctx.createOscillator()), g = gain(0), lfo = node(ctx.createOscillator()), dep = gain(0), end = t + W.length;
      o.type = 'triangle'; o.frequency.setValueAtTime(W.pitch[0], t); o.frequency.exponentialRampToValueAtTime(W.pitch[1], end); lfo.frequency.setValueAtTime(W.wobble, t); lfo.frequency.linearRampToValueAtTime(W.wobble * 3, end); dep.gain.setValueAtTime(5, t); dep.gain.linearRampToValueAtTime(28, end); chain(lfo, dep, o.detune);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.45, t + 0.12); g.gain.linearRampToValueAtTime(1, end - 0.03); g.gain.linearRampToValueAtTime(0, end + 0.02); chain(o, g, v.out); own(v, o, g, lfo, dep); for (const s of [o, lfo]) { s.start(t); s.stop(end + 0.03); v.sources.push(s); }
      for (const [at, m] of W.done) partials(v, end + at, hz(m), S.mallet.partials, { attack: 0.004 }); noise(v, end, W.sigh.length, { buf: G.pink, band: W.sigh.band, q: 0.7, peak: amp(W.sigh.db), at: 0.15 }); return v;
    },
    dug(t) { const D = S.dug, v = voice('dug', t, 0.1, { db: D.db }); for (let i = 0; i < D.scoops; i++) noise(v, t + i * D.gap, D.length, { band: D.band, q: 0.8, peak: rand(0.7, 1), at: 0.25 }); tone(v, t + D.scoops * D.gap, D.thump.pitch, { peak: amp(D.thump.db), attack: 0.004, decay: D.thump.decay }); },
    'helper-banked'(t, e) {
      const Q = S.helperBanked, pops = ladder([86, 98], chordNow(t).pops), v = voice('helper-banked', t, 0.1, { db: Q.db + 20 * Math.log10(Math.max(0.05, e.strength)), pan: e.pan || 0 }); let i = Math.floor(random() * (pops.length - Q.notes));
      for (let k = 0; k < Q.notes; k++, i++) { const f = hz(pops[i]); tone(v, t + 0.12 + k * Q.gap, [f * Q.scoop, f], { attack: 0.012, decay: Q.length, bend: 0.03 }); }
    },
    'jet-ignite'(t) {
      const J = S.jetIgnite, v = voice('jet-ignite', t, 0.1, { db: J.db }); noise(v, t, J.whoomp.length, { buf: G.pink, band: J.whoomp.band, q: J.whoomp.q, type: 'lowpass', peak: amp(J.whoomp.db), at: 0.2 });
      tone(v, t, J.thump.pitch, { peak: amp(J.thump.db), attack: 0.012, decay: J.thump.decay }); noise(v, t, J.air.length, { band: J.air.band, q: 0.6, peak: amp(J.air.db), at: 0.3 });
    },
    landing(t, e) {
      const Q = S.landing, v = voice('landing', t, 0.1, { db: Q.db + Q.weakDb * (1 - e.strength) * 2 });      // strength: 0.5 … 1
      for (const [at, a, k] of [[0, 1, 1], [Q.second.at, amp(Q.second.db), 1.2]]) { tone(v, t + at, Q.thump.pitch.map(f => f * k), { peak: a, attack: 0.005, decay: Q.thump.decay }); noise(v, t + at, Q.ground.length, { band: Q.ground.band * k, type: 'lowpass', peak: a * amp(Q.ground.db), at: 0.12 }); }
    },
    'touch-down'(t) { const Q = S.touchDown, v = voice('touch-down', t, 0.1, { db: Q.db }); tone(v, t, Q.pitch, { attack: 0.003, decay: Q.decay }); noise(v, t, Q.ground.length, { band: Q.ground.band, type: 'lowpass', peak: amp(Q.ground.db), at: 0.12 }); },
    'jet-dry'(t) {
      const D = S.jetDry, v = voice('jet-dry', t, 0.1, { db: D.db }), n = count(D.puffs);
      for (let k = 0, at = t, a = 1; k < n; k++, at += pick(D.gap), a *= D.fades) { const f = D.pitch[0] * Math.pow(D.pitch[1] / D.pitch[0], k / (n - 1)); noise(v, at, D.length, { buf: G.pink, band: [f, f * 0.7], q: D.q, peak: a, at: 0.15 }); tone(v, at, [f * D.thump.share, f * D.thump.share * 0.7], { peak: a * amp(D.thump.db), attack: 0.002, decay: D.thump.decay }); }
    },
    'jet-full'(t) { const F = S.jetFull, v = voice('jet-full', t, 0.1, { db: F.db }), pops = ladder(F.range, chordNow(t).pops); for (let i = 0; i < F.notes; i++) partials(v, t + i * F.gap, hz(pops[i + 1]), F.partials, { attack: 0.004 }); },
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
      const B = S.banked, rungs = G.ladders.get(chordNow(t)), n = rungs.length, since = t - G.lastBank;
      G.combo = since > B.comboReset ? 0 : G.combo + 1; G.bankRate = G.bankRate * Math.exp(-Math.max(0, since) / B.rateMemory) + 1 / B.rateMemory; G.lastBank = t;
      const over = G.combo - (n - 1), lap = Math.abs(over) % (2 * B.turn), step = over <= 0 ? G.combo : n - 1 - (lap <= B.turn ? lap : 2 * B.turn - lap);
      const at = Math.min(Math.max(t, G.lastBankAt + B.gap), t + B.backlog); G.lastBankAt = at;
      const duck = Math.max(0, Math.log2(G.bankRate / B.duckFrom)) * B.duckPerDoubling;
      const R = e.rare ? S.bankedRare : null, v = voice(R ? 'banked-rare' : 'banked', at, 0.1, { db: R ? R.db - duck * R.duck : B.db - duck, pan: rand(-0.15, 0.15) });
      noise(v, at, B.slurp.length, { band: B.slurp.band, q: B.slurp.q, peak: amp(B.slurp.db), at: 0.3 });
      if (R) { const f = hz(rungs[step] + R.up); partials(v, at + B.pluckAt, f, R.partials, { attack: R.attack }); tone(v, at + B.pluckAt, f * 2 ** (R.beat.cents / 1200), { peak: amp(R.beat.db), attack: R.attack, decay: R.partials[0][2] }); }
      else partials(v, at + B.pluckAt, hz(rungs[step]), e.organic ? B.wood : B.metal, { peak: 1, attack: B.attack });
    },
    pulse(t, e) {
      duck('pulse'); const P = S.pulse, weak = 1 - clamp01(e.strength), v = voice('pulse', t, 0.1, { db: P.db + P.weakDb * weak }), low = amp(P.weakBodyDb * weak), H = P.shimmer, W = P.whoosh, A = P.air;
      const g = G.gustOut.gain, Y = S.gustAir.forPulse, now = ctx.currentTime; g.cancelScheduledValues(now); g.setValueAtTime(g.value, now); g.linearRampToValueAtTime(amp(Y.db), now + Y.in); g.setTargetAtTime(1, t + Y.hold, Y.out);      // the gust steps aside; the pulse itself is not touched
      tone(v, t, P.sub.pitch, { peak: amp(P.sub.db), attack: P.sub.attack, decay: P.sub.decay, bend: P.sub.bend });
      tone(v, t, P.body.pitch, { peak: amp(P.body.db) * low, attack: 0.003, decay: P.body.decay, bend: P.body.bend, wave: 'triangle' }); noise(v, t, P.hit.length, { band: P.hit.band, type: 'lowpass', peak: amp(P.hit.db) * low, at: 0.08 });
      noise(v, t, W.length, { buf: G.pink, band: W.band, q: W.q, peak: amp(W.db), at: W.at }); noise(v, t + A.at, A.length, { buf: G.pink, band: A.band, q: 0.6, peak: amp(A.db), at: 0.2 });
      const glass = ladder(H.range, chordNow(t).pops); for (let i = 0; i < H.notes; i++) partials(v, t + H.at + i * H.gap, hz(glass[i]), H.partials, { peak: amp(H.db) * mix(1, 0.6, i / H.notes), attack: H.attack });
    },
    'pulse-ready'(t) {
      const Q = S.pulseReady, v = voice('pulse-ready', t, 0.1, { db: Q.db }), rungs = ladder(Q.range, chordNow(t).pops);
      Q.steps.forEach((k, i) => { const f = hz(rungs[k]), at = t + i * Q.gap; tone(v, at, [f * Q.scoop, f], { attack: Q.attack, decay: Q.decay[i], bend: 0.03 }); tone(v, at, f * 2, { peak: amp(Q.overtone), attack: Q.attack, decay: Q.decay[i] * 0.5 }); });
    },
    'pulse-bought'(t) {
      const Q = S.pulseBought, v = voice('pulse-bought', t, 0.1, { db: Q.db }), rungs = ladder(Q.range, chordNow(t).pops);
      noise(v, t, Q.swell.length, { buf: G.pink, band: Q.swell.band, q: 0.8, peak: amp(Q.swell.db), at: Q.swell.at }); tone(v, t + Q.at, Q.sub.pitch, { peak: amp(Q.sub.db), attack: 0.006, decay: Q.sub.decay });
      Q.notes.forEach((k, i) => partials(v, t + Q.at + i * Q.gap, hz(rungs[k]), S.pulse.shimmer.partials, { attack: 0.006 }));
    },
    hole(t, e) {
      duck('hole'); holeHum(); const Q = S.hole, { toss, wind, sub, body, suck, glass } = Q, v = voice('hole', t, 0.1, { db: Q.db + Q.smallDb * (1 - clamp01(e.strength ?? 0.4)) }), land = t + (e.fly ?? 0.45);
      noise(v, t, toss.length, { buf: G.pink, band: toss.band, q: toss.q, peak: amp(toss.db), at: toss.at }); tone(v, t, wind.pitch, { peak: amp(wind.db), attack: 0.05, decay: wind.decay, wave: 'triangle' });
      tone(v, land, sub.pitch, { peak: amp(sub.db), attack: sub.attack, decay: sub.decay, bend: sub.bend }); tone(v, land, body.pitch, { peak: amp(body.db), attack: 0.003, decay: body.decay, bend: body.bend, wave: 'triangle' });
      noise(v, land, suck.length, { buf: G.pink, band: suck.band, q: suck.q, peak: amp(suck.db), at: suck.at });
      const rungs = ladder(glass.range, chordNow(land).pops); glass.notes.forEach((k, i) => partials(v, land + glass.at + i * glass.gap, hz(rungs[Math.min(k, rungs.length - 1)]), glass.partials, { peak: amp(glass.db), attack: 0.005 }));
    },
    'hole-shut'(t, e) {
      const Q = S.holeShut, { air, pop, thud } = Q, v = voice('hole-shut', t, 0.1, { db: Q.db + S.hole.smallDb * (1 - clamp01(e.strength ?? 0.4)) }), length = e.shut ?? 0.35, gone = t + length * air.at;
      noise(v, t, length, { buf: G.pink, band: air.band, q: air.q, peak: amp(air.db), at: air.at });
      tone(v, gone, pop.pitch, { peak: amp(pop.db), attack: 0.002, decay: pop.decay }); tone(v, gone, thud.pitch, { peak: amp(thud.db), attack: 0.003, decay: thud.decay });
    },
    'hole-ready'(t) {
      const Q = S.holeReady, v = voice('hole-ready', t, 0.1, { db: Q.db }), rungs = ladder(Q.range, chordNow(t).pops);
      Q.steps.forEach((k, i) => { const f = hz(rungs[Math.min(k, rungs.length - 1)]), at = t + i * Q.gap; tone(v, at, [f * Q.scoop, f], { attack: Q.attack, decay: Q.decay[i], bend: 0.03 }); tone(v, at, f * 2, { peak: amp(Q.overtone), attack: Q.attack, decay: Q.decay[i] * 0.5 }); });
    },
    'hole-bought'(t) {
      const Q = S.holeBought, v = voice('hole-bought', t, 0.1, { db: Q.db }), rungs = ladder(Q.range, chordNow(t).pops);
      noise(v, t, Q.swell.length, { buf: G.pink, band: Q.swell.band, q: 0.8, peak: amp(Q.swell.db), at: Q.swell.at }); tone(v, t + Q.at, Q.sub.pitch, { peak: amp(Q.sub.db), attack: 0.006, decay: Q.sub.decay });
      Q.notes.forEach((k, i) => partials(v, t + Q.at + i * Q.gap, hz(rungs[Math.min(k, rungs.length - 1)]), S.hole.glass.partials, { attack: 0.006 }));
    },
    'hole-refused'(t) {
      const Q = S.holeRefused, v = voice('hole-refused', t, 0.1, { db: Q.db });
      Q.at.forEach((at, i) => { const peak = i ? amp(Q.secondDb) : 1; tone(v, t + at, Q.click.pitch[i], { peak, attack: 0.001, decay: Q.click.decay }); noise(v, t + at, Q.tick.length, { band: Q.tick.band, q: 1.2, peak: peak * amp(Q.tick.db), at: 0.12 }); });
      noise(v, t, Q.breath.length, { buf: G.pink, band: Q.breath.band, q: 0.8, peak: amp(Q.breath.db), at: 0.3 });
    },
    'gust-start'(t) {
      const Q = S.gustStart, v = voice('gust-start', t, 0.1, { db: Q.db, to: G.gustOut }), { chuff, spit, valve } = Q; noise(v, t, chuff.length, { buf: G.pink, band: chuff.band, q: chuff.q, peak: amp(chuff.db), at: chuff.at });
      noise(v, t, spit.length, { band: spit.band, q: 0.7, peak: amp(spit.db), at: 0.15 }); tone(v, t, valve.pitch, { peak: amp(valve.db), attack: 0.002, decay: valve.decay });
    },
    'gust-dry'(t) {
      const Q = S.gustDry, v = voice('gust-dry', t, 0.1, { db: Q.db }), { wheeze, breath, click } = Q; noise(v, t, wheeze.length, { buf: G.pink, band: wheeze.band, q: wheeze.q, peak: amp(wheeze.db), at: wheeze.at }); noise(v, t, breath.length, { buf: G.pink, band: breath.band, q: 0.7, peak: amp(breath.db), at: 0.1 });
      tone(v, t + click.at, click.pitch, { peak: amp(click.db), attack: 0.001, decay: click.decay }); noise(v, t + click.at, click.length, { band: click.band, q: 1.2, peak: amp(click.db), at: 0.12 });
    },
    'gust-refused'(t) {
      const Q = S.gustRefused, v = voice('gust-refused', t, 0.1, { db: Q.db });
      Q.at.forEach((at, i) => { const peak = i ? amp(Q.secondDb) : 1; tone(v, t + at, Q.click.pitch[i], { peak, attack: 0.001, decay: Q.click.decay }); noise(v, t + at, Q.tick.length, { band: Q.tick.band, q: 1.2, peak: peak * amp(Q.tick.db), at: 0.12 }); });
      noise(v, t, Q.breath.length, { buf: G.pink, band: Q.breath.band, q: 0.8, peak: amp(Q.breath.db), at: 0.3 });
    },
    'gust-full'(t) { const Q = S.gustFull, R = Q.rise, v = voice('gust-full', t, 0.1, { db: Q.db }); tone(v, t, Q.tick.pitch, { peak: amp(Q.tick.db), attack: 0.001, decay: Q.tick.decay }); noise(v, t, R.length, { buf: G.pink, band: R.band, q: R.q, peak: amp(R.db), at: R.at }); },
    'gust-bought'(t) {
      const Q = S.gustBought, { swell, sub, blown, sigh } = Q, v = voice('gust-bought', t, 0.1, { db: Q.db }), rungs = ladder(Q.range, chordNow(t).pops);
      noise(v, t, swell.length, { buf: G.pink, band: swell.band, q: swell.q, peak: amp(swell.db), at: swell.at }); tone(v, t + Q.at, sub.pitch, { peak: amp(sub.db), attack: 0.006, decay: sub.decay });
      Q.notes.forEach((k, i) => { const at = t + Q.at + i * Q.gap, f = hz(rungs[k]); noise(v, at, blown.length, { band: f, q: blown.q, peak: amp(blown.db), at: blown.at }); tone(v, at, f, { peak: amp(Q.tone.db), attack: Q.tone.attack, decay: Q.tone.decay }); });
      noise(v, t + sigh.at, sigh.length, { buf: G.pink, band: sigh.band, q: 0.6, peak: amp(sigh.db), at: 0.25 });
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
    potted(t) {
      const Q = S.potted, P = S.planted.pat, R = Q.rustle, v = voice('potted', t, 0.1, { db: Q.db });
      for (const [at, a] of [[0, amp(Q.patDb)], [Q.second.at, amp(Q.patDb + Q.second.db)]]) { tone(v, t + at, P.pitch, { peak: a, attack: 0.004, decay: P.decay }); noise(v, t + at, P.length, { band: P.band, type: 'lowpass', peak: a, at: 0.1 }); }
      for (let i = 0; i < 3; i++) noise(v, t + R.at + i * R.length * 0.25 * rand(0.8, 1.2), R.length * 0.4, { buf: G.pink, band: R.band, q: 0.6, peak: amp(R.db) * rand(0.5, 1), at: 0.4 });
      sample(v, t + Q.note.at, harpString(Q.note.pitch), { peak: amp(Q.note.db) });
    },
    'room-clean'(t) {                                        // the fumes go: a run up the chord, and the air rushing out
      duck('room-clean'); const Q = S.roomClean, W = Q.whoosh, A = Q.tail, v = voice('room-clean', t, 0.1, { db: Q.db }), rungs = ladder(Q.range, chordNow(t).pops), n = Math.min(Q.notes, rungs.length); let at = t + 0.02;
      for (let i = 0; i < n; i++) {
        const top = i === n - 1, peak = amp(Q.rise * (i / (n - 1) - 1) + (top ? Q.last.db : 0)); partials(v, at, hz(rungs[i]), top ? Q.partials.map(([r, a, d]) => [r, a, d * Q.last.decay]) : Q.partials, { peak, attack: Q.attack });
        if (top) partials(v, at, hz(rungs[i - 2]), Q.partials, { peak: peak * 0.6, attack: Q.attack }); at += mix(...Q.gap, i / (n - 1));
      }
      pad(v, t, Q.pad, [rungs[0], rungs[2], rungs[4]].map(m => hz(m - 12)), amp(Q.padDb));
      noise(v, t, W.length, { buf: G.pink, band: W.band, q: W.q, peak: amp(W.db), at: W.at }); noise(v, t + A.from, A.length, { buf: G.pink, band: A.band, q: 0.6, peak: amp(A.db), at: 0.35 });
    },
    'locker-open'(t, e) {
      const Q = S.lockerOpen, mine = !e.kind, v = voice('locker-open', t, 0.1, { db: Q.db + (mine ? Q.ownDb : 0) + loss(e), pan: e.pan || 0 }), { lock, door, rattle } = Q, t0 = mine ? t - Q.ownFrom : t;
      if (!mine) lock.at.forEach((at, i) => { partials(v, t + at, lock.pitch[i], lock.partials, { peak: amp(lock.db), attack: 0.001 }); noise(v, t + at, lock.click.length, { band: lock.click.band, q: 1.2, peak: amp(lock.db + lock.click.db), at: 0.1 }); });
      partials(v, t0 + door.at, door.pitch * rand(0.97, 1.03), door.partials, { peak: amp(door.db), attack: 0.003 }); noise(v, t0 + door.at, door.hit.length, { band: door.hit.band, type: 'lowpass', peak: amp(door.hit.db), at: 0.1 });
      for (let i = 0, at = t0 + rattle.at, a = amp(rattle.db); i < rattle.hits; i++, at += pick(rattle.gap), a *= rattle.fades) { tone(v, at, rattle.pitch[i % 2] * rand(0.95, 1.05), { peak: a, attack: 0.001, decay: rattle.decay }); noise(v, at, rattle.length, { band: rattle.band, q: 1, peak: a, at: 0.1 }); }
      creak(v, t0 + Q.creak.at, Q.creak, amp(Q.creak.db) * 1.6);
    },
    'locker-wrong'(t) {
      const Q = S.lockerWrong, v = voice('locker-wrong', t, 0.1, { db: Q.db });
      Q.at.forEach((at, i) => { for (const [late, a] of [[0, 1], [Q.knock, amp(Q.knockDb)]]) { const s = t + at + late, peak = a * (i ? amp(Q.secondDb) : 1); tone(v, s, Q.thud.pitch, { peak, attack: 0.002, decay: Q.thud.decay }); tone(v, s, Q.plate.pitch * rand(0.96, 1.04), { peak: peak * amp(Q.plate.db), attack: 0.001, decay: Q.plate.decay }); noise(v, s, Q.noise.length, { band: Q.noise.band, type: 'lowpass', peak: peak * amp(Q.noise.db), at: 0.12 }); } });
    },
    'wheel-tick'(t, e) { const Q = S.wheelTick, f = Q.pitch[e.kind] || Q.pitch[0], v = voice('wheel-tick', t, 0.05, { db: Q.db }); tone(v, t, f, { attack: 0.001, decay: Q.decay }); noise(v, t, Q.click.length, { band: Q.click.band, q: 1.2, peak: amp(Q.click.db), at: 0.12 }); },
    'ivy-planted'(t, e) {
      const Q = S.ivyPlanted, P = S.planted.pat, R = Q.rustle, v = voice('ivy-planted', t, 0.1, { db: Q.db + loss(e), pan: e.pan || 0 });
      tone(v, t, P.pitch, { peak: amp(Q.patDb), attack: 0.004, decay: P.decay }); noise(v, t, P.length, { band: P.band, type: 'lowpass', peak: amp(Q.patDb), at: 0.1 }); leaves(v, t + R.at, R, R.bursts, R.over, amp(R.db));
    },
    'note-clear'(t, e) {
      const Q = S.noteClear, v = voice('note-clear', t, 0.1, { db: Q.db + loss(e), pan: e.pan || 0 }), rungs = ladder(Q.range, chordNow(t).pops);
      Q.steps.forEach((k, i) => partials(v, t + i * Q.gap, hz(rungs[k]), Q.partials.map(([r, a, d]) => [r, a, d * Q.decay[i]]), { attack: Q.attack })); leaves(v, t, Q.leaves, Q.leaves.bursts, Q.leaves.over, amp(Q.leaves.db));
    },
    refused(t) {
      const R = S.refused, v = voice('refused', t, 0.1, { db: R.db });
      for (const [at, a] of [[0, 1], [R.gap, amp(R.secondDb)]]) { tone(v, t + at, R.pitch, { peak: amp(R.knockDb) * a, attack: 0.004, decay: R.decay }); noise(v, t + at, R.noiseLength, { band: R.band, type: 'lowpass', peak: a * amp(R.noiseDb), at: 0.1 }); }
    },
    cleared(t) { fanfare('cleared', t); },
    won(t) {
      fanfare('won', t); shimmer(t + 0.05, 4, ladder(S.milestone.range, M.levels[1].scale)); const B = S.won.birds, kinds = ['chirper', 'warbler', 'triller', 'chirper', 'cuckoo'];
      if (!In) for (let i = 0; i < B.calls; i++) bird(kinds[i % kinds.length], t + B.from + B.over * i / B.calls + rand(0, 0.3), 1, 'chorus');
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
    sample(v, t, G.grains[litter][Math.floor(random() * K.variants)], { rate: 1 + rand(-1, 1) * K.pitchVary }); if (G.echo) v.panner.connect(G.echo);
  }
  function footstep(t, green, strength = 1) {
    const F = S.steps; G.foot = -G.foot;
    if (In) {
      const H = In.step, v = voice('step', t, 0.1, { db: F.db + 20 * Math.log10(strength) - random() * 2, pan: G.foot * F.pan }), k = 1 + rand(-1, 1) * F.vary;
      tone(v, t, H.thump.pitch.map(f => f * k), { peak: amp(H.thump.db), attack: 0.004, decay: H.thump.decay }); noise(v, t, H.tap.length, { band: H.tap.band.map(f => f * k), q: H.tap.q, peak: amp(H.tap.db), at: 0.12 });
      noise(v, t + H.scuff.at, H.scuff.length * k, { buf: G.pink, band: H.scuff.band, q: 0.7, peak: amp(H.scuff.db), at: 0.35 }); return;
    }
    const v = voice('step', t, 0.1, { db: F.db + 20 * Math.log10(strength) - random() * 2, pan: G.foot * F.pan }), k = 1 + rand(-1, 1) * F.vary;
    tone(v, t, [F.thump.pitch[0] * k, F.thump.pitch[1] * k], { peak: amp(F.thumpOnGrassDb * green), attack: 0.006, decay: F.thump.decay });
    if (green < 0.95) noise(v, t + F.squelch.delay, F.squelch.length * k, { band: [F.squelch.band[0] * k, F.squelch.band[1] * k], q: F.squelch.q, peak: amp(F.squelch.db) * (1 - green), at: 0.45 });
    if (green > 0.05) noise(v, t, F.brush.length * k, { buf: G.pink, band: F.brush.band, q: F.brush.q, peak: amp(F.brush.db) * green, at: 0.35 });
  }

  // ───────────── Indoors: the building, and what is in its air ─────────────
  function indoors(f, dt, now) {
    const { vent, buzz, drone, tick, breath, music: M2 } = In, T = G.t, foul = clamp01(f.foul || 0), w = foul < 0.01 ? 0 : foul;
    G.vent(amp(vent.db + S.noiseTrim) * (1 - vent.sway * T.gustV), vent.glide); G.buzz(amp(buzz.db), 0.5);
    G.foul(amp(drone.db) * Math.pow(w, drone.curve), drone.glide); G.breathG(fade(breath.foul, foul), breath.glide); G.foulDuck(amp(M2.db * fade(M2.foul, foul)), M2.glide);
    if (!ambience) return;
    const rate = tick.most * Math.pow(clamp01((foul - tick.from) / (1 - tick.from)), tick.curve);
    if (rate && random() < rate * dt) { const at = now + 0.004 + random() * dt, v = voice('tick', at, 0.1, { db: tick.db - random() * tick.vary, pan: rand(-1, 1) * tick.pan, to: G.amb }); noise(v, at, tick.length, { band: pick(tick.band), q: tick.q, at: 0.12 }); }
    if (!T.breath) T.breath = now + breath.first;
    if (now >= T.breath && foul > breath.foul[0]) {
      const k = rand(1 - breath.vary, 1 + breath.vary), v = voice('breath', now, 0.1, { db: breath.db, to: G.breath }), t = now + 0.01; T.breath = now + 60 / breath.perMinute * k;
      noise(v, t, breath.in.length * k, { buf: G.pink, band: breath.in.band, q: breath.q, peak: amp(breath.in.db), at: 0.55 }); noise(v, t + breath.out.at * k, breath.out.length * k, { buf: G.pink, band: breath.out.band, q: breath.q, peak: amp(breath.out.db), at: 0.3 });
    }
  }

  // ───────────── Everything that follows the game continuously ─────────────
  function outdoors(f, now, gust) {
    const T = G.t, p = f.prog;
    const windy = 1 - fade(S.wind.prog, p), droning = 1 - fade(S.drone.prog, p);
    G.wind(amp(S.wind.db) * gust * windy, S.gust.glide); G.windPitch(mix(...S.wind.band, gust), S.gust.glide); G.whistlePitch(mix(...S.wind.whistle, gust), S.gust.glide);
    G.drone(amp(S.drone.db) * droning, 0.5);
    G.breeze(amp(S.breeze.db) * fade(S.breeze.prog, p) * mix(amp(S.breeze.lullDb), 1, gust) * T.flutterV, S.breeze.flutterGlide);
    G.trickle(amp(S.trickle.db) * fade(S.trickle.prog, p), 0.5);
    if (ambience) {
      const heard = 1 - fade(S.distant.prog, p);
      if (now >= T.distant) { T.distant = now + pick(S.distant.every); if (heard > 0.02) (random() < S.distant.crows ? crow : clank)(now + 0.01, heard); }
      if (p < S.bee.fromProg) T.bee = 0; else if (!T.bee) T.bee = now + pick(S.bee.every) * 0.4; else if (now >= T.bee) { T.bee = now + pick(S.bee.every); bee(now + 0.01); }
      const due = (name, every, open) => { if (!open) { T[name] = 0; return false; } if (T[name] && now < T[name]) return false; const first = !T[name]; T[name] = now + pick(every) * (first ? 0.5 : 1); return !first; };
      if (p >= S.dragonfly.fromProg || p >= S.frog.fromProg) {
        const w = pond(f), near = Math.min(1, S.frog.near / w.d);
        if (due('frog', S.frog.every, p >= S.frog.fromProg && w.d < S.frog.farthest)) frog(now + 0.01, near, w.pan * Math.min(1, w.d / 150)); if (due('dragonfly', S.dragonfly.every, p >= S.dragonfly.fromProg && w.d < S.dragonfly.farthest)) dragonfly(now + 0.01, Math.max(0.4, near), w.pan * 0.6);
      }
      if (due('rabbit', S.rabbit.every, p >= S.rabbit.fromProg)) rabbit(now + 0.01); if (due('rats', S.rats.every, p < S.rats.untilProg)) rats(now + 0.01, 1 - 0.6 * p / S.rats.untilProg);
      for (const kind of here.lark ? BIRDS_LARK : BIRDS) {
        const B = S.birds[kind], full = clamp01((p - B.fromProg) / (S.birds.full - B.fromProg));
        if (p < B.fromProg) T.birds[kind] = 0; else if (!T.birds[kind]) T.birds[kind] = now + pick(S.birds.first);
        else if (now >= T.birds[kind]) { T.birds[kind] = now + mix(B.every[0], B.every[1], full) * rand(0.6, 1.5) * here.birds; bird(kind, now + 0.01, mix(amp(S.birds.arriveDb), 1, full)); }
      }
    }
  }
  // The black hole's hum: a low chord and a band of air into one gain, which drive() opens as far as the hole is open. Built when the first hole
  // is thrown, so a floor without one never pays for it. Its noise starts at a fixed place, like the gust's: seeded renders stay the same
  function holeHum() {
    if (G.holeHum) return; const H = S.holeHum, bed = gain(0), band = filter('bandpass', H.air.band[0], H.air.q); bed.connect(G.near);
    H.pitch.forEach((f, i) => { for (const c of [-H.detune, H.detune]) { const o = node(ctx.createOscillator()); o.frequency.value = f; o.detune.value = c; chain(o, gain(amp(H.dbs[i]) / 2), bed); o.start(); G.running.push(o); } });
    chain(looped(G.pink, 1, 2.3), band, gain(amp(H.air.db + S.noiseTrim)), bed); G.holeHum = knob(bed.gain); G.holeBand = knob(band.frequency, H.air.band[0]);
  }
  function drive(f, dt) {
    const now = ctx.currentTime, T = G.t, p = f.prog;
    if (now >= T.gust) { T.gust = now + pick(S.gust.every); T.gustV = rand(amp(S.gust.lullDb), 1); }
    if (now >= T.flutter) { T.flutter = now + pick(S.breeze.flutterEvery); T.flutterV = rand(amp(S.breeze.flutterDb), 1); }
    const gust = T.gustV; if (In) indoors(f, dt, now); else outdoors(f, now, gust);
    if (G.crickets) G.crickets(amp(here.crickets.db) * fade(here.crickets.prog, p) * mix(0.75, 1, 1 - gust), 1);
    for (const k of ['mill', 'falls', 'surf']) if (G[k]) { const H = here[k], w = bearing(f, H.at[0] * world.W, H.at[1] * world.H); G[k].db(amp(H.db) * fade(H.prog, p), 0.8); G[k].pan(w.pan * H.pan, 0.08); }
    conduct(now, p);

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

    const B = S.blower, on = f.blowing || 0; G.spin += (on - G.spin) * (1 - Math.exp(-dt / (on > G.spin ? B.up : B.down))); const spin = G.spin < 0.004 ? 0 : G.spin;
    if (now >= T.wobble) { T.wobble = now + pick(B.wobbleEvery); T.wobbleV = rand(-1, 1) * B.wobble; }
    const loud = spin ? amp(B.db + Math.min(B.mostDb, Math.max(0, ((f.blowPower || 1) - 1) * 4 * B.powerDb))) : 0;      // each level of power is worth a quarter
    G.motorG(loud * amp(B.motorDb) * Math.sqrt(spin), 0.04); G.airG(loud * amp(B.airDb) * spin * spin, 0.05); G.hissG(loud * amp(B.hissDb) * spin * spin * spin, 0.05);
    if (spin) { G.motor(mix(...B.motor, spin) * (1 + T.wobbleV), 0.09); G.throb(B.throbDepth * spin); G.blowAir(mix(...B.air, spin) * (1 + T.wobbleV * 3), 0.1); }
    if (spin > 0.5 && f.blownPieces > 0.5 && random() < Math.min(B.rattle.most, f.blownPieces * B.rattle.perPiece) * dt) knock(now + 0.004 + random() * dt, [0, 2, 4][Math.floor(random() * 3)], B.rattle.db);

    const J = S.jet, lit = f.jet || 0; G.burn += (lit - G.burn) * (1 - Math.exp(-dt / (lit > G.burn ? J.up : J.down))); const burn = G.burn < 0.004 ? 0 : G.burn;
    if (now >= T.jet) { T.jet = now + pick(J.wobbleEvery); T.jetV = rand(-1, 1) * J.wobble; }
    const climbing = clamp01((f.climb || 0) / J.climbFull), jetLoud = burn * amp(J.db), higher = 1 + J.climbPitch * climbing;
    G.roarG(jetLoud * amp(J.bodyDb), 0.02); G.jHissG(jetLoud * burn * amp(J.hissDb + J.climbDb * climbing), 0.02); G.groundG(jetLoud * amp(J.ground.db) * (f.wash || 0), 0.05);
    if (burn) { G.roar(J.body[1] * higher * (1 + T.jetV) * mix(0.6, 1, burn), 0.05); G.jHiss(J.hiss[0] * higher, 0.08); }
    const E = S.jetWind, fall = clamp01(-(f.climb || 0) / E.fallFull), air2 = Math.min(E.most, (f.aloft || 0) * amp(E.heightDb) + fall * amp(E.fallDb));
    G.earG(air2 < 0.004 ? 0 : air2 * amp(E.db) * (1 - E.flutter * (1 - T.flutterV)), E.glide); if (air2 > 0.004) G.ear(E.band[1] * (1 + E.pitch * fall), E.glide);

    // The gust. A frame of no time is the pause screen, where the game's own state stands still with the key down: silence
    const A = S.gustAir, blows = dt > 0 && f.gust ? 1 : 0; G.gale = dt > 0 ? G.gale + (blows - G.gale) * (1 - Math.exp(-dt / (blows ? A.up : A.down))) : 0; const gale = G.gale < 0.004 ? 0 : G.gale;
    if (blows) { G.galePower = clamp01((f.gustPower || 1) - 1); G.galeEnd = f.gustEnd || 0; G.galeHit += (clamp01((f.gustHit || 0) / A.hitFull) - G.galeHit) * (1 - Math.exp(-dt / A.hitGlide)); } else if (!gale) G.galeHit = 0;      // let go: it dies away as it was
    const galeDb = A.db + A.powerDb * G.galePower + A.hitDb * G.galeHit + A.last.db * G.galeEnd, galePitch = (1 + A.powerPitch * G.galePower) * (1 - A.last.pitch * G.galeEnd);
    G.gustBody(gale * amp(galeDb), 0.012); G.gustAir(gale * amp(galeDb + A.airDb + A.powerAirDb * G.galePower + A.last.airDb * G.galeEnd), 0.012);
    if (gale) { G.gustSlot(A.slot.pitch * galePitch, 0.03); G.gustTop(A.top * galePitch, 0.03); }

    // The black hole's hum. A frame of no time is the pause screen: silence, as for the gust
    const gape = dt > 0 ? clamp01(f.hole || 0) : 0; if (gape > 0.004 && !G.holeHum) holeHum();
    if (G.holeHum) { const H = S.holeHum; G.holeHum(gape > 0.004 ? gape * amp(H.db + H.smallDb * (1 - clamp01(f.holeSize ?? 0.4))) : 0, 0.03); if (gape) G.holeBand(mix(H.air.band[1], H.air.band[0], clamp01(f.holeLeft ?? 1)), 0.1); }

    const Hd = S.helpers;
    if (f.pawNear > 0.03) {
      T.paw += f.pawWalked || 0; if (T.paw >= Hd.paw.every) { T.paw %= Hd.paw.every; const v = voice('paw', now, 0.1, { db: Hd.paw.db + 20 * Math.log10(f.pawNear) - random() * 5, pan: f.pawPan }); noise(v, now + 0.004 + random() * dt, Hd.paw.length, { band: pick(Hd.paw.band), q: 1, at: 0.15 }); }
      if (now >= T.sniff) { const first = !T.sniff; T.sniff = now + pick(Hd.sniff.every); if (!first) { const v = voice('sniff', now, 0.1, { db: Hd.sniff.db + 20 * Math.log10(f.pawNear), pan: f.pawPan }); for (let k = count(Hd.sniff.sniffs), at = now + 0.01; k > 0; k--, at += Hd.sniff.gap * rand(0.8, 1.2)) noise(v, at, Hd.sniff.length, { band: Hd.sniff.band, q: 1.6, peak: rand(0.6, 1), at: 0.5 }); } }
    }
    if (f.napNear > 0.03 && now >= T.snore) {
      const Z = Hd.snore, v = voice('snore', now, 0.1, { db: Z.db + 20 * Math.log10(f.napNear), pan: f.napPan }), t = now + 0.01, am = own(v, gain(0.55)), lfo = own(v, node(ctx.createOscillator())), dep = own(v, gain(0.45)); T.snore = now + Z.every * rand(0.95, 1.1);
      lfo.frequency.value = Z.in.rasp; chain(lfo, dep, am.gain); am.connect(v.out); lfo.start(t); lfo.stop(t + Z.in.length + 0.05); v.sources.push(lfo);
      noise(v, t, Z.in.length, { buf: G.pink, band: Z.in.band, q: 2, at: 0.6, dest: am }); tone(v, t + Z.out.at, Z.out.pitch, { peak: amp(Z.out.db), attack: Z.out.length * 0.4, decay: Z.out.length * 0.6, bend: Z.out.length });
    }

    const Y = S.ivyRustle;
    if (f.ivyNear > 0.03 && now >= T.ivy) { if (T.ivy) { const n = count(Y.bursts), v = voice('ivy-rustle', now, 0.1, { db: Y.db + 20 * Math.log10(f.ivyNear), pan: (f.ivyPan || 0) * 0.7 }); leaves(v, now + 0.01, Y, n, n * pick(Y.gap)); } T.ivy = now + pick(Y.every); }

    const F = S.steps;
    if (f.walkSpeed > F.minSpeed) { G.step += F.rate * Math.pow(f.walkSpeed / F.atSpeed, F.rateCurve) * dt; if (G.step >= 1) { G.step %= 1; footstep(now + 0.004, f.footGreen, clamp01(mix(amp(F.slowDb), 1, f.walkSpeed / F.atSpeed))); } }
    else G.step = 0.6;
  }

  // ───────────── What the game calls ─────────────
  const audible = () => !!ctx && built && !disposed && !muted && (!!context || ctx.state === 'running');   // an offline context is always live
  function resume() {                                        // from a click or a key press
    if (disposed) return;
    if (!ctx) {
      const Context = globalThis.AudioContext || globalThis.webkitAudioContext;
      if (!context && !Context) return;
      ctx = context || new Context();
      const steps = build(), next = () => { if (disposed) return; if (steps.next().done) built = true; else setTimeout(next, 0); };
      if (context) { for (const _ of steps) { /* offline: all at once */ } built = true; } else next();
      if (!context && globalThis.document) { visibility = () => { if (document.hidden) ctx.suspend(); else wake(); }; document.addEventListener('visibilitychange', visibility); }
    }
    wake();
  }
  function wake() { if (!context && !muted && !disposed && ctx.state !== 'running') { const p = ctx.resume(); if (p && p.catch) p.catch(() => {}); } }
  // What only the page knows: hud.js says window.dispatchEvent(new CustomEvent('sound', { detail: { type, kind } })) for a wrong code and a turned wheel
  const told = e => play(e.detail); if (!context && globalThis.window) window.addEventListener('sound', told);
  let wiping = null, gone = false;
  function hold(on) {                                        // the wipe key: pressed, or let go too early
    if (on) { if (audible()) wiping = moments.wiping(ctx.currentTime + 0.005); } else if (wiping && ctx) { cut(wiping, ctx.currentTime, 0.09); wiping = null; }
  }
  // Through the gate: creak, latch, whoosh, and then `go` loads the other level. Without sound it goes at once.
  function leave(go) { if (gone) return; gone = true; if (!audible()) { go(); return; } moments.leaving(ctx.currentTime + 0.005); setTimeout(go, S.leaving.wait * 1000); }
  function setMusic(on) { musicOn = !!on; jot('music', musicOn ? 1 : 0); if (G && G.musicOut) G.musicOut(musicOn ? amp(M.db) : 0, 0.25); }
  function play(event) { if (audible() && moments[event.type]) moments[event.type](ctx.currentTime + 0.005, event); }
  function run(frame, dt) {
    if (muted) early.length = 0;
    if (ctx && !built && !muted) early.push(...frame.events);      // the sounds of the first moments wait for the noise they are made of
    if (ctx && !context && muted && ctx.state === 'running' && ctx.currentTime > idleAt) ctx.suspend();   // muted costs nothing
    if (!audible()) return;
    sweepUp(ctx.currentTime); drive(frame, dt);
    while (early.length) play(early.shift());
    for (const e of frame.events) play(e);
  }
  function update(view, economy, dt) { const f = director.update(view, economy, dt); run(f, dt); return f; }   // the director always watches, so unmuting is silent
  function setMuted(on) {
    muted = !!on; jot('muted', muted ? 1 : 0); if (!ctx || disposed) return;
    const g = G.master.gain, t = ctx.currentTime; g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(muted ? 0 : amp(S.master.db), t + S.master.fade);
    idleAt = t + S.master.fade * 2; if (!muted) wake();
  }
  function dispose() {
    if (disposed) return; disposed = true; if (visibility) document.removeEventListener('visibilitychange', visibility); if (!context && globalThis.window) window.removeEventListener('sound', told);
    if (!ctx) return; for (const s of G.running) s.stop();
    if (!context) ctx.close().catch(() => {});
  }
  const api = { resume, update, setMuted, setMusic, hold, leave, dispose,
    get muted() { return muted; }, get music() { return musicOn; }, get context() { return ctx; }, get output() { return G && G.output; },
    // For the audition page and the measurements only
    play, run, knock: k => audible() && knock(ctx.currentTime + 0.005, k, 0), step: green => audible() && footstep(ctx.currentTime + 0.005, green), far: kind => { if (!audible()) return; const t = ctx.currentTime + 0.005; kind === 'clank' ? clank(t, 1) : kind === 'crow' ? crow(t, 1) : kind === 'bee' ? bee(t) : bird(kind, t); },
    animal(kind) { if (audible()) ({ frog: t => frog(t, 1, -0.5), dragonfly: t => dragonfly(t, 1, 0), rabbit, rats: t => rats(t, 1) })[kind](ctx.currentTime + 0.005); },
    setAmbience(on) { ambience = !!on; if (G) G.ambient(on ? 1 : 0, 0.15); }, stats: () => ({ ...live, built }) };
  if (!context) globalThis.__audio = api;                    // for tools/ and the console
  return api;
}
