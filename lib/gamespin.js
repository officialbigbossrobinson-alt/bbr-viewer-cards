// v49 Formation spin + Position spin: bought with a Power-up / channel points (linked on the Rewards page or on the
// "Formation & position spin" page) or pressed by hand. The wheel lands on one of FC 27's formations / positions.
// Already playing it? 'skip' = it's off the wheel, 'respin' = it can land there, says so on screen and spins again by itself.
// Settings: cfg.gameSpin. What's in use now, who's in which position, history: store.data.gameSpin (survives a restart).
const KINDS = ['formation', 'position'];
// The 29 formations in FC 27 Clubs / Kick Off, back to front, left to right (Ultimate Team uses the same shapes under numbered names)
const F = {
  '3-1-4-2': '3CB CDM LM 2CM RM 2ST', '3-4-1-2': '3CB LM 2CM RM CAM 2ST', '3-4-2-1': '3CB LM 2CM RM 2CAM ST', '3-4-3 Flat': '3CB LM 2CM RM LW ST RW', '3-5-2': '3CB 2CDM LM RM CAM 2ST',
  '4-1-2-1-2 Narrow': 'LB 2CB RB CDM 2CM CAM 2ST', '4-1-2-1-2 Wide': 'LB 2CB RB CDM LM RM CAM 2ST', '4-1-3-2': 'LB 2CB RB CDM LM CM RM 2ST', '4-1-4-1': 'LB 2CB RB CDM LM 2CM RM ST',
  '4-2-1-3': 'LB 2CB RB 2CDM CAM LW ST RW', '4-2-2-2': 'LB 2CB RB 2CDM 2CAM 2ST', '4-2-3-1 Narrow': 'LB 2CB RB 2CDM 3CAM ST', '4-2-3-1 Wide': 'LB 2CB RB 2CDM LM CAM RM ST', '4-2-4': 'LB 2CB RB 2CM LW 2ST RW',
  '4-3-1-2': 'LB 2CB RB 3CM CAM 2ST', '4-3-2-1': 'LB 2CB RB 3CM 2CAM ST', '4-3-3 Attack': 'LB 2CB RB 2CM CAM LW ST RW', '4-3-3 Defend': 'LB 2CB RB 2CDM CM LW ST RW', '4-3-3 Flat': 'LB 2CB RB 3CM LW ST RW',
  '4-3-3 Holding': 'LB 2CB RB CDM 2CM LW ST RW', '4-4-1-1 Midfield': 'LB 2CB RB LM 2CM RM CAM ST', '4-4-2 Flat': 'LB 2CB RB LM 2CM RM 2ST', '4-4-2 Holding': 'LB 2CB RB LM 2CDM RM 2ST',
  '4-5-1 Attack': 'LB 2CB RB LM CM RM 2CAM ST', '4-5-1 Flat': 'LB 2CB RB LM 3CM RM ST',
  '5-2-1-2': 'LB 3CB RB 2CM CAM 2ST', '5-2-3': 'LB 3CB RB 2CM LW ST RW', '5-3-2 Holding': 'LB 3CB RB CDM 2CM 2ST', '5-4-1 Flat': 'LB 3CB RB LM 2CM RM ST'
};
const POSITIONS = ['GK', 'RB', 'CB', 'LB', 'CDM', 'CM', 'CAM', 'RM', 'LM', 'RW', 'LW', 'ST'];
const POS_NAME = { GK: 'Goalkeeper', RB: 'Right back', CB: 'Centre back', LB: 'Left back', CDM: 'Defensive midfield', CM: 'Centre midfield', CAM: 'Attacking midfield', RM: 'Right midfield', LM: 'Left midfield', RW: 'Right wing', LW: 'Left wing', ST: 'Striker' };
const FORMATIONS = Object.keys(F);
// where every player stands: [position, x 0-100 left to right, y 0-100 own goal to theirs]. 11 of them, always in the same order, so the dots can glide.
const Y = { GK: 5, CB: 21, LB: 26, RB: 26, CDM: 39, CM: 51, LM: 56, RM: 56, CAM: 67, LW: 80, RW: 80, ST: 88 };
const X = { LB: 12, RB: 88, LM: 11, RM: 89, LW: 15, RW: 85 };
function dots(name) {
  const out = [['GK', 50, Y.GK]];
  for (const tk of (F[name] || '').split(' ').filter(Boolean)) {
    const m = /^(\d?)([A-Z]+)$/.exec(tk), n = +(m[1] || 1), p = m[2];
    const xs = X[p] != null ? [X[p]] : n === 1 ? [50] : n === 2 ? (p === 'CB' ? [37, 63] : p === 'ST' ? [38, 62] : [35, 65]) : [27, 50, 73];
    for (const x of xs) out.push([p, x, Y[p] + (n === 3 && x === 50 ? (p === 'CB' ? -3 : -2) : 0)]);
  }
  return out;
}
const txt = (x, n) => String(x == null ? '' : x).replace(/\s+/g, ' ').trim().slice(0, n);
const clamp = (x, a, b, d) => { const n = Math.round(+x); return x != null && x !== '' && isFinite(n) ? Math.max(a, Math.min(b, n)) : d; };
const DEF_MSG = {
  formation: '🎡 Formation spin{by}: we\'re playing {pick}{for}!',
  position: '🎡 Position spin{by}: {player} plays {pick}{for}!',
  same: '🎡 {pick} again? Already in use: spinning again!'
};

