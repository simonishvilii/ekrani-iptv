/*
 * Adjaranet – webOS JS service (Node 12 on the TV).
 * The catalogue API answers HTTP 500 to a request with an Origin header it does not know, and a
 * packaged web app always sends one. This service makes the plain GET instead and hands the body
 * back in chunks (Luna messages are size-limited). It only ever talks to the catalogue's own hosts.
 *
 *   luna://to.adjaranet.webos.service/fetch { url } -> { returnValue, id, size, status }
 *   luna://to.adjaranet.webos.service/chunk { id, offset, length } -> { returnValue, data, done }
 */
'use strict';

var pkgInfo = require('./package.json');
var Service = require('webos-service');
var https = require('https');
var zlib = require('zlib');
var urlLib = require('url');

var service = new Service(pkgInfo.name);
try { service.activityManager.idleTimeout = 60; } catch (e) { /* older webos-service */ }

var ALLOWED = /(^|\.)vdflow\.space$/i;
var UA = 'AdjaranetWebOS/' + pkgInfo.version;
var agent = new https.Agent({ keepAlive: true, maxSockets: 4 });
var store = {};
var seq = 0;

function cleanup() {
  var now = Date.now();
  Object.keys(store).forEach(function (id) { if (now - store[id].time > 120000) delete store[id]; });
}

/* cb(err, { status, body }) is called exactly once */
function download(url, hops, cb) {
  var called = false, timer = 0;
  function once(err, r) { if (called) return; called = true; clearTimeout(timer); cb(err, r); }
  var u = urlLib.parse(url);
  if (u.protocol !== 'https:' || !ALLOWED.test(u.hostname || '')) return once(new Error('host not allowed'));
  var req = https.request({
    hostname: u.hostname, port: u.port, path: u.path, method: 'GET', agent: agent,
    headers: { 'User-Agent': UA, 'Accept': 'application/json, */*;q=0.1', 'Accept-Encoding': 'gzip, deflate' }
  }, function (res) {
    if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && hops < 4) {
      res.resume();
      return download(urlLib.resolve(url, res.headers.location), hops + 1, once);
    }
    var enc = String(res.headers['content-encoding'] || '').toLowerCase();
    var body = res;
    if (enc === 'gzip') body = res.pipe(zlib.createGunzip());
    else if (enc === 'deflate') body = res.pipe(zlib.createInflate());
    var chunks = [];
    body.on('data', function (c) { chunks.push(c); });
    body.on('error', once);
    res.on('error', once);
    res.on('aborted', function () { once(new Error('connection lost')); });
    body.on('end', function () { once(null, { status: res.statusCode, body: Buffer.concat(chunks).toString('utf8') }); });
  });
  timer = setTimeout(function () { req.abort(); once(new Error('timeout')); }, 20000);
  req.on('error', once);
  req.end();
}

service.register('fetch', function (message) {
  cleanup();
  var url = String((message.payload || {}).url || '');
  download(url, 0, function (err, res) {
    if (err) return message.respond({ returnValue: false, errorText: String(err.code || err.message || err) });
    var id = 'r' + (++seq);
    store[id] = { time: Date.now(), body: res.body };
    message.respond({ returnValue: true, id: id, size: res.body.length, status: res.status });
  });
});

service.register('chunk', function (message) {
  var p = message.payload || {};
  var item = store[p.id];
  if (!item) return message.respond({ returnValue: false, errorText: 'unknown id' });
  item.time = Date.now();
  var offset = p.offset || 0, length = p.length || 256 * 1024;
  var done = offset + length >= item.body.length;
  var data = item.body.substr(offset, length);
  if (done) delete store[p.id];
  message.respond({ returnValue: true, data: data, done: done });
});
