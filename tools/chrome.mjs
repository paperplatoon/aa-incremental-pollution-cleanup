// Minimal headless-Chrome driver over the DevTools protocol pipe (fds 3/4, NUL-delimited JSON). No packages.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const sleep = ms => new Promise(r => setTimeout(r, ms));

export async function openPage(url, { width = 1600, height = 900, scale = 1, before = '' } = {}) {
  const profile = mkdtempSync(join(tmpdir(), 'sweep-chrome-'));       // fresh profile: no stale module cache
  const child = spawn(CHROME, ['--headless=new', '--remote-debugging-pipe', `--user-data-dir=${profile}`,
    '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--mute-audio', '--hide-scrollbars',
    `--window-size=${width},${height}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
  let id = 0, buf = '', dead = null, session;
  const waiting = new Map(), errors = [], logs = [];
  const fail = why => { dead = dead || new Error(why); for (const w of waiting.values()) w.no(dead); waiting.clear(); };
  child.on('error', e => fail('could not start Chrome: ' + e.message));
  child.on('exit', c => fail(`Chrome exited (${c})`));
  child.stdio[3].on('error', () => {});
  child.stdio[4].setEncoding('utf8').on('data', d => {
    buf += d;
    for (let k; (k = buf.indexOf('\0')) >= 0;) {
      const m = JSON.parse(buf.slice(0, k)); buf = buf.slice(k + 1);
      if (m.id) { const w = waiting.get(m.id); if (w) { waiting.delete(m.id); clearTimeout(w.timer); m.error ? w.no(new Error(w.method + ': ' + m.error.message)) : w.ok(m.result); } }
      else if (m.method === 'Runtime.exceptionThrown') { const x = m.params.exceptionDetails; errors.push((x.exception && x.exception.description) || x.text); }
      else if (m.method === 'Runtime.consoleAPICalled') {
        const text = m.params.args.map(a => a.value !== undefined ? String(a.value) : a.description || a.type).join(' ');
        (m.params.type === 'error' ? errors : logs).push(m.params.type === 'error' ? text : `${m.params.type}: ${text}`);
      }
      else if (m.method === 'Log.entryAdded') {
        const e = m.params.entry, text = e.text + (e.url ? ' ' + e.url : '');
        if (/favicon\.ico/.test(text)) continue;
        e.level === 'error' ? errors.push(text) : logs.push(`${e.level}: ${text}`);   // WebGL complaints arrive here as warnings
      }
    }
  });
  const send = (method, params = {}, timeout = 60000) => new Promise((ok, no) => {
    if (dead) return no(dead);
    const n = ++id, timer = setTimeout(() => { waiting.delete(n); no(new Error(method + ' timed out')); }, timeout);
    waiting.set(n, { ok, no, method, timer });
    child.stdio[3].write(JSON.stringify({ id: n, method, params, ...(session ? { sessionId: session } : {}) }) + '\0');
  });
  const close = async () => {
    const gone = new Promise(r => { if (child.exitCode !== null || child.signalCode) r(); else child.once('exit', r); });
    child.kill(); await Promise.race([gone, sleep(3000)]);
    if (child.exitCode === null && !child.signalCode) child.kill('SIGKILL');
    try { rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); } catch { /* temp dir */ }
  };
  const evaluate = async (expression, timeout) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, timeout);
    if (r.exceptionDetails) throw new Error((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text);
    return r.result.value;
  };
  const screenshot = async () => Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64');
  try {
    const { targetInfos } = await send('Target.getTargets');
    session = (await send('Target.attachToTarget', { targetId: targetInfos.find(t => t.type === 'page').targetId, flatten: true })).sessionId;
    await Promise.all([send('Page.enable'), send('Runtime.enable'), send('Log.enable'), send('Network.enable')]);
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile: false });
    if (before) await send('Page.addScriptToEvaluateOnNewDocument', { source: before });
    const nav = await send('Page.navigate', { url });
    if (nav.errorText) throw new Error(`cannot load ${url}: ${nav.errorText}`);
  } catch (e) { await close(); throw e; }
  return { send, evaluate, screenshot, close, errors, logs, sleep };
}
