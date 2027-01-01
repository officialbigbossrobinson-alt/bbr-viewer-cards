// Monthly draw: "Watch 2 hours of a stream, get a ticket. At the end of the month every ticket goes in one big draw."
//  - Each month starts again. Higher cards start the month with more tickets (from the first stream they turn up to).
//  - Channel targets (subs, bits) give EVERYONE with a ticket extra ones, whoever paid. Nobody buys better odds that way.
//  - Personal extras for your own subs or bits are OFF to start with. When they're on, anyone can get the same extras free with
//    !freetickets. The two can't be separated: in the UK a draw where paying gets you better odds needs an equal free way in.
//  - These tickets have nothing to do with the tier giveaway tickets (v.td) or the old prize pot (v.tk).
// On each viewer: v.md = { 'YYYY-MM': { s: { streamNo: minutes }, b: best card level seen, g: by hand, gg: ever given, ps: own subs, pb: own bits, f: used the free way } }
// Everything is worked out from that, so changing a setting changes the whole month for everyone at once.
// Settings: cfg.monthDraw. Totals, the running draw and past winners: data/monthdraw.json. The wheel and !claim are the normal spin.
const fs = require('fs');
const TIERS = ['bronze', 'silver', 'gold', 'diamond', 'legend'];
const NAME = { bronze: 'Bronze', silver: 'Silver', gold: 'Gold', diamond: 'Diamond', legend: 'Legend' };
const START = { bronze: 0, silver: 1, gold: 2, diamond: 3, legend: 5 };
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const KEEP = 3;   // months of tickets kept on each card
const txt = (x, n) => String(x == null ? '' : x).replace(/\s+/g, ' ').trim().slice(0, n);
const num = (x, a, b, d) => { const n = Math.round(+x); return x != null && x !== '' && isFinite(n) ? Math.max(a, Math.min(b, n)) : d; };
const pl = (n, w) => n.toLocaleString('en-GB') + ' ' + w + (n === 1 ? '' : 's');
const ppl = (n) => n + (n === 1 ? ' person' : ' people');
const ym = (at) => { const d = new Date(at); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); };
const shift = (k, n) => { const [y, m] = k.split('-').map(Number); return ym(new Date(y, m - 1 + n, 1, 12).getTime()); };
const label = (k) => MONTHS[+k.slice(5) - 1];
const DEMO = ['MilanoMagic', 'DieselDan', 'BoltBetty', 'KickKeeper', 'YTRocket', 'TopBinsTina', 'NutmegNate', 'CopperKid', 'SweeperSam', 'GafferGaz'];

class MonthDraw {
  // o: cfg(), saveCfg(), file, push(ev), say(platform, msg), sayAll(msg), feed(text, colour), viewer(platform, login) -> primary | null, byKey(key), viewers() -> [v],
  //    search(q) -> [v], card(v) -> { tier }, hasCard(v), saveStore(), spin, streamNo(), streamStart() -> time | 0, blocked() -> reason | null, other() -> true while a tier giveaway runs, onWin(v, { label, prize })
  constructor(o) {
    Object.assign(this, o); this.st = { months: {}, done: {}, history: [], gifts: [], run: this.idle() }; this.newT = []; this.inQ = {}; this.cd = {};
    try { Object.assign(this.st, JSON.parse(fs.readFileSync(this.file, 'utf8'))); } catch (e) { /* first time */ }
    this.timer = setInterval(() => { try { this.tick(); } catch (e) { console.error('[mdraw]', e.message); } }, 500); if (this.timer.unref) this.timer.unref();
  }
  idle() { return { phase: 'idle', id: ((this.st && this.st.run && this.st.run.id) || 0), month: null, prize: '', test: false, want: 1, entries: {}, banned: [], endsAt: null, spinAt: null, winners: [] }; }
  S() {
    const c = this.cfg().monthDraw || {}, start = {}; for (const t of TIERS) start[t] = num((c.start || {})[t], 0, 50, START[t]);
    return { on: c.on !== false && !this.blocked(), prize: txt(c.prize, 60), winners: num(c.winners, 1, 5, 1), mins: num(c.mins, 1, 60, 10), hours: Math.max(0.5, Math.min(12, +c.hours || 2)), every: c.every === true, start,
      goals: c.goals !== false, goalSubs: num(c.goalSubs, 0, 10000, 25), goalBits: num(c.goalBits, 0, 1e7, 5000), goalTickets: num(c.goalTickets, 1, 20, 1), goalMax: num(c.goalMax, 1, 50, 5),
      paid: c.paid === true, paidSubs: num(c.paidSubs, 0, 100, 1), paidBits: num(c.paidBits, 0, 1e6, 500), paidTickets: num(c.paidTickets, 1, 20, 1), paidMax: num(c.paidMax, 1, 50, 5),
      auto: c.auto === true, autoSpin: c.autoSpin !== false, chat: c.chat !== false, tellNew: c.tellNew !== false, strip: c.strip !== false };
  }
  set(n) {
    n = n || {}; const c = Object.assign({}, this.cfg().monthDraw || {});
    for (const k of ['on', 'every', 'goals', 'paid', 'auto', 'autoSpin', 'chat', 'tellNew', 'strip']) if (typeof n[k] === 'boolean') c[k] = n[k];
    for (const k of ['winners', 'mins', 'hours', 'goalSubs', 'goalBits', 'goalTickets', 'goalMax', 'paidSubs', 'paidBits', 'paidTickets', 'paidMax']) if (n[k] != null && n[k] !== '' && isFinite(+n[k])) c[k] = +n[k];
    if (typeof n.prize === 'string') c.prize = txt(n.prize, 60);
    if (n.start && typeof n.start === 'object') { c.start = Object.assign({}, c.start); for (const t of TIERS) if (n.start[t] != null && n.start[t] !== '' && isFinite(+n.start[t])) c.start[t] = +n.start[t]; }
    this.cfg().monthDraw = c; this.saveCfg(); this.goalSync(); this.push(this.payload()); return this.S();
  }
  save() { try { fs.writeFileSync(this.file, JSON.stringify(this.st)); } catch (e) { /* disk busy */ } }
  // chat only hears about the draw once you've typed a prize. Tickets are counted from day one either way.
  live() { const S = this.S(); return S.on && !!S.prize; }

