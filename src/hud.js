// Restoration meter, purse, the two shops (tools for scrap, plants for organic matter), tool in hand, prompts, toast and banner.
import { UPGRADES, PLANTS, GOAL, lvl, cost, buy, buyBlower, blowerShop, plant, plantCost, economy, atGate, view,
  BURROW, BURROW_ITEM, burrowShop, burrowCost, helperShop, buyHelper, helperCount, dig, VAC, vacShop, buyVac, jetShop, buyJet } from './sim.js';
import { TOOL } from './layout.js';
import { LEVELS, LEVEL, level } from './levels.js';

const $ = id => document.getElementById(id), whole = n => Math.floor(n).toLocaleString('en');
const BANNER_FOR = 14;                     // seconds the "restored" banner stays
const KEY = { blower: '0', blowPower: '−', blowReach: '=', vac: ';', vacCap: ',', vacPull: '.', vacReach: '/', jet: 'J', jetFuel: 'K', jetThrust: 'L', burrow: '[', nosing: ']', paws: '\\', roam: "'" };      // see input.js
export function initHud({ continuing = false } = {}) {
  const shopEl = $('shop'), gardenEl = $('garden'), bannerEl = $('banner'), toastEl = $('toast'), gateEl = $('gate'), toolEl = $('tool'), fuelEl = $('fuel'), fuelFill = $('fuelFill'), fuelUp = $('fuelUp');
  const stFps = $('stFps'), stPhys = $('stPhys'), stQuality = $('stQuality'), stLive = $('stLive'), stBin = $('stBin'), stCoins = $('stCoins'), stOrganic = $('stOrganic');
  const stRound = $('stRound'), stRate = $('stRate'), stGoal = $('stGoal'), barFill = $('barFill');
  if (/[?&]dev\b/.test(location.search)) document.body.classList.add('dev');
  $('levelName').textContent = level.name; $('levelNo').textContent = `${LEVEL}/${Object.keys(LEVELS).length}`;
  if (continuing) $('go').textContent = 'Click to continue';
  let shopKey = '', gardenKey = '', bannerKey = '', gateKey = '', toolKey = '', note = '', noteUntil = 0;
  const row = (i, key, name, tag, what, c, can, kind) =>
    `<div class="row${can ? ' can' : ''}" data-i="${i}"><kbd>${key}</kbd><span class="n">${name} <i>${tag}</i><small>${what}</small></span><span class="c"><span class="dot ${kind}"></span>${c}</span></div>`;
  function drawShops() {
    const extra = [...blowerShop(), ...vacShop(), ...jetShop()];
    let key = economy.scrap + '|' + UPGRADES.concat(extra).map(u => u.id + lvl[u.id]).join();
    if (key !== shopKey) {
      shopKey = key;
      shopEl.innerHTML = '<h3><span>Tools</span><span>costs scrap</span></h3>' + UPGRADES.map((u, i) => row(i, i + 1, u.name, 'Lv ' + (lvl[u.id] + 1), u.what, cost(u), economy.scrap >= cost(u), 'scrap')).join('')
        + extra.map(u => row(u.id, KEY[u.id], u.name, u.max ? 'new' : 'Lv ' + (lvl[u.id] + 1), u.what, cost(u), economy.scrap >= cost(u), 'scrap')).join('');
    }
    const burrows = burrowShop(), full = helperCount() >= BURROW_ITEM.max, skills = helperShop();
    key = economy.organic + '|' + economy.planted.join() + '|' + burrows + helperCount() + skills.map(u => lvl[u.id]).join();
    if (key !== gardenKey) {
      gardenKey = key;
      gardenEl.innerHTML = '<h3><span>Plant</span><span>costs organic matter</span></h3>' + PLANTS.map((p, k) => row(k, k + 7, p.name, '× ' + economy.planted[k], p.what, plantCost(k), economy.organic >= plantCost(k), 'organic')).join('')
        + (burrows ? row('burrow', KEY.burrow, BURROW_ITEM.name, `${helperCount()}/${BURROW_ITEM.max}`, BURROW_ITEM.what, full ? 'full' : burrowCost(), !full && economy.organic >= burrowCost(), full ? 'none' : 'organic') : '')
        + skills.map(u => row(u.id, KEY[u.id], u.name, 'Lv ' + (lvl[u.id] + 1), u.what, cost(u), economy.organic >= cost(u), 'organic')).join('');
    }
  }
  shopEl.addEventListener('click', e => { const r = e.target.closest('.row'); if (r) UPGRADES[r.dataset.i] ? buy(+r.dataset.i) : buyBlower(r.dataset.i) || buyVac(r.dataset.i) || buyJet(r.dataset.i); });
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
  function drawGate() {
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
  const next = level.gate.needsWon ? LEVELS[level.gate.to].name : '';
  return {
    update({ fps, phys, quality }) {     // strings
      stFps.textContent = fps; stPhys.textContent = phys; stQuality.textContent = quality;
      const pct = economy.restoration / GOAL * 100;
      stLive.textContent = economy.live + view.vac.load; stBin.textContent = (pct < 10 ? pct.toFixed(1) : Math.floor(pct)) + '%'; barFill.style.width = pct + '%';
      stRate.textContent = `plants: +${economy.rate.toFixed(1)} / s`; stGoal.textContent = `${whole(economy.restoration)} of ${whole(GOAL)}`;
      stCoins.textContent = economy.scrap; stOrganic.textContent = economy.organic; stRound.textContent = economy.round; drawShops(); drawTool(); drawFuel(); drawGate(); drawToast();
      const b = economy.won && economy.wonFor < BANNER_FOR ? 'won' : economy.cleared ? 'cleared' : '';
      if (b !== bannerKey) {
        bannerKey = b; bannerEl.classList.toggle('hidden', !b);
        bannerEl.innerHTML = b === 'won' ? `<b>${level.name} is restored.</b><br>${next ? `The gate is open. ${next} lies beyond it.` : 'Every plant you set is home now.'}`
          : '<b>All swept up!</b><br>Press <kbd>Enter</kbd> and a bigger mess blows in. You keep your tools and plants.';
      }
    },
    note(text, seconds = 3) { note = text; noteUntil = performance.now() + seconds * 1000; drawToast(); },      // '' takes it away
    drawFuel,
    drawToast,                           // on its own, for every frame while something is being placed
    hideAll() { for (const id of ['cross', 'shop', 'garden', 'banner', 'start', 'top', 'toast', 'dev', 'gate', 'tool', 'fuel']) $(id).style.display = 'none'; },
    hideStart() { $('start').classList.add('hidden'); },
  };
}
