/*
 * Croconet – local stream proxy (Node 12 on the TV, also used by tools/croconet-dev.js).
 *
 * The croco.cam storage serves the .m3u8 playlists to anyone, but the video segments only
 * with "Referer: https://croconet.cam/" (403 otherwise). The TV's video player cannot send
 * that header, so it plays http://127.0.0.1:<port>/p/<name>?u=<real url> instead: this server
 * fetches the real URL with the header, rewrites playlists so their entries come back here
 * too, and streams everything else (segments, keys, mp4) straight through.
 */
'use strict';

var http = require('http');
var https = require('https');
var urlLib = require('url');

var REFERER = 'https://croconet.cam/';
var ORIGIN = 'https://croconet.cam';
var UA = 'Mozilla/5.0 (Linux; Android 12) CrocoTV/1.46';
var ALLOWED = /(^|\.)(croco\.cam|croconet\.cam)$/i;

var agents = {
  'http:': new http.Agent({ keepAlive: true, maxSockets: 8 }),
  'https:': new https.Agent({ keepAlive: true, maxSockets: 8 })
};

/* the path the player asks for: keeps the real file name, so the extension says what it is */
function proxied(abs) {
  var name = (urlLib.parse(abs).pathname || '').split('/').pop() || 'file';
  return '/p/' + encodeURIComponent(name) + '?u=' + encodeURIComponent(abs);
}

function rewrite(text, base) {
  return text.split(/\r?\n/).map(function (line) {
    var t = line.trim();
    if (!t) return line;
    if (t.charAt(0) === '#') {
      return line.replace(/URI="([^"]+)"/g, function (m, uri) {
        return 'URI="' + proxied(urlLib.resolve(base, uri)) + '"';
      });
    }
    return proxied(urlLib.resolve(base, t));
  }).join('\n');
}

function upstream(url, range, hops, cb) {
  var u = urlLib.parse(url);
  var lib = u.protocol === 'http:' ? http : https;
  var headers = { 'User-Agent': UA, 'Referer': REFERER, 'Origin': ORIGIN, 'Accept': '*/*' };
  if (range) headers.Range = range;
  var req = lib.request({
    protocol: u.protocol, hostname: u.hostname, port: u.port, path: u.path, method: 'GET',
    headers: headers, agent: agents[u.protocol]
  }, function (res) {
    var loc = res.headers.location;
    if (res.statusCode >= 300 && res.statusCode < 400 && loc && hops < 5) {
      res.resume();
      var next = urlLib.resolve(url, loc);
      if (!ALLOWED.test(urlLib.parse(next).hostname || '')) return cb(new Error('redirect to another host'));
      return upstream(next, range, hops + 1, cb);
    }
    cb(null, res, url, req);
  });
  req.setTimeout(20000, function () { req.abort(); });
  req.on('error', function (e) { cb(e); });
  req.end();
  return req;
}

function typeFor(path, given) {
  if (/\.ts$/i.test(path)) return 'video/mp2t';
  if (/\.(mp4|m4s|m4v)$/i.test(path)) return 'video/mp4';
  if (/\.aac$/i.test(path)) return 'audio/aac';
  if (/\.vtt$/i.test(path)) return 'text/vtt';
  return given || 'application/octet-stream';
}

/* request handler: answers /p/...?u=... and returns false for anything else */
function handle(req, res) {
  var q = urlLib.parse(req.url, true);
  if (!q.pathname || q.pathname.indexOf('/p/') !== 0) return false;
  var target = String(q.query.u || '');
  var tu = urlLib.parse(target);
  if (!/^https?:$/.test(tu.protocol || '') || !ALLOWED.test(tu.hostname || '')) {
    res.writeHead(403, { 'Content-Type': 'text/plain' });
    res.end('host not allowed');
    return true;
  }

  var finished = false, upReq = null;
  res.on('finish', function () { finished = true; });
  res.on('close', function () { if (!finished && upReq) upReq.abort(); });

  // a playlist is always fetched whole (players ask for "Range: bytes=0-"), so it can be rewritten
  var listUrl = /\.m3u8?$/i.test(tu.pathname || '');
  upReq = upstream(target, listUrl ? null : req.headers.range, 0, function (err, ures, finalUrl, r) {
    if (r) upReq = r;
    if (err) {
      if (!res.headersSent) res.writeHead(502, { 'Content-Type': 'text/plain' });
      res.end(String(err.message || err));
      return;
    }
    var path = urlLib.parse(finalUrl).pathname || '';
    var isList = listUrl || /\.m3u8?$/i.test(path) || /mpegurl/i.test(ures.headers['content-type'] || '');
    if (isList && (ures.statusCode === 200 || ures.statusCode === 206)) {
      var chunks = [];
      ures.on('data', function (c) { chunks.push(c); });
      ures.on('error', function () { if (!res.headersSent) res.writeHead(502); res.end(); });
      ures.on('end', function () {
        var body = Buffer.from(rewrite(Buffer.concat(chunks).toString('utf8'), finalUrl), 'utf8');
        res.writeHead(200, {
          'Content-Type': 'application/vnd.apple.mpegurl',
          'Content-Length': body.length,
          'Cache-Control': 'no-cache',
          'Access-Control-Allow-Origin': '*'
        });
        res.end(body);
      });
      return;
    }
    var h = { 'Content-Type': typeFor(path, ures.headers['content-type']), 'Access-Control-Allow-Origin': '*' };
    ['content-length', 'content-range', 'accept-ranges', 'last-modified', 'etag', 'cache-control'].forEach(function (k) {
      if (ures.headers[k]) h[k] = ures.headers[k];
    });
    res.writeHead(ures.statusCode, h);
    ures.pipe(res);
  });
  return true;
}

var state = { server: null, port: 0, starting: null };

/* starts the server once on 127.0.0.1 (first free port from `first` on); cb(err, port) */
function start(first, cb) {
  if (state.port) return cb(null, state.port);
  if (state.starting) return state.starting.push(cb);
  state.starting = [cb];
  function done(err, port) {
    var list = state.starting;
    state.starting = null;
    list.forEach(function (f) { f(err, port); });
  }
  (function tryPort(port) {
    var srv = http.createServer(function (req, res) {
      if (!handle(req, res)) { res.writeHead(404); res.end(); }
    });
    srv.once('error', function (e) {
      if (port < first + 9) tryPort(port + 1); else done(e);
    });
    srv.listen(port, '127.0.0.1', function () {
      state.server = srv;
      state.port = port;
      done(null, port);
    });
  })(first);
}

module.exports = { start: start, handle: handle, rewrite: rewrite, state: state };
