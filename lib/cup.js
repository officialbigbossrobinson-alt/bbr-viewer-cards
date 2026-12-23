// v49 The Cup: a 1 v 1 penalty shootout knockout. Viewers type !cup (or !join) to enter, the draw is made on stream, then every
// tie is a real shootout (same players, stadium and keeper as the normal one) until there's one name left.
// Built to fit one stream: ties can come every few minutes, after each of your games, or when you press the button.
// Settings: cfg.cup. The running cup: data/cup.json (a restart carries on; a tie that was being played is played again).
const fs = require('fs');
const LOOKS = { theme: 'Follow my stream theme', gold: 'Champions gold', night: 'Floodlit night', ice: 'Diamond ice', ember: 'Red ember', dogs: 'Diamond Dogs blue' };
const PACES = ['timer', 'game', 'manual'];
const txt = (x, n) => String(x == null ? '' : x).replace(/\s+/g, ' ').trim().slice(0, n);
const num = (x, a, b, d) => { const n = Math.round(+x); return x != null && x !== '' && isFinite(n) ? Math.max(a, Math.min(b, n)) : d; };
const pow2 = (n) => { let p = 2; while (p < n) p *= 2; return p; };
function roundName(ties) { return ties === 1 ? 'FINAL' : ties === 2 ? 'SEMI-FINAL' : ties === 4 ? 'QUARTER-FINAL' : 'ROUND OF ' + ties * 2; }
// standard seeding: 1 v 8, 4 v 5, 2 v 7, 3 v 6 ... so the best two can only meet in the final, and byes go to the top seeds
function seedOrder(size) { let o = [1]; while (o.length < size) { const n = o.length * 2 + 1; o = o.flatMap((s) => [s, n - s]); } return o; }
// how long it all takes (seconds per tie measured from the shootout's own timings)
function estimate(players, S) {
  const ties = Math.max(1, players - 1) + (S.third && players >= 4 ? 1 : 0);
  const kick = 6.2 + (S.versus ? 11.5 : 5), tie = 4.5 + 9 + 5 + Math.max(3, S.kicks * 1.75) * kick + (S.ready ? Math.min(20, S.readySecs) : 0) + 14;
  const play = Math.round(ties * tie / 60), gaps = S.pace === 'timer' ? (ties - 1) * S.gapMins : 0;
  return { players, ties, tieSecs: Math.round(tie), playMins: play, totalMins: S.pace === 'timer' ? Math.round(ties * tie / 60 + gaps) + S.joinMins : null, games: S.pace === 'game' ? Math.ceil(ties / S.perGame) : null };
}

