// The saved game: one JSON object in localStorage. Pure storage, no game rules; imports cleanly in Node.
//   { v, level, reached, scrap, organic, pack: [how many of each litter type are in the vacuum pack], lvl: { width, …, blower, blowPower, blowReach, nosing, paws, roam },
//     levels: { 1: { restoration, round, won, left, plants: [[x, y, kind, growth, seed], …], burrows: [[x, y], …] }, 2: … } }
// `left`: pieces of the current mess not yet binned (null: a full mess). Whatever cannot be understood falls back to a fresh value.
export const KEY = 'sweep.save.v1', VERSION = 1;
export const MAXB = 6;                   // burrows a level has room for
const LITTER = 5, MAXPACK = 1000;        // litter types; more than any pack holds of one of them

const num = (v, lo, hi, or) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : or);
const int = (v, lo, hi, or) => Math.round(num(v, lo, hi, or));
const isObject = v => !!v && typeof v === 'object' && !Array.isArray(v);

function cleanPlace(p) {
  if (!isObject(p)) return null;
  const plants = (Array.isArray(p.plants) ? p.plants : []).filter(q => Array.isArray(q) && Number.isFinite(q[0]) && Number.isFinite(q[1]) && [0, 1, 2].includes(q[2]))
    .map(q => [q[0], q[1], q[2], num(q[3], 0, 1, 0), num(q[4], 0, 1, 0.5)]);
  const burrows = (Array.isArray(p.burrows) ? p.burrows : []).filter(q => Array.isArray(q) && Number.isFinite(q[0]) && Number.isFinite(q[1])).slice(0, MAXB).map(q => [q[0], q[1]]);
  return { restoration: num(p.restoration, 0, 1e6, 0), round: int(p.round, 1, 1000, 1), won: p.won === true, left: typeof p.left === 'number' ? int(p.left, 0, 1e6, 0) : null, plants, burrows };
}
export function clean(raw) {             // anything → a well-formed save, or null
  if (!isObject(raw) || raw.v !== VERSION) return null;
  const out = { v: VERSION, level: int(raw.level, 1, 99, 1), reached: int(raw.reached, 1, 99, 1), scrap: int(raw.scrap, 0, 1e9, 0), organic: int(raw.organic, 0, 1e9, 0), lvl: {}, levels: {},
    pack: Array.from({ length: LITTER }, (_, t) => int(Array.isArray(raw.pack) ? raw.pack[t] : 0, 0, MAXPACK, 0)) };       // saves from before the vacuum have none
  if (isObject(raw.lvl)) for (const [k, v] of Object.entries(raw.lvl)) if (/^[a-zA-Z]+$/.test(k)) out.lvl[k] = int(v, 0, 100, 0);
  if (isObject(raw.levels)) for (const [k, v] of Object.entries(raw.levels)) { const p = /^\d+$/.test(k) && cleanPlace(v); if (p) out.levels[k] = p; }
  out.reached = Math.max(out.reached, out.level);
  return out;
}

// Which storage this page uses. ?pose=… none at all. ?fresh=1 starts from nothing and never touches the player's save: that session
// lives in sessionStorage, and walking through the gate turns the flag into fresh=2, "carry on with it".
export function openStore(search, { local, session } = {}) {
  const q = new URLSearchParams(search), pick = (given, name) => { if (given) return given; try { return globalThis[name] || null; } catch { return null; } };   // storage may be switched off
  if (q.has('pose') || typeof globalThis.window === 'undefined' && !local) return null;
  const fresh = q.get('fresh');
  if (fresh !== '1' && fresh !== '2') return pick(local, 'localStorage');
  const s = pick(session, 'sessionStorage');
  if (s && fresh === '1') try { s.removeItem(KEY); } catch { /* storage switched off */ }
  return s;
}
export function readSave(store) {
  if (!store) return null;
  try { return clean(JSON.parse(store.getItem(KEY))); } catch { return null; }
}
export function writeSave(store, data) {
  if (!store) return false;
  try { store.setItem(KEY, JSON.stringify(data)); return true; } catch { return false; }       // full, or switched off
}
export function clearSave(store) { if (store) try { store.removeItem(KEY); } catch { /* switched off */ } }

// The save after playing `level`: what is carried comes from the game, other levels stay as they were.
export function mergeSave(old, level, game) {
  return clean({ v: VERSION, level, reached: Math.max(level, old ? old.reached : 1), scrap: game.scrap, organic: game.organic, pack: game.pack, lvl: { ...game.lvl }, levels: { ...(old ? old.levels : {}), [level]: game.place } });
}