  // ---------- which month ----------
  // A stream belongs to the month it started in, even past midnight. Once a month is drawn, anything earned after that counts for the next one.
  now() { let k = ym(this.streamStart() || Date.now()); while (this.st.done[k]) k = shift(k, 1); return k; }
  // last month is still waiting to be drawn (the draw happens early in the new month)
  late() { const k = shift(ym(this.streamStart() || Date.now()), -1); return !this.st.done[k] && k < this.now() && this.viewers().some((v) => this.total(v, k) > 0) ? k : null; }
  target() { return this.busy() && !this.st.run.test ? this.st.run.month : this.late() || this.now(); }

  // ---------- tickets ----------
  rec(v, k, make) {
    k = k || this.now(); if (v.md && v.md[k]) return v.md[k]; if (!make) return null;
    v.md = v.md || {}; v.md[k] = { s: {}, b: -1, g: 0 }; for (const x of Object.keys(v.md).sort().slice(0, -KEEP)) delete v.md[x]; return v.md[k];
  }
  rank(v) { return this.hasCard(v) ? Math.max(0, TIERS.indexOf((this.card(v) || {}).tier)) : -1; }
  ok(v) { return v && !v.test && !v.isBroadcaster; }
  // where somebody's tickets come from
  parts(v, k) {
    k = k || this.now(); const S = this.S(), r = this.rec(v, k), p = { start: 0, watched: 0, goals: 0, extra: 0, hand: 0, total: 0, mins: 0 }; if (!r || !this.ok(v)) return p;
    const need = S.hours * 60; for (const m of Object.values(r.s)) p.watched += S.every ? Math.floor(m / need) : m >= need ? 1 : 0; p.mins = r.s[this.streamNo()] || 0;
    if (r.b >= 0) p.start = S.start[TIERS[r.b]];
    if (S.paid) p.extra = Math.min(S.paidMax, r.f ? S.paidMax : (S.paidSubs ? Math.floor((r.ps || 0) / S.paidSubs) * S.paidTickets : 0) + (S.paidBits ? Math.floor((r.pb || 0) / S.paidBits) * S.paidTickets : 0));
    p.hand = r.g || 0; if (p.start + p.watched + p.extra > 0 || r.gg) p.goals = this.goalNow(k);
    p.total = Math.max(0, p.start + p.watched + p.extra + p.goals + p.hand); return p;
  }
  total(v, k) { return this.parts(v, k).total; }
  // run f (which changes what someone did this month) and tell them if that was worth a ticket
  note(v, f) { const was = this.total(v); f(this.rec(v, null, true)); const n = this.total(v) - was; if (n > 0) this.tellNew(v); return n; }
  see(v, r) { r.b = Math.max(r.b, this.rank(v)); }
  // called every 5 minutes for everyone watching (once per person, however many platforms they're on)
  watched(v, mins) { const no = this.streamNo(); if (!no || !this.S().on || !this.ok(v)) return 0; return this.note(v, (r) => { r.s[no] = (r.s[no] || 0) + mins; this.see(v, r); }); }
  // turned up, or their card went up a level
  here(v) { if (!this.streamNo() || !this.S().on || !this.ok(v)) return 0; const was = this.rec(v); if (was && was.b >= this.rank(v)) return 0; return this.note(v, (r) => this.see(v, r)); }
  // subs / gifted subs / bits, Kicks and Super Chats (100 = about £1). v is null for anonymous support, which still counts for the channel targets
  support(v, kind, n) {
    n = Math.round(+n) || 0; if (!(n > 0) || !this.S().on) return; const k = this.now(), M = this.month(k); M[kind] += n;
    if (v && this.ok(v)) this.note(v, (r) => { const p = kind === 'subs' ? 'ps' : 'pb'; r[p] = (r[p] || 0) + n; });
    const was = M.told || 0, now = this.goalNow(k); M.told = Math.max(was, now); this.save();
    if (now > was && this.live()) {
      if (this.S().chat) this.sayAll('🎯 Target hit! Everyone with a ticket for the ' + label(k) + ' draw just got ' + (now - was === 1 ? 'an extra one' : pl(now - was, 'extra ticket')) + ', free. Type ' + this.word() + ' to see yours.');
      if (this.feed) this.feed(label(k) + ' draw: target hit, everyone gets +' + (now - was), '#ffd23f'); this.push(this.payload('goal', { add: now - was }));
    }
  }
  month(k) { return this.st.months[k] || (this.st.months[k] = { subs: 0, bits: 0, told: 0 }); }
  goalNow(k) { const S = this.S(), M = this.st.months[k]; if (!S.goals || !M) return 0; return Math.min(S.goalMax, ((S.goalSubs ? Math.floor(M.subs / S.goalSubs) : 0) + (S.goalBits ? Math.floor(M.bits / S.goalBits) : 0)) * S.goalTickets); }
  goalSync() { const k = this.now(), M = this.month(k); M.told = this.goalNow(k); this.save(); }   // a changed target is never announced as if it was just hit
  tellNew(v) {
    const S = this.S(); if (!this.live() || !S.chat || !S.tellNew) return; if (!this.newT.some((x) => x.key === v.key)) this.newT.push({ key: v.key, display: v.display, platform: v.platform });
    if (!this.newTimer) { this.newTimer = setTimeout(() => {
      this.newTimer = null; const P = {}; for (const x of this.newT.splice(0)) (P[x.platform] = P[x.platform] || []).push('@' + x.display);
      for (const [pf, N] of Object.entries(P)) this.say(pf, N.slice(0, 8).join(' ') + (N.length > 8 ? ' and ' + (N.length - 8) + ' more' : '') + ' got a ticket for the ' + label(this.now()) + ' draw! Type ' + this.word() + ' to see yours.');
    }, 20000); if (this.newTimer.unref) this.newTimer.unref(); }
  }

