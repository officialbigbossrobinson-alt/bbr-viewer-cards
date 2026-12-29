// v53: Birthday theme on every screen, the new look, and nothing cut off or overlapping on the penalty screen
const { chromium } = require('playwright'), fs = require('fs');
const { B, get, post, ctl, ev, chat, emit, sleep, ok, until, sse, done } = require('./lib');
const SHOTS = process.env.SHOTS;
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] }), c = await b.newContext({ viewport: { width: 1920, height: 1080 } }), errs = [];
  await c.route(/^https?:\/\/(?!localhost)/, (r) => /three/.test(r.request().url()) && process.env.THREE_JS ? r.fulfill({ path: process.env.THREE_JS, contentType: 'text/javascript' }) : r.abort());
  const open = async (u) => { const p = await c.newPage(); p.on('pageerror', (e) => errs.push(u + ': ' + e.message)); await p.goto(B + u); return p; };
  const shot = (p, n) => SHOTS && p.screenshot({ path: SHOTS + n + '.jpg', type: 'jpeg', quality: 82, timeout: 60000 });
  const S = sse(), st = await open('/starting'), br = await open('/brb'), bc = await open('/bigcam'), fr = await open('/bigcam?layer=front'), ov = await open('/overlay'), gm = await open('/gmeter'); await sleep(2500);
  // ---- switching
  ok(/Birthday theme on/.test(await ctl('theme-bday')), 'Stream Deck: birthday theme'); await sleep(1500);
  const th = await get('/api/theme'); ok(th.theme === 'bday' && th.bdayName === 'BOSS', 'theme is on, name defaults to BOSS', th.bdayName);
  await ev('(cfg.themeAuto = true, 1)'); ok((await get('/api/theme')).theme === 'bday', 'stays on whatever game you play'); await ev('(cfg.themeAuto = false, 1)');
  ok(await st.evaluate(() => document.body.classList.contains('bday')), 'Starting Soon follows'); ok(await br.evaluate(() => document.body.className === 'bday' && !!document.querySelector('#ptCake')), 'BRB follows, with a cake');
  ok((await get('/api/bigcam')).state.set === 'party' && await bc.evaluate(() => document.querySelectorAll('.bln').length > 3) && await fr.evaluate(() => !!document.querySelector('.pty-cake')), 'Big Cam: party room behind, cake in front');
  ok(await ov.evaluate(() => document.getElementById('stage').classList.contains('theme-bday')), 'Overlay follows'); ok((await get('/api/gmeter')).look === 'bday', 'Giveaway meter follows');
  ok(await ev("replay.style()") === 'bday', 'Replays follow'); ok(await ov.evaluate(() => /ets-tick/.test(document.body.innerHTML) && /PARTY NEWS/.test(document.getElementById('ets-tick').textContent)), 'News strip becomes PARTY NEWS');
  // ---- the name
  await post('/api/theme', { bdayName: '  Nate <b>10250  ' }); await sleep(1200); ok(/HAPPY BIRTHDAY NATE <B>10250!/.test(await st.evaluate(() => document.getElementById('kick').textContent)), 'Your own name shows on Starting Soon (and can\'t break the page)'); ok(/NATE/.test(await br.evaluate(() => document.getElementById('kick').textContent)), 'and on BRB');
  await post('/api/theme', { bdayName: '' }); ok((await get('/api/theme')).bdayName === 'BOSS', 'empty name goes back to BOSS');
  // ---- candles
  const lit = () => st.evaluate(() => document.querySelectorAll('#ptCake .cd.lit').length); await post('/api/starting', { settings: { pic: 'bsn' } }).catch(() => {}); await ctl('starting-set?secs=300'); await ctl('starting-start'); await sleep(1500); const l0 = await lit(); await ev('(ST.endsAt = Date.now() + stDur() * 0.45, stPush(), 1)'); await sleep(1500); const l1 = await lit(); ok(l0 <= 1 && l1 >= 4 && l1 <= 6, 'the cake\'s candles light up as the countdown runs', [l0, l1]); await shot(st, 'bd-start');
  const wide = await st.evaluate(() => { document.getElementById('ko').classList.add('on'); const r = document.createRange(); r.selectNodeContents(document.getElementById('kot')); const n = r.getClientRects().length; document.getElementById('ko').classList.remove('on'); return n; }); ok(wide === 1, 'HAPPY BIRTHDAY! splash fits on one line'); await ctl('starting-reset'); await ev('(stOff(), 1)'); await sleep(1500);
  // ---- alerts in every theme (the same alert, so a broken theme shows up)
  for (const t of ['bday', 'football', 'elite', 'ets', 'heist', 'chat', 'quest', 'tac', 'spy']) {
    await ctl(t === 'elite' ? 'playoffs-on' : 'theme-' + t); await sleep(500); if (t === 'elite') { await ctl('playoffs-off'); await sleep(1500); }
    await ov.evaluate(() => EALERT.play ? 1 : 0); await ov.evaluate((t) => EALERT.setTheme(t), t);
    const r = await post('/api/ealerts', { action: 'test', kind: 'sub' }); const el = await until(() => ov.evaluate(() => { const e = document.querySelector('.ea'); return e ? e.className : null; }), 9000); ok(el && (t === 'football' || new RegExp('th-' + t).test(el)), 'sub alert in theme ' + t, r.error || el);
    if (t === 'bday') { await sleep(900); await shot(ov, 'bd-alert'); } await until(async () => !(await ov.evaluate(() => !!document.querySelector('.ea'))), 20000, 300);
  }
  await ctl('theme-bday'); await post('/api/theme', { auto: true }); ok((await get('/api/theme')).theme !== 'bday', '"Switch by itself" leaves the birthday theme'); await ctl('theme-football'); await sleep(800);
  ok(await st.evaluate(() => !document.body.classList.contains('bday') && document.body.classList.contains('fb')) && await ov.evaluate(() => !document.getElementById('stage').classList.contains('theme-bday')), 'switching back clears it everywhere');
  await post('/api/starting', { settings: { pic: 'none' } }); await sleep(900); ok(await st.evaluate(() => document.body.classList.contains('nopic') && !!document.querySelector('.fbx svg')), '"No picture" has the floodlit background'); await shot(st, 'fb-start');
  // ---- the penalty screen
  await post('/api/screen', { settings: { withoutObs: true } }); await post('/api/penlook', { preview: { wx: 'storm', pitch: 'muddy' } }); await until(() => ev('!!(battle.so&&battle.so.aim)'), 40000); await sleep(1500);
  const box = (sel) => ov.evaluate((s) => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom].map(Math.round); }, sel), hit = (a, z) => a && z && a[0] < z[2] && z[0] < a[2] && a[1] < z[3] && z[1] < a[3];
  const lt = await box('.bclt'), P = { bar: await box('.pen .bar'), 'left card': await box('.pen .mc.l'), 'right card': await box('.pen .mc.r'), scoreboard: await box('.pen .sb') };
  for (const k of Object.keys(P)) ok(lt && P[k] && !hit(lt, P[k]), 'name strip doesn\'t cover the ' + k, [lt, P[k]]);
  ok(await ov.evaluate(() => getComputedStyle(document.querySelector('.pen .mc')).backgroundImage === 'none'), 'no red squares behind the cards');
  ok(await ov.evaluate(() => { const p = document.querySelector('.pane.fit'), f = p.querySelector('.fi'); return f.getBoundingClientRect().bottom <= p.getBoundingClientRect().bottom + 1; }), 'How to play fits in its box');
  await until(() => ov.evaluate(() => !!document.querySelector('.lockin')), 15000, 100); const lk = await box('.lockin'); ok(lk && !hit(lk, P.scoreboard), '"Locked in" sits under the score', lk); await shot(ov, 'pen'); await post('/api/penlook', { stop: true });
  // ---- dashboard
  const d = await open('/'); await sleep(1500); await d.evaluate(() => document.querySelector('.side button[data-go="theme"]').click()); await sleep(900); await d.fill('#thBdayN', 'Lisa'); await d.click('#thBdayS'); await sleep(700); await d.click('[data-theme="bday"]'); await sleep(900);
  const q = await get('/api/theme'); ok(q.theme === 'bday' && q.bdayName === 'LISA' && /Birthday party/.test(await d.textContent('#thNow')) && await d.evaluate(() => document.getElementById('thBday').classList.contains('on')), 'Dashboard: pick the theme and save a name', q.bdayName);
  const A = await get('/api/actions'); ok(A.list.some((x) => x.id === 'theme-bday' || /theme-bday/.test(x.url)), 'Stream Deck action list has it'); ok(JSON.stringify(await get('/api/deckpack')).includes('theme-bday'), 'Stream Deck icons have it');
  ok(!errs.length, 'no page errors', errs); S.stop(); await b.close(); done();
})().catch((e) => { console.error(e); process.exit(1); });
