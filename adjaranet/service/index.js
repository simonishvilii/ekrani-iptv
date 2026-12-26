/*
 * Adjaranet – webOS JS service (Node 12 on the TV).
 * The catalogue API answers HTTP 500 to a request with an Origin header it does not know, and a
 * packaged web app always sends one. This service makes the plain GET instead and hands the body
 * back in chunks (Luna messages are size-limited). It also runs the local stream proxy that adds
 * the "Referer: https://adjaranet.to/" the media CDNs require (see hlsproxy.js).
 *
 *   luna://to.adjaranet.webos.service/fetch { url, headers? } -> { returnValue, id, size, status }
 *   luna://to.adjaranet.webos.service/chunk { id, offset, length } -> { returnValue, data, done }
 *   luna://to.adjaranet.webos.service/proxy { subscribe: true } -> { returnValue, port }
 *       starts the local stream proxy on 127.0.0.1; the open subscription keeps the service alive
 *   luna://to.adjaranet.webos.service/ping  {} -> { returnValue, ... diagnostics }
 */
'use strict';

var pkgInfo = require('./package.json');
var Service = require('webos-service');
var zlib = require('zlib');
var urlLib = require('url');
var hlsproxy = require('./hlsproxy');
var tlsreq = require('./tlsreq');

var service = new Service(pkgInfo.name);
try { service.activityManager.idleTimeout = 60; } catch (e) { /* older webos-service */ }

var UA = 'AdjaranetWebOS/' + pkgInfo.version;
var store = {};
var seq = 0;

function cleanup() {
  var now = Date.now();
  Object.keys(store).forEach(function (id) { if (now - store[id].time > 120000) delete store[id]; });
}

function request(url, headers, hops, cb) {
  var u;
  try { u = urlLib.parse(url); } catch (e) { return cb(e); }
  var h = { 'User-Agent': UA, 'Accept': 'application/json, */*;q=0.1', 'Accept-Encoding': 'gzip, deflate' };
  Object.keys(headers || {}).forEach(function (k) { h[k] = headers[k]; });
  var timer = setTimeout(function () { req.abort(); }, 30000);
  var req = tlsreq.get({ url: u, headers: h }, function (res, r) {
    clearTimeout(timer);
    r.setTimeout(30000, function () { r.abort(); });
    if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && hops < 5) {
      res.resume();
      return request(urlLib.resolve(url, res.headers.location), headers, hops + 1, cb);
    }
    cb(null, res);
  }, function (e) { clearTimeout(timer); cb(e); });
}

function download(url, headers, cb) {
  request(url, headers, 0, function (err, res) {
    if (err) return cb(err);
    var enc = String(res.headers['content-encoding'] || '').toLowerCase();
    var body = res;
    if (enc === 'gzip') body = res.pipe(zlib.createGunzip());
    else if (enc === 'deflate') body = res.pipe(zlib.createInflate());
    var chunks = [], done = false;
    body.on('data', function (c) { chunks.push(c); });
    body.on('error', function (e) { if (!done) { done = true; cb(e); } });
    res.on('aborted', function () { if (!done) { done = true; cb(new Error('connection lost')); } });
    body.on('end', function () {
      if (done) return;
      done = true;
      cb(null, { status: res.statusCode, body: Buffer.concat(chunks).toString('utf8') });
    });
  });
}

service.register('fetch', function (message) {
  cleanup();
  var p = message.payload || {};
  if (!p.url) return message.respond({ returnValue: false, errorText: 'url is required' });
  download(p.url, p.headers, function (err, res) {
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

/*
 * webOS ends an idle service, and requests to our HTTP proxy are not Luna activity: while the app
 * holds a proxy subscription, an open "keepAlive" activity keeps the process (and the proxy) up.
 */
var subs = {};
var keepAlive = null, keepAsked = false;
function holdOn() {
  if (keepAlive || keepAsked) return;
  keepAsked = true;
  try {
    service.activityManager.create('keepAlive', function (activity) { keepAlive = activity; keepAsked = false; });
  } catch (e) { keepAsked = false; }
}
function letGo() {
  if (!keepAlive || Object.keys(subs).length) return;
  try { service.activityManager.complete(keepAlive, function () {}); } catch (e) { /* ignore */ }
  keepAlive = null;
}

service.register('proxy', function (message) {
  hlsproxy.start(8940, function (err, port) {
    if (err) return message.respond({ returnValue: false, errorText: String(err.message || err) });
    message.respond({ returnValue: true, port: port, subscribed: !!message.isSubscription });
    if (message.isSubscription) { subs[message.uniqueToken] = message; holdOn(); }
  });
}, function (message) {
  delete subs[message.uniqueToken];
  letGo();
});

service.register('ping', function (message) {
  var s = hlsproxy.stats;
  message.respond({
    returnValue: true, version: pkgInfo.version, port: hlsproxy.state.port,
    node: process.version, ssl: process.versions.openssl,
    uptime: Math.round(process.uptime()), requests: s.requests, active: s.active, retries: s.retries,
    errors: s.errors, last: s.last.slice(-4), mem: Math.round(process.memoryUsage().rss / 1048576)
  });
});
