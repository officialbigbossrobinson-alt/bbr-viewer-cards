// v50 Tier giveaways, made to fit in one sentence: "Watch 8 streams, get a ticket. Use it to enter your tier's giveaway."
// One command: !ticket. While a giveaway is open it enters you, otherwise it says what you have.
//  - Everyone with a card starts with 1 ticket, and gets 1 more the first time their card reaches a new tier.
//  - Entering uses the ticket. The card never drops. Not picked = your next ticket counts double (the app does it, nobody has to know a rule).
//  - No Diamond / Legend card? Saved-up tickets get you in too, so there's always a way in that costs nothing.
// The winner is picked by the normal giveaway spin (reel, music, !claim). Settings: cfg.tierDraw. The running one: data/tierdraw.json.
// On each viewer: v.td = { t: tickets, s: streams towards the next, best: highest tier reached, lucky, won }
// v58: two ways to run it (cfg.tierDraw.needTicket). Off (the default): no tickets at all. "Silver draw: Silver cards and up, type !enter."
//      On: the ticket system above. Tickets keep adding up quietly either way, so you can switch back. A running giveaway keeps the rules it opened with (st.free).
const fs = require('fs');
const TIERS = ['bronze', 'silver', 'gold', 'diamond', 'legend'];
const NAME = { bronze: 'Bronze', silver: 'Silver', gold: 'Gold', diamond: 'Diamond', legend: 'Legend' };
const txt = (x, n) => String(x == null ? '' : x).replace(/\s+/g, ' ').trim().slice(0, n);
const num = (x, a, b, d) => { const n = Math.round(+x); return x != null && x !== '' && isFinite(n) ? Math.max(a, Math.min(b, n)) : d; };
const pl = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
const DEMO = ['MilanoMagic', 'DieselDan', 'BoltBetty', 'KickKeeper', 'YTRocket', 'TopBinsTina', 'NutmegNate', 'CopperKid', 'SweeperSam', 'GafferGaz'];

class TierDraw {
  // o: cfg(), saveCfg(), file, push(ev), say(platform, msg), sayAll(msg), feed(text, colour), viewer(platform, login) -> primary viewer | null, byKey(key), viewers() -> [v],
  //    card(v) -> { tier }, hasCard(v), saveStore(), spin, blocked() -> reason | null (old ticket system on)
  constructor(o) {
    Object.assign(this, o); this.st = this.blank(); this.newT = []; this.inQ = {};
    try { Object.assign(this.st, JSON.parse(fs.readFileSync(this.file, 'utf8'))); } catch (e) { /* first time */ }
    this.timer = setInterval(() => { try { this.tick(); } catch (e) { console.error('[tierdraw]', e.message); } }, 500); if (this.timer.unref) this.timer.unref();
  }
  blank() { return { phase: 'idle', id: 0, tier: null, prize: '', test: false, free: false, entries: {}, endsAt: null, spinAt: null, openedAt: null, winner: null, history: [], gifts: (this.st && this.st.gifts) || [] }; }   // gifts: tickets you gave by hand (v56)
  S() {
    const c = this.cfg().tierDraw || {}, prizes = {}; for (const t of TIERS) prizes[t] = txt((c.prizes || {})[t], 60);
    return { on: c.on !== false && !this.blocked(), needTicket: c.needTicket === true, streams: num(c.streams, 1, 50, 8), mins: num(c.mins, 1, 60, 5), saveDiamond: num(c.saveDiamond, 0, 20, 3), saveLegend: num(c.saveLegend, 0, 20, 6), max: num(c.max, 1, 50, 10),
      lucky: c.lucky !== false, above: c.above !== false, autoSpin: c.autoSpin !== false, chat: c.chat !== false, tellNew: c.tellNew !== false, strip: c.strip !== false, prizes };
  }
  set(n) {
    n = n || {}; const c = Object.assign({}, this.cfg().tierDraw || {});
    for (const k of ['on', 'needTicket', 'lucky', 'above', 'autoSpin', 'chat', 'tellNew', 'strip']) if (typeof n[k] === 'boolean') c[k] = n[k];
    for (const k of ['streams', 'mins', 'saveDiamond', 'saveLegend', 'max']) if (n[k] != null && n[k] !== '' && isFinite(+n[k])) c[k] = +n[k];
    if (n.prizes && typeof n.prizes === 'object') { c.prizes = Object.assign({}, c.prizes); for (const t of TIERS) if (typeof n.prizes[t] === 'string') c.prizes[t] = txt(n.prizes[t], 60); }
    this.cfg().tierDraw = c; this.saveCfg(); this.push(this.payload()); return this.S();
  }
  save() { try { fs.writeFileSync(this.file, JSON.stringify(this.st)); } catch (e) { /* disk busy */ } }

