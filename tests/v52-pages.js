// Every BBR page open at once in one browser, like OBS: more than its 6 connections per address. All must load and react.
const { chromium } = require('playwright'), http = require('http');
const { B, get, post, ctl, sleep, ok, until, sse, done } = require('./lib');
const PAGES = ['overlay', 'overlay', 'brb', 'starting', 'ballon', 'spin', 'gmeter', 'cup', 'bigcam', 'bsn/ticker.html?standalone=1'];
(async () => {
  const b = await chromium.launch(), c = await b.newContext({ viewport: { width: 1920, height: 1080 } });
  await c.route(/^https?:\/\/(?!localhost)/, (r) => r.abort());
  const errs = [], ps = [];
  for (const u of PAGES) { const p = await c.newPage(); p.on('pageerror', (e) => errs.push(u + ': ' + e.message)); const t = Date.now(); let up = true; await p.goto(B + '/' + u, { waitUntil: 'domcontentloaded', timeout: 12000 }).catch(() => { up = false; }); ps.push(p); ok(up, 'loads with ' + ps.length + ' open: ' + u, (Date.now() - t) + ' ms'); }
  const cr = await c.newPage(); cr.on('pageerror', (e) => errs.push('credits: ' + e.message));
  await cr.addInitScript(() => { window.obsstudio = { getCurrentScene: (f) => f({ name: 'Live' }) }; });
  await cr.goto(B + '/credits', { timeout: 12000 }); await sleep(1500);
  const st = await get('/api/status'); ok(st.pages.credits === 1 && st.pages.overlay === 2 && st.pages.brb === 1, 'the app sees every page', st.pages);
  const rolling = () => cr.evaluate(() => document.body.className === 'on' && document.getElementById('roll').innerHTML.length > 300);
  ok(!(await rolling()), 'credits wait until their scene is on air');
  await cr.evaluate(() => { window.dispatchEvent(new CustomEvent('obsSceneChanged', { detail: { name: 'Credits' } })); window.dispatchEvent(new CustomEvent('obsSourceActiveChanged', { detail: { active: true } })); });
  ok(await until(rolling, 20000), 'credits roll when OBS switches to the scene');
  const top = () => cr.evaluate(() => document.getElementById('roll').getBoundingClientRect().top); const y1 = await top(); await sleep(1500); ok(await top() < y1 - 20, 'and the names move up');
  await cr.evaluate(() => window.dispatchEvent(new CustomEvent('obsSourceActiveChanged', { detail: { active: false } }))); await sleep(300); ok(!(await rolling()), 'they stop when you leave');
  const clock = () => ps[3].evaluate(() => document.body.innerText.replace(/\s+/g, ' ')); await ctl('starting-start'); await sleep(2500); const a1 = await clock(); await sleep(2200); ok(a1 !== await clock(), 'Starting Soon clock runs'); await ctl('starting-reset');
  await ctl('theme-spy'); await sleep(1200);
  for (const [i, n] of [[0, 'overlay'], [2, 'BRB'], [3, 'Starting Soon']]) ok(await ps[i].evaluate(() => /spy/.test(document.body.className + ' ' + [...document.querySelectorAll('[class*=spy]')].map((e) => e.className).join(' '))), 'theme change reaches ' + n);
  await ctl('theme-football');
  const s = sse(); await sleep(700); ok(s.buf.some((x) => x.type === 'hello'), 'the old event stream still answers'); s.stop();
  const code = await new Promise((res) => { const q = http.request(B + '/events', { headers: { Connection: 'Upgrade', Upgrade: 'websocket', 'Sec-WebSocket-Key': 'dGhlIHNhbXBsZSBub25jZQ==', 'Sec-WebSocket-Version': 13, Origin: 'http://evil.example' } }, (r) => res(r.statusCode)); q.on('upgrade', () => res(101)); q.on('error', () => res(0)); q.end(); });
  ok(code === 403, 'other websites can\'t listen in', code);
  for (const p of ps) await p.close(); await cr.close(); await sleep(600);
  const left = (await get('/api/status')).pages; ok(!Object.keys(left).length, 'closed pages are taken off the list', left);
  ok(!errs.length, 'no page errors', errs); await b.close(); done();
})().catch((e) => { console.error(e); process.exit(1); });
