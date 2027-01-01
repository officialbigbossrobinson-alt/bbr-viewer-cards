// v62 Chat fantasy league: every viewer picks three club players a week, and EA's real match stats score them.
// A pick counts from the next kick-off (so nobody can pick after seeing who scored). Once your team has played a match
// it's locked, and a new !pick is kept for next week. Weeks start on Monday at 6am. Free to play.
// Data: data/fantasy.json. The match comes from lib/eaclubs.js, only ones played while you're live.
const fs = require('fs');
const key = (n) => String(n || '').toLowerCase().replace(/[^a-z0-9]/g, '');
const DAY = 86400000, KICKOFF = 14 * 60000, KEEP = 28 * DAY;   // a match lasts about 14 minutes or more; teams nobody has touched for 4 weeks are dropped
const DEF = { on: true, screen: true, chat: true, ticker: true, remind: true, prize: 3, secs: 14 };
const many = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
const signed = (n) => (n > 0 ? '+' : n < 0 ? '\u2212' : '') + Math.abs(n);
const nth = (n) => n + (n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');

// what one player scored in one match, and why
function score(p, m) {
  const back = /defender|goalkeeper/.test(p.pos), why = []; let n = 0;
  if (p.g) { n += p.g * 5; why.push(many(p.g, 'goal')); }
  if (p.a) { n += p.a * 3; why.push(many(p.a, 'assist')); }
  if (back && m.them === 0) { n += 3; why.push('clean sheet'); }
  if (p.mom) { n += 3; why.push('MOTM'); }
  if (p.r >= 8) { n += 2; why.push('rated ' + p.r.toFixed(1)); }
  if (p.pen) { n -= 3 * p.pen; why.push('gave away ' + (p.pen === 1 ? 'a penalty' : p.pen + ' penalties')); }
  if (p.rc) { n -= 3; why.push('sent off'); }
  const t = why.join(', '); return { n, why: t.charAt(0).toUpperCase() + t.slice(1) };
}
const RULES = 'Goal 5, assist 3, clean sheet 3 (keeper and defenders), man of the match 3, rated 8 or more 2. Penalty given away or red card: minus 3.';

class Fantasy {
  // o: file, cfg, saveCfg, club() -> EaClubs, byKey(k) -> viewer or null, award(v, n) -> points really given, sayAll, feed, story(text), live() -> { on, since }, now()
  constructor(o) {
    Object.assign(this, o); this.now = o.now || Date.now;
    this.d = { week: 0, no: 1, teams: {}, matches: [], done: [], players: {}, past: [], tell: null, reminded: 0 };
    try { Object.assign(this.d, JSON.parse(fs.readFileSync(this.file, 'utf8'))); } catch (e) { /* first time */ }
    this.roll();
  }
  save() { try { const t = this.file + '.tmp'; fs.writeFileSync(t, JSON.stringify(this.d)); fs.renameSync(t, this.file); } catch (e) { console.error('[fantasy] save ' + e.message); } }
  S() { const c = Object.assign({}, DEF, this.cfg().fantasy || {}); c.prize = Math.max(0, Math.min(5, Math.round(+c.prize) || 0)); c.secs = Math.max(6, Math.min(40, Math.round(+c.secs) || DEF.secs)); return c; }
  set(n) { const c = Object.assign({}, this.cfg().fantasy || {}); for (const k of ['on', 'screen', 'chat', 'ticker', 'remind']) if (typeof n[k] === 'boolean') c[k] = n[k]; for (const k of ['prize', 'secs']) if (n[k] != null && n[k] !== '' && isFinite(n[k])) c[k] = +n[k]; this.cfg().fantasy = c; this.saveCfg(); }
  on() { return this.S().on && this.club().S().on; }

  // ---------- weeks ----------
  weekOf(t) { const d = new Date(t - 6 * 3600000); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d.getTime(); }
  roll() {
    const w = this.weekOf(this.now()), D = this.d;
    if (!D.week) { D.week = w; return false; }
    if (w <= D.week) return false;
    this.tidy();
    if (D.matches.length) {
      const T = this.table(), best = T.length && T[0].pts > 0 ? T.filter((r) => r.pts === T[0].pts) : [], prize = this.S().prize, won = [];
      for (const r of best) { const v = this.byKey(r.key); let got = 0; if (v && prize && !v.isBroadcaster && !v.test) got = this.award(v, prize); won.push({ key: r.key, name: r.name, pts: r.pts, got }); }
      D.past.unshift({ no: D.no, week: D.week, matches: D.matches.length, teams: T.length, won, top: T.slice(0, 5).map((r) => ({ name: r.name, pts: r.pts })) }); D.past.length = Math.min(D.past.length, 60);
      if (won.length) { D.tell = { no: D.no, won }; this.feed('Fantasy week ' + D.no + ': ' + won.map((x) => x.name).join(' and ') + ' won with ' + won[0].pts + ' points', '#f6d77a'); }
      D.no++;
    }
    for (const [k, t] of Object.entries(D.teams)) { if (this.now() - t.seen > KEEP) { delete D.teams[k]; continue; } if (t.next) { t.picks = t.next.picks; t.at = t.next.at; delete t.next; } t.pts = 0; t.m = 0; t.last = 0; t.by = {}; }
    D.week = w; D.matches = []; D.players = {}; this.save(); return true;
  }
  // two accounts joined into one card: keep one team, the one that has done best
  tidy() { for (const [k, t] of Object.entries(this.d.teams)) { const v = this.byKey(k); if (!v) continue; t.name = v.display; if (v.key !== k) { const o = this.d.teams[v.key]; if (!o || t.pts > o.pts) this.d.teams[v.key] = t; delete this.d.teams[k]; } } }

  // ---------- picking ----------
  regulars(n) { return this.club().table().slice(0, n || 10).map((r) => r.name); }
  parse(text) {
    const C = this.club(), out = [], add = (r) => out.push({ n: r.name, id: r.id || null });
    if (/,/.test(text)) { for (const q of text.split(',').map((x) => x.trim().replace(/^@/, '')).filter(Boolean)) { const r = this.who(C, q); if (!r) return { bad: q }; add(r); } return { picks: out }; }
    const W = text.split(/\s+/).map((x) => x.replace(/^@/, '')).filter(Boolean);
    for (let i = 0; i < W.length;) { let hit = null; for (let k = Math.min(3, W.length - i); k > 0 && !hit; k--) { const r = this.who(C, W.slice(i, i + k).join(' ')); if (r) hit = [r, k]; } if (!hit) return { bad: W[i] }; add(hit[0]); i += hit[1]; }
    return { picks: out };
  }
  // an EA name, the start of one, or the stream name of someone linked
  who(C, q) { const r = C.find(q); if (r) return r; const v = C.viewers().find((x) => x.ea.ok && [x.login, x.display].some((n) => key(n) === key(q))); return v && key(q) ? C.find(v.ea.name) : null; }
  pick(v, text) {
    this.roll(); text = String(text || '').trim(); const R = this.regulars(10);
    if (R.length < 3) return { error: 'the club players haven\'t loaded yet, try again soon' };
    if (!text) return { error: 'type !pick and three of these: ' + R.join(', ') };
    const q = this.parse(text.slice(0, 200)); if (q.bad) return { error: 'there\'s no "' + q.bad.slice(0, 25) + '" in the club. Type !pick to see who you can have' };
    const P = q.picks, ks = new Set(P.map((p) => key(p.n))); if (P.length !== 3 || ks.size !== 3) return { error: ks.size < P.length ? 'pick three different players' : 'you need three players, that was ' + P.length };
    const D = this.d, t = D.teams[v.key], now = this.now(), names = P.map((p) => p.n).join(', '), same = (L) => L && L.every((p) => ks.has(key(p.n)));
    if (!t) { D.teams[v.key] = { name: v.display, picks: P, at: now, seen: now, pts: 0, m: 0, last: 0, by: {} }; this.save(); return { ok: true, names, msg: names + '. They count from the next kick-off' }; }
    t.seen = now; t.name = v.display;
    if (t.m) {
      if (same(t.picks)) { delete t.next; this.save(); return { ok: true, names, msg: 'you keep ' + names + ' next week too' }; }
      t.next = { picks: P, at: now }; this.save(); return { ok: true, next: true, names, msg: names + ' for next week. This week\'s team has already played' };
    }
    if (!same(t.picks)) { t.picks = P; t.at = now; } this.save(); return { ok: true, names, msg: names + '. They count from the next kick-off' };
  }
  remove(k) { if (!this.d.teams[k]) return { error: 'They have no team' }; const n = this.d.teams[k].name; delete this.d.teams[k]; this.save(); return { ok: true, msg: n + '\'s team is out' }; }

  // ---------- table ----------
  table() {
    const L = Object.entries(this.d.teams).map(([k, t]) => ({ key: k, name: t.name, pts: t.pts, last: t.last, m: t.m, at: t.at, picks: t.picks.map((p) => ({ n: p.n, pts: t.by[key(p.n)] || 0 })), next: t.next ? t.next.picks.map((p) => p.n) : null })).sort((a, b) => b.pts - a.pts || a.at - b.at);
    L.forEach((r, i) => { r.pos = i && L[i - 1].pts === r.pts ? L[i - 1].pos : i + 1; }); return L;
  }
  mine(v) {
    this.roll(); const r = this.table().find((x) => x.key === v.key); if (!r) return null; this.d.teams[v.key].seen = this.now();
    const T = this.d.teams; return 'week ' + this.d.no + ': ' + (r.m ? r.pts + ' point' + (r.pts === 1 ? '' : 's') + ', ' + nth(r.pos) + ' of ' + Object.keys(T).length + ' (' + r.picks.map((p) => p.n + ' ' + p.pts).join(', ') + ')' : r.picks.map((p) => p.n).join(', ') + ', waiting for a match') + (r.next ? '. Next week: ' + r.next.join(', ') : '');
  }
  topLine() { this.roll(); const T = this.table().filter((r) => r.m).slice(0, 5); return T.length ? 'Fantasy week ' + this.d.no + ': ' + T.map((r) => r.pos + '. ' + r.name + ' ' + r.pts).join(' \u00b7 ') : 'Nobody has fantasy points yet this week. Type !pick and three club players to join in.'; }

  // ---------- a match ----------
  match(m, club) {
    if (!this.on()) return null; this.roll(); const D = this.d; if (D.done.includes(m.id)) return null;
    this.tidy(); D.done.push(m.id); if (D.done.length > 300) D.done.shift();
    const before = this.table().filter((r) => r.m)[0], S = m.players.map((p) => Object.assign({ name: p.n, k: key(p.n), id: p.id }, score(p, m)));
    for (const x of S) { const r = D.players[x.k] = D.players[x.k] || { name: x.name, pts: 0 }; r.pts += x.n; }
    let teams = 0;
    for (const t of Object.values(D.teams)) {
      t.last = 0; if (t.at > m.ts - KICKOFF) continue;
      teams++; t.m++;
      for (const p of t.picks) { const x = S.find((y) => y.k === key(p.n) || (p.id && y.id === p.id)); if (x) { if (x.k !== key(p.n)) p.n = x.name; t.by[x.k] = (t.by[x.k] || 0) + x.n; t.last += x.n; } }
      t.pts += t.last;
    }
    D.matches.push({ id: m.id, us: m.us, them: m.them, opp: m.opp, club }); D.last = { us: m.us, them: m.them, opp: m.opp, club, players: S.filter((x) => x.why).sort((a, b) => b.n - a.n).map((x) => ({ name: x.name, why: x.why, n: x.n })) };
    this.save(); const top = this.table().filter((r) => r.m)[0];
    return { teams, top, changed: !!top && (!before || before.key !== top.key), payload: this.payload() };
  }
  // the on-screen panel: last match on the left, the table on the right
  payload() {
    const D = this.d, L = D.last, P = L ? L.players : [], low = P.length > 4 && P[P.length - 1].n < 0;
    return { type: 'fantasy', no: D.no, match: D.matches.length, secs: this.S().secs, last: L ? { us: L.us, them: L.them, opp: L.opp, club: L.club, players: low ? P.slice(0, 3).concat(P.slice(-1)) : P.slice(0, 4) } : null,
      table: this.table().slice(0, 5).map((r) => ({ pos: r.pos, name: r.name, picks: r.picks.map((p) => p.n), last: r.last, pts: r.pts, m: r.m })), teams: Object.keys(D.teams).length, eg: this.regulars(3) };
  }
  tickerItems() {
    const S = this.S(); if (!this.on() || !S.ticker) return []; const T = this.table().filter((r) => r.m), out = [];
    if (T[0] && T[0].pts > 0) out.push(['FANTASY LEAGUE', T[0].name.toUpperCase() + ' LEADS WEEK ' + this.d.no + ' WITH ' + T[0].pts + ' POINT' + (T[0].pts === 1 ? '' : 'S')]);
    const b = Object.values(this.d.players).sort((a, c) => c.pts - a.pts)[0]; if (b && b.pts > 0) out.push(['FANTASY LEAGUE', 'TOP PICK THIS WEEK: ' + b.name.toUpperCase() + ', ' + b.pts + ' POINTS']);
    out.push(['FANTASY LEAGUE', 'TYPE !PICK AND THREE CLUB PLAYERS. IT\'S FREE']); return out;
  }
  // every minute: new week, last week's winner, and one reminder a stream
  tick() {
    this.roll(); if (!this.on()) return; const L = this.live(), D = this.d, S = this.S(), mins = L.on && L.since ? (this.now() - L.since) / 60000 : 0;
    if (D.tell && mins >= 4) {
      const t = D.tell, W = t.won, names = W.map((x) => x.name).join(' and '), got = Math.max(...W.map((x) => x.got)); D.tell = null; D.reminded = L.since; this.save();
      this.story(names + (W.length > 1 ? ' SHARE' : ' WINS') + ' FANTASY WEEK ' + t.no + ' WITH ' + W[0].pts + ' POINTS'); if (S.chat) this.sayAll('Fantasy week ' + t.no + ' goes to ' + names + ' with ' + W[0].pts + ' points' + (got ? ' (+' + got + ' card point' + (got === 1 ? '' : 's') + ')' : '') + '. A new week is on: type !pick and three club players to change your team.');
    } else if (S.chat && S.remind && mins >= 12 && D.reminded !== L.since) { D.reminded = L.since; this.save(); this.sayAll('Fantasy league: type !pick and three of our club players. Their real match stats score you points all week, and it\'s free. You could have ' + this.regulars(6).join(', ') + '.'); }
  }
  state() { this.roll(); const end = new Date(this.d.week + 7 * DAY + 12 * 3600000); end.setHours(6, 0, 0, 0); return { settings: this.S(), ready: this.club().S().on, rules: RULES, no: this.d.no, matches: this.d.matches.length, ends: end.getTime(), table: this.table(), last: this.d.last || null, players: Object.values(this.d.players).sort((a, b) => b.pts - a.pts), past: this.d.past.slice(0, 10), regulars: this.regulars(15) }; }
}
module.exports = { Fantasy, score, RULES, signed };
