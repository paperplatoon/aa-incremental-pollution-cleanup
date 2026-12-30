// The one way mouse movement reaches the view. Browsers now and then report a movement that never happened (hundreds or thousands
// of pixels in one event, mostly on Windows): added to the view as it comes, that is a sudden turn of half a circle.
//   createLookGuard() → guard;  guard.move(dx, dy, ms) → [dx, dy] to turn by, or null;  guard.reset() when the mouse is caught or let go.
// The rule: a hand speeds up over several events, so a movement far beyond the ones just before it is held back, and only counts
// if the next one carries on the same way. One that stands alone is thrown away. Nothing here touches the DOM: it loads in Node.
export const GUARD = {
  floor: 150,                              // px in one event that always pass (about 19° at the usual sensitivity)
  grow: 3,                                 // × the recent biggest movement that still passes
  hard: 1500,                              // px in one event that never pass
  halfLife: 100,                           // ms in which the remembered biggest movement halves
  confirm: 50, share: 0.25,                // ms within which, and share of its size at which, the next movement confirms a held one
  settle: 60,                              // ms after the mouse is caught in which nothing counts (the catch itself can report a jump)
};

export function createLookGuard(G = GUARD) {
  let peak = 0, at = -Infinity, held = null, since = null;
  const stats = { seen: 0, dropped: 0, biggest: 0, raw: null };      // biggest: the largest movement thrown away, px
  const out = [0, 0];
  const drop = m => { stats.dropped++; if (m > stats.biggest) stats.biggest = Math.round(m); };
  const pass = (dx, dy, m, ms) => { peak = Math.max(m, peak); at = ms; out[0] = dx; out[1] = dy; return out; };
  function move(dx, dy, ms) {
    stats.seen++;
    if (!Number.isFinite(dx) || !Number.isFinite(dy) || !Number.isFinite(ms)) { stats.dropped++; return null; }
    if (since === null) since = ms;
    const m = Math.hypot(dx, dy);
    if (ms - since < G.settle) { drop(m); return null; }
    if (ms > at) { peak *= Math.pow(0.5, (ms - at) / G.halfLife); at = ms; }
    if (m > G.hard) { drop(m); if (held) { drop(held.m); held = null; } return null; }
    if (held) {
      const h = held; held = null;
      if (ms - h.ms <= G.confirm && m >= h.m * G.share && dx * h.dx + dy * h.dy > 0) return pass(h.dx + dx, h.dy + dy, Math.max(m, h.m), ms);     // it was a real, sudden swing
      drop(h.m);
    }
    if (m > Math.max(G.floor, peak * G.grow)) { held = { dx, dy, m, ms }; return null; }
    return pass(dx, dy, m, ms);
  }
  function reset() { peak = 0; at = -Infinity; held = null; since = null; }
  return { move, reset, stats };
}
