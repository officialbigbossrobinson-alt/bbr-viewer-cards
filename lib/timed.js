// v59 Timed power-ups: "Eyepatch for 5 minutes" = 30 seconds to get ready, then a 5 minute countdown on stream.
// One runs at a time and the rest wait. Started by a Power-up / channel point reward (matched by the words in its name), a button or a link.
// Settings and the list: cfg.timed. The one running: data/timed.json (so a restart carries on).
const fs = require('fs');
const D = (id, name, tell, secs, prep, icon, color, words, x) => Object.assign({ id, name, tell, secs, prep, icon, color, words, kind: 'timer', monitor: false, on: true }, x || {});
const DEFS = [
  D('eyepatch', 'Eyepatch', 'Put the eyepatch on', 300, 30, 'patch', '#ffb020', 'eyepatch, eye patch', { price: '300 bits' }),
  D('blind', 'Blind', 'Blindfold on. Chat, talk him through it', 60, 30, 'blind', '#c9b6ff', 'blind, blindfold', { price: '500 bits' }),
  D('monitor', 'Lights out', 'The gaming monitor is going off', 60, 10, 'monitor', '#ff6b7d', 'monitor, lights out, screen off', { monitor: true, price: '750 bits' }),
  D('noheal', 'No healing', 'No flasks and no healing', 300, 5, 'flask', '#ff5d6c', 'no heal, no flask', { price: '300 bits' }),
  D('nododge', 'No dodging', 'No rolling and no dodging', 180, 5, 'cross', '#4dc3ff', 'no dodg, no roll', { price: '300 bits' }),
  D('nolock', 'No lock-on', 'Aim it yourself', 300, 5, 'target', '#3dff9a', 'no lock, lock on, lock-on', { price: '200 bits' }),
  D('fists', 'Bare fists', 'Weapons away', 180, 15, 'fist', '#ff9f43', 'fist, no weapon, unarmed', { price: '400 bits' }),
  D('noarmour', 'No armour', 'Armour off', 600, 20, 'shield', '#d5dbe3', 'no armour, no armor, naked', { price: '300 bits' }),
  D('nosummon', 'No summons', 'You are on your own', 600, 5, 'ghost', '#8be9ff', 'no summon, no spirit', { price: '200 bits' }),
  D('chatpick', 'Chat picks my weapon', 'Chat, choose his weapon', 600, 30, 'sword', '#f6d77a', 'picks my weapon, pick my weapon, choose my weapon', { price: '500 bits' }),
  D('upside', 'Controller upside down', 'Turn the controller over', 60, 10, 'pad', '#ff5aa0', 'controller upside, upside down controller', { price: '500 bits' }),
  D('mercy', 'Mercy', 'Ends the one that is running', 0, 0, 'heart', '#3dff9a', 'mercy, set him free', { kind: 'mercy', price: '500 bits' }),
  D('double', 'Double it', 'Doubles the time left', 0, 0, 'plus', '#ff6b7d', 'double it, double the time, double time', { kind: 'double', price: '500 bits' })
];
const ICONS = ['patch', 'blind', 'monitor', 'flask', 'cross', 'target', 'fist', 'shield', 'ghost', 'sword', 'pad', 'heart', 'plus', 'clock'];
const WN = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, fifteen: 15, twenty: 20, thirty: 30, sixty: 60, ninety: 90 };
const MAX = 3600;
const txt = (x, n) => String(x == null ? '' : x).replace(/\s+/g, ' ').trim().slice(0, n);
const num = (x, a, b, d) => { const n = Math.round(+x); return x != null && x !== '' && isFinite(n) ? Math.max(a, Math.min(b, n)) : d; };
const say = (s) => { s = Math.round(s); const m = Math.floor(s / 60), r = s % 60; return [m ? m + ' minute' + (m === 1 ? '' : 's') : '', r ? r + ' second' + (r === 1 ? '' : 's') : ''].filter(Boolean).join(' ') || '0 seconds'; };
// "5 minutes", "90 secs", "one min" in a reward's name beats the usual length
function lengthIn(t) { const m = new RegExp('\\b(\\d+|' + Object.keys(WN).join('|') + ')\\s*-?\\s*(min|sec)', 'i').exec(String(t || '')); if (!m) return null; const n = WN[m[1].toLowerCase()] || +m[1]; return n > 0 ? Math.min(MAX, /^m/i.test(m[2]) ? n * 60 : n) : null; }

