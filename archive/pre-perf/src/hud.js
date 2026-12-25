// Restoration meter, purse, the two shops (tools for scrap, plants for organic matter), toast and banner.
import { UPGRADES, PLANTS, GOAL, lvl, cost, buy, plant, plantCost, economy } from './sim.js';

const $ = id => document.getElementById(id);
export function initHud() {
  const shopEl = $('shop'), gardenEl = $('garden'), bannerEl = $('banner'), toastEl = $('toast');
  const stFps = $('stFps'), stPhys = $('stPhys'), stLive = $('stLive'), stBin = $('stBin'), stCoins = $('stCoins'), stOrganic = $('stOrganic');
  const stRound = $('stRound'), stRate = $('stRate'), barFill = $('barFill');
  if (/[?&]dev\b/.test(location.search)) document.body.classList.add('dev');
  let shopKey = '', gardenKey = '', bannerKey = '';
  const row = (i, key, name, tag, what, c, can, kind) =>
    `<div class="row${can ? ' can' : ''}" data-i="${i}"><kbd>${key}</kbd><span class="n">${name} <i>${tag}</i><small>${what}</small></span><span class="c"><span class="dot ${kind}"></span>${c}</span></div>`;
  function drawShops() {
    let key = economy.scrap + '|' + UPGRADES.map(u => lvl[u.id]).join();
    if (key !== shopKey) {
      shopKey = key;
      shopEl.innerHTML = '<h3><span>Tools</span><span>costs scrap</span></h3>' + UPGRADES.map((u, i) => row(i, i + 1, u.name, 'Lv ' + (lvl[u.id] + 1), u.what, cost(u), economy.scrap >= cost(u), 'scrap')).join('');
    }
    key = economy.organic + '|' + economy.planted.join();
    if (key !== gardenKey) {
      gardenKey = key;
      gardenEl.innerHTML = '<h3><span>Plant</span><span>costs organic matter</span></h3>' + PLANTS.map((p, k) => row(k, k + 7, p.name, '× ' + economy.planted[k], p.what, plantCost(k), economy.organic >= plantCost(k), 'organic')).join('');
    }
  }
  shopEl.addEventListener('click', e => { const r = e.target.closest('.row'); if (r) buy(+r.dataset.i); });
  gardenEl.addEventListener('click', e => { const r = e.target.closest('.row'); if (r) plant(+r.dataset.i); });
  return {
    update({ fps, phys }) {              // strings
      stFps.textContent = fps; stPhys.textContent = phys;
      const pct = economy.restoration / GOAL * 100;
      stLive.textContent = economy.live; stBin.textContent = (pct < 10 ? pct.toFixed(1) : Math.floor(pct)) + '%'; barFill.style.width = pct + '%';
      stRate.textContent = `plants: +${economy.rate.toFixed(1)} / s`;
      stCoins.textContent = economy.scrap; stOrganic.textContent = economy.organic; stRound.textContent = economy.round; drawShops();
      const msg = economy.message; toastEl.classList.toggle('on', !!msg); if (msg) toastEl.textContent = msg[0].toUpperCase() + msg.slice(1);
      const b = economy.won ? 'won' : economy.cleared ? 'cleared' : '';
      if (b !== bannerKey) {
        bannerKey = b; bannerEl.classList.toggle('hidden', !b);
        bannerEl.innerHTML = b === 'won' ? '<b>The clearing is restored.</b><br>Every plant you set is home now.'
          : '<b>All swept up!</b><br>Press <kbd>Enter</kbd> and a bigger mess blows in. You keep your tools and plants.';
      }
    },
    hideAll() { for (const id of ['cross', 'shop', 'garden', 'banner', 'start', 'top', 'toast', 'dev']) $(id).style.display = 'none'; },
    hideStart() { $('start').classList.add('hidden'); },
  };
}
