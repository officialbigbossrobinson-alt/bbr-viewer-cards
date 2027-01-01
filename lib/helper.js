// v60 The BBR Monitor Helper on the gaming PC (tools/helper/Helper.cs). It calls in here every few seconds and is told if its monitor should be off.
// State, not orders: a lost message can't leave the monitor off. If the helper hears nothing for 8 seconds it brings the monitor back by itself.
// Its own door on the home network (PORT + 2), open only once "On my gaming PC" is set up. It needs a secret key for everything
// except the download page, which needs the 6 number code shown on the dashboard (15 minutes, 10 tries). cfg.helper = { on, key, pc }
const http = require('http'), fs = require('fs'), os = require('os'), crypto = require('crypto');
const HOLD = 3000, GONE = 10000, CODE = 900000, TRIES = 10;
const txt = (x, n) => String(x == null ? '' : x).replace(/[\u0000-\u001f<>]/g, ' ').trim().slice(0, n);
const same = (a, b) => { const x = crypto.createHash('sha256').update(String(a)).digest(), y = crypto.createHash('sha256').update(String(b)).digest(); return crypto.timingSafeEqual(x, y); };
// real network cards first, then anything else (Hyper-V, VPNs)
function addresses() {
  const L = []; for (const [n, list] of Object.entries(os.networkInterfaces())) for (const a of list || []) if (a.family === 'IPv4' && !a.internal && !/^169\.254\./.test(a.address)) L.push({ ip: a.address, bad: /vethernet|virtual|vmware|vbox|docker|wsl|tailscale|hamachi|vpn|radmin|zerotier/i.test(n) ? 1 : 0, home: /^(192\.168|10)\./.test(a.address) ? 0 : 1 });
  return L.sort((a, b) => a.bad - b.bad || a.home - b.home).map((x) => x.ip);
}
class Helper {
  constructor(o) {   // cfg(), saveCfg(), port, exe, feed(text, colour)
    Object.assign(this, o); this.boot = crypto.randomBytes(4).toString('hex'); this.n = 1; this.job = Date.now(); this.want = null; this.back = 0; this.mon = null; this.seen = 0; this.r = { is: 'on', err: '', job: 0, skip: 0 }; this.mons = null; this.wait = new Set(); this.err = ''; this.code = null; this.ask = false; this.door = '';
  }
  C() { return this.cfg().helper || {}; }
  up() { return !!this.seen && Date.now() - this.seen < GONE; }
  is() { return this.up() ? this.want && this.r.is === 'on' && this.r.job !== this.want.job ? 'going' : this.r.is : 'on'; }
  // ---------- what the rest of the app uses ----------
  off(S, secs) {
    if (!this.up()) return { error: 'Your gaming PC isn\'t connected' }; this.err = ''; const end = Date.now() + Math.round(secs * 1000); this.want = { job: ++this.job, id: S.id, how: S.how, end }; this.mon = { id: S.id, how: S.how }; this.timer(); this.bump(); return { ok: true };
  }
  until(ms) { if (!this.want || this.r.skip === this.want.job || ms <= Date.now()) return { error: 'Not off' }; this.want.end = ms; this.timer(); this.bump(); return { ok: true }; }
  on() { if (!this.want) return { ok: true }; this.want = null; clearTimeout(this.t); this.bump(); return { ok: true }; }
  rescue(S) { if (!S.id) return { error: 'Choose your gaming monitor first' }; this.want = null; clearTimeout(this.t); this.mon = { id: S.id, how: S.how }; this.back++; this.bump(); return this.up() ? { ok: true, msg: 'Bringing it back' } : { error: 'Your gaming PC isn\'t connected. Its monitor comes back by itself within a few seconds. If it doesn\'t, use its power button' }; }
  async list() {
    if (!this.up()) return { error: 'Your gaming PC isn\'t connected' }; this.mons = null; this.ask = true; this.bump(); const t = Date.now();
    while (!this.mons) { if (Date.now() - t > 15000) return { error: 'The gaming PC took too long to answer. Try again.' }; await new Promise((r) => setTimeout(r, 100)); } return { list: this.mons };
  }
  timer() { clearTimeout(this.t); this.t = setTimeout(() => this.on(), Math.max(0, this.want.end - Date.now())); if (this.t.unref) this.t.unref(); }
  // ---------- buttons ----------
  act(a) {
    const c = Object.assign({}, this.C());
    if (a === 'setup') { if (!c.key) c.key = crypto.randomBytes(24).toString('base64url'); c.on = true; this.save(c); this.code = { n: String(crypto.randomInt(0, 1000000)).padStart(6, '0'), end: Date.now() + CODE, tries: 0 }; this.open(); return { ok: true }; }
    if (a === 'forget') { this.on(); this.save({ on: false }); this.code = null; this.seen = 0; this.mons = null; this.r = { is: 'on', err: '', job: 0, skip: 0 }; this.err = ''; this.close(); return { ok: true, msg: 'Disconnected. Set it up again whenever you like.' }; }
    return { error: 'Unknown action' };
  }
  save(c) { this.cfg().helper = c; this.saveCfg(); }
  state() {
    const on = !!this.C().on, k = this.code && this.code.end > Date.now() ? this.code : null, ip = addresses();
    return { on, up: this.up(), pc: this.C().pc || '', url: on && ip[0] ? ip[0] + ':' + this.port : '', more: on ? ip.slice(1, 4).map((x) => x + ':' + this.port) : [], code: on && k ? k.n : '', door: this.door };
  }
  // ---------- the file, with this PC's address and key on the end so there's nothing to type ----------
  pair() { return { key: this.C().key, port: this.port, hosts: [...addresses(), os.hostname()].slice(0, 8) }; }
  file() { try { return Buffer.concat([fs.readFileSync(this.exe), Buffer.from('\nBBRPAIR:' + Buffer.from(JSON.stringify(this.pair())).toString('base64') + ':BBREND\n')]); } catch (e) { return null; } }
  fileHead(b) { return { 'Content-Type': 'application/octet-stream', 'Content-Length': b.length, 'Content-Disposition': 'attachment; filename="BBR-Monitor-Helper.exe"', 'Cache-Control': 'no-store' }; }
  // the code, right or wrong. Too many wrong ones and it's dead.
  good(x) { const k = this.code; if (!k || k.end < Date.now()) return 'That code has run out. Press Get a new code on the streaming PC.'; if (same(k.n, String(x || '').replace(/\D/g, ''))) return ''; if (++k.tries >= TRIES) this.code = null; return 'That\'s not the code. Check the streaming PC.'; }
  // ---------- the door ----------
  close() { for (const w of [...this.wait]) w(); if (this.srv) { this.srv.close(); if (this.srv.closeAllConnections) this.srv.closeAllConnections(); this.srv = null; } this.door = ''; }
  open() {
    if (this.srv || !this.C().on || !this.C().key) return; const s = this.srv = http.createServer((q, r) => { this.serve(q, r).catch(() => { try { r.writeHead(400); r.end(); } catch (e) { /* gone */ } }); });
    s.on('error', (e) => { this.door = e.code === 'EADDRINUSE' ? 'Something else on this PC is using port ' + this.port : e.message; console.error('[helper] ' + this.door); if (this.srv === s) this.srv = null; }); s.listen(this.port, '0.0.0.0', () => { this.door = ''; });
  }
  body(q) { return new Promise((ok, no) => { let b = ''; q.setEncoding('utf8'); q.on('data', (c) => { b += c; if (b.length > 65536) { q.destroy(); no(new Error('big')); } }); q.on('end', () => { try { const o = JSON.parse(b || '{}'); ok(o && typeof o === 'object' ? o : {}); } catch (e) { no(e); } }); q.on('error', no); }); }
  async serve(q, r) {
    const u = new URL(q.url, 'http://x'), J = (c, o) => { r.writeHead(c, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); r.end(JSON.stringify(o)); }, H = (c, m) => { r.writeHead(c, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Frame-Options': 'DENY' }); r.end(page(m)); };
    if (q.method === 'GET' && u.pathname === '/') return H(200, '');
    if (q.method === 'GET' && u.pathname === '/get') { const e = this.good(u.searchParams.get('code')); if (e) return H(403, e); const x = this.file(); if (!x) return H(500, 'The helper file is missing. Install the app again on the streaming PC.'); r.writeHead(200, this.fileHead(x)); return r.end(x); }
    if (q.method === 'POST' && u.pathname === '/pair') { const b = await this.body(q), e = this.good(b.code); return e ? J(200, { error: e }) : J(200, this.pair()); }
    if (q.method === 'POST' && u.pathname === '/poll') { if (!same(q.headers['x-bbr-key'] || '', this.C().key || '')) { q.resume(); return J(403, { error: 'key' }); } return this.poll(await this.body(q), r, J); }
    r.writeHead(404); r.end();
  }
  poll(b, r, J) {
    const was = this.up(), before = this.r.is; this.seen = Date.now(); const me = txt(b.me, 40);
    this.r = { is: ['on', 'off', 'stuck'].includes(b.is) ? b.is : 'on', err: txt(b.err, 200), job: +b.job || 0, skip: +b.skip || 0 }; if (this.r.err !== this.err) { this.err = this.r.err; if (this.err && this.feed) this.feed('Monitor: ' + this.err, '#ff6b7d'); }
    if (this.r.is === 'stuck' && before !== 'stuck') this.n++;
    if (Array.isArray(b.mons)) { const L = b.mons.slice(0, 16).filter((m) => m && m.id).map((m) => ({ id: String(m.id).slice(0, 300), name: txt(m.name, 80), w: +m.w || 0, h: +m.h || 0, x: +m.x || 0, y: +m.y || 0, primary: !!m.primary, ddc: !!m.ddc })); if (!this.ask) this.mons = L; }
    const pc = txt(b.pc, 40); if (pc && pc !== this.C().pc) this.save(Object.assign({}, this.C(), { pc })); if (!was && this.feed) this.feed('Gaming PC connected (' + (pc || 'helper') + ')', '#3dff9a');
    this.watch(); const rev = this.boot + '.' + this.n;
    if (b.now) return J(200, { ok: true });
    const list = this.ask; if (list) this.ask = false; else if (b.rev === rev) { const go = () => { clearTimeout(t); this.wait.delete(go); if (!r.writableEnded) this.answer(J, me); }, t = setTimeout(go, HOLD); this.wait.add(go); r.on('close', () => { clearTimeout(t); this.wait.delete(go); }); return; }
    this.answer(J, me, list);
  }
  answer(J, me, list) { const w = this.want; if (this.ask) { this.ask = false; list = true; } J(200, { rev: this.boot + '.' + this.n, back: this.back, mon: this.mon, list: !!list, want: w ? { job: w.job, id: w.id, how: w.how, left: Math.max(0, w.end - Date.now()) } : null }); }
  bump() { this.n++; for (const w of [...this.wait]) w(); }
  // says so once if it goes quiet
  watch() { clearTimeout(this.w); this.w = setTimeout(() => { if (this.C().on && this.feed) this.feed(this.want ? 'Lost your gaming PC. Its monitor comes back on by itself' : 'Gaming PC disconnected', '#ffb020'); }, GONE + 200); if (this.w.unref) this.w.unref(); }
}
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const page = (m) => '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>BBR Monitor Helper</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0b0f14;color:#e8eef5;font:17px/1.5 "Segoe UI",system-ui,sans-serif}main{max-width:460px;padding:24px}h1{font-size:28px;margin:0 0 8px}p,li{color:#b4c0cd}b{color:#e8eef5}form{display:flex;gap:10px;margin:20px 0}input{width:150px;font:600 26px/1 Consolas,monospace;letter-spacing:4px;padding:12px;border-radius:8px;border:1px solid #46566a;background:#121922;color:#fff}button{font:600 17px "Segoe UI",sans-serif;padding:12px 20px;border:0;border-radius:8px;background:#ffb020;color:#1a1200;cursor:pointer}:focus-visible{outline:3px solid #4dc3ff;outline-offset:2px}.e{color:#ff8d9a}</style><main><h1>BBR Monitor Helper</h1><p>For the PC your <b>gaming monitor</b> is plugged into. Type the 6 numbers from the streaming PC.</p>' + (m ? '<p class="e" role="alert">' + esc(m) + '</p>' : '') + '<form action="/get"><input name="code" inputmode="numeric" maxlength="7" autocomplete="off" autofocus aria-label="Code" required><button>Download</button></form><ol><li>Put the file somewhere it can stay, like Documents, then open it.</li><li>The browser or Windows may warn about it because it\'s home-made. Choose <b>Keep</b>, then <b>More info</b> and <b>Run anyway</b>.</li><li>It connects by itself. Go back to the streaming PC to choose the monitor.</li></ol></main></html>';
module.exports = { Helper, addresses };
