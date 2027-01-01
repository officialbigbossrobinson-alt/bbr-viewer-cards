// v60: the cup puts your game and camera in the corner box, like every other battle (with a pretend OBS).
// bash tests/run.sh fresh, then: node tests/v60-cupcam.js
const http = require('http'), crypto = require('crypto');
const { post, sleep, ev, ok, until, sse, done } = require('./lib');
const PORT = 4466;
const mk = (x, y, w, h, s) => ({ positionX: x, positionY: y, scaleX: s, scaleY: s, rotation: 0, alignment: 5, boundsType: 'OBS_BOUNDS_NONE', sourceWidth: w, sourceHeight: h, cropLeft: 0, cropRight: 0, cropTop: 0, cropBottom: 0 });
const items = [
  { sceneItemId: 1, sceneItemIndex: 0, sourceName: 'Elgato 4K Game', inputKind: 'dshow_input', sceneItemEnabled: true, sceneItemTransform: mk(0, 0, 1920, 1080, 1) },
  { sceneItemId: 2, sceneItemIndex: 1, sourceName: 'Boss MX Brio Cam', inputKind: 'dshow_input', sceneItemEnabled: true, sceneItemTransform: mk(40, 700, 1920, 1080, 0.3) },
  { sceneItemId: 3, sceneItemIndex: 2, sourceName: 'BBR Cards', inputKind: 'browser_source', sceneItemEnabled: true, sceneItemTransform: mk(0, 0, 1920, 1080, 1) }];
