// The kick itself for the 3D stadium: ball flight, taker, keeper, wall, net and cameras (used by pen3d.js).
// The server has already decided goal / save / miss / block: fromKick() finds a real flight that ends that way.
// Everything about a kick is worked out first (ball flight, keeper, wall), then shown as a function of time,
// so the same kick can be replayed from any camera at any speed. 1 unit = 9 cm, like the stadium.
window.KICKS = (function () {
  'use strict';
  const { M4, invert, localPose, blendPose, dot, cross, tp } = G3.X, { lerp, lerp3, clamp, smooth, add, sub, scl, norm } = G3.M;
  const U = 1 / 0.09, g = 9.81 * U, RB = 1.2, P = G3.P;
  const len = (a) => Math.hypot(a[0], a[1], a[2]);
  const rnd = (seed) => { let x = seed >>> 0 || 1; return () => { x = (x * 1664525 + 1013904223) >>> 0; return x / 4294967296; }; };
  let SK, root = 1, WIND = 0;   // WIND: sideways push on the ball, world x

  // ---------- quaternions ----------
  const qmul = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
  const qn = (q) => { const l = Math.hypot(...q) || 1; return q.map((v) => v / l); };
  const qy = (a) => [0, Math.sin(a / 2), 0, Math.cos(a / 2)];

  // ---------- skeleton helpers ----------
  let J = {}, kids = {}, pairOf = [];
  function rig() {
    SK = G3.J(); root = SK.rootScale; const N = SK.J.nodes, at = (n) => N.findIndex((x) => (x.name || '').endsWith(':' + n));
    for (const n of ['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head', 'LeftArm', 'LeftForeArm', 'LeftHand', 'RightArm', 'RightForeArm', 'RightHand', 'LeftUpLeg', 'LeftLeg', 'LeftFoot', 'RightUpLeg', 'RightLeg', 'RightFoot', 'RightToeBase', 'LeftToeBase']) J[n] = at(n);
    N.forEach((_, i) => { const out = [], go = (k) => { out.push(k); (N[k].children || []).forEach(go); }; go(i); kids[i] = out; });
    N.forEach((n, i) => { const m = /:(Left|Right)(.+)$/.exec(n.name || ''); pairOf[i] = m ? at((m[1] === 'Left' ? 'Right' : 'Left') + m[2]) : i; });
  }
  // the same pose with left and right swapped
  function flip(L) { return L.map((o, i) => { const q = L[pairOf[i]].r, t = L[pairOf[i]].t; return { r: [q[0], -q[1], -q[2], q[3]], t: [-t[0], t[1], t[2]], s: o.s }; }); }
  function turn(L, a) { const h = L[SK.hips]; L = L.slice(); L[SK.hips] = { t: h.t, r: qmul(qy(a), h.r), s: h.s }; return L; }
  function place(L, x, z, y) { const h = L[SK.hips]; L = L.slice(); L[SK.hips] = { t: [x / root, y == null ? h.t[1] : y / root, z / root], r: h.r, s: h.s }; return L; }
  const hipXZ = (L) => [L[SK.hips].t[0] * root, L[SK.hips].t[2] * root];

  const jp = (G, j) => [G[j][12], G[j][13], G[j][14]];
  function rotAbout(G, j, piv, ax, ang) {
    if (Math.abs(ang) < 1e-5) return; const s = Math.sin(ang / 2), R = M4.trs(null, [ax[0] * s, ax[1] * s, ax[2] * s, Math.cos(ang / 2)], null), p = tp(R, piv); R[12] = piv[0] - p[0]; R[13] = piv[1] - p[1]; R[14] = piv[2] - p[2];
    for (const k of kids[j]) if (G[k]) G[k] = M4.mul(R, G[k]);
  }
  function aim(G, j, piv, a, b) { const x = norm(a), y = norm(b), c = cross(x, y), s = len(c), d = dot(x, y); if (s < 1e-6) return; rotAbout(G, j, piv, scl(c, 1 / s), Math.atan2(s, d)); }
  // two-bone reach: the limb bends so its end lands on the target (model space)
  function reach(G, up, lo, end, tgt, w, pole) {
    if (w <= 0) return; const S = jp(G, up), E = jp(G, lo), H = jp(G, end), T = lerp3(H, tgt, w), a = len(sub(E, S)), b = len(sub(H, E)), dv = sub(T, S), d = clamp(len(dv), Math.abs(a - b) + 0.05, (a + b) * 0.998), dir = norm(dv);
    let pv = pole || sub(E, S); pv = sub(pv, scl(dir, dot(pv, dir))); if (len(pv) < 0.05) { pv = sub([0, 0, 1], scl(dir, dir[2])); } pv = norm(pv);
    const x = (a * a - b * b + d * d) / (2 * d), h = Math.sqrt(Math.max(0, a * a - x * x)), E2 = add(add(S, scl(dir, x)), scl(pv, h));
    aim(G, up, S, sub(E, S), sub(E2, S)); const H1 = jp(G, end), T2 = add(S, scl(dir, d)); aim(G, lo, jp(G, lo), sub(H1, jp(G, lo)), sub(T2, jp(G, lo)));
  }
  function look(G, base, wpt, w) { const m = invert(base), t = tp(m, wpt), h = G[J.Head], f = norm([h[8], h[9], h[10]]), p = jp(G, J.Head), d = norm(sub(t, p)), c = cross(f, d), s = len(c); if (s < 1e-4) return; const ang = clamp(Math.atan2(s, dot(f, d)), 0, 0.95) * w; rotAbout(G, J.Neck, jp(G, J.Neck), scl(c, 1 / s), ang * 0.45); rotAbout(G, J.Head, jp(G, J.Head), scl(c, 1 / s), ang * 0.55); }

  // ---------- a running stride, found inside the kick clips ----------
  // the clips have one stride before the strike. We find the half stride whose end is the mirror image of its start and repeat it.
  const runs = {};
  function findStride(clip, maxT) {
    const legs = ['LeftUpLeg', 'RightUpLeg', 'LeftLeg', 'RightLeg', 'LeftArm', 'RightArm'], st = 1 / 60, S = []; for (let t = 0; t <= maxT; t += st) S.push(localPose(clip, t, false));
    let best = { c: 1e9 };
    for (let i = 0; i < S.length; i++) for (let k = i + 14; k < Math.min(S.length, i + 32); k++) { const F = flip(S[k]); let c = 0; for (const n of legs) { const a = F[J[n]].r, b = S[i][J[n]].r, d = Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]); c += Math.acos(Math.min(1, d)) * (/Arm/.test(n) ? 0.4 : 1); } if (c < best.c) best = { c, t0: i * st, t1: k * st }; }
    const a = hipXZ(localPose(clip, best.t0, false)), b = hipXZ(localPose(clip, best.t1, false)), dx = b[0] - a[0], dz = b[1] - a[1];
    return Object.assign(best, { clip, h: best.t1 - best.t0, D: Math.hypot(dx, dz), ang: Math.atan2(dx, dz) });
  }
  // the run pose s seconds before the clip reaches t0. Returns the pose and how far back along the run he is
  function runPose(r, s) {
    const k = Math.floor(s / r.h), f = s - k * r.h, t = r.t1 - f; let L = localPose(r.clip, t, false); const a = hipXZ(localPose(r.clip, r.t1, false)), b = hipXZ(L);
    const back = k * r.D + Math.hypot(a[0] - b[0], a[1] - b[1]); if (k % 2 === 0) L = turn(flip(L), 2 * r.ang);
    return { L, back };
  }

  // ---------- where the boot meets the ball ----------
  const strikes = {};
  function strike(clip) {
    if (strikes[clip]) return strikes[clip]; const a = { anim: clip, t: 0, loop: false }, pr = { pos: [0, 0], yaw: 0, a }; let best = -1, tc = 0.5, toe = null;
    const [lo, hi] = clip === 'kick' ? [0.6, 0.95] : [0.3, 0.62];
    for (let t = lo; t < hi; t += 0.01) { a.t = t; const A = G3.jointWorld(G3.playerPose(pr), SK.rToe); a.t = t + 0.01; const B = G3.jointWorld(G3.playerPose(pr), SK.rToe); const v = (B[2] - A[2]) / 0.01; if (A[1] < 2.3 && v > best) { best = v; tc = t; toe = A; } }
    runs[clip] = findStride(clip, Math.min(0.62, tc - 0.02)); return (strikes[clip] = { tc, toe, dur: G3.dur(clip) });
  }

  // ---------- ball physics ----------
  const KD = 0.0132 * 0.09, KM = 0.0075;   // air drag, and how hard spin bends the flight
  function accel(v, w, kn, t) { const s = len(v), m = cross(w, v), a = [-KD * s * v[0] + KM * m[0] + WIND, -g - KD * s * v[1] + KM * m[1], -KD * s * v[2] + KM * m[2]]; if (kn) { a[0] += kn.a * U * Math.sin(6.283 * kn.f * t + kn.p); a[1] += kn.a * 0.6 * U * Math.sin(6.283 * kn.f * 1.3 * t + kn.p * 2); } return a; }
  // find the launch that puts the ball on the target with this speed and spin
  function launch(p0, tgt, sp, w, kn) {
    const dz = tgt[2] - p0[2]; let d = norm(sub(tgt, p0)), v = scl(d, sp); let T = 0;
    for (let n = 0; n < 24; n++) { let p = p0.slice(), u = v.slice(), t = 0; const h = 1 / 240; while (p[2] < tgt[2] && t < 3) { const a = accel(u, w, kn, t); u = add(u, scl(a, h)); p = add(p, scl(u, h)); t += h; } T = t; v[0] += (tgt[0] - p[0]) / t * 0.9; v[1] += (tgt[1] - p[1]) / t * 0.9; const hxy = Math.hypot(v[0], v[1]), z = Math.sqrt(Math.max(1, sp * sp - hxy * hxy)); v[2] = z; }
    void dz; return { v, T };
  }
  // net panels, as flat rest shapes the ball pushes into
  let NET = null;
  const depthAt = (y) => lerp(25, 9, clamp(y / P.gh, 0, 1));
  function hitNet(p, v, h, ev, t) {
    const inX = Math.abs(p[0] - P.cx) < P.gw + 1, z = p[2] - P.gz; if (z < 0.5) return v; let hit = false;
    if (ev.goal == null) { const dd = depthAt(p[1]), n = p[1] > P.gh * 0.97 && z < 9 ? [0, 1, 0] : norm([0, 16 / P.gh, 1]), d = n[1] === 1 ? p[1] - P.gh : (z - dd) * n[2]; if (inX && d < RB && d > -3 && dot(v, n) < 0) { v = add(v, scl(n, -1.35 * dot(v, n))); v = scl(v, 0.8); ev.list.push({ t, k: 'roof' }); } return v; }
    const pan = [];
    if (inX && p[1] < P.gh) { const n = norm([0, 16 / P.gh, 1]); pan.push([n, (z - depthAt(p[1])) * n[2] + RB]); }
    if (inX && z < 10 && p[1] > P.gh * 0.5) pan.push([[0, 1, 0], p[1] - P.gh + RB]);
    if (p[1] < P.gh && z < depthAt(p[1]) + 14) for (const sd of [1, -1]) pan.push([[sd, 0, 0], (p[0] - P.cx) * sd - P.gw + RB]);
    for (const [n, d] of pan) if (d > 0 && d < 26) { const vn = dot(v, n), k = 380 + d * 62; v = add(v, scl(n, -(k * d * (vn > 0 ? 1 : 0.1)) * h)); v = scl(v, Math.exp(-h * (vn > 0 ? 4.5 : 10))); hit = true; }
    if (hit && !ev.net) { ev.net = t; ev.list.push({ t, k: 'net' }); }
    return v;
  }
  // knock off a round bar: a to b, radius r
  function hitBar(p, v, w, a, b, r, e) { const ab = sub(b, a), u = clamp(dot(sub(p, a), ab) / dot(ab, ab), 0, 1), c = add(a, scl(ab, u)), d = sub(p, c), l = len(d); if (l >= r + RB || l < 1e-4) return null; const n = scl(d, 1 / l), vn = dot(v, n); if (vn >= 0) return null; return { p: add(c, scl(n, r + RB + 0.01)), v: add(v, scl(n, -(1 + e) * vn)), w: scl(w, 0.5), n }; }
  function simulate(s) {
    const h = 1 / 480, out = [], ev = { list: [] }; let p = s.p0.slice(), v = s.v.slice(), w = s.w.slice(), q = [0.2, 0.1, 0.3, 0.9], kn = s.kn, touched = false, held = false; q = qn(q);
    const posts = [[[P.cx - P.gw, 0, P.gz + 0.2], [P.cx - P.gw, P.gh, P.gz + 0.2]], [[P.cx + P.gw, 0, P.gz + 0.2], [P.cx + P.gw, P.gh, P.gz + 0.2]], [[P.cx - P.gw, P.gh, P.gz + 0.2], [P.cx + P.gw, P.gh, P.gz + 0.2]]];
    let lastPost = -1;
    for (let i = 0, t = 0; t < (s.until || 5.5); i++, t += h) {
      if (i % 4 === 0) out.push({ p: p.slice(), q: q.slice(), v: v.slice() });
      if (held) continue;
      if (s.touch && !touched && t >= s.touch.t) { touched = true; ev.list.push({ t, k: 'glove' }); kn = null; if (s.touch.hold) { held = true; ev.hold = t; continue; } v = s.touch.v(v); w = s.touch.w || scl(w, -0.3); }
      v = add(v, scl(accel(v, w, kn, t), h)); const z0 = p[2]; p = add(p, scl(v, h));
      // grass
      if (p[1] < 1.15) { const vn = v[1]; p[1] = 1.15; if (vn < 0) { const e = vn < -6 * U * 0.12 ? 0.58 : 0, imp = (1 + e) * -vn; const cx = v[0] + w[2] * RB, cz = v[2] - w[0] * RB, cl = Math.hypot(cx, cz), f = Math.min(0.45 * imp, 0.4 * cl); if (cl > 1e-3) { const jx = -cx / cl * f, jz = -cz / cl * f; v[0] += jx; v[2] += jz; w[2] += 1.5 * jx / RB; w[0] -= 1.5 * jz / RB; } v[1] = e ? -e * vn : 0; if (e && vn < -25) ev.list.push({ t, k: 'bounce', p: p.slice(), s: -vn }); } const roll = Math.exp(-h * (v[1] === 0 ? 0.35 : 0)); v[0] *= roll; v[2] *= roll; }
      for (const b of posts) { const r = hitBar(p, v, w, b[0], b[1], 1, 0.68); if (r) { p = r.p; v = r.v; w = r.w; kn = null; if (t - lastPost > 0.1) ev.list.push({ t, k: 'post', p: p.slice() }); lastPost = t; } }
      if (s.wall) for (const m of s.wall) { const y0 = m.jump(t), a = [m.p[0], y0 + 1.5, m.p[1]], b = [m.p[0], y0 + 18, m.p[1]]; const r = hitBar(p, v, w, a, b, 2.1, 0.28); if (r) { p = r.p; v = add(r.v, [(s.rn() - 0.5) * 40, 30 * s.rn(), 0]); w = r.w; kn = null; ev.list.push({ t, k: 'wall', p: p.slice() }); } }
      if (z0 < P.gz + RB && p[2] >= P.gz + RB) { const inn = Math.abs(p[0] - P.cx) < P.gw && p[1] < P.gh; if (inn && !ev.goal) ev.goal = t; if (ev.line == null) ev.line = { t, x: p[0] - P.cx, y: p[1], inn }; }
      v = hitNet(p, v, h, ev, t);
      const wl = len(w); if (wl > 0.01) { const a = wl * h / 2, sn = Math.sin(a) / wl; q = qn(qmul([w[0] * sn, w[1] * sn, w[2] * sn, Math.cos(a)], q)); }
    }
    return { out, ev, rate: 120 };
  }
  function ballAt(S, t) { const f = clamp(t * S.rate, 0, S.out.length - 1.001), i = Math.floor(f), a = S.out[i], b = S.out[i + 1], u = f - i; return { p: lerp3(a.p, b.p, u), q: a.q, v: a.v }; }

  // ---------- the net as cloth ----------
  function makeNet() {
    const nodes = [], links = [], tris = []; const NX = 30, NR = 4, NB = 13, gid = [];
    const add1 = (p, n, pin) => { nodes.push({ r: p, n, pin, o: [0, 0, 0], v: [0, 0, 0] }); return nodes.length - 1; };
    const L = P.cx - P.gw, W = P.gw * 2, back = (y) => P.gz + depthAt(y);
    for (let j = 0; j <= NR + NB; j++) { gid[j] = []; for (let i = 0; i <= NX; i++) { const x = L + W * i / NX; let y, z, n; if (j <= NR) { const u = j / NR; y = P.gh - Math.sin(u * Math.PI) * 0.5; z = lerp(P.gz + 0.6, back(P.gh), u); n = [0, 1, 0]; } else { const u = (j - NR) / NB; y = P.gh * (1 - u) + 0.3 * u; z = back(y) + Math.sin(u * Math.PI) * 0.8; n = norm([0, 0.5, 1]); } const corner = (i === 0 || i === NX); gid[j][i] = add1([x, y, z], n, j === 0 || j === NR + NB ? 1 : j === NR && corner ? 1 : corner ? 0.5 : 0); if (i) links.push([gid[j][i], gid[j][i - 1]]); if (j) links.push([gid[j][i], gid[j - 1][i]]); } }
    for (const sd of [0, 1]) { const x = L + W * sd, NS = 7, c = []; for (let j = 0; j <= NB; j++) { c[j] = []; const y = P.gh * (1 - j / NB) + 0.3 * j / NB, zb = back(y); for (let k = 0; k <= NS; k++) { if (k === NS) c[j][k] = gid[NR + j][sd * NX]; else c[j][k] = add1([x, y, lerp(P.gz + 0.6, zb, k / NS)], [sd ? 1 : -1, 0, 0], k === 0 || j === NB ? 1 : 0); if (k) links.push([c[j][k], c[j][k - 1]]); if (j && k < NS) links.push([c[j][k], c[j - 1][k]]); } } }
    const nb = nodes.map(() => []); links.forEach(([a, b]) => { nb[a].push(b); nb[b].push(a); }); void tris;
    NET = { nodes, links, nb, t: -1 };
  }
  function netReset(t) { for (const n of NET.nodes) { n.o = [0, 0, 0]; n.v = [0, 0, 0]; } NET.t = t; }
  function netStep(ball, h) {
    const A = NET.nodes, near = ball && ball[2] > P.gz - 2 && ball[2] < P.gz + 45;
    for (let i = 0; i < A.length; i++) { const n = A[i]; if (n.pin === 1) continue; const nb = NET.nb[i]; let ax = 0, ay = 0, az = 0; for (const k of nb) { const o = A[k].o; ax += o[0]; ay += o[1]; az += o[2]; } const m = nb.length, K = 5200, R = n.pin ? 900 : 70, D = 3.4; n.a = [K * (ax / m - n.o[0]) - R * n.o[0] - D * n.v[0], K * (ay / m - n.o[1]) - R * n.o[1] - D * n.v[1], K * (az / m - n.o[2]) - R * n.o[2] - D * n.v[2]]; }
    for (const n of A) { if (n.pin === 1) continue; for (let k = 0; k < 3; k++) { n.v[k] += n.a[k] * h; n.o[k] += n.v[k] * h; }
      if (near) { const d = [ball[0] - n.r[0], ball[1] - n.r[1], ball[2] - n.r[2]], dn = dot(d, n.n), tx = Math.sqrt(Math.max(0, dot(d, d) - dn * dn)); if (tx < 10 && dn > -RB && dn < 26) { const need = (dn + RB * 1.05) * Math.exp(-tx * tx * 0.018), have = dot(n.o, n.n); if (need > have) { const f = need - have; for (let k = 0; k < 3; k++) { n.o[k] += n.n[k] * f; n.v[k] = n.v[k] * 0.5 + n.n[k] * f * 20; } } } } }
  }
  function netTo(p, t) { if (!NET) makeNet(); if (t < NET.t - 0.001 || t - NET.t > 1.2) netReset(Math.max(0, t - 1.2)); const h = 1 / 240; let n = 0; while (NET.t < t && n++ < 300) { NET.t += h; if (p.ball.ev.net == null || NET.t < p.ball.ev.net - 0.05) continue; netStep(ballPos(p, NET.t), h); } }

  // ---------- planning a kick ----------
  const SX = (s) => P.cx - s;   // screen right is the other way round in the stadium
  const KEEP = { dive: { anim: 'gk_dive2', s0: 0.3, tc: 0.93, dir: 1, rate: 1.2 }, low: { anim: 'gk_block', s0: 0.2, tc: 0.84, dir: -1, rate: 1.15 }, tip: { anim: 'gk_miss', s0: 0.22, tc: 0.66, dir: 0, rate: 1 }, scoop: { anim: 'gk_catch', s0: 0.15, tc: 0.72, dir: 0, rate: 1 } };
  function handsOf(K, pos, mirror) { const pp = G3.playerPose({ pos, yaw: 180, mirror, a: { anim: K.anim, t: K.tc, loop: false } }), r = G3.jointWorld(pp, SK.rHand), l = G3.jointWorld(pp, SK.lHand); return { mid: scl(add(r, l), 0.5), r, l }; }
  function plan(sc) {
    WIND = sc.low ? 0 : -(sc.blow || 0) * 42;
    const fk = sc.mode === 'fk', clip = sc.clip || (fk ? 'runup' : 'kick'), st = strike(clip), run = runs[clip], rn = rnd(sc.seed || 7);
    const p0 = fk ? [SX(sc.spot ? sc.spot[0] : -58), 1.15, P.gz - (sc.spot ? sc.spot[1] : 250)] : [P.cx, 1.15, P.spotZ];
    const tgt = [SX(sc.at[0]), sc.at[1], P.gz], w = [sc.spin[0], -sc.spin[1], sc.spin[2] || 0], L = sc.low ? { v: scl(norm([tgt[0] - p0[0], 0, tgt[2] - p0[2]]), sc.ms * U), T: 1 } : launch(p0, tgt, sc.ms * U, w, sc.kn);
    // the wall: 9.15 m away, covering the near side of the goal
    let wall = null;
    if (fk && sc.wall !== 0) { const n = sc.wall || 4, gm = [SX(sc.cover == null ? -24 : sc.cover), P.gz], d = norm([gm[0] - p0[0], 0, gm[1] - p0[2]]), c = [p0[0] + d[0] * 101.7, p0[2] + d[2] * 101.7], sd = [d[2], -d[0]], J0 = sc.jump == null ? 6.2 : sc.jump, jt = sc.jt == null ? 0.02 : sc.jt;
      wall = []; for (let i = 0; i < n; i++) { const o = (i - (n - 1) / 2) * 5.1, H = J0 * (0.85 + rn() * 0.3), v0 = Math.sqrt(2 * g * H), t0 = jt + rn() * 0.05, T = 2 * v0 / g; wall.push({ p: [c[0] + sd[0] * o, c[1] + sd[1] * o], yaw: Math.atan2(p0[0] - c[0], p0[2] - c[1]) * 180 / Math.PI, t0, T, jump: (t) => { const u = t - t0; return H && u > 0 && u < T ? v0 * u - g * u * u / 2 : 0; }, k: i }); } }
    if (sc.low) { const d = norm(L.v), q = sc.spin[0]; w[0] = q * d[2]; w[1] = 0; w[2] = -q * d[0]; }   // topspin in the direction it is going
    const S0 = { p0, v: L.v, w, kn: sc.kn, wall, rn: rnd(5), until: sc.until }; const free = simulate(S0); if (sc.want && sc.want !== 'block' && free.ev.list.some((x) => x.k === 'wall')) return { res: 'block', quick: true }; if (sc.low) { const n = free.out.findIndex((o) => o.p[2] >= P.gz); if (n > 0) L.T = n / free.rate; }
    // the keeper reads the real flight and goes to where the ball will be
    const kp = { type: sc.keep, pos: [P.cx - (sc.kx || 0), P.gz - 1.5], off: [0, 0, 0] }; let touch = null;
    const want = sc.keep === 'go' ? 'wrong' : sc.keep, central = sc.keep === 'rooted';   // go = dives to sc.kt whatever the ball does; rooted = stays up and is beaten
    if (want !== 'stay') {
      const flat = ballAt(free, L.T); let dx = flat.p[0] - kp.pos[0], yy = flat.p[1]; const wrong = want === 'wrong'; if (wrong) { dx = SX(sc.kt[0]) - kp.pos[0]; yy = sc.kt[1]; }
      const K = central || Math.abs(dx) < 11 ? (yy > 15 ? KEEP.tip : KEEP.scoop) : yy > 8.5 ? KEEP.dive : KEEP.low, sd = Math.sign(dx), mirror = K.dir ? sd !== K.dir : false, h0 = handsOf(K, kp.pos, mirror);
      let tk = L.T; for (let n = 0; n < free.out.length; n++) if (free.out[n].p[2] >= h0.mid[2]) { tk = n / free.rate; break; }
      const B = ballAt(free, tk).p, A = (K.tc - K.s0) / K.rate; let goTo = B.slice();
      if (wrong) goTo = [kp.pos[0] + dx * 0.72, yy, B[2]];
      const d = sub(goTo, h0.mid), save = want === 'hold' || want === 'tip' || want === 'parry';
      let late = 0; if (central) { late = 0.1; d[0] = clamp(d[0] * 0.25, -3, 3); } if (want === 'beaten') { late = 0.07; d[0] -= sd * (sc.short == null ? 5 : sc.short); } if (wrong) late = sc.early == null ? -0.12 : sc.early;
      kp.off = [clamp(d[0], -19, 19), want === 'hold' ? clamp(d[1], -2, 1) : clamp(d[1], -4, 8), save ? clamp(d[2], -3, 3) : 0]; Object.assign(kp, { K, sd, mirror, tk, start: tk - A + late, B, save, A, wrong });
      if (save) touch = want === 'hold' ? { t: tk, hold: true } : want === 'tip' ? { t: tk, v: (v) => K === KEEP.tip || (B[1] > 15 && P.gw - Math.abs(B[0] - P.cx) > 13) ? (() => { const z = v[2] * 0.42, q = (P.gz + 2 - B[2]) / z; return [v[0] * 0.6, Math.max(48, (P.gh + 9 - B[1]) / q + g * q / 2), z]; })() : (() => { const z = v[2] * 0.33, q = (P.gz - 2 - B[2]) / z; return [sd * Math.max(Math.abs(v[0]) * 0.7 + 85, (P.gw + 5 - Math.abs(B[0] - P.cx)) / q), Math.max(v[1], 0) * 0.5 + 34, z]; })(), w: [8, sd * 22, 5] } : { t: tk, v: (v) => [sd * (80 + Math.abs(v[0]) * 0.35), 52, -v[2] * 0.3], w: [-14, sd * 12, 0] };
      kp.late = late;
    }
    const ball = touch ? simulate(Object.assign({}, S0, { touch, rn: rnd(5) })) : free;
    // the taker starts where his boot will meet the ball
    const pos = [p0[0] + (sc.left ? 1 : -1) * (st.toe[0] - 0.35), p0[2] - st.toe[2] - 1.5], steps = sc.steps || (fk ? 5 : 4), lead = Math.max(0, st.tc - run.t0) + run.h * steps;
    const list = ball.ev.list.slice(), top = fk ? Math.max(...ball.out.slice(0, Math.ceil(L.T * 120)).map((b) => b.p[1])) : 0; void top;
    // facts for the board, all measured from this flight
    const i1 = Math.max(1, Math.floor(L.T * 120) - 2), e1 = free.out[i1].p; let bend = 0; for (let i = 0; i < i1; i++) { const a = free.out[i].p, u = (a[2] - p0[2]) / (e1[2] - p0[2]), off = a[0] - lerp(p0[0], e1[0], u); if (Math.abs(off) > Math.abs(bend)) bend = off; }
    if (sc.low) w[0] = 0; const facts = { kmh: Math.round(sc.ms * 3.6), rev: +(len(w) / 6.283).toFixed(1), bend: +(Math.abs(bend) * 0.09).toFixed(1), dist: Math.round(Math.hypot(p0[0] - P.cx, p0[2] - P.gz) * 0.09) };
    const end = clamp((list.length ? list[list.length - 1].t : 1) + 0.2, 2.2, 3.2);
    const hit = (k) => { const e = list.find((x) => x.k === k); return e ? e.t : null; }, tw = hit('wall'), tg = hit('glove'), tp0 = hit('post');
    const res = tw != null ? 'block' : tg != null ? 'save' : ball.ev.goal != null ? 'goal' : 'miss', leak = res !== 'goal' && ball.ev.goal != null;
    const arr = res === 'block' ? tw : res === 'save' ? tg : res === 'goal' ? ball.ev.goal + 0.04 : tp0 != null ? tp0 : ball.ev.line ? ball.ev.line.t : L.T;
    return { res, leak, arr, post: tp0 != null && tp0 <= arr + 0.01, shift: 0, sc, fk, clip, st, run, p0, tgt, L, T: L.T, wall, kp, ball, pos, lead, steps, facts, ev: list, goal: ball.ev.goal != null, end, hold: ball.ev.hold };
  }

  // ---------- showing it at time t (0 = boot on ball) ----------
  const gone = { G: null };
  function ballPos(p, t) { if (p.hold != null && t > p.hold && gone.hand) return gone.hand; return ballAt(p.ball, Math.max(0, t)).p; }
  let shift = 0;   // keeps everyone's waiting animation running smoothly from the aiming into the kick
  const idleAt = (t) => localPose('idle', 0.4 + (t % 3.6 + 3.6) % 3.6, false);
  function takerLocal(p, t) {
    shift = p.shift; const ct = p.st.tc + t, r = p.run, c0 = localPose(p.clip, r.t0, false), h0 = hipXZ(c0), dir = [Math.sin(r.ang), Math.cos(r.ang)];
    const startS = p.lead - (p.st.tc - r.t0);   // how long he runs before the clip takes over
    const runAt = (s) => { const q = runPose(r, s); return place(q.L, h0[0] - dir[0] * q.back, h0[1] - dir[1] * q.back); };
    if (ct < r.t0) { const s = r.t0 - ct; if (s > startS) { const A = runAt(startS), a = hipXZ(A); return place(turn(idleAt(t + 20 + shift), r.ang * 0.8), a[0] - dir[0] * 1.5, a[1] - dir[1] * 1.5); } const L = runAt(s), w = smooth((startS - s) / 0.28); if (w >= 1) return L; const b = hipXZ(L), I = place(turn(idleAt(t + 20 + shift), r.ang * 0.8), b[0] - dir[0] * 1.5 * (1 - w), b[1] - dir[1] * 1.5 * (1 - w)); return blendPose(I, L, w); }
    const D = p.st.dur, L = localPose(p.clip, Math.min(ct, D), false), cut = Math.min(D, p.st.tc + 0.72); if (ct < cut) return L;
    // afterwards: wheel away with arms out, or stop and hold his head
    const E = localPose(p.clip, cut, false), e = hipXZ(E), u = ct - cut;
    if (p.goal) { const pr = runs.kick, rate = 1.0, s = 50 * pr.h - u * rate, q = runPose(pr, s), dist = 50 * pr.D - q.back, head = (k) => -1.15 * smooth(k / 0.7); let x = e[0], z = e[1]; const N = 12; for (let i = 0; i < N; i++) { const a = head(u * (i + 0.5) / N); x += Math.sin(a) * dist / N; z += Math.cos(a) * dist / N; } return blendPose(E, place(turn(q.L, head(u) - pr.ang), x, z), smooth(u / 0.22)); }
    return blendPose(E, place(idleAt(t), e[0], e[1] + 1.5 * smooth(u / 0.5)), smooth(u / 0.45));
  }
  function apply(p, t) {
    const b = G3.ball, tap = ballAt(p.ball, Math.max(0, t));
    // ---- keeper first: a caught ball lives in his hands ----
    const K = G3.player('K'), k = p.kp; K.pos = k.pos.slice(); K.yaw = 180; K.local = null; K.mirror = !!k.mirror; const bp0 = tap.p; let clipOn = false;
    const hop = (x) => x > 0 && x < 0.22 ? Math.sin(x / 0.22 * Math.PI) * 0.9 : 0;
    if (k.K && t >= k.start) {
      const a = t - k.start, ct = a < k.A ? k.K.s0 + a * k.K.rate : k.K.tc + (a - k.A) * lerp(k.K.rate, 1, smooth((a - k.A) / 0.3)), u = clamp(a / k.A, 0, 1), e = smooth(u), back = smooth((a - k.A) / 0.35); clipOn = true;
      K.off = [k.off[0] * e, k.off[1] * (k.K === KEEP.scoop ? e : Math.sin(u * Math.PI / 2)) * (1 - back), k.off[2] * e];
      G3.setAnim(K, k.K.anim, Math.min(ct, k.K === KEEP.tip ? 1.5 : 99), false, a < 0.16 ? { anim: 'gk_idle', t: 2 + t + p.shift, loop: true } : null, a / 0.16);
    } else { K.off = [0, hop(t + 0.3) + hop(t + 0.85) * 0.6, 0]; G3.setAnim(K, 'gk_idle', 2 + t + p.shift, true); }
    K.post = (G, base) => {
      const im = invert(base), hb = p.hold != null && t >= p.hold;
      if (k.K) { const d = t - (k.tk + (k.late || 0)); let w = 0, tg = null, one = false;
        if (k.save) { w = d < 0 ? smooth(1 + d / 0.24) : hb ? 1 : 1 - smooth(d / 0.22); tg = d < 0 ? lerp3(k.B, bp0, smooth(1 + d / 0.08)) : k.B; one = k.type === 'tip'; }
        else if (k.type === 'beaten') { w = (d < 0 ? smooth(1 + d / 0.24) : 1 - smooth(d / 0.25)) * 0.7; tg = [k.B[0] - k.sd * 3.4, Math.max(2, k.B[1] - 2.4), k.B[2]]; }
        if (hb) { const m = scl(add(jp(G, J.LeftHand), jp(G, J.RightHand)), 0.5), s2 = jp(G, J.Spine2), q = smooth((t - p.hold) / 0.4), f = norm([G[J.Spine2][8], G[J.Spine2][9], G[J.Spine2][10]]), chest = add(s2, scl(f, 2.6)), c = lerp3(lerp3(tp(im, k.B), m, smooth((t - p.hold) / 0.15)), chest, q * 0.75), ax = norm(sub(jp(G, J.LeftArm), jp(G, J.RightArm))); reach(G, J.LeftArm, J.LeftForeArm, J.LeftHand, sub(add(c, scl(ax, 1.15)), scl(f, 0.5)), 1); reach(G, J.RightArm, J.RightForeArm, J.RightHand, sub(sub(c, scl(ax, 1.15)), scl(f, 0.5)), 1); const wp = tp(base, c); wp[1] = Math.max(1.15, wp[1]); gone.hand = wp; }
        else if (w > 0 && tg) { const q = tp(im, add(tg, [0, -0.5, 1.5])), ax = norm(sub(jp(G, J.LeftArm), jp(G, J.RightArm))), dl = len(sub(jp(G, J.LeftHand), q)), dr = len(sub(jp(G, J.RightHand), q)), L1 = !one || dl < dr, R1 = !one || dr <= dl; reach(G, J.LeftArm, J.LeftForeArm, J.LeftHand, add(q, scl(ax, 1)), L1 ? w : w * 0.5); reach(G, J.RightArm, J.RightForeArm, J.RightHand, sub(q, scl(ax, 1)), R1 ? w : w * 0.5); } }
      if (!hb) look(G, base, bp0, clipOn && t > k.tk ? 0.5 : 0.9);
    };
    gone.hand = null; if (p.hold != null && t >= p.hold) G3.playerPose(K);
    const bp = gone.hand || bp0;
    // ---- ball ----
    b.show = true; b.p = bp; b.q = tap.q; const near = t >= 0 && t < 0.03 ? 1 - t / 0.03 : 0; b.squash = near * 0.28; b.dir = norm(p.L.v);
    for (const e of p.ev) if (/post|wall|glove|bounce/.test(e.k) && t >= e.t && t < e.t + 0.03) { b.squash = 0.18 * (1 - (t - e.t) / 0.03); b.dir = e.k === 'bounce' ? [0, 1, 0] : norm(tap.v); }
    // ---- taker ----
    const T = G3.player('T'); T.pos = p.pos.slice(); T.yaw = 0; T.off = null; T.mirror = !!p.sc.left; T.local = takerLocal(p, t); const after = t - 0.72;
    T.post = (G, base) => { const im = invert(base);
      if (after > 0 && p.goal) { const w = smooth((after - 0.15) / 0.35), s2 = jp(G, J.Spine2), ax = norm(sub(jp(G, J.LeftArm), jp(G, J.RightArm))), y = 1.2 + Math.sin(t * 5) * 0.8; reach(G, J.LeftArm, J.LeftForeArm, J.LeftHand, add(add(s2, scl(ax, 9)), [0, y, 0]), w); reach(G, J.RightArm, J.RightForeArm, J.RightHand, add(sub(s2, scl(ax, 9)), [0, y, 0]), w); }
      else if (after > 0.25) { const w = smooth((after - 0.25) / 0.5), h = jp(G, J.Head), ax = norm(sub(jp(G, J.LeftArm), jp(G, J.RightArm))), pole = (s) => add(scl(ax, s * 3), [0, 1.5, 1]); reach(G, J.LeftArm, J.LeftForeArm, J.LeftHand, add(add(h, scl(ax, 1.1)), [0, 2, 0.2]), w, pole(1)); reach(G, J.RightArm, J.RightForeArm, J.RightHand, add(sub(h, scl(ax, 1.1)), [0, 2, 0.2]), w, pole(-1)); }
      if (t > 0.12 && after < 0.9 || t < -0.5) look(G, base, t < 0 ? p.p0 : bp, 0.7); void im; };
    // ---- wall ----
    (p.wall || []).forEach((m, i) => { const W = G3.player('W' + i), y = m.jump(t), hit = p.ev.find((e) => e.k === 'wall'); W.pos = m.p.slice(); W.yaw = m.yaw; W.off = [0, y, 0]; const dip = t > m.t0 - 0.2 && t < m.t0 ? Math.sin((t - m.t0 + 0.2) / 0.2 * Math.PI) * 1.5 : t > m.t0 + m.T && t < m.t0 + m.T + 0.3 ? Math.sin((t - m.t0 - m.T) / 0.3 * Math.PI) * 1.8 : 0;
      W.a = { anim: 'idle', t: 0.3 + i * 0.37 + 0.8 * (1 + Math.sin((t + p.shift) * 0.7 + i)), loop: false };
      W.post = (G, base) => { const lf = jp(G, J.LeftFoot), rf = jp(G, J.RightFoot), hip = jp(G, J.Hips); if (dip) { const m4 = M4.trs([0, -dip, 0]); for (const q of kids[SK.hips]) if (G[q]) G[q] = M4.mul(m4, G[q]); } const c = y > 0 ? Math.min(1, y / 4) : 0; if (dip || c) { const f = (q, s) => [q[0] + s * 0.2, q[1] + c * 1.5 * (1 + 0.25 * s), q[2] - c * (2.4 + s * 0.6)]; reach(G, J.LeftUpLeg, J.LeftLeg, J.LeftFoot, f(lf, 1), 1, [0, 0, 3]); reach(G, J.RightUpLeg, J.RightLeg, J.RightFoot, f(rf, -1), 1, [0, 0, 3]); }
        const h2 = jp(G, J.Hips); void hip; void hit; reach(G, J.LeftArm, J.LeftForeArm, J.LeftHand, add(h2, [0.5, -0.5 + c, 2.5]), 1, [3, 0, 0.5]); reach(G, J.RightArm, J.RightForeArm, J.RightHand, add(h2, [-0.5, -1 + c, 2.7]), 1, [-3, 0, 0.5]); look(G, base, bp, 0.85); }; });
    netTo(p, t);
    fx.p = p; fx.t = t;
  }

  // ---------- net, trail and turf as triangles ----------
  const fx = { p: null, t: 0, trail: true };
  function dyn(cam) {
    const V = []; if (!NET || !fx.p) return null; const eye = cam.eye, px = 2 * Math.tan(cam.fov * Math.PI / 360) / 560;
    const seg = (a, b, w, c, al, al2) => { const d = sub(b, a), m = sub(eye, a), dist = len(m); let s = cross(d, m); const l = len(s); if (l < 1e-6) return; const k = Math.max(w, dist * px * 0.55) / l; s = scl(s, k); const q = (p, sg, o) => V.push(p[0] + s[0] * sg, p[1] + s[1] * sg, p[2] + s[2] * sg, c[0], c[1], c[2], o); if (al2 == null) al2 = al; q(a, 1, al); q(a, -1, al); q(b, 1, al2); q(b, 1, al2); q(a, -1, al); q(b, -1, al2); };
    const A = NET.nodes, pos = A.map((n) => add(n.r, n.o)); const mid = (a, b) => scl(add(a, b), 0.5); void mid;
    for (const [a, b] of NET.links) seg(pos[a], pos[b], 0.07, [0.94, 0.96, 1], 0.62);
    const p = fx.p, t = fx.t;
    if (fx.trail && t > 0.02 && (p.hold == null || t < p.hold)) { const n = 14, T = Math.min(t, 0.2); let prev = ballAt(p.ball, t).p; const sp = clamp(len(ballAt(p.ball, t).v) / 200 - 0.25, 0, 1); for (let i = 1; i <= n && sp > 0; i++) { const q = ballAt(p.ball, t - T * i / n).p, f = 1 - i / n; seg(prev, q, RB * 0.8 * (0.25 + 0.75 * f), [1, 1, 1], 0.34 * sp * (f + 1 / n), 0.34 * sp * f); prev = q; } }
    // turf kicked up by the boot and by hard bounces
    const spray = (o, t0, n, dir, pw, seed) => { const a = t - t0; if (a < 0 || a > 0.9) return; const r = rnd(seed); for (let i = 0; i < n; i++) { const v = [dir[0] * pw * r() + (r() - 0.5) * 34, 18 + r() * 52, dir[2] * pw * r() + (r() - 0.5) * 30], q = [o[0] + v[0] * a, 0.7 + v[1] * a - g * 0.5 * a * a, o[2] + v[2] * a], sz = 0.07 + r() * 0.15, sh = r(), c = sh < 0.7 ? [0.2 + sh * 0.2, 0.42 + sh * 0.3, 0.12] : [0.3, 0.2, 0.1]; if (q[1] < 0.5) continue; seg(q, [q[0] + sz, q[1] + sz * 1.4, q[2]], sz, c, 1 - a * 0.6); } };
    spray(p.p0, 0, 26, norm([p.L.v[0], 0, p.L.v[2]]), 70, 11);
    p.ev.forEach((e, i) => { if (e.k === 'bounce' && e.s > 50) spray(e.p, e.t, 8, [0, 0, 0.4], 20, 31 + i); });
    return new Float32Array(V);
  }

  // ---------- cameras ----------
  function cam(p, name, t) {
    const b = ballPos(p, Math.max(0, t)), gc = [P.cx, 9, P.gz], f = norm([gc[0] - p.p0[0], 0, gc[2] - p.p0[2]]), s = [f[2], 0, -f[0]], sm = smooth((t + 0.1) / 1.1), o = (k, h, side) => [p.p0[0] - f[0] * k + s[0] * side, h, p.p0[2] - f[2] * k + s[2] * side];
    switch (name) {
      case 'boot': return { eye: lerp3(o(25, 3.4, -11), o(14, 4.2, -11), sm), at: lerp3([p.p0[0] + f[0] * 30, 6.5, p.p0[2] + f[2] * 30], [lerp(P.cx, b[0], 0.5), 8 + b[1] * 0.25, P.gz], smooth((t + 0.35) / 0.5)), fov: 44 };
      case 'net': { const k = Math.sign(p.tgt[0] - P.cx) || 1; return { eye: [P.cx + k * 8, 19, P.gz + 62], at: [P.cx + k * 19 + (b[0] - P.cx) * 0.15, 9 + b[1] * 0.15, P.gz], fov: 34 }; }
      case 'side': { const k = p.kp.sd || 1; return { eye: [P.cx - k * 52, 11, P.gz - 62], at: [lerp(P.cx, b[0], 0.65), 7 + b[1] * 0.25, P.gz - 3], fov: 34 }; }
      case 'taker': { const T = G3.player('T'), h = T.pp ? G3.jointWorld(T.pp, SK.hips) : [p.p0[0], 9, p.p0[2]]; return { eye: [h[0] - 14, 9, h[2] + 46], at: [h[0], 8, h[2]], fov: 43 }; }
      case 'strike': return { eye: [p.p0[0] - 27, 5, p.p0[2] + 13], at: [p.p0[0] + 1, 6.5, p.p0[2] - 2 + smooth(t / 0.4) * 10], fov: 40 };
      case 'wall': { const e = (p.p0[0] < P.cx ? -1 : 1) * 40; return { eye: [p.p0[0] + f[0] * 62 + s[0] * e, 13, p.p0[2] + f[2] * 62 + s[2] * e], at: lerp3([p.p0[0] + f[0] * 100, 10, p.p0[2] + f[2] * 100], [b[0], Math.min(b[1], 16), b[2]], smooth(t / 0.9) * 0.22), fov: 46 }; }
      default: if (p.fk) return { eye: lerp3(o(176, 35, -7), o(156, 32, -7), sm), at: lerp3([P.cx + (p.p0[0] - P.cx) * 0.22, -19, P.gz], [lerp(P.cx, b[0], 0.3), -4 + b[1] * 0.15, P.gz], smooth((t - 0.05) / 0.75)), fov: lerp(20.5, 14, smooth((t - 0.05) / 0.75)) };   // zooms in with the ball
        return { eye: lerp3([P.cx - 9, 27, P.spotZ - 122], [P.cx - 8, 23, P.spotZ - 98], sm), at: lerp3([P.cx, -3.5, P.gz], [lerp(P.cx, b[0], 0.3), 0 + b[1] * 0.12, P.gz], sm), fov: 25 };
    }
  }

  function setup(tod, quality) { if (!SK) { rig(); strike('kick'); strike('runup'); } if (!NET) makeNet(); G3.FX.on = true; G3.FX.dyn = dyn;
    // four floodlights at night, one sun in the day
    const sun = (G3.TOD[tod] || G3.TOD.night).sun, k = Math.min(1 / sun[1], 1.5);
    G3.FX.lights = tod && tod !== 'night' ? [{ d: [sun[0] * k, sun[2] * k], a: tod === 'day' ? 0.36 : 0.3 }] : [{ d: [0.55, 0.42], a: 0.2 }, { d: [-0.6, 0.4], a: 0.2 }, { d: [0.5, -0.5], a: 0.13 }, { d: [-0.5, -0.45], a: 0.13 }].slice(0, quality === 'performance' ? 2 : 4); }

  // ---------- from the server's kick to a flight ----------
  const ZP = { TL: [-30, 21.5], TM: [0, 21.5], TR: [30, 21.5], ML: [-30, 13], MM: [0, 13], MR: [30, 13], BL: [-30, 4], BM: [0, 4], BR: [30, 4] };
  const row = { T: [19.5, 23.5], M: [11, 15], B: [2.6, 6] };
  function scene(k, o, r) {
    const R = (a, b) => a + (b - a) * r(), sgn = () => (r() < 0.5 ? -1 : 1), tz = ZP[k.target] || null, side = /L$/.test(k.target) ? -1 : /R$/.test(k.target) ? 1 : 0, h = (/^[TMB]/.test(k.target) && k.target[0]) || k.h || 'M';
    const sc = { mode: o.spot ? 'fk' : 'pen', left: k.foot === 'L', blow: o.blow || 0, seed: 1 + Math.floor(r() * 1e6) }, kz = ZP[k.dive] || null, same = kz && tz && k.dive[1] === k.target[1];
    const S = k.result;
    if (o.spot) {
      const s = o.spot.x < 0 ? -1 : 1, type = k.shot || 'curl', near = side === s; sc.spot = [o.spot.x / 0.09, o.spot.z / 0.09]; sc.cover = s * 24; sc.kx = -s * 8;
      if (type === 'curl') { sc.at = [side * R(30, 37), R(15, 22.5)]; sc.ms = R(23.5, 25.5); sc.spin = [10, -s * R(38, 50), 4]; }
      else if (type === 'dip') { sc.at = [side * R(24, 34), R(13, 20)]; sc.ms = R(25, 27); sc.spin = [44, -s * 6, 0]; }
      else if (type === 'low') { sc.at = [side * R(22, 33), 1.3]; sc.ms = R(26, 28.5); sc.spin = [170, 0, 0]; sc.low = true; sc.jt = -0.02; }
      else { sc.at = [side * R(22, 33), R(11, 19)]; sc.ms = R(28.5, 31); sc.spin = [1, 1, 0]; sc.kn = { a: R(9, 16), f: R(1.5, 2.2), p: R(0, 6) }; }
      if (!side) sc.at[0] = -s * R(2, 9);
      if (type === 'knuckle' && (near || !side) && S !== 'block') { sc.ms = R(22, 25); sc.at[1] = R(14, 21); sc.kn.a = R(6, 11); sc.jump = R(2, 4); }   // has to clear the wall
      if (S === 'save') { if (k.hold && type !== 'low') { sc.at = [side * R(18, 26) - (side ? 0 : s * 3), near || type === 'curl' ? R(10, 15) : R(8, 13)]; sc.ms *= 0.95; } }
      if (S === 'block') { sc.at = [s * R(17, 31), R(1.5, 8)]; if (type === 'low') { sc.at[1] = 1.3; sc.jump = 0; } else if (type === 'curl') { sc.ms = R(26, 28); sc.spin = [4, -s * R(10, 20), 2]; } else if (type === 'dip') sc.spin = [R(8, 18), -s * 4, 0]; }
      if (S === 'miss') { if (type === 'low') { sc.at[0] = (side || -s) * R(47, 56); } else if (/^OVER/.test(k.target)) { sc.at = [side ? side * R(14, 34) : R(-6, 6), R(31, 39)]; } else sc.at = [side * R(47, 56), R(6, 18)]; if (k.noPick) sc.ms = 21; }
    } else if (S === 'miss') {
      if (/^OVER/.test(k.target)) sc.at = [(side ? side * 26 : 0) + R(-6, 6), r() < 0.2 ? R(28.2, 28.9) : R(31, 41)]; else if (!k.noPick && r() < 0.35) sc.at = [side * R(43.1, 43.8), R(5, 20)]; else sc.at = [side * R(46.5, 56), R(3, 17)];
      sc.ms = k.pan ? 13.5 : k.noPick ? R(16, 19) : R(24, 28); sc.spin = k.pan ? [-26, 0] : [-6, side * R(2, 10)];
      if (k.pan) sc.at = [(side ? side * 24 : 0) + R(-4, 4), R(30.5, 36)];
    } else if (k.pan) { sc.at = [side ? side * R(24, 30) : R(-3, 3), S === 'save' ? R(8.5, 11) : R(12, 16)]; sc.ms = R(12.4, 13.2); sc.spin = [-26, 0]; }
    else {
      const y = R(row[h][0], row[h][1]); sc.at = [side ? side * (S === 'goal' && same ? R(33, 37.5) : R(27, 33)) : sgn() * R(1, 5), y]; sc.ms = R(23.5, 27.5); sc.spin = [-8, side * R(4, 14)];
      if (S === 'goal' && !side) sc.at = [sgn() * R(8.5, 10.5), h === 'T' ? R(22, 24.5) : y];   // past a keeper who stayed up
    }
    sc.keep = S === 'save' ? (k.hold ? 'hold' : sc.at[1] > 12.5 && (!side || r() < 0.6) ? 'tip' : 'parry') : !kz ? (S === 'goal' && Math.abs(sc.at[0]) < 12 && !k.pan ? 'rooted' : 'stay') : same && S === 'goal' && k.dive === k.target ? 'beaten' : 'go';
    if (sc.keep === 'go') { sc.kt = [kz[0], kz[1]]; sc.early = k.pan ? -0.34 : sc.low ? 0.02 : -0.1; }
    return sc;
  }
  // tries a few flights until one really ends the way the server said. o: { spot, blow, rnd }
  function fromKick(k, o) {
    o = o || {}; const r = o.rnd || Math.random; let p = null, n = 0;
    while (n < 80) { n++; const sc = scene(k, o, r); if (n > 15 && sc.spot && k.result !== 'block') sc.jump = Math.min(sc.jump == null ? 6.2 : sc.jump, Math.max(0, 6.2 - (n - 15) * 0.2)); sc.want = k.result; sc.until = 2.2; p = plan(sc); if (p.quick) continue; const okPost = !p.post || k.result === 'miss' || k.result === 'goal'; if (p.res === k.result && !p.leak && okPost && (p.arr < 1.7 || n > 50)) { sc.until = 0; p = plan(sc); if (p.res !== k.result || p.leak) continue; p.tries = n; p.ok = true; return finish(p); } }
    if (p.quick || p.sc.until) { const sc = p.sc || scene(k, o, r); sc.until = 0; sc.want = null; p = plan(sc); }
    console.warn('KICKS: no clean flight for', JSON.stringify(k)); p.tries = n; p.ok = false; return finish(p);
  }
  function finish(p) { p.scored = p.goal; return p; }
  // everyone waiting for the whistle
  function still(o) { const sc = { mode: o.spot ? 'fk' : 'pen', left: !!o.left, at: [0, 12], ms: 24, spin: [0, 0, 0], keep: 'stay', seed: 3 }; if (o.spot) { const s = o.spot.x < 0 ? -1 : 1; sc.spot = [o.spot.x / 0.09, o.spot.z / 0.09]; sc.cover = s * 24; sc.kx = -s * 8; } return plan(sc); }
  return { setup, plan, apply, cam, fromKick, scene, still, fx, SX, netReset: () => NET && netReset(0) };
})();
