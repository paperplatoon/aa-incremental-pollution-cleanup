// Restoration meter, purse, the two shops (tools for scrap, plants for organic matter), tool in hand, prompts, toast and banner.
import { PLANTS, GOAL, lvl, cost, plant, plantCost, economy, atGate, view,
  BURROW, BURROW_ITEM, burrowShop, burrowCost, helperShop, buyHelper, helperCount, dig, VAC, POT, potCost, catalogue, buyItem, stationMenu, stationBuy, tryLocker } from './sim.js';
import { TOOL } from './layout.js';
import { LEVELS, LEVEL, level } from './levels.js';
import { LORE } from './lore.js';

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
    for (const id of ['airbox', 'bankChip', 'uraniumChip']) $(id).classList.remove('hidden');
    rows = [...common, [keys('E') + ' or click', 'open a station, a locker or a notice board'], [keys('F') + ' or right click', 'pulse, once it is built'], [keys('Q') + ' held', 'gust, once it is built'], [keys('C'), 'black hole, once it is built'], ['Click', 'open a vent'], [keys('G') + ' ' + keys('B'), 'ride the lift down, or back up'], ...tail];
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
    const C = view.collector, S = B && B.slits, at = T && !stationOpen ? B.station : -1, key = at >= 0 ? 'station' + at : C.movable && C.carried ? (C.place.ok ? 'place' : 'noroom') : C.movable && C.near ? 'pick' : S && S.n && S.near >= 0 ? 'slit' + S.cost : '';
    if (key === useKey) return;
    useKey = key; useEl.classList.toggle('hidden', !key); useEl.classList.toggle('shut', key === 'noroom');
    if (key) useEl.innerHTML = at >= 0 ? `<kbd>E</kbd> ${stationMenu(at).title}` : key.startsWith('slit') ? (S.cost ? `<b>Click</b> · <span class="dot scrap"></span> ${S.cost}` : '<b>Click</b> · free') : key === 'pick' ? '<kbd>E</kbd> — pick up the collector' : key === 'place' ? '<kbd>E</kbd> — set the collector down here' : 'No room for the collector here';
  }
  // The pyramid: an upgrade station's menu. One card per thing: a picture, its name, what it does in a line, a pip per level, the price.
  const svg = d => `<svg viewBox="0 0 48 48">${d}</svg>`, stationEl = $('station'), stItems = $('stItems'), stTabs = $('stTabs');
  const UP = {
    width: ['Sweeps a wider path', svg('<path d="M10 13h28M16 7l-6 6 6 6M32 7l6 6-6 6"/><rect x="8" y="26" width="32" height="7" rx="2"/><path d="M12 33v8M18 33v8M24 33v8M30 33v8M36 33v8"/>')],
    cap: ['Pushes more at once', svg('<rect x="10" y="9" width="28" height="9" rx="2"/><path d="M14 18v21M20.5 18v21M27.5 18v21M34 18v21" stroke-width="4.5"/>')],
    flick: ['Flicks litter further', svg('<path d="M8 36q10-24 30-17M38 19l-9-3M38 19l-5 8"/><circle cx="15" cy="40" r="2.5"/><circle cx="27" cy="38" r="2.5"/>')],
    walk: ['Walk faster', svg('<path d="M17 7v20l-5 6v6h27v-4q0-6-11-7V7z"/><path d="M12 33h14"/>')],
    tank: ['Holds 10 more oxygen', svg('<rect x="9" y="14" width="17" height="27" rx="8"/><path d="M17.5 14V8M12 8h11M32 24h10M37 19v10"/>')],
    saver: ['Drains 7% slower', svg('<path d="M24 6c8 10 12 16 12 22a12 12 0 0 1-24 0c0-6 4-12 12-22z"/><path d="M19 27l5 5 5-5"/>')],
    pump: ['Refills faster', svg('<path d="M12 24l12-12 12 12M12 38l12-12 12 12"/>')],
    pulse: ['A blast that throws litter away from you', svg('<circle cx="24" cy="24" r="4"/><circle cx="24" cy="24" r="11"/><path d="M24 4v5M24 39v5M4 24h5M39 24h5M10 10l3.5 3.5M34.5 34.5L38 38M38 10l-3.5 3.5M13.5 34.5L10 38"/>')],
    pulseRange: ['Reaches further', svg('<circle cx="24" cy="24" r="5"/><circle cx="24" cy="24" r="17" stroke-dasharray="5 5"/><path d="M33 24h9M38 20l4 4-4 4"/>')],
    pulsePower: ['Throws litter further', svg('<path d="M27 5L12 27h10l-2 16 16-23H26z"/>')],
    pulseCharge: ['Ready again sooner', svg('<circle cx="24" cy="26" r="15"/><path d="M24 17v9l6 4M19 5h10"/>')],
    gust: ['A stream of air that blows litter ahead of you', svg('<path d="M7 25V15a2.5 2.5 0 0 1 5 0v-3a2.5 2.5 0 0 1 5 0v20q0 8-7 8t-7-9v-5a2 2 0 0 1 4 0M25 14q4.5-5 9 0t9 0M25 24q4.5-5 9 0t9 0M25 34q4.5-5 9 0t9 0"/>')],
    gustTime: ['Blows for longer', svg('<path d="M4 10q5-5 10 0t10 0 10 0M4 21q4-5 8 0t8 0M4 32q3.5-5 7 0t7 0"/><circle cx="33" cy="32" r="10.5"/><path d="M33 26v6l4 3"/>')],
    gustPower: ['Blows litter faster', svg('<path d="M4 15q5-6 10 0t10 0h18M35 8l7 7-7 7M4 34q5-6 10 0t10 0h18M35 27l7 7-7 7" stroke-width="4.5"/>')],
    gustReach: ['Reaches further', svg('<path d="M4 12q4.5-5 9 0t9 0M4 24h27M25 18l6 6-6 6M4 36q4.5-5 9 0t9 0"/><path d="M41 6v36" stroke-dasharray="5 5"/>')],
    gustCharge: ['Refills sooner', svg('<circle cx="24" cy="26" r="15"/><path d="M19 5h10M15.5 22q4-4 8.5 0t8.5 0M15.5 31q4-4 8.5 0t8.5 0"/>')],
    hole: ['A hole you toss ahead that swallows litter', svg('<circle cx="24" cy="24" r="6" fill="currentColor"/><path d="M24 7a17 17 0 0 1 17 17M24 41A17 17 0 0 1 7 24M35 24a11 11 0 0 1-11 11M13 24a11 11 0 0 1 11-11"/>')],
    holeSize: ['A wider hole that pulls from further away', svg('<circle cx="24" cy="24" r="8" fill="currentColor"/><circle cx="24" cy="24" r="17" stroke-dasharray="5 5"/><path d="M37 11l6-6M43 10V5h-5M11 37l-6 6M5 38v5h5"/>')],
    holeCharge: ['Ready again sooner', svg('<circle cx="24" cy="26" r="15"/><path d="M19 5h10"/><circle cx="24" cy="26" r="3.5" fill="currentColor"/><path d="M24 18a8 8 0 0 1 8 8M24 34a8 8 0 0 1-8-8"/>')],
    ventWidth: ['Every vent opens wider', svg('<path d="M4 41h40M15 41V25h18v16"/><path d="M19 30v6M24 30v6M29 30v6" stroke-width="2"/><path d="M11 33H3M6.5 29.5L3 33l3.5 3.5M37 33h8M41.5 29.5L45 33l-3.5 3.5"/><path d="M4 16h40" stroke-dasharray="3 5"/>')],
    ventReach: ['Vents pull litter in from further away', svg('<path d="M4 42h12M32 42h12M16 42v-5h16v5"/><path d="M12 37a12 12 0 0 1 24 0"/><path d="M4 37a20 20 0 0 1 40 0" stroke-dasharray="4 5"/><path d="M24 8v14M19.5 17.5L24 22l4.5-4.5"/>')],
    ivy: ['Eats soot, leaves the paper', svg('<path d="M12 44c2-12 6-20 12-24s10-8 12-16"/><path d="M22 22c-8 1-12-3-13-9 7-1 12 2 13 9zM27 18c7 3 12 1 15-5-6-3-12-1-15 5zM15 33c-6 0-9-3-10-8 6 0 9 3 10 8zM19 29c6 4 11 3 15-1-5-4-10-4-15 1z"/>')],
    pot: ['Makes oxygen that clears the smog', svg('<path d="M14 30h20l-3 12H17zM24 30V16M24 22c-8 0-10-5-10-9 7 0 10 3 10 9zM24 18c0-6 3-9 10-9 0 5-3 9-10 9z"/>')],
  };
  let stationOpen = false, stationAt = -1, stationKey = '', tab = 'broom';      // tab: the one in front, of a station that has them (the workbench)
  const onTab = M => (M.tabs ? M.items.filter(i => i.tab === tab) : M.items || []);      // the cards that can be seen, in the order of the digits
  function setTab(id) { if (id === tab) return; tab = id; drawStation(); }
  const card = stationEl.firstElementChild, show = (id, on) => { $(id).style.display = on ? '' : 'none'; }, esc = s => String(s).replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`), again = cls => { card.classList.remove(cls); void card.offsetWidth; card.classList.add(cls); };      // again: play that animation from its start
  // A notice board: the plant's card, and in a line under it how the ivy is doing.
  const IVY_SAYS = { bare: '', dormant: 'Needs clean air to grow', growing: 'Growing…', clear: 'The note is clear' };
  function drawBoard(M, mark) {
    const i = M.items[0], key = JSON.stringify([M.state, i.can, M.organic]);
    if (key !== stationKey || mark) {
      stationKey = key; card.className = 'card board'; $('stTitle').textContent = M.title; $('stOrg').textContent = whole(M.organic); show('stScBox', false); show('stOrgBox', true); show('stUrBox', false);
      stItems.innerHTML = `<button class="up${i.can ? ' can' : ''}${i.maxed ? ' max' : ''}${mark ? ' ' + mark[1] : ''}" data-id="ivy"><span class="art">${UP.ivy[1]}</span><b>${i.name}</b><small>${UP.ivy[0]}</small><span class="price">${i.maxed ? 'Planted' : `<i class="dot organic"></i>${whole(i.organic)}`}</span></button>`
        + `<div class="says ${M.state}"><span class="grow"><i></i></span>${IVY_SAYS[M.state]}</div>`;
    }
    stItems.querySelector('.grow i').style.width = M.growth * 100 + '%';
  }
  // A locker: a keypad of three digits until it opens, and from then on the document in it.
  let digits = [0, 0, 0], at = 0, fresh = false;      // what the wheels show; the one a typed digit goes to (3: all are typed); the locker opened just now
  function drawLocker(M) {
    if (stationKey && !M.open) JSON.parse(stationKey)[1].forEach((d, k) => { if (d !== digits[k]) window.dispatchEvent(new CustomEvent('sound', { detail: { type: 'wheel-tick', kind: k } })); });      // the wheels that turned
    const key = JSON.stringify([M.open, digits, at, fresh]); if (key === stationKey) return; stationKey = key;
    card.className = 'card locker' + (M.open ? ' doc' : '') + (fresh ? ' fresh' : ''); $('stTitle').textContent = M.title; for (const id of ['stScBox', 'stOrgBox', 'stUrBox']) show(id, false);
    if (M.open) { const D = M.doc, gifts = Object.entries(D.reward);
      stItems.innerHTML = `<article class="paper"><h4>${esc(D.owner)}</h4><h3>${esc(D.title)}</h3><p>${esc(D.text)}</p></article>`
        + (fresh && gifts.length ? `<div class="gifts">${gifts.map(([k, n]) => `<span><i class="dot ${k}"></i>+${n} ${k === 'organic' ? 'organic matter' : k}</span>`).join('')}</div>` : '');
      return; }
    stItems.innerHTML = `<div class="wheels">${digits.map((d, k) => `<div class="wheel${k === at ? ' on' : ''}"><b>${d}</b><button data-turn="${k},1" title="Up"></button><button data-turn="${k},-1" title="Down"></button></div>`).join('')}</div><button class="try">Open</button>`;
  }
  const turnWheel = (k, by) => { digits[k] = (digits[k] + by + 10) % 10; at = k; drawStation(); };
  function tryCode() {
    if (tryLocker(stationAt, digits.join(''))) { fresh = true; drawStation(); return; }
    at = 0; drawStation(); again('wrong'); window.dispatchEvent(new CustomEvent('sound', { detail: { type: 'locker-wrong' } }));
  }
  // A key while the menu is open; true when it was for the tabs or for a locker's keypad.
  function stationType(code) {
    const M = stationOpen && stationMenu(stationAt); if (!M) return false;
    if (M.tabs) {
      const n = M.tabs.length, k = M.tabs.findIndex(t => t.id === tab), to = code === 'Tab' ? (k + 1) % n : code === 'ArrowLeft' ? Math.max(0, k - 1) : code === 'ArrowRight' ? Math.min(n - 1, k + 1) : -1;
      if (to < 0) return false; setTab(M.tabs[to].id); return true;
    }
    if (!M.locked) return false;
    const d = /^(?:Digit|Numpad)(\d)$/.exec(code);
    if (d) { if (at > 2) at = 0; digits[at++] = +d[1]; drawStation(); return true; }
    if (code === 'Backspace') { at = Math.max(0, at - 1); digits[at] = 0; drawStation(); return true; }
    if (code === 'Enter' || code === 'NumpadEnter') { tryCode(); return true; }
    return false;
  }
  function drawCard(mark) {
    const M = stationOpen && stationMenu(stationAt); if (!M) return;
    stTabs.style.display = M.tabs ? '' : 'none';
    if (M.kind === 'locker') return drawLocker(M); if (M.kind === 'board') return drawBoard(M, mark);
    show('stScBox', true);
    const key = (M.tabs ? tab : '') + JSON.stringify(M); if (key === stationKey && !mark) return; stationKey = key;
    if (M.tabs) stTabs.innerHTML = M.tabs.map(t => `<button data-tab="${t.id}"${t.id === tab ? ' class="on"' : ''}>${t.name}${M.items.some(i => i.tab === t.id && i.can) ? `<i class="dot ${t.id === 'abilities' ? 'uranium' : 'scrap'}"></i>` : ''}</button>`).join('');
    // The abilities: a row for each; one row while there is only the choice between them. `tall`: they take several rows, so every tab hangs from the same height (--rows: by how many) and the pills stay under the mouse.
    const items = onTab(M), powers = M.items.filter(i => i.tab === 'abilities' && M.tabs), of = [...new Set(powers.map(i => i.of))], tall = powers.length > of.length, lines = tall && tab === 'abilities' ? of.map(a => items.filter(i => i.of === a)) : [];
    card.className = 'card ' + M.kind + (tall ? ' tall' : '') + (lines.length ? ' lines' : ''); card.style.setProperty('--rows', of.length); $('stTitle').textContent = M.title; $('stScrap').textContent = whole(M.scrap); $('stOrg').textContent = whole(M.organic); $('stOrgBox').style.display = M.kind === 'plants' ? '' : 'none'; $('stUr').textContent = whole(M.uranium); $('stUrBox').style.display = M.items.some(i => i.uranium) ? '' : 'none';
    const cardOf = i => `<button class="up${i.uranium ? ' rare' : ''}${i.can ? ' can' : ''}${i.maxed ? ' max' : ''}${mark && mark[0] === i.id ? ' ' + mark[1] : ''}" data-id="${i.id}"><span class="art">${UP[i.id][1]}</span><b>${i.name}</b><small>${UP[i.id][0]}</small>`
      + `<span class="pips">${Array.from({ length: i.max }, (_, k) => `<i${k < i.level ? ' class="on"' : ''}></i>`).join('')}</span><span class="lv">${i.level} / ${i.max}</span>`
      + `<span class="price">${i.maxed ? 'Complete' : i.uranium ? `<i class="dot uranium"></i>${whole(i.uranium)}` : `<i class="dot scrap"></i>${whole(i.cost)}${i.organic ? `<i class="dot organic"></i>${whole(i.organic)}` : ''}`}</span></button>`;
    stItems.innerHTML = lines.length ? lines.map(l => `<div class="line">${l.map(cardOf).join('')}</div>`).join('') : items.map(cardOf).join('');
  }
  // Draws the open menu, and fits it to the window: where the window is too small for it (a low laptop screen, the abilities' two rows)
  // the card is shown whole and smaller, not cut off and scrolled.
  let fitted = '';
  function drawStation(mark) {
    const was = stationKey; drawCard(mark);
    const now = stationOpen ? `${innerWidth}x${innerHeight}` : ''; if (!now || stationKey === was && !mark && now === fitted) { if (!now) fitted = ''; return; }
    fitted = now;
    const c = card.style; c.transform = c.alignSelf = c.marginTop = ''; c.maxWidth = c.maxHeight = 'none'; c.flexShrink = '0';      // at its own size
    const k = Math.min((innerWidth - 24) / card.offsetWidth, (innerHeight - 24) / card.offsetHeight);
    if (k < 1) { c.transform = `scale(${k.toFixed(4)})`; c.alignSelf = 'center'; c.marginTop = '0'; return; }
    c.maxWidth = c.maxHeight = c.flexShrink = '';
    if (card.getBoundingClientRect().bottom > innerHeight - 12) { c.alignSelf = 'center'; c.marginTop = '0'; }      // it fits, but not hung from where the style sheet hangs it
  }
  window.addEventListener('resize', () => drawStation());
  const buyHere = id => { if (id) drawStation([id, stationBuy(stationAt, id) ? 'pop' : 'no']); };
  stItems.addEventListener('click', e => { const b = e.target.closest('.up'), t = e.target.closest('[data-turn]'); if (b) buyHere(b.dataset.id); else if (t) turnWheel(...t.dataset.turn.split(',').map(Number)); else if (e.target.closest('.try')) tryCode(); });
  stTabs.addEventListener('click', e => { const b = e.target.closest('[data-tab]'); if (b) setTab(b.dataset.tab); });
  stationEl.addEventListener('click', e => { if (e.target === stationEl && api.onMenuClose) api.onMenuClose(); });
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
      if (B.events !== roomEvents) { roomEvents = B.events; api.note('Room swept clean: +100 scrap', 3); }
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
  // The gust's charge: a bar that empties while it blows. Every frame, like the jetpack's tank.
  const gustEl = $('gust'), gustFill = $('gustFill'), GUST_PX = 64; let gustKey = '';
  function drawGust() {
    const G = economy.gust, px = Math.round(G.charge * GUST_PX), key = G.owned ? `${px}|${G.ready}|${G.on}` : '';
    if (key === gustKey) return;
    gustKey = key; gustEl.classList.toggle('hidden', !key); if (!key) return;
    gustFill.style.width = px + 'px'; gustEl.classList.toggle('ready', G.ready); gustEl.classList.toggle('on', G.on);
  }
  let airKey = '', potKey = '', airEvents = A ? A.events : 0, wasLow = false, blackouts = A ? A.blackouts : 0;
  function drawAir() {
    if (!A) return;
    drawGust(); drawHole();
    const t = A.tank / A.capacity, h = A.health / A.maxHealth, state = A.filling ? 'fill' : A.near ? 'full' : !A.foul ? 'clean' : A.tank <= 0 ? 'out' : t < 0.25 ? 'low' : 'foul';
    const key = `${Math.round(t * 250)}|${Math.round(h * 250)}|${Math.ceil(A.tank)}|${A.capacity}|${state}`;
    if (key !== airKey) {
      airKey = key; o2Fill.style.width = t * 100 + '%'; hpFill.style.width = h * 100 + '%'; o2Num.textContent = `${Math.ceil(A.tank)} / ${A.capacity}`; hpNum.textContent = Math.ceil(A.health);
      airEl.className = 'panel ' + state; hurtEl.style.opacity = Math.min(1, (1 - h) * 0.9 + (state === 'out' ? 0.2 : 0)).toFixed(2);
      const mist = state === 'clean' ? 0 : Math.min(1, Math.max(0, (0.6 - t) / 0.6));      // from 60% of a tank down: the visor mists over
      visorEl.style.opacity = Math.pow(mist, 0.7).toFixed(2); visorEl.style.setProperty('--clear', (62 - 24 * mist).toFixed(1) + '%');
      lowEl.className = state === 'low' || state === 'out' ? state : '';
    }
    if (A.blackouts > blackouts) {        // the screen goes black at once and clears slowly: waking up at the unit, not a jump
      const el = $('blackout'), lost = /(\d+) scrap/.exec(economy.message || '');
      el.innerHTML = `You ran out of oxygen<small>You came round at the oxygen unit${lost ? `, ${lost[1]} scrap lighter` : ''}</small>`;
      if (stationOpen && api.onMenuClose) api.onMenuClose();       // whatever was being read is out of reach now
      el.classList.add('on'); void el.offsetWidth; requestAnimationFrame(() => requestAnimationFrame(() => el.classList.remove('on')));
    }
    blackouts = A.blackouts;
  }
  function drawGate() {
    if (T) {                               // the lift
      const g = atGate(), key = g ? g.to + '|' + g.open : ''; if (key === gateKey) return;
      gateKey = key; gateEl.classList.toggle('hidden', !g); gateEl.classList.toggle('shut', !!g && !g.open);
      const show = g && (g.open || g.back); gateEl.classList.toggle('hidden', !show); gateEl.classList.remove('shut');       // a locked lift says nothing: its own board shows what it asks for
      if (show) gateEl.innerHTML = g.open ? '<kbd>G</kbd> ride the lift down' + (g.back ? '<small><kbd>B</kbd> ride back up</small>' : '') : '<kbd>B</kbd> ride back up';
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
  // The pause screen: every document found so far, each folded up under its title.
  let paperCount = 0;
  function drawPapers() {
    const ids = T ? economy.papers : []; if (ids.length === paperCount) return; paperCount = ids.length;
    $('papers').classList.toggle('none', !paperCount);
    $('paperList').innerHTML = LORE.filter(e => ids.includes(e.id)).map(e => `<details><summary>${esc(e.title)}</summary><article class="paper"><h4>${esc(e.owner)}</h4><p>${esc(e.text)}</p></article></details>`).join('');
  }
  const next = level.gate.needsWon && LEVELS[level.gate.to] ? LEVELS[level.gate.to].name : '';
  const pulseEl = $('pulse'); let pulseKey = -2;
  // The black hole's dial: a ring that fills as it recharges. It shakes its head when the key is pressed and nothing can be thrown. Every frame, like the gust's bar, so that it answers the key at once.
  const holeEl = $('hole'); let holeKey = -2, holeNo = economy.hole ? economy.hole.refused : 0;
  function drawHole() {
    const K = economy.hole, key = K.owned ? Math.round(K.ready * 100) : -1;
    if (key !== holeKey) { holeKey = key; holeEl.classList.toggle('hidden', key < 0); holeEl.classList.toggle('ready', key >= 100); holeEl.style.setProperty('--p', K.ready.toFixed(2)); }
    if (K.refused !== holeNo) { holeNo = K.refused; holeEl.classList.remove('no'); void holeEl.offsetWidth; holeEl.classList.add('no'); }
  }
  let liftWas = economy.won;              // the pyramid: one word when the lift unlocks, and none before
  const api = {
    update({ fps, phys, quality }) {     // strings
      stFps.textContent = fps; stPhys.textContent = phys; stQuality.textContent = quality;
      const pct = economy.restoration / GOAL * 100;
      stLive.textContent = economy.live + view.vac.load; stBin.textContent = (pct < 10 ? pct.toFixed(1) : Math.floor(pct)) + '%'; barFill.style.width = pct + '%';
      stRate.textContent = `plants: +${economy.rate.toFixed(1)} / s`; stGoal.textContent = `${whole(economy.restoration)} of ${whole(GOAL)}`;
      if (T && economy.won && !liftWas && !level.gate.sealed) api.note('The lift is open: press G beside it to ride down', 7);
      liftWas = economy.won;
      if (T) { $('stUranium').textContent = economy.uranium; const P = economy.pulse, key = P.owned ? Math.round(P.ready * 100) : -1;
        if (key !== pulseKey) { pulseKey = key; pulseEl.classList.toggle('hidden', key < 0); pulseEl.classList.toggle('ready', key >= 100); pulseEl.style.setProperty('--p', P.ready.toFixed(2)); } }
      stCoins.textContent = economy.scrap; stOrganic.textContent = economy.organic; if (T) stOxygen.textContent = whole(Math.floor(economy.oxygen)); stRound.textContent = economy.round; drawShops(); drawStation(); drawTool(); drawFuel(); if (T) drawGust(); drawGate(); drawUse(); drawRooms(); drawPapers(); drawToast();
      const b = economy.won && economy.wonFor < BANNER_FOR ? 'won' : economy.won ? '' : economy.cleared ? (B ? economy.pots < economy.potCount ? 'pots' : 'growing' : 'cleared') : '';
      if (b !== bannerKey) {
        bannerKey = b; bannerEl.classList.toggle('hidden', !b);
        bannerEl.innerHTML = b === 'pots' ? '<b>Every room is swept.</b><br>Plant the empty pots to clear the last of the fumes.' : b === 'growing' ? '<b>Every pot is planted.</b><br>The air clears as the plants grow.'
          : b === 'won' && T ? `<b>${level.name} is clean.</b><br>` + (next ? `The lift is open: <kbd>G</kbd> beside it rides down to ${next}.` : 'That is as far down as the pyramid goes, for now.')
          : b === 'won' && B ? `<b>${level.name} is clean.</b><br>Every room swept, every pot in leaf. You can take the suit off.`
          : b === 'won' ? `<b>${level.name} is restored.</b><br>${next ? `The gate is open. ${next} lies beyond it.` : 'Every plant you set is home now.'}`
          : '<b>All swept up!</b><br>Press <kbd>Enter</kbd> and a bigger mess blows in. You keep your tools and plants.';
      }
    },
    note(text, seconds = 3) { note = text; noteUntil = performance.now() + seconds * 1000; drawToast(); },      // '' takes it away
    drawFuel, drawUse, drawAir,
    menu(show) { menuEl.classList.toggle('hidden', !show); hintEl.classList.toggle('hidden', show); if (show) drawShops(); },       // input.js decides when
    station(show, which) { stationOpen = show; stationAt = which; stationKey = ''; digits = [0, 0, 0]; at = 0; fresh = false;
      const M = show && stationMenu(which); if (M && M.kind === 'locker' && !M.open && !M.locked) fresh = tryLocker(which);      // the player's own locker has no lock
      stationEl.classList.toggle('hidden', !show); drawStation(); drawUse(); },      // the pyramid: input.js decides when
    stationPick(i) { const M = stationOpen && stationMenu(stationAt), it = M && onTab(M)[i]; if (it) buyHere(it.id); },
    stationType, stationTab: setTab,
    onMenuClose: null,                   // set by main: the menu's own way out was clicked
    drawToast,                           // on its own, for every frame while something is being placed
    hideAll() { for (const id of ['cross', 'shop', 'garden', 'banner', 'start', 'top', 'toast', 'dev', 'gate', 'tool', 'fuel', 'rooms', 'menu', 'station', 'powers', 'use', 'airbox', 'potChip', 'sweptChip', 'blackout', 'hurt', 'visor', 'lowair', 'reset']) $(id).style.display = 'none'; },
    hideStart() { $('start').classList.add('hidden'); },
  };
  if (B && (B.of > 1 || T)) roomsEl.classList.remove('hidden');
  menuEl.addEventListener('click', e => { if ((e.target === menuEl || e.target.closest('#menuBack')) && api.onMenuClose) api.onMenuClose(); });
  hintEl.addEventListener('click', () => { if (api.onMenuOpen) api.onMenuOpen(); });
  return api;
}