  // ---------- the words ----------
  word() { return this.tierTickets() ? '!monthly' : '!tickets'; }   // the tier giveaways own !tickets while they use tickets
  hrs() { const h = this.S().hours; return h === 1 ? '1 hour' : h + ' hours'; }
  pitch() { return (this.S().every ? 'Every ' + this.hrs() + ' you watch is a ticket' : 'Watch ' + this.hrs() + ' of a stream, get a ticket') + '. At the end of the month, every ticket goes in one big draw.'; }
  startLine() { const S = this.S(); return TIERS.filter((t) => S.start[t]).map((t) => NAME[t] + ' ' + S.start[t]).join(', '); }
  goalLine() { const S = this.S(), L = [S.goalSubs ? pl(S.goalSubs, 'sub') : '', S.goalBits ? pl(S.goalBits, 'bit') : ''].filter(Boolean); return S.goals && L.length ? 'Every ' + L.join(' or ') + ' the channel gets this month gives everyone with a ticket ' + S.goalTickets + ' more, up to ' + S.goalMax : ''; }
  freeLine() { const S = this.S(); return 'Type !freetickets once a month for ' + pl(S.paidMax, 'extra ticket') + ', free'; }
  paidLine() { const S = this.S(), L = [S.paidSubs ? pl(S.paidSubs, 'sub') : '', S.paidBits ? pl(S.paidBits, 'bit') : ''].filter(Boolean); return L.length ? 'every ' + L.join(' or ') + ' you give is ' + pl(S.paidTickets, 'extra ticket') + ', up to ' + S.paidMax : ''; }
  explain() {
    const S = this.S(), sl = this.startLine(), gl = this.goalLine();
    return { pitch: this.pitch(), steps: [S.every ? 'Watch. Every ' + this.hrs() + ' is a ticket' : 'Watch ' + this.hrs() + ' of a stream, get a ticket', 'Do it all month: more tickets, better chance', S.auto ? 'One big draw at the end of the month' : 'Type !enter at the big draw'],
      panel: 'MONTHLY DRAW' + (S.prize ? ': ' + S.prize : '') + '\n' + this.pitch() + '\n\n' + (sl ? 'Your card gives you a head start each month: ' + sl + '.\n' : '') + (gl ? gl + '.\n' : '') +
        (S.paid ? 'Extra tickets: ' + this.freeLine().replace(/^T/, 't') + '. Or ' + (this.paidLine() || 'support the channel') + '. Both count exactly the same.\n' : '') +
        (S.auto ? 'Everyone with a ticket is in the draw. Be in chat to claim it.' : 'When the draw opens, type !enter and all your tickets go in.') + ' Type ' + this.word() + ' to see yours.\nYou need to follow the channel to enter. Tickets start again each month. One prize per person.\n\nFree to enter, no purchase needed. This draw is run by me. Twitch, Kick and YouTube do not sponsor or endorse it and are not responsible for it.' };
  }
  mine(v) {
    const k = this.target(), S = this.S(), p = this.parts(v, k), b = [[p.start, 'for your card'], [p.watched, 'from watching'], [p.goals, 'from channel targets'], [p.extra, 'extra'], [p.hand > 0 ? p.hand : 0, 'given to you']].filter((x) => x[0] > 0), need = S.hours * 60, left = S.every ? need - (p.mins % need) : need - p.mins;
    return 'you have ' + pl(p.total, 'ticket') + ' for the ' + label(k) + ' draw' + (b.length > 1 ? ' (' + b.map((x) => x[0] + ' ' + x[1]).join(', ') + ')' : '') + '.' + (this.streamNo() && k === this.now() ? left > 0 ? ' Watch ' + (left >= 60 ? Math.floor(left / 60) + 'h ' + (left % 60 ? left % 60 + 'm' : '') : left + 'm').trim() + ' more today for another.' : ' You\'ve got today\'s ticket.' : '') + (S.paid && !(this.rec(v, k) || {}).f && p.extra < S.paidMax ? ' ' + this.freeLine() + '.' : '');
  }