class Timed {
  // o: cfg(), saveCfg(), file, push(ev), sayAll(msg), feed(text, colour), monitor, away() -> the game isn't on screen
  constructor(o) {
    Object.assign(this, o); this.st = { cur: null, q: [], done: [] };
    try { const s = JSON.parse(fs.readFileSync(this.file, 'utf8')); if (s && Array.isArray(s.q)) this.st = Object.assign(this.st, s); } catch (e) { /* first time */ }
    const c = this.st.cur; if (c && c.phase === 'done') this.st.cur = null; else if (c && !c.paused) { this.hold(c, Math.max(1, (c.endsAt - Date.now()) / 1000)); }   // came back from a restart: paused, so nothing runs behind your back
    this.t = setInterval(() => { try { this.tick(); } catch (e) { console.error('[timed]', e.message); } }, 250); if (this.t.unref) this.t.unref();
  }
  hold(c, left) { c.left = left; c.endsAt = null; c.paused = true; }
  S() { const c = this.cfg().timed || {}; return { on: c.on !== false, chat: c.chat !== false, sounds: c.sounds !== false, wait: !!c.wait, away: c.away !== false }; }
  defs() { const L = (this.cfg().timed || {}).list; return Array.isArray(L) ? L : DEFS; }
  def(id) { return this.defs().find((d) => d.id === id) || null; }
  set(n) { const c = Object.assign({}, this.cfg().timed || {}); for (const k of ['on', 'chat', 'sounds', 'wait', 'away']) if (typeof n[k] === 'boolean') c[k] = n[k]; this.cfg().timed = c; this.saveCfg(); this.sync(); return this.S(); }
  // add or change one
  put(n) {
    n = n || {}; const L = this.defs().map((d) => Object.assign({}, d)); let d = L.find((x) => x.id === n.id); const fresh = !d;
    if (fresh) { if (!txt(n.name, 40)) return { error: 'Give it a name first' }; if (L.length >= 60) return { error: 'That\'s the most you can have (60)' }; d = D('my' + Date.now().toString(36), '', '', 300, 10, 'clock', '#ffb020', ''); L.push(d); }
    if (n.name != null && txt(n.name, 40)) d.name = txt(n.name, 40); if (n.tell != null) d.tell = txt(n.tell, 60); if (n.words != null) d.words = txt(n.words, 200);
    if (fresh && !d.words) d.words = d.name.toLowerCase();
    d.secs = num(n.secs, 5, MAX, d.secs); d.prep = num(n.prep, 0, 300, d.prep); if (ICONS.includes(n.icon)) d.icon = n.icon; if (/^#[0-9a-f]{6}$/i.test(n.color || '')) d.color = n.color;
    if (typeof n.on === 'boolean') d.on = n.on; if (typeof n.monitor === 'boolean') d.monitor = n.monitor;
    this.cfg().timed = Object.assign({}, this.cfg().timed, { list: L }); this.saveCfg(); return { ok: true, id: d.id, msg: fresh ? 'Added ' + d.name : 'Saved' };
  }
  del(id) { const L = this.defs(); if (!L.some((d) => d.id === id)) return { error: 'It\'s already gone' }; this.cfg().timed = Object.assign({}, this.cfg().timed, { list: L.filter((d) => d.id !== id) }); this.saveCfg(); return { ok: true, msg: 'Deleted' }; }
  reset() { const c = Object.assign({}, this.cfg().timed); delete c.list; this.cfg().timed = c; this.saveCfg(); return { ok: true, msg: 'Back to the ones it came with' }; }
  // which one a reward's name means. Anything counted in games stays with the challenge tracker.
  match(title) {
    const t = ' ' + String(title || '').toLowerCase().replace(/\s+/g, ' ').trim(); if (!this.S().on || /🍊/u.test(t) || /\b(games?|match|matches|raids?|deliver(y|ies)|stream)\b/.test(t)) return null; let best = null, len = 0;
    for (const d of this.defs()) for (const w of String(d.words || '').toLowerCase().split(',').map((x) => x.trim()).filter((x) => x.length > 2)) if (w.length > len && new RegExp('[^a-z0-9]' + w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).test(t)) { best = d; len = w.length; }
    return best;
  }
  // ---------- starting ----------
  buy(id, o) {
    o = o || {}; const d = this.def(id), S = this.S(); if (!d) return { error: 'That timed power-up isn\'t in the list any more' }; if (!S.on) return { error: 'Timed power-ups are switched off' };
    if (!d.on) { if (o.by !== undefined && this.feed) this.feed((o.by || 'Someone') + ' bought ' + d.name + ', but it\'s switched off', '#ff6b7d'); return { error: d.name + ' is switched off' }; }
    if (d.kind === 'mercy') return this.mercy(o); if (d.kind === 'double') return this.double(o);
    if (d.monitor) { const no = this.monitor ? this.monitor.problem() : 'Choose your gaming monitor first'; if (no) { if (this.feed) this.feed((o.by ? o.by + ' bought ' : '') + d.name + ', but it can\'t start. ' + no, '#ff6b7d'); return { error: no }; } }
    const secs = num(o.secs, 5, MAX, null) || lengthIn(o.title) || d.secs, by = txt(o.by, 40), c = this.st.cur;
    const same = c && c.phase !== 'done' && c.def === d.id ? c : this.st.q.find((x) => x.def === d.id);
    if (same) {   // bought again: more time on the same one
      const add = Math.min(secs, Math.max(0, MAX - same.total)); same.total += add; if (by && !same.by.includes(by)) same.by.push(by);
      if (same === c && c.phase === 'run') { if (c.paused) c.left += add; else c.endsAt += add * 1000; this.mon(); } this.save(); this.sync('more', { add }); this.talk((by ? by + ' added ' : 'Added ') + say(add) + ' to ' + d.name + '!');
      return { ok: true, msg: d.name + ': ' + say(add) + ' more' };
    }
    if (this.st.q.length >= 20) return { error: 'There are already 20 waiting' };
    const it = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 5), def: d.id, name: d.name, tell: d.tell, icon: d.icon, color: d.color, monitor: !!d.monitor, prep: d.prep, total: secs, by: by ? [by] : [], at: Date.now() };
    this.st.q.push(it); const first = !c || c.phase === 'done';
    this.talk((by ? by + ' used ' : 'Power-up: ') + d.name + ' for ' + say(secs) + '!' + (!first ? ' It\'s next in line.' : S.wait ? '' : d.prep ? ' ' + say(d.prep) + ' to get ready.' : ''));
    if (this.feed) this.feed((by ? by + ' used ' : '') + d.name + ' (' + say(secs) + ')', d.color);
    if (first && (!S.wait || o.now)) { this.st.cur = null; this.next(); } else { this.save(); this.sync('queued', { last: it.name }); }
    return { ok: true, msg: d.name + (first ? S.wait && !o.now ? ' is waiting for you to press Start' : ' started' : ' is next in line') };
  }
  next() {
    const it = this.st.q.shift(); if (!it) { this.st.cur = null; this.save(); this.sync(); return { error: 'Nothing is waiting' }; }
    this.st.cur = Object.assign(it, { phase: 'ready', left: null, paused: false, endsAt: Date.now() + it.prep * 1000 });
    if (!it.prep) return this.go(); this.save(); this.sync('ready'); return { ok: true, msg: it.name + ': get ready' };
  }
  go() {
    const c = this.st.cur; if (!c) return this.st.q.length ? this.next() : { error: 'Nothing to start' }; if (c.phase !== 'ready') return { error: c.name + ' is already running' };
    c.phase = 'run'; c.paused = false; c.left = null; c.endsAt = Date.now() + c.total * 1000; this.mon(); this.save(); this.sync('go'); return { ok: true, msg: c.name + ' is on' };
  }
  // keeps the monitor in step with the timer. Longer or shorter = the script is told the new end.
  mon() {
    const c = this.st.cur, M = this.monitor; if (!M) return; const want = !!(c && c.monitor && c.phase === 'run' && !c.paused);
    if (!want) { if (this.monOn) { this.monOn = null; M.on(); } return; }
    if (this.monOn === c.endsAt) return; const again = !!this.monOn; this.monOn = c.endsAt; if (again && M.until(c.endsAt).ok) return;
    const r = M.off((c.endsAt - Date.now()) / 1000); if (r.error && this.feed) this.feed('Monitor: ' + r.error, '#ff6b7d');
  }
  // ---------- buttons ----------
  pause(auto) {
    const c = this.st.cur; if (!c || c.phase === 'done') return { error: 'Nothing is running' };
    if (c.paused) { c.paused = false; c.auto = false; c.endsAt = Date.now() + c.left * 1000; c.left = null; } else { this.hold(c, Math.max(1, (c.endsAt - Date.now()) / 1000)); c.auto = !!auto; }
    this.mon(); this.save(); this.sync('pause'); return { ok: true, msg: c.name + (c.paused ? ' paused' : ' carries on') };
  }
  add(secs) {
    const c = this.st.cur; secs = num(secs, -MAX, MAX, 60); if (!c || c.phase === 'done') return { error: 'Nothing is running' };
    if (c.phase === 'ready') { c.total = Math.max(5, Math.min(MAX, c.total + secs)); } else { const now = c.paused ? c.left : (c.endsAt - Date.now()) / 1000, to = Math.max(0, Math.min(MAX, now + secs)); if (to <= 0) return this.finish(); if (c.paused) c.left = to; else c.endsAt = Date.now() + to * 1000; c.total = Math.max(c.total, to); this.mon(); }
    this.save(); this.sync('more', { add: secs }); return { ok: true, msg: (secs < 0 ? 'Took off ' : 'Added ') + say(Math.abs(secs)) };
  }
  double(o) {
    const c = this.st.cur, by = o && o.by; if (!c || c.phase === 'done') { if (this.feed) this.feed((by || 'Someone') + ' used Double it with nothing running', '#ffb020'); return { error: 'Nothing is running to double' }; }
    const left = c.phase === 'ready' ? c.total : c.paused ? c.left : (c.endsAt - Date.now()) / 1000, r = this.add(Math.round(left)); if (r.ok) this.talk((by ? by + ' doubled ' : 'Doubled: ') + c.name + '!'); return r.ok ? { ok: true, msg: c.name + ' doubled' } : r;
  }
  mercy(o) {
    const c = this.st.cur, by = o && txt(o.by, 40); if (!c || c.phase === 'done') { if (this.feed) this.feed((by || 'Someone') + ' used Mercy with nothing running', '#ffb020'); return { error: 'Nothing is running' }; }
    c.saved = by || ''; this.talk((by || 'Someone') + ' showed mercy: ' + c.name + ' is over!'); return this.finish('mercy');
  }
  finish(fx) {
    const c = this.st.cur; if (!c || c.phase === 'done') return { error: 'Nothing is running' };
    c.phase = 'done'; c.paused = false; c.doneAt = Date.now(); c.endsAt = null; this.mon(); this.st.done = [{ name: c.name, by: c.by, total: c.total, at: Date.now() }, ...this.st.done].slice(0, 20);
    if (fx !== 'mercy') this.talk(c.name + ' done!' + (c.by.length ? ' Thanks ' + c.by.join(', ') + '.' : '')); this.save(); this.sync(fx || 'done'); return { ok: true, msg: c.name + ' is over' };
  }
  // stop = take it off without a fuss
  stop() { const c = this.st.cur; if (!c) return { error: 'Nothing is running' }; this.st.cur = null; this.mon(); this.save(); this.sync('stop'); return { ok: true, msg: c.name + ' stopped' }; }
  clear() { this.st.q = []; const c = this.st.cur; this.st.cur = null; this.mon(); this.save(); this.sync('stop'); void c; return { ok: true, msg: 'All cleared' }; }
  drop(id) { const n = this.st.q.length; this.st.q = this.st.q.filter((x) => x.id !== id); this.save(); this.sync(); return n > this.st.q.length ? { ok: true, msg: 'Taken off the list' } : { error: 'It\'s already gone' }; }
  tick() {
    const c = this.st.cur, S = this.S(), away = S.away && this.away && this.away();
    if (!c) { if (this.st.q.length && !S.wait && !away) this.next(); return; }
    if (c.phase === 'done') { if (Date.now() - c.doneAt > 6000) { this.st.cur = null; if (this.st.q.length && !S.wait && !away) this.next(); else { this.save(); this.sync(); } } return; }
    if (away && !c.paused) return void this.pause(true); if (!away && c.paused && c.auto) return void this.pause();
    if (c.paused || Date.now() < c.endsAt) return; if (c.phase === 'ready') this.go(); else this.finish();
  }
  talk(m) { if (this.S().chat) try { this.sayAll(m); } catch (e) { /* no chat */ } }
  save() { try { fs.writeFileSync(this.file, JSON.stringify(this.st)); } catch (e) { /* disk busy */ } }
  sync(fx, x) { this.push(this.payload(fx, x)); }
  payload(fx, x) {
    const c = this.st.cur; return Object.assign({ type: 'timed', fx: fx || null, now: Date.now(), sounds: this.S().sounds, wait: this.S().wait, next: this.st.q.map((q) => ({ id: q.id, name: q.name, total: q.total, by: q.by, color: q.color })),
      cur: c ? { id: c.id, def: c.def, name: c.name, tell: c.tell, icon: c.icon, color: c.color, monitor: c.monitor, phase: c.phase, prep: c.prep, total: c.total, by: c.by, endsAt: c.endsAt, left: c.left, paused: !!c.paused, auto: !!c.auto, saved: c.saved || '' } : null }, x || {});
  }
  state() { return Object.assign(this.payload(), { settings: this.S(), defs: this.defs(), icons: ICONS, done: this.st.done, monitor: this.monitor ? this.monitor.state() : null }); }
}
module.exports = { Timed, DEFS, lengthIn, say };
