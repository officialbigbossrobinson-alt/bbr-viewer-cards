// v49 Formation spin + Position spin on stream. The app sends { type: 'gamespin', kind, phase: idle | spin | same | land, pick, names, dots, startedAt, endsAt, ... }.
// What's lit is worked out from the clock, so a source that reloads mid-spin carries on in the same place.
window.GSPIN = (function () {
  'use strict';
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // where each position stands on the pitch when it's one spot per position
  const SPOT = { GK: [50, 6], CB: [50, 21], LB: [14, 25], RB: [86, 25], CDM: [50, 37], CM: [50, 51], LM: [14, 54], RM: [86, 54], CAM: [50, 66], LW: [20, 80], RW: [80, 80], ST: [50, 88] };
  let stage = null, el = null, st = null, skew = 0, raf = 0, css = false, shown = '', seq = [], last = -1;
  const now = () => Date.now() + skew;
  const snd = (n, at) => { try { if (st && st.sounds !== false && window.SFX && SFX.play) SFX.play(n, at || 0); } catch (e) { /* no audio */ } };
  function addCss() {
    if (css) return; css = true; const s = document.createElement('style');
    s.textContent = `
.gsp{position:absolute;left:50%;top:50%;z-index:61;width:1320px;height:760px;margin:-380px 0 0 -660px;font-family:'Barlow Condensed','Arial Narrow',sans-serif;color:#F2F5F9;pointer-events:none}
.gsp *{box-sizing:border-box}
.gsp .bx{position:absolute;inset:0;display:flex;border-radius:20px;overflow:hidden;background:#0c121d;border:2px solid var(--c);box-shadow:0 30px 90px rgba(0,0,0,.6)}
.gsp .l{width:600px;padding:44px 20px 40px 48px;display:flex;flex-direction:column}
.gsp .t{font-size:34px;font-weight:800;letter-spacing:4px;color:var(--c);text-transform:uppercase}
.gsp .by{margin-top:6px;font-size:30px;font-weight:600;color:#aab4c2;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.gsp .n{margin:auto 0;font-weight:800;line-height:.92;font-size:150px;letter-spacing:-1px;text-transform:uppercase}
.gsp .n{white-space:nowrap}.gsp .n small{display:block;margin-top:12px;font-size:56px;letter-spacing:1px;color:var(--c);min-height:60px}
.gsp .f{font-size:32px;font-weight:700;color:#aab4c2;min-height:48px;text-transform:uppercase;letter-spacing:1.5px}
.gsp .f b{color:#fff}
.gsp .r{flex:1;position:relative;perspective:1100px}
.gsp .p{position:absolute;left:36px;right:36px;top:26px;bottom:26px;transform:rotateX(16deg);transform-origin:50% 100%;border:4px solid rgba(255,255,255,.75);border-radius:6px;background:repeating-linear-gradient(0deg,#1d7a3f 0 11.1%,#1a7039 11.1% 22.2%)}
.gsp .p i{position:absolute;border:4px solid rgba(255,255,255,.55)}
.gsp .p .h{left:0;right:0;top:50%;height:0;border-width:2px 0}.gsp .p .o{left:50%;top:50%;width:150px;height:150px;margin:-75px;border-radius:50%}
.gsp .p .a1{left:24%;right:24%;bottom:-4px;height:15%}.gsp .p .a2{left:24%;right:24%;top:-4px;height:15%}
.gsp .d{position:absolute;width:66px;height:66px;margin:-33px;border-radius:50%;background:#0c121d;border:4px solid var(--c);display:flex;align-items:center;justify-content:center;font-size:25px;font-weight:800;transition:left .16s ease-out,top .16s ease-out,background .1s,transform .1s;box-shadow:0 8px 14px rgba(0,0,0,.4)}
.gsp .d.gk{border-color:#ffd23f}
.gsp.pos .d{border-color:rgba(255,255,255,.65);background:rgba(12,18,29,.85)}
.gsp.pos .d.on{background:var(--c);color:#08111c;border-color:#fff;transform:scale(1.35);z-index:2}
.gsp.slow .d{transition-duration:.34s}
.gsp.land .bx{box-shadow:0 0 0 6px var(--c),0 30px 90px rgba(0,0,0,.6)}
.gsp.land .d{background:var(--c);color:#08111c;border-color:#fff}.gsp.land.pos .d{background:rgba(12,18,29,.6);color:#c5ccd6;border-color:rgba(255,255,255,.4)}.gsp.land.pos .d.on{background:var(--c);color:#08111c;border-color:#fff;transform:scale(1.7)}
.gsp .nm{position:absolute;transform:translate(-50%,0);padding:4px 16px;border-radius:8px;background:#fff;color:#0c121d;font-size:32px;font-weight:800;white-space:nowrap;z-index:3}
.gsp .st{position:absolute;left:40px;right:40px;top:50%;margin-top:-92px;padding:24px;border-radius:14px;background:#ff4d5e;color:#fff;text-align:center;font-size:76px;font-weight:800;line-height:1;transform:rotate(-3deg);z-index:5}
.gsp .st small{display:block;margin-top:8px;font-size:34px;font-weight:700}
.gsp .te{position:absolute;right:20px;bottom:16px;font-size:20px;font-weight:800;letter-spacing:3px;color:#111;background:#ffb020;padding:3px 12px;border-radius:6px}
`;
    document.head.appendChild(s);
  }
  // the order things light up in: same for every source (seeded by the spin's number), never the same twice in a row, ends on the pick
  function order(a) {
    let x = (a.id || 1) * 9301 + 49297; const rnd = () => { x = (x * 16807) % 2147483647; return x / 2147483647; };
    const N = [...new Set(a.names || [a.pick])], K = Math.max(14, Math.round(a.spinMs / 1000 * 5.2)), out = [];
    for (let i = 0; i < K; i++) { let n, g = 0; do n = N[Math.floor(rnd() * N.length)]; while (N.length > 2 && g++ < 20 && (n === out[i - 1] || (i === K - 1 && n === a.pick))); out.push(n); }
    out.push(a.pick); return out;
  }
  const ease = (x) => 1 - Math.pow(1 - Math.max(0, Math.min(1, x)), 2.6);
  function dress(name, landed) {
    if (!el) return; const pos = st.kind === 'position', m = /^([\d-]+)(?: (.*))?$/.exec(name);
    const n = el.querySelector('.n'); n.innerHTML = pos ? esc(name) + '<small>' + (landed ? esc(st.posName) : '&nbsp;') + '</small>' : esc(m ? m[1] : name) + '<small>' + esc((m && m[2]) || '') + '&nbsp;</small>';
    n.style.fontSize = pos ? '230px' : '172px';
    if (!pos) { let f = 172; n.style.fontSize = f + 'px'; while (n.scrollWidth > n.clientWidth + 1 && f > 70) { f -= 8; n.style.fontSize = f + 'px'; } }
    const D = el.querySelectorAll('.d');
    if (pos) D.forEach((d) => d.classList.toggle('on', d.dataset.p === name));
    else ((st.dots || {})[name] || []).forEach((q, i) => { const d = D[i]; if (!d) return; d.style.left = q[1] + '%'; d.style.top = (100 - q[2]) + '%'; if (d.textContent !== q[0]) d.textContent = q[0]; });
  }
  function build(a) {
    const pos = a.kind === 'position';
    el.className = 'gsp' + (pos ? ' pos' : ''); el.style.setProperty('--c', /^#[0-9a-f]{6}$/i.test(a.accent || '') ? a.accent : '#7ee0ff');
    const dots = pos ? Object.keys(SPOT).map((p) => '<div class="d' + (p === 'GK' ? ' gk' : '') + '" data-p="' + p + '" style="left:' + SPOT[p][0] + '%;top:' + (100 - SPOT[p][1]) + '%">' + p + '</div>').join('') : Array.from({ length: 11 }, (_, i) => '<div class="d' + (i ? '' : ' gk') + '"></div>').join('');
    el.innerHTML = '<div class="bx"><div class="l"><div class="t">' + (pos ? 'Position spin' : 'Formation spin') + '</div><div class="by">' + (pos ? 'For ' + esc(a.player) + (a.by ? ' · from ' + esc(a.by) : '') : a.by ? 'From ' + esc(a.by) : a.respin ? 'Spinning again' : 'What are we playing?') + '</div><div class="n"></div><div class="f"></div></div>' +
      '<div class="r"><div class="p"><i class="h"></i><i class="o"></i><i class="a1"></i><i class="a2"></i>' + dots + '</div></div>' + (a.test ? '<div class="te">TEST</div>' : '') + '</div>';
  }
  function loop() {
    cancelAnimationFrame(raf);
    const go = () => {
      if (!st || !el || st.phase !== 'spin') return;
      const x = (now() - st.startedAt) / Math.max(1, st.endsAt - st.startedAt), i = Math.min(seq.length - 1, Math.floor(ease(x) * (seq.length - 1) + 0.0001));
      if (i !== last) { last = i; el.classList.toggle('slow', x > 0.6); dress(seq[i], false); snd('tick'); }
      if (x < 1.05) raf = requestAnimationFrame(go);
    };
    raf = requestAnimationFrame(go);
  }
  function hide() { cancelAnimationFrame(raf); shown = ''; if (!el) return; const o = el; el = null; o.animate([{ opacity: 1 }, { opacity: 0, transform: 'translateY(30px)' }], { duration: 350, fill: 'forwards' }).onfinish = () => o.remove(); }
  function event(a) {
    addCss(); skew = (a.now || Date.now()) - Date.now();
    if (!a.phase || a.phase === 'idle') { st = a; return hide(); }
    const k = a.id + a.phase; if (k === shown) return; const prev = shown; shown = k; st = a;
    if (!el) { el = document.createElement('div'); (stage || document.body).appendChild(el); el.animate([{ opacity: 0, transform: 'translateY(40px)' }, { opacity: 1, transform: 'none' }], { duration: 380, easing: 'ease-out' }); build(a); }
    else if (a.phase === 'spin' || prev.replace(/\D/g, '') !== String(a.id)) build(a);
    if (a.phase === 'spin') { seq = order(a); last = -1; snd('riser'); return loop(); }
    dress(a.pick, a.phase === 'land');
    if (a.phase === 'same') { const s = document.createElement('div'); s.className = 'st'; s.innerHTML = 'ALREADY IN USE<small>Spinning again…</small>'; el.querySelector('.l').style.position = 'relative'; el.querySelector('.l').appendChild(s); s.animate([{ opacity: 0, transform: 'rotate(-3deg) scale(1.8)' }, { opacity: 1, transform: 'rotate(-3deg)' }], { duration: 220 }); snd('stamp'); return; }
    el.classList.add('land');
    el.querySelector('.f').innerHTML = a.games > 0 ? 'For <b>' + (a.games === 1 ? 'the next game' : 'the next ' + a.games + ' games') + '</b>' : '';
    if (a.kind === 'position') { const s = SPOT[a.pick], n = document.createElement('div'); n.className = 'nm'; n.textContent = a.player; n.style.left = Math.max(22, Math.min(78, s[0])) + '%'; if (s[1] < 20) n.style.bottom = 'calc(' + s[1] + '% + 66px)'; else n.style.top = 'calc(' + (100 - s[1]) + '% + 62px)'; el.querySelector('.p').appendChild(n); n.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 250, delay: 150, fill: 'backwards' }); }
    el.querySelector('.bx').animate([{ transform: 'scale(1)' }, { transform: 'scale(1.035)' }, { transform: 'scale(1)' }], { duration: 380 });
    if (prev) { snd('impact'); snd('cheer', 0.15); }
  }
  return { init: (s) => { stage = s; }, event };
})();