  // ---------- chat ----------
  once(k, ms, f) { const n = Date.now(); if (this.cd[k] && n - this.cd[k] < ms) return; this.cd[k] = n; if (Object.keys(this.cd).length > 3000) this.cd = { [k]: n }; if (this.S().chat) f(); }
  chat(platform, e, text) {
    const w = String(text || '').trim().toLowerCase().split(/\s+/)[0]; if (!['!enter', '!ticket', '!tickets', '!monthly', '!freetickets'].includes(w)) return false; const S = this.S(), R = this.st.run, open = R.phase === 'open' && !R.test;
    if (!S.on || (!open && !this.live())) return false;
    if (w === '!enter' && !open) return false; if ((w === '!ticket' || w === '!tickets') && (this.other() || this.tierTickets())) return false; if (w === '!freetickets' && !S.paid) return false;
    const v = this.viewer(platform, e.login), me = '@' + (e.display || e.login); if (!v || v.isBroadcaster) return true;
    if (!this.hasCard(v)) { this.once('nocard' + v.key, 60000, () => this.say(platform, me + ' follow the channel to be in the ' + label(this.target()) + ' draw. ' + (this.total(v, this.target()) ? 'Your tickets are saved and waiting.' : 'Your watch time is already counting.'))); return true; }
    this.here(v);
    if (w === '!freetickets') {
      const r = this.rec(v, this.target(), true); if (!r.f) { r.f = true; this.see(v, r); this.saveStore(); const x = this.st.run.entries[v.key]; if (open && x) { x.w = this.total(v, R.month); this.save(); } this.say(platform, me + ' done, free extras added: ' + this.mine(v)); } else this.once('free' + v.key, 15000, () => this.say(platform, me + ' you\'ve had this month\'s free extras: ' + this.mine(v))); return true;
    }
    this.saveStore(); if (w !== '!enter') { this.once('bal' + v.key, 15000, () => this.say(platform, me + ' ' + this.mine(v))); return true; }
    const r = this.enter(platform, e, v); if (r.quiet) return true;
    if (r.ok) {
      const q = this.inQ[platform] || (this.inQ[platform] = { n: [], t: null }); q.n.push(me + ' (' + r.w + ')');
      if (!q.t) q.t = setTimeout(() => { delete this.inQ[platform]; if (this.st.run.id !== R.id || this.st.run.phase === 'idle') return; for (let i = 0; i < q.n.length; i += 8) this.say(platform, q.n.slice(i, i + 8).join(' ') + ' you\'re in with all your tickets. Good luck!'); }, 3000);
    } else this.once('no' + v.key, 15000, () => this.say(platform, me + ' ' + r.msg));
    return true;
  }
  enter(platform, e, v) {
    const R = this.st.run; if (R.entries[v.key] || R.banned.includes(v.key)) return { quiet: true }; const w = this.total(v, R.month);
    if (!w) return { msg: 'you need a ticket for this one. ' + this.pitch() };
    R.entries[v.key] = { key: platform + ':' + String(e.login).toLowerCase(), platform, login: String(e.login).toLowerCase(), display: txt(e.display || e.login, 30), w, at: Date.now() };
    this.save(); this.push(this.payload('in')); return { ok: true, w };
  }

