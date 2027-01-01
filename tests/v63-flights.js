// Every result the server can send must have a flight that really ends that way.
// Paste into the console of a TEST overlay after a 3D game has been on screen: it returns { n, bad, worst, out }.
(async () => {
  const R = Math.random, pick = (a) => a[Math.floor(R() * a.length)], z = (c, r) => r + (c === 'C' ? 'M' : c), out = {}; let n = 0, bad = 0, worst = 0; const fails = [];
  const t0 = performance.now();
  while (performance.now() - t0 < 15000) {
    let k; const fk = R() < 0.8;
    if (fk) {
      const s = { x: (R() < 0.5 ? -1 : 1) * (3 + R() * 4.5), z: 19.5 + R() * 4.5, d: 22 }, type = pick(['curl', 'dip', 'low', 'knuckle']), near = s.x < 0 ? 'L' : 'R', d = pick(['L', 'R', 'L', 'R', 'C']), row = pick({ curl: ['T', 'T', 'M'], dip: ['T', 'M'], low: ['B'], knuckle: ['M', 'T'] }[type]), other = d === 'L' ? 'R' : 'L';
      let res = pick(['goal', 'save', 'miss', 'block']), target = z(d, row), dive; if (res === 'block' && d !== near) res = 'save';
      if (res === 'save') dive = d === 'C' ? 'STAY' : target; else if (res === 'block') dive = 'STAY'; else if (res === 'goal') dive = R() < 0.6 && d !== 'C' ? target : R() < 0.5 ? 'STAY' : z(other, 'M'); else dive = R() < 0.6 && d !== 'C' ? z(d, 'M') : 'STAY';
      if (res === 'miss') target = d === 'C' ? 'OVERC' : (type !== 'low' && R() < 0.5 ? 'OVER' : 'W') + d;
      k = { fk, shot: type, spot: s, near: d === near, dir: d, h: row, result: res, target, dive, hold: res === 'save' && R() < 0.35, foot: pick(['L', 'R']), noPick: res === 'miss' && type === 'curl' && R() < 0.2 };
    } else {
      const d = pick(['L', 'C', 'R']), h = pick(['T', 'M', 'B']), pan = R() < 0.15, res = pick(['goal', 'save', 'miss']); let target = z(d, pan ? 'M' : h), dive = res === 'save' ? (d === 'C' ? 'STAY' : target) : pick(['STAY', z('L', h), z('R', h)]);
      if (res === 'miss') target = (h === 'T' || d === 'C' ? 'OVER' : 'W') + d; k = { dir: d, h: pan ? 'M' : h, pan, result: res, target, dive, hold: res === 'save' && R() < 0.4, foot: pick(['L', 'R']) };
    }
    const a = performance.now(), p = KICKS.fromKick(k, { spot: k.spot, blow: pick([0, 0, 0, -1, 1]) }), ms = performance.now() - a, key = (fk ? k.shot + (k.near ? ' near' : k.dir === 'C' ? ' mid' : ' far') : pan(k)) + ':' + k.result + (k.hold ? '+hold' : '');
    const o = out[key] || (out[key] = [0, 0, 0]); o[0]++; o[2] = Math.max(o[2], p.tries); n++; worst = Math.max(worst, Math.round(ms)); if (!p.ok) { bad++; o[1]++; if (fails.length < 5) fails.push(JSON.stringify(k) + ' -> ' + p.res); } if (n % 40 === 0) await new Promise((r) => setTimeout(r));
  }
  function pan(k) { return k.pan ? 'panenka' : 'pen'; }
  for (const k in out) if (!out[k][1] && out[k][2] < 15) delete out[k];
  return { n, bad, worst, hard: out, fails };
})()
