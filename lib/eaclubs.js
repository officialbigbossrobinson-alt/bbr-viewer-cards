// v60 Real Pro Clubs stats, straight from EA (the same public data as the Clubs page on ea.com).
// Polls your club's matches and squad. Viewers link their EA name to their card (!ea NAME), then their card shows their
// real games, goals, assists and rating. A match played while you're live can log the result, the scorers, the red cards
// and the GODFATHER meter by itself, and give a few capped card points.
// Data: data/eaclubs.json. Links live on the viewer's card (v.ea) so a backup keeps them.
const fs = require('fs');
const key = (n) => String(n || '').toLowerCase().replace(/[^a-z0-9]/g, '');
const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const TYPES = { leagueMatch: 'League', playoffMatch: 'Playoff', friendlyMatch: 'Friendly' };
const MIN = 60000;
const DEF = { on: true, clubs: [{ id: '2535338', name: 'TheDiamondDogs' }], results: true, reds: true, pens: true, pensMeter: 'godfather', pensEa: 'godfarther2007', points: true, maxPts: 3, chat: true, ticker: true, subsOnly: true };

// EA's event codes: 95 + 213 yellow cards, 94 penalties given away (mapped by community research)
function codes(p) {
  const o = {};
  for (let i = 0; i < 4; i++) for (const s of String(p['match_event_aggregate_' + i] || '').split(',')) { const [k, v] = s.split(':'); if (v > 0) o[k] = (o[k] || 0) + +v; }
  return o;
}
function slim(m, type, cid) {
  const us = (m.clubs || {})[cid], oid = Object.keys(m.clubs || {}).find((k) => k !== cid), them = oid && m.clubs[oid];
  if (!us || !m.matchId) return null;
  const gf = num(us.goals), ga = num(us.goalsAgainst), rc = String(us.result);
  const res = rc === '1' || rc === '16385' ? 0 : rc === '2' || rc === '10' ? 2 : rc === '4' ? 1 : gf > ga ? 0 : gf < ga ? 2 : 1;
  return {
    id: String(m.matchId), ts: num(m.timestamp) * 1000, type, cid: String(cid), us: gf, them: ga, res, dnf: rc === '16385' || rc === '10',
    opp: (them && them.details && them.details.name) || 'Opponent',
    players: Object.entries((m.players || {})[cid] || {}).map(([id, p]) => { const e = codes(p); return { id, n: p.playername || 'Player', pos: p.pos || '', r: num(p.rating), g: num(p.goals), a: num(p.assists), mom: num(p.mom), rc: num(p.redcards), yc: (e[95] || 0) + (e[213] || 0), pen: e[94] || 0 }; })
  };
}

class EaClubs {
  // o: file, cfg, saveCfg, store, fetchJson(url), live() -> { on, since, fc }, apply(match, ctx), changed(), feed(text, colour), R()
  constructor(o) {
    Object.assign(this, o);
    this.d = { since: Date.now(), matches: {}, members: {}, seasons: {} };
    try { Object.assign(this.d, JSON.parse(fs.readFileSync(this.file, 'utf8'))); } catch (e) { /* first time */ }
    this.err = ''; this.checked = 0; this.busy = null; this.idx = null; this.squadAt = {}; this.gap = 350;
  }
  save() { try { const t = this.file + '.tmp'; fs.writeFileSync(t, JSON.stringify(this.d)); fs.renameSync(t, this.file); } catch (e) { console.error('[eaclubs] save ' + e.message); } this.idx = null; }
  S() { const c = Object.assign({}, DEF, this.cfg().eaClubs || {}); c.clubs = (Array.isArray(c.clubs) ? c.clubs : []).filter((x) => x && /^\d{1,12}$/.test(x.id)); c.maxPts = Math.max(0, Math.min(5, num(c.maxPts))); return c; }
  set(n) {
    const c = Object.assign({}, this.cfg().eaClubs || {});
    for (const k of ['on', 'results', 'reds', 'pens', 'points', 'chat', 'ticker', 'subsOnly']) if (typeof n[k] === 'boolean') c[k] = n[k];
    if (n.maxPts != null && isFinite(n.maxPts)) c.maxPts = Math.max(0, Math.min(5, Math.round(+n.maxPts)));
    for (const k of ['pensMeter', 'pensEa']) if (typeof n[k] === 'string') c[k] = n[k].trim().slice(0, 40);
    if (Array.isArray(n.clubs)) c.clubs = n.clubs.filter((x) => x && /^\d{1,12}$/.test(String(x.id))).slice(0, 6).map((x) => ({ id: String(x.id), name: String(x.name || 'Club ' + x.id).slice(0, 40) }));
    this.cfg().eaClubs = c; this.saveCfg(); this.idx = null; if (this.changed) this.changed();
  }

