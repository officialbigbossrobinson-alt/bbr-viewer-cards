// v62 The back page: a newspaper page written from a real match (lib/eaclubs.js). Everything on it comes from EA's stats:
// the words are picked by rules here, no AI. public/clubshow.js draws it (overlay and dashboard) and sends the picture back.
// Data: data/backpage.json and the pictures in data/backpages/.
const fs = require('fs'), path = require('path');
const DEF = { on: true, screen: true, discord: 'every', ticker: true, secs: 15, name: 'THE DAILY BOSS', photos: { win: 'auto', draw: 'auto', loss: 'auto' } };
const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const word = (n) => WORDS[n] || String(n), cap = (s) => s.charAt(0).toUpperCase() + s.slice(1), many = (n, w) => word(n) + ' ' + w + (n === 1 ? '' : 's');
const RES = ['win', 'draw', 'loss'];
const PHOTOS = {
  win: [['boss-celebrate', 'All smiles: the Boss at full time'], ['boss-grin', 'Happy with that: the Boss at full time'], ['boss-laugh', 'Having a laugh: the Boss at full time']],
  draw: [['boss-headwrap', 'A point is a point: the Boss at full time'], ['boss-pirate', 'Could have been worse: the Boss at full time']],
  loss: [['boss-gutted', 'Gutted: the Boss at full time']]
};
const list = (L) => L.map(([n, c]) => n + (c > 1 ? ' ' + c : '')).join(', ');

class BackPage {
  // o: dir, file, cfg, saveCfg, photo(id) -> url or null
  constructor(o) { Object.assign(this, o); this.d = { pages: [], used: [] }; try { Object.assign(this.d, JSON.parse(fs.readFileSync(this.file, 'utf8'))); } catch (e) { /* first time */ } }
  save() { try { const t = this.file + '.tmp'; fs.writeFileSync(t, JSON.stringify(this.d)); fs.renameSync(t, this.file); } catch (e) { console.error('[backpage] save ' + e.message); } }
  S() { const c = Object.assign({}, DEF, this.cfg().backPage || {}); c.photos = Object.assign({}, DEF.photos, c.photos); c.secs = Math.max(6, Math.min(40, Math.round(+c.secs) || DEF.secs)); return c; }
  set(n) {
    const c = Object.assign({}, this.cfg().backPage || {}); for (const k of ['on', 'screen', 'ticker']) if (typeof n[k] === 'boolean') c[k] = n[k];
    if (['every', 'wins', 'off'].includes(n.discord)) c.discord = n.discord; if (n.secs != null && n.secs !== '' && isFinite(n.secs)) c.secs = +n.secs;
    if (typeof n.name === 'string') c.name = n.name.replace(/\s+/g, ' ').trim().slice(0, 26) || DEF.name;
    if (n.photos && typeof n.photos === 'object') { c.photos = Object.assign({}, c.photos); for (const k of RES) if (typeof n.photos[k] === 'string') c.photos[k] = n.photos[k].slice(0, 40); }
    this.cfg().backPage = c; this.saveCfg();
  }
  last() { return this.d.pages.find((p) => !p.test) || null; }   // made-up pages never go to chat
  get(id) { return this.d.pages.find((p) => p.id === id) || null; }
  // the first one that hasn't been used lately
  fresh(L) { const U = this.d.used, x = L.find((h) => !U.includes(h)) || L.slice().sort((a, b) => U.lastIndexOf(a) - U.lastIndexOf(b))[0]; U.push(x); while (U.length > 25) U.shift(); return x; }

