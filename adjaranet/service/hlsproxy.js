/*
 * Adjaranet – local stream proxy (Node 12 on the TV, also used by tools/adjaranet-dev.js).
 *
 * The catalogue's media CDNs (media.vdflow.space / cdn.adjaranet.to, mykadri.net, …) serve the
 * video only with "Referer: https://adjaranet.to/" and answer 403 to anyone else. The TV's video
 * player and a browser cannot send that header, so they play
 * http://127.0.0.1:<port>/p/<name>?u=<real url> instead: this server fetches the real URL with the
 * header, rewrites playlists so their entries come back here too, and streams everything else
 * (segments, keys, mp4) straight through. The server owner (the user) authorised this bypass of
 * their own protection; it is bound to 127.0.0.1, so only the app can reach it.
 */
'use strict';

var http = require('http');
var urlLib = require('url');
var tlsreq = require('./tlsreq');

var REFERER = 'https://adjaranet.to/';
var ORIGIN = 'https://adjaranet.to';
var UA = 'Mozilla/5.0 (Web0S; Linux) AppleWebKit/537.36 Adjaranet/2.5.5';

/* only public host names: never let a crafted URL make the proxy reach loopback or the LAN */
function publicHost(host) {
  if (!host) return false;
  if (/^(localhost|.*\.local)$/i.test(host)) return false;
  if (/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/.test(host)) {
    var p = host.split('.').map(Number);
    if (p[0] === 10 || p[0] === 127 || p[0] === 0 || (p[0] === 192 && p[1] === 168) ||
      (p[0] === 172 && p[1] >= 16 && p[1] <= 31) || (p[0] === 169 && p[1] === 254)) return false;
  }
  if (host === '::1' || /^(fc|fd|fe80)/i.test(host)) return false;
  return true;
}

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

/* what the service reports in ping, to tell on the TV what went wrong */
var stats = { started: Date.now(), requests: 0, active: 0, retries: 0, errors: 0, last: [] };
function note(text) {
  stats.errors++;
  stats.last.push(new Date().toISOString().slice(11, 19) + ' ' + text);
  if (stats.last.length > 12) stats.last.shift();
}

/*
 * GET with the adjaranet headers and redirects. cb(err, res, finalUrl, req) is called once.
 * Only the wait for the answer has a time limit: once the body flows, the player may read it
 * slowly (its buffer is full), and a quiet connection then is normal.
 */
function upstream(url, range, hops, cb) {
  var u = urlLib.parse(url);
  if (!publicHost(u.hostname)) return cb(new Error('host not allowed'));
  var headers = { 'User-Agent': UA, 'Referer': REFERER, 'Origin': ORIGIN, 'Accept': '*/*' };
  if (range) headers.Range = range;
  var called = false;
  function once(err, res, finalUrl, r) {
    if (called) return;
    called = true;
    clearTimeout(timer);
    cb(err, res, finalUrl, r);
  }
  var req = tlsreq.get({ url: u, headers: headers }, function (res, r) {
    var loc = res.headers.location;
    if (res.statusCode >= 300 && res.statusCode < 400 && loc && hops < 5) {
      res.resume();
      clearTimeout(timer);
      called = true;
      var next = urlLib.resolve(url, loc);
      return upstream(next, range, hops + 1, cb);
    }
    // a connection with no data at all for this long is dead
    r.setTimeout(180000, function () { r.abort(); });
    once(null, res, url, r);
  }, function (e) { once(e); });
  var timer = setTimeout(function () { req.abort(); once(new Error('timeout')); }, 20000);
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
  if (!/^https?:$/.test(tu.protocol || '') || !publicHost(tu.hostname)) {
    res.writeHead(403, { 'Content-Type': 'text/plain' });
    res.end('host not allowed');
    return true;
  }

  stats.requests++;
  stats.active++;
  var finished = false, gone = false, upReq = null, name = (tu.pathname || '').split('/').pop();
  res.on('finish', function () { finished = true; });
  res.on('close', function () { gone = !finished; if (gone && upReq) upReq.abort(); });
  var counted = true;
  function uncount() { if (counted) { counted = false; stats.active--; } }
  res.on('finish', uncount);
  res.on('close', uncount);

  // a playlist is always fetched whole (players ask for "Range: bytes=0-"), so it can be rewritten
  var listUrl = /\.m3u8?$/i.test(tu.pathname || '');
  var tries = 1;
  upReq = upstream(target, listUrl ? null : req.headers.range, 0, answer);

  function answer(err, ures, finalUrl, r) {
    if (r) upReq = r;
    if (gone) { if (r) r.abort(); return; }
    /*
     * A network error, or the CDN's "busy, try later" (503/429): ask again with growing pauses
     * (0.5, 1, 2, 4 s; or what Retry-After says) before the player ever sees it.
     */
    if ((err || ures.statusCode >= 500 || ures.statusCode === 429) && tries < 5) {
      var wait = 500 * Math.pow(2, tries - 1);
      var ra = ures && +ures.headers['retry-after'];
      if (ra > 0 && ra <= 8) wait = ra * 1000;
      if (ures) ures.resume();
      stats.retries++;
      note('retry ' + tries + ' ' + name + ': ' + (err ? tlsreq.why(err) : ures.statusCode));
      return setTimeout(function () {
        if (gone) return;
        tries++;
        upReq = upstream(target, listUrl ? null : req.headers.range, 0, answer);
      }, wait);
    }
    if (err) {
      note('fail ' + name + ': ' + tlsreq.why(err));
      if (!res.headersSent) res.writeHead(502, { 'Content-Type': 'text/plain' });
      res.end(String(err.message || err));
      return;
    }
    if (ures.statusCode >= 400) note('http ' + ures.statusCode + ' ' + name);
    // the body broke off half-way: close our side too, so the player notices and asks again
    ures.on('aborted', function () { if (gone) return; note('cut ' + name); res.destroy(); });
    ures.on('error', function (e) { if (gone) return; note('cut ' + name + ': ' + (e.code || e.message)); res.destroy(); });
    var path = urlLib.parse(finalUrl).pathname || '';
    var isList = listUrl || /\.m3u8?$/i.test(path) || /mpegurl/i.test(ures.headers['content-type'] || '');
    if (isList && (ures.statusCode === 200 || ures.statusCode === 206)) {
      var chunks = [];
      ures.on('data', function (c) { chunks.push(c); });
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
  }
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

module.exports = { start: start, handle: handle, rewrite: rewrite, state: state, stats: stats };
