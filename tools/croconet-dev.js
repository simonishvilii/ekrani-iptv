/*
 * Croconet on a computer: serves croconet/app on http://localhost:8921 and proxies the
 * croconet.cam / TMDB requests (/proxy?url=...) that a desktop browser would block (no CORS).
 *   node tools/croconet-dev.js
 */
'use strict';
var http = require('http');
var https = require('https');
var fs = require('fs');
var path = require('path');
var urlLib = require('url');
var hlsproxy = require('../croconet/service/hlsproxy');   // /p/... : streams with the croconet Referer

var PORT = +process.argv[2] || 8921;
var ROOT = path.join(__dirname, '..', 'croconet', 'app');
var TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.png': 'image/png', '.ttf': 'font/ttf', '.json': 'application/json', '.mp4': 'video/mp4', '.webp': 'image/webp' };
var ALLOWED = /^https:\/\/([a-z0-9-]+\.)*(croconet\.cam|croco\.cam|themoviedb\.org)\//i;

function proxy(target, auth, res, hops) {
  var u = urlLib.parse(target);
  var headers = { 'User-Agent': 'CrocoTV/1.0', 'Accept': 'application/json, text/html;q=0.1, */*;q=0.05' };
  if (auth) headers.Authorization = auth;
  https.get({ hostname: u.hostname, path: u.path, headers: headers }, function (r) {
    if (r.statusCode >= 300 && r.statusCode < 400 && r.headers.location && hops < 4) {
      r.resume();
      return proxy(urlLib.resolve(target, r.headers.location), auth, res, hops + 1);
    }
    res.writeHead(r.statusCode, { 'Content-Type': r.headers['content-type'] || 'text/plain', 'Cache-Control': 'no-store' });
    r.pipe(res);
  }).on('error', function (e) { res.writeHead(502); res.end(String(e.message)); });
}

http.createServer(function (req, res) {
  if (hlsproxy.handle(req, res)) return;
  var q = urlLib.parse(req.url, true);
  if (q.pathname === '/proxy') {
    var target = String(q.query.url || '');
    if (!ALLOWED.test(target)) { res.writeHead(403); return res.end('host not allowed'); }
    return proxy(target, q.query.auth ? String(q.query.auth) : '', res, 0);
  }
  var p = decodeURIComponent(q.pathname);
  if (p === '/') p = '/index.html';
  var f = path.normalize(path.join(ROOT, p));
  if (f.indexOf(ROOT) !== 0) { res.writeHead(403); return res.end(); }
  fs.readFile(f, function (e, data) {
    if (e) { res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(data);
  });
}).listen(PORT, function () { console.log('croconet: http://localhost:' + PORT + '/'); });
