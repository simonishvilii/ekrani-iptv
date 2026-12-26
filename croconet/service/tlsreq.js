/*
 * Croconet – HTTPS requests that also work from the TV's Node.
 *
 * Some croco.cam hosts have a certificate with a P-384 key only (Cloudflare picks the kind, and may
 * change it at any renewal). A Node that offers just the P-256 curve ends that handshake with
 * EPROTO, which is what the TV reported for such a host. So the curves are named here; if a
 * handshake still fails, the other settings are tried in turn and the one that worked is
 * remembered for the host. Certificates are always verified.
 */
'use strict';

var http = require('http');
var https = require('https');
var dns1 = require('./dns1');

var CURVES = 'prime256v1:secp384r1:secp521r1';
var SETTINGS = [
  { ecdhCurve: CURVES },
  { ecdhCurve: 'auto' },
  { ecdhCurve: 'secp384r1' },
  { ecdhCurve: CURVES, maxVersion: 'TLSv1.2' },
  { ecdhCurve: CURVES, sigalgs: 'ecdsa_secp384r1_sha384:ecdsa_secp256r1_sha256:rsa_pss_rsae_sha256:rsa_pkcs1_sha256:rsa_pss_rsae_sha384:rsa_pkcs1_sha384' },
  {}
];

var httpAgent = new http.Agent({ keepAlive: true, maxSockets: 24 });
var agents = SETTINGS.map(function (s) {
  var o = { keepAlive: true, maxSockets: 24 };
  Object.keys(s).forEach(function (k) { o[k] = s[k]; });
  return new https.Agent(o);
});
var good = {};   // host -> index of the settings that worked

function isTls(e) {
  return /^(EPROTO|ERR_SSL|ERR_TLS|ERR_CRYPTO)/.test(e.code || '') || /ECDH curve|SSL routines/i.test(e.message || '');
}

/* the useful part of an OpenSSL error: "...:SSL routines:func:wrong curve:file:line:" -> "EPROTO wrong curve" */
function why(e) {
  var m = /SSL routines:[^:]*:([^:]+)/.exec(e.message || '');
  return (e.code || e.message || String(e)) + (m ? ' ' + m[1] : '');
}

/*
 * GET. o: { url: parsed url, headers }. onRes(res, req) or onErr(err) is called, once.
 * Returns { abort } for the request that is running at that moment.
 */
function get(o, onRes, onErr) {
  var u = o.url, secure = u.protocol !== 'http:', host = u.hostname;
  var order = [good[host] || 0], cur = null, stopped = false, over = false;
  SETTINGS.forEach(function (s, i) { if (i !== order[0]) order.push(i); });

  function fail(e) {
    if (over) return;
    over = true;
    if (!stopped) dns1.forget(host);
    onErr(e);
  }

  (function attempt(n, firstErr, again) {
    var ended = false;
    function failed(e) {
      if (ended) return;
      ended = true;
      // the server had closed the kept-alive connection we picked: once more on a new one
      if (!stopped && !again && /^(ECONNRESET|EPIPE)$/.test(e.code || '')) return attempt(n, firstErr, true);
      if (!stopped && secure && isTls(e) && n + 1 < order.length) return attempt(n + 1, firstErr || e);
      fail(isTls(e) && firstErr ? firstErr : e);
    }
    var opts = { protocol: u.protocol, hostname: host, port: u.port, path: u.path, method: 'GET', headers: o.headers, lookup: dns1.lookup,
      agent: secure ? agents[order[n]] : httpAgent };
    if (secure) Object.keys(SETTINGS[order[n]]).forEach(function (k) { opts[k] = SETTINGS[order[n]][k]; });
    try {
      var req = (secure ? https : http).request(opts, function (res) {
        if (ended) return;
        ended = true;
        over = true;
        if (secure) good[host] = order[n];
        onRes(res, req);
      });
      cur = req;
      req.on('error', failed);
      req.end();
    } catch (e) { failed(e); }   // this Node does not know the setting
  })(0, null);

  return { abort: function () { stopped = true; if (cur) cur.abort(); } };
}

module.exports = { get: get, why: why, good: good };