  // ---------- EA ----------
  get(ep, q) { return this.fetchJson('https://proclubs.ea.com/api/fc/' + ep + '?' + new URLSearchParams(Object.assign({ platform: 'common-gen5' }, q))); }
  async search(q) {
    q = String(q || '').trim(); if (!q) return [];
    if (/^\d{3,12}$/.test(q)) { const r = await this.get('clubs/info', { clubIds: q }); return r && r[q] && r[q].name ? [{ id: q, name: r[q].name }] : []; }
    const r = await this.get('currentSeasonLeaderboard/search', { clubName: q });
    return (Array.isArray(r) ? r : []).filter((c) => c.clubId).slice(0, 15).map((c) => ({ id: String(c.clubId), name: c.clubName || '', line: num(c.wins) + ' won, ' + num(c.ties) + ' drawn, ' + num(c.losses) + ' lost, Division ' + (c.currentDivision || '?') }));
  }
  check(force) { if (!this.busy) this.busy = this.poll(force).finally(() => { this.busy = null; }); return this.busy; }
  async poll(force) {
    const S = this.S(); if (!S.on && !force) return { ok: true, added: 0 };
    const fresh = []; let err = '', wait = () => new Promise((r) => setTimeout(r, this.gap));
    for (const c of S.clubs) {
      const first = !(this.d.known || {})[c.id];
      let good = 0;
      for (const type of Object.keys(TYPES)) {
        try {
          const L = await this.get('clubs/matches', { clubIds: c.id, matchType: type, maxResultCount: 10 }); good++;
          for (const m of Array.isArray(L) ? L : []) { const x = slim(m, type, c.id); if (x && !this.d.matches[x.id]) { this.d.matches[x.id] = x; if (!first) fresh.push(x); } }
        } catch (e) { err = err || e.message; }
        await wait();
      }
      if (good === 3) (this.d.known = this.d.known || {})[c.id] = 1;    // the first full look is only a starting point: nothing old is ever logged
      if (force || Date.now() - (this.squadAt[c.id] || 0) > 12 * MIN || fresh.length) {
        try { const r = await this.get('members/stats', { clubId: c.id }); const L = r && Array.isArray(r.members) ? r.members : [];
          if (L.length) { this.squadAt[c.id] = Date.now(); this.d.members[c.id] = L.filter((m) => m && m.name).map((m) => ({ n: m.name, pos: m.favoritePosition || '', apps: num(m.gamesPlayed), g: num(m.goals), a: num(m.assists), r: num(m.ratingAve), mom: num(m.manOfTheMatch), rc: num(m.redCards), cs: num(m.cleanSheetsDef) + num(m.cleanSheetsGK), win: num(m.winRate) })); } } catch (e) { /* EA's squad list comes and goes: keep the last one */ }
        await wait();
        try { const r = await this.get('currentSeasonLeaderboard/search', { clubName: c.name }); const s = (Array.isArray(r) ? r : []).find((x) => String(x.clubId) === c.id); if (s) this.d.seasons[c.id] = { div: num(s.currentDivision), pts: num(s.points), w: num(s.wins), d: num(s.ties), l: num(s.losses), gf: num(s.goals), ga: num(s.goalsAgainst) }; } catch (e) { /* ignore */ }
        await wait();
      }
    }
    const ids = Object.keys(this.d.matches); if (ids.length > 1500) { ids.sort((a, b) => this.d.matches[a].ts - this.d.matches[b].ts); for (const k of ids.slice(0, ids.length - 1500)) delete this.d.matches[k]; }
    this.err = err; if (!err) this.checked = Date.now();
    this.save(); this.autoLink();
    for (const m of fresh.sort((a, b) => a.ts - b.ts)) this.handle(m);
    if (fresh.length) this.save();
    if (this.changed) this.changed();
    return err ? { error: err, added: fresh.length } : { ok: true, added: fresh.length };
  }
  // only matches that finished while this stream is on do anything on stream or to cards
  handle(m) { const L = this.live(); if (!L.on || !L.since || m.ts < L.since) return false; try { this.apply(m, this.S()); m.live = 1; } catch (e) { console.error('[eaclubs] ' + e.stack); } return true; }

