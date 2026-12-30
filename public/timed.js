// v59 Timed power-ups on stream: "get ready" countdown, the big timer, and time's up. The app sends { type: 'timed', cur, next, fx }.
window.TIMED = (function () {
  'use strict';
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let stage = null, box = null, st = null, skew = 0, css = false, sig = '', lastS = null, big = null;
  const now = () => Date.now() + skew, snd = (n, at) => { try { if (st && st.sounds !== false && window.SFX && SFX.play) SFX.play(n, at || 0); } catch (e) { /* no audio */ } };
  const mmss = (s) => { s = Math.max(0, Math.ceil(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
  const P = { patch: '<path d="M3 7l18 6"/><path d="M6 11c0 5 2 7 5 7s5-3 5-5z" fill="currentColor"/>', blind: '<path d="M2 9h20v6H2z" fill="currentColor"/><path d="M20 15l2 5M18 15l-1 5"/>', monitor: '<path d="M3 4h18v12H3zM8 20h8M12 16v4M5 18L19 2"/>', flask: '<path d="M10 3h4M11 3v6l-5 9a2 2 0 0 0 2 3h8a2 2 0 0 0 2-3l-5-9V3"/><path d="M8 15h8"/>', cross: '<path d="M5 5l14 14M19 5L5 19"/>', target: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="2" fill="currentColor"/><path d="M12 1v5M12 18v5M1 12h5M18 12h5"/>', fist: '<path d="M6 11V7a1.5 1.5 0 0 1 3 0V6a1.5 1.5 0 0 1 3 0 1.5 1.5 0 0 1 3 0v1a1.5 1.5 0 0 1 3 0v7a6 6 0 0 1-6 6c-4 0-6-3-6-6z"/><path d="M9 7v4M12 6v5M15 7v4"/>', shield: '<path d="M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z"/>', ghost: '<path d="M5 21V11a7 7 0 0 1 14 0v10l-2.500-2-2.300 2-2.2-2-2.200 2-2.300-2z"/><path d="M10 11h.01M14 11h.01"/>', sword: '<path d="M20 4l-1 5L9 19l-4-4L15 5zM4 13l7 7M6 18l-3 3"/>', pad: '<path d="M7 7h10a5 5 0 0 1 4 8c-1 3-4 2-5-1H8c-1 3-4 4-5 1a5 5 0 0 1 4-8z"/><path d="M7 10v3M5.500 11.500h3M16 11h.01M18 12.500h.01"/>', heart: '<path d="M12 20S4 15 4 9a4 4 0 0 1 8-1 4 4 0 0 1 8 1c0 6-8 11-8 11z"/>', plus: '<path d="M12 5v14M5 12h14"/>', clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 3"/>' };
  const ic = (k, n) => '<svg aria-hidden="true" width="' + n + '" height="' + n + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">' + (P[k] || P.clock) + '</svg>';
  function addCss() {
    if (css) return; css = true; const s = document.createElement('style');
    s.textContent = `
.tpw,.tpb{--bg:#0D1118;--fg:#F2F5F9;--mu:#C6CEDA;--hf:'Barlow Condensed','Arial Narrow',sans-serif;--rd:14px;--br:var(--t);font-family:'Barlow Condensed','Arial Narrow',sans-serif;color:var(--fg);pointer-events:none}.tpw *,.tpb *{box-sizing:border-box}
.tpw{position:absolute;left:1060px;top:190px;width:400px;z-index:41}
#stage.theme-ets .tpw,#stage.theme-heist .tpw,#stage.theme-chat .tpw,#stage.theme-quest .tpw,#stage.theme-tac .tpw,#stage.theme-spy .tpw,#stage.theme-bday .tpw,#stage.theme-elden .tpw{left:1480px;top:40px}
.tpw .m{background:var(--bg);border:3px solid var(--br);border-radius:var(--rd);overflow:hidden;box-shadow:0 14px 40px rgba(0,0,0,.5)}
.tpw .h{display:flex;align-items:center;gap:12px;padding:10px 14px 0}.tpw .i{display:flex;align-items:center;justify-content:center;width:48px;height:48px;flex:none;border-radius:50%;background:var(--t);color:#10131A}
.tpw .n{font:800 30px/1.02 var(--hf);overflow-wrap:anywhere}.tpw .b{font-size:20px;font-weight:600;color:var(--mu);line-height:1.15;overflow-wrap:anywhere}
.tpw .c{padding:0 14px;font-size:92px;font-weight:800;line-height:1;font-variant-numeric:tabular-nums;text-align:center}
.tpw .g{padding:0 14px 2px;text-align:center;font-size:25px;font-weight:700;line-height:1.1;color:var(--fg)}
.tpw .p{height:10px;margin-top:8px;background:rgba(128,128,128,.3)}.tpw .p i{display:block;height:100%;background:var(--t);transform-origin:0 50%}
.tpw .q{margin-top:6px;background:var(--bg);border-radius:8px;padding:4px 14px;font-size:21px;font-weight:600;color:var(--mu)}.tpw .q b{color:var(--fg)}
.tpw.rdy .c{color:var(--t)}.tpw.end .m{animation:tpwE 1s ease-in-out infinite}@keyframes tpwE{50%{box-shadow:0 0 0 8px var(--t),0 14px 40px rgba(0,0,0,.5)}}
.tpb{position:absolute;left:50%;top:300px;z-index:56;width:1100px;margin-left:-550px;text-align:center}
.tpb .x{display:inline-block;max-width:100%;padding:26px 60px 30px;background:var(--bg);border:4px solid var(--br);border-radius:18px;box-shadow:0 30px 90px rgba(0,0,0,.6)}
.tpb .k{font-size:38px;font-weight:700;color:var(--t);overflow-wrap:anywhere}.tpb .w{font:800 112px/1 var(--hf);margin:4px 0 6px;overflow-wrap:anywhere}.tpb .s{font-size:42px;font-weight:600;color:var(--mu)}
#stage.theme-elden .tpw,#stage.theme-elden .tpb,#stage.theme-quest .tpw,#stage.theme-quest .tpb{--bg:linear-gradient(160deg,#2a2416,#100e0a);--fg:#F7EED3;--mu:#DACBA0;--hf:Cinzel,Georgia,serif;--rd:3px;--br:#C8A75A}
#stage.theme-elden .tpw .n,#stage.theme-quest .tpw .n{font-size:26px}#stage.theme-elden .tpb .w,#stage.theme-quest .tpb .w{font-size:88px}#stage.theme-elden .tpb .x,#stage.theme-quest .tpb .x{border-radius:4px}
#stage.theme-chat .tpw,#stage.theme-chat .tpb{--bg:#FAF8F4;--fg:#1F1D1A;--mu:#5E584F;--hf:Inter,sans-serif;--br:#C8643B}#stage.theme-chat .tpw .c,#stage.theme-chat .tpb .k{color:#C8643B}#stage.theme-chat .tpw .n{font-size:25px}#stage.theme-chat .tpb .w{font-size:84px}
#stage.theme-spy .tpw,#stage.theme-spy .tpb{--bg:#0A0A0B;--br:#C9A24B;--hf:'Bodoni Moda',Georgia,serif;--rd:0}#stage.theme-spy .tpb .w{font-size:92px}
#stage.theme-tac .tpw,#stage.theme-tac .tpb{--bg:#0B0E12;--br:#F2B200;--rd:0}
#stage.theme-bday .tpw,#stage.theme-bday .tpb{--bg:#4a1c66;--br:#FFD166;--rd:22px;--mu:#F5DDF2}`;
    document.head.appendChild(s);
  }
  const left = (c) => (c.paused ? c.left : (c.endsAt - now()) / 1000) || 0;
  function flash(k, w, s, col, ms) {
    if (big) big.remove(); const e = big = document.createElement('div'); e.className = 'tpb'; e.style.setProperty('--t', col); e.innerHTML = '<div class="x"><div class="k">' + esc(k) + '</div><div class="w">' + esc(w) + '</div><div class="s">' + esc(s) + '</div></div>'; stage.appendChild(e);
    e.animate([{ opacity: 0, transform: 'scale(1.25)' }, { opacity: 1, transform: 'none' }], { duration: 260, easing: 'ease-out' });
    setTimeout(() => { if (!e.isConnected) return; e.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 350, fill: 'forwards' }).onfinish = () => e.remove(); if (big === e) big = null; }, ms || 3600);
  }
  function draw() {
    const a = st, c = a && a.cur; if (!stage) return;
    if (!c || c.phase === 'done') { if (box) { box.remove(); box = null; } sig = ''; lastS = null; return; }
    if (!box) { box = document.createElement('div'); box.className = 'tpw'; box.innerHTML = '<div class="m"><div class="h"><div class="i"></div><div><div class="n"></div><div class="b"></div></div></div><div class="c"></div><div class="g"></div><div class="p"><i></i></div></div><div class="q"></div>'; stage.appendChild(box); }
    const s = left(c), rdy = c.phase === 'ready', q = a.next[0], $ = (x) => box.querySelector(x);
    const g = [c.id, c.phase, c.paused, c.by.join(), a.next.length, q && q.name].join('|');
    if (g !== sig) {
      sig = g; box.style.setProperty('--t', c.color); $('.i').innerHTML = ic(c.icon, 30); $('.n').textContent = c.name; $('.b').textContent = c.by.length ? 'from ' + c.by.join(' + ') : ''; $('.g').textContent = c.paused ? 'Paused' : rdy ? c.tell || 'Get ready' : c.monitor ? 'He can\'t see the game' : '';
      $('.g').style.display = $('.g').textContent ? '' : 'none'; $('.q').style.display = q ? '' : 'none'; if (q) $('.q').innerHTML = 'Next: <b>' + esc(q.name) + '</b>' + (a.next.length > 1 ? ' and ' + (a.next.length - 1) + ' more' : '');
    }
    box.classList.toggle('rdy', rdy); box.classList.toggle('end', !rdy && !c.paused && s <= 10);
    const t = mmss(s), C = $('.c'); if (C.textContent !== t) C.textContent = t; $('.p i').style.transform = 'scaleX(' + Math.max(0, Math.min(1, s / Math.max(1, rdy ? c.prep : c.total))) + ')';
    const n = Math.ceil(s); if (n !== lastS) { if (!c.paused && lastS != null && n < lastS && n > 0 && n <= (rdy ? 5 : 10)) snd(n <= 3 ? 'beep' : 'tick'); lastS = n; }
  }
  setInterval(() => { try { draw(); } catch (e) { /* ignore */ } }, 200);
  const len = (s) => { const m = Math.floor(s / 60), r = s % 60; return [m ? m + ' minute' + (m === 1 ? '' : 's') : '', r ? r + ' second' + (r === 1 ? '' : 's') : ''].filter(Boolean).join(' '); };
  function event(a) {
    addCss(); skew = (a.now || Date.now()) - Date.now(); const was = st && st.cur; st = a; const c = a.cur, f = a.fx; draw(); if (!f || document.querySelector('#stage.xpanic,#stage.no-timed')) return;
    const from = c && c.by.length ? 'from ' + c.by.join(' + ') : 'Power-up';
    if (f === 'ready') { flash(from, c.name, c.tell || 'Get ready', c.color, 4200); snd('impact'); snd('ding', 0.5); }
    else if (f === 'go') { flash(c.prep ? 'Time starts now' : from, c.name, 'for ' + len(c.total), c.color, 3200); snd('go'); snd('horn', 0.1); }
    else if (f === 'done' || f === 'mercy') { flash(f === 'mercy' ? (c.saved ? c.saved + ' showed mercy' : 'Mercy') : 'Time\'s up', c.name + (f === 'mercy' ? ' is over' : ' done'), c.by.length ? 'Thanks ' + c.by.join(', ') : 'He made it', '#3dff9a', 4800); snd('fanfare'); snd('cheer', 0.2); }
    else if (f === 'more' && a.add) { const p = a.add > 0; flash(c.name, (p ? '+' : '-') + mmss(Math.abs(a.add)), p ? 'More time on the clock' : 'Time off the clock', c.color, 2600); snd(p ? 'sparkle' : 'pop'); }
    void was;
  }
  return { init: (s) => { stage = s; }, event };
})();