  // m: the match. x: { club, name(p) -> name to print, table, recent (newest first, this match included), season, leader (fantasy) }
  make(m, x, test) {
    const P = m.players.map((p) => Object.assign({}, p, { who: x.name(p) })), val = (p) => p.g * 3 + p.a * 2 + (p.mom ? 2 : 0) + p.r / 10, hero = P.slice().sort((a, b) => val(b) - val(a))[0] || null;
    const gap = m.us - m.them, H = hero ? hero.who.toUpperCase() : '', star = hero && m.res === 0, L = [];
    if (m.res === 0) {
      if (m.dnf) L.push('THEY\'VE GONE HOME', 'RAGE QUIT', 'HAD ENOUGH');
      else if (star && hero.g >= 4) L.push(H + ' HITS ' + word(hero.g).toUpperCase(), word(hero.g).toUpperCase() + '-GOAL ' + H, H + ' RUNS RIOT');
      else if (star && hero.g === 3) L.push('HAT-TRICK ' + H, H + ' TAKES THE MATCH BALL', 'THREE-GOAL ' + H);
      else if (gap >= 4) L.push('NO MERCY', 'DEMOLITION JOB', 'RUN RAGGED', 'TOO EASY');
      else if (star && hero.g === 2) L.push(H + ' ON FIRE', H + ' AT THE DOUBLE', 'TWO GOOD ' + H, H + ' DOES IT AGAIN');
      else if (gap === 1) L.push('JOB DONE', 'JUST ENOUGH', 'OVER THE LINE', 'NERVES OF STEEL');
      else if (m.them === 0) L.push('SHUT OUT', 'NOTHING GETS PAST US', 'LOCKED UP');
      else L.push(...(/dog/i.test(x.club) ? ['TOP DOGS', 'DOGS HAVE THEIR DAY'] : []), 'GET IN', 'BOSSED IT', 'JUST LIKE THAT');
    } else if (m.res === 1) L.push(...(m.us ? ['HONOURS EVEN', 'ALL SQUARE', 'CAN\'T SPLIT THEM', 'SHARE THE SPOILS'] : ['NIL NIL SNOOZE', 'GOAL DROUGHT', 'WHERE ARE THE GOALS?']));
    else if (m.dnf) L.push('GAME OVER EARLY', 'LIGHTS OUT'); else if (gap <= -3) L.push('ONE TO FORGET', 'OUCH', 'SAY NOTHING', 'BACK TO TRAINING'); else L.push('SO CLOSE', 'FINE MARGINS', 'NOT OUR NIGHT', 'GUTTED');
    const sc = m.us + '\u2013' + m.them, did = hero ? [hero.g ? many(hero.g, 'goal') : '', hero.a ? many(hero.a, 'assist') : '', hero.mom ? 'man of the match' : ''].filter(Boolean) : [];
    const verb = m.res === 0 ? (gap >= 4 ? 'thrash' : gap === 1 ? 'edge past' : 'beat') : m.res === 1 ? 'draw with' : gap <= -4 ? 'are thrashed by' : 'lose to', line = x.club + ' ' + verb + ' ' + m.opp + ' ' + (m.res === 2 ? m.them + '\u2013' + m.us : sc);
    const sub = did.length && (hero.g || hero.a) ? cap(did.length > 1 ? did.slice(0, -1).join(', ') + ' and ' + did[did.length - 1] : did[0]) + ' for ' + hero.who + ' as ' + line : line;
    const used = did.length && (hero.g || hero.a) ? hero.id : null;   // already in the line under the headline
    const r = RES[m.res], own = x.photo !== undefined ? x.photo : this.photo(this.S().photos[r]), ph = PHOTOS[r][[...String(m.id)].reduce((a, c) => a + c.charCodeAt(0), 0) % PHOTOS[r].length];
    const mom = P.find((p) => p.mom), page = { id: (test ? 't' : 'p') + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), match: m.id, at: m.ts || Date.now(), paper: this.S().name, res: m.res, head: this.fresh(L), sub, photo: own || '/bsn/images/' + ph[0] + '.jpg', caption: own ? 'The Boss at full time' : ph[1],
      score: x.club + ' ' + m.us + ', ' + m.opp + ' ' + m.them, facts: [], stories: this.stories(m, P, x, used), pic: null, url: null, test: !!test };
    const g = P.filter((p) => p.g).sort((a, b) => b.g - a.g), a = P.filter((p) => p.a).sort((b, c) => c.a - b.a);
    page.facts.push('Goals: ' + (g.length ? list(g.map((p) => [p.who, p.g])) : 'none')); if (a.length) page.facts.push('Assists: ' + list(a.map((p) => [p.who, p.a])));
    if (mom) page.facts.push('Man of the match: ' + mom.who + (mom.r ? ', ' + mom.r.toFixed(1) : '')); else { const b = P.filter((p) => p.r).sort((p, q) => q.r - p.r)[0]; if (b) page.facts.push('Best rating: ' + b.who + ', ' + b.r.toFixed(1)); }
    this.d.pages.unshift(page); for (const old of this.d.pages.splice(20)) if (old.pic) fs.unlink(path.join(this.dir, old.pic), () => {});
    this.save(); return page;
  }
  stories(m, P, x, used) {
    const S = [], add = (p, h, t) => { if (S.length < 3 && !(p && (p.id === used || S.some((s) => s.p === p.id)))) S.push({ p: p ? p.id : null, h, t }); }, row = (p) => x.table.find((r) => r.name === p.n) || {};
    for (const p of P.filter((q) => q.rc)) add(p, p.who + ' sees red', p.yc >= 2 ? 'Two yellows and an early bath for ' + p.who + '.' : 'Straight down the tunnel. ' + p.who + ' was sent off.');
    for (const p of P.filter((q) => q.pen)) { const n = row(p).pen || p.pen; add(p, p.who + (n > p.pen ? ' at it again' : ' gives ' + word(p.pen) + ' away'), (p.pen > 1 ? cap(word(p.pen)) + ' penalties given away in one match.' : n > p.pen ? 'Another match, another penalty given away.' : 'A penalty given away by ' + p.who + '.') + (n > p.pen ? ' That makes ' + word(n) + ' so far.' : '')); }
    for (const p of P.filter((q) => q.g >= 2).sort((a, b) => b.g - a.g)) add(p, p.who + (p.g > 2 ? ' takes the match ball' : ' bags a brace'), cap(many(p.g, 'goal')) + (p.a ? ' and ' + many(p.a, 'assist') : '') + (p.r ? ', and a ' + p.r.toFixed(1) + ' rating.' : '.'));
    const topA = x.table.slice().sort((a, b) => b.a - a.a)[0];
    for (const p of P.filter((q) => q.a >= 2).sort((a, b) => b.a - a.a)) add(p, p.who + ' pulls the strings', cap(many(p.a, 'assist')) + (topA && topA.name === p.n ? ', and ' + p.who + ' is top of the club\u2019s assist chart.' : ' from ' + p.who + '.'));
    let run = 0; for (const q of x.recent) { if (q.res !== m.res) break; run++; } if (run >= 3) add(null, cap(word(run)) + ' in a row', m.res === 0 ? 'That\u2019s ' + word(run) + ' wins on the trot for ' + x.club + '.' : m.res === 1 ? cap(word(run)) + ' draws running. Somebody has to win one.' : cap(word(run)) + ' defeats running. Time for a team talk.');
    if (m.them === 0) { const b = P.filter((p) => /defender|goalkeeper/.test(p.pos)).sort((p, q) => q.r - p.r)[0]; add(b || null, 'Nothing gets through', 'A clean sheet' + (b ? ', with ' + b.who + ' holding it together at the back.' : ' for ' + x.club + '.')); }
    for (const p of P.filter((q) => q.mom)) add(p, p.who + ' takes the award', 'Man of the match' + (p.r ? ' with a ' + p.r.toFixed(1) + ' rating.' : '.'));
    if (x.leader) add(null, x.leader.name + ' leads the way', 'Top of chat\u2019s fantasy league with ' + x.leader.pts + ' points this week.');
    for (const p of P.filter((q) => q.g === 1)) add(p, p.who + ' on the scoresheet', 'One goal' + (p.a ? ' and ' + many(p.a, 'assist') : '') + ' for ' + p.who + '.');
    for (const p of P.filter((q) => q.r >= 7.5).sort((a, b) => b.r - a.r)) add(p, 'Good day for ' + p.who, 'Rated ' + p.r.toFixed(1) + ' by EA.');
    if (x.season) add(null, 'How the season looks', cap(x.season.div ? 'division ' + x.season.div + ', ' : '') + x.season.pts + ' points: won ' + x.season.w + ', drawn ' + x.season.d + ', lost ' + x.season.l + '.');
    return S.map(({ h, t }) => ({ h: cap(h), t: cap(t) }));
  }
  // the overlay (or the dashboard) drew it: the first picture wins
  setPicture(id, data) {
    const p = this.get(String(id)); if (!p) return { error: 'No such page' }; if (p.pic) return { ok: true, had: true };
    const m = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(String(data || '')); const b = m ? Buffer.from(m[1], 'base64') : null;
    if (!b || b.length < 1000 || b.length > 8e6 || b.readUInt32BE(0) !== 0x89504e47) return { error: 'Not a picture' };
    try { fs.mkdirSync(this.dir, { recursive: true }); fs.writeFileSync(path.join(this.dir, p.id + '.png'), b); } catch (e) { return { error: 'Could not save the picture: ' + e.message }; }
    p.pic = p.id + '.png'; this.save(); return { ok: true };
  }
  picture(id) { const p = this.get(id); if (!p || !p.pic) return null; try { return fs.readFileSync(path.join(this.dir, p.pic)); } catch (e) { return null; } }
  // Discord's picture links stop working after about a day: the link says when (ex = hex seconds)
  link(p) { if (!p || !p.url) return ''; const m = /[?&]ex=([0-9a-f]+)/.exec(p.url); return !m || parseInt(m[1], 16) * 1000 > Date.now() + 60000 ? p.url : ''; }
  state() { return { settings: this.S(), pages: this.d.pages.slice(0, 12) }; }
}
module.exports = { BackPage, PHOTOS };
