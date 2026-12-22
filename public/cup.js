// v49 The Cup on stream: strip, opening, the draw, "next up" with the ready check, the bracket and the champion.
// The ties themselves are the normal 3D shootout. Used by the BBR overlay, or on its own at /cup.
window.CUP = (function () {
  'use strict';
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // [main colour, dark, panel, text on the main colour]
  const LOOK = { gold: ['#f2c14e', '#12100b', '#211c12', '#171207'], night: ['#d6ff4f', '#0a0f14', '#161e27', '#10160a'], ice: ['#8be9ff', '#07131c', '#0f2533', '#04141c'], ember: ['#ff5a3c', '#150a0a', '#2a1412', '#fff'], dogs: ['#4d8dff', '#070d1c', '#111d38', '#fff'] };
  const PF = { twitch: '#9146FF', kick: '#53FC18', youtube: '#FF0033' };
  let stage = null, el = null, strip = null, st = null, skew = 0, css = false, hideT = null, iv = null, mode = '', timers = [], quiet = false, busyBattle = false;
  const now = () => Date.now() + skew, later = (f, ms) => { const t = setTimeout(f, ms); timers.push(t); return t; };
  const snd = (n, at, x) => { try { if (!quiet && window.SFX && SFX.play) SFX.play(n, at || 0, x); } catch (e) { /* no audio */ } };
  const mmss = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
  function addCss() {
    if (css) return; css = true; const s = document.createElement('style');
    s.textContent = `
.cup,.cups{font-family:'Barlow Condensed','Arial Narrow',sans-serif;color:#F5F3EE;pointer-events:none}.cup *,.cups *{box-sizing:border-box}
.cup{position:absolute;inset:0;z-index:58;overflow:hidden}
.cup .bg{position:absolute;inset:0;background:var(--d);opacity:.97}
.cup .bg::before{content:'';position:absolute;inset:0;background:radial-gradient(1100px 620px at 50% 46%,var(--p),transparent 72%)}
.cup .hd{position:absolute;left:0;right:0;top:34px;text-align:center}
.cup .hd b{display:block;font-size:76px;font-weight:800;line-height:1;letter-spacing:1px;text-transform:uppercase}
.cup .hd span{display:block;margin-top:6px;font-size:28px;font-weight:600;color:var(--c)}
.cup svg.ln{position:absolute;left:0;top:0;width:1920px;height:1080px}
.cup .tie{position:absolute;border-radius:8px;background:var(--p);border:2px solid rgba(255,255,255,.14);overflow:hidden}
.cup .tie.on{border-color:var(--c);box-shadow:0 0 0 4px var(--c)}
.cup .tie .w{display:flex;align-items:center;gap:8px;padding:0 10px 0 12px;font-weight:700;border-left:6px solid transparent;white-space:nowrap}
.cup .tie .w+.w{border-top:2px solid rgba(255,255,255,.1)}
.cup .tie .w span{flex:1;overflow:hidden;text-overflow:ellipsis}.cup .tie .w em{font-style:normal;font-weight:800}
.cup .tie .w.win{background:var(--c);color:var(--k)}.cup .tie .w.lose{opacity:.42}
.cup .tie .w.tbd{color:rgba(255,255,255,.3)}
.cup .rn{position:absolute;text-align:center;font-size:24px;font-weight:700;color:rgba(255,255,255,.65);text-transform:uppercase;letter-spacing:1px}
.cup .reel{position:absolute;left:50%;top:148px;transform:translateX(-50%);padding:8px 40px;border-radius:10px;background:var(--c);color:var(--k);font-size:54px;font-weight:800;line-height:1.15;text-transform:uppercase;white-space:nowrap;min-width:420px;text-align:center}
.cup .ft{position:absolute;left:0;right:0;bottom:34px;text-align:center;font-size:32px;font-weight:700;color:rgba(255,255,255,.75)}.cup .ft b{color:var(--c)}
.cup .test{position:absolute;right:40px;top:40px;font-size:22px;font-weight:800;letter-spacing:3px;color:#111;background:#ffb020;padding:3px 14px;border-radius:6px}
/* opening + champion */
.cup .op{position:absolute;left:50%;top:50%;width:1240px;margin:-240px 0 0 -620px;height:480px;border-radius:18px;background:var(--d);border:3px solid var(--c);display:flex;align-items:center;gap:40px;padding:30px 60px;box-shadow:0 30px 90px rgba(0,0,0,.6)}
.cup .op .tr{width:300px;flex:none}.cup .op h1{margin:0;font-size:104px;line-height:.95;font-weight:800;text-transform:uppercase}
.cup .op p{margin:12px 0 0;font-size:36px;font-weight:600;color:#d5d0c6}.cup .op .go{display:inline-block;margin-top:22px;padding:8px 26px;border-radius:10px;background:var(--c);color:var(--k);font-size:52px;font-weight:800}
.cup .ch{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;gap:70px}
.cup .ch .tr,.cup .ch .tx{position:relative;z-index:2}.cup .ch .tr{width:430px}.cup .ch .tx{max-width:900px}.cup .ch .k{font-size:40px;font-weight:700;color:var(--c)}
.cup .ch .n{font-size:190px;font-weight:800;line-height:.9;text-transform:uppercase;white-space:nowrap}.cup .ch .s{margin-top:22px;font-size:44px;font-weight:600;color:#d5d0c6}
.cup .cf{position:absolute;top:-30px;width:14px;height:26px;border-radius:2px;animation:cupF linear infinite}@keyframes cupF{to{transform:translateY(1150px) rotate(760deg)}}
/* next up */
.cup .nx{position:absolute;left:50%;top:50%;width:1500px;margin:-270px 0 0 -750px;height:540px;border-radius:18px;background:var(--d);border:3px solid var(--c);box-shadow:0 30px 90px rgba(0,0,0,.6);transition:all .6s cubic-bezier(.3,.9,.3,1);overflow:hidden}
.cup .nx .k{position:absolute;left:0;right:0;top:26px;text-align:center;font-size:40px;font-weight:700}.cup .nx .k b{color:var(--c)}
.cup .nx .pl{position:absolute;top:104px;width:610px;text-align:center}.cup .nx .pl.a{left:40px}.cup .nx .pl.b{right:40px}
.cup .nx .av{width:170px;height:170px;margin:0 auto;border-radius:50%;background:var(--p) center/cover;border:6px solid var(--c);display:flex;align-items:center;justify-content:center;font-size:84px;font-weight:800;color:var(--c)}
.cup .nx .n{margin-top:12px;font-size:78px;font-weight:800;line-height:1.05;text-transform:uppercase;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.cup .nx .o{font-size:30px;font-weight:600;color:#c9c4ba}.cup .nx .o i{display:inline-block;width:14px;height:14px;border-radius:50%;margin-right:8px}
.cup .nx .rd{display:inline-block;margin-top:10px;padding:4px 22px;border-radius:8px;font-size:34px;font-weight:800;border:3px solid rgba(255,255,255,.3);color:rgba(255,255,255,.75)}.cup .nx .rd.y{background:#35d27a;border-color:#35d27a;color:#04210f}
.cup .nx .vs{position:absolute;left:50%;top:190px;width:200px;margin-left:-100px;text-align:center;font-size:110px;font-weight:800;color:var(--c);line-height:1}
.cup .nx .cd{position:absolute;left:0;bottom:0;height:12px;background:var(--c)}
.cup .nx.sm{width:1100px;margin-left:-550px;top:auto;bottom:130px;margin-top:0;height:134px}
.cup .nx.sm .k,.cup .nx.sm .av,.cup .nx.sm .o{display:none}.cup .nx.sm .pl{top:20px;width:440px;display:flex;flex-direction:column;align-items:center}.cup .nx.sm .pl.a{left:16px}.cup .nx.sm .pl.b{right:16px}
.cup .nx.sm .n{margin:0;font-size:42px;max-width:430px;line-height:1}.cup .nx.sm .rd{margin-top:4px;font-size:24px;padding:0 14px}.cup .nx.sm .vs{top:26px;font-size:56px}
/* strip */
.cups{position:absolute;left:50%;top:16px;transform:translateX(-50%);z-index:40;display:flex;height:50px;border-radius:10px;overflow:hidden;background:var(--d);border:2px solid var(--c);font-size:26px;font-weight:700;line-height:46px;white-space:nowrap}
.cups b{padding:0 18px;background:var(--c);color:var(--k);font-weight:800;text-transform:uppercase}.cups span{padding:0 18px}.cups em{font-style:normal;color:var(--c);font-weight:800;font-variant-numeric:tabular-nums}
`;
    document.head.appendChild(s);
  }
  function paint(n, a) {
    const L = (LOOK[a.look] || LOOK.gold).slice(); if (a.look === 'theme' && /^#[0-9a-f]{6}$/i.test(a.accent || '')) { L[0] = a.accent; L[1] = '#0b0d11'; L[2] = '#1a1e26'; }
    if (a.colour) L[0] = a.colour;
    if (a.colour || a.look === 'theme') { const c = parseInt(L[0].slice(1), 16), l = (0.3 * (c >> 16) + 0.59 * ((c >> 8) & 255) + 0.11 * (c & 255)); L[3] = l > 130 ? '#101010' : '#fff'; }
    ['--c', '--d', '--p', '--k'].forEach((k, i) => n.style.setProperty(k, L[i]));
  }
  // four trophies, drawn here
  function trophy(t) {
    const o = '<svg class="tr" viewBox="0 0 300 360" xmlns="http://www.w3.org/2000/svg"><g fill="var(--c)">', base = '<rect x="104" y="296" width="92" height="18" rx="4"/><rect x="82" y="314" width="136" height="34" rx="6"/><rect x="104" y="322" width="92" height="18" rx="3" fill="var(--d)"/>', sh = '<path fill="#fff" opacity=".28" d="';
    if (t === 'shield') return o + '<path d="M150 14 276 52v112c0 86-56 138-126 172C80 302 24 250 24 164V52z"/><path fill="var(--d)" d="M150 40 252 71v92c0 70-44 113-102 142C92 276 48 233 48 163V71z"/><path d="m150 84 20 42 46 6-34 32 9 46-41-23-41 23 9-46-34-32 46-6z"/></g></svg>';
    if (t === 'boot') return o + '<path d="M70 60h74l10 92c34 26 84 28 104 52 10 12 8 34-4 40H76c-14 0-20-12-18-26z"/><path fill="var(--d)" d="M152 128l28-12 4 10-28 12zM162 146l26-12 5 9-25 13zM176 162l24-12 6 9-24 12z"/><rect x="66" y="250" width="22" height="20"/><rect x="112" y="250" width="22" height="20"/><rect x="190" y="250" width="22" height="20"/><rect x="226" y="250" width="20" height="20"/><rect x="138" y="270" width="24" height="26"/>' + base + '</g></svg>';
    if (t === 'star') return o + '<path d="m150 8 40 82 90 12-66 62 17 90-81-44-81 44 17-90-66-62 90-12z"/>' + sh + 'm150 8 0 202-81 44 17-90-66-62 90-12z"/><path d="M132 214h36l8 82h-52z"/>' + base + '</g></svg>';
    return o + '<path d="M72 20h156v96c0 62-30 104-62 116v64h-32v-64C102 220 72 178 72 116z"/><path fill="none" stroke="var(--c)" stroke-width="18" d="M74 48H28c0 62 18 98 62 106M226 48h46c0 62-18 98-62 106"/>' + sh + 'M92 34h26v90c0 40 10 70 22 92-30-16-48-52-48-96z"/><rect x="64" y="12" width="172" height="18" rx="6"/>' + base + '</g></svg>';
  }
  const fit = (n, max, min) => { let f = max; n.style.fontSize = f + 'px'; while (n.scrollWidth > n.clientWidth + 1 && f > min) { f -= 4; n.style.fontSize = f + 'px'; } };
  const nm = (a, k) => (a.E[k] || {}).n || '';
  function clear() { timers.forEach(clearTimeout); timers = []; clearTimeout(hideT); clearInterval(iv); iv = null; if (el) { el.remove(); el = null; } mode = ''; }
  function fade() { if (!el) return; const o = el; el = null; mode = ''; clearInterval(iv); timers.forEach(clearTimeout); timers = []; o.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 450, fill: 'forwards' }).onfinish = () => o.remove(); }
  function open(a, html, m) { clear(); mode = m; el = document.createElement('div'); el.className = 'cup'; paint(el, a); el.innerHTML = html + (a.test ? '<div class="test">TEST</div>' : ''); (stage || document.body).appendChild(el); el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 350 }); }

  // ---------- bracket: two halves that meet at the final in the middle ----------
  function layout(a) {
    const R = a.rounds.length, cols = 2 * R - 1, W = 1920 - 100, cw = W / cols, gap = cols > 7 ? 18 : cols > 5 ? 30 : 60, tw = Math.min(400, cw - gap), n0 = Math.max(1, a.rounds[0].length / 2), top = 250, H = 690, th = Math.min(120, H / n0 - 16), P = {};
    a.rounds.forEach((r, i) => r.forEach((t, j) => {
      const fin = i === R - 1, half = r.length / 2, right = !fin && j >= half, k = right ? j - half : j, n = fin ? 1 : half;
      const c = fin ? R - 1 : right ? cols - 1 - i : i, h = fin ? Math.max(th, 120) : th;
      P[t.id] = { x: 50 + c * cw + (cw - tw) / 2, y: top + (k + 0.5) * H / n - h / 2, w: tw, h, right, fin };
    }));
    if (a.third) { const f = P[a.rounds[R - 1][0].id]; P.T3 = { x: f.x, y: Math.min(870, f.y + 230), w: f.w, h: Math.min(100, f.h), third: true }; }
    return { P, R, cols, cw, top };
  }
  function row(a, t, k, h) {
    const key = t[k], w = t.w && t.w === key, l = t.w && key && t.w !== key, s = t.s ? t.s[k === 'a' ? 0 : 1] : t.how && w ? '✓' : '', f = Math.min(38, Math.max(20, h * 0.36));
    return '<div class="w ' + (w && !t.bye ? 'win' : l ? 'lose' : key ? '' : 'tbd') + '" data-k="' + esc(key || '') + '" style="height:' + (h / 2 - 1) + 'px;font-size:' + f + 'px"><span>' + (key ? esc(nm(a, key)) : t.bye ? 'bye' : '–') + '</span>' + (s !== '' ? '<em>' + s + '</em>' : '') + '</div>';
  }
  function bracket(a, o) {
    o = o || {}; const L = layout(a), next = a.next && a.next.id;
    let lines = '', ties = '';
    a.rounds.forEach((r, i) => r.forEach((t) => {
      const p = L.P[t.id]; ties += '<div class="tie' + (t.id === o.tie || (!o.tie && t.id === next && !o.draw) ? ' on' : '') + '" data-id="' + t.id + '" style="left:' + p.x + 'px;top:' + p.y + 'px;width:' + p.w + 'px;height:' + p.h + 'px">' + row(a, t, 'a', p.h) + row(a, t, 'b', p.h) + '</div>';
      const nx = a.rounds[i + 1] && a.rounds[i + 1][t.i >> 1]; if (!nx) return;
      const q = L.P[nx.id], x1 = p.right ? p.x : p.x + p.w, x2 = p.right ? q.x + q.w : q.x, y1 = p.y + p.h / 2, y2 = q.y + q.h / 2, m = (x1 + x2) / 2;
      lines += '<path d="M' + x1 + ' ' + y1 + 'H' + m + 'V' + y2 + 'H' + x2 + '" fill="none" stroke="' + (t.w ? 'var(--c)' : 'rgba(255,255,255,.22)') + '" stroke-width="' + (t.w ? 4 : 2) + '"/>';
    }));
    if (a.third) { const p = L.P.T3, t = a.third; ties += '<div class="rn" style="left:' + p.x + 'px;top:' + (p.y - 36) + 'px;width:' + p.w + 'px">Third place</div><div class="tie' + (t.id === o.tie ? ' on' : '') + '" data-id="T3" style="left:' + p.x + 'px;top:' + p.y + 'px;width:' + p.w + 'px;height:' + p.h + 'px">' + row(a, t, 'a', p.h) + row(a, t, 'b', p.h) + '</div>'; }
    let rn = ''; for (let c = 0; c < L.cols; c++) { const i = c < L.R ? c : L.cols - 1 - c; if (i === L.R - 1) { const p = L.P[a.rounds[i][0].id]; rn += '<div class="rn" style="left:' + p.x + 'px;top:' + (p.y - 44) + 'px;width:' + p.w + 'px;color:var(--c);font-size:34px">Final</div>'; } else rn += '<div class="rn" style="left:' + (50 + c * L.cw) + 'px;top:206px;width:' + L.cw + 'px">' + (a.names[i] === 'SEMI-FINAL' ? 'Semi-final' : a.names[i] === 'QUARTER-FINAL' ? 'Quarter-final' : esc(a.names[i][0] + a.names[i].slice(1).toLowerCase())) + '</div>'; }
    const n = a.next, foot = o.draw ? '' : n ? 'Next: <b>' + esc(nm(a, n.a)) + '</b> v <b>' + esc(nm(a, n.b)) + '</b>' + (a.nextAt && a.pace === 'timer' && a.nextAt - now() > 30000 ? ' in ' + Math.ceil((a.nextAt - now()) / 60000) + ' min' : a.pace === 'game' && !a.owed ? ' after the next game' : '') : '';
    open(a, '<div class="bg"></div><div class="hd"><b>' + esc(a.name) + '</b><span>' + esc(o.draw ? 'The draw' : a.sub || (a.prize ? 'Playing for: ' + a.prize : '1 v 1 penalty shootout')) + '</span></div><svg class="ln">' + lines + '</svg>' + rn + ties + '<div class="ft">' + foot + '</div>', 'bracket');
    el.querySelectorAll('.tie .w span').forEach((s) => { let f = parseInt(s.parentNode.style.fontSize, 10); while (s.scrollWidth > s.clientWidth + 1 && f > 15) { f -= 1; s.parentNode.style.fontSize = f + 'px'; } });
    return L;
  }
  function draw(a) {
    bracket(a, { draw: true }); snd('riser');
    const slots = [...el.querySelectorAll('.w[data-k]')].filter((x) => x.dataset.k && a.rounds[0].some((t) => t.id === x.parentNode.dataset.id)), pre = [...el.querySelectorAll('.w[data-k]')].filter((x) => x.dataset.k && !slots.includes(x)), all = slots.map((s) => nm(a, s.dataset.k));
    slots.concat(pre).forEach((s) => { s.querySelector('span').style.visibility = 'hidden'; });
    const reel = document.createElement('div'); reel.className = 'reel'; reel.textContent = '…'; el.querySelector('.hd span').style.visibility = 'hidden'; el.appendChild(reel);
    const each = Math.max(260, (a.drawMs - 2500) / Math.max(1, slots.length));
    const order = slots.map((s, i) => i).sort((p, q) => ((p * 7919 + 13) % 31) - ((q * 7919 + 13) % 31));   // slots fill all over the bracket
    let i = 0; const spin = setInterval(() => { if (i < slots.length) reel.textContent = all[Math.floor(Math.random() * all.length)]; }, 60); timers.push(spin); later(() => clearInterval(spin), a.drawMs + 500);
    order.forEach((s, n) => later(() => { i = n; const x = slots[s], sp = x.querySelector('span'); reel.textContent = nm(a, x.dataset.k); sp.style.visibility = ''; x.animate([{ background: 'var(--c)', color: 'var(--k)' }, { background: 'transparent' }], { duration: 900 }); sp.animate([{ transform: 'translateX(-40px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 220 }); snd('tick'); }, 1200 + n * each));
    later(() => { clearInterval(spin); pre.forEach((x) => { x.querySelector('span').style.visibility = ''; }); reel.remove(); const h = el.querySelector('.hd span'); h.style.visibility = ''; h.textContent = 'The draw is made'; if (a.next) { el.querySelector('.ft').innerHTML = 'First up: <b>' + esc(nm(a, a.next.a)) + '</b> v <b>' + esc(nm(a, a.next.b)) + '</b>'; const t = el.querySelector('[data-id="' + a.next.id + '"]'); if (t) t.classList.add('on'); } snd('impact'); snd('cheer', 0.1, 3); }, 1500 + slots.length * each);
    hideT = later(fade, a.drawMs + a.bracketSecs * 1000);
  }
  // the winner slides along the line into the next round
  function advance(a, id) {
    const L = bracket(a, { tie: id }), t = a.rounds.flat().concat(a.third || []).find((x) => x && x.id === id); snd('whoosh');
    if (t && t.w && id !== 'T3') {
      const nx = a.rounds[t.r + 1] && a.rounds[t.r + 1][t.i >> 1], from = el.querySelector('[data-id="' + id + '"] .win'), to = nx && el.querySelector('[data-id="' + nx.id + '"] .w[data-k="' + CSS.escape(t.w) + '"]');
      if (from && to) {
        const p = L.P[id], q = L.P[nx.id], f = document.createElement('div'); to.style.visibility = 'hidden'; const fy = p.y + from.offsetTop, ty = q.y + to.offsetTop;
        f.className = 'tie'; f.style.cssText = 'left:' + p.x + 'px;top:' + fy + 'px;width:' + p.w + 'px;height:' + p.h / 2 + 'px;z-index:4;background:var(--c);color:var(--k)'; f.innerHTML = '<div class="w" style="height:100%;font-size:' + from.style.fontSize + '"><span>' + esc(nm(a, t.w)) + '</span></div>'; el.appendChild(f);
        const an = f.animate([{ transform: 'none' }, { transform: 'translate(' + (q.x - p.x) + 'px,' + (ty - fy) + 'px)' }], { duration: 1100, delay: 900, easing: 'cubic-bezier(.5,0,.2,1)', fill: 'forwards' });
        an.onfinish = () => { to.style.visibility = ''; f.remove(); to.animate([{ background: 'var(--c)', color: 'var(--k)' }, { background: 'transparent' }], { duration: 900 }); snd('ding'); };
      }
    }
    hideT = later(fade, a.bracketSecs * 1000);
  }
  function opening(a) {
    open(a, '<div class="op">' + trophy(a.trophy) + '<div><h1>' + esc(a.name) + '</h1><p>' + esc(a.sub || '1 v 1 penalty knockout, up to ' + a.size + ' players') + (a.prize ? '<br>Prize: ' + esc(a.prize) : '') + '</p><div class="go">Type !cup to enter</div></div></div>', 'open');
    el.querySelector('.op').animate([{ transform: 'translateY(60px)' }, { transform: 'none' }], { duration: 500, easing: 'cubic-bezier(.2,.9,.3,1)' }); snd('fanfare'); hideT = later(fade, 9000);
  }
  function nextUp(a) {
    const c = a.cur, t = a.rounds.flat().concat(a.third || []).find((x) => x && x.id === c.id); if (!t) return;
    const P = (k, s) => { const e = a.E[t[k]] || {}; return '<div class="pl ' + s + '" data-k="' + esc(t[k]) + '"><div class="av"' + (e.av && /^https?:|^\//.test(e.av) ? ' style="background-image:url(\'' + esc(e.av) + '\')"></div>' : '>' + esc(String(e.n || '?')[0].toUpperCase()) + '</div>') + '<div class="n">' + esc(e.n) + '</div><div class="o"><i style="background:' + (PF[e.p] || '#888') + '"></i>Card rating ' + (e.o || '?') + '</div>' + (c.check ? '<div class="rd">type !ready</div>' : '') + '</div>'; };
    open(a, '<div class="nx"><div class="k"><b>' + esc(a.name) + '</b> · ' + esc(c.round[0] + c.round.slice(1).toLowerCase()) + '</div>' + P('a', 'a') + '<div class="vs">v</div>' + P('b', 'b') + '<div class="cd"></div></div>', 'next');
    el.querySelectorAll('.nx .n').forEach((n) => fit(n, 78, 40)); snd('boom'); snd('whistle', 0.4); ready(a);
    const from = now(), nx = el.querySelector('.nx'); if (c.check) later(() => { nx.classList.add('sm'); nx.querySelectorAll('.n').forEach((n) => { n.style.fontSize = ''; }); }, 9000);
    iv = setInterval(() => { const b = el && el.querySelector('.cd'); if (b && st && st.cur) b.style.width = Math.max(0, Math.min(100, 100 * (st.cur.endsAt - now()) / Math.max(1, c.endsAt - from))) + '%'; }, 200);
  }
  function ready(a) { if (!el || mode !== 'next' || !a.cur) return; el.querySelectorAll('.pl').forEach((p) => { const r = p.querySelector('.rd'); if (r && a.cur.ready.includes(p.dataset.k) && !r.classList.contains('y')) { r.classList.add('y'); r.textContent = 'READY'; snd('ding'); } }); }
  function champion(a) {
    const F = a.rounds[a.rounds.length - 1][0], l = F.a === a.champion ? F.b : F.a, s = F.s ? Math.max(...F.s) + '–' + Math.min(...F.s) + ' in the final against ' + nm(a, l) : 'Beats ' + nm(a, l) + ' in the final';
    open(a, '<div class="bg"></div><div class="ch">' + trophy(a.trophy) + '<div class="tx"><div class="k">' + esc(a.name) + ' champion</div><div class="n">' + esc(nm(a, a.champion)) + '</div><div class="s">' + esc(s) + (a.prize ? '<br>Wins: ' + esc(a.prize) : '') + '</div></div></div>', 'champion');
    const n = el.querySelector('.ch .n'); n.style.maxWidth = '1100px'; n.style.overflow = 'hidden'; el.querySelector('.tx').style.maxWidth = '1100px'; fit(n, 190, 70);
    el.querySelector('.tr').animate([{ transform: 'translateY(300px) scale(.6)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 900, easing: 'cubic-bezier(.2,.9,.3,1)' });
    for (let i = 0; i < 70; i++) { const c = document.createElement('i'); c.className = 'cf'; c.style.cssText = 'left:' + Math.random() * 1920 + 'px;background:' + ['var(--c)', '#fff', 'var(--p)'][i % 3] + ';animation-duration:' + (3 + Math.random() * 3) + 's;animation-delay:' + Math.random() * 3 + 's'; el.appendChild(c); }
    snd('impact'); snd('fanfare', 0.15); snd('cheer', 0.3, 5); hideT = later(fade, 16000);
  }
  // ---------- the little strip at the top ----------
  function drawStrip() {
    const a = st, on = a && a.strip && !busyBattle && !el && ['join', 'running', 'paused'].includes(a.phase) && !(a.cur && a.cur.phase === 'play');
    if (!on) { if (strip) { strip.remove(); strip = null; } return; }
    if (!strip) { strip = document.createElement('div'); strip.className = 'cups'; (stage || document.body).appendChild(strip); } paint(strip, a);
    const n = a.next, vs = n ? esc(nm(a, n.a)) + ' v ' + esc(nm(a, n.b)) : '';
    const h = '<b>' + esc(a.name) + '</b><span>' + (a.phase === 'join' ? 'Type <em>!cup</em> to enter · ' + a.count + (a.first ? ' of ' + a.size : '') + ' in · <em>' + mmss(a.joinEndsAt - now()) + '</em>' : a.phase === 'paused' ? 'Paused · next: ' + vs : a.pace === 'timer' && a.nextAt ? 'Next: ' + vs + ' · <em>' + mmss(a.nextAt - now()) + '</em>' : a.pace === 'game' && !a.owed ? 'After this game: ' + vs : 'Next: ' + vs) + '</span>';
    if (strip.innerHTML !== h) strip.innerHTML = h;
  }
  setInterval(() => { try { drawStrip(); } catch (e) { /* ignore */ } }, 500);
  function event(a) {
    addCss(); skew = (a.now || Date.now()) - Date.now(); st = a; const f = a.fx;
    if (f === 'open') opening(a); else if (f === 'draw') draw(a); else if (f === 'next') nextUp(a); else if (f === 'ready') ready(a); else if (f === 'play') clear(); else if (f === 'advance') advance(a, a.tie); else if (f === 'champion') champion(a);
    else if (f === 'show') { bracket(a); hideT = later(fade, (a.secs || 12) * 1000); } else if (f === 'hide' || a.phase === 'idle') fade();
    else if (!f && a.cur && a.cur.phase === 'ready' && mode !== 'next' && !el) { nextUp(a); if (a.cur.check) { const n = el && el.querySelector('.nx'); if (n && a.cur.endsAt - now() < 45000) n.classList.add('sm'); } }   // came back mid-check
    else if (mode === 'next' && !a.cur) fade();
    drawStrip();
  }
  return { init: (s) => { stage = s; }, event, mute: (m) => { quiet = !!m; }, battle: (b) => { busyBattle = !!b; if (b && mode && mode !== 'champion') clear(); drawStrip(); }, _trophy: trophy };
})();
