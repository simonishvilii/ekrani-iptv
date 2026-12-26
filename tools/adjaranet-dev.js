/*
 * Adjaranet on a computer: serves adjaranet/app on http://localhost:8941 and makes the catalogue
 * requests (/proxy?url=...) the way the TV service does.   node tools/adjaranet-dev.js
 */
'use strict';
const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');

const hlsproxy = require('../adjaranet/service/hlsproxy');   // /p/... : streams with the adjaranet Referer

const PORT = +process.argv[2] || 8941;
const ROOT = path.join(__dirname, '..', 'adjaranet', 'app');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.woff2': 'font/woff2', '.json': 'application/json' };
const ALLOWED = /^https:\/\/([a-z0-9-]+\.)*vdflow\.space\//i;

http.createServer((req, res) => {
  if (hlsproxy.handle(req, res)) return;
  const q = new URL(req.url, 'http://localhost');
  if (q.pathname === '/proxy') {
    const target = q.searchParams.get('url') || '';
    if (!ALLOWED.test(target)) { res.writeHead(403); return res.end('host not allowed'); }
    return https.get(target, { headers: { 'User-Agent': 'AdjaranetWebOS/dev', Accept: 'application/json' } }, (r) => {
      res.writeHead(r.statusCode, { 'Content-Type': r.headers['content-type'] || 'text/plain', 'Cache-Control': 'no-store' });
      r.pipe(res);
    }).on('error', (e) => { res.writeHead(502); res.end(String(e.message)); });
  }
  const f = path.normalize(path.join(ROOT, q.pathname === '/' ? '/index.html' : decodeURIComponent(q.pathname)));
  if (!f.startsWith(ROOT + path.sep)) { res.writeHead(403); return res.end(); }
  fs.readFile(f, (e, data) => {
    if (e) { res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(data);
  });
}).listen(PORT, '127.0.0.1', () => console.log('adjaranet: http://localhost:' + PORT + '/'));
