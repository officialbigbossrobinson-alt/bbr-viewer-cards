// v51 Weather and pitches for every penalty shootout. One set of conditions is drawn per game, goes out with every shootout message,
// and (when "weather affects the kicks" is on) nudges the odds a little. Settings: cfg.penLook.
const WX = { clear: 'Clear', rain: 'Rain', storm: 'Thunderstorm', wind: 'Strong wind', snow: 'Snow' };
const PITCH = { stripes: 'Classic stripes', lawn: 'Cup final checks', deep: 'Deep green', rings: 'Rings', diamond: 'Diamond cut', summer: 'Summer green', dry: 'Sun-baked', worn: 'Worn goalmouth', muddy: 'Muddy pitch', frost: 'Frosty', astro: 'Astro turf, green', astroblue: 'Astro turf, blue', astrored: 'Astro turf, red', astropurple: 'Astro turf, purple' };
const ODDS = { clear: 34, rain: 20, storm: 8, wind: 18, snow: 20 };
const isAstro = (p) => /^astro/.test(p);
const txt = (x, n) => String(x == null ? '' : x).replace(/\s+/g, ' ').trim().slice(0, n);
function settings(c, links) {
  c = c || {}; const list = (a, all) => { const L = (Array.isArray(a) ? a : Object.keys(all)).filter((k) => all[k]); return L.length ? L : Object.keys(all); };
  const own = (Array.isArray(c.boards) ? c.boards : []).map((x) => txt(x, 34)).filter(Boolean).slice(0, 12);
  return { wx: list(c.wx, WX), pitch: list(c.pitch, PITCH), affects: c.affects !== false, ref: c.ref !== false, banners: c.banners !== false, crowd: ['calm', 'normal', 'loud'].includes(c.crowd) ? c.crowd : 'loud', sound: c.sound !== false,
    lightning: c.lightning !== false, versus: ['off', 'mix', 'always'].includes(c.versus) ? c.versus : 'off', boards: own, boardsNow: own.length ? own : links || [] };
}
function draw(S, force) {
  const r = Math.random, f = force || {}; let wx = WX[f.wx] ? f.wx : null;
  if (!wx) { const L = S.wx, t = L.reduce((a, k) => a + ODDS[k], 0); let x = r() * t; wx = L[L.length - 1]; for (const k of L) { x -= ODDS[k]; if (x < 0) { wx = k; break; } } }
  // snow and a frosty pitch go together, a baked pitch doesn't come with rain
  let P = S.pitch.filter((p) => !(p === 'dry' && /rain|storm|snow/.test(wx)) && !(p === 'frost' && /rain|storm/.test(wx))); if (!P.length) P = S.pitch;
  const pitch = PITCH[f.pitch] ? f.pitch : P[Math.floor(r() * P.length)];
  const blow = wx === 'wind' || wx === 'storm' ? (r() < 0.5 ? -1 : 1) : 0;   // which way it blows across the goal: -1 = to the shooter's left
  return { wx, pitch, blow, label: WX[wx], pitchLabel: PITCH[pitch], affects: S.affects };
}
// how the conditions change one kick. dir L / C / R, h T / M / B. miss = extra chance to miss (0-1), save = extra chance of a save, hold = how often a save is held
function effect(c, dir, h, pan) {
  const e = { miss: 0, save: 0, hold: 1 }; if (!c || !c.affects) return e;
  if (c.wx === 'rain' || c.wx === 'storm') { e.miss += 0.02; e.save -= 0.03; e.hold = 0.55; }   // greasy ball: harder to hit clean, harder to hold
  if (c.blow) { const d = dir === 'L' ? -1 : dir === 'R' ? 1 : 0; e.miss += d === c.blow ? 0.05 : d ? -0.01 : 0; if (h === 'T') e.miss += 0.02; if (pan) e.miss += 0.06; }   // blown wide on the side it blows to
  if (c.wx === 'snow') { e.miss += 0.02; if (h === 'B') e.save += 0.06; }   // snow slows a low shot
  if (c.pitch === 'muddy' || c.pitch === 'worn') { if (h === 'B') e.save += 0.04; e.miss += c.pitch === 'muddy' ? 0.02 : 0; }
  if (isAstro(c.pitch) && h === 'B') e.save -= 0.05;   // skids on
  return e;
}
module.exports = { WX, PITCH, settings, draw, effect };
