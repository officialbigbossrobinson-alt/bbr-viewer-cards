// v60, on a real Windows PC (the helper-test workflow): the helper without pretending. A build machine's screen takes no orders, so that has to be said kindly; the black window has to work.
const { spawn, execFileSync } = require('child_process'), fs = require('fs'), path = require('path'), os = require('os'), T = '/api/timed';
const { B, get, post, sleep, ok, until, done } = require('./lib'); const P = +new URL(B).port + 2, W = fs.mkdtempSync(path.join(os.tmpdir(), 'bbrw-')), exe = path.join(W, 'BBR-Monitor-Helper.exe'), M = async () => (await get(T)).monitor;
// a small picture of the screen, in the log
const shot = (n) => { if (!process.env.SHOT) return; const f = path.join(W, n + '.jpg'); execFileSync('powershell', ['-NoProfile', '-Command', `Add-Type -AssemblyName System.Windows.Forms,System.Drawing; $b=[System.Windows.Forms.SystemInformation]::VirtualScreen; $i=New-Object System.Drawing.Bitmap $b.Width,$b.Height; [System.Drawing.Graphics]::FromImage($i).CopyFromScreen($b.X,$b.Y,0,0,$i.Size); $i.Save('${f}', [System.Drawing.Imaging.ImageFormat]::Jpeg)`]); console.log('SHOT ' + n + ' ' + fs.readFileSync(f).toString('base64')); };
(async () => {
  await post(T, { monitor: { where: 'far' } }); const m = (await post(T, { helper: 'setup' })).monitor; await sleep(300); fs.writeFileSync(exe, Buffer.from(await (await fetch(`http://127.0.0.1:${P}/get?code=${m.helper.code}`)).arrayBuffer()));
  execFileSync(exe, ['--list', path.join(W, 'l.json')]); const L = JSON.parse(fs.readFileSync(path.join(W, 'l.json'), 'utf8')); ok(L.length > 0 && L[0].w > 0, 'Windows: reads the monitors', L);
  const c = spawn(exe, [], { env: Object.assign({}, process.env, { BBR_HELPER_HOME: path.join(W, 'h') }), stdio: 'ignore' }); ok(await until(async () => (await M()).helper.up, 20000), 'Windows: connects by itself'); ok(/BBR Monitor Helper/.test(execFileSync('reg', ['query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run']).toString()), 'Windows: starts with Windows');
  const d = await post(T, { action: 'mon-list' }); ok(d.monitors && d.monitors.length === L.length, 'Windows: lists them for the streaming PC'); await post(T, { monitor: { id: d.monitors[0].id, name: 'x', how: 'cover' } }); await post(T, { action: 'mon-test' }); ok(await until(async () => (await M()).is === 'off', 6000), 'Windows: black window up'); await sleep(1500);
  shot('COVER');
  ok(await until(async () => (await M()).is === 'on', 9000), 'Windows: and gone by itself'); await sleep(600);
  shot('WINDOW');
  for (const how of ['off', 'dark']) { await post(T, { monitor: { how } }); await post(T, { action: 'mon-test' }); await sleep(4000); const x = await M(); ok(x.is === 'on' ? /DDC\/CI/.test(x.err) : x.is === 'off', 'Windows: ' + how + ' works or says why not', x.is + ' ' + x.err); await post(T, { action: 'mon-back' }); await sleep(1500); }
  c.kill(); done();
})().catch((e) => { console.log('FAIL Error', e); process.exit(1); });
