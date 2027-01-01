// v60: the private giveaway cost target: real value per sub / bit, one trigger, and NO amount anywhere viewers can see
const { chromium } = require('playwright'), G = '/api/gmeter', M = '/api/gmeter/money';
const { B, get, post, ctl, ev, emit, sleep, ok, until, sse, done } = require('./lib');
const near = (a, b) => Math.abs(a - b) < 0.011;
(async () => {
  const S = sse(); await sleep(400);
  await ev("(() => { const f = sgw.say, g = gmeter.say; global.__say = []; sgw.say = (p, m) => { __say.push(m); return f(p, m); }; gmeter.say = (m) => { __say.push(m); return g(m); }; return 1; })()");
  const say = () => ev('__say'), val = async () => (await get(M)).value;
  // ---- set up: an unusual cost, so any leak is easy to find
  await post(G, { settings: { preset: 'subs', goal: 50 } }); await post(G, { action: 'start' }); await post(G, { value: 30 });
  let m = await post(M, { on: true, cost: 123.45, share: '50' });
  ok(m.on && m.cost === 123.45 && m.value === 0 && m.share === '50', 'on: starts from 0, not from the 30 subs', m);
  ok((await get(G)).mode === 'meteronly', 'no clock unless you pick one');
  ok(near(m.rates.t1, 1.98) && m.need.subs === 63 && m.need.bits === 15627, 'tells you about how many subs or bits', m.need);
  await post(G, { action: 'restart' });
  // ---- what each thing is worth
  await emit('twitch', 'gift', { login: 'gifty', display: 'Gifty', total: 5, tier: 1 }); await sleep(250); ok(near(await val(), 9.88), '5 gifted Tier 1', await val());
  await emit('twitch', 'sub', { login: 'gotone', display: 'GotOne', isGift: true, tier: 1 }); await sleep(250); ok(near(await val(), 9.88), 'the gifted person is not counted twice');
  await emit('twitch', 'gift', { anonymous: true, login: 'ananonymousgifter', display: 'An anonymous gifter', total: 1, tier: 2 }); await sleep(250); ok(near(await val(), 13.83), 'anonymous Tier 2 gift', await val());
  await emit('twitch', 'cheer', { login: 'bitty', display: 'Bitty', bits: 150 }); await sleep(250); ok(near(await val(), 15.01), '150 bits count as 150, not 100', await val());
  for (let i = 0; i < 100; i++) await emit('twitch', 'cheer', { login: 'bitty', display: 'Bitty', bits: 1 }); await sleep(300); ok(near(await val(), 15.80), '100 single bits = 100 bits', await val());
  await emit('kick', 'resub', { login: 'kicky', display: 'Kicky', months: 2 }); await sleep(250); ok(near(await val(), 19.55), 'Kick sub at its own rate', await val());
  await emit('youtube', 'cheer', { login: 'uc1', display: 'Yt', bits: 1000 }); await sleep(250); ok(near(await val(), 25.08), '$10 Super Chat after YouTube\'s share', await val());
  // ---- Prime is told separately, before or after
  await post(M, { rates: { prime: 1.42 } });
  await emit('twitch', 'sub', { login: 'primo', display: 'Primo', isGift: false, tier: 1 }); await sleep(200); ok(near(await val(), 25.08), 'a sub waits to hear if it is Prime');
  await emit('twitch', 'subinfo', { login: 'primo', display: 'Primo', tier: 1, prime: true }); await sleep(200); ok(near(await val(), 26.50), 'Prime counted once, at the Prime rate', await val());
  await emit('twitch', 'subinfo', { login: 'paid', display: 'Paid', tier: 3, prime: false }); await emit('twitch', 'resub', { login: 'paid', display: 'Paid', months: 3, tier: 3 }); await sleep(200); ok(near(await val(), 36.38), 'told first: counted straight away, Tier 3', await val());
  await emit('twitch', 'sub', { login: 'quiet', display: 'Quiet', isGift: false, tier: 1 }); await sleep(5400); ok(near(await val(), 38.35), 'no word from Twitch: a normal sub after 5 s', await val());
  await emit('twitch', 'follow', { login: 'f1', display: 'F1', at: 1 }); await ev("(store.upsert('twitch', 'tester9', 'Tester9').v.test = true, 1)"); await emit('twitch', 'cheer', { login: 'tester9', display: 'Tester9', bits: 5000 }); await sleep(250); ok(near(await val(), 38.35), 'follows and test viewers are worth nothing');
  // ---- what viewers get
  let p = await get(G); ok(p.value === 31 && p.goal === 100 && p.pct === 31 && p.secret, 'viewers\' pages get 31 of 100 %', [p.value, p.goal]);
  await post(G, { action: 'pause' }); await emit('twitch', 'cheer', { login: 'bitty', display: 'Bitty', bits: 1000 }); await sleep(200); ok(near(await val(), 38.35), 'paused: nothing counts'); await post(G, { action: 'resume' });
  // ---- buttons move it in %
  ok(await ctl('gmeter-add?n=5') === 'Meter: 36%', 'dock / Stream Deck +5 = 5%, and the answer has no amount'); await ctl('gmeter-minus?n=5'); ok(near(await val(), 38.35), 'and back'); ok(!/\d/.test(await ctl('gmeter-goal?n=5')) && (await get(M)).cost === 123.45, 'the goal button can\'t change the cost');
  await post(M, { add: 10 }); ok(near(await val(), 48.35), 'a tip by hand'); await post(M, { add: -10 });
  // ---- the pages
  const b = await chromium.launch(), c = await b.newContext({ viewport: { width: 1920, height: 1080 } }), errs = []; await c.route(/^https?:\/\/(?!localhost)/, (r) => r.abort());
  const open = async (u) => { const g = await c.newPage(); g.on('pageerror', (e) => errs.push(u + ' ' + e.message)); g.__got = []; g.on('response', async (r) => { if (/\/api\//.test(r.url())) g.__got.push(r.url().replace(B, '') + ' ' + await r.text().catch(() => '')); }); await g.goto(B + u); return g; };
  const ov = await open('/overlay'), own = await open('/gmeter?force=1'), dk = await open('/dock'), d = await open('/'); await sleep(2500);
  ok(/31%/.test(await ov.textContent('.gm')) && !(await ov.$('.gm .nums')), 'overlay: bar and %, no numbers row', await ov.textContent('.gm')); ok(/31%/.test(await own.textContent('.gm')), 'own Browser Source too'); ok(/· 31%/.test(await dk.textContent('body')), 'dock shows only the %');
  await d.click('.side button[data-go="gmeter"]', { force: true }).catch(() => d.evaluate(() => document.querySelector('.side button[data-go="gmeter"]').click())); await sleep(1500);
  ok(/£38\.35 of £123\.45/.test(await d.textContent('#gcNum')) && /£85\.10 to go: about 44 subs or 10,773 bits/.test(await d.textContent('#gcNeed')), 'your panel has the real amounts', await d.textContent('#gcNeed')); ok(await d.textContent('#gmNum') === '31%' && !(await d.isVisible('#gmGoalB')), 'the normal meter box has only the %');
  if (process.env.SHOTS) { await ov.evaluate(() => { document.body.style.background = '#31503a'; }); await ov.screenshot({ path: process.env.SHOTS + 'cost-on-stream.png', clip: { x: 560, y: 40, width: 800, height: 360 } }); await d.evaluate(() => { document.querySelector('#gcBox details').open = true; }); await (await d.$('#gcBox')).screenshot({ path: process.env.SHOTS + 'cost-panel.png' }); }
  // change the form on the page
  await d.fill('#gcCost', '60.5'); await d.selectOption('#gcShare', '70'); await d.click('#gcSave'); await sleep(900); m = await get(M); ok(m.cost === 60.5 && m.share === '70' && near(m.rates.t1, 2.77) && near(m.rates.prime, 1.42) && near(m.value, 38.35), 'share and cost saved; Prime and what\'s counted stay', m.rates);
  ok((await get('/api/earnings')).settings.twT1 === 3.5, 'same rates as Your earnings');
  // ---- hitting it
  await ev("(sgw.st.entries = [{ key: 'twitch:old', login: 'old', display: 'Old', platform: 'twitch', at: 1, mins: 0 }], sgw.st.winners = [{ key: 'twitch:old', display: 'Old', platform: 'twitch', at: 1 }], sgw.st.open = false, 1)");
  await post(M, { add: 22.14 }); p = await get(G); ok(p.pct === 99 && !p.hit && !(await ev('sgw.st.open')), 'a penny short is 99%, not open', p.pct);
  await ev('(__say.length = 0, 1)'); const at = S.buf.length; await post(M, { add: 0.01 }); await sleep(400); p = await get(G);
  ok(p.hit && p.pct === 100 && await ev('sgw.st.open') && await ev('sgw.count()') === 0, 'covered: the giveaway list opens, last round\'s names are gone');
  const sent = S.buf.slice(at); ok(sent.filter((a) => a.type === 'gmeter' && a.fx === 'goal').length === 1, 'one celebration'); ok((await say()).some((x) => /TARGET HIT/.test(x)) && (await say()).some((x) => /Type !giveaway/.test(x)), 'chat is told', await say());
  ok(/THE GIVEAWAY IS OPEN/.test(await ov.textContent('.gm')) && /TYPE !GIVEAWAY TO ENTER/.test(await ov.textContent('.gm')), 'and stream', await ov.textContent('.gm'));
  await ctl('gmeter-minus?n=10'); await ctl('gmeter-add?n=20'); ok(S.buf.filter((a) => a.fx === 'goal' && a.type === 'gmeter').length === 1, 'down and up again doesn\'t open it twice');
  await emit('twitch', 'chat', { login: 'ann', display: 'Ann', text: '!enter', badges: [] }); await emit('twitch', 'chat', { login: 'bob', display: 'Bob', text: '!giveaway', badges: [] }); await sleep(400); const w = await post(G, { action: 'pick' }); ok(/Winner: Bob/.test(w.msg) && w.winner.name === 'Bob', 'Pick a winner uses the giveaway list', w.msg);
  await post(G, { action: 'restart' }); m = await get(M); ok(m.value === 0 && !m.triggered && !m.log.length, 'Restart = a new giveaway from 0');
  // just celebrate
  await ev('(sgw.close(), 1)'); await post(M, { then: 'tell', cost: 5 }); await emit('twitch', 'cheer', { login: 'bitty', display: 'Bitty', bits: 700 }); await sleep(400); ok((await get(G)).hit && !(await ev('sgw.st.open')), 'Just celebrate: nothing opens');
  // time's up, not covered
  await post(M, { cost: 77.77 }); await post(G, { settings: { mode: 'meter', mins: 0, secs: 1 } }); await post(G, { action: 'restart' }); await sleep(1900); ok(/TARGET NOT REACHED/.test((await get(G)).words.timeUp), 'time\'s up short of the target doesn\'t say the draw is on');
  // ---- THE RULE: no amount in anything that went to a page, chat, feed or the control state
  const money = /£|123\.45|60\.5\b|77\.77|38\.35|48\.35|85\.1|1\.98|2\.77|9\.88|costThen|"cost":\d/, gm = S.buf.filter((a) => a.type === 'gmeter' || a.type === 'sgw');
  ok(gm.length > 20 && gm.every((a) => !money.test(JSON.stringify(Object.assign({}, a, { now: 0, endsAt: 0, left: 0 })))), 'nothing sent live to the pages has an amount', gm.length + ' messages');
  ok(gm.filter((a) => a.secret).every((a) => a.goal === 100 && Number.isInteger(a.value)), 'only whole percents');
  ok(!money.test((await say()).join(' ')), 'nothing said in chat has an amount'); ok(!money.test(JSON.stringify(await ev('feed.map((x) => x.text).filter((t) => /target|goal|meter/i.test(t))'))), 'nor the live feed');
  for (const [n, g] of [['overlay', ov], ['own Browser Source', own], ['dock', dk]]) { const L = g.__got.filter((x) => /gmeter/.test(x)); ok(!L.some((x) => /^\/api\/gmeter\/money/.test(x)) && !L.some((x) => money.test(x.replace(/"(now|endsAt|left|at)":\d+/g, ''))), n + ': never loads or receives an amount', L.length + ' answers'); }
  ok(!money.test(JSON.stringify(Object.assign(await get(G), { now: 0, left: 0 }))), 'the address viewers\' pages read has none');
  // back to a normal meter
  await post(M, { on: false }); p = await get(G); ok(p.value === 0 && p.goal === 50 && !p.secret && p.words.unit === 'SUBS', 'switched off: the normal meter is as it was', [p.value, p.goal]); await post(G, { action: 'restart' }); await emit('twitch', 'sub', { login: 'n1', display: 'N1', isGift: false, tier: 1 }); await sleep(250); ok((await get(G)).value === 1, 'and counts subs straight away');
  ok(!errs.length, 'no page errors', errs); S.stop(); await b.close(); done();
})().catch((e) => { console.error(e); process.exit(1); });