  // ---------- your buttons ----------
  busy() { return ['open', 'closed'].includes(this.st.run.phase); }
  count() { return Object.keys(this.st.run.entries).length; }
  tickets() { return Object.values(this.st.run.entries).reduce((a, x) => a + x.w, 0); }
  clearWheel() { if (this.spin.st.phase !== 'idle' && !this.spin.busy()) this.spin.hide(); }
  open(o) {
    o = o || {}; const S = this.S(); if (!S.on) return { error: this.blocked() || 'The monthly draw is switched off' };
    if (this.busy()) return { error: 'The draw is already running: finish or cancel it first' }; if (this.other()) return { error: 'A tier giveaway is running: finish or cancel it first' }; if (this.spin.busy()) return { error: 'The wheel is busy with another giveaway' };
    const prize = S.prize, k = this.target(), L = o.test ? [] : this.viewers().filter((v) => this.hasCard(v) && this.total(v, k) > 0);
    if (!prize && !o.test) return { error: 'Type the prize first' }; if (!o.test && !L.length) return { error: 'Nobody has a ticket for ' + label(k) + ' yet' };
    this.clearWheel(); const auto = S.auto && !o.test;
    this.st.run = Object.assign(this.idle(), { id: this.st.run.id + 1, phase: 'open', month: k, prize: prize || 'Example prize', test: !!o.test, want: o.test ? 1 : S.winners, endsAt: Date.now() + (o.secs || S.mins * 60) * 1000 }); const R = this.st.run;
    if (o.test) DEMO.forEach((x, i) => { R.entries['test:' + x] = { key: 'test:' + x.toLowerCase(), platform: ['twitch', 'kick', 'youtube'][i % 3], login: x.toLowerCase(), display: x, w: 1 + (i * 3) % 7, at: Date.now() }; });
    if (auto) for (const v of L) R.entries[v.key] = { key: v.key, platform: v.platform, login: v.login, display: v.display, w: this.total(v, k), at: Date.now() };
    this.save(); this.push(this.payload('open'));
    if (!o.test && S.chat) this.sayAll('🎟 THE ' + label(k).toUpperCase() + ' DRAW IS OPEN: ' + R.prize + (R.want > 1 ? ' (' + R.want + ' winners)' : '') + '! ' + (auto ? 'Everyone with a ticket is in. Stay in chat to claim it.' : 'Type !enter and all your tickets go in. You have ' + pl(S.mins, 'minute') + '.') + ' ' + this.word() + ' shows yours.' + (S.paid ? ' ' + this.freeLine() + '.' : ' Free to enter.'));
    if (this.feed) this.feed(label(k) + ' draw open' + (o.test ? ' (test)' : ': ' + R.prize), '#ffd23f'); return { ok: true, msg: o.test ? 'Test draw: made-up names, nothing is saved' : 'The ' + label(k) + ' draw is open' };
  }
  close(spinNow) {
    const R = this.st.run, S = this.S(); if (R.phase !== 'open') return { error: 'The draw isn\'t open' };
    if (!R.test) for (const [key, x] of Object.entries(R.entries)) { const v = this.byKey(key), w = v ? this.total(v, R.month) : 0; if (w) x.w = w; else delete R.entries[key]; }   // tickets that came in while it was open count too, free or not
    if (!this.count()) { if (!R.test && S.chat) this.sayAll('Nobody entered the ' + label(R.month) + ' draw this time. Everyone keeps their tickets.'); this.end(); return { ok: true, msg: 'Nobody entered, so it\'s closed. Everyone keeps their tickets' }; }
    R.phase = 'closed'; R.endsAt = null; R.spinAt = spinNow || S.autoSpin || R.test ? Date.now() + (spinNow ? 300 : 4000) : null; this.save(); this.push(this.payload('closed')); return { ok: true, msg: 'Entries closed: ' + ppl(this.count()) + ', ' + pl(this.tickets(), 'ticket') };
  }
  draw() { const R = this.st.run; if (R.phase === 'open') return this.close(true); if (R.phase !== 'closed') return { error: 'The draw isn\'t open' }; this.clearWheel(); R.spinAt = null; this.save(); return this.spin.start(R.test ? { test: true, from: this.candidates() } : {}); }
  // for the wheel: null when this draw isn't waiting for a winner. Every ticket is one chance (w)
  candidates() {
    const R = this.st.run; if (!this.busy()) return null; if (R.phase === 'open') return { from: 'mdraw', list: [], why: 'The monthly draw is still open: press Close and draw' };
    return { from: 'mdraw', title: label(R.month) + ' draw', prize: R.prize, why: 'Nobody is left to pick', list: Object.values(R.entries).filter((x) => !x.out && !x.won).map((x) => ({ key: x.key, display: x.display, platform: x.platform, login: x.login, w: x.w })) };
  }
  claimed(rec) {
    const R = this.st.run; if (!this.busy()) return; const hit = Object.entries(R.entries).find(([, x]) => x.key === rec.key); if (hit) hit[1].won = true; R.winners.push(rec.display);
    if (!R.test && hit) { const v = this.byKey(hit[0]); if (v && this.onWin) try { this.onWin(v, { label: label(R.month) + ' draw', prize: R.prize }); } catch (e) { /* ignore */ } }
    if (R.winners.length < R.want && this.candidates().list.length) { R.spinAt = this.S().autoSpin ? Date.now() + 12000 : null; this.save(); this.push(this.payload()); return; }
    this.finish();
  }
  finish() {
    const R = this.st.run; if (!this.busy() || !R.winners.length) return { error: 'Nobody has won yet' }; if (this.spin.busy()) return { error: 'The wheel is still going' };
    if (!R.test) { const now = Date.now(); this.st.done[R.month] = now; this.st.history.unshift({ at: now, month: R.month, prize: R.prize, winners: R.winners.slice(), entries: this.count(), tickets: this.tickets(), list: Object.values(R.entries).map((x) => [x.display, x.w]) }); this.st.history = this.st.history.slice(0, 24); this.saveStore(); if (this.S().chat) this.sayAll('That\'s the ' + label(R.month) + ' draw done: ' + R.winners.join(', ') + ' won! Tickets start again now. ' + this.pitch()); }
    R.phase = 'done'; R.doneAt = Date.now(); R.spinAt = null; this.save(); this.push(this.payload('done')); return { ok: true, msg: 'Done' };
  }
  missed(rec) { const x = Object.values(this.st.run.entries).find((e) => e.key === rec.key); if (x) { x.out = true; this.save(); this.push(this.payload()); } }
  remove(key, banned) { const R = this.st.run, x = R.entries[key]; if (!this.busy()) return { error: 'The draw isn\'t running' }; if (banned && !R.banned.includes(key)) R.banned.push(key); if (!x) { this.save(); return { error: 'They\'re not in it' }; } delete R.entries[key]; this.save(); this.push(this.payload()); return { ok: true, msg: x.display + ' is out' }; }
  cancel() {
    const R = this.st.run; if (R.phase === 'done') { this.end(); return { ok: true, msg: 'Cleared' }; } if (!this.busy()) return { error: 'The draw isn\'t running' }; if (R.winners.length && !R.test) return { error: R.winners.join(', ') + ' already won: press Finish instead' };
    if (this.spin.busy() && this.spin.st.from === 'mdraw') { this.spin.st.phase = 'idle'; this.spin.st.winner = null; this.spin.hide(); }
    if (!R.test && this.S().chat && this.count()) this.sayAll('The ' + label(R.month) + ' draw is off for now. Everyone keeps their tickets.'); const t = R.test; this.end(); return { ok: true, msg: t ? 'Test cleared' : 'Cancelled: everyone keeps their tickets' };
  }
  end() { this.st.run = this.idle(); this.save(); this.push(this.payload('hide')); }
  how() { this.clearWheel(); this.push(this.payload('how')); return { ok: true, msg: 'Showing how it works on stream' }; }
  // last month won't be drawn: its tickets are finished with
  skip() { const k = this.late(); if (this.busy()) return { error: 'The draw is running' }; if (!k) return { error: 'No month is waiting' }; this.st.done[k] = Date.now(); this.save(); return { ok: true, msg: label(k) + ' is skipped. Now collecting for ' + label(this.now()) }; }

