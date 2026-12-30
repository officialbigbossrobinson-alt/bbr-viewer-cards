// v59 The gaming monitor goes off for a while and comes back by itself (tools/monitor.ps1 does the work on Windows).
// The script keeps its own clock, so the monitor comes back on time even if this app closes. cfg.monitor = { id, name, how }
const fs = require('fs'), path = require('path'), cp = require('child_process');
const HOW = { off: 'Turn it off (standby)', dark: 'Make it dark (brightness and contrast to 0)', cover: 'Cover it with a black window' };
class Monitor {
  constructor(o) {   // cfg(), saveCfg(), dir, script, feed(text, colour)
    Object.assign(this, o); this.stopF = path.join(this.dir, 'monitor.stop'); this.stateF = path.join(this.dir, 'monitor.json'); this.job = 0; this.is = 'on'; this.err = '';
  }
  S() { const c = this.cfg().monitor || {}; return { id: String(c.id || ''), name: String(c.name || ''), how: HOW[c.how] ? c.how : 'off' }; }
  set(n) { const c = Object.assign({}, this.S()); if (typeof n.id === 'string') c.id = n.id.slice(0, 300); if (typeof n.name === 'string') c.name = n.name.slice(0, 80); if (HOW[n.how]) c.how = n.how; this.cfg().monitor = c; this.saveCfg(); return c; }
  ready() { return !!this.S().id; }
  can() { return !!this.fake || process.platform === 'win32'; }
  // runs the script; line(o) for each answer
  run(args, line, end) {
    if (this.fake) return this.fake(args, line, end);
    if (!this.can()) { line({ ok: false, error: 'This only works on Windows' }); return end && end(); }
    let buf = '', c; try { c = cp.spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', this.script, ...args], { windowsHide: true, detached: true, stdio: ['ignore', 'pipe', 'ignore'] }); } catch (e) { line({ ok: false, error: e.message }); return end && end(); }
    c.on('error', (e) => { line({ ok: false, error: e.message }); }); c.stdout.on('error', () => {});
    c.stdout.on('data', (d) => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const s = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (s[0] === '{') { try { line(JSON.parse(s)); } catch (e) { /* not ours */ } } } });
    c.on('close', () => end && end()); c.unref(); if (c.stdout.unref) c.stdout.unref(); return c;
  }
  list() {
    return new Promise((ok) => { let got = null; const t = setTimeout(() => ok({ error: 'Windows took too long to answer. Try again.' }), 25000);
      this.run(['-Action', 'list'], (o) => { got = o; }, () => { clearTimeout(t); ok(got && got.ok ? { list: [].concat(got.list || []) } : { error: (got && got.error) || 'Couldn\'t read the monitors' }); }); });
  }
  off(secs) {
    const S = this.S(); if (!S.id) return { error: 'Choose your gaming monitor first' }; if (!this.can()) return { error: 'This only works on Windows' };
    secs = Math.max(1, Math.min(3600, secs)); const job = ++this.job, stop = this.stopF + '.' + job; try { fs.unlinkSync(stop); } catch (e) { /* not there */ } this.stop = stop; this.is = 'going'; this.err = '';
    this.run(['-Action', 'off', '-Id', S.id, '-How', S.how, '-Until', String(Date.now() + Math.round(secs * 1000)), '-Stop', stop, '-State', this.stateF], (o) => {
      if (job !== this.job) return; if (o.at === 'off') this.is = o.ok ? 'off' : 'on'; if (o.at === 'back') this.is = o.ok ? 'on' : 'stuck';
      if (!o.ok) { this.err = o.error || 'The monitor didn\'t come back by itself. Press Bring it back now, or its power button.'; if (this.feed) this.feed('Monitor: ' + this.err, '#ff6b7d'); }
    }, () => { try { fs.unlinkSync(stop); } catch (e) { /* not there */ } if (job === this.job && this.is !== 'stuck') this.is = 'on'; });
    return { ok: true };
  }
  // more or less time on the one that's running
  until(ms) { if (!this.stop || this.is === 'on') return { error: 'Not off' }; try { fs.writeFileSync(this.stop, String(Math.round(ms))); } catch (e) { return { error: e.message }; } return { ok: true }; }
  // early: the running script sees the file within a moment and brings it back
  on() { if (this.is === 'on' || !this.stop) return { ok: true }; try { fs.writeFileSync(this.stop, '1'); } catch (e) { return { error: e.message }; } return { ok: true }; }
  // the big red button, and after a power cut: put it back whatever we think is going on
  rescue() {
    this.on(); const S = this.S(); let s = null; try { s = JSON.parse(fs.readFileSync(this.stateF, 'utf8')); } catch (e) { /* nothing left over */ }
    const id = (s && s.id) || S.id, how = (s && s.how) || (S.how === 'cover' ? 'cover' : S.how); if (!id) return { error: 'Choose your gaming monitor first' };
    setTimeout(() => this.run(['-Action', 'on', '-Id', id, '-How', how, '-State', this.stateF], (o) => { this.is = o.ok ? 'on' : 'stuck'; this.err = o.ok ? '' : 'It didn\'t answer. Use the monitor\'s own power button.'; }), 900);
    return { ok: true, msg: 'Bringing it back' };
  }
  leftover() { try { return fs.existsSync(this.stateF) && fs.statSync(this.stateF).mtimeMs < Date.now() - 3700000; } catch (e) { return false; } }
  state() { return Object.assign(this.S(), { can: this.can(), is: this.is, err: this.err, hows: HOW }); }
}
module.exports = { Monitor, HOW };