class Cup {
  // o: cfg(), saveCfg(), file, push(ev), say(msg), sayTo(platform, msg), feed(text, colour), battle, card(key), ensure(platform, login, display), resolveKey(platform, login),
  //    isSub(key), live(), award(rec, what, S), onChampion(rec, cup)
  constructor(o) {
    Object.assign(this, o); this.st = this.blank();
    try { Object.assign(this.st, JSON.parse(fs.readFileSync(this.file, 'utf8'))); } catch (e) { /* first time */ }
    // the app was closed mid-tie: play that tie again
    if (this.st.cur) { const t = this.tie(this.st.cur.id); if (t && !t.winner) t.live = false; this.st.cur = null; if (this.st.phase === 'running') this.st.nextAt = Date.now() + 60000; }
    if (this.st.phase === 'draw') { this.st.phase = 'running'; this.st.nextAt = Date.now() + 60000; }
    this.timer = setInterval(() => { try { this.tick(); } catch (e) { console.error('[cup]', e.message); } }, 500); if (this.timer.unref) this.timer.unref();
  }
  blank() { return { phase: 'idle', id: 0, test: false, entrants: [], rounds: [], third: null, cur: null, nextAt: null, owed: 0, joinEndsAt: null, startedAt: null, champion: null, set: null, history: [] }; }
  S() {
    const c = this.cfg().cup || {};
    return { name: txt(c.name, 28) || 'BBR CUP', sub: txt(c.sub, 48), size: num(c.size, 3, 32, 8), kicks: [3, 4, 5].includes(+c.kicks) ? +c.kicks : 3, finalKicks: [3, 4, 5].includes(+c.finalKicks) ? +c.finalKicks : 5,
      look: LOOKS[c.look] ? c.look : 'gold', colour: /^#[0-9a-f]{6}$/i.test(c.colour || '') ? c.colour : '', trophy: ['cup', 'shield', 'boot', 'star'].includes(c.trophy) ? c.trophy : 'cup',
      seed: c.seed === 'rating' ? 'rating' : 'random', pick: c.pick === 'draw' ? 'draw' : 'first', subsFirst: !!c.subsFirst, joinMins: num(c.joinMins, 1, 120, 10),
      pace: PACES.includes(c.pace) ? c.pace : 'timer', gapMins: num(c.gapMins, 0, 60, 5), perGame: num(c.perGame, 1, 8, 2), ready: c.ready !== false, readySecs: num(c.readySecs, 15, 180, 60), noShow: c.noShow === 'play' ? 'play' : 'walkover',
      where: c.where === 'own' ? 'own' : 'overlay', third: !!c.third, boosts: c.boosts !== false, versus: !!c.versus, holdBattles: c.holdBattles !== false, strip: c.strip !== false, bracketSecs: num(c.bracketSecs, 5, 40, 12), chat: c.chat !== false, ticker: c.ticker !== false,
      winPts: num(c.winPts, 0, 20, 5), roundPts: num(c.roundPts, 0, 5, 1), prize: txt(c.prize, 60) };
  }
  set(n) {
    n = n || {}; const c = Object.assign({}, this.cfg().cup || {});
    for (const k of ['name', 'sub', 'look', 'colour', 'trophy', 'seed', 'pick', 'pace', 'noShow', 'prize', 'where']) if (typeof n[k] === 'string') c[k] = n[k];
    for (const k of ['size', 'kicks', 'finalKicks', 'joinMins', 'gapMins', 'perGame', 'readySecs', 'bracketSecs', 'winPts', 'roundPts']) if (n[k] != null && n[k] !== '' && isFinite(+n[k])) c[k] = +n[k];
    for (const k of ['subsFirst', 'ready', 'third', 'boosts', 'versus', 'holdBattles', 'strip', 'chat', 'ticker']) if (typeof n[k] === 'boolean') c[k] = n[k];
    this.cfg().cup = c; this.saveCfg(); this.pushState(); return this.S();
  }
  save() { try { fs.writeFileSync(this.file, JSON.stringify(this.st)); } catch (e) { /* disk busy */ } }
  tell(m) { if (this.S().chat && !this.st.test) this.say(m); }
  active() { return ['draw', 'running', 'paused'].includes(this.st.phase); }
  // random battles wait while a cup is on
  blocksBattles() { return this.S().holdBattles && (this.active() || this.st.phase === 'join'); }
  ties() { return this.st.rounds.flat().concat(this.st.third ? [this.st.third] : []); }
  tie(id) { return this.ties().find((t) => t.id === id) || null; }
  left() { return this.ties().filter((t) => !t.winner && !t.bye); }
  // next tie that has both players
  nextTie() {
    for (let r = 0; r < this.st.rounds.length; r++) {
      if (r === this.st.rounds.length - 1 && this.st.third && !this.st.third.winner && this.st.third.a && this.st.third.b) return this.st.third;   // third place goes on just before the final
      const t = this.st.rounds[r].find((x) => !x.winner && x.a && x.b); if (t) return t;
    }
    return null;
  }
  who(key) { return this.st.entrants.find((e) => e.key === key) || null; }
  roundOf(t) { return t === this.st.third || t.id === 'T3' ? 'THIRD PLACE' : roundName(this.st.rounds[t.r].length); }

