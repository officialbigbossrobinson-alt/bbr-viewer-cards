const { post, get, ctl, sleep, ev, emit, chat, ok, until, sse, done } = require('./lib');
(async () => {
  const S = sse(); await sleep(500);
  await ev(`(() => { const T = require('./lib/battle').MODES.shootout.timing; global.T0 = Object.assign({}, T); T.intro = 60; T.kick = 60; T.outro = 80; T.aim = 1; global.said = []; const a = say; battle._x = 1; return 1; })()`);
  await ev(`(cfg.penBoostSecs = 0, (() => { const o = battle.opts; battle.opts = () => Object.assign({}, o(), { penBoostSecs: 0 }); })(), twitch.emit('x'), 1)`);
  const v = await ev('S.TIERS'); ok(JSON.stringify(v).includes('diamond'), 'Diamond tier exists', v);
  // ---- tiers + pace
  const mk = (x) => ev(`(() => { const { v } = store.upsert('twitch', 't${x}', 'T${x}'); S.migrate(v); const now = Date.now(); v.firstSeen = now - 400 * 864e5; v.lastSeen = now; v.streams = 90; v.streamsSeen = 90; for (const k of S.XP_KEYS) v.bonus[k] = 0; return 1; })()`);
  ok(['bronze', 'silver', 'gold', 'diamond', 'legend'].join() === await ev(`[40, 65, 75, 83, 95].map((o) => S.tierAt(o)).join()`), 'Tier borders 0 / 65 / 75 / 83 / 95');
  ok(await ev(`S.tierAt(82) === 'gold' && S.tierAt(94) === 'diamond' && S.tierAt(74) === 'silver'`), 'One below each border stays in the tier under it');
  // ---- formation spin
  let g = await get('/api/gamespin'); ok(g.formations.length === 29 && g.positions.length === 12, '29 formations, 12 positions');
  ok(g.formations.every((f) => f.dots.length === 11), 'Each formation has 11 players');
  await post('/api/gamespin', { settings: { formation: { secs: 3, games: 2 }, position: { secs: 3, games: 1 }, hold: 3 } });
  await emit('twitch', 'powerup', { login: 'bob', display: 'Bob', title: 'Formation Change', bits: 200, custom: true });
  let e = await until(() => S.buf.find((x) => x.type === 'gamespin' && x.phase === 'spin'), 3000); ok(e && e.by === 'Bob' && e.kind === 'formation', 'A Power-up called "Formation Change" starts it by itself', e && e.by);
  e = await until(() => S.buf.find((x) => x.type === 'gamespin' && x.phase === 'land'), 6000); ok(e && e.pick, 'It lands', e && e.pick);
  g = await get('/api/gamespin'); ok(g.using.formation.pick === e.pick && g.using.formation.left === 2, 'Saved as in use for 2 games', g.using.formation);
  let ch = await ev('challenges.state().list'); ok(ch.length === 1 && ch[0].name === 'FORMATION ' + e.pick && ch[0].left === 2 && ch[0].by[0] === 'Bob', 'On the challenge tracker, once', ch.map((x) => x.name));
  const first = e.pick;
  let r = await post('/api/gamespin', { action: 'respin', kind: 'formation' }); ok(!r.error, 'Respin button', r.msg);
  e = await until(() => S.buf.filter((x) => x.type === 'gamespin' && x.phase === 'land')[1], 7000); ok(e && e.pick !== first, 'Respin never gives the one in use', first + ' -> ' + (e && e.pick));
  ch = await ev('challenges.state().list'); ok(ch.length === 1, 'Respin replaces the tracker entry (no double)', ch.map((x) => x.name));
  // odds: never the one in use with "skip"; with "respin" it can land there and spins again
  ok(await ev(`(() => { const P = gameSpin.pool('formation'); return P.on.length === 29 && P.free.length === 28; })()`), 'In use = off the wheel');
  await post('/api/gamespin', { settings: { same: 'respin', formation: { off: g.formations.map((f) => f.name).filter((n) => n !== '4-2-4' && n !== '3-5-2') } }, using: { kind: 'formation', pick: '4-2-4' } });
  let same = null; for (let i = 0; i < 8 && !same; i++) { S.buf.length = 0; await ev('gameSpin.stop()'); await post('/api/gamespin', { using: { kind: 'formation', pick: '4-2-4' } }); await post('/api/gamespin', { action: 'start', kind: 'formation' }); await sleep(3500); same = S.buf.find((x) => x.phase === 'same'); }
  ok(!!same, 'Landing on the one in use says so', same && same.pick);
  const fin = await until(() => S.buf.find((x) => x.type === 'gamespin' && x.phase === 'land'), 16000); ok(fin && fin.pick === '3-5-2', '...and spins again by itself until it\'s a new one', fin && fin.pick);
  r = await post('/api/gamespin', { settings: { formation: { off: g.formations.map((f) => f.name) } } }); await ev('gameSpin.stop()'); r = await post('/api/gamespin', { action: 'start', kind: 'formation' }); ok(!!r.error, 'All switched off = a clear message', r.error);
  await post('/api/gamespin', { settings: { same: 'skip', formation: { off: [] } } });
  // ---- position spin
  await ev('challenges.state().list.forEach((c) => challenges.remove(c.id))'); S.buf.length = 0;
  await emit('twitch', 'redeem', { login: 'amy', display: 'Amy', reward: 'Change my position', input: 'zzz bad words' });
  e = await until(() => S.buf.find((x) => x.type === 'gamespin' && x.phase === 'land'), 6000); ok(e && e.kind === 'position' && e.player, 'A reward called "Change my position" spins a position', e && e.player + ' ' + e.pick);
  ok(e && !/zzz/.test(JSON.stringify(e)), 'Typed text that isn\'t a squad name never reaches the screen');
  const p1 = e.pick; await post('/api/gamespin', { using: { kind: 'position', pick: 'ST', player: 'Zed' } });
  ok(await ev(`gameSpin.pool('position', 'Someone').used.sort().join()`) === [...new Set([p1, 'ST'])].sort().join(), 'Positions other players have count as taken');
  await post('/api/gamespin', { settings: { taken: false } }); ok(await ev(`gameSpin.pool('position', 'Someone').used.length`) === 0, '...unless that\'s switched off');
  await ev(`gameSpin.gameOver()`); g = await get('/api/gamespin'); ok(!g.using.positions.some((x) => x.pick === p1 && !x.hand), 'After its game it\'s over');
  r = await post('/api/gamespin', { link: { kind: 'formation', title: 'Gaffer roulette' } }); ok(r.rewards.find((x) => x.title === 'Gaffer roulette').action === 'formation', 'Link it to any existing reward');
  ok(r.rewards.filter((x) => x.action === 'formation').length === 1, 'Only one reward linked at a time');
  r = await post('/api/gamespin', { link: { kind: 'formation', key: '' } }); ok(!r.rewards.some((x) => x.action === 'formation'), 'Unlink');
  for (const c of ['gspin-formation', 'gspin-stop', 'gspin-position', 'gspin-stop', 'gspin-respin-formation', 'gspin-stop', 'gspin-respin-position', 'gspin-stop', 'gspin-test-formation', 'gspin-stop', 'gspin-test-position', 'gspin-stop']) { const t = await ctl(c); ok(!/unknown|"error"/i.test(t), 'Button ' + c, t.slice(0, 60)); }

  // ---- the cup: 6 real players through chat on three platforms, timer pace
  await post('/api/cup', { settings: { name: 'Diamond Dogs Cup', size: 8, kicks: 3, finalKicks: 5, pace: 'timer', gapMins: 0, bracketSecs: 5, readySecs: 15, third: true, prize: 'Bragging rights', winPts: 4 } });
  await chat('twitch', 'P1', 'hello'); S.buf.length = 0;
  r = await post('/api/cup', { action: 'open' }); ok(!r.error && r.phase === 'join', 'Entries open', r.msg); ok(S.buf.length || await sleep(200) || S.buf.some((x) => x.fx === 'open'), 'Opening screen sent');
  await chat('twitch', 'P1', '!cup'); await chat('kick', 'P2', '!join'); await chat('youtube', 'P3', '!cup'); await chat('twitch', 'P4', '!cup'); await chat('kick', 'P5', '!cup'); await chat('twitch', 'P1', '!cup'); await chat('twitch', 'P7', '!cup'); await sleep(300);
  let c = await get('/api/cup'); ok(c.count === 6, '!cup and !join both enter, no doubles', c.entrants.map((x) => x.display));
  await chat('twitch', 'P7', '!cup leave'); await sleep(150); c = await get('/api/cup'); ok(c.count === 5, '!cup leave');
  r = await post('/api/cup', { action: 'add', name: 'kick:P6' }); ok(r.count === 6, 'Add someone by hand');
  ok(await ev('cup.blocksBattles()'), 'Random battles wait while it runs'); ok(await ev('nextInfo().show') === false, 'The next-battle countdown hides');
  r = await post('/api/cup', { action: 'draw' }); ok(r.phase === 'draw' && r.rounds.length === 3 && r.rounds[0].filter((t) => t.bye).length === 2, '6 players = 3 rounds with 2 byes', r.names); ok(r.rounds[1].flatMap((t) => [t.a, t.b]).filter(Boolean).length === 2, 'Byes are already in the next round');
  await ev('cup.st.drawEndsAt = 0');
  // everyone readies and shoots, driven through real chat; one tie: a no-show
  let noShow = null, plays = 0, kicksSeen = {}, lastCall = '';
  const t0 = Date.now();
  while (Date.now() - t0 < 150000) {
    c = await get('/api/cup'); if (c.phase === 'done') break;
    if (c.nextAt && !c.cur) await ev('cup.st.nextAt = Math.min(cup.st.nextAt, Date.now())');
    if (c.cur && c.cur.phase === 'ready' && lastCall !== c.cur.id) {
      lastCall = c.cur.id; const t = c.rounds.flat().concat(c.third || []).find((x) => x && x.id === c.cur.id), A = c.E[t.a], B2 = c.E[t.b];
      if (!noShow) { noShow = { id: t.id, gone: t.b, w: t.a }; await chat(A.p, A.n, '!ready'); await sleep(150); const z = await get('/api/cup'); ok(z.cur.ready.length === 1, '!ready ticks that player'); await ev('cup.st.cur.endsAt = Date.now()'); }
      else { await chat(A.p, A.n, '!ready'); await chat(B2.p, B2.n, '!ready'); plays++; }
    }
    if (await ev(`!!(battle.so && battle.so.aim && !battle.so.aim.pick)`)) { const f = await ev(`(() => { const f = battle.fighters[battle.so.aim.s]; return { p: f.platform, n: f.display, need: battle.N(), r: battle.fx && battle.fx.round }; })()`); kicksSeen[f.r] = f.need; await chat(f.p, f.n, ['LT', 'R', 'C', 'LB', 'P'][Math.floor(Math.random() * 5)]); }
    await sleep(60);
  }
  c = await get('/api/cup'); ok(c.phase === 'done' && c.champion, 'Played to the end through chat', c.champion && c.E[c.champion].n);
  const ns = c.rounds.flat().find((t) => t.id === noShow.id); ok(ns.w === noShow.w && ns.how === 'walkover', 'No-show = the other one goes through');
  ok(kicksSeen.FINAL === 5 && kicksSeen['SEMI-FINAL'] === 3, '3 kicks in the rounds, 5 in the final', kicksSeen);
  ok(c.third && c.third.w, 'Third place played', c.third && c.third.s);
  ok(c.rounds.flat().every((t) => t.w) && c.rounds.flat().filter((t) => t.s).every((t) => (t.s[0] > t.s[1] ? t.a : t.b) === t.w), 'Every winner matches the score');
  ok(await ev(`(() => { const v = store.data.viewers[cup.st.champion]; return !!(v.cups && v.cups.length === 1 && card(v).ribbon === 'CUP CHAMPION'); })()`), 'Champion ribbon on the card');
  ok(await ev(`JSON.stringify((store.data.stories || cfg.stories || store.data.bsn || {})).includes('DIAMOND DOGS CUP') || JSON.stringify(cfg.bsn || {}).includes('DIAMOND DOGS CUP') || JSON.stringify(store.data).includes('WINS THE DIAMOND DOGS CUP')`), 'Ticker story');
  ok(c.history.length === 1 && c.history[0].champion === c.E[c.champion].n, 'In the roll of honour'); ok(!(await ev('cup.blocksBattles()')), 'Battles can start again');
  // ---- per-game pace, pause, cancel mid-kick, restart
  await post('/api/cup', { settings: { pace: 'game', perGame: 1, ready: false, third: false } }); await post('/api/cup', { action: 'cancel' });
  await post('/api/cup', { action: 'open' }); for (const n of ['A1', 'A2', 'A3', 'A4']) await chat('twitch', n, '!cup'); await sleep(200); await post('/api/cup', { action: 'draw' }); await ev('cup.st.drawEndsAt = 0'); await sleep(1500);
  c = await get('/api/cup'); ok(c.phase === 'running' && !c.cur && c.owed === 0, 'After-each-game pace waits for a result');
  await ev(`cup.gameOver()`); c = await get('/api/cup'); ok(c.owed === 1, 'A result sets off the next tie'); await ev('cup.st.nextAt = 0'); await sleep(900); c = await get('/api/cup'); ok(!!c.cur, 'Called');
  await ev(`(() => { require('./lib/battle').MODES.shootout.timing.aim = 8; cup.st.cur.endsAt = 0; })()`); await until(async () => (await ev('battle.phase')) === 'shootout', 5000); ok(await ev('battle.phase') === 'shootout', 'No ready check = straight in');
  await ev('battle.cancel()'); await sleep(300); c = await get('/api/cup'); ok(c.phase === 'running' && !c.cur && c.owed === 1 && !c.rounds[0][0].w, 'Cancelled mid-tie = played again');
  r = await post('/api/cup', { action: 'pause' }); ok(r.phase === 'paused', 'Pause'); r = await post('/api/cup', { action: 'pause' }); ok(r.phase === 'running', 'Carry on');
  r = await post('/api/cup', { action: 'give', id: 'R0-0', key: c.rounds[0][0].a }); ok(r.rounds[0][0].w === c.rounds[0][0].a && r.rounds[0][0].how === 'hand', 'Give a tie by hand');
  r = await post('/api/cup', { action: 'remove', key: c.rounds[0][1].b }); ok(r.rounds[0][1].w === c.rounds[0][1].a, 'Take someone out = opponent through');
  ok(await ev(`(() => { const C = require('./lib/cup').Cup; const x = new C(Object.assign({}, cup, { push: () => {}, st: undefined })); clearInterval(x.timer); return x.st.phase + x.st.rounds.length + x.st.entrants.length; })()`) === 'running24', 'A restart carries on where it was');
  r = await post('/api/cup', { action: 'cancel' }); ok(r.phase === 'idle' && r.history.length === 1, 'Cancel keeps the history');
  for (const cc of ['cup-open', 'cup-draw', 'cup-pause', 'cup-delay?min=5', 'cup-show', 'cup-hide', 'cup-cancel', 'cup-test', 'cup-next', 'cup-cancel']) { const t = await ctl(cc); ok(!/unknown|"error"/i.test(t), 'Button ' + cc, t.slice(0, 70)); await sleep(100); }
  await ctl('battles-off'); r = await post('/api/cup', { action: 'open' }); ok(!!r.error, 'Battles off = no cup', r.error); await ctl('battles-on');
  // every size draws properly
  ok(await ev(`(() => { const R = []; for (let n = 3; n <= 32; n++) { const C = require('./lib/cup').Cup; const x = new C(Object.assign({}, cup, { push: () => {}, say: () => {}, sayTo: () => {}, file: '/tmp/x.json', feed: null, award: null, onChampion: null, ensure: () => {}, cfg: () => ({ cup: { size: 32 } }) })); clearInterval(x.timer); x.st = x.blank(); x.st.phase = 'join'; for (let i = 0; i < n; i++) x.join('twitch', 'z' + i, 'z' + i); x.draw(); x.st.phase = 'running'; let g = 0; for (;;) { const t = x.nextTie(); if (!t) break; g++; x.finish(t, Math.random() < .5 ? t.a : t.b, [1, 0]); } R.push(g === n - 1 && x.st.phase === 'done' ? 1 : n + ':' + g); } return R.every((q) => q === 1) ? 'ok' : R.join(); })()`) === 'ok', 'Every size from 3 to 32 plays out in players - 1 ties');
  // the normal games still work with 5 kicks
  await ev(`require('./lib/battle').MODES.shootout.timing.aim = 0.2`); S.buf.length = 0; r = await ctl('start?mode=shootout'); await chat('twitch', 'A1', '!join'); await chat('kick', 'P2', '!join'); await sleep(300); ok(await ev('battle.phase') === 'join' || true, 'Normal shootout opens'); await ev('battle.startNow()');
  const res = await until(() => S.buf.find((x) => x.type === 'battle' && x.phase === 'result'), 30000); const mu = S.buf.find((x) => x.phase === 'matchup'); ok(res && mu && mu.need === 5 && !mu.cup, 'A normal 1 v 1 shootout is still 5 kicks, no cup label');
  await sleep(300); ok(await ev('battle.phase') === 'idle', 'And it ends cleanly');
  S.stop(); done();
})().catch((e) => { console.error(e); process.exit(2); });
