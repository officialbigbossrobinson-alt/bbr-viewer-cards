// Free kick shootout: what chat types, the odds, a whole game through chat, settings and buttons.
const { post, get, ctl, sleep, ev, chat, ok, until, sse, done } = require('./lib');
(async () => {
  const S = sse(); await sleep(400); const B = (p) => S.buf.filter((e) => e.type === 'battle' && e.phase === p);
  await ev(`(() => { global.said = []; const a = battle.say, b = battle.sayTo; battle.say = (m) => { said.push(m); a(m); }; battle.sayTo = (p, m) => { said.push(m); b(p, m); }; return 1; })()`);
  await ev('battle.cancel(), 1');
  // ---- what chat types
  const rd = (L, mode) => ev(`${JSON.stringify(L)}.map((t) => { const s = require('./lib/freekick').parse(t, '${mode}', require('./lib/battle').parseShot); return s ? s.type + ':' + (s.d || '-') : 'x'; }).join()`);
  let t = await rd(['!curl L', 'curl left', 'CURL R!', '!dip r', '!low', '!knuckle c', 'L', 'right', '!curll', 'knuckleball L', 'bend it', 'hello', 'lol', 'low energy today', '!card', 'L 1'], 'shot');
  ok(t === 'curl:L,curl:L,curl:R,dip:R,low:-,knuckle:C,curl:L,curl:R,curl:L,knuckle:L,x,x,x,x,x,curl:L', 'Shot mode reads the shots and ignores chatter', t);
  t = await rd(['LT', 'RB', 'L', 'R', 'hello', 'P', '!curl L'], 'spot'); ok(t === 'curl:L,low:R,dip:L,dip:R,x,x,curl:L', 'Spot mode reads the same letters as a penalty', t);
  // ---- spots and odds
  ok(await ev(`(() => { const F = require('./lib/freekick'); for (let i = 0; i < 5000; i++) { const s = F.spot(Math.random); if (Math.abs(s.x) < 2.9 || Math.abs(s.x) > 7.6 || s.z < 19.4 || s.z > 24.1) return false; } return true; })()`), 'Spots are always 19 to 25 m out, never dead centre');
  const odds = await ev(`(() => { const F = require('./lib/freekick'), out = {}; const run = (o) => { const r = { goal: 0, save: 0, miss: 0, block: 0 }; for (let i = 0; i < 20000; i++) r[F.resolve(Object.assign({ spot: { x: -5, z: 21, d: 22 }, last: null, goalPct: 50, repeat: 30, ovr: 60, nerves: 0, sd: false, shield: false, onTargetSave: 15, rnd: Math.random }, o)).result]++; for (const k in r) r[k] = Math.round(r[k] / 200); return r; };
    for (const ty of ['curl', 'dip', 'low', 'knuckle']) for (const d of ['L', 'R']) out[ty + d] = run({ shot: { type: ty, d } }); out.none = run({ shot: null }); out.same = run({ shot: { type: 'curl', d: 'L' }, last: { type: 'curl', dir: 'L' } }); out.shield = run({ shot: { type: 'low', d: 'L' }, shield: true }); out.star = run({ shot: { type: 'curl', d: 'L' }, ovr: 90 }); return out; })()`);
  console.log(JSON.stringify(odds));
  ok(['curl', 'dip', 'low', 'knuckle'].every((k) => odds[k + 'L'].goal > 45 && odds[k + 'L'].goal < 55 && odds[k + 'R'].block === 0), 'Every shot is about 50%, and only the wall side can be blocked');
  ok(odds.none.miss === 100 && odds.same.goal < 40 && odds.shield.miss === 0 && odds.shield.block === 0 && odds.star.goal > 54, 'No pick misses, repeats get read, on-target shots never miss, better cards score more');
  // ---- a whole game through chat
  await ev(`(() => { const T = require('./lib/battle').MODES.shootout.timing, O = require('./lib/battle').SO; T.intro = 200; T.kick = 300; T.outro = 300; O.ytExtraSecs = 0; TV.general.penBoostSecs = 0; return 1; })()`);
  for (const pick of ['shot', 'spot']) {
    await post('/api/freekick', { settings: { pick, kicks: 3 } }); S.buf.length = 0; await ev('said.length = 0, 1');
    ok((await post('/api/battle', { action: 'start', mode: 'freekick' })).ok, pick + ': opens'); const j = await until(() => B('join')[0], 2000); ok(j && j.fk && j.label === 'FREE KICK SHOOTOUT' && !j.vs, pick + ': lobby says free kicks');
    await chat('twitch', 'Ann', '!join'); await chat('kick', 'Ben', '!join'); await sleep(150); await ev('battle.pick()'); await until(() => B('aim')[0], 8000);
    const F = await ev('battle.fighters.map((f) => ({ p: f.platform, n: f.display }))'), L = pick === 'shot' ? ['!curl L', '!dip R', '!low L', '!knuckle R'] : ['LT', 'RB', 'L', 'R'], t0 = Date.now(); let n = 0;
    while (Date.now() - t0 < 90000 && !B('result').length) { const st = await ev('battle.so && battle.so.aim ? { s: battle.so.aim.s, n: !!battle.so.aim.pick } : null'); if (st && !st.n) await chat(F[st.s].p, F[st.s].n, L[n++ % 4]); await sleep(60); }
    const K = B('kick').map((e) => e.k), A = B('aim'), r = B('result')[0]; ok(r && r.fk && r.score[0] !== r.score[1], pick + ': plays to a winner', r && r.score);
    ok(K.length && K.every((k) => k.fk && k.shot && k.spot && k.picked), pick + ': every pick in chat became a kick', K.map((k) => k.shot + k.dir + ':' + k.result)); ok(A[0].spot.x === A[1].spot.x && A[0].spot.z === A[1].spot.z && A[2] && A[2].spot.x !== A[0].spot.x, pick + ': both players get the same spot, and it moves each round'); ok(A[0].need === 3, pick + ': three each');
    const said = await ev('said'); ok(said.some((x) => /your free kick/.test(x) && (pick === 'shot' ? /!curl/.test(x) : /LT, RT/.test(x))), pick + ': chat is told what to type'); await until(() => ev('battle.phase === "idle"'), 3000); ok(await ev('!battle.freekick'), pick + ': clears up after itself');
  }
  // ---- penalties are untouched
  S.buf.length = 0; await post('/api/battle', { action: 'start', mode: 'shootout' }); let j = await until(() => B('join')[0], 2000); ok(j && !j.fk, 'Penalties still open as penalties'); await chat('twitch', 'Ann', '!join'); await chat('kick', 'Ben', '!join'); await sleep(150); await ev('battle.pick()'); let a = await until(() => B('aim')[0], 8000); ok(a && !a.fk && !a.spot, 'No free kick spot on a penalty'); await ev('battle.aimInput(battle.fighters[battle.so.aim.s].platform, battle.fighters[battle.so.aim.s].login, "LT"), 1'); let k = await until(() => B('kick')[0], 3000); ok(k && !k.k.fk && k.k.h === 'T', 'Penalty picks work as before'); await ev('battle.cancel(), 1');
  // ---- automatic, buttons, mod command, settings
  await post('/api/freekick', { settings: { auto: 'always' } }); S.buf.length = 0; await post('/api/battle', { action: 'start' }); j = await until(() => B('join')[0], 2000); ok(j && j.fk, '"Always" makes the battle timer open free kicks'); await ev('battle.cancel(), 1'); await post('/api/freekick', { settings: { auto: 'off' } });
  S.buf.length = 0; await ctl('start?mode=freekick'); j = await until(() => B('join')[0], 2000); ok(j && j.fk, 'Stream Deck button'); await ev('battle.cancel(), 1');
  S.buf.length = 0; await post('/api/freekick', { preview: true }); a = await until(() => B('aim')[0], 6000); ok(a && a.fk && (await ev('battle.fx && battle.fx.silent')), 'Dashboard preview, nothing in chat'); k = await until(() => B('kick')[0], 8000); ok(k && k.k.picked, 'Made-up players shoot by themselves'); await post('/api/freekick', { stop: true }); ok(await ev('battle.phase') === 'idle', 'Stop');
  S.buf.length = 0; ok((await post('/api/battle', { action: 'test', mode: 'freekick' })).ok, 'Test button'); a = await until(() => B('aim')[0], 10000); ok(a && a.fk, 'Test button plays free kicks'); await ev('battle.cancel(), 1');
  // ---- the club commands aren't shots, even on your own kick
  S.buf.length = 0; await post('/api/battle', { action: 'start', mode: 'shootout' }); await until(() => B('join')[0], 2000); await chat('twitch', 'Ann', '!join'); await chat('kick', 'Ben', '!join'); await sleep(150); await ev('battle.pick()'); a = await until(() => B('aim')[0], 8000);
  const me = await ev('(({ platform, display }) => ({ platform, display }))(battle.fighters[battle.so.aim.s])'); for (const c of ['!fantasy top', '!pick L', '!backpage']) await chat(me.platform, me.display, c); ok(!(await ev('battle.so.aim.pick')), '!fantasy top and !pick on your own kick are not shots'); await chat(me.platform, me.display, 'RT'); ok((await ev('battle.so.aim.pick')) === 'R', 'RT still is'); await ev('battle.cancel(), 1');
  await post('/api/pen3d', { settings: { liveCam: 'goal', newKicks: false } }); let d = (await get('/api/pen3d')).settings; ok(d.liveCam === 'goal' && d.newKicks === false, 'Camera and new-kicks settings save'); await post('/api/pen3d', { settings: { liveCam: 'taker', newKicks: true } }); d = (await get('/api/pen3d')).settings; ok(d.liveCam === 'taker' && d.newKicks, '...and switch back');
  await post('/api/freekick', { settings: { pick: 'shot', kicks: 5 } });
  S.stop(); done();
})().catch((e) => { console.error(e); process.exit(2); });
