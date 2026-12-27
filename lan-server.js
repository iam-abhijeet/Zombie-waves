// Offline LAN play: serves the game and a minimal PeerJS-compatible signaling server. No npm install.
//   node lan-server.js [port]
const http = require('http'), fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto');
const PORT = +process.argv[2] || 8766, ROOT = __dirname;
const TYPES = {'.html':'text/html; charset=utf-8', '.js':'text/javascript; charset=utf-8', '.css':'text/css', '.jpg':'image/jpeg', '.png':'image/png'};
// sent instead of js/config.js, so the same files use this server here and the PeerJS cloud elsewhere
const CONFIG = `export const SIGNALING = {host:location.hostname, port:+location.port||80, path:'/', secure:false, config:{iceServers:[]}};\n`;

const server = http.createServer((req, res) => {
  const reply = (code, type, body) => { res.writeHead(code, {'Content-Type':type, 'Cache-Control':'no-store'}); res.end(body); };
  let p; try { p = decodeURIComponent(req.url.split('?')[0]); } catch { return reply(400, 'text/plain', 'bad url'); }
  if (p === '/peerjs/id') return reply(200, 'text/plain', crypto.randomUUID());
  if (p === '/js/config.js') return reply(200, TYPES['.js'], CONFIG);
  if (p.endsWith('/')) p += 'index.html';
  const file = path.join(ROOT, p);
  // only game files: nothing outside this folder, no dot folders such as .git
  if (!file.startsWith(ROOT + path.sep) || p.split(/[\\/]/).some(s => s.startsWith('.'))) return reply(404, 'text/plain', 'not found');
  fs.readFile(file, (err, data) => err ? reply(404, 'text/plain', 'not found') : reply(200, TYPES[path.extname(file)] || 'text/plain', data));
});

const peers = new Map();
function send(sock, msg) {
  const data = Buffer.from(JSON.stringify(msg)), n = data.length;
  const head = n < 126 ? Buffer.from([0x81, n]) : n < 65536 ? Buffer.from([0x81, 126, n >> 8, n & 255]) : null;
  if (head && sock.writable) sock.write(Buffer.concat([head, data]));
}
server.on('upgrade', (req, sock) => {
  const url = new URL(req.url, 'http://x'), id = url.searchParams.get('id'), key = req.headers['sec-websocket-key'];
  if (url.pathname !== '/peerjs' || !id || !key) return sock.destroy();
  const accept = crypto.createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  sock.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
  if (peers.has(id)) { send(sock, {type:'ID-TAKEN', payload:{msg:'ID is taken'}}); return sock.end(); }
  peers.set(id, sock); send(sock, {type:'OPEN'});
  let buf = Buffer.alloc(0);
  sock.on('data', chunk => {
    buf = Buffer.concat([buf, chunk]);
    while (buf.length >= 2) {
      const op = buf[0] & 15; let len = buf[1] & 127, at = 2;
      if (len === 126) { if (buf.length < 4) return; len = buf.readUInt16BE(2); at = 4; }
      if (len === 127 || !(buf[1] & 128)) return sock.destroy();   // too big, or not from a browser
      if (buf.length < at + 4 + len) return;
      const mask = buf.subarray(at, at + 4), data = Buffer.from(buf.subarray(at + 4, at + 4 + len));
      for (let i = 0; i < len; i++) data[i] ^= mask[i & 3];
      buf = buf.subarray(at + 4 + len);
      if (op === 8) return sock.end();
      if (op !== 1) continue;
      let m; try { m = JSON.parse(data); } catch { continue; }
      if (!['OFFER','ANSWER','CANDIDATE','LEAVE'].includes(m.type)) continue;
      const to = peers.get(m.dst);
      if (to) send(to, {...m, src:id}); else if (m.type !== 'LEAVE') send(sock, {type:'EXPIRE', src:m.dst, dst:id});
    }
  });
  sock.on('error', () => sock.destroy());
  sock.on('close', () => { if (peers.get(id) === sock) peers.delete(id); });
});

server.listen(PORT, '0.0.0.0', () => {
  const ips = Object.values(os.networkInterfaces()).flat().filter(i => i.family === 'IPv4' && !i.internal);
  console.log('Zombie Waves LAN server. Isi Wi-Fi ke devices par kholo:');
  for (const i of ips) console.log(`  http://${i.address}:${PORT}`);
  console.log(`  (is PC par: http://localhost:${PORT})   Band karne ke liye Ctrl+C`);
});
