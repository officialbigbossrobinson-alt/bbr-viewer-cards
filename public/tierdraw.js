// v50 Tier giveaways on stream: the opening card, the small strip while entries are open, "how it works" and the thank-you. The wheel itself is the normal spin.
// The monthly draw uses the same cards (window.MDRAW): it sends its own title and words.
[window.TIERDRAW, window.MDRAW] = [0, 1].map(function () {
  'use strict';
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const COL = { bronze: '#e0a26a', silver: '#d5dbe3', gold: '#f6d77a', diamond: '#8be9ff', legend: '#3dff9a', month: '#ffd23f' };
  const head = (a) => a.title || a.tierName + ' giveaway';
  let stage = null, el = null, strip = null, st = null, skew = 0, css = false, t = null, spinning = false;
  const now = () => Date.now() + skew, snd = (n, at) => { try { if (window.SFX && SFX.play) SFX.play(n, at || 0); } catch (e) { /* no audio */ } };
  const mmss = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
  function addCss() {
    if (css) return; css = true; const s = document.createElement('style');
    s.textContent = `
.tdr,.tds{font-family:'Barlow Condensed','Arial Narrow',sans-serif;color:#F2F5F9;pointer-events:none}.tdr *,.tds *{box-sizing:border-box}
.tdr{position:absolute;left:50%;top:50%;z-index:57;width:1240px;margin-left:-620px;transform:translateY(-50%);background:#0D1118;border:3px solid var(--t);border-radius:18px;padding:44px 60px 48px;box-shadow:0 30px 90px rgba(0,0,0,.6);text-align:center}
.tdr .k{font-size:44px;font-weight:800;color:var(--t)}.tdr .p{font-size:120px;font-weight:800;line-height:1;margin:6px 0 10px;overflow-wrap:anywhere}
.tdr .w{font-size:40px;font-weight:600;color:#C6CEDA}
.tdr .go{display:inline-flex;align-items:center;gap:24px;margin-top:28px;padding:12px 38px;border-radius:14px;background:var(--t);color:#10131A;font-size:68px;font-weight:800;line-height:1.1}
.tdr .n{margin-top:22px;font-size:36px;font-weight:600;color:#C6CEDA}
.tdr h2{margin:0;font-size:84px;font-weight:800;line-height:1}
.tdr .s{display:flex;gap:28px;margin-top:36px}.tdr .s>div{flex:1;background:#18202B;border-radius:14px;padding:26px 22px 30px}
.tdr .s b{display:flex;align-items:center;justify-content:center;width:84px;height:84px;margin:0 auto 16px;border-radius:50%;background:var(--t);color:#10131A;font-size:56px;font-weight:800;line-height:1}
.tdr .s span{display:block;font-size:42px;font-weight:700;line-height:1.1}
.tdr .te{position:absolute;right:20px;top:18px;font-size:20px;font-weight:800;letter-spacing:3px;color:#111;background:#ffb020;padding:3px 12px;border-radius:6px}
.tds{position:absolute;left:50%;top:122px;transform:translateX(-50%);z-index:40;display:flex;height:50px;line-height:46px;border-radius:10px;overflow:hidden;background:#0D1118;border:2px solid var(--t);font-size:26px;font-weight:700;white-space:nowrap}
.tds b{padding:0 18px;background:var(--t);color:#10131A;font-weight:800}.tds span{padding:0 18px}.tds em{font-style:normal;font-weight:800;color:var(--t);font-variant-numeric:tabular-nums}`;
    document.head.appendChild(s);
  }
  const col = (n, a) => n.style.setProperty('--t', COL[a.tier] || '#f6d77a');
  const TK = '<svg aria-hidden="true" width="92" height="58" viewBox="0 0 92 58"><path fill="currentColor" d="M6 0h80a6 6 0 0 1 6 6v13a10 10 0 0 0 0 20v13a6 6 0 0 1-6 6H6a6 6 0 0 1-6-6V39a10 10 0 0 0 0-20V6a6 6 0 0 1 6-6z"/><path stroke="var(--t)" stroke-width="4" stroke-dasharray="6 6" d="M64 4v50"/></svg>';
  function fade() { clearTimeout(t); if (!el) return; const o = el; el = null; o.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 400, fill: 'forwards' }).onfinish = () => o.remove(); setTimeout(bar, 420); }
  function show(a, html, ms) {
    clearTimeout(t); if (el) el.remove(); el = document.createElement('div'); el.className = 'tdr'; col(el, a); el.innerHTML = html + (a.test ? '<div class="te">TEST</div>' : ''); (stage || document.body).appendChild(el);
    el.animate([{ opacity: 0, transform: 'translateY(calc(-50% + 50px))' }, { opacity: 1, transform: 'translateY(-50%)' }], { duration: 420, easing: 'ease-out' }); t = setTimeout(fade, ms);
    const p = el.querySelector('.p'); if (p) { let f = 120; while (p.scrollHeight > 250 && f > 56) { f -= 6; p.style.fontSize = f + 'px'; } }
  }
  function bar() {
    const a = st, on = a && a.phase === 'open' && a.strip && !el && !spinning;
    if (!on) { if (strip) { strip.remove(); strip = null; } return; }
    if (!strip) { strip = document.createElement('div'); strip.className = 'tds'; (stage || document.body).appendChild(strip); } col(strip, a);
    const p = a.prize.length > 34 ? a.prize.slice(0, 33) + '…' : a.prize, h = '<b>' + esc(head(a)) + '</b><span>' + (a.free ? esc(a.who) + ' · ' : '') + esc(p) + (a.bar === '' ? '' : ' · type <em>' + esc(a.bar || a.word || '!ticket') + '</em>') + ' · ' + a.count + ' in · <em>' + mmss(a.endsAt - now()) + '</em></span>'; if (strip.innerHTML !== h) strip.innerHTML = h;
  }
  setInterval(() => { try { bar(); } catch (e) { /* ignore */ } }, 500);
  function event(a) {
    addCss(); skew = (a.now || Date.now()) - Date.now(); st = a; const f = a.fx;
    if (f === 'open') { show(a, '<div class="k">' + esc(head(a)) + '</div><div class="p">' + esc(a.prize) + '</div><div class="w">' + (a.title ? '' : 'For ') + esc(a.who) + '</div><div class="go">' + (a.free ? '' : TK) + (a.go ? esc(a.go) : 'Type ' + esc(a.word || '!ticket') + ' to enter') + '</div><div class="n">' + (a.foot ? esc(a.foot) : a.free ? 'Free to enter. Type !card to see your level.' : 'No ticket? Watch ' + a.streams + ' stream' + (a.streams === 1 ? '' : 's') + ' to get one.') + '</div>', 14000); snd('fanfare'); }
    else if (f === 'how') { show(a, '<h2>' + esc(a.howTitle || 'How to win a giveaway') + '</h2><div class="s">' + a.steps.map((x, i) => '<div><b>' + (i + 1) + '</b><span>' + esc(x) + '</span></div>').join('') + '</div><div class="n">' + (a.howFoot ? esc(a.howFoot) : a.free ? 'Higher cards can enter the lower giveaways too.' : 'Your first ticket is free. Your card never drops.') + '</div>', 20000); snd('whoosh'); }
    else if (f === 'closed') { show(a, '<div class="k">' + esc(head(a)) + '</div><div class="p">Entries closed</div><div class="w">' + a.count + (a.count === 1 ? ' person is' : ' people are') + ' in for ' + esc(a.prize) + '</div>', 3600); snd('whistle'); }
    else if (f === 'done' && a.count > 1 && a.lucky) setTimeout(() => { if (st && st.phase === 'done' && !el) show(st, '<div class="k">' + esc(st.tierName) + ' giveaway</div><h2>Didn’t win this time?</h2><div class="w" style="margin-top:16px">Your card is safe, and your next ticket counts double.</div>', 8000); }, 21000);
    else if (f === 'goal') { show(a, '<div class="k">Target hit</div><h2>Everyone gets ' + a.add + ' extra ticket' + (a.add === 1 ? '' : 's') + '</h2><div class="w" style="margin-top:16px">For the ' + esc(a.title) + '</div>', 7000); snd('fanfare'); }
    else if (f === 'hide') fade();
    bar();
  }
  return { init: (s) => { stage = s; }, event, spin: (on) => { spinning = !!on; if (on) fade(); bar(); } };
});
