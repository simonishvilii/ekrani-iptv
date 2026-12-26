/*
 * Croconet – name lookups through 1.1.1.1, whatever DNS the TV is set to.
 *
 * Asked over HTTPS first (nobody on the way can change the answer), then plain DNS to the same
 * servers; the TV's own DNS is only the last resort, when 1.1.1.1 cannot be reached at all.
 * An expired answer is still used at once and renewed in the background.
 */
'use strict';

var dns = require('dns');
var urlLib = require('url');

var SERVERS = ['1.1.1.1', '1.0.0.1'];
var cache = {};      // host -> { ips, until, bad }
var waiting = {};    // host -> callbacks of the lookup that is running
var used = { https: 0, udp: 0, tv: 0, last: '' };

function viaHttps(server, host, cb) {
  var done = false;
  function end(err, ips, ttl) { if (done) return; done = true; clearTimeout(timer); cb(err, ips, ttl); }
  var timer = setTimeout(function () { end(new Error('timeout')); req.abort(); }, 4000);
  var req = require('./tlsreq').get({
    url: urlLib.parse('https://' + server + '/dns-query?type=A&name=' + encodeURIComponent(host)),
    headers: { Accept: 'application/dns-json' }
  }, function (res) {
    var text = '';
    res.setEncoding('utf8');
    res.on('data', function (d) { text += d; });
    res.on('aborted', function () { end(new Error('cut')); });
    res.on('error', end);
    res.on('end', function () {
      var ips = [], ttl = 3600;
      try {
        (JSON.parse(text).Answer || []).forEach(function (a) {
          if (a.type === 1) { ips.push(a.data); ttl = Math.min(ttl, a.TTL); }
        });
      } catch (e) { return end(e); }
      end(ips.length ? null : new Error('no address'), ips, ttl);
    });
  }, function (e) { end(e); });
}

function viaUdp(host, cb) {
  var done = false;
  function end(err, ips, ttl) { if (done) return; done = true; clearTimeout(timer); cb(err, ips, ttl); }
  var timer = setTimeout(function () { end(new Error('timeout')); try { r.cancel(); } catch (e) { /* ignore */ } }, 4000);
  var r = new dns.Resolver();
  r.setServers(SERVERS);
  r.resolve4(host, { ttl: true }, function (e, list) {
    if (e || !list.length) return end(e || new Error('no address'));
    end(null, list.map(function (a) { return a.address; }), list[0].ttl);
  });
}

/* cb(err, ips): asks the servers and stores the answer */
function ask(host, cb) {
  if (waiting[host]) return waiting[host].push(cb);
  waiting[host] = [cb];
  var left = 3, second = false, over = false;

  function finish(err, how, ips, ttl) {
    if (over) return;
    over = true;
    clearTimeout(hedge);
    if (!err) {
      used[how]++;
      used.last = how;
      cache[host] = { ips: ips, until: Date.now() + Math.max(60, Math.min(ttl, 3600)) * 1000, bad: false };
    }
    var list = waiting[host];
    delete waiting[host];
    list.forEach(function (f) { f(err, ips); });
  }
  function result(how) {
    return function (err, ips, ttl) {
      if (over) return;
      if (!err) return finish(null, how, ips, ttl);
      left--;
      more();
      if (left) return;
      dns.lookup(host, { family: 4, all: true }, function (e, list) {
        if (!e && list.length) return finish(null, 'tv', list.map(function (a) { return a.address; }), 60);
        if (cache[host]) { used.last = 'old'; return finish(null, 'tv', cache[host].ips, 60); }
        finish(e || new Error('no address'));
      });
    };
  }
  function more() {
    if (second || over) return;
    second = true;
    viaHttps(SERVERS[1], host, result('https'));
    viaUdp(host, result('udp'));
  }
  var hedge = setTimeout(more, 1200);
  viaHttps(SERVERS[0], host, result('https'));
}

/* same arguments as dns.lookup, for the "lookup" option of http(s).request */
function lookup(host, options, cb) {
  if (typeof options === 'function') { cb = options; options = {}; }
  if (typeof options === 'number') options = { family: options };
  options = options || {};
  if (options.family === 6 || host === 'localhost') return dns.lookup(host, options, cb);
  function answer(err, ips) {
    if (err) return cb(err);
    if (options.all) return cb(null, ips.map(function (ip) { return { address: ip, family: 4 }; }));
    cb(null, ips[0], 4);
  }
  var c = cache[host];
  if (!c || c.bad) return ask(host, answer);
  if (Date.now() > c.until) ask(host, function () {});
  process.nextTick(function () { answer(null, c.ips); });
}

/* the address did not work: ask again next time */
function forget(host) { if (cache[host]) cache[host].bad = true; }

module.exports = { lookup: lookup, forget: forget, used: used, cache: cache };