  // ---------- tickets by hand ----------
  row(v, k) { const p = this.parts(v, k); return Object.assign({ key: v.key, display: v.display, platforms: v.platforms || [v.platform], card: this.hasCard(v), tier: TIERS[Math.max(0, this.rank(v))] }, p); }
  find(q) {
    q = txt(q, 40).toLowerCase().replace(/^@/, ''); if (!q) return []; const k = this.target(), sc = (v) => { const n = String(v.display).toLowerCase(); return n === q || v.login === q ? 0 : n.startsWith(q) || String(v.login).startsWith(q) ? 1 : 2; };
    return this.search(q).filter((v) => this.ok(v)).map((v) => [sc(v), v]).sort((a, b) => a[0] - b[0] || (b[1].lastSeen || 0) - (a[1].lastSeen || 0)).slice(0, 25).map((x) => this.row(x[1], k));
  }
  // n > 0 gives, n < 0 takes away (never below 0). 'here' = everyone who spoke in the last 10 minutes
  grant(keys, n, tell) {
    const S = this.S(), k = this.target(), R = this.st.run; if (!S.on) return { error: this.blocked() || 'The monthly draw is switched off' }; n = num(n, -500, 500, 0); if (!n) return { error: 'Choose how many tickets' };
    const cut = Date.now() - 600000, V = (keys === 'here' ? this.viewers().filter((v) => (v.lastChatAt || 0) > cut) : [...new Map((Array.isArray(keys) ? keys : [keys]).slice(0, 2000).map((x) => this.byKey(String(x))).filter(Boolean).map((v) => [v.key, v])).values()]).filter((v) => this.ok(v)); if (!V.length) return { error: keys === 'here' ? 'Nobody has spoken in the last 10 minutes' : 'Pick a viewer first' };
    const did = [];
    for (const v of V) { const was = this.total(v, k), r = this.rec(v, k, true), prev = [r.g || 0, r.gg]; if (n > 0) { const raw = (p) => p.start + p.watched + p.extra + p.goals + p.hand; r.gg = true; r.g = (r.g || 0) + n + Math.max(0, -raw(this.parts(v, k))); } else r.g = (r.g || 0) - Math.min(was, -n); const d = this.total(v, k) - was; if (d) did.push([v, d, r.g - prev[0], !!prev[1]]); else [r.g, r.gg] = prev; if (R.phase === 'open' && R.month === k && R.entries[v.key]) { const w = this.total(v, k); if (w) R.entries[v.key].w = w; else delete R.entries[v.key]; } }
    if (!did.length) return { error: V.length === 1 ? V[0].display + ' has no tickets to take' : 'None of them had tickets to take' };
    this.st.gifts = [{ at: Date.now(), month: k, n, names: did.map((x) => x[0].display).slice(0, 5), count: did.length, keys: did.map((x) => [x[0].key, x[2], x[3]]) }, ...this.st.gifts].slice(0, 20); this.save(); this.saveStore(); this.push(this.payload());
    const one = did.length === 1 ? did[0][0] : null, who = one ? one.display : ppl(did.length); if (this.feed) this.feed(label(k) + ' draw: ' + (n > 0 ? '+' : '') + n + ' for ' + who, '#ffd23f');
    if (tell && n > 0 && S.chat) { const P = {}; for (const [v] of did) (P[v.platform] = P[v.platform] || []).push('@' + v.display); for (const [pf, N] of Object.entries(P)) this.say(pf, N.slice(0, 8).join(' ') + (N.length > 8 ? ' and ' + (N.length - 8) + ' more' : '') + (N.length > 1 ? ' have each' : ' has') + ' been given ' + pl(n, 'ticket') + ' for the ' + label(k) + ' draw!'); }
    return { ok: true, msg: one ? one.display + ' now has ' + pl(this.total(one, k), 'ticket') : (n > 0 ? 'Gave ' + pl(n, 'ticket') + ' each to ' : 'Took up to ' + pl(-n, 'ticket') + ' each from ') + who };
  }
  undo() {
    const g = this.st.gifts[0]; if (!g) return { error: 'Nothing to undo' }; if (this.busy()) return { error: 'Finish the draw first' };
    for (const [key, d, gg] of g.keys) { const v = this.byKey(key), r = v && this.rec(v, g.month); if (r) { r.g = (r.g || 0) - d; if (!gg) delete r.gg; } } this.st.gifts.shift(); this.save(); this.saveStore(); return { ok: true, msg: 'Undone: ' + g.names.join(', ') + (g.count > g.names.length ? ' and ' + (g.count - g.names.length) + ' more' : '') };
  }
  tick() {
    const R = this.st.run, now = Date.now(), sp = this.spin;
    if (R.phase === 'open' && R.endsAt && now >= R.endsAt) this.close();
    else if (R.phase === 'closed' && R.spinAt && now >= R.spinAt && !sp.busy()) { const r = this.draw(); if (r.error && this.feed) this.feed(r.error, '#ff6b7d'); }
    else if (R.phase === 'closed' && R.test && sp.st.phase === 'claim' && sp.st.from === 'mdraw' && sp.st.claimEndsAt - now < sp.S().claimSecs * 1000 - 4000) sp.claim('test');
    else if (R.phase === 'done' && now - R.doneAt > 45000) { this.st.run = this.idle(); this.save(); this.push(this.payload()); }
  }
  payload(fx, more) {
    const R = this.st.run, S = this.S(), E = this.explain(), k = R.month || this.target(), auto = S.auto && !R.test;
    return Object.assign({ type: 'mdraw', fx: fx || null, phase: R.phase, id: R.id, title: label(k) + ' draw', tier: 'month', prize: R.prize, who: auto ? 'Everyone with a ticket is in' : 'Every ticket you have is a chance to win', go: auto ? 'Stay in chat to claim it' : 'Type !enter', foot: S.paid ? this.freeLine() + '.' : 'Free to enter. ' + this.word() + ' shows how many you have.', bar: auto ? '' : '!enter', count: this.count(), tickets: this.tickets(), endsAt: R.endsAt, test: R.test, strip: S.strip, steps: E.steps, howTitle: 'The monthly draw', howFoot: this.startLine() ? 'Head start each month: ' + this.startLine() : 'Free to enter', now: Date.now() }, more || {});
  }
  state() {
    const S = this.S(), R = this.st.run, k = this.target(), M = this.st.months[k] || { subs: 0, bits: 0 }, L = this.viewers().filter((v) => v.md && v.md[k]).map((v) => this.row(v, k)).filter((x) => x.total > 0 || x.hand).sort((a, b) => b.total - a.total), sp = this.spin.st, mine = sp.from === 'mdraw' && this.busy();
    return Object.assign(this.payload(), { settings: S, blocked: this.blocked(), explain: this.explain(), word: this.word(), names: NAME, tiers: TIERS, month: k, monthName: label(k), late: this.late() ? label(this.late()) : null, nextName: label(this.now()), subs: M.subs, bits: M.bits, goalGot: this.goalNow(k), holders: L.filter((x) => x.total > 0).length, all: L.reduce((a, x) => a + x.total, 0), noCard: L.filter((x) => x.total > 0 && !x.card).length, list: L.slice(0, 100),
      wheel: mine ? sp.phase : null, picked: mine && sp.winner ? sp.winner.display : null, want: R.want, winners: R.winners, entries: Object.entries(R.entries).map(([key, x]) => ({ key, display: x.display, w: x.w, out: !!x.out, won: !!x.won })), history: this.st.history.map((h) => Object.assign({}, h, { name: label(h.month) + ' ' + h.month.slice(0, 4) })), gifts: this.st.gifts.slice(0, 8).map((g) => ({ at: g.at, n: g.n, names: g.names, count: g.count, month: label(g.month) })) });
  }
}
// two cards become one: the same stream watched on both accounts is still one ticket
function mergeTickets(p, s) {
  if (!s.md) return; p.md = p.md || {};
  for (const [k, b] of Object.entries(s.md)) { const a = p.md[k]; if (!a) { p.md[k] = b; continue; } for (const [n, m] of Object.entries(b.s || {})) a.s[n] = Math.max(a.s[n] || 0, m); a.b = Math.max(a.b, b.b); a.g = (a.g || 0) + (b.g || 0); if (b.gg) a.gg = true; if (b.f) a.f = true; for (const x of ['ps', 'pb']) if (b[x]) a[x] = (a[x] || 0) + b[x]; }
}
module.exports = { MonthDraw, mergeTickets, TIERS, NAME };
