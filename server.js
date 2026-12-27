// A small static server for trying the app on your own computer: node server.js [port]
// It needs nothing but Node, and answers only this computer.
const http = require('http'), fs = require('fs'), path = require('path');

const PORT = Number(process.argv[2]) || 5500;
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.wasm': 'application/wasm',
  '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.woff2': 'font/woff2',
};

function find(address) {
  try {
    const asked = decodeURIComponent(new URL(address, 'http://localhost').pathname);
    const file = path.join(__dirname, asked.endsWith('/') ? `${asked}index.html` : asked);
    if (!file.startsWith(__dirname + path.sep)) return null;
    const stat = fs.statSync(file);
    return stat.isFile() ? { file, size: stat.size } : null;
  } catch { return null; }
}

http.createServer((request, response) => {
  const found = find(request.url);
  if (!found) return response.writeHead(404).end('Not found');
  const { file, size } = found, headers = { 'Content-Type': TYPES[path.extname(file)] ?? 'application/octet-stream', 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-cache' };
  // Safari plays a sound only from a server that can send a part of a file.
  const part = /^bytes=(\d+)-(\d*)$/.exec(request.headers.range ?? '');
  const start = part ? Number(part[1]) : 0, end = part?.[2] ? Math.min(Number(part[2]), size - 1) : size - 1;
  if (part && start > end) return response.writeHead(416, { 'Content-Range': `bytes */${size}` }).end();
  if (part) headers['Content-Range'] = `bytes ${start}-${end}/${size}`;
  response.writeHead(part ? 206 : 200, { ...headers, 'Content-Length': end - start + 1 });
  if (request.method === 'HEAD') return response.end();
  fs.createReadStream(file, { start, end }).pipe(response);
}).listen(PORT, '127.0.0.1', () => console.log(`RealTimeFace: http://localhost:${PORT}`));