  // ---------- entries ----------
  open(o) {
    o = o || {}; if (this.st.phase !== 'idle' && this.st.phase !== 'done') return { error: 'A cup is already on: finish or cancel it first' };
    const S = this.S(), h = this.st.history, id = this.st.id + 1;
    this.st = Object.assign(this.blank(), { id, history: h, phase: 'join', test: !!o.test, joinEndsAt: Date.now() + (o.secs ? o.secs * 1000 : S.joinMins * 60000) });
    this.save(); this.pushState('open');
    this.tell('🏆 ' + S.name + ' is OPEN! A 1 v 1 penalty knockout, up to ' + S.size + ' players. Type !cup to enter' + (S.prize ? '. The winner gets: ' + S.prize : '') + '. Entries close in ' + S.joinMins + ' min.');
    if (this.feed) this.feed(S.name + ' open for entries', '#f6d77a');
    return { ok: true, msg: 'Entries open: chat types !cup' };
  }
  join(platform, login, display, o) {
    if (this.st.phase !== 'join' || !login) return false;
    const key = this.resolveKey(platform, login), S = this.S(); if (this.who(key)) return 'already';
    if (S.pick === 'first' && this.st.entrants.length >= S.size) return 'full';
    if (this.st.entrants.length >= 200) return 'full';
    this.ensure(platform, login, display); const c = this.card(key);
    this.st.entrants.push({ key, platform, login: String(login).toLowerCase(), display: txt(display || login, 30), ovr: c ? c.ovr : 40, tier: c ? c.tier : 'bronze', avatar: (c && c.avatar) || null, sub: !!(this.isSub && this.isSub(key)), bot: !!(o && o.bot) });
    this.save(); this.pushState('join');
    if (S.pick === 'first' && this.st.entrants.length >= S.size) this.st.joinEndsAt = Math.min(this.st.joinEndsAt, Date.now() + 5000);
    return 'in';
  }
  leave(platform, login) { const key = this.resolveKey(platform, login), i = this.st.entrants.findIndex((e) => e.key === key); if (this.st.phase !== 'join' || i < 0) return false; this.st.entrants.splice(i, 1); this.save(); this.pushState(); return true; }
  add(name) { const m = /^(twitch|kick|youtube):(.+)$/i.exec(name || ''); const r = this.join(m ? m[1].toLowerCase() : 'twitch', (m ? m[2] : name || '').replace(/^@/, '').trim(), (m ? m[2] : name || '').replace(/^@/, '').trim()); return r === 'in' ? { ok: true, msg: 'Added' } : { error: r === 'already' ? 'Already in' : r === 'full' ? 'The cup is full' : 'Open entries first' }; }
  remove(key) {
    if (this.st.phase === 'join') { this.st.entrants = this.st.entrants.filter((e) => e.key !== key); this.save(); this.pushState(); return { ok: true, msg: 'Taken out' }; }
    const t = this.active() && this.left().find((x) => (x.a === key || x.b === key)); if (!t) return { error: 'They\'re not in a tie that\'s still to come' };
    if (this.st.cur && this.st.cur.id === t.id && this.st.cur.phase === 'play') return { error: 'They\'re playing right now' };
    if (!t.a || !t.b) { t.out = (t.out || []).concat(key); this.save(); return { ok: true, msg: 'Out: whoever they meet goes through' }; }
    if (this.st.cur && this.st.cur.id === t.id) this.st.cur = null;
    this.finish(t, t.a === key ? t.b : t.a, null, 'walkover'); return { ok: true, msg: 'Out: their opponent goes through' };
  }