  // ---------- who is who ----------
  viewers() { return this.store.all().filter((v) => v.ea && v.ea.name); }
  viewerFor(name, id) { const k = key(name); return this.viewers().find((v) => v.ea.ok && ((id && v.ea.id === id) || key(v.ea.name) === k)) || null; }
  players() {
    if (this.idx) return this.idx;
    const P = new Map(), ids = new Map(), own = new Set(this.S().clubs.map((c) => c.id));
    const row = (n) => { const k = key(n); if (!P.has(k)) P.set(k, { name: n, pos: '', season: null, log: { apps: 0, g: 0, a: 0, rs: 0, rn: 0, mom: 0, rc: 0, yc: 0, pen: 0 }, clubs: [] }); return P.get(k); };
    for (const m of Object.values(this.d.matches).sort((a, b) => b.ts - a.ts)) if (own.has(m.cid)) for (const p of m.players) {
      if (!ids.has(p.id)) ids.set(p.id, p.n);               // newest name wins, so a renamed account stays one player
      const r = row(ids.get(p.id)), L = r.log; r.id = p.id; r.pos = r.pos || p.pos; L.apps++; for (const k of ['g', 'a', 'mom', 'rc', 'yc', 'pen']) L[k] += p[k]; if (p.r > 0) { L.rs += p.r; L.rn++; }
    }
    for (const [cid, L] of Object.entries(this.d.members)) if (own.has(cid)) for (const m of L) {
      const r = row(m.n), s = r.season; r.pos = m.pos || r.pos; r.clubs.push(cid);
      r.season = s ? { apps: s.apps + m.apps, g: s.g + m.g, a: s.a + m.a, mom: s.mom + m.mom, rc: s.rc + m.rc, cs: s.cs + m.cs, r: s.apps + m.apps ? (s.r * s.apps + m.r * m.apps) / (s.apps + m.apps) : 0 } : { apps: m.apps, g: m.g, a: m.a, mom: m.mom, rc: m.rc, cs: m.cs, r: m.r };
    }
    for (const r of P.values()) { const L = r.log; r.best = r.season && r.season.apps ? Object.assign({ src: 'season' }, r.season) : L.apps ? { src: 'saved', apps: L.apps, g: L.g, a: L.a, mom: L.mom, rc: L.rc, r: L.rn ? L.rs / L.rn : 0 } : null; }
    this.idx = P; return P;
  }
  find(name) { const P = this.players(), k = key(name); if (!k) return null; if (P.has(k)) return P.get(k); if (k.length < 3) return null; const L = [...P.entries()].filter(([x]) => x.startsWith(k)); return L.length === 1 ? L[0][1] : null; }
  // what goes on a card: null unless linked and EA knows them
  forCard(v) {
    if (!v.ea || !v.ea.ok || !this.S().on) return null;
    let r = this.players().get(key(v.ea.name)); if (!r && v.ea.id) r = [...this.players().values()].find((x) => x.id === v.ea.id);
    return r && r.best ? { name: r.name, apps: r.best.apps, g: r.best.g, a: r.best.a, r: Math.round(r.best.r * 10) / 10, mom: r.best.mom, pen: r.log.pen } : null;
  }
  // exactly the same name on stream and on EA: linked by itself
  autoLink() {
    let n = 0; const taken = new Set(this.viewers().map((v) => key(v.ea.name)));
    for (const v of this.store.all()) {
      if (v.test) continue;
      if (v.ea && v.ea.ok && !v.ea.id) { const r = this.players().get(key(v.ea.name)); if (r && r.id) { v.ea.id = r.id; n++; } }
      if (v.ea || v.eaNo) continue;
      const r = this.players().get(key(v.login)) || this.players().get(key(v.display)); if (!r || taken.has(key(r.name)) || key(r.name).length < 4) continue;
      v.ea = { name: r.name, id: r.id || null, ok: true, auto: true, at: Date.now() }; taken.add(key(r.name)); n++;
    }
    if (n) this.store.save(); return n;
  }
  // !ea NAME: waits for your OK, unless it's exactly their stream name
  claim(v, name) {
    name = String(name || '').trim().slice(0, 40); if (key(name).length < 3) return { error: 'type !ea and your EA name' };
    const r = this.find(name); if (!r) return { error: 'EA has no "' + name + '" in the club yet. Check the spelling, or try again after a match' };
    const o = this.viewers().find((x) => x.key !== v.key && x.ea.ok && key(x.ea.name) === key(r.name)); if (o) return { error: r.name + ' is already linked to ' + o.display };
    if (v.ea && v.ea.ok && key(v.ea.name) === key(r.name)) return { ok: true, done: true, name: r.name };
    const same = [v.login, v.display].some((x) => key(x) === key(r.name));
    if (v.ea && v.ea.ok && !same) { v.eaAsk = { name: r.name, id: r.id || null, at: Date.now() }; } else v.ea = { name: r.name, id: r.id || null, ok: same, at: Date.now() };
    this.store.save(); if (this.changed) this.changed(); return { ok: true, done: same, name: r.name };
  }
  link(v, name) {
    if (!v) return { error: 'Viewer not found' };
    if (!name) { delete v.ea; delete v.eaAsk; v.eaNo = 1; this.store.save(); return { ok: true, msg: v.display + ' unlinked' }; }
    const r = this.find(name), nm = r ? r.name : String(name).trim().slice(0, 40); if (key(nm).length < 3) return { error: 'Type their EA name' };
    for (const x of this.viewers()) if (x.key !== v.key && key(x.ea.name) === key(nm)) { delete x.ea; x.eaNo = 1; }
    v.ea = { name: nm, id: (r && r.id) || null, ok: true, at: Date.now() }; delete v.eaNo; delete v.eaAsk; this.store.save(); return { ok: true, msg: v.display + ' is ' + nm + ' on EA' + (r ? '' : ' (EA hasn\'t shown them in the club yet)') };
  }
  answer(v, yes) { if (!v) return { error: 'Viewer not found' }; const q = v.eaAsk || (v.ea && !v.ea.ok ? v.ea : null); if (!q) return { error: 'Nothing waiting for ' + v.display }; if (yes) return this.link(v, q.name); if (v.eaAsk) delete v.eaAsk; else delete v.ea; this.store.save(); return { ok: true, msg: 'Said no to ' + v.display }; }
  pending() { return this.store.all().filter((v) => !v.test && (v.eaAsk || (v.ea && !v.ea.ok))).map((v) => ({ key: v.key, display: v.display, platform: v.platform, name: (v.eaAsk || v.ea).name })); }

