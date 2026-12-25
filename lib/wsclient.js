// v52: a page's live link over WebSocket. OBS lets all of its browser sources together hold only 6 normal connections to one
// address, and every BBR page used to keep one for good: with 7 pages open, the rest waited forever (credits not rolling, pages blank).
// WebSockets don't count towards that limit. A client looks like the old event stream to the rest of the app: write('data: ...\n\n').
const crypto = require('crypto');
const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
function frame(op, buf) {
  const n = buf.length; let h;
  if (n < 126) h = Buffer.from([0x80 | op, n]);
  else if (n < 65536) { h = Buffer.alloc(4); h[0] = 0x80 | op; h[1] = 126; h.writeUInt16BE(n, 2); }
  else { h = Buffer.alloc(10); h[0] = 0x80 | op; h[1] = 127; h.writeBigUInt64BE(BigInt(n), 2); }
  return Buffer.concat([h, buf]);
}
function accept(req, socket, head, onClose) {
  const key = req.headers['sec-websocket-key'], origin = req.headers.origin;
  let same = !origin; try { same = same || new URL(origin).host === req.headers.host; } catch (e) { same = false; }
  if (!key || !same || !/websocket/i.test(req.headers.upgrade || '')) { socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n'); return null; }
  socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + crypto.createHash('sha1').update(key + GUID).digest('base64') + '\r\n\r\n');
  socket.setNoDelay(true); socket.setTimeout(0); socket.setKeepAlive(true, 30000);
  let open = true, buf = Buffer.alloc(0);
  const raw = (op, b) => { if (open && socket.writable) socket.write(frame(op, b)); };
  const done = () => { if (!open) return; open = false; onClose(); try { socket.destroy(); } catch (e) { /* gone */ } };
  const c = { ws: true, bbrPage: 'other', close: done, write(s) {
    for (const part of String(s).split('\n\n')) { if (part.startsWith('data: ')) raw(1, Buffer.from(part.slice(6))); else if (part.startsWith(':')) raw(9, Buffer.alloc(0)); }
    return true;
  } };
  const read = (d) => {   // pages never send anything but close / pong
    buf = buf.length ? Buffer.concat([buf, d]) : d;
    if (buf.length > 65536) return done();
    while (buf.length >= 2) {
      const op = buf[0] & 15; let n = buf[1] & 127, o = 2;
      if (n === 126) { if (buf.length < 4) return; n = buf.readUInt16BE(2); o = 4; } else if (n === 127) return done();
      const m = buf[1] & 128 ? 4 : 0; if (buf.length < o + m + n) return;
      const body = Buffer.from(buf.subarray(o + m, o + m + n)); if (m) for (let i = 0; i < n; i++) body[i] ^= buf[o + (i & 3)];
      buf = buf.subarray(o + m + n);
      if (op === 8) { raw(8, body.subarray(0, 2)); return done(); }
      if (op === 9) raw(10, body);
    }
  };
  socket.on('data', read); socket.on('close', done); socket.on('error', done); socket.on('end', done);
  if (head && head.length) read(head);
  return c;
}
module.exports = { accept };