  // ---------- the draw ----------
  draw() {
    if (this.st.phase !== 'join') return { error: 'Open the entries first' };
    const S = this.S(); let L = this.st.entrants.slice(); if (L.length < 3) return { error: 'At least 3 players are needed (' + L.length + ' so far)' };
    const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
    if (L.length > S.size) { shuffle(L); if (S.subsFirst) L.sort((a, b) => (b.sub ? 1 : 0) - (a.sub ? 1 : 0)); this.st.missed = L.slice(S.size).map((e) => e.display); L = L.slice(0, S.size); }
    shuffle(L); if (S.seed === 'rating') L.sort((a, b) => b.ovr - a.ovr);
    this.st.entrants = L; const size = pow2(L.length), order = seedOrder(size); L.forEach((e, i) => { e.seed = i + 1; });
    this.st.set = { kicks: S.kicks, finalKicks: S.finalKicks };   // these can't change once it's drawn
    const slot = order.map((s) => (L[s - 1] ? L[s - 1].key : null)); this.st.rounds = [];
    for (let n = size / 2, r = 0; n >= 1; n /= 2, r++) this.st.rounds.push(Array.from({ length: n }, (_, i) => ({ id: 'R' + r + '-' + i, r, i, a: r ? null : slot[i * 2], b: r ? null : slot[i * 2 + 1], winner: null, score: null })));
    for (const t of this.st.rounds[0]) if (!t.a || !t.b) { t.bye = true; t.winner = t.a || t.b; this.place(t); }
    this.st.third = S.third && this.st.rounds.length >= 2 ? { id: 'T3', r: this.st.rounds.length - 1, i: 1, a: null, b: null, winner: null, score: null } : null;
    this.st.phase = 'draw'; this.st.startedAt = Date.now(); this.st.joinEndsAt = null; this.st.drawMs = Math.min(16000, 3500 + L.length * 700); this.st.drawEndsAt = Date.now() + this.st.drawMs + S.bracketSecs * 1000;
    this.st.owed = S.pace === 'game' ? 0 : 1; this.save(); this.pushState('draw');
    this.tell('🏆 THE DRAW for ' + S.name + ': ' + L.length + ' players, ' + (L.length - 1) + ' ties. First up: ' + this.vs(this.nextTie()) + '.');
    return { ok: true, msg: 'Drawn: ' + L.length + ' players' };
  }
  vs(t) { return t ? (this.who(t.a) || {}).display + ' v ' + (this.who(t.b) || {}).display : ''; }
  // put a winner in the next round's slot
  place(t) {
    if (t.id === 'T3') return; const nx = this.st.rounds[t.r + 1];
    if (nx) { const n = nx[t.i >> 1]; n[t.i % 2 ? 'b' : 'a'] = t.winner; }
    if (this.st.third && nx && nx.length === 1 && !t.bye) { const lose = t.a === t.winner ? t.b : t.a; this.st.third[this.st.third.a ? 'b' : 'a'] = lose; }
  }

