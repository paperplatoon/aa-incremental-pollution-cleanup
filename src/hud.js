// Restoration meter, purse, the two shops (tools for scrap, plants for organic matter), tool in hand, prompts, toast and banner.
import { PLANTS, GOAL, lvl, cost, plant, plantCost, economy, atGate, view,
  BURROW, BURROW_ITEM, burrowShop, burrowCost, helperShop, buyHelper, helperCount, dig, VAC, POT, potCost, catalogue, buyItem } from './sim.js';
import { TOOL } from './layout.js';
import { LEVELS, LEVEL, level } from './levels.js';

const T = level.tower || 0;             // the pyramid: which floor

const $ = id => document.getElementById(id), whole = n => Math.floor(n).toLocaleString('en');
const BANNER_FOR = 14;                     // seconds the "restored" banner stays
const KEY = { blower: '0', blowPower: '−', blowReach: '=', vac: ';', vacCap: ',', vacPull: '.', vacReach: '/', jet: 'J', jetFuel: 'K', jetThrust: 'L', burrow: '[', nosing: ']', paws: '\\', roam: "'" };      // see input.js
export function initHud({ continuing = false } = {}) {
  const gardenEl = $('garden'), bannerEl = $('banner'), toastEl = $('toast'), gateEl = $('gate'), toolEl = $('tool'), fuelEl = $('fuel'), fuelFill = $('fuelFill'), fuelUp = $('fuelUp');
  const stFps = $('stFps'), stPhys = $('stPhys'), stQuality = $('stQuality'), stLive = $('stLive'), stBin = $('stBin'), stCoins = $('stCoins'), stOrganic = $('stOrganic');
  const stOxygen = $('stOxygen'), stRound = $('stRound'), stRate = $('stRate'), stGoal = $('stGoal'), barFill = $('barFill');
  if (/[?&]dev\b/.test(location.search)) document.body.classList.add('dev');
  const B = view.building, chain = Object.values(LEVELS).filter(L => !L.side && !L.tower).length, roomsEl = $('rooms'), hintEl = $('shop'), menuEl = $('menu'), menuBody = $('menuBody'), useEl = $('use');
  $('levelName').textContent = level.name; $('levelNo').textContent = T ? `floor ${T}` : level.side ? 'experiment' : `${LEVEL}/${chain}`;
  // The pause screen's list of controls: [keys, what they do]
  const keys = (...k) => k.map(c => `<kbd>${c}</kbd>`).join(''), common = [[keys('W', 'A', 'S', 'D'), 'move'], ['Mouse', 'look'], [keys('Space') + ' or click, held', 'sweep; let go to flick']];
  const tail = [[keys('M') + ' ' + keys('N'), 'sound, music'], [keys('R') + ' held', 'wipe the save and start over'], [keys('Esc'), 'pause']];
  let rows;
  if (T) {                                 // the pyramid: nearly everything is said by the room itself
    document.body.classList.add('tower'); gardenEl.style.display = 'none';
    for (const id of ['airbox', 'bankChip']) $(id).classList.remove('hidden');
    rows = [...common, ['Click', 'use what you are looking at: a pot, a button, a chute'], [keys('E'), 'open a chute; pick up or set down the collector'], [keys('G') + ' ' + keys('B'), 'ride the lift down, or back up'], ...tail];
  } else if (B) {                                 // indoors: other words on the meter
    $('meterName').textContent = 'Clean air';
    rows = [...common, [keys('7') + ' held by an empty pot', 'plant it'], [keys('Tab'), 'upgrades'], [keys('G'), 'leave, at the entrance'], ...tail];
  } else {
    $('side').classList.remove('hidden');
    rows = [...common, [keys('Tab'), 'upgrades'], [keys('7', '8', '9') + ' held', 'pick a spot; let go to plant'], [keys('Q') + ' or the wheel', 'next tool'], [keys('F'), 'empty the vacuum'], [keys('Shift') + ' held', 'jetpack'], [keys('G') + ' ' + keys('B'), 'through the gate, or back'], [keys('Enter'), 'next mess'], ...tail];
  }
  $('how').innerHTML = rows.map(([k, w]) => `<p><span>${k}</span><span>${w}</span></p>`).join('') + (T || B ? '<p><a href="?">Back to the clearings</a></p>' : '');
  for (const a of document.querySelectorAll('#start a')) a.addEventListener('click', e => e.stopPropagation());       // a link is not "click to start"
  if (continuing) $('go').textContent = 'Click to continue';
  let menuKey = '', gardenKey = '', bannerKey = '', gateKey = '', toolKey = '', useKey = '', note = '', noteUntil = 0;
  const row = (i, key, name, tag, what, c, can, kind) =>
    `<div class="row${can ? ' can' : ''}" data-i="${i}">${key === '' ? '' : `<kbd>${key}</kbd>`}<span class="n">${name} <i>${tag}</i><small>${what}</small></span><span class="c"><span class="dot ${kind}"></span>${c}</span></div>`;
  function drawShops() {
    if (T) return;                         // the pyramid sells things where they stand
    // The upgrades menu: one dropdown per kind of thing, and the chip that says how to open it.
    const cat = catalogue(), mk = JSON.stringify(cat);
    if (mk !== menuKey) {
      menuKey = mk; const can = cat.reduce((n, g) => n + g.items.filter(i => i.can).length, 0);
      hintEl.innerHTML = `<kbd>Tab</kbd> Upgrades${can ? `<b>${can}</b>` : ''}`;
      $('menuScrap').textContent = economy.scrap; $('menuOrganic').textContent = economy.organic;
      menuBody.innerHTML = cat.map(g => { const n = g.items.filter(i => i.can).length;
        return `<details class="group" data-g="${g.id}"${opened.has(g.id) ? ' open' : ''}><summary><span>${g.name}</span><span class="${n ? 'can' : ''}">${n ? `${n} you can afford` : g.items.length ? `${g.items.length} upgrade${g.items.length > 1 ? 's' : ''}` : ''}</span></summary>`
          + g.items.map(i => row(i.id, i.key >= 0 ? i.key + 1 : KEY[i.id] || '', i.name, i.tag, i.what, i.cost, i.can, i.currency)).join('')
          + g.notes.map(q => `<div class="row note${q.on ? ' can' : ''}"><span class="n">${q.name}<small>${q.what}</small></span><span class="c">${q.on ? 'yours' : ''}</span></div>`).join('') + '</details>'; }).join('');
    }
    if (T) return;
    const burrows = burrowShop(), full = helperCount() >= BURROW_ITEM.max, skills = helperShop();
    let key = economy.organic + '|' + economy.planted.join() + '|' + burrows + helperCount() + skills.map(u => lvl[u.id]).join();
    if (B) key = economy.organic + '|' + economy.pots;
    if (key !== gardenKey && B) {
      gardenKey = key; const all = economy.pots >= economy.potCount;
      gardenEl.innerHTML = '<h3><span>Plant</span><span>costs organic matter</span></h3>' + row(0, 7, POT.name, `${economy.pots}/${economy.potCount}`, all ? 'every pot is planted' : POT.what, all ? 'full' : potCost(), !all && economy.organic >= potCost(), all ? 'none' : 'organic');
    } else if (key !== gardenKey) {
      gardenKey = key;
      gardenEl.innerHTML = '<h3><span>Plant</span><span>costs organic matter</span></h3>' + PLANTS.map((p, k) => row(k, k + 7, p.name, '× ' + economy.planted[k], p.what, plantCost(k), economy.organic >= plantCost(k), 'organic')).join('')
        + (burrows ? row('burrow', KEY.burrow, BURROW_ITEM.name, `${helperCount()}/${BURROW_ITEM.max}`, BURROW_ITEM.what, full ? 'full' : burrowCost(), !full && economy.organic >= burrowCost(), full ? 'none' : 'organic') : '')
        + skills.map(u => row(u.id, KEY[u.id], u.name, 'Lv ' + (lvl[u.id] + 1), u.what, cost(u), economy.organic >= cost(u), 'organic')).join('');
    }
  }
  const opened = new Set(['broom']);       // which dropdowns are open
  menuBody.addEventListener('toggle', e => { const g = e.target.dataset && e.target.dataset.g; if (g) e.target.open ? opened.add(g) : opened.delete(g); }, true);
  menuBody.addEventListener('click', e => { const r = e.target.closest('.row[data-i]'); if (r && buyItem(r.dataset.i)) drawShops(); });
  // What E would do to the collector right now.
  function drawUse() {
    const C = view.collector, S = B && B.slits, key = C.movable && C.carried ? (C.place.ok ? 'place' : 'noroom') : C.movable && C.near ? 'pick' : S && S.n && S.near >= 0 ? 'slit' : '';
    if (key === useKey) return;
    useKey = key; useEl.classList.toggle('hidden', !key); useEl.classList.toggle('shut', key === 'noroom');
    if (key) useEl.innerHTML = key === 'slit' ? `<b>Click</b> · <span class="dot scrap"></span> ${S.cost}` : key === 'pick' ? '<kbd>E</kbd> — pick up the collector' : key === 'place' ? '<kbd>E</kbd> — set the collector down here' : 'No room for the collector here';
  }
  gardenEl.addEventListener('click', e => { const r = e.target.closest('.row'); if (r) PLANTS[r.dataset.i] ? plant(+r.dataset.i) : r.dataset.i === 'burrow' ? dig() : buyHelper(r.dataset.i); });
  function drawTool() {
    const V = view.vac, held = view.tool === VAC, load = held || V.load ? `${V.load}/${V.capacity}` : '';      // what is in the pack counts, whatever is in the hands
    const key = lvl.blower || lvl.vac ? `${view.tool}|${lvl.blower}|${lvl.vac}|${load}` : '';
    if (key === toolKey) return;
    toolKey = key; toolEl.classList.toggle('hidden', !key);
    const one = (id, name) => `<span class="${view.tool === id ? 'on' : ''}">${name}</span>`;
    toolEl.innerHTML = '<kbd>Q</kbd>' + one(TOOL.BROOM, 'Broom') + (lvl.blower ? one(TOOL.BLOWER, 'Leaf blower') : '')
      + (lvl.vac ? one(VAC, `Vacuum${load && ` <b class="${V.full ? 'full' : ''}">${load}</b>`}`) + (held ? '<kbd>F</kbd><i>empty it</i>' : '') : '');
  }
  // The jetpack's tank and how high the feet are: every frame, and only touching the page when something changed.
  let fuelKey = '';
  function drawFuel() {
    const J = view.jet, key = J.owned ? `${Math.round(J.fuel * 100)}|${Math.round(J.height / J.ceiling * 50)}|${J.on}` : '';
    if (key === fuelKey) return;
    fuelKey = key; fuelEl.classList.toggle('hidden', !key); if (!key) return;
    fuelFill.style.width = J.fuel * 100 + '%'; fuelUp.style.height = Math.min(100, J.height / J.ceiling * 100) + '%';
    fuelEl.classList.toggle('low', J.fuel < 0.25); fuelEl.classList.toggle('on', J.on); fuelEl.classList.toggle('top', J.height > J.ceiling - 25);
  }
  // Indoors: every room, what is left in it or how many of its pots are planted; and a word when one comes clean.
  let roomsKey = '', roomEvents = B ? B.events : 0, sweptSeen = T ? B.sweptCount : 0, sweptTimer = 0;
  const sweptEl = $('sweptChip'), sweptName = $('sweptName'), sweptNum = $('sweptNum'), sweptFill = $('sweptFill'), SWEPT_FOR = 2.5;      // seconds the note of what is left stays after the last piece
  function drawRooms() {
    if (!B) return;
    if (T) {                               // the rooms tell of themselves; here only what was just swept, for a moment
      if (B.sweptCount !== sweptSeen) {
        sweptSeen = B.sweptCount; const r = B.rooms[B.sweptRoom], left = r.total ? r.left / r.total : 0;
        sweptName.textContent = r.name; sweptNum.textContent = Math.ceil(left * 100) + '% left'; sweptFill.style.width = left * 100 + '%';
        sweptEl.classList.add('on'); clearTimeout(sweptTimer); sweptTimer = setTimeout(() => sweptEl.classList.remove('on'), SWEPT_FOR * 1000);
      }
      if (B.events !== roomEvents) { roomEvents = B.events; api.note('+40 scrap', 3); }
      return;
    }
    const pots = B.rooms.map(() => [0, 0]); for (let i = 0; i < B.pots.n; i++) { pots[B.pots.room[i]][1]++; if (B.pots.G[i] >= 0) pots[B.pots.room[i]][0]++; }
    const key = B.rooms.map((r, z) => `${r.left}${r.clean}${pots[z][0]}`).join();
    if (key !== roomsKey) {
      roomsKey = key;
      roomsEl.innerHTML = `<h3><span>Rooms</span><span>${B.done} of ${B.of} clean</span></h3>` + B.rooms.map((r, z) => (r.corridor ? '' :
        `<div class="room${r.clean ? ' clean' : ''}"><span>${r.name}</span><span>${r.clean ? `clean${pots[z][1] ? ` · ${pots[z][0]}/${pots[z][1]} pots` : ''}` : `${r.left} left`}</span></div>`)).join('')
        + (B.rooms[0].corridor ? `<div class="room hall"><span>Corridor</span><span>${B.rooms[0].left} left · ${pots[0][0]}/${pots[0][1]} pots</span></div>` : '');
    }
    if (B.events !== roomEvents) { roomEvents = B.events; api.note(`${B.lastRoom} is clean: the fumes clear${B.pots.n ? ', and its pots are ready' : ''}`, 5); }
  }
  // The pyramid: the tank, health, what the air is doing, and what a pot costs.
  const A = view.air, airEl = $('airbox'), hurtEl = $('hurt'), visorEl = $('visor'), lowEl = $('lowair'), potEl = $('potChip'), o2Fill = $('o2Fill'), hpFill = $('hpFill'), o2Num = $('o2Num'), hpNum = $('hpNum'), airSay = $('airSay');
  let airKey = '', potKey = '', airEvents = A ? A.events : 0, wasLow = false, blackouts = A ? A.blackouts : 0;
  function drawAir() {
    if (!A) return;
    const t = A.tank / A.capacity, h = A.health / A.maxHealth, state = A.filling ? 'fill' : A.near ? 'full' : !A.foul ? 'clean' : A.tank <= 0 ? 'out' : t < 0.25 ? 'low' : 'foul';
    const key = `${Math.round(t * 250)}|${Math.round(h * 250)}|${Math.ceil(A.tank)}|${A.capacity}|${state}`;
    if (key !== airKey) {
      airKey = key; o2Fill.style.width = t * 100 + '%'; hpFill.style.width = h * 100 + '%'; o2Num.textContent = `${Math.ceil(A.tank)} / ${A.capacity}`; hpNum.textContent = Math.ceil(A.health);
      airEl.className = 'panel ' + state; hurtEl.style.opacity = Math.min(1, (1 - h) * 0.9 + (state === 'out' ? 0.2 : 0)).toFixed(2);
      const mist = state === 'clean' ? 0 : Math.min(1, Math.max(0, (0.6 - t) / 0.6));      // from 60% of a tank down: the visor mists over
      visorEl.style.opacity = Math.pow(mist, 0.7).toFixed(2); visorEl.style.setProperty('--clear', (62 - 24 * mist).toFixed(1) + '%');
      lowEl.className = state === 'low' || state === 'out' ? state : '';
    }
    if (A.blackouts !== blackouts) { blackouts = A.blackouts; if (economy.message) api.note(economy.message, 7); }      // over the low-oxygen warning
  }
  function drawGate() {
    if (T) {                               // the lift
      const g = atGate(), key = g ? g.to + '|' + g.open : ''; if (key === gateKey) return;
      gateKey = key; gateEl.classList.toggle('hidden', !g); gateEl.classList.toggle('shut', !!g && !g.open);
      if (g) gateEl.innerHTML = (g.open ? `<kbd>G</kbd> — ride the lift down to ${LEVELS[g.to].name}` : level.gate.sealed ? 'The floor below is not built yet' : 'The lift opens once this floor is clean')
        + (g.back ? `<small><kbd>B</kbd> — ride back up to ${LEVELS[g.back].name}</small>` : '');
      return;
    }
    if (level.side) { const g = atGate(), key = g ? 'out' : ''; if (key === gateKey) return; gateKey = key; gateEl.classList.toggle('hidden', !g); if (g) gateEl.innerHTML = '<kbd>G</kbd> — leave the building'; return; }
    const g = atGate(), key = g ? g.to + '|' + g.open : '', way = (to, k) => `<kbd>${k}</kbd> — walk ${to < LEVEL ? 'back' : 'on'} to ${LEVELS[to].name}`;
    if (key === gateKey) return;
    gateKey = key; gateEl.classList.toggle('hidden', !g); gateEl.classList.toggle('shut', !!g && !g.open);
    if (g) gateEl.innerHTML = (g.open ? way(g.to, 'G') : g.back ? `The way to ${LEVELS[g.to].name} opens once this place is restored` : 'The gate opens once this clearing is restored') + (g.back ? `<small>${way(g.back, 'B')}</small>` : '');
  }
  // What the player should read right now: why a plant can't go here, then the game's own notes, then what was just refused.
  function drawToast() {
    const ghost = view.ghost, said = performance.now() < noteUntil ? note : economy.message;
    const msg = ghost ? ghost.why || (ghost.kind === BURROW ? 'let go to dig a burrow here' : 'let go to plant here') : said;
    toastEl.classList.toggle('on', !!msg); toastEl.classList.toggle('no', !!ghost && !ghost.ok);
    if (msg) toastEl.textContent = msg[0].toUpperCase() + msg.slice(1);
  }
  const next = level.gate.needsWon && LEVELS[level.gate.to] ? LEVELS[level.gate.to].name : '';
  const api = {
    update({ fps, phys, quality }) {     // strings
      stFps.textContent = fps; stPhys.textContent = phys; stQuality.textContent = quality;
      const pct = economy.restoration / GOAL * 100;
      stLive.textContent = economy.live + view.vac.load; stBin.textContent = (pct < 10 ? pct.toFixed(1) : Math.floor(pct)) + '%'; barFill.style.width = pct + '%';
      stRate.textContent = `plants: +${economy.rate.toFixed(1)} / s`; stGoal.textContent = `${whole(economy.restoration)} of ${whole(GOAL)}`;
      stCoins.textContent = economy.scrap; stOrganic.textContent = economy.organic; if (T) stOxygen.textContent = whole(Math.floor(economy.oxygen)); stRound.textContent = economy.round; drawShops(); drawTool(); drawFuel(); drawGate(); drawUse(); drawRooms(); drawToast();
      const b = economy.won && economy.wonFor < BANNER_FOR ? 'won' : economy.won ? '' : economy.cleared ? (B ? economy.pots < economy.potCount ? 'pots' : 'growing' : 'cleared') : '';
      if (b !== bannerKey) {
        bannerKey = b; bannerEl.classList.toggle('hidden', !b);
        bannerEl.innerHTML = b === 'pots' ? '<b>Every room is swept.</b><br>Plant the empty pots to clear the last of the fumes.' : b === 'growing' ? '<b>Every pot is planted.</b><br>The air clears as the plants grow.'
          : b === 'won' && T ? `<b>${level.name} is clean.</b><br>` + (next ? `The lift in the middle is open: <kbd>G</kbd> beside it rides down to ${next}.` : 'That is as far down as the pyramid goes, for now.')
            + (T === 1 ? '<br>And the collector is yours to carry: <kbd>E</kbd> beside it picks it up.' : '')
          : b === 'won' && B ? `<b>${level.name} is clean.</b><br>Every room swept, every pot in leaf. You can take the suit off.`
          : b === 'won' ? `<b>${level.name} is restored.</b><br>${next ? `The gate is open. ${next} lies beyond it.` : 'Every plant you set is home now.'}`
          : '<b>All swept up!</b><br>Press <kbd>Enter</kbd> and a bigger mess blows in. You keep your tools and plants.';
      }
    },
    note(text, seconds = 3) { note = text; noteUntil = performance.now() + seconds * 1000; drawToast(); },      // '' takes it away
    drawFuel, drawUse, drawAir,
    menu(show) { menuEl.classList.toggle('hidden', !show); hintEl.classList.toggle('hidden', show); if (show) drawShops(); },       // input.js decides when
    onMenuClose: null,                   // set by main: the menu's own way out was clicked
    drawToast,                           // on its own, for every frame while something is being placed
    hideAll() { for (const id of ['cross', 'shop', 'garden', 'banner', 'start', 'top', 'toast', 'dev', 'gate', 'tool', 'fuel', 'rooms', 'menu', 'use', 'airbox', 'potChip', 'sweptChip', 'hurt', 'visor', 'lowair', 'reset']) $(id).style.display = 'none'; },
    hideStart() { $('start').classList.add('hidden'); },
  };
  if (B && (B.of > 1 || T)) roomsEl.classList.remove('hidden');
  menuEl.addEventListener('click', e => { if ((e.target === menuEl || e.target.closest('#menuBack')) && api.onMenuClose) api.onMenuClose(); });
  hintEl.addEventListener('click', () => { if (api.onMenuOpen) api.onMenuOpen(); });
  return api;
}
