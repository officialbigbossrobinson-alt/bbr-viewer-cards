// 3D stadium director for the penalty games (used by penalty.js when "3D stadium" is on and WebGL works).
// It owns the players, ball and cameras; penalty.js keeps the scoreboard, cards and chat bars on top.
window.PEN3D = (function () {
  'use strict';
  let cfg = { on: false, replays: true, cams: true, lightClassic: true, credit: true, preload: true, quality: 'balanced', tod: 'random', newKicks: true, liveCam: 'taker' }, light = false;
  let broken = false, still = null, fkSpot = null;   // the new kick action (kicks3d.js); falls back to the old one if it ever fails
  let look = { ref: true, banners: true, crowd: 'loud', sound: true, lightning: true, boards: null }, cond = null, stormT = null, skyEl = null;
  function setLook(c) { look = Object.assign(look, c || {}); if (window.G3 && G3.ready() && G3.mounted()) { G3.boards(null, look.boards); } }
  // v51: rain and snow have their own skies
  const SKYW = { rain: ['linear-gradient(180deg,#3f5a8a 0%,#7f9cc6 60%,#b9cbe4 100%)', 'linear-gradient(180deg,#0a1033 0%,#1d2a63 60%,#33427f 100%)'], storm: ['radial-gradient(ellipse 60% 70% at 72% 0%,#5a63a8,transparent 70%),linear-gradient(180deg,#232b5c 0%,#464f86 58%,#7d86b4 100%)', 'radial-gradient(ellipse 60% 70% at 72% 0%,#2f3a85,transparent 70%),linear-gradient(180deg,#070a24 0%,#161d4c 58%,#2b3570 100%)'], snow: ['linear-gradient(180deg,#8fb4e0 0%,#c6dcf4 60%,#eef5fd 100%)', 'linear-gradient(180deg,#141d4a 0%,#33427f 60%,#5f73ab 100%)'] };
  const CROWD = { calm: 0.12, normal: 0.3, loud: 0.5 };
  const roar = (x, ms) => { G3.roar(x); clearTimeout(roar.t); if (ms) roar.t = setTimeout(() => G3.roar(CROWD[look.crowd] || 0.3), ms); };
  let root = null, a0 = null, kits = ['diamonddogs', 'pogsinnet'], zonesEl = null, cur = null, frameJobs = [], creditEl = null;
  const M = () => G3.M;
  const now = () => performance.now();
  // old penalty-scene units (goal 746 wide, spot 1100 out) -> stadium units
  const toW = (x, y, z) => { const P = G3.P; if (fkSpot && z > 900) { const q = spotW(); return [q[0] - x * P.k, y * P.k, q[2] - (z - 1100) * P.k]; } return [P.cx - x * P.k, y * P.k, P.gz - z * P.k]; };
  const spotW = () => [G3.P.cx - fkSpot.x / 0.09, 1.15, G3.P.gz - fkSpot.z / 0.09];
  const fresh = (fk) => !!(window.KICKS && !broken && (cfg.newKicks !== false || fk));
  const LIVE = { taker: 'tv', ball: 'boot', goal: 'net' };
  const ZONE = { TL: [-262, 190], TM: [0, 196], TR: [262, 190], ML: [-262, 118], MM: [0, 112], MR: [262, 118], BL: [-262, 42], BM: [0, 36], BR: [262, 42], WL: [-560, 150], WR: [560, 150], OVER: [40, 330], OVERL: [-230, 335], OVERR: [230, 335], STAY: [0, 0] };

  function config(c) {
    const was = cfg.on;
    cfg = Object.assign(cfg, c || {});
    if (window.G3 && G3.quality) G3.quality(cfg.quality);
    if (cfg.on && cfg.preload && window.G3 && !G3.ready()) setTimeout(() => G3.load().catch(() => {}), was ? 0 : 1500);
  }
  // zone, what to type, column
  const ZGRID = [['TL', 'LT', 'L'], ['TM', 'T', 'C'], ['TR', 'RT', 'R'], ['ML', 'L', 'L'], ['MM', 'C', 'C'], ['MR', 'R', 'R'], ['BL', 'LB', 'L'], ['BM', 'B', 'C'], ['BR', 'RB', 'R']];
  const SKY = {
    day: 'linear-gradient(180deg,#1f74e0 0%,#63b3ff 55%,#d3eeff 100%)',
    golden: 'linear-gradient(180deg,#3a4fae 0%,#d46a8b 45%,#ff9d5c 72%,#ffd58a 100%)',
    dusk: 'linear-gradient(180deg,#1b1f6b 0%,#7a3c9c 52%,#ff6f7d 100%)',
    night: 'radial-gradient(ellipse 120% 80% at 50% 100%,#33479f 0%,#141d5c 48%,#080b2c 100%)',
  };
  let tod = 'night';
  function pickTod(a) {
    const k = (a && a.tod) || cfg.tod;
    if (SKY[k]) return k;
    return ['day', 'golden', 'dusk', 'night'][Math.floor(Math.random() * 4)];
  }
  const usable = () => !!(cfg.on && window.G3 && G3.ready() && !(light && cfg.lightClassic));
  function status() { return { on: cfg.on, ready: !!(window.G3 && G3.ready()), error: window.G3 ? G3.error() : 'not loaded', light, use: usable(), kicks: !!(cfg.newKicks && window.KICKS && !broken), stats: window.G3 ? G3.stats() : null }; }

  // ---------- kits ----------
  function pickKits(a) {
    const K = window.KITS;
    if (a.teams && a.teams.sides) return a.teams.sides.slice(0, 3).map((s, i) => s.kit || (K.find(s.name) || {}).id || (K.byId(s.id) || {}).id || (i ? 'pogsinnet' : 'diamonddogs'));
    if (a.boss) { let k = K.pair()[0]; if (k.id === 'diamonddogs') k = K.byId('pogsinnet'); return [k.id, 'diamonddogs']; }   // v46: the Boss plays for the Diamond Dogs
    return K.pair().map((k) => k.id);
  }
  const shortName = (s) => String(s || '').replace(/^@/, '').slice(0, 12);

  // ---------- scene ----------
  function build(r, a) {
    root = r; a0 = a; kits = pickKits(a); cur = null; still = null; fkSpot = null; G3.FX.on = false;
    G3.quality(cfg.quality); G3.action(false);
    if (!G3.mount(root, 1560, 660)) return false;
    G3.boards(a.accent || '#3dff9a', look.boards);
    G3.setFrame(onFrame);
    // v29: time of day (random each game unless set): light, colour grade, sky and floodlights
    tod = pickTod(a);
    G3.tod(tod); cond = a.cond || null; const wx = (cond && cond.wx) || 'clear';
    G3.env({ wx, pitch: cond && cond.pitch, blow: cond ? cond.blow : 0, banners: look.banners });
    roar(CROWD[look.crowd] || 0.3);
    { const col = (i) => { const k = KITS.byId(kits[i]); return (k && k.ui) || '#ffffff'; }; if (look.crowd !== 'calm') { G3.tifo(true, col(0), col(1) === col(0) ? '#ffffff' : col(1)); setTimeout(() => { if (root === r) G3.tifo(false); }, 9000); } else G3.tifo(false); }
    const sky = document.createElement('div'); sky.className = 'g3-sky';
    sky.style.cssText = 'position:absolute;inset:0;background:' + (SKYW[wx] ? SKYW[wx][tod === 'night' ? 1 : 0] : SKY[tod]); skyEl = sky;
    root.insertBefore(sky, root.firstChild);
    const P = G3.P, glow = tod === 'night' ? 1 : tod === 'dusk' ? 0.75 : 0;
    if (glow) for (const [x, z] of [[-151, 478], [546, 480], [630, 179], [-222, 179], [630, -402], [-222, -402], [-151, -768], [546, -766]])
      G3.sprite('<div style="width:460px;height:460px;margin-bottom:-230px;border-radius:50%;opacity:' + glow + ';background:radial-gradient(circle,rgba(255,250,225,.95) 0,rgba(255,244,205,.5) 4%,rgba(210,225,255,.12) 22%,rgba(160,190,255,0) 60%)"></div>', [x, 240, z], { scale: 260 });
    const tl = document.createElement('div'); tl.className = 'g3-tod';
    tl.style.cssText = 'position:absolute;left:20px;top:14px;z-index:3;pointer-events:none;font:800 20px \'Barlow Condensed\',sans-serif;letter-spacing:2px;color:#fff;background:rgba(6,18,51,.75);padding:3px 12px;border-radius:4px;transition:opacity 1s';
    tl.textContent = G3.TOD[tod].label + (cond ? (wx !== 'clear' ? ' · ' + cond.label.toUpperCase() + (cond.blow ? (cond.blow < 0 ? ' ←' : ' →') : '') : '') + ' · ' + cond.pitchLabel.toUpperCase() : ''); root.appendChild(tl); setTimeout(() => { tl.style.opacity = 0; }, 9000);
    if (look.sound && window.SFX && SFX.ambience) SFX.ambience({ crowd: { calm: 0.35, normal: 0.7, loud: 1 }[look.crowd] || 0.7, rain: wx === 'rain' ? 0.6 : wx === 'storm' ? 1 : 0, wind: wx === 'wind' ? 1 : wx === 'storm' ? 0.6 : wx === 'snow' ? 0.35 : 0 });
    storm(wx === 'storm' && look.lightning);
    // aim zones: 3 x 3 on the goal mouth, labelled with the shortest thing to type
    zonesEl = document.createElement('div');
    zonesEl.style.cssText = 'position:absolute;display:grid;grid-template-columns:repeat(3,1fr);grid-template-rows:repeat(3,1fr);opacity:0;transition:opacity .4s;pointer-events:none;z-index:1';
    zonesEl.innerHTML = ZGRID.map(([z, n, d]) => '<div class="zone" data-z="' + z + '" data-d="' + d + '" style="position:relative;font-size:34px;transition:background .3s">' + n + '</div>').join('');
    root.appendChild(zonesEl);
    if (cfg.credit) { creditEl = document.createElement('div'); creditEl.style.cssText = 'position:absolute;right:10px;bottom:4px;font:400 11px Inter,Arial,sans-serif;color:rgba(255,255,255,.5);z-index:3;pointer-events:none'; creditEl.textContent = 'Stadium: "Soccer Stadium" by nermin (CC-BY 4.0)'; root.appendChild(creditEl); }
    // everyone lines up for the walk-out shot
    lineup(a);
    void P;
    return true;
  }
  // far-off lightning: one soft glow behind the stand every so often (never a strobe), then the thunder
  function storm(on) {
    clearTimeout(stormT); if (!on) return;
    stormT = setTimeout(() => { if (!root || !skyEl) return; const f = document.createElement('div'); f.style.cssText = 'position:absolute;inset:0;background:radial-gradient(ellipse at ' + (20 + Math.random() * 60) + '% 0%,rgba(205,220,255,.75),rgba(160,180,230,.12) 55%,transparent 75%)'; skyEl.appendChild(f); f.animate([{ opacity: 0 }, { opacity: 0.8, offset: 0.25 }, { opacity: 0 }], { duration: 1100 }).onfinish = () => f.remove(); if (look.sound && window.SFX) SFX.play('thunder', 0.9 + Math.random()); storm(true); }, 9000 + Math.random() * 12000);
  }
  // the referee stands to the side of the spot, his assistant on the goal line
  function officials(near) {
    if (!look.ref) return; const P = G3.P, r = G3.player('REF', { kit: 'referee', pos: near ? [P.cx + 24, P.spotZ + 6] : [P.cx + 39, P.spotZ + 17], yaw: near ? 0 : -72 }); r.bg = true; G3.setAnim(r, 'idle', 1.2, true); r.t0 = r.a.t;
    if (!near) { const l = G3.player('AR', { kit: 'referee', pos: [P.cx + P.gw + 17, P.gz - 2], yaw: -100 }); l.bg = true; G3.setAnim(l, 'idle', 2.6, true); l.t0 = l.a.t; }
  }
  function whistle() { if (!look.ref || !G3.mounted()) return; const r = G3.players().get('REF'); if (!r) return; const el = G3.sprite('<div style="padding:4px 14px;border-radius:8px;background:#ffd400;color:#111;font:800 30px \'Barlow Condensed\',sans-serif;margin-bottom:12px">PHWEEET!</div>', () => { const p = r.pp ? G3.jointWorld(r.pp, G3.J().head) : [r.pos[0], 19, r.pos[1]]; return [p[0], p[1] + 4, p[2]]; }); setTimeout(() => G3.removeSprite(el), 1300); }
  function onFrame(t) {
    for (const f of frameJobs) f(t);
    // aim zones sit on the goal mouth
    if (zonesEl) {
      const P = G3.P, a = G3.project([P.cx + P.gw, P.gh, P.gz]), b = G3.project([P.cx - P.gw, 0, P.gz]);
      if (a && b && a[2] > 0) { zonesEl.style.left = a[0] + 'px'; zonesEl.style.top = a[1] + 'px'; zonesEl.style.width = (b[0] - a[0]) + 'px'; zonesEl.style.height = (b[1] - a[1]) + 'px'; }
    }
  }
  function clearPlayers() { G3.players().clear(); tags.forEach((t) => G3.removeSprite(t)); tags = []; frameJobs = []; }
  let tags = [];
  function tag(pl, text, col, up) {
    const el = G3.sprite('<div style="padding:3px 9px;border-radius:6px;background:rgba(6,18,51,.92);border-bottom:4px solid ' + col + ';font:800 19px \'Barlow Condensed\',sans-serif;letter-spacing:1px;color:#fff;white-space:nowrap;text-transform:uppercase;margin-bottom:6px">' + text + '</div>', () => { const p = pl.pp ? G3.jointWorld(pl.pp, G3.J().head) : [pl.pos[0], 19, pl.pos[1]]; return [p[0], p[1] + 3.2 + (up ? 3.4 : 0), p[2]]; });
    tags.push(el); return el;
  }
  function sideColor(i) { const k = KITS.byId(kits[i]); return (a0 && a0.teams && a0.teams.sides[i] && a0.teams.sides[i].color) || (k ? k.ui : '#3dff9a'); }
  let warmT = null;
  function warmKits(groups) {
    clearTimeout(warmT);
    const jobs = []; groups.forEach((g, si) => g.forEach((p) => jobs.push([kits[si], a0 && a0.boss && si === 1 ? 'BOSS' : shortName(p.name), p.ovr || ''])));
    const next = () => { if (!jobs.length || !G3.mounted()) return; const [k, n, o] = jobs.shift(); try { G3.kitTexture(k, n, o); } catch (e) { /* ignore */ } warmT = setTimeout(next, 120); };
    warmT = setTimeout(next, 300);
  }
  function lineup(a) {
    clearPlayers();
    const P = G3.P, H = ((s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])));
    let groups;
    if (a.teams && a.teams.sides) groups = a.teams.sides.slice(0, 3).map((s, _, all) => (s.players || []).slice(0, all.length > 2 ? 4 : 5).map((p) => ({ name: p.display, ovr: p.ovr })));
    else groups = (a.fighters || []).slice(0, 2).map((f, i) => [{ name: a.boss && i === 1 ? 'THE BOSS' : f.display, ovr: f.ovr }]);
    const n = groups.reduce((s, g) => s + g.length, 0), gap = 10;
    let x = P.cx - ((n - 1) * gap + 6) / 2, idx = 0;
    groups.forEach((g, si) => { g.forEach((p) => { const pl = G3.player('L' + idx, { kit: kits[si], pos: [x, P.spotZ + 2], yaw: 0, show: true }); pl.bg = true; G3.setAnim(pl, 'idle', Math.random() * 3, true); tag(pl, H(shortName(p.name)), sideColor(si), idx % 2 === 1); x += gap; idx++; }); x += 6; });
    const k = G3.player('K', { kit: 'keeper', pos: [P.cx, P.gz - 1], yaw: 180 }); G3.setAnim(k, 'gk_idle', 0, true);
    officials(true);
    G3.ball.show = false;
    warmKits(groups);
    // slow drift across the line
    const sh = G3.shot('lineup', { n }), t0 = now();
    G3.camFollow((t) => { const u = (t - t0) / 1000; return { eye: [sh.eye[0] + Math.sin(u * 0.25) * 18, sh.eye[1], sh.eye[2]], at: sh.at, fov: sh.fov }; });
    const t1 = now(); frameJobs.push((t) => { const dt = (t - t1) / 1000; G3.players().forEach((pl) => { if (pl.a.loop) pl.a.t = (pl.t0 || 0) + dt; }); });
    G3.players().forEach((pl) => { pl.t0 = pl.a.t; });
  }
  // the shootout itself: shooter on the spot, keeper on the line, everyone else waiting
  function aim(a) {
    if (!G3.mounted()) return;
    if (fresh(a.fk)) { try { return aim2(a); } catch (e) { broken = true; console.error('new kick action off:', e); } }
    still = null; fkSpot = null; G3.FX.on = false;
    clearPlayers();
    const P = G3.P, s = a.s, sh = a.shooter || (a.fighters ? a.fighters[s] : null) || (a0.fighters || [])[s] || {};
    const name = a0.boss && s === 1 ? 'BOSS' : shortName(sh.display);
    const ki = kits[s] || kits[0];
    // v48: a left-footer is mirrored: he stands on the other side of the ball and strikes it with his left foot
    const lf = sh.foot === 'L';
    const t = G3.player('T', { kit: ki, name, num: sh.ovr || '', pos: [P.cx, P.spotZ - 6], yaw: 0, mirror: lf });
    const start = kickStart(); t.pos = lf ? [2 * P.cx - start.pos[0], start.pos[1]] : start.pos.slice(); t.mirror = lf; t.yaw = 0; G3.setAnim(t, 'idle', 0, true);
    // v51 keeper v shooter: the other player is in goal, with his name on his back
    const kf = a.vs ? (a0.fighters || [])[1 - s] : null;
    const k = G3.player('K', { kit: s ? 'keeper2' : 'keeper', name: kf ? shortName(kf.display) : '', num: kf ? kf.ovr || '' : '', pos: [P.cx, P.gz - 1], yaw: 180, off: null, mirror: false }); if (kf) tag(k, String(kf.display).replace(/[&<>"]/g, '').slice(0, 14), sideColor(1 - s)); G3.setAnim(k, 'gk_idle', 0, true);
    // the rest wait at the edge of the box
    const wait = [];
    if (a.teams && a.teams.sides) a.teams.sides.slice(0, 3).forEach((sd, si) => (sd.players || []).forEach((p, pi) => { if (!(si === s && a.teams.shooter && a.teams.shooter.idx === pi)) wait.push([si, p]); }));
    else if (!a.vs) (a0.fighters || []).forEach((f, i) => { if (i !== s) wait.push([i, { display: a0.boss && i === 1 ? 'BOSS' : f.display, ovr: f.ovr }]); });
    const cnt = [0, 0, 0];
    wait.slice(0, 11).forEach(([si, p], n) => { const j = cnt[si]++, sx = si === 1 ? -1 : 1, far = si === 2 ? 24 : 0; const pl = G3.player('W' + n, { kit: kits[si] || kits[0], pos: [P.cx + sx * (40 + far + j * 6), P.spotZ - 30 - (j % 2) * 5 - far], yaw: sx > 0 ? -35 : 35 }); pl.bg = true; G3.setAnim(pl, 'idle', Math.random() * 4, true); pl.t0 = pl.a.t; });
    officials(false); roar(a.sd ? 0.75 : CROWD[look.crowd] || 0.3);
    G3.ball.show = true; G3.ball.p = [P.cx, 1.15, P.spotZ]; G3.ball.spin = 0;
    const t1 = now(); frameJobs.push((tt) => { const dt = (tt - t1) / 1000; G3.players().forEach((pl) => { if (pl.a.loop) pl.a.t = (pl.t0 || 0) + dt; }); });
    G3.players().forEach((pl) => { pl.t0 = pl.a.t; });
    G3.action(false);
    G3.cam(G3.shot('behind', { side: s ? 2 : -2 }), cur ? 900 : 1400);
    cur = null;
    if (zonesEl) { zonesEl.style.opacity = 1; zonesEl.querySelectorAll('.zone').forEach((z) => { z.style.background = 'transparent'; }); }
  }
  // where the taker must start so his right foot meets the ball
  let KS = null;
  function kickStart() {
    if (KS) return KS;
    const SK = G3.J(), P = G3.P, d = G3.dur('kick');
    const probe = { pos: [0, 0], yaw: 0, a: { anim: 'kick', t: 0, loop: false } };
    let tc = 0.75, best = 1e9;
    for (let t = 0.55; t <= 0.95; t += 0.01) { probe.a.t = t; const pp = G3.playerPose(probe), r = G3.jointWorld(pp, SK.rToe), l = G3.jointWorld(pp, SK.lToe); const dz = Math.abs(r[2] - (l[2] + 1.5)); if (dz < best) { best = dz; tc = t; } }
    probe.a.t = tc; const toe = G3.jointWorld(G3.playerPose(probe), SK.rToe);
    KS = { tc, toe, dur: d, pos: [P.cx - toe[0] + 0.3, P.spotZ - toe[2] - 1.0] };
    return KS;
  }
  const KEEP = {
    dive: { anim: 'gk_dive2', tc: 0.85, dir: +1 },   // high dive, towards world +x when not mirrored
    low: { anim: 'gk_block', tc: 1.0, dir: -1 },     // low dive, towards world -x when not mirrored
    jump: { anim: 'gk_miss', tc: 0.6, dir: 0 },
    catch: { anim: 'gk_catch', tc: 0.72, dir: 0 },
  };
  function keeperPlan(k, target) {
    const z = ZONE[k.dive] || ZONE.STAY, stay = k.dive === 'STAY' || !ZONE[k.dive];
    const sd = stay ? 0 : Math.sign(-z[0]) || 0;   // world direction of the dive
    const high = z[1] > 80;   // top and middle height: the full dive; bottom: the low block
    let K;
    if (stay) K = k.result === 'save' && target[1] > 14 ? KEEP.jump : KEEP.catch;
    else if (!sd) K = high ? KEEP.jump : KEEP.catch;
    else K = high ? KEEP.dive : KEEP.low;
    const mirror = K.dir ? sd !== K.dir : false;
    return { K, sd, stay, mirror };
  }
  function handsAt(anim, t, pos, mirror, off) {
    const SK = G3.J(), pp = G3.playerPose({ pos, yaw: 180, mirror, off, a: { anim, t, loop: false } });
    const r = G3.jointWorld(pp, SK.rHand), l = G3.jointWorld(pp, SK.lHand); return [(r[0] + l[0]) / 2, (r[1] + l[1]) / 2, (r[2] + l[2]) / 2];
  }
  // everything about one kick as a function of time, so the replay can re-run it from any angle
  function plan(k) {
    const P = G3.P, ks = kickStart(), C = ks.tc * 1000;
    const tz = ZONE[k.target] || ZONE.BM, tgt = toW(tz[0], tz[1], 0); tgt[2] = P.gz + 0.6;
    const ball0 = [P.cx, 1.15, P.spotZ];
    const kp = keeperPlan(k, tgt), kpos = [P.cx, P.gz - 1];
    const h0 = handsAt(kp.K.anim, kp.K.tc, kpos, kp.mirror, null);
    let off = [0, 0, 0], end = tgt.slice();
    if (k.result === 'save') { off = [M().clamp(tgt[0] - h0[0], -16, 16), M().clamp(tgt[1] - h0[1], -5, 9), 0]; end = [h0[0] + off[0], h0[1] + off[1], h0[2]]; }
    else if (k.result === 'goal' && !kp.stay && Math.sign(tgt[0] - P.cx) === kp.sd) { off = [M().clamp(tgt[0] - h0[0] - kp.sd * 9, -16, 16), M().clamp(tgt[1] - h0[1] - 3, -5, 6), 0]; }
    if (k.result === 'miss') end = [tgt[0], tgt[1], P.gz + 1];
    // v48: a Panenka floats: slow and high, and the keeper has already gone (or stands there and catches it)
    const F = k.pan ? 1050 : k.result === 'miss' && /^OVER/.test(k.target) ? 600 : 520;
    const Sk = C + (k.pan ? 520 : F) - kp.K.tc * 1000;
    const hold = k.result === 'save' && !!k.hold;
    const arc = k.pan ? 9 : tz[1] > 120 ? 3 : 1;
    const curl = (tgt[0] - P.cx) * 0.06 - (cond && cond.blow ? cond.blow * (k.pan ? 4 : 2.2) : 0);   // v51: the wind bends it
    const mv = G3.rootMove('kick'), rs = G3.localScale();
    const lf = k.foot === 'L', tpos = lf ? [2 * P.cx - ks.pos[0], ks.pos[1]] : ks.pos.slice();
    const takerEnd = [tpos[0] + (lf ? -1 : 1) * mv[0] * rs, tpos[1] + mv[1] * rs];
    const goal = k.result === 'goal';
    return { k, C, F, Sk, kp, off, end, tgt, ball0, hold, arc, curl, ks, kpos, takerEnd, mv, goal, A: C + F, lf, tpos };
  }
  function bounceY(u, h) { return Math.abs(Math.sin(u * Math.PI * 2.2)) * h * (1 - u); }
  function apply(p, t) {
    const T = G3.player('T'), K = G3.player('K'), b = G3.ball, L = M().lerp, sm = M().smooth;
    // ---- taker ----
    const kd = G3.dur('kick') * 1000;
    T.mirror = !!p.lf;
    if (t < kd + 150) { T.pos = p.tpos.slice(); T.yaw = 0; G3.setAnim(T, 'kick', Math.max(0, t) / 1000, false, t < 150 ? { anim: 'idle', t: 0, loop: true } : null, t / 150); }
    else {
      const from = { anim: 'kick', t: kd / 1000, loop: false, shift: p.mv };
      const w = (t - kd - 150) / 300;
      T.pos = p.takerEnd.slice();
      // extra Mixamo animations are used when player.glb has them (see tools/3d/README.txt)
      if (p.goal && G3.dur('celebrate')) { T.yaw = 160; G3.setAnim(T, 'celebrate', (t - kd - 150) / 1000, false, from, w); }
      else if (p.goal) {
        // a short celebration run towards the crowd, then he stops
        const jt = (t - kd - 150) / 1000, JOG = 2.4, rm = G3.rootMove('runup'), rs = G3.localScale(), D = G3.dur('runup') || 1;
        T.yaw = 150;
        if (jt < JOG) G3.setAnim(T, 'runup', jt, true, from, w);
        else { const n = JOG / D, a = 150 * Math.PI / 180, dx = rm[0] * rs * n, dz = rm[1] * rs * n; T.pos = [p.takerEnd[0] + Math.cos(a) * dx + Math.sin(a) * dz, p.takerEnd[1] - Math.sin(a) * dx + Math.cos(a) * dz];
          G3.setAnim(T, 'idle', jt - JOG, true, { anim: 'runup', t: JOG, loop: true, shift: [rm[0] * n, rm[1] * n] }, (jt - JOG) / 0.3); }
      }
      else if (G3.dur('dejected')) { T.yaw = 0; G3.setAnim(T, 'dejected', (t - kd - 150) / 1000, false, from, w); }
      else { T.yaw = 0; G3.setAnim(T, 'idle', (t - kd) / 1000, true, from, w); }
    }
    // ---- keeper ----
    const KK = p.kp.K, ka = (t - p.Sk) / 1000;
    K.pos = p.kpos.slice(); K.yaw = 180; K.mirror = p.kp.mirror;
    if (ka < 0) { K.off = null; G3.setAnim(K, 'gk_idle', t / 1000 + 2, true); }
    else {
      const u = sm(ka / KK.tc), back = KK.tc > 0 ? sm((ka - KK.tc) / 0.45) : 0;
      K.off = [p.off[0] * u, p.off[1] * u * (1 - back), 0];
      G3.setAnim(K, KK.anim, ka, false, ka < 0.15 ? { anim: 'gk_idle', t: p.Sk / 1000 + 2, loop: true } : null, ka / 0.15);
    }
    // ---- ball ----
    b.show = true;
    b.side = Math.sign(p.curl) * Math.min(1, Math.abs(p.curl) / 6);
    if (t < p.C) { b.p = p.ball0.slice(); b.spin = 0; return; }
    const ft = t - p.C;
    if (ft < p.F) { const u = ft / p.F, e = 1 - Math.pow(1 - u, 1.4); b.p = [L(p.ball0[0], p.end[0], e) + p.curl * Math.sin(Math.PI * e), L(p.ball0[1], p.end[1], e) + p.arc * 4 * e * (1 - e), L(p.ball0[2], p.end[2], e)]; b.spin = ft * 0.026; return; }
    const at = ft - p.F;
    if (p.k.result === 'goal') {
      if (at < 220) { const u = at / 220; b.p = [p.end[0] + (p.end[0] - p.ball0[0]) * 0.02 * u, Math.max(1.15, p.end[1] - u * 3), p.end[2] + u * 8]; }
      else { const u = Math.min(1, (at - 220) / 900); b.p = [p.end[0], Math.max(1.15, L(Math.max(1.15, p.end[1] - 3), 1.15, Math.min(1, u * 3)) + bounceY(u, 2)), p.end[2] + 8 + u * 1.5]; }
      b.spin = ft * 0.03 * Math.max(0, 1 - at / 1500); return;
    }
    if (p.k.result === 'save' && p.hold) { const pp = G3.playerPose(K), SK = G3.J(), r = G3.jointWorld(pp, SK.rHand), l = G3.jointWorld(pp, SK.lHand); b.p = [(r[0] + l[0]) / 2, (r[1] + l[1]) / 2, (r[2] + l[2]) / 2 - 0.6]; return; }
    if (p.k.result === 'save' && p.kp.K === KEEP.jump) { // tipped over the bar
      const u = Math.min(1, at / 900), top = G3.P.gh + 6; b.p = [p.end[0] + 2 * u, Math.max(1.15, L(p.end[1], top, Math.min(1, u * 2.2)) - (u > 0.75 ? (u - 0.75) * 70 : 0)), p.end[2] + 36 * u]; b.spin = ft * 0.03; return;
    }
    if (p.k.result === 'save') { // parried away
      const sd = p.kp.sd || 1, u = Math.min(1, at / 900), o = [p.end[0] + sd * 34 * u, 0, p.end[2] - 10 * u];
      o[1] = Math.max(1.15, p.end[1] + 9 * u - 22 * u * u) + (u > 0.7 ? bounceY((u - 0.7) / 0.3, 1.2) : 0); b.p = o; b.spin = ft * 0.02; return;
    }
    const u = Math.min(1, at / 600), dir = M().norm(M().sub(p.end, p.ball0)); b.p = [p.end[0] + dir[0] * 45 * u, Math.max(1.15, p.end[1] + dir[1] * 45 * u - 8 * u * u), p.end[2] + dir[2] * 45 * u]; b.spin = ft * 0.03;
  }
  // live kick + camera work + replay. onArrive() is called when the ball gets there (penalty.js updates the scoreboard)
  function kick(k, onArrive) {
    if (!G3.mounted()) { onArrive(); return; }
    if (fresh(k.fk)) { try { return kick2(k, onArrive); } catch (e) { broken = true; G3.FX.on = false; console.error('new kick action off:', e); aim({ s: k.s, foot: k.foot }); } }
    const p = plan(k), t0 = now(), P = G3.P; let arrived = false, rp = null;
    G3.action(true); roar(0.15);
    cur = p;
    if (zonesEl) zonesEl.style.opacity = 0;
    const job = (t) => {
      if (cur !== p) return;
      const lt = t - t0;
      if (rp) { const rt = rp.from + (t - rp.t0) * rp.speed; apply(p, Math.min(rt, rp.to)); if (rt >= rp.to && !rp.done) { rp.done = true; endReplay(); } return; }
      apply(p, lt);
      if (!arrived && lt >= p.A) { arrived = true; if (p.goal) roar(1, 5000); else roar(k.result === 'save' ? 0.6 : 0.3, 2500); try { onArrive(); } catch (e) { console.error(e); } }
    };
    job.kick = true; frameJobs = frameJobs.filter((f) => !f.kick); frameJobs.push(job);
    // live cameras
    G3.cam(G3.shot('push', { side: 0 }), p.A + 300);
    if (cfg.cams) {
      setTimeout(() => { if (cur !== p || rp) return;
        if (p.goal) { const T = G3.player('T'); G3.camFollow(() => { const h = T.pp ? G3.jointWorld(T.pp, G3.J().hips) : [T.pos[0], 9, T.pos[1]]; const f = [Math.sin(150 * Math.PI / 180), 0, Math.cos(150 * Math.PI / 180)]; return { eye: [h[0] + f[0] * 34, 12, h[2] + f[2] * 34], at: [h[0], h[1] + 1, h[2]], fov: 36 }; }); }
        else G3.cam(G3.shot('goalside', { side: -(p.kp.sd || -1) }), 700);
      }, p.A + 500);
    }
    // replay
    const rpAt = p.A + (cfg.cams ? 2100 : 1700);
    if (cfg.replays) setTimeout(() => { if (cur !== p) return; startReplay(p); }, rpAt);
    function startReplay(pp) {
      const bug = document.createElement('div'); bug.className = 'g3-replay';
      bug.style.cssText = 'position:absolute;left:24px;top:96px;z-index:5;display:flex;gap:8px;align-items:center;font:800 24px \'Barlow Condensed\',sans-serif;letter-spacing:2px;pointer-events:none';
      const how = pp.goal ? 'BALL CAM' : 'REVERSE ANGLE';
      bug.innerHTML = '<span style="background:#ff3d5a;color:#fff;padding:4px 12px">● REPLAY</span><span style="background:rgba(6,18,51,.9);color:#ffd23f;padding:4px 12px">' + how + ' · 0.6×</span>';
      root.appendChild(bug);
      const fl = document.createElement('div'); fl.style.cssText = 'position:absolute;inset:0;background:#fff;z-index:4;pointer-events:none'; root.appendChild(fl);
      fl.animate([{ opacity: 0.85 }, { opacity: 0 }], { duration: 450 }).onfinish = () => fl.remove();
      rp = { from: pp.C - 500, to: pp.A + 900, t0: now(), speed: 0.6, bug };
      if (pp.goal) {
        const dir = M().norm(M().sub(pp.end, pp.ball0));
        G3.camFollow(() => { const b = G3.ball.p; const back = [b[0] - dir[0] * 15, Math.max(2.4, b[1] + 2.2), b[2] - dir[2] * 15]; return { eye: back, at: [b[0] + dir[0] * 30, b[1] + dir[1] * 30 + 1, b[2] + dir[2] * 30], fov: 50 }; });
      } else G3.cam(G3.shot('reverse'), 0);
    }
    function endReplay() {
      if (rp && rp.bug) rp.bug.remove();
      G3.cam(G3.shot('wide'), 0);
      const t1 = now(); G3.camFollow((t) => { const u = (t - t1) / 1000; return G3.shot('orbit', { a: 0.6 - u * 0.08 }); });
    }
    void P;
    return p;
  }
  // ---------- the new kick action (kicks3d.js) ----------
  function aim2(a) {
    clearPlayers(); KICKS.setup(tod, cfg.quality);
    const P = G3.P, s = a.s, sh = a.shooter || (a.fighters ? a.fighters[s] : null) || (a0.fighters || [])[s] || {}, lf = (a.foot || sh.foot) === 'L', o = 1 - s;
    fkSpot = a.fk && a.spot ? a.spot : null; still = KICKS.still({ spot: fkSpot, left: lf }); still.a = a;
    const q = still.p0;
    G3.player('T', { kit: kits[s] || kits[0], name: a0.boss && s === 1 ? 'BOSS' : shortName(sh.display), num: sh.ovr || '', mirror: lf });
    const kf = a.vs ? (a0.fighters || [])[o] : null, k = G3.player('K', { kit: s ? 'keeper2' : 'keeper', name: kf ? shortName(kf.display) : '', num: kf ? kf.ovr || '' : '', mirror: false });
    if (kf) tag(k, String(kf.display).replace(/[&<>"]/g, '').slice(0, 14), sideColor(o));
    // free kicks: the other player stands in the wall with three team-mates
    (still.wall || []).forEach((m, i) => { const f = i === 1 ? (a0.fighters || [])[o] : null; G3.player('W' + i, { kit: kits[o] || kits[1], name: f ? shortName(f.display) : '', num: f ? f.ovr || '' : [5, 0, 6, 8][i] }); });
    const wait = [];
    if (fkSpot) { /* nobody else near the ball */ }
    else if (a.teams && a.teams.sides) a.teams.sides.slice(0, 3).forEach((sd, si) => (sd.players || []).forEach((p, pi) => { if (!(si === s && a.teams.shooter && a.teams.shooter.idx === pi)) wait.push([si, p]); }));
    else if (!a.vs) (a0.fighters || []).forEach((f, i) => { if (i !== s) wait.push([i, { display: a0.boss && i === 1 ? 'BOSS' : f.display, ovr: f.ovr }]); });
    const cnt = [0, 0, 0];
    wait.slice(0, 11).forEach(([si], n) => { const j = cnt[si]++, sx = si === 1 ? -1 : 1, far = si === 2 ? 24 : 0, pl = G3.player('B' + n, { kit: kits[si] || kits[0], pos: [P.cx + sx * (46 + far + j * 6), P.spotZ - 30 - (j % 2) * 5 - far], yaw: sx > 0 ? -35 : 35 }); pl.bg = true; G3.setAnim(pl, 'idle', Math.random() * 4, true); pl.t0 = pl.a.t; });
    officials(false); if (fkSpot) { const r = G3.players().get('REF'); if (r) { const d = fkSpot.x < 0 ? 1 : -1; r.pos = [q[0] - d * 50, q[2] + 44]; r.yaw = -d * 60; } }
    roar(a.sd ? 0.75 : CROWD[look.crowd] || 0.3);
    const t1 = now(), p = still, T0 = -(p.lead + 1); p.shift = 0;
    frameJobs.push((tt) => { const dt = (tt - t1) / 1000; G3.players().forEach((pl) => { if (pl.a.loop && pl.t0 != null) pl.a.t = pl.t0 + dt; }); });
    const job = (tt) => { if (still !== p || cur) return; p.shift = (tt - t1) / 1000; KICKS.apply(p, T0); }; job.kick = true; frameJobs.push(job);
    KICKS.netReset(); KICKS.apply(p, T0); G3.action(false);
    G3.cam(KICKS.cam(p, cfg.liveCam === 'ball' ? 'boot' : 'tv', -9), 0); cur = null;   // a clean cut: gliding over from the line-up went through the players
    if (zonesEl) { zonesEl.style.opacity = fkSpot && a.pickBy !== 'spot' ? 0 : 1; zonesEl.querySelectorAll('.zone').forEach((z) => { z.style.background = 'transparent'; }); }
  }
  function kick2(k, onArrive) {
    if (!still) aim2({ s: k.s, fk: k.fk, spot: k.spot, pickBy: k.pickBy, foot: k.foot, fighters: a0.fighters });
    const p = KICKS.fromKick(k, { spot: k.fk ? k.spot : null, blow: cond ? cond.blow : 0 }), wait = still, goal = k.result === 'goal';
    const T0 = -(p.lead + 0.25), wasT = -(wait.lead + 1) + wait.shift; p.shift = wasT - T0;   // pick up everyone's waiting animation where it was
    p.C = -T0 * 1000; p.A = (p.arr - T0) * 1000; p.goal = goal;
    const t0 = now(), live = LIVE[cfg.liveCam] || 'tv'; let arrived = false, rp = null;
    G3.action(true); roar(0.15); cur = p; KICKS.netReset(); if (zonesEl) zonesEl.style.opacity = 0;
    let shown = T0;
    const job = (t) => {
      if (cur !== p) return;
      if (rp) { shown = rp.from + (t - rp.t0) / 1000 * rp.speed; if (shown >= rp.to && !rp.done) { rp.done = true; rp.bug.remove(); rp.speed = 1; rp.from = shown; rp.t0 = t; G3.camFollow(() => KICKS.cam(p, 'tv', 9)); } }
      else shown = T0 + (t - t0) / 1000;
      KICKS.apply(p, shown);
      if (!arrived && shown >= p.arr) { arrived = true; if (goal) roar(1, 5000); else roar(k.result === 'save' || k.result === 'block' ? 0.6 : 0.3, 2500); try { onArrive(p); } catch (e) { console.error(e); } }
    };
    job.kick = true; frameJobs = frameJobs.filter((f) => !f.kick); frameJobs.push(job);
    G3.camFollow(() => KICKS.cam(p, live, shown));
    if (cfg.cams) setTimeout(() => { if (cur !== p || rp) return; G3.camFollow(() => KICKS.cam(p, goal ? 'taker' : k.result === 'block' ? 'wall' : 'side', shown)); }, p.A + 750);
    if (cfg.replays) setTimeout(() => {
      if (cur !== p || !root) return;
      const ang = k.result === 'block' ? 'wall' : goal ? (live === 'net' ? 'boot' : 'net') : k.result === 'miss' && live !== 'net' ? 'net' : 'side', sp = 0.55;
      const bug = document.createElement('div'); bug.className = 'g3-replay'; bug.style.cssText = 'position:absolute;left:24px;top:96px;z-index:5;display:flex;gap:8px;align-items:center;font:800 24px \'Barlow Condensed\',sans-serif;letter-spacing:2px;pointer-events:none';
      bug.innerHTML = '<span style="background:#ff3d5a;color:#fff;padding:4px 12px">● REPLAY</span><span style="background:rgba(6,18,51,.9);color:#ffd23f;padding:4px 12px">' + { net: 'BEHIND THE GOAL', boot: 'BALL LEVEL', side: 'KEEPER CAM', wall: 'WALL CAM' }[ang] + '</span>'; root.appendChild(bug);
      const fl = document.createElement('div'); fl.style.cssText = 'position:absolute;inset:0;background:#fff;z-index:4;pointer-events:none'; root.appendChild(fl); fl.animate([{ opacity: 0.85 }, { opacity: 0 }], { duration: 450 }).onfinish = () => fl.remove();
      rp = { from: k.pan ? -0.2 : -0.35, to: p.arr + 0.85, t0: now(), speed: sp, bug }; G3.camFollow(() => KICKS.cam(p, ang, shown));
    }, p.A + (cfg.cams ? 2300 : 1700));
    return p;
  }
  function lock(dir, zone) { if (zonesEl && zonesEl.style.opacity !== '0') zonesEl.querySelectorAll('.zone').forEach((z) => { const on = zone ? z.dataset.z === zone : z.dataset.d === dir; z.style.background = on ? 'rgba(61,255,154,.3)' : 'transparent'; }); }
  function end() { still = null; fkSpot = null; if (window.G3 && G3.FX) G3.FX.on = false; clearTimeout(warmT); clearTimeout(stormT); clearTimeout(roar.t); skyEl = null; if (window.SFX && SFX.ambience) SFX.ambience(null); frameJobs = []; cur = null; tags = []; zonesEl = null; root = null; if (window.G3) G3.unmount(); }
  // a stand-in for the CSS scene object penalty.js uses for crowd effects
  function shim() {
    return {
      sprite: (html, x, y, z) => G3.sprite(html, toW(x, y, z)),
      moveSprite: (el, x, y, z) => G3.moveSprite(el, toW(x, y, z)),
      removeSprite: (el) => G3.removeSprite(el),
      shake: (a, ms) => G3.shake(a, ms),
      to() {}, set() {}, apply() {}, add() {},
      destroy: end,
    };
  }
  return { look: setLook, whistle, tod: () => tod, config, cfg: () => cfg, setLight: (on) => { light = !!on; }, usable, status, build, aim, kick, lock, end, shim, zones: () => zonesEl, kits: () => kits, lineup: (a) => lineup(Object.assign({}, a0 || {}, a)), _plan: plan, _apply: apply };
})();
