// The adaptive governor: watches real frame intervals and says which rung of the quality ladder to stand on. Pure: no clock, no DOM,
// no WebGL, so tools/governor.test.mjs can feed it any history. The caller applies the rung (stage.setQuality) and remembers it.
//
// Down: one rung when the average interval over `window` ms is above `slow`. Two at once when it is above `awful`.
// Up:   only while frames are on time (average under `good`), after a wait, one rung at a time, and always as a trial:
//       if frames run long again within `trial` ms it goes back down and the next wait for that rung is `backoff` times as long.
//       The wait is `sure` ms when the measured GPU time says the higher rung fits, `probe` ms when it does not or nobody can measure.
//       (A GPU with little to do lowers its clock, so a long GPU time is a reason to wait, not proof that there is no room.)
// Held: when three rungs down in a row have bought nothing, or the GPU is measured idle for most of a long frame, the frame rate is
//       limited by something else (a 30 Hz screen, battery saver, a busy CPU). It then gives the picture back and leaves it alone.
export const TUNING = {
  slow: 18.5, awful: 33, good: 17.4,     // ms, average interval
  window: 1000,                          // ms of frames in the rolling average
  settle: 500,                           // ms ignored after a change: new render targets make one long frame
  warmup: 1000,                          // ms ignored at the start
  gap: 250,                              // ms: a single interval this long is a hidden tab or a pause, two in a row are a slow machine
  sure: 4000, probe: 30000, backoff: 3, longest: 600000,
  trial: 8000,                           // ms after a step up in which running long counts as a failed trial
  room: 14.5,                            // ms of GPU time the higher rung may be expected to take
  idle: 0.5,                             // GPU busy for less than this share of a long frame: not the GPU's fault
  gain: 0.97, tries: 3, hold: 60000,     // a step down helped if the average fell below `gain` of what it was; ms to stay held
};

// cost: relative GPU cost of each rung, highest quality first (e.g. [1, 0.75, 0.6]); start: rung to begin on.
export function createGovernor(cost, start = 0, T = TUNING) {
  const last = cost.length - 1, fails = cost.map(() => 0);
  let rung = Math.min(last, Math.max(0, start | 0)), quiet = T.warmup, times = [], sum = 0, onTime = 0, trial = 0, gaps = 0, held = 0;
  let wasted = 0, before = 0, origin = rung, why = 'start';
  const clear = () => { times = []; sum = 0; };
  function go(to, reason) { rung = to; why = reason; quiet = T.settle; onTime = 0; clear(); return rung; }
  return {
    get rung() { return rung; }, get why() { return why; }, get average() { return times.length ? sum / times.length : 0; },
    pause() { clear(); quiet = Math.max(quiet, T.settle); gaps = 0; },        // the tab was hidden, the window resized …
    // interval: ms since the previous frame. gpu: ms the GPU spent on a recent frame, or null. Returns the rung to use from now on.
    frame(interval, gpu = null) {
      if (!(interval > 0)) return rung;
      if (interval > T.gap) { if (++gaps < 2) { clear(); quiet = Math.max(quiet, 100); return rung; } } else gaps = 0;
      if (quiet > 0) { quiet -= interval; return rung; }
      times.push(interval); sum += interval;
      while (times.length > 1 && sum - times[0] >= T.window) sum -= times.shift();
      if (held > 0) { held -= interval; return rung; }
      if (trial > 0 && (trial -= interval) <= 0) fails[rung] = 0;             // the higher rung has proved itself
      if (sum < T.window) return rung;
      const average = times.length > 7 ? (sum - Math.max(...times)) / (times.length - 1) : sum / times.length;     // without the longest: one hitch says nothing

      if (average > T.slow) {
        onTime = 0;
        if (gpu !== null && gpu < average * T.idle) { held = T.hold; clear(); why = 'held: not the GPU'; return rung; }
        if (trial > 0) { trial = 0; fails[rung]++; }
        if (before && average > before * T.gain) wasted++; else { wasted = 0; origin = rung; }
        if (gpu === null && wasted >= T.tries) { held = T.hold; wasted = 0; before = 0; const back = origin; return go(back, 'held: lower settings do not help'); }
        if (rung === last) return rung;
        before = average;
        return go(Math.min(last, rung + (average > T.awful ? 2 : 1)), `down: ${average.toFixed(1)} ms`);
      }
      before = 0; wasted = 0;
      if (rung === 0 || average > T.good) { onTime = 0; return rung; }
      onTime += interval;
      const fits = gpu !== null && gpu * cost[rung - 1] / cost[rung] < T.room;
      if (onTime < Math.min(T.longest, (fits ? T.sure : T.probe) * T.backoff ** fails[rung - 1])) return rung;
      trial = T.trial;
      return go(rung - 1, fits ? 'up: room to spare' : 'up: trying');
    },
  };
}