  // ---------- the words ----------
  pitch() { const S = this.S(); if (!S.needTicket) return 'Your card level gets you in. Free to enter, just type !enter when a giveaway opens.'; return 'Watch ' + pl(S.streams, 'stream') + ', get a ticket. Use it to enter your tier\'s giveaway.'; }
  explain() {
    if (!this.S().needTicket) return { pitch: this.pitch(), steps: ['Watch and chat to level up your card', 'Type !enter when a giveaway for your level opens', 'The wheel picks a winner'],
      panel: 'GIVEAWAYS\nYour card level gets you in, and it\'s free.\n\nBronze giveaway: everyone with a card.\nSilver giveaway: Silver cards and up.\nGold giveaway: Gold cards and up.\nDiamond giveaway: Diamond cards and up.\nLegend giveaway: Legend cards.\n\nWhen one opens, type !enter in chat. Type !card to see your level. Follow the channel to get a card.' };
    const S = this.S(), save = [S.saveDiamond ? pl(S.saveDiamond, 'saved ticket') + ' for Diamond' : '', S.saveLegend ? pl(S.saveLegend, 'saved ticket') + ' for Legend' : ''].filter(Boolean);
    return { pitch: this.pitch(), steps: ['Watch ' + pl(S.streams, 'stream') + ', get a ticket', 'Type !ticket when your tier\'s giveaway opens', 'The wheel picks a winner'],
      panel: 'GIVEAWAYS\n' + this.pitch() + '\n\nYour first ticket is free. You get another free one each time your card reaches a new tier.\nWhen a giveaway opens, type !ticket to enter. Type it any other time to see your tickets.\nYour card never drops.' + (S.lucky ? ' If you don\'t win, your next ticket counts double.' : '') + (save.length ? '\nNo Diamond or Legend card? You can still get in with ' + save.join(', or ') + '.' : '') };
  }

  // ---------- tickets ----------
  rank(v) { return Math.max(0, TIERS.indexOf((this.card(v) || {}).tier)); }
  // makes sure they have their starter ticket and one for each new tier. Returns how many tickets were just added for a new tier.
  ensure(v) {
    if (!v || !this.S().on || !this.hasCard(v)) return 0; const r = this.rank(v);
    if (v.td && v.td.pre) { delete v.td.pre; v.td.best = r; v.td.t += 1; return 0; }   // v56: you gave them tickets before they had a card: the free first one still comes
    if (!v.td) { v.td = { t: 1, s: 0, best: r, lucky: false, won: 0 }; return 0; }
    if (r > (v.td.best || 0)) { const n = r - (v.td.best || 0); v.td.best = r; return this.give(v, n); }
    return 0;
  }
  give(v, n) { const S = this.S(), was = v.td.t; v.td.t = Math.max(was, Math.min(S.max, was + n)); return v.td.t - was; }
  // once per viewer per stream (from the check-in)
  attended(v) {
    if (!v || !this.S().on || v.test) return; const fresh = !v.td; this.up(v); if (!v.td) return;
    void fresh; v.td.s = (v.td.s || 0) + 1; const S = this.S();
    if (v.td.s >= S.streams) { v.td.s = 0; if (this.give(v, 1)) this.tellNew(v); }
  }
  // their card changed: a new tier is worth a ticket
  up(v) { if (this.ensure(v) > 0 && !v.test) this.tellNew(v); }
  tellNew(v) {
    const S = this.S(); if (this.feed && S.needTicket) this.feed(v.display + ' earned a ticket', '#ffd23f'); if (!S.tellNew || !S.chat || !S.needTicket) return;
    if (!this.newT.some((x) => x.key === v.key)) this.newT.push({ key: v.key, display: v.display, platform: v.platform });
    if (!this.newTimer) this.newTimer = setTimeout(() => {
      this.newTimer = null; const L = this.newT.splice(0, 40), P = {}; for (const x of L) (P[x.platform] = P[x.platform] || []).push('@' + x.display);
      for (const [pf, N] of Object.entries(P)) this.say(pf, N.slice(0, 8).join(' ') + (N.length > 8 ? ' and ' + (N.length - 8) + ' more' : '') + ' you\'ve earned a giveaway ticket! Type !ticket when a giveaway opens.');
    }, 6000);
  }
  bal(v) {
    const S = this.S(), d = v.td || { t: 0, s: 0 };
    return 'you have ' + pl(d.t, 'ticket') + (d.t && d.lucky ? ' (the next one counts double)' : '') + '. ' + (d.t >= S.max ? 'That\'s the most you can hold, so use one!' : 'Next one: ' + d.s + ' of ' + pl(S.streams, 'stream') + ' watched.');
  }