  // ---------- points: goals, assists, clean sheet, EA's man of the match. Capped per match here and per day with the battles' limit
  pointsFor(p, m) { const S = this.S(); if (!S.points) return 0; return Math.min(S.maxPts, p.g + p.a + (p.mom ? 1 : 0) + (m.them === 0 && /defender|goalkeeper/.test(p.pos) ? 1 : 0)); }
  line(name) {
    const r = this.find(name); if (!r || !r.best) return null; const b = r.best;
    return r.name + (b.src === 'season' ? ' this season' : ' in saved matches') + ': ' + b.apps + ' games, ' + b.g + ' goals, ' + b.a + ' assists, ' + b.r.toFixed(1) + ' rating, ' + b.mom + ' MOTM, ' + b.rc + ' red card' + (b.rc === 1 ? '' : 's') + (r.log.pen ? ', ' + r.log.pen + ' penalt' + (r.log.pen === 1 ? 'y' : 'ies') + ' given away' : '') + '.';
  }
  screen(name) { const r = this.find(name); if (!r || !r.best) return null; const v = this.viewerFor(r.name, r.id), b = r.best, c = this.S().clubs.find((x) => r.clubs.includes(x.id)) || this.S().clubs[0] || {}; return { type: 'eastats', name: r.name, viewer: v ? v.display : '', club: c.name || '', pos: r.pos, src: b.src, rows: [['GAMES', b.apps], ['GOALS', b.g], ['ASSISTS', b.a], ['RATING', b.r.toFixed(1)], ['MOTM', b.mom], ['RED CARDS', b.rc]], secs: 12 }; }
  // v61: the scrolling ticker: club record, the leaders, then the regulars one at a time
  tickerItems() {
    const S = this.S(), out = []; if (!S.on || !S.ticker) return out;
    const many = (n, w) => n + ' ' + w + (n === 1 ? '' : 'S'), nm = (r) => (r.viewer || r.name).toUpperCase();
    for (const c of S.clubs) { const s = this.d.seasons[c.id]; if (s) out.push([c.name.toUpperCase(), (s.div ? 'DIVISION ' + s.div + ', ' : '') + many(s.pts, 'POINT') + ' - WON ' + s.w + ', DRAWN ' + s.d + ', LOST ' + s.l]); }
    const T = this.table(), top = (label, k, f, L) => { const r = (L || T).slice().sort((a, b) => b[k] - a[k])[0]; if (r && r[k] > 0) out.push([label, nm(r) + ' - ' + f(r)]); };
    top('CLUB TOP SCORER', 'g', (r) => many(r.g, 'GOAL') + ' IN ' + many(r.apps, 'GAME'));
    top('MOST CLUB ASSISTS', 'a', (r) => many(r.a, 'ASSIST') + ' IN ' + many(r.apps, 'GAME'));
    top('BEST CLUB RATING', 'r', (r) => r.r.toFixed(1) + ' OVER ' + many(r.apps, 'GAME'), T.filter((r) => r.apps >= 10));
    for (const r of T.slice(0, 20)) out.push(['CLUB STATS', nm(r) + ' - ' + [many(r.apps, 'GAME'), many(r.g, 'GOAL'), many(r.a, 'ASSIST'), r.r.toFixed(1) + ' RATING'].join(', ')]);
    return out;
  }
  table() {
    return [...this.players().values()].filter((r) => r.best).map((r) => { const v = this.viewerFor(r.name, r.id), b = r.best; return { name: r.name, pos: r.pos, src: b.src, apps: b.apps, g: b.g, a: b.a, r: Math.round(b.r * 100) / 100, mom: b.mom, rc: b.rc, pen: r.log.pen, yc: r.log.yc, viewer: v ? v.display : '', key: v ? v.key : '',
      // Ballon d'Or form: rating first, then goals, assists and MOTMs a game. Needs 10 games
      score: b.apps >= 10 ? Math.round((b.r * 10 + (b.g * 12 + b.a * 9 + b.mom * 12) / b.apps) * 10) / 10 : 0 }; }).sort((a, b) => b.apps - a.apps);
  }
  state() {
    const own = new Set(this.S().clubs.map((c) => c.id));
    return { settings: this.S(), error: this.err, checked: this.checked, busy: !!this.busy, table: this.table(), pending: this.pending(), clubs: this.S().clubs.map((c) => Object.assign({}, c, { season: this.d.seasons[c.id] || null, squad: (this.d.members[c.id] || []).length })),
      matches: Object.values(this.d.matches).filter((m) => own.has(m.cid)).sort((a, b) => b.ts - a.ts).slice(0, 20).map((m) => ({ id: m.id, ts: m.ts, type: TYPES[m.type], us: m.us, them: m.them, res: m.res, opp: m.opp, live: !!m.live, note: m.note || '', scorers: m.players.filter((p) => p.g).map((p) => p.n + (p.g > 1 ? ' ' + p.g : '')) })) };
  }
}
module.exports = { EaClubs, slim, key, TYPES };