  // ---------- playing ----------
  tick() {
    const T = this.st, now = Date.now(), S = this.S();
    if (T.phase === 'join' && T.joinEndsAt && now >= T.joinEndsAt) {
      if (T.entrants.length >= 3) this.draw(); else { this.tell(S.name + ': not enough players this time (3 needed).'); this.cancel(); }
      return;
    }
    if (T.phase === 'draw' && now >= T.drawEndsAt) { T.phase = 'running'; T.nextAt = now + (S.pace === 'timer' ? 2000 : 0); this.save(); this.pushState(); return; }
    if (T.phase !== 'running') return;
    if (T.cur && T.cur.phase === 'ready') {
      const c = T.cur, t = this.tie(c.id), a = this.who(t.a), b = this.who(t.b);
      const both = c.ready.includes(t.a) && c.ready.includes(t.b);
      if (((both && now >= c.startedAt + 6500) || now >= c.endsAt) && this.battle.phase === 'idle') {
        if (both || S.noShow === 'play' || !S.ready) return this.kickOff();
        const ra = c.ready.includes(t.a), rb = c.ready.includes(t.b); T.cur = null;
        if (ra || rb) { const w = ra ? a : b; this.tell(w.display + ' goes through: ' + (ra ? b : a).display + ' wasn\'t here.'); return this.finish(t, w.key, null, 'walkover'); }
        // nobody turned up: this tie goes to the back of its round once, then the higher seed goes through
        if (!t.late) { t.late = true; const R = T.rounds[t.r]; if (t.id !== 'T3' && R.some((x) => x !== t && !x.winner && x.a && x.b)) { t.later = true; T.nextAt = now + 3000; this.tell('Neither player is here: ' + this.vs(t) + ' is moved to later in the round.'); this.save(); this.pushState(); return; } }
        const w = a.seed <= b.seed ? a : b; this.tell('Neither player was here: ' + w.display + ' goes through as the higher seed.'); return this.finish(t, w.key, null, 'walkover');
      }
      return;
    }
    if (T.cur) return;
    const due = S.pace === 'timer' ? now >= (T.nextAt || 0) : T.owed > 0 && now >= (T.nextAt || 0);
    if (due && this.battle.phase === 'idle' && (this.canPlay ? this.canPlay() : true)) this.call();
  }
  pickNext() { const t = this.nextTie(); if (!t || !t.later) return t; const R = this.st.rounds[t.r].filter((x) => !x.winner && x.a && x.b), o = R.find((x) => !x.later); if (o) return o; R.forEach((x) => { x.later = false; }); return t; }
  // call the next tie: a VS card on screen and a !ready check in chat
  call(now0) {
    const T = this.st, t = this.pickNext(), S = this.S(); if (!t) return { error: 'No tie is ready to play' };
    if (T.phase !== 'running') return { error: 'The cup isn\'t running' }; if (T.cur) return { error: 'A tie is already on' }; if (this.battle.phase !== 'idle') return { error: 'Another game is running: wait for it to finish' };
    if (T.owed > 0) T.owed--;
    const gone = (t.out || []).find((k) => k === t.a || k === t.b); if (gone) { this.finish(t, t.a === gone ? t.b : t.a, null, 'walkover'); return { ok: true, msg: 'Walkover' }; }
    const a = this.who(t.a), b = this.who(t.b), need = S.ready && !now0;
    T.cur = { id: t.id, phase: 'ready', ready: [a, b].filter((e) => e.bot).map((e) => e.key), startedAt: Date.now(), endsAt: Date.now() + (need ? S.readySecs * 1000 : 6500), check: need };
    if (!need) T.cur.ready = [];
    this.save(); this.pushState('next');
    const m = '🏆 ' + S.name + ' ' + this.roundOf(t) + ': ' + a.display + ' v ' + b.display + '!' + (need ? ' Both type !ready in the next ' + S.readySecs + 's.' : '');
    this.tell(m); if (need && !T.test) for (const e of [a, b]) if (!e.bot) this.sayTo(e.platform, '@' + e.display + ' your cup tie is up: type !ready');
    return { ok: true, msg: 'Called: ' + this.vs(t) };
  }
  ready(key) { const c = this.st.cur; if (!c || c.phase !== 'ready' || !c.check) return false; const t = this.tie(c.id); if (key !== t.a && key !== t.b) return false; if (!c.ready.includes(key)) { c.ready.push(key); if (c.ready.length === 2) c.endsAt = Math.min(c.endsAt, Math.max(Date.now() + 1500, c.startedAt + 6500));   // the names are always up long enough to read
      this.pushState('ready'); } return true; }
  kickOff() {
    const T = this.st, t = this.tie(T.cur.id), S = this.S(), a = this.who(t.a), b = this.who(t.b), final = t.id !== 'T3' && T.rounds[t.r].length === 1;
    const f = [a, b].map((e) => ({ key: e.key, platform: e.platform, login: e.login, display: e.display }));
    const ok = this.battle.fixture(f, { kicks: final ? T.set.finalKicks : T.set.kicks, cup: S.name, round: this.roundOf(t), label: S.name + ' · ' + this.roundOf(t), boosts: S.boosts, vs: S.versus, look: S.look, silent: T.test }, (r) => this.onResult(t.id, r));
    if (!ok) { T.cur.endsAt = Date.now() + 5000; return; }
    T.cur.phase = 'play'; t.live = true; this.save(); this.pushState('play');
  }
  // from the shootout: { winner: 0 | 1, score: [a, b] } or null when it was cancelled
  onResult(id, r) {
    const T = this.st, t = this.active() ? this.tie(id) : null; if (!t || t.winner || !T.cur || T.cur.id !== id) return; t.live = false; T.cur = null;
    if (!r) { T.nextAt = Date.now() + 20000; if (this.S().pace !== 'timer') T.owed++; this.tell('That tie will be played again.'); this.save(); this.pushState(); return; }
    this.finish(t, r.winner === 0 ? t.a : t.b, r.score, r.sd ? 'sd' : null);
  }
  finish(t, winner, score, how) {
    const T = this.st, S = this.S(), now = Date.now(), final = t.id !== 'T3' && T.rounds[t.r].length === 1;
    t.winner = winner; t.score = score; t.how = how || null; t.at = now; t.live = false; if (T.cur && T.cur.id === t.id) T.cur = null; this.place(t);
    const w = this.who(winner), l = this.who(t.a === winner ? t.b : t.a);
    if (!T.test && this.award && score) { try { this.award(w, l, { points: final ? 0 : S.roundPts, round: this.roundOf(t), cup: S.name }); } catch (e) { console.error('[cup]', e.message); } }
    if (final) {
      T.phase = 'done'; T.nextAt = null; T.champion = winner; T.doneAt = now;
      const rec = { id: T.id, name: S.name, at: now, players: T.entrants.length, champion: w.display, platform: w.platform, runnerUp: l ? l.display : '', score, prize: S.prize };
      if (!T.test) { T.history.unshift(rec); T.history = T.history.slice(0, 30); if (this.onChampion) { try { this.onChampion(w, l, S, rec); } catch (e) { console.error('[cup]', e.message); } } }
      this.tell('🏆 ' + w.display + ' WINS THE ' + S.name + '!' + (score ? ' ' + Math.max(...score) + '-' + Math.min(...score) + ' in the final against ' + l.display + '.' : '') + (S.prize ? ' Prize: ' + S.prize + '.' : ''));
      if (this.feed) this.feed(w.display + ' won the ' + S.name, '#f6d77a');
      this.save(); this.pushState('champion'); return;
    }
    T.nextAt = now + (S.pace === 'timer' ? Math.max(S.bracketSecs + 3, S.gapMins * 60) * 1000 : (S.bracketSecs + 3) * 1000);
    this.save(); this.pushState('advance', { tie: t.id });
    const n = this.pickNext(); if (n && S.pace === 'timer' && S.gapMins > 0) this.tell(w.display + ' is through! Next: ' + this.vs(n) + ' in ' + S.gapMins + ' min.');
  }
  // you logged a match result (W / D / L): play the next few ties
  gameOver() { if (this.st.phase === 'running' && this.S().pace === 'game' && !this.st.test) { this.st.owed = Math.min(this.left().length, this.st.owed + this.S().perGame); this.st.nextAt = Date.now() + 8000; this.save(); this.pushState(); } }
  playNow() { if (this.st.phase === 'join') return this.draw(); if (this.st.phase === 'paused') this.pause(false); if (this.st.cur && this.st.cur.phase === 'ready') { if (this.battle.phase !== 'idle') return { error: 'Another game is running' }; this.kickOff(); return { ok: true, msg: 'Kick-off' }; } return this.call(); }
  pause(on) { const T = this.st; if (on === undefined) on = T.phase !== 'paused'; if (on && T.phase === 'running') { if (T.cur && T.cur.phase === 'ready') T.cur = null; T.phase = 'paused'; } else if (!on && T.phase === 'paused') { T.phase = 'running'; T.nextAt = Date.now() + 5000; if (this.S().pace !== 'timer' && !T.owed) T.owed = 0; } else return { error: 'No cup is running' }; this.save(); this.pushState(); return { ok: true, msg: T.phase === 'paused' ? 'Cup paused' : 'Cup carries on' }; }
  delay(mins) { if (!this.active()) return { error: 'No cup is running' }; this.st.nextAt = Math.max(Date.now(), this.st.nextAt || 0) + (mins || 5) * 60000; this.save(); this.pushState(); return { ok: true, msg: 'Next tie ' + (mins || 5) + ' minutes later' }; }
  // give a tie to someone by hand (an argument, a wrong name...)
  give(id, key) { const t = this.tie(id); if (!t || t.winner || !t.a || !t.b || (key !== t.a && key !== t.b)) return { error: 'That tie can\'t be decided by hand' }; if (t.live) return { error: 'It\'s being played: cancel the battle first' }; if (this.st.cur && this.st.cur.id === id) this.st.cur = null; this.finish(t, key, null, 'hand'); return { ok: true, msg: this.who(key).display + ' goes through' }; }
  cancel() { const T = this.st, was = T.phase; if (T.cur && T.cur.phase === 'play') { T.cur = null; T.phase = 'idle'; try { this.battle.cancel(); } catch (e) { /* ignore */ } } this.st = Object.assign(this.blank(), { id: T.id, history: T.history }); this.save(); this.pushState('hide'); return { ok: true, msg: was === 'idle' ? 'No cup was on' : was === 'done' ? 'Cup cleared' : 'Cup cancelled' }; }
  show(secs) { if (!this.st.rounds.length) return { error: 'The draw hasn\'t been made yet' }; this.pushState('show', { secs: secs || this.S().bracketSecs }); return { ok: true, msg: 'Bracket on screen' }; }
  test(n) {
    const r = this.open({ test: true, secs: 600 }); if (r.error) return r; const want = num(n, 3, 32, Math.min(8, this.S().size));
    const N = ['MilanoMagic', 'DieselDan', 'BoltBetty', 'KickKeeper', 'YTRocket', 'TopBinsTina', 'NutmegNate', 'CopperKid', 'SweeperSam', 'GafferGaz', 'TikiTakaTom', 'OffsideOllie', 'CleanSheetCal', 'RossoneroRob', 'ExtraTimeEd', 'VARchecker', 'KitManKev', 'InjuryTimeIz', 'GoldenBootGus', 'CurvaSud', 'BlueArgyle', 'PogsFan', 'MooseMagnet', 'GearJammer', 'HatTrickHal', 'Trequartista', 'DogsFanFC', 'LateWinnerLiv', 'OneTwoOona', 'StepoverSte', 'BoxToBoxBea', 'PanenkaPete'];
    const save = this.S; this.S = function () { return Object.assign(save.call(this), { size: 32 }); }; try { N.slice(0, want).forEach((x, i) => { this.makeTest(['twitch', 'kick', 'youtube'][i % 3], x, i); this.join(['twitch', 'kick', 'youtube'][i % 3], x, x, { bot: true }); }); return Object.assign(this.draw(), { msg: 'Test cup: made-up names who play by themselves. Nothing is saved to cards.' }); } finally { delete this.S; }
  }