  // ---------- chat: !ticket ----------
  chat(platform, e, text) {
    const w = String(text || '').trim().toLowerCase().split(/\s+/); if (!['!ticket', '!tickets', '!enter'].includes(w[0])) return false; const S = this.S(); if (!S.on) return false;
    const open = this.st.phase === 'open' && !this.st.test, free = open ? !!this.st.free : !S.needTicket;
    const v = this.viewer(platform, e.login), me = '@' + (e.display || e.login), T = this.st; if (!v) return true;
    if (!this.hasCard(v)) { this.once('nocard' + v.key, 60000, () => this.say(platform, me + (free ? ' follow the channel to get your card, then type !enter.' : ' follow the channel to get your card and your first ticket free.'))); return true; }
    this.up(v); this.saveStore();
    if (free && !open) { this.once('bal' + v.key, 15000, () => this.say(platform, me + ' no giveaway is open right now. ' + this.canIn(v))); return true; }
    if (!open || (w[0] === '!tickets' && !free)) { this.once('bal' + v.key, 15000, () => this.say(platform, me + ' ' + this.bal(v))); return true; }
    const r = this.enter(platform, e, v, w[1] === 'yes'); if (r.quiet) return true;
    if (r.ok) {   // grouped per giveaway, so a reply can never name the wrong one
      const k = platform + T.id, name = NAME[T.tier], q = this.inQ[k] || (this.inQ[k] = { n: [], t: null }); q.n.push(me);
      if (!q.t) q.t = setTimeout(() => { delete this.inQ[k]; if (this.st.id !== T.id || this.st.phase === 'idle') return; const n = q.n; for (let i = 0; i < n.length; i += 8) this.say(platform, n.slice(i, i + 8).join(' ') + ' you\'re in the ' + name + ' giveaway. Good luck!'); }, 3000);
    } else this.once('no' + v.key + r.code, 15000, () => this.say(platform, me + ' ' + r.msg));
    return true;
  }
  once(k, ms, f) { this.cd = this.cd || {}; const n = Date.now(); if (this.cd[k] && n - this.cd[k] < ms) return; this.cd[k] = n; if (Object.keys(this.cd).length > 3000) this.cd = { [k]: n }; if (this.S().chat) f(); }
  // "Your card is Gold, so you can enter Bronze, Silver and Gold giveaways."
  canIn(v) { const r = this.rank(v), L = TIERS.slice(0, r + 1).map((t) => NAME[t]); return 'Your card is ' + NAME[TIERS[r]] + ', so you can enter ' + (L.length > 1 ? L.slice(0, -1).join(', ') + ' and ' : '') + L[L.length - 1] + ' giveaways.'; }
  saveCost(tier) { const S = this.S(); return tier === 'diamond' ? S.saveDiamond : tier === 'legend' ? S.saveLegend : 0; }
  enter(platform, e, v, yes) {
    const T = this.st, S = this.S(), need = TIERS.indexOf(T.tier), r = this.rank(v), n = NAME[T.tier], d = v.td;
    if (T.entries[v.key]) return { quiet: true }; if ((T.banned || []).includes(v.key)) return { quiet: true };
    let cost = T.free ? 0 : 1;
    if (T.free) { if (r < need) return { code: 'tier', msg: 'this one is for ' + n + ' cards' + (need < 4 ? ' and up' : '') + '. Yours is ' + NAME[TIERS[r]] + '. Watching and chatting levels it up.' }; }
    else if (r < need) {
      cost = this.saveCost(T.tier);
      if (!cost) return { code: 'tier', msg: 'this one is for ' + n + ' cards' + (S.above && need < 4 ? ' and up' : '') + '. Yours is ' + NAME[TIERS[r]] + ', so your ticket is safe for the next ' + NAME[TIERS[r]] + ' giveaway.' };
      if (d.t < cost) return { code: 'save', msg: 'this one is for ' + n + ' cards, or ' + pl(cost, 'saved ticket') + '. You have ' + d.t + '.' };
      if (!yes) return { code: 'ask', msg: 'no ' + n + ' card, but ' + pl(cost, 'ticket') + ' gets you in. You have ' + d.t + '. Type !ticket yes to use them.' };
    } else if (!S.above && r > need) return { code: 'above', msg: 'this one is only for ' + n + ' cards. Your ' + NAME[TIERS[r]] + ' giveaway is still to come.' };
    if (!T.free && d.t < cost) return { code: 'none', msg: 'you need a ticket first. ' + d.s + ' of ' + pl(S.streams, 'stream') + ' watched so far.' };
    let lucky = false; if (!T.free) { d.t -= cost; lucky = !!(S.lucky && d.lucky); d.lucky = false; }
    T.entries[v.key] = { key: platform + ':' + String(e.login).toLowerCase(), platform, login: String(e.login).toLowerCase(), display: txt(e.display || e.login, 30), cost, lucky, tier: TIERS[r], fresh: (v.streams || 0) < 2, at: Date.now() };
    this.save(); this.saveStore(); this.push(this.payload('in')); return { ok: true };
  }

