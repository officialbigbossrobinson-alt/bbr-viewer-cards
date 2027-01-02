// Free kicks: the same 1 v 1 match as the penalty shootout (lib/battle.js), but every round is a free kick from a new place, over a four-man wall.
// Chat picks a SHOT (!curl L, !dip R, !low L, !knuckle R) or, if the streamer prefers, a SPOT in the goal like a penalty (LT, RB...).
const SHOTS = {
  curl: { name: 'CURLER', word: 'curl', near: { wall: 0.25, save: 0.45, miss: 0.3 }, far: { wall: 0, save: 0.68, miss: 0.32 }, rows: ['T', 'T', 'M'], hold: 0.35 },
  dip: { name: 'DIPPER', word: 'dip', near: { wall: 0.15, save: 0.35, miss: 0.5 }, far: { wall: 0, save: 0.5, miss: 0.5 }, rows: ['T', 'M'], hold: 0.4 },
  low: { name: 'LOW DRIVE', word: 'low', near: { wall: 0.7, save: 0.22, miss: 0.08 }, far: { wall: 0, save: 0.82, miss: 0.18 }, rows: ['B'], hold: 0.5 },
  knuckle: { name: 'KNUCKLEBALL', word: 'knuckle', near: { wall: 0.1, save: 0.42, miss: 0.48 }, far: { wall: 0, save: 0.52, miss: 0.48 }, rows: ['M', 'T'], hold: 0.1 }
};
const WORDS = { curl: 'curl', curler: 'curl', curve: 'curl', bend: 'curl', whip: 'curl', dip: 'dip', dipper: 'dip', dipping: 'dip', top: 'dip', topspin: 'dip', low: 'low', under: 'low', ground: 'low', drive: 'low', knuckle: 'knuckle', knuckleball: 'knuckle', knuck: 'knuckle', wobble: 'knuckle' };
const SIDE = { l: 'L', left: 'L', r: 'R', right: 'R', c: 'C', centre: 'C', center: 'C', middle: 'C', mid: 'C', m: 'C' };

function settings(c) {
  c = c || {}; const k = Math.round(+c.kicks);
  return { pick: c.pick === 'spot' ? 'spot' : 'shot', auto: ['off', 'mix', 'always'].includes(c.auto) ? c.auto : 'off', kicks: k >= 3 && k <= 5 ? k : 5 };
}
// where the ball is: x = metres from the middle of the goal (minus = the shooter's left), z = metres from the goal line
function spot(rnd) { const x = (rnd() < 0.5 ? -1 : 1) * (3 + rnd() * 4.5), z = 19.5 + rnd() * 4.5; return { x: +x.toFixed(1), z: +z.toFixed(1), d: Math.round(Math.hypot(x, z)) }; }

// chat text -> { type, d } or null. "near" (no side typed) = over the wall
function parse(text, mode, parseShot) {
  const t = String(text || '').trim().toLowerCase().replace(/^!/, '').replace(/[!.?,*~+_-]+$/, '').trim();
  const w = t.split(/\s+/); if (!w[0] || w.length > 3) return null;
  let type = null, d = null;
  const stuck = /^(curl|dip|low|knuckle)(l|r|c)$/.exec(w[0]); if (stuck) { type = stuck[1]; d = SIDE[stuck[2]]; }
  if (mode !== 'spot' || stuck || (WORDS[w[0]] && !/^(low|top)$/.test(w[0]))) {
    for (const x0 of w) { const x = x0.replace(/\d+$/, ''); if (WORDS[x] && !type) type = WORDS[x]; else if (SIDE[x] && !d) d = SIDE[x]; else if (x && !(stuck && x0 === w[0])) return null; }
    if (type || d) return { type: type || 'curl', d: d || null };
    return null;
  }
  // like a penalty: the height picks the kind of shot
  const s = parseShot(text); if (!s || s.pan) return null;
  return { type: s.h === 'T' ? 'curl' : s.h === 'B' ? 'low' : 'dip', d: s.d };
}

// what happens. o: { shot: { type, d } | null, spot, last (their kick before), goalPct, repeat, ovr, nerves, sd, shield, onTargetSave, wx: { miss, save, hold }, rnd }
function resolve(o) {
  const rnd = o.rnd, wallSide = o.spot.x < 0 ? 'L' : 'R', picked = !!o.shot;
  const type = picked ? o.shot.type : 'curl', d = (picked && o.shot.d) || (picked ? wallSide : rnd() < 0.5 ? 'L' : 'R'), S = SHOTS[type];
  const near = d === wallSide, same = picked && o.last && o.last.type === type && o.last.dir === d, wx = o.wx || { miss: 0, save: 0, hold: 1 };
  const row = S.rows[Math.floor(rnd() * S.rows.length)], z = (c, r) => r + (c === 'C' ? 'M' : c), other = d === 'L' ? 'R' : 'L';
  let fail = Object.assign({}, d === 'C' ? { wall: 0, save: 0.85, miss: 0.15 } : near ? S.near : S.far);
  let g = o.goalPct / 100 * (d === 'C' ? 0.7 : 1) * (same ? 1 - o.repeat / 100 : 1) + (o.ovr - 60) * 0.0025 - o.nerves * 0.1 - (o.sd ? 0.05 : 0) - wx.miss - wx.save;
  if (same) fail.save *= 2;   // he has seen that one already
  fail.miss += Math.max(0, wx.miss) * 2; fail.save = Math.max(0.02, fail.save + wx.save * 2);
  g = Math.max(0.05, Math.min(0.92, g));
  const sum = fail.wall + fail.save + fail.miss; let pw = (1 - g) * fail.wall / sum, ps = (1 - g) * fail.save / sum;
  if (o.shield) { const left = g + ps; g = Math.max(0.05, g / left - o.onTargetSave / 100); pw = 0; ps = 1 - g; }
  let x = rnd(), result = x < g ? 'goal' : (x -= g) < pw ? 'block' : x - pw < ps ? 'save' : 'miss'; if (!picked) result = 'miss';
  let target = z(d, row), dive;
  const r2 = rnd();
  if (result === 'save') dive = d === 'C' ? 'STAY' : target;
  else if (result === 'block') dive = 'STAY';
  else if (result === 'goal') dive = r2 < 0.6 && d !== 'C' ? target : r2 < 0.8 ? 'STAY' : z(other, 'M');
  else dive = r2 < 0.6 && d !== 'C' ? z(d, 'M') : 'STAY';
  if (result === 'miss') { const over = type !== 'low' && rnd() < (type === 'dip' ? 0.7 : 0.5); target = d === 'C' ? 'OVER' : (over ? 'OVER' : 'W') + d; }
  return { type, dir: d, h: row, zone: z(d, row), near, same: !!same, result, target, dive, picked, hold: result === 'save' && rnd() < S.hold * (wx.hold == null ? 1 : wx.hold) };
}
module.exports = { SHOTS, settings, spot, parse, resolve };
