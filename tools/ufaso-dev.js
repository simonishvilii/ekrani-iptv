/*
 * UFASOFILMEBI webOS app on a computer: serves ufaso/app on http://localhost:8931.
 * The app talks to ufasofilmebi.net directly (the server sends CORS headers), so no proxy is needed.
 *   node tools/ufaso-dev.js
 */
'use strict';
var http = require('http');
var fs = require('fs');
var path = require('path');
var urlLib = require('url');

var PORT = +process.argv[2] || 8931;
var ROOT = path.join(__dirname, '..', 'ufaso', 'app');
var TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.ttf': 'font/ttf', '.json': 'application/json' };

http.createServer(function (req, res) {
  var p = decodeURIComponent(urlLib.parse(req.url).pathname);
  if (p === '/') p = '/index.html';
  var f = path.normalize(path.join(ROOT, p));
  if (f.indexOf(ROOT) !== 0) { res.writeHead(403); return res.end(); }
  fs.readFile(f, function (e, data) {
    if (e) { res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(data);
  });
}).listen(PORT, '127.0.0.1', function () { console.log('ufaso: http://localhost:' + PORT + '/'); });
