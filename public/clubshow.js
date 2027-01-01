// v62 Chat fantasy league panel + The back page. The newspaper is drawn on a canvas, so what you see on stream is exactly
// the picture that goes to Discord. Used by the overlay and by the dashboard (preview).
(function () {
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const FF = '"Barlow Condensed","Arial Narrow",Arial,sans-serif', W = 1260, H = 960, signed = (n) => (n > 0 ? '+' : n < 0 ? '\u2212' : '') + Math.abs(n);
  const CSS = `
  .xfan{position:absolute;left:110px;top:80px;width:1700px;z-index:13;background:#0a1a45;color:#fff;border-radius:12px;overflow:hidden;box-shadow:0 20px 50px rgba(0,0,0,.5);font-family:${FF};pointer-events:none}
  .xfan .hd{background:#d10a22;border-bottom:4px solid #f5c400;padding:14px 32px;display:flex;justify-content:space-between;align-items:center;font-size:30px;font-weight:700}.xfan .hd b{font-size:52px;line-height:56px;font-weight:800;text-transform:uppercase;letter-spacing:1px}
  .xfan .bd{display:flex}.xfan .l{width:640px;box-sizing:border-box;padding:28px 32px 34px;background:#061233}.xfan .r{flex:1;min-width:0;padding:28px 32px 24px}
  .xfan h4{margin:0 0 12px;font-size:30px;line-height:36px;font-weight:700;color:#f5c400}.xfan .l h4{margin:0}
  .xfan .sc{font-size:60px;line-height:66px;font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.xfan .op{font-size:28px;font-weight:600;color:#c3cde8;margin-bottom:18px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .xfan .p{display:flex;justify-content:space-between;align-items:center;gap:18px;border-top:2px solid #20356f;padding:13px 0}.xfan .p>div{min-width:0}.xfan .p b{display:block;font-size:36px;line-height:40px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.xfan .p small{display:block;font-size:26px;line-height:32px;font-weight:600;color:#c3cde8}.xfan .p i{font-style:normal;font-size:58px;font-weight:800}.xfan .p i.m{color:#ff8d97}
  .xfan .t{display:flex;align-items:center;gap:22px;padding:13px 20px;margin-bottom:10px;border-radius:8px;background:#12265c}.xfan .t.top{background:#f5c400;color:#061233}.xfan .t>u{text-decoration:none;font-size:50px;font-weight:800;width:42px}.xfan .t>div{flex:1;min-width:0}.xfan .t b{display:block;font-size:38px;line-height:42px;font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.xfan .t small{display:block;font-size:25px;line-height:30px;font-weight:600;color:#c3cde8;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.xfan .t.top small{color:#061233}.xfan .t em{font-style:normal;font-size:34px;font-weight:700}.xfan .t i{font-style:normal;font-size:60px;line-height:60px;font-weight:800;min-width:86px;text-align:right}
  .xfan .none{font-size:34px;line-height:42px;font-weight:600;color:#c3cde8}
  .xfan .ft{background:#061233;border-top:2px solid #20356f;padding:18px 32px;font-size:34px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.xfan .ft span{background:#f5c400;color:#061233;font-weight:800;padding:0 14px;border-radius:5px;margin-left:10px}
  .xbpg{position:absolute;inset:0;z-index:13;pointer-events:none;background:rgba(4,9,26,.72)}.xbpg canvas{position:absolute;left:330px;top:40px;width:${W}px;height:${H}px;box-shadow:0 30px 80px rgba(0,0,0,.7)}
  #stage.no-fantasy .xfan,#stage.no-backPage .xbpg{display:none}`;
  function css() { if (document.getElementById('clubshowcss')) return; const s = document.createElement('style'); s.id = 'clubshowcss'; s.textContent = CSS; document.head.appendChild(s); }

  // ---------- drawing the newspaper ----------
  const img = (src) => new Promise((ok) => { const i = new Image(), t = setTimeout(() => ok(null), 6000); i.onload = () => { clearTimeout(t); ok(i); }; i.onerror = () => { clearTimeout(t); ok(null); }; i.src = src; });
  function lines(c, text, w) { const out = []; let l = ''; for (const x of String(text).split(/\s+/)) { const n = l ? l + ' ' + x : x; if (l && c.measureText(n).width > w) { out.push(l); l = x; } else l = n; } if (l) out.push(l); return out; }
  const font = (c, wt, px) => { c.font = wt + ' ' + px + 'px ' + FF; };
  // the biggest size where the words fit in w, on at most n lines and h tall. Returns the lines
  function fit(c, text, wt, max, min, w, n, h, lh) { for (let s = max; ; s -= 2) { font(c, wt, s); const L = lines(c, text, w); if (s <= min || (L.length <= n && L.length * s * lh <= h && L.every((l) => c.measureText(l).width <= w))) return { s, L: L.slice(0, n).map((l, i) => { let x = l; if (i === n - 1 && L.length > n) x += '\u2026'; while (x.length > 2 && c.measureText(x).width > w) x = x.replace(/.?\u2026?$/, '') .slice(0, -1) + '\u2026'; return x; }) }; } }
  async function draw(p) {
    try { await Promise.race([Promise.all(['600', '700', '800'].map((w) => document.fonts.load(w + ' 40px "Barlow Condensed"'))), new Promise((r) => setTimeout(r, 4000))]); } catch (e) { /* the spare font */ }
    const pic = (await img(p.photo)) || (await img('/bsn/images/boss-grin.jpg')), cv = document.createElement('canvas'); cv.width = W; cv.height = H; const c = cv.getContext('2d'), X = 30, IW = W - 60; c.textBaseline = 'alphabetic';
    const text = (s, x, y, wt, px, col, al) => { font(c, wt, px); c.fillStyle = col; c.textAlign = al || 'left'; c.fillText(s, x, y); };
    c.fillStyle = '#fbfaf6'; c.fillRect(0, 0, W, H); c.fillStyle = '#d10a22'; c.fillRect(0, 0, W, 100);
    { const f = fit(c, p.paper, 800, 76, 40, 820, 1, 90, 1); text(f.L[0], X, 50 + f.s * .36, 800, f.s, '#fff'); }
    text('Back page', W - X, 42, 700, 26, '#fff', 'right'); text(new Date(p.at).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }), W - X, 74, 700, 26, '#fff', 'right');
    // headline: as big as it goes, one line or two
    const one = fit(c, p.head, 800, 250, 20, IW, 1, 400, 1), two = fit(c, p.head, 800, 150, 40, IW, 2, 250, .84), big = one.s >= 130 ? one : two, lh = big.s * .84; let y = 118 + big.s * .74;
    for (const l of big.L) { text(l, X - 3, y, 800, big.s, '#101010'); y += lh; } y = y - lh + big.s * .08;
    const sub = fit(c, p.sub, 700, 40, 28, IW, 2, 100, 1.1); for (const l of sub.L) { y += sub.s * 1.14; text(l, X, y, 700, sub.s, '#101010'); } y += 18; c.fillStyle = '#101010'; c.fillRect(X, y, IW, 5); y += 25;
    // photo, cropped to the space that's left
    const ph = H - y - 62, pw = 560; if (pic) { const k = Math.max(pw / pic.naturalWidth, ph / pic.naturalHeight), sw = pw / k, sh = ph / k; c.drawImage(pic, (pic.naturalWidth - sw) / 2, (pic.naturalHeight - sh) * .6, sw, sh, X, y, pw, ph); } else { c.fillStyle = '#d8d4c8'; c.fillRect(X, y, pw, ph); }
    { const f = fit(c, p.caption, 600, 24, 18, pw, 1, 40, 1); text(f.L[0], X, y + ph + 34, 600, f.s, '#101010'); }
    // the facts, then two or three short stories, as many as fit
    const rx = X + pw + 28, rw = W - X - rx, ft = p.facts.map((f) => fit(c, f, 600, 28, 22, rw - 44, 2, 80, 1.2)), sc = fit(c, p.score, 700, 32, 22, rw - 44, 1, 40, 1), bh = 64 + ft.reduce((a, f) => a + f.L.length * 36, 0);
    c.fillStyle = '#061233'; c.fillRect(rx, y, rw, bh); text(sc.L[0], rx + 22, y + 42, 700, sc.s, '#f5c400'); let fy = y + 78; for (const f of ft) for (const l of f.L) { text(l, rx + 22, fy, 600, f.s, '#fff'); fy += 36; }
    let sy = y + bh + 14; p.stories.forEach((s, i) => {
      const h = fit(c, i ? s.h : s.h.toUpperCase(), 800, i ? 42 : 54, 30, rw, 1, 60, 1), t = fit(c, s.t, 600, 28, 22, rw, 2, 80, 1.2), need = (i ? 14 : 0) + h.s + t.L.length * 34 + 12; if (sy + need > H - 14) return;
      if (i) { c.fillStyle = '#101010'; c.fillRect(rx, sy + 4, rw, 4); sy += 14; } sy += h.s * .86; text(h.L[0], rx, sy, 800, h.s, '#101010'); sy += 4; for (const l of t.L) { sy += 33; text(l, rx, sy, 600, t.s, '#101010'); } sy += 16;
    });
    return cv;
  }
  const done = {};
  function page(p) { const k = p.id; if (!done[k]) { done[k] = draw(p); for (const x of Object.keys(done).slice(0, -4)) delete done[x]; } return done[k]; }
  // draw it and give the app the picture (the app keeps the first one it gets)
  async function make(p) { const cv = await page(p); if (p.pic) return cv; try { await fetch('/api/backpage', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ picture: { id: p.id, data: cv.toDataURL('image/png') } }) }); } catch (e) { /* the app is restarting */ } return cv; }

  // ---------- on the overlay ----------
  const stage = () => document.getElementById('stage'), sfx = (n, t, x) => { if (window.SFX) SFX.play(n, t || 0, x); };
  const clear = () => document.querySelectorAll('.xfan,.xbpg').forEach((x) => x.remove());
  function fantasy(a) {
    css(); clear(); const L = a.last, el = document.createElement('div'); el.className = 'xfan';
    el.innerHTML = '<div class="hd"><b>Chat Fantasy League</b><span>Week ' + a.no + (a.match ? ', match ' + a.match : '') + '</span></div><div class="bd"><div class="l">' + (L ? '<h4>Full time</h4><div class="sc">' + esc(L.club) + ' ' + L.us + '\u2013' + L.them + '</div><div class="op">v ' + esc(L.opp) + '</div>' + (L.players.map((p) => '<div class="p"><div><b>' + esc(p.name) + '</b><small>' + esc(p.why) + '</small></div><i' + (p.n < 0 ? ' class="m"' : '') + '>' + signed(p.n) + '</i></div>').join('') || '<div class="none">Nobody scored any points in this one.</div>') : '<h4>How it works</h4><div class="none">Pick three of our club players. Their real match stats score you points all week.</div>') +
      '</div><div class="r"><h4>Top of the table</h4>' + (a.table.map((r, i) => '<div class="t' + (i ? '' : ' top') + '"><u>' + r.pos + '</u><div><b>' + esc(r.name) + '</b><small>' + esc(r.picks.join(', ')) + '</small></div>' + (r.m && r.last ? '<em>' + signed(r.last) + '</em>' : '') + '<i>' + r.pts + '</i></div>').join('') || '<div class="none">No teams yet. Yours could be the first.</div>') + '</div></div><div class="ft">Pick your three: <span>!pick ' + esc(a.eg.join(' ')) + '</span></div>';
    stage().appendChild(el); const ms = a.secs * 1000;
    el.animate([{ opacity: 0, transform: 'translateY(50px)' }, { opacity: 1, transform: 'none', offset: .04 }, { opacity: 1, offset: .96 }, { opacity: 0 }], { duration: ms, fill: 'forwards' });
    el.querySelectorAll('.t').forEach((r, i) => r.animate([{ opacity: 0, transform: 'translateX(60px)' }, { opacity: 1, transform: 'none' }], { duration: 350, delay: 500 + (4 - i) * 180, fill: 'backwards' }));
    sfx('whoosh'); sfx('pop', .5); setTimeout(() => el.remove(), ms + 100);
  }
  async function backpage(a) {
    css(); const cv = await make(a.page); clear(); const el = document.createElement('div'); el.className = 'xbpg'; el.appendChild(cv); stage().appendChild(el); const ms = a.secs * 1000;
    el.animate([{ opacity: 0 }, { opacity: 1, offset: .03 }, { opacity: 1, offset: .96 }, { opacity: 0 }], { duration: ms, fill: 'forwards' });
    cv.animate([{ transform: 'rotate(-740deg) scale(.05)' }, { transform: 'rotate(-1.2deg) scale(1)' }], { duration: 900, easing: 'cubic-bezier(.2,.8,.3,1)', fill: 'both' }); sfx('whoosh'); sfx('impact', .85); setTimeout(() => el.remove(), ms + 100);
  }
  function event(a) { const show = (k) => !(window.EXTRAS && EXTRAS.shows) || EXTRAS.shows(k); if (a.type === 'bpdraw') return make(a.page); if (a.type === 'fantasy') return show('fantasy') && fantasy(a); if (a.type === 'backpage') return show('backPage') && backpage(a); }
  window.CLUBSHOW = { event, handles: (t) => /^(fantasy|backpage|bpdraw)$/.test(t || ''), make, page };
})();