class GameSpin {
  // o: cfg(), saveCfg(), data (store.data), save(), push(ev), say(msg), feed(text, colour), challenge({name, count, by, platform, source}), boss() -> your name, squad() -> [names]
  constructor(o) { Object.assign(this, o); this.run = null; this.queue = []; this.timer = setInterval(() => this.tick(), 200); if (this.timer.unref) this.timer.unref(); }
  D() { const d = this.data, z = d.gameSpin || (d.gameSpin = {}); z.formation = z.formation || {}; z.position = z.position || {}; z.positions = z.positions || {}; z.history = z.history || []; return z; }
  S() {
    const c = this.cfg().gameSpin || {}, k1 = (k) => { const x = c[k] || {}; return { off: (Array.isArray(x.off) ? x.off : []).filter((n) => (k === 'formation' ? FORMATIONS : POSITIONS).includes(n)), secs: clamp(x.secs, 3, 30, 8), games: clamp(x.games, 0, 20, 1) }; };
    const m = c.msg || {}, msg = {}; for (const k of Object.keys(DEF_MSG)) msg[k] = txt(m[k], 300) || DEF_MSG[k];
    return { formation: k1('formation'), position: k1('position'), same: c.same === 'respin' ? 'respin' : 'skip', who: ['me', 'typed', 'squad', 'pick'].includes(c.who) ? c.who : 'me', player: txt(c.player, 30), taken: c.taken !== false,
      hold: clamp(c.hold, 3, 60, 9), chat: c.chat !== false, sounds: c.sounds !== false, tracker: c.tracker !== false, msg };
  }
  set(n) {
    n = n || {}; const c = Object.assign({}, this.cfg().gameSpin || {});
    for (const k of KINDS) if (n[k] && typeof n[k] === 'object') { c[k] = Object.assign({}, c[k]); for (const f of ['off', 'secs', 'games']) if (n[k][f] !== undefined) c[k][f] = n[k][f]; }
    for (const k of ['same', 'who', 'player']) if (typeof n[k] === 'string') c[k] = n[k];
    for (const k of ['taken', 'chat', 'sounds', 'tracker']) if (typeof n[k] === 'boolean') c[k] = n[k];
    if (n.hold != null) c.hold = n.hold;
    if (n.msg && typeof n.msg === 'object') c.msg = Object.assign({}, c.msg, n.msg);
    this.cfg().gameSpin = c; this.saveCfg(); this.push(this.now()); return this.S();
  }
  all(kind) { return kind === 'formation' ? FORMATIONS : POSITIONS; }
  // who the position is for
  target(o) {
    const S = this.S(), me = this.boss() || 'The Boss'; if (o.player) return txt(o.player, 30);
    // what they typed only counts when it's a name from your squad, so nobody can put any text they like on your stream
    if (S.who === 'typed') { const q = txt(o.input, 40).toLowerCase(); return (q && (this.squad() || []).find((n) => { const l = n.toLowerCase(); return l === q || q.includes(l) || (q.length >= 3 && l.includes(q)); })) || me; }
    if (S.who === 'pick') return S.player || me;
    if (S.who === 'squad') { const L = this.squad() || []; return L.length ? L[Math.floor(Math.random() * L.length)] : me; }
    return me;
  }
  // what counts as "already selected": the formation in use, that player's own position, and (option) positions other people were given
  inUse(kind, player) {
    const D = this.D(); if (kind === 'formation') return D.formation.pick ? [D.formation.pick] : [];
    const out = [], low = String(player || '').toLowerCase();
    for (const [n, x] of Object.entries(D.positions)) if (n === low || this.S().taken) out.push(x.pick);
    return [...new Set(out)];
  }
  pool(kind, player) {
    const S = this.S(), on = this.all(kind).filter((n) => !S[kind].off.includes(n)), used = this.inUse(kind, player), free = on.filter((n) => !used.includes(n));
    return { on, used, free };
  }
  start(kind, o) {
    o = o || {}; if (!KINDS.includes(kind)) return { error: 'Unknown spin' };
    if (this.run && this.run.phase === 'spin') { if (this.queue.length >= 10) return { error: 'Too many spins waiting' }; this.queue.push([kind, o]); return { ok: true, queued: this.queue.length, msg: 'Already spinning: this one is next' }; }
    const S = this.S(), player = kind === 'position' ? this.target(o) : null, P = this.pool(kind, player);
    if (!P.on.length) return { error: 'Every ' + kind + ' is switched off: tick at least one' };
    const L = S.same === 'skip' || (o.tries || 0) >= 2 ? (P.free.length ? P.free : P.on) : P.on;   // never more than two "already in use" landings in a row
    const pick = L[Math.floor(Math.random() * L.length)], same = P.used.includes(pick) && P.free.length > 0;
    const now = Date.now();
    this.run = { id: (this.D().n = (this.D().n || 0) + 1), kind, pick, same, player, by: txt(o.by, 30) || null, platform: o.platform || null, source: o.source || null, test: !!o.test, tries: o.tries || 0, respin: !!o.respin, phase: 'spin', names: L.slice(), startedAt: now, endsAt: now + S[kind].secs * 1000 };
    this.save(); this.push(this.payload());
    return { ok: true, msg: (kind === 'formation' ? 'Formation' : 'Position') + ' spin' + (player ? ' for ' + player : '') + ': ' + L.length + ' on the wheel' };
  }
  tick() {
    const r = this.run; if (!r) return; const now = Date.now();
    if (r.phase === 'spin' && now >= r.endsAt) return this.land();
    if (r.phase === 'same' && now >= r.until) { this.run = null; this.start(r.kind, { by: r.by, platform: r.platform, source: r.source, test: r.test, player: r.player, respin: r.respin, tries: r.tries + 1 }); return; }
    if (r.phase === 'land' && now >= r.until) { this.run = null; this.push(this.now()); const q = this.queue.shift(); if (q) this.start(q[0], q[1]); }
  }
  fill(t, r, games) {
    const v = { pick: r.kind === 'position' ? r.pick + ' (' + POS_NAME[r.pick] + ')' : r.pick, by: r.by ? ' from ' + r.by : '', player: r.player || '', for: games ? ' for ' + (games === 1 ? 'the next game' : 'the next ' + games + ' games') : '' };
    return String(t).replace(/\{(\w+)\}/g, (m, k) => (v[k] != null ? v[k] : m));
  }
  land() {
    const r = this.run, S = this.S(), now = Date.now(), D = this.D(), games = S[r.kind].games;
    if (r.same) { r.phase = 'same'; r.until = now + 2600; this.push(this.payload()); if (S.chat && !r.test) this.say(this.fill(S.msg.same, r, 0)); return; }
    r.phase = 'land'; r.until = now + S.hold * 1000;
    if (!r.test) {
      const rec = { pick: r.pick, by: r.by, at: now, left: games };
      if (r.kind === 'formation') { if (D.formation.hand) D.baseF = D.formation.pick; D.formation = rec; }
      else { const was = D.positions[r.player.toLowerCase()]; if (was && was.hand) (D.baseP = D.baseP || {})[r.player.toLowerCase()] = was.pick; D.positions[r.player.toLowerCase()] = Object.assign({ player: r.player }, rec); D.position = Object.assign({ player: r.player }, rec); }
      D.history.unshift({ kind: r.kind, pick: r.pick, player: r.player, by: r.by, at: now, respin: r.respin || r.tries > 0 }); D.history = D.history.slice(0, 40);
      if (S.tracker && games > 0 && this.challenge) { this.drop(r.kind, r.player); D[r.kind === 'formation' ? 'chF' : 'chP:' + r.player.toLowerCase()] = this.challenge({ name: r.kind === 'formation' ? 'FORMATION ' + r.pick : (r.player === this.boss() ? '' : r.player.toUpperCase() + ': ') + 'PLAY ' + r.pick, count: games, by: r.by, platform: r.platform, source: r.source || (r.kind + ' spin') }); }
      if (S.chat) this.say(this.fill(S.msg[r.kind], r, games));
      if (this.feed) this.feed((r.kind === 'formation' ? 'Formation: ' : r.player + ' plays: ') + r.pick + (r.by ? ' (' + r.by + ')' : ''), '#7ee0ff');
      this.save();
    }
    this.push(this.payload());
  }
  // a respin replaces the old one's entry in the challenge tracker instead of adding a second one
  drop(kind, player) { const D = this.D(), k = kind === 'formation' ? 'chF' : 'chP:' + String(player || '').toLowerCase(); if (D[k] && this.unchallenge) this.unchallenge(D[k]); delete D[k]; }
  respin(kind) {
    const D = this.D(), cur = kind === 'formation' ? D.formation : D.position;
    if (this.run && this.run.phase !== 'spin') { const r = this.run; this.run = null; if (r.kind === kind) return this.start(kind, { by: r.by, player: r.player, platform: r.platform, source: r.source, test: r.test, respin: true }); }
    return this.start(kind, { by: cur.by, player: cur.player, respin: true });
  }
  stop() { const had = !!this.run; this.run = null; this.queue = []; this.push(this.now()); return { ok: true, msg: had ? 'Spin stopped' : 'Nothing was spinning' }; }
  // tell it what you're using now (so the wheel knows what "already selected" means), or clear it
  using(kind, pick, player) {
    const D = this.D();
    if (kind === 'formation') { if (pick && !FORMATIONS.includes(pick)) return { error: 'Unknown formation' }; D.formation = pick ? { pick, at: Date.now(), hand: true } : {}; D.baseF = pick || null; }
    else { if (pick && !POSITIONS.includes(pick)) return { error: 'Unknown position' }; const n = txt(player, 30) || this.boss() || 'The Boss'; if (pick) { D.positions[n.toLowerCase()] = { player: n, pick, at: Date.now(), hand: true }; } else delete D.positions[n.toLowerCase()]; if (D.position.player && D.position.player.toLowerCase() === n.toLowerCase()) D.position = pick ? { player: n, pick, at: Date.now() } : {}; }
    this.save(); this.push(this.now()); return { ok: true, msg: 'Saved' };
  }
  // a game finished (W / D / L): count down how long it lasts
  gameOver() {
    const D = this.D(); let ch = false; const dn = (x) => { if (x && x.pick && x.left > 0) { x.left--; ch = true; return x.left === 0; } return false; };
    if (dn(D.formation)) D.formation = D.baseF ? { pick: D.baseF, hand: true } : {};   // back to your usual one
    for (const [k, x] of Object.entries(D.positions)) if (dn(x)) { const b = (D.baseP || {})[k]; if (b) D.positions[k] = { player: x.player, pick: b, hand: true }; else delete D.positions[k]; if (D.position.player === x.player) D.position = {}; }
    if (ch) { this.save(); this.push(this.now()); }
  }
  // a new stream: anything from last stream's spins is over, your own usual formation / positions stay
  newStream() { const D = this.D(); if (!D.formation.hand) D.formation = D.baseF ? { pick: D.baseF, hand: true } : {}; D.position = {}; for (const [k, x] of Object.entries(D.positions)) if (!x.hand) { const b = (D.baseP || {})[k]; if (b) D.positions[k] = { player: x.player, pick: b, hand: true }; else delete D.positions[k]; } delete D.chF; for (const k of Object.keys(D)) if (/^chP:/.test(k)) delete D[k]; this.save(); this.push(this.now()); }
  payload() { const r = this.run, S = this.S(); if (!r) return this.now(); return Object.assign({ type: 'gamespin', now: Date.now(), sounds: S.sounds, hold: S.hold * 1000, spinMs: r.endsAt - r.startedAt, posName: r.kind === 'position' ? POS_NAME[r.pick] : null, dots: r.kind === 'formation' ? Object.fromEntries(r.names.concat(r.pick).map((n) => [n, dots(n)])) : null, games: S[r.kind].games }, r); }
  now() { return { type: 'gamespin', phase: 'idle', now: Date.now() }; }
  state() {
    const D = this.D(); return { settings: this.S(), defaults: DEF_MSG, formations: FORMATIONS.map((n) => ({ name: n, dots: dots(n) })), positions: POSITIONS.map((n) => ({ id: n, name: POS_NAME[n] })), using: { formation: D.formation, positions: Object.values(D.positions) },
      run: this.run ? { kind: this.run.kind, phase: this.run.phase, pick: this.run.phase === 'spin' ? null : this.run.pick, player: this.run.player } : null, waiting: this.queue.length, history: D.history.slice(0, 15), boss: this.boss(), squad: this.squad() };
  }
}
module.exports = { GameSpin, FORMATIONS, POSITIONS, POS_NAME, dots, KINDS };