const T = (id) => items.find((i) => i.sceneItemId === id).sceneItemTransform;
const view = (t) => Object.assign({}, t, { width: t.sourceWidth * t.scaleX, height: t.sourceHeight * t.scaleY });
const sockets = new Set();
function answer(type, d) {
  if (type === 'GetCurrentProgramScene') return { sceneName: 'Live' };
  if (type === 'GetVideoSettings') return { baseWidth: 1920, baseHeight: 1080 };
  if (type === 'GetSceneList') return { scenes: [{ sceneName: 'Live' }] };
  if (type === 'GetSceneItemList') return { sceneItems: items.map((i) => Object.assign({}, i, { sceneItemTransform: view(i.sceneItemTransform) })) };
  if (type === 'GetSceneItemTransform') return { sceneItemTransform: view(T(d.sceneItemId)) };
  if (type === 'SetSceneItemTransform') { Object.assign(T(d.sceneItemId), d.sceneItemTransform); return {}; }
  if (type === 'GetInputSettings') return { inputSettings: d.inputName === 'BBR Cards' ? { url: 'http://localhost:3000/overlay' } : {} };
  return {};
}
// just enough of a WebSocket server for OBS's protocol
const srv = http.createServer().on('upgrade', (q, s) => {
  s.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + crypto.createHash('sha1').update(q.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64') + '\r\n\r\n');
  sockets.add(s); s.on('close', () => sockets.delete(s)); s.on('error', () => {});
  const send = (o) => { const b = Buffer.from(JSON.stringify(o)), h = b.length < 126 ? Buffer.from([0x81, b.length]) : Buffer.from([0x81, 126, b.length >> 8, b.length & 255]); s.write(Buffer.concat([h, b])); };
  let buf = Buffer.alloc(0);
  s.on('data', (c) => {
    buf = Buffer.concat([buf, c]);
    for (;;) {
      if (buf.length < 6) return; let n = buf[1] & 127, o = 2; if (n === 126) { n = buf.readUInt16BE(2); o = 4; }
      if (buf.length < o + 4 + n) return;
      const op = buf[0] & 15, k = buf.subarray(o, o + 4), p = Buffer.from(buf.subarray(o + 4, o + 4 + n)).map((x, i) => x ^ k[i % 4]); buf = buf.subarray(o + 4 + n);
      if (op === 8) return s.end(); if (op !== 1) continue;
      const m = JSON.parse(p.toString());
      if (m.op === 1) send({ op: 2, d: { negotiatedRpcVersion: 1 } });
      else if (m.op === 6) send({ op: 7, d: { requestType: m.d.requestType, requestId: m.d.requestId, requestStatus: { result: true, code: 100 }, responseData: answer(m.d.requestType, m.d.requestData) } });
    }
  });
  send({ op: 0, d: { obsWebSocketVersion: '5.5.0', rpcVersion: 1 } });
});
const near = (a, b) => Math.abs(a - b) < 1;
const home = () => near(T(1).scaleX, 1) && near(T(2).positionX, 40) && near(T(2).positionY, 700) && Math.abs(T(2).scaleX - 0.3) < 0.001;
// fully inside the corner box, at a third of the size
const boxed = (B) => { const t = T(2); return Math.abs(t.scaleX - 0.3 * 0.33) < 0.001 && t.positionX >= B.x - 1 && t.positionX + 1920 * t.scaleX <= B.x + B.w + 1 && t.positionY >= B.y - 1 && t.positionY + 1080 * t.scaleY <= B.y + B.h + 1; };
const tie = () => ev("penPreview({})"), stop = () => ev("battle.cancel ? battle.cancel() : battle.reset()");

(async () => {
  await new Promise((r) => srv.listen(PORT, '127.0.0.1', r));
  await ev(`cfg.obs = Object.assign({}, cfg.obs, { on: true, url: 'ws://127.0.0.1:${PORT}', corner: 'tr', size: 33 }); obs.connect()`);
  const S = sse(); await sleep(300);
  const B = await ev('obs.boxRect()'), last = () => S.buf.filter((x) => x.type === 'screen').pop();
  ok(await ev('obs.ready'), 'linked to the pretend OBS'); ok(home(), 'the camera starts in its own spot');

  // a real cup tie
  const r = await post('/api/cup', { action: 'test', n: 4 }); ok(!r.error, 'a test cup starts', r.error || r.msg);
  const on = await until(() => ev("battle.fx && battle.fx.cup && battle.phase !== 'idle'"), 60000, 300); ok(on, 'a cup tie is on');
  ok(await until(() => boxed(B), 4000), 'the camera shrinks into the top right box', T(2));
  ok(await until(() => near(T(1).positionX, B.x) && Math.abs(T(1).scaleX - 0.33) < 0.001, 2000), 'the game fills the same box', T(1));   // the move may still be on its last frame
  ok(near(T(3).scaleX, 1), 'the BBR overlay stays full size'); ok(last() && last().show, 'the battle screen is drawn round the box');
  await ev('cup.cancel()').catch(() => {}); await stop(); ok(await until(home, 6000), 'everything goes back after the tie', T(2));

  // the next game starts while the scene is still moving back
  await tie(); await until(() => boxed(B), 4000); await stop(); await until(() => ev('obs.busy'), 3000, 20); await tie();
  ok(await until(() => boxed(B), 6000), 'a tie that starts straight after another still gets the box', T(2));
  await sleep(1200); ok(boxed(B), 'and keeps it');

  // OBS drops out mid-game
  for (const s of sockets) s.destroy();
  ok(await until(() => ev('obs.ready'), 12000, 300), 'OBS reconnects'); await sleep(2500); ok(boxed(B), 'the camera is still in the box after OBS reconnects', T(2));
  await stop(); ok(await until(home, 6000), 'and goes back to exactly where it was', T(2));

  // no OBS: never a backdrop with a hole that shows a zoomed-in slice of the scene
  await ev("cfg.obs.url = 'ws://127.0.0.1:1'; obs.connect()"); await tie(); await sleep(1500);
  ok(last() && !last().show, 'if the scene can\'t be moved, the battle screen leaves your picture alone'); await stop();
  S.stop(); srv.close(); done();
})().catch((e) => { console.error(e); process.exit(1); });
