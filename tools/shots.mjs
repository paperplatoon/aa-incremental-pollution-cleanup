#!/usr/bin/env node
// Screenshot the game's poses in headless Chrome (real GPU). Usage:
//   node tools/shots.mjs [--out shots] [--poses start,sweep] [--size 1600x900] [--extra "prog=0.5&hud=0"] [--base http://localhost:8123]
// Writes <out>/<pose>.png, prints each path and any console output, exits 1 if a pose reported an error.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { openPage } from './chrome.mjs';

const ALL = 'start,sweep,flick,collector,half,restored,wide';
const { values: a } = parseArgs({ options: {
  out: { type: 'string', default: 'shots' }, poses: { type: 'string', default: ALL }, size: { type: 'string', default: '1600x900' },
  extra: { type: 'string', default: '' }, base: { type: 'string', default: 'http://localhost:8123' }, timeout: { type: 'string', default: '30' } } });
const [width, height] = a.size.split('x').map(Number);
if (!(width > 0 && height > 0)) { console.error(`bad --size ${a.size}`); process.exit(2); }
const out = resolve(a.out); mkdirSync(out, { recursive: true });

let bad = 0;
for (const pose of a.poses.split(',').map(s => s.trim()).filter(Boolean)) {
  const url = `${a.base.replace(/\/$/, '')}/?pose=${encodeURIComponent(pose)}${a.extra ? '&' + a.extra.replace(/^[?&]/, '') : ''}`;
  let page, problem = null;
  try {
    page = await openPage(url, { width, height });
    const t0 = Date.now(); let title = '', erredAt = 0;
    while (!/^(ready|error)/.test(title)) {
      title = await page.evaluate('document.title');
      if (page.errors.length && !erredAt) erredAt = Date.now();
      if (erredAt && Date.now() - erredAt > 4000) break;           // the page died before it could say so
      if (Date.now() - t0 > +a.timeout * 1000) { problem = `timed out (title "${title}")`; break; }
      await page.sleep(50);
    }
    if (title.startsWith('error')) problem = title; else if (!title.startsWith('ready') && !problem) problem = page.errors[0];
    const file = join(out, `${pose}.png`);
    writeFileSync(file, await page.screenshot());
    if (!problem && page.errors.length) problem = page.errors[0];
    console.log(file);
  } catch (e) { problem = e.message; }
  if (page) { for (const m of page.errors) console.log(`  error: ${m}`); for (const m of page.logs) console.log(`  ${m}`); await page.close(); }
  if (problem) { bad++; console.error(`  FAILED ${pose}: ${problem}`); }
}
process.exit(bad ? 1 : 0);
