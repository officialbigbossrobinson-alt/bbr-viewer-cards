// v53 Birthday theme: shared decorations (Starting Soon, BRB, Big Cam). Original art, drawn in CSS / SVG.
window.PARTY = (function () {
  const C = ['#FF5CA8', '#FFD166', '#4DE1D2', '#8C6CFF', '#FF8A5C', '#FFF6E9'];
  const css = document.createElement('style');
  css.textContent = `
  .pty{position:absolute;inset:0;overflow:hidden;background:radial-gradient(ellipse at 72% 38%,#7a2c86 0%,#451a63 38%,#210d3a 78%,#170828 100%)}
  .pty .bk{position:absolute;border-radius:50%;background:radial-gradient(circle,var(--c),transparent 68%);opacity:.32;animation:ptBk 9s ease-in-out infinite alternate}
  @keyframes ptBk{to{transform:translate(30px,-40px) scale(1.15);opacity:.18}}
  .pty .bun{position:absolute;left:0;top:0;width:1920px;height:210px}
  .pty .bln{position:absolute;width:150px;height:360px;transform-origin:50% 100%;animation:ptBl 6s ease-in-out infinite alternate}
  @keyframes ptBl{from{transform:translateY(0) rotate(-3deg)}to{transform:translateY(-34px) rotate(4deg)}}
  .pty .cf{position:absolute;top:-40px;width:12px;height:20px;border-radius:2px;background:var(--c);animation:ptCf linear infinite}
  @keyframes ptCf{to{transform:translate(var(--dx),1180px) rotate3d(1,.6,.3,1080deg)}}
  .pty-cake{position:absolute;width:620px;height:460px}
  .pty-cake .fl{opacity:0;transform-origin:50% 100%;transform-box:fill-box}
  .pty-cake .lit .fl{opacity:1;animation:ptFl .5s ease-in-out infinite alternate}
  @keyframes ptFl{from{transform:scale(1,.92) skewX(-3deg)}to{transform:scale(.92,1.1) skewX(4deg)}}
  .pty-cake .halo{opacity:0;transition:opacity .6s}.pty-cake .lit .halo{opacity:.55}
  `;
  document.head.appendChild(css);
  const rnd = (i) => { const x = Math.sin(i * 91.7 + 3.1) * 43758.5; return x - Math.floor(x); };
  const balloon = (x, y, s, c, d) => '<svg class="bln" style="left:' + x + 'px;top:' + y + 'px;scale:' + s + ';animation-delay:-' + d + 's" viewBox="0 0 150 360" aria-hidden="true"><defs><radialGradient id="g' + x + '" cx="34%" cy="26%" r="80%"><stop offset="0" stop-color="#fff" stop-opacity=".85"/><stop offset=".22" stop-color="' + c + '"/><stop offset="1" stop-color="' + c + '" stop-opacity=".82"/></radialGradient></defs><path d="M75 180Q60 250 82 300T72 360" fill="none" stroke="#FFF6E9" stroke-opacity=".5" stroke-width="2"/><path d="M75 172l-10 14h20z" fill="' + c + '"/><ellipse cx="75" cy="88" rx="66" ry="84" fill="url(#g' + x + ')"/></svg>';
  function bunting() {
    let h = '<svg class="bun" viewBox="0 0 1920 210" aria-hidden="true">', n = 0;
    for (const [a, b, dip] of [[-20, 660, 92], [660, 1290, 74], [1290, 1940, 92]]) {
      h += '<path d="M' + a + ' 8Q' + (a + b) / 2 + ' ' + (8 + dip * 2) + ' ' + b + ' 8" fill="none" stroke="#FFF6E9" stroke-opacity=".75" stroke-width="3"/>';
      for (let i = 0; i < 8; i++) { const t = (i + .5) / 8, x = a + (b - a) * t, y = 8 + 4 * dip * t * (1 - t), sl = (dip * 4 * (1 - 2 * t)) / (b - a) * 57; h += '<path transform="translate(' + x.toFixed(0) + ' ' + y.toFixed(0) + ') rotate(' + sl.toFixed(1) + ')" d="M-30 0H30L0 58z" fill="' + C[n++ % 5] + '"/>'; }
    }
    return h + '</svg>';
  }
  const confetti = (n) => Array.from({ length: n }, (_, i) => '<i class="cf" style="--c:' + C[i % 6] + ';--dx:' + Math.round(rnd(i) * 240 - 120) + 'px;left:' + Math.round(rnd(i + 50) * 1920) + 'px;animation-duration:' + (7 + rnd(i + 9) * 8).toFixed(1) + 's;animation-delay:-' + (rnd(i + 21) * 15).toFixed(1) + 's;scale:' + (.6 + rnd(i + 7) * .8).toFixed(2) + '"></i>').join('');
  // a cake with ten candles; light(n) lights the first n
  function cake(style) {
    let h = '<svg class="pty-cake" id="ptCake" style="' + style + '" viewBox="0 0 620 460" aria-hidden="true"><defs><radialGradient id="ptHalo"><stop offset="0" stop-color="#FFE9A8" stop-opacity=".9"/><stop offset="1" stop-color="#FFD166" stop-opacity="0"/></radialGradient></defs><ellipse cx="310" cy="432" rx="300" ry="26" fill="#12061f" opacity=".5"/><ellipse cx="310" cy="420" rx="290" ry="26" fill="#FFF6E9"/>';
    for (let i = 0; i < 10; i++) { const x = 130 + i * 40, y = 122 + Math.abs(i - 4.5) * -2 + 9; h += '<g class="cd"><circle class="halo" cx="' + x + '" cy="' + (y - 34) + '" r="46" fill="url(#ptHalo)"/><rect x="' + (x - 6) + '" y="' + (y - 12) + '" width="12" height="74" rx="4" fill="' + C[i % 5] + '"/><path d="M' + (x - 6) + ' ' + (y + 10) + 'l12 -8M' + (x - 6) + ' ' + (y + 32) + 'l12 -8" stroke="#fff" stroke-opacity=".8" stroke-width="4"/><path class="fl" d="M' + x + ' ' + (y - 48) + 'c12 16 12 32 0 34c-12 -2 -12 -18 0 -34z" fill="#FFD166" stroke="#FF8A5C" stroke-width="3"/></g>'; }
    return h + '<path d="M90 186h440v104H90z" fill="#FF5CA8"/><path d="M80 170q230 -34 460 0v36q-22 34 -46 0q-22 44 -46 2q-24 36 -46 0q-24 48 -46 2q-24 34 -46 0q-24 44 -46 0q-24 36 -46 -2q-24 46 -46 0q-24 34 -46 -2q-24 40 -46 -36z" fill="#FFF6E9"/><path d="M40 290h540v126q-270 26 -540 0z" fill="#8C6CFF"/><path d="M40 282h540v32q-27 36 -54 0t-54 0t-54 0t-54 0t-54 0t-54 0t-54 0t-54 0t-54 0t-54 0z" fill="#FFD166"/>' +
      Array.from({ length: 9 }, (_, i) => '<circle cx="' + (72 + i * 60) + '" cy="' + (372 + (i % 2) * 14) + '" r="9" fill="' + C[(i + 1) % 6] + '"/>').join('') + '</svg>';
  }
  function scene(o) {
    o = o || {};
    return '<div class="pty">' + [[1280, 120, 620, 0], [1560, 560, 520, 2], [980, 620, 480, 3], [60, 700, 420, 4]].map((b, i) => '<div class="bk" style="left:' + b[0] + 'px;top:' + b[1] + 'px;width:' + b[2] + 'px;height:' + b[2] + 'px;--c:' + C[b[3]] + ';animation-delay:-' + i * 2 + 's"></div>').join('') + bunting() +
      (o.balloons || [[1180, 250, 1, 0], [1700, 210, 1.15, 2], [1560, 330, .85, 1], [1790, 430, .8, 3]]).map((b, i) => balloon(b[0], b[1], b[2], C[b[3]], i * 1.4)).join('') + (o.cake ? cake(o.cake) : '') + confetti(o.confetti || 46) + '</div>';
  }
  function light(n) { document.querySelectorAll('#ptCake .cd').forEach((c, i) => c.classList.toggle('lit', i < n)); }
  return { scene, light, cake, C };
})();
