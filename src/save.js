// The saved game: one JSON object in localStorage. Pure storage, no game rules; imports cleanly in Node.
//   { v, level, reached, scrap, organic, pack: [how many of each litter type are in the vacuum pack], lvl: { width, …, blower, blowPower, blowReach, nosing, paws, roam },
//     papers: [ids of the documents found],
//     levels: { 1: { restoration, round, won, left, plants: [[x, y, kind, growth, seed], …], burrows: [[x, y], …], and indoors what cleanPlace() lists }, 2: … } }
// `left`: pieces of the current mess not yet binned (null: a full mess). Whatever cannot be understood falls back to a fresh value.
export const KEY = 'sweep.save.v1', VERSION = 1;
// The pyramid's own save sits beside the clearings' one: its keys get this suffix (openStore). The number is the pyramid's generation.
// A save of an earlier generation belongs to another game and is neither read nor touched: the first public pyramid ('.tower') had
// one room of 200 pieces, a collector, upgrades without a last level and no uranium, and loaded here its floor came back half empty,
// counted as two thirds swept, with less uranium than an ability costs. Raise the number when a release changes the floors so much
// that a game in progress no longer fits.
export const TOWER_SLOT = '.tower2';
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
  // Indoor levels also keep, per zone, the pieces left and whether it was swept clean, and per pot how far its plant has grown (-1: empty).
  const list = (v, lo, hi, whole) => (Array.isArray(v) ? v.slice(0, 64).map(n => (whole ? int(n, lo, hi, lo) : num(n, lo, hi, lo))) : null);
  const rooms = list(p.rooms, 0, 1e6, true), swept = list(p.clean, 0, 1, true), pots = list(p.pots, -1, 1, false);
  const tpots = Array.isArray(p.tpots) ? { tpots: p.tpots.filter(q => Array.isArray(q) && Number.isFinite(q[0]) && Number.isFinite(q[1])).slice(0, 400).map(q => [q[0], q[1], num(q[2], 0, 1, 1), num(q[3], 0, 1, 0.5)]) } : {};     // the pyramid: pots where the player put them
  const poll = list(p.poll, 0, 1e9, false), org = list(p.org, 0, 1e6, true), rare = list(p.rare, 0, 1e6, true), slits = list(p.slits, 0, 1, true), lockers = list(p.lockers, 0, 1, true), ivy = list(p.ivy, -1, 1, false);      // and the pollution left in every room
  const col = Array.isArray(p.col) && p.col.length === 3 && p.col.every(Number.isFinite) ? { col: p.col.slice() } : {};      // where the collector was put: x, y, yaw
  return { restoration: num(p.restoration, 0, 1e6, 0), round: int(p.round, 1, 1000, 1), won: p.won === true, left: typeof p.left === 'number' ? int(p.left, 0, 1e6, 0) : null, plants, burrows,
    ...(rooms && swept && pots ? { rooms, clean: swept, pots } : {}), ...col, ...tpots, ...(poll ? { poll } : {}), ...(org ? { org } : {}), ...(rare ? { rare } : {}), ...(slits ? { slits } : {}), ...(lockers ? { lockers } : {}), ...(ivy ? { ivy } : {}) };
}
function cleanPapers(v) {                // the pyramid: ids of the documents found so far (lore.js), on any floor
  const ids = Array.isArray(v) ? [...new Set(v.filter(id => typeof id === 'string' && /^[a-zA-Z]{1,40}$/.test(id)))].slice(0, 200) : []; return ids.length ? { papers: ids } : {};
}
export function clean(raw) {             // anything → a well-formed save, or null
  if (!isObject(raw) || raw.v !== VERSION) return null;
  const out = { v: VERSION, level: int(raw.level, 1, 99, 1), reached: int(raw.reached, 1, 99, 1), scrap: int(raw.scrap, 0, 1e9, 0), organic: int(raw.organic, 0, 1e9, 0), ...(raw.oxygen > 0 ? { oxygen: num(raw.oxygen, 0, 1e12, 0) } : {}), ...(raw.uranium > 0 ? { uranium: int(raw.uranium, 0, 1e9, 0) } : {}), lvl: {}, levels: {}, ...cleanPapers(raw.papers),
    pack: Array.from({ length: LITTER }, (_, t) => int(Array.isArray(raw.pack) ? raw.pack[t] : 0, 0, MAXPACK, 0)) };       // saves from before the vacuum have none
  if (isObject(raw.lvl)) for (const [k, v] of Object.entries(raw.lvl)) if (/^[a-zA-Z]+$/.test(k)) out.lvl[k] = int(v, 0, 100, 0);
  if (isObject(raw.levels)) for (const [k, v] of Object.entries(raw.levels)) { const p = /^\d+$/.test(k) && cleanPlace(v); if (p) out.levels[k] = p; }
  out.reached = Math.max(out.reached, out.level);
  return out;
}

// Which storage this page uses. ?pose=… none at all. ?fresh=1 starts from nothing and never touches the player's save: that session
// lives in sessionStorage, and walking through the gate turns the flag into fresh=2, "carry on with it".
export function openStore(search, { local, session, suffix = '' } = {}) {
  const q = new URLSearchParams(search), pick = (given, name) => { if (given) return given; try { return globalThis[name] || null; } catch { return null; } };   // storage may be switched off
  // `suffix`: another game in the same storage (the pyramid): every key gets it.
  const own = s => (s && suffix ? { getItem: k => s.getItem(k + suffix), setItem: (k, v) => s.setItem(k + suffix, v), removeItem: k => s.removeItem(k + suffix) } : s);
  if (q.has('pose') || typeof globalThis.window === 'undefined' && !local) return null;
  const fresh = q.get('fresh');
  if (fresh !== '1' && fresh !== '2') return own(pick(local, 'localStorage'));
  const s = own(pick(session, 'sessionStorage'));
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

// The save after playing `level`: what is carried comes from the game, other levels stay as they were. A `side` level is off the
// chain of gates: having been there neither moves the player along the chain nor counts as having reached anything.
export function mergeSave(old, level, game, side = false) {
  return clean({ v: VERSION, level: side ? (old ? old.level : 1) : level, reached: Math.max(side ? 1 : level, old ? old.reached : 1), scrap: game.scrap, organic: game.organic, oxygen: game.oxygen, uranium: game.uranium, pack: game.pack, papers: game.papers, lvl: { ...game.lvl }, levels: { ...(old ? old.levels : {}), [level]: game.place } });
}