  // ---------- to the screens ----------
  view() {
    const T = this.st, S = this.S(), E = {}; for (const e of T.entrants) E[e.key] = { n: e.display, p: e.platform, o: e.ovr, t: e.tier, s: e.seed || null, av: e.avatar };
    const V = (t) => (t ? { id: t.id, r: t.r, i: t.i, a: t.a, b: t.b, w: t.winner, s: t.score, bye: !!t.bye, how: t.how || null, live: !!t.live } : null), n = this.active() ? this.pickNext() : null;
    return { phase: T.phase, id: T.id, test: T.test, name: S.name, sub: S.sub, look: S.look, colour: S.colour, trophy: S.trophy, prize: S.prize, size: S.size, count: T.entrants.length, first: S.pick === 'first', E, rounds: T.rounds.map((r) => r.map(V)), names: T.rounds.map((r) => roundName(r.length)), third: V(T.third),
      cur: T.cur ? { id: T.cur.id, phase: T.cur.phase, ready: T.cur.ready, endsAt: T.cur.endsAt, check: !!T.cur.check, round: this.roundOf(this.tie(T.cur.id)) } : null, next: n ? { id: n.id, a: n.a, b: n.b, round: this.roundOf(n) } : null, nextAt: T.nextAt, pace: S.pace, owed: T.owed, joinEndsAt: T.joinEndsAt, drawMs: T.drawMs, champion: T.champion, strip: S.strip, where: S.where, bracketSecs: S.bracketSecs, now: Date.now() };
  }
  payload(fx, x) { return Object.assign({ type: 'cup', fx: fx || null }, this.view(), x || {}); }
  pushState(fx, x) { this.push(this.payload(fx, x)); }
  state() {
    const S = this.S(), T = this.st, n = T.phase === 'join' || T.phase === 'idle' || T.phase === 'done' ? S.size : T.entrants.length;
    const plans = [4, 8, 16, 32].map((p) => estimate(p, S));
    return Object.assign(this.view(), { settings: S, looks: LOOKS, entrants: T.entrants, missed: T.missed || [], estimate: estimate(n, S), plans, left: this.left().length, history: T.history, startedAt: T.startedAt });
  }
}
module.exports = { Cup, LOOKS, estimate, seedOrder, roundName, pow2 };