  // ---------- your buttons ----------
  open(tier, o) {
    o = o || {}; const S = this.S(), T = this.st; if (!S.on) return { error: this.blocked() || 'Tier giveaways are switched off' }; if (!TIERS.includes(tier)) return { error: 'Pick a tier' };
    if (this.busy()) return { error: 'A giveaway is already running: finish or cancel it first' }; if (this.other && this.other()) return { error: 'The monthly draw is running: finish or cancel it first' }; if (this.spin.busy()) return { error: 'The wheel is busy with another giveaway' };
    const prize = txt(o.prize, 60) || S.prizes[tier]; if (!prize && !o.test) return { error: 'Type the prize for ' + NAME[tier] + ' first' };
    this.clearWheel();
    this.st = Object.assign(this.blank(), { id: T.id + 1, history: T.history, phase: 'open', tier, prize: prize || 'Example prize', test: !!o.test, free: !S.needTicket, openedAt: Date.now(), endsAt: Date.now() + (o.secs || num(o.mins, 1, 60, S.mins) * 60) * 1000 });
    if (o.test) DEMO.forEach((x, i) => { const pf = ['twitch', 'kick', 'youtube'][i % 3]; this.st.entries['test:' + x] = { key: 'test:' + x.toLowerCase(), platform: pf, login: x.toLowerCase(), display: x, cost: 1, lucky: S.needTicket && i % 4 === 0, tier, at: Date.now() }; });
    this.save(); this.push(this.payload('open'));
    if (!o.test && S.chat) this.sayAll('🎟 ' + NAME[tier].toUpperCase() + ' GIVEAWAY: ' + prize + '! ' + this.whoFor(tier) + (S.needTicket ? ': type !ticket to enter. No ticket? Watch ' + pl(S.streams, 'stream') + ' to get one.' : ': type !enter to get in, it\'s free. !card shows your level.'));
    if (this.feed) this.feed(NAME[tier] + ' giveaway open' + (o.test ? ' (test)' : ': ' + prize), '#ffd23f');
    return { ok: true, msg: o.test ? 'Test giveaway: made-up names, nothing is saved' : NAME[tier] + ' giveaway is open' };
  }
  whoFor(t, free) { if (free == null) free = this.busy() ? !!this.st.free : !this.S().needTicket; if (free && t === 'bronze') return 'Everyone with a card'; return NAME[t] + ' cards' + ((free || this.S().above) && t !== 'legend' ? ' and up' : ''); }
  busy() { return ['open', 'closed'].includes(this.st.phase); }
  count() { return Object.keys(this.st.entries).length; }
  // stop entries (and spin by itself a few seconds later, if that's on)
  close(spinNow) {
    const T = this.st, S = this.S(); if (T.phase !== 'open') return { error: 'No giveaway is open' };
    if (!this.count()) { if (!T.test && S.chat) this.sayAll('Nobody entered the ' + NAME[T.tier] + ' giveaway this time.'); this.end('hide'); return { ok: true, msg: 'Nobody entered, so it\'s closed' }; }
    T.phase = 'closed'; T.endsAt = null; T.spinAt = spinNow || S.autoSpin || T.test ? Date.now() + (spinNow ? 300 : 4000) : null; this.save(); this.push(this.payload('closed'));
    return { ok: true, msg: 'Entries closed: ' + pl(this.count(), 'person') .replace('persons', 'people') + ' in' };
  }
  draw() { const T = this.st; if (T.phase === 'open') return this.close(true); if (T.phase !== 'closed') return { error: 'No giveaway is open' }; T.spinAt = null; const r = this.spin.start(T.test ? { test: true, from: this.candidates() } : {}); return r; }
  // for the wheel: null when no tier giveaway is waiting for a winner
  candidates() {
    const T = this.st; if (!this.busy()) return null; if (T.phase === 'open') return { from: 'tdraw', list: [], why: 'Tier giveaway entries are still open: press Close and draw' };
    return { from: 'tdraw', title: NAME[T.tier] + ' giveaway', prize: T.prize, why: T.free ? 'Nobody is left to pick: cancel it' : 'Nobody is left to pick: cancel it to give the tickets back', list: Object.values(T.entries).filter((x) => !x.out).map((x) => ({ key: x.key, display: x.display, platform: x.platform, login: x.login, w: x.lucky ? 2 : 1 })) };
  }
  claimed(rec) {
    const T = this.st, S = this.S(); if (!this.busy()) return; const now = Date.now();
    if (!T.test) {
      for (const [k, x] of Object.entries(T.entries)) { const v = this.byKey(k); if (!v || !v.td) continue; if (x.key === rec.key) { if (!T.free) v.td.lucky = false; v.td.won = (v.td.won || 0) + 1; if (this.onWin) try { this.onWin(v, { tier: T.tier, label: NAME[T.tier] + ' giveaway', prize: T.prize }); } catch (e) { /* ignore */ } } else if (S.lucky && !T.free && !x.out) v.td.lucky = true; }
      T.history.unshift({ at: now, tier: T.tier, prize: T.prize, winner: rec.display, platform: rec.platform, entries: this.count() }); T.history = T.history.slice(0, 50); this.saveStore();
      if (S.chat && S.lucky && !T.free && this.count() > 1) this.sayAll('Didn\'t win the ' + NAME[T.tier] + ' giveaway? Your card is safe and your next ticket counts double.');
    }
    T.winner = rec.display; T.phase = 'done'; T.doneAt = now; this.save(); this.push(this.payload('done'));
  }
  missed(rec) { const x = Object.values(this.st.entries).find((e) => e.key === rec.key); if (x) { x.out = true; this.save(); this.push(this.payload()); } }
  // take one person out: they get their ticket back (unless they were banned)
  remove(key, banned) {
    const T = this.st, x = T.entries[key]; if (!this.busy()) return { error: 'No giveaway is running' }; if (banned) (T.banned = T.banned || []).push(key); if (!x) return { error: 'They\'re not in it' };
    if (!banned) this.refund(key, x); delete T.entries[key]; this.save(); this.saveStore(); this.push(this.payload()); return { ok: true, msg: x.display + ' is out' + (banned || T.free ? '' : ' and has the ticket back') };
  }
  refund(key, x) { const v = this.st.test ? null : this.byKey(key); if (v && v.td) { v.td.t += x.cost; if (x.lucky) v.td.lucky = true; } }
  cancel() {
    const T = this.st; if (T.phase === 'done') { this.end('hide'); return { ok: true, msg: 'Cleared' }; } if (!this.busy()) return { error: 'No giveaway is running' };
    if (this.spin.busy() && this.spin.st.from === 'tdraw') { this.spin.st.phase = 'idle'; this.spin.st.winner = null; this.spin.hide(); }
    const n = this.count(); for (const [k, x] of Object.entries(T.entries)) this.refund(k, x); this.saveStore(); const t = T.test; if (!t && this.S().chat && n) this.sayAll('The ' + NAME[T.tier] + ' giveaway is cancelled.' + (T.free ? '' : ' Everyone has their ticket back.')); const fr = T.free; this.end('hide'); return { ok: true, msg: t ? 'Test cleared' : fr ? 'Cancelled' : 'Cancelled: tickets given back' };
  }
  end(fx) { this.st = Object.assign(this.blank(), { id: this.st.id, history: this.st.history }); this.save(); this.push(this.payload(fx)); }
  // v58: the last winner's panel goes away before something new is shown, so draws can run back to back
  clearWheel() { if (this.spin.st.phase !== 'idle' && !this.spin.busy()) this.spin.hide(); }
  how() { this.clearWheel(); this.push(this.payload('how')); return { ok: true, msg: 'Showing how it works on stream' }; }
  // ---------- v56: tickets by hand ----------
  row(v) { const c = this.hasCard(v), d = v.td; return { key: v.key, display: v.display, tier: TIERS[this.rank(v)], card: c, platforms: v.platforms || [v.platform], t: d ? d.t : c ? 1 : 0, s: d ? d.s : 0, lucky: !!(d && d.lucky) }; }
  // everyone the app knows, best match first (no limit on how many cards you have)
  find(q) {
    q = txt(q, 40).toLowerCase().replace(/^@/, ''); if (!q) return [];
    const L = (this.search ? this.search(q) : this.viewers()).filter((v) => !v.test), sc = (v) => { const n = String(v.display).toLowerCase(); return n === q || v.login === q ? 0 : n.startsWith(q) || String(v.login).startsWith(q) ? 1 : 2; };
    return L.map((v) => [sc(v), v]).sort((a, b) => a[0] - b[0] || (b[1].lastSeen || 0) - (a[1].lastSeen || 0)).slice(0, 25).map((x) => this.row(x[1]));
  }
  // people who spoke in the last 10 minutes
  here() { const cut = Date.now() - 600000; return this.viewers().filter((v) => !v.test && !v.isBroadcaster && (v.lastChatAt || 0) > cut).map((v) => this.row(v)); }
  // n > 0 gives, n < 0 takes away. Tells you exactly what changed for whom.
  grant(keys, n, tell) {
    const S = this.S(); if (!S.on) return { error: this.blocked() || 'Tier giveaways are switched off' };
    n = num(n, -50, 50, 0); if (!n) return { error: 'Choose how many tickets' };
    const V = [...new Map((Array.isArray(keys) ? keys : [keys]).slice(0, 2000).map((k) => this.byKey(String(k))).filter(Boolean).map((v) => [v.key, v])).values()]; if (!V.length) return { error: 'Pick a viewer first' };
    const did = [], full = [], none = [];
    for (const v of V) {
      this.ensure(v); if (!v.td) v.td = { t: 0, s: 0, best: 0, lucky: false, won: 0, pre: true };
      const was = v.td.t, now = n > 0 ? Math.max(was, Math.min(S.max, was + n)) : Math.max(0, was + n); v.td.t = now;
      if (now === was) (n > 0 ? full : none).push(v); else did.push({ v, n: now - was });
    }
    const who = (L) => L.length < 4 ? L.map((v) => v.display).join(', ') : pl(L.length, 'person').replace('persons', 'people');
    if (did.length) {
      this.st.gifts = [{ at: Date.now(), n, names: did.map((x) => x.v.display).slice(0, 5), count: did.length, keys: did.map((x) => [x.v.key, x.n]) }, ...(this.st.gifts || [])].slice(0, 20); this.save(); this.saveStore();
      if (this.feed) this.feed((n > 0 ? 'Gave ' : 'Took ') + pl(Math.abs(n), 'ticket') + (n > 0 ? ' to ' : ' from ') + who(did.map((x) => x.v)), '#ffd23f');
      if (tell && n > 0 && S.chat) { const P = {}; for (const { v } of did) (P[v.platform] = P[v.platform] || []).push('@' + v.display); for (const [pf, N] of Object.entries(P)) this.say(pf, N.slice(0, 8).join(' ') + (N.length > 8 ? ' and ' + (N.length - 8) + ' more' : '') + (N.length > 1 ? ' have each been given ' : ' has been given ') + pl(n, 'giveaway ticket') + '! Type !ticket when a giveaway opens.'); }
    }
    const one = did.length === 1 ? did[0] : null;
    const msg = [one ? one.v.display + ' now has ' + pl(one.v.td.t, 'ticket') : did.length ? (n > 0 ? 'Gave ' + pl(n, 'ticket') + ' each to ' : 'Took up to ' + pl(-n, 'ticket') + ' each from ') + who(did.map((x) => x.v)) : '',
      did.some((x) => x.n !== n) ? (n > 0 ? 'Some went only up to the most anyone can hold (' + S.max + ')' : 'Nobody goes below 0') : '', full.length ? who(full) + ' already ' + (full.length > 1 ? 'have' : 'has') + ' the most anyone can hold (' + S.max + ')' : '', none.length ? who(none) + ' had none to take' : ''].filter(Boolean).join('. ');
    return did.length ? { ok: true, msg } : { error: msg };
  }
  undoGift() {
    const g = (this.st.gifts || [])[0]; if (!g) return { error: 'Nothing to undo' }; for (const [k, n] of g.keys) { const v = this.byKey(k); if (v && v.td) v.td.t = Math.max(0, v.td.t - n); }
    this.st.gifts = this.st.gifts.slice(1); this.save(); this.saveStore(); return { ok: true, msg: 'Undone: ' + g.names.join(', ') + (g.count > g.names.length ? ' and ' + (g.count - g.names.length) + ' more' : '') };
  }
  adjust(key, n) { return this.grant([key], n, false); }
  tick() {
    const T = this.st, now = Date.now();
    if (T.phase === 'open' && T.endsAt && now >= T.endsAt) this.close();
    else if (T.phase === 'closed' && T.spinAt && now >= T.spinAt && !this.spin.busy()) { T.spinAt = null; const r = this.draw(); if (r.error && this.feed) this.feed(r.error, '#ff6b7d'); }
    else if (T.phase === 'closed' && T.test && this.spin.st.phase === 'claim' && this.spin.st.from === 'tdraw' && this.spin.st.claimEndsAt - now < this.spin.S().claimSecs * 1000 - 4000) this.spin.claim('test');
    else if (T.phase === 'done' && now - T.doneAt > 45000) this.end();
  }
  payload(fx) {
    const T = this.st, S = this.S(), L = Object.values(T.entries), E = this.explain(), fr = T.phase === 'idle' ? !S.needTicket : !!T.free;
    return { type: 'tierdraw', fx: fx || null, phase: T.phase, id: T.id, tier: T.tier, tierName: NAME[T.tier] || '', who: T.tier ? this.whoFor(T.tier) : '', prize: T.prize, count: L.length, names: L.slice(-6).reverse().map((x) => x.display), endsAt: T.endsAt, test: T.test, winner: T.winner, streams: S.streams, steps: E.steps, pitch: E.pitch, lucky: S.lucky && !fr, free: fr, word: fr ? '!enter' : '!ticket', strip: S.strip, now: Date.now() };
  }
  state() {
    const T = this.st, S = this.S(), V = this.viewers().filter((v) => !v.test && this.hasCard(v)), can = {}; for (const t of TIERS) can[t] = 0;
    for (const v of V) { const r = this.rank(v), n = v.td ? v.td.t : 1; if (!S.needTicket) { for (let i = 0; i <= r; i++) can[TIERS[i]]++; } else if (n > 0) TIERS.forEach((t, i) => { if (r === i || (S.above && r > i) || (r < i && this.saveCost(t) && n >= this.saveCost(t))) can[t]++; }); }
    const spin = this.spin.st, mine = spin.from === 'tdraw' && this.busy();
    return Object.assign(this.payload(), { settings: S, blocked: this.blocked(), explain: this.explain(), can, names: NAME, tiers: TIERS, wheel: mine ? spin.phase : null, picked: mine && spin.winner ? spin.winner.display : null, entries: Object.entries(T.entries).map(([k, x]) => ({ key: k, display: x.display, platform: x.platform, lucky: x.lucky, out: !!x.out, fresh: !!x.fresh, tier: x.tier })), history: T.history.slice(0, 20), gifts: (T.gifts || []).slice(0, 8).map((g) => ({ at: g.at, n: g.n, names: g.names, count: g.count })), known: V.length,
      holders: V.map((v) => this.row(v)).sort((a, b) => b.t - a.t || b.s - a.s).slice(0, 300) });
  }
}
module.exports = { TierDraw, TIERS, NAME };
