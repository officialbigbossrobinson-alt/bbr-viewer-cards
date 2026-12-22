// Test helpers. Start a TEST COPY of the app first with tests/run.sh (never your real one).
const B = process.env.BBR_URL || 'http://localhost:3111';
const post = (u, b) => fetch(B + u, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b || {}) }).then((r) => r.json());
const get = (u) => fetch(B + u).then((r) => r.json());
const ctl = (a) => fetch(B + '/control/' + a).then((r) => r.text());
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ev = async (code) => { const r = await post('/api/test/eval', { code }); if (r.err) throw new Error(r.err + ' :: ' + code.slice(0, 80)); return r.r; };
const emit = (platform, event, data) => post("/api/test/emit", { platform, event, data });
const chat = (platform, name, text) => emit(platform, "chat", { login: name.toLowerCase(), display: name, text, badges: [] });
let pass = 0, fail = 0; const bad = [];
const ok = (c, n, i) => { if (c) pass++; else { fail++; bad.push(n); } console.log((c ? 'PASS ' : 'FAIL ') + n + (i != null ? ' · ' + (typeof i === 'string' ? i : JSON.stringify(i)).slice(0, 220) : '')); };
const until = async (f, ms, step) => { const t = Date.now(); for (;;) { const r = await f(); if (r) return r; if (Date.now() - t > ms) return null; await sleep(step || 150); } };
function sse() { const buf = []; const c = new AbortController(); fetch(B + '/events?page=test', { signal: c.signal }).then(async (r) => { const rd = r.body.getReader(), dec = new TextDecoder(); let s = ''; for (;;) { const { value, done } = await rd.read(); if (done) break; s += dec.decode(value); let i; while ((i = s.indexOf('\n\n')) >= 0) { const m = /^data: (.*)$/m.exec(s.slice(0, i)); s = s.slice(i + 2); if (m) try { buf.push(JSON.parse(m[1])); } catch (e) { /* skip */ } } } }).catch(() => {}); return { buf, stop: () => c.abort() }; }
const done = () => { console.log('\n' + pass + ' passed, ' + fail + ' failed' + (bad.length ? ':\n  ' + bad.join('\n  ') : '')); process.exit(fail ? 1 : 0); };
module.exports = { B, post, get, ctl, sleep, ev, emit, chat, ok, until, sse, done };
