/*
 * Network + croconet.cam API (same endpoints as the Android app).
 * On the TV: a direct XHR first; a host that refuses it (no CORS headers) goes through the
 * on-TV Node service from then on. In a desktop browser (dev) the dev server's /proxy is used.
 */
var Api = (function () {
  'use strict';

  var BASE = 'https://croconet.cam/api/';
  var CDN = 'https://cdn.croconet.cam/';
  var TMDB = 'https://api.themoviedb.org/3/';
  var TMDB_IMG = 'https://media.themoviedb.org/t/p/w235_and_h235_face';
  var SERVICE = 'luna://com.croconet.crocotv.service/';

  var DEV = /^https?:$/.test(location.protocol) && !window.PalmServiceBridge;
  var viaService = {};   // host -> true once a direct request failed
  var bridges = [];
  var cache = {};        // url -> { t, data } for short-lived API answers

  function hostOf(url) { var m = /^https?:\/\/([^\/?#]+)/i.exec(url); return m ? m[1] : ''; }

  function luna(method, params) {
    return new Promise(function (resolve, reject) {
      if (!window.PalmServiceBridge) return reject(new Error('no luna bridge'));
      var b = new window.PalmServiceBridge();
      bridges.push(b);
      b.onservicecallback = function (msg) {
        var i = bridges.indexOf(b);
        if (i >= 0) bridges.splice(i, 1);
        var r;
        try { r = JSON.parse(msg); } catch (e) { return reject(e); }
        if (r.returnValue === false) reject(new Error(r.errorText || 'service error'));
        else resolve(r);
      };
      b.call(SERVICE + method, JSON.stringify(params || {}));
    });
  }

  /* the local stream proxy: one subscription for the app's lifetime keeps the service running */
  var proxyPort = 0, proxyWait = null, proxyBridge = null;
  function startProxy() {
    if (proxyPort) return Promise.resolve(proxyPort);
    if (proxyWait) return proxyWait;
    proxyWait = new Promise(function (resolve) {
      if (!window.PalmServiceBridge) return resolve(0);
      var settled = false;
      function settle(port) {
        if (settled) return;
        settled = true;
        if (!port) proxyWait = null;   // try again next time
        resolve(port);
      }
      var b = new window.PalmServiceBridge();
      proxyBridge = b;   // must stay referenced, or the subscription ends
      b.onservicecallback = function (msg) {
        if (b !== proxyBridge) return;   // an old subscription
        var r = null;
        try { r = JSON.parse(msg); } catch (e) { /* ignore */ }
        if (r && r.returnValue && r.port) { proxyPort = r.port; settle(r.port); }
        else { dropProxy(); settle(0); }   // failed, or the service went away later
      };
      b.call(SERVICE + 'proxy', JSON.stringify({ subscribe: true }));
      setTimeout(function () { settle(0); }, 10000);
    });
    return proxyWait;
  }
  function dropProxy() {
    var b = proxyBridge;
    proxyBridge = null;
    proxyPort = 0;
    proxyWait = null;
    try { if (b && b.cancel) b.cancel(); } catch (e) { /* ignore */ }
  }
  /* asks the service whether our proxy still runs (a restarted service has none): restarts it if not */
  function checkProxy() {
    if (!window.PalmServiceBridge) return Promise.resolve(null);
    var asked = new Promise(function (resolve) {
      luna('ping', {}).then(resolve, function () { resolve(null); });
      setTimeout(function () { resolve(null); }, 4000);
    });
    return asked.then(function (r) {
      if (!r || !r.port || r.port !== proxyPort) {
        dropProxy();
        return startProxy().then(function () { return r; });
      }
      return r;
    });
  }
  if (window.PalmServiceBridge) {
    // start it early (the first play then needs no wait); the ping keeps the service from idling out
    setTimeout(startProxy, 1500);
    setInterval(function () { if (proxyPort) checkProxy(); }, 30000);
  }

  function xhr(url, headers, timeout) {
    return new Promise(function (resolve, reject) {
      var x = new XMLHttpRequest();
      x.open('GET', url, true);
      x.timeout = timeout || 30000;
      Object.keys(headers || {}).forEach(function (k) { x.setRequestHeader(k, headers[k]); });
      x.onload = function () {
        if (x.status >= 200 && x.status < 400) resolve(x.responseText);
        else { var e = new Error('HTTP ' + x.status); e.status = x.status; reject(e); }
      };
      x.onerror = function () { var e = new Error('network'); e.status = 0; reject(e); };
      x.ontimeout = function () { var e = new Error('timeout'); e.status = 0; reject(e); };
      x.send();
    });
  }

  function serviceGet(url, headers) {
    return luna('fetch', { url: url, headers: headers || {} }).then(function (head) {
      if (head.status >= 400) { var err = new Error('HTTP ' + head.status); err.status = head.status; throw err; }
      var parts = [], offset = 0, CH = 512 * 1024;
      function next() {
        return luna('chunk', { id: head.id, offset: offset, length: CH }).then(function (r) {
          parts.push(r.data);
          offset += CH;
          return r.done ? parts.join('') : next();
        });
      }
      return head.size ? next() : '';
    });
  }

  // GET a URL as text
  function get(url, headers) {
    if (DEV) return xhr('/proxy?url=' + encodeURIComponent(url) + (headers && headers.Authorization ? '&auth=' + encodeURIComponent(headers.Authorization) : ''));
    var host = hostOf(url);
    if (viaService[host] && window.PalmServiceBridge) return serviceGet(url, headers);
    return xhr(url, headers).catch(function (e) {
      if (e.status !== 0 || !window.PalmServiceBridge) throw e;
      viaService[host] = true;
      return serviceGet(url, headers);
    });
  }

  function json(url, ttl, headers) {
    var c = cache[url];
    if (ttl && c && Date.now() - c.t < ttl) return Promise.resolve(c.data);
    return get(url, headers).then(function (text) {
      var data;
      try { data = JSON.parse(text); } catch (e) { throw new Error('bad json'); }
      if (ttl) cache[url] = { t: Date.now(), data: data };
      return data;
    });
  }

  function img(path) {
    if (!path) return '';
    if (/^https?:/i.test(path)) return path;
    return CDN + String(path).replace(/^\/+/, '');
  }
  // "uploads/1/abc.webp" -> "uploads/1/abc_card.webp"
  function sized(path, suffix) {
    var u = img(path);
    return u ? u.replace(/\.(webp|jpe?g|png)$/i, suffix + '.$1') : '';
  }

  function enc(v) { return encodeURIComponent(JSON.stringify(v)); }

  var api = {
    img: img,
    thumb: function (m) { return m.thumbnail_url ? sized(m.thumbnail_url, '_card') : img(m.poster_url); },
    thumbBig: function (m) { return img(m.thumbnail_url || m.poster_url); },
    poster: function (m) { return img(m.poster_url || m.thumbnail_url); },
    posterSmall: function (m) { return m.poster_url ? sized(m.poster_url, '_mini') : api.thumb(m); },

    home: function () { return json(BASE + 'list/home', 5 * 60 * 1000); },
    movie: function (id) { return json(BASE + 'movie/get?id=' + encodeURIComponent(id), 60 * 1000); },
    search: function (q) {
      return json(BASE + 'actions/quick_search?title=' + encodeURIComponent(q), 60 * 1000).then(function (r) {
        return Array.isArray(r) ? r : (r && (r.query || r.data)) || [];
      });
    },
    // opts: { type, page, genres:[], languages:[], years:[], imdbs:[], addons:[] }
    catalog: function (opts) {
      var q = ['types=' + enc([opts.type == null ? 0 : opts.type]), 'page=' + Math.max(1, opts.page || 1)];
      ['genres', 'languages', 'years', 'imdbs', 'addons'].forEach(function (k) {
        if (opts[k] && opts[k].length) q.push(k + '=' + enc(opts[k]));
      });
      return json(BASE + 'actions/fetch?' + q.join('&'), 60 * 1000).then(function (r) {
        return { total: r.total_rows || 0, items: r.query || [] };
      });
    },
    // the collection list lives only on the web page: read the cards out of the HTML
    collections: function () {
      var url = 'https://croconet.cam/collections';
      var c = cache[url];
      if (c && Date.now() - c.t < 30 * 60 * 1000) return Promise.resolve(c.data);
      return get(url).then(function (html) {
        var out = [], seen = {};
        var re = /<a[^>]*href="\/collections\/([^"]+)"[^>]*>([\s\S]*?)<\/a>/g, m;
        while ((m = re.exec(html))) {
          var key = decodeURIComponent(m[1]);
          if (seen[key]) continue;
          seen[key] = true;
          var inner = m[2];
          var title = (/title="([^"]*)"/.exec(inner) || /alt="([^"]*)"/.exec(inner) || [])[1] || key;
          var imgs = [], ri = /<img[^>]*src="([^"]+)"/g, mi;
          while ((mi = ri.exec(inner))) imgs.push(mi[1]);
          out.push({ key: key, title: U.decode(title), image: imgs[0] || '', logo: imgs[1] || '' });
        }
        cache[url] = { t: Date.now(), data: out };
        return out;
      });
    },
    collection: function (key, page) {
      return json(BASE + 'collections/get?title_eng=' + encodeURIComponent(key) + '&page=' + (page || 1), 5 * 60 * 1000);
    },
    ads: function () {
      return json(BASE + 'ads/get', 10 * 60 * 1000).then(function (r) {
        return (r && r.data && r.data.preroll_ad) || [];
      });
    },
    // cast from TMDB (mid = TMDB id); needs the read token in js/secrets.js
    credits: function (mid, isTv) {
      var token = window.CROCO_SECRETS && window.CROCO_SECRETS.tmdb;
      if (!token || !mid) return Promise.resolve([]);
      var url = TMDB + (isTv ? 'tv/' : 'movie/') + mid + '/credits';
      return json(url, 30 * 60 * 1000, { Authorization: 'Bearer ' + token, Accept: 'application/json' }).then(function (r) {
        return ((r && r.cast) || []).slice(0, 20).map(function (c) {
          return { name: c.name || c.original_name || '', role: c.character || '',
            photo: c.profile_path ? TMDB_IMG + c.profile_path : '' };
        });
      });
    },
    /*
     * The URL the <video> should play: croco.cam segments need the croconet Referer, which the
     * TV player cannot send, so streams go through the service's local proxy (dev: the dev server).
     */
    stream: function (url) {
      if (!/^https?:\/\/([a-z0-9-]+\.)*(croco\.cam|croconet\.cam)\//i.test(url)) return Promise.resolve(url);
      var tail = '/p/' + encodeURIComponent((url.split('?')[0].split('/').pop()) || 'file') + '?u=' + encodeURIComponent(url);
      if (DEV) return Promise.resolve(tail);
      return startProxy().then(function (port) { return port ? 'http://127.0.0.1:' + port + tail : url; });
    },
    /*
     * Which player suits a stream: 'hls' (hls.js) for fragmented MP4 playlists (.m4s segments, HLS
     * version 7), which the TV's own HLS player is unreliable with; 'tv' (plain <video>) for .ts.
     */
    engineFor: function (playUrl) {
      return xhr(playUrl, {}, 15000).then(function (text) {
        var v = /#EXT-X-VERSION:(\d+)/.exec(text);
        return /#EXT-X-MAP/.test(text) || (v && +v[1] >= 7) ? 'hls' : 'tv';
      }, function () { return 'tv'; });
    },
    // before playing again after an error: makes sure the proxy runs; resolves with the service's ping (or null)
    checkProxy: checkProxy,
    // HTTP status of a stream's playlist, asked through the proxy (it allows CORS); 0 = no answer
    probe: function (url) {
      if (!url) return Promise.resolve(0);
      return api.stream(url).then(function (playUrl) {
        return xhr(playUrl, {}, 15000).then(function () { return 200; }, function (e) { return e.status || 0; });
      }, function () { return 0; });
    },

    // HLS master playlist -> [{ height, url }] best first
    variants: function (master) {
      return get(master).then(function (text) {
        var lines = text.split(/\r?\n/), out = [];
        for (var i = 0; i < lines.length; i++) {
          var m = /^#EXT-X-STREAM-INF:(.*)$/.exec(lines[i]);
          if (!m) continue;
          var res = /RESOLUTION=\d+x(\d+)/.exec(m[1]);
          var uri = (lines[i + 1] || '').trim();
          if (!uri || uri.charAt(0) === '#') continue;
          var abs = /^https?:/i.test(uri) ? uri : master.replace(/[^\/]*$/, '') + uri;
          out.push({ height: res ? +res[1] : 0, url: abs });
        }
        out.sort(function (a, b) { return b.height - a.height; });
        return out;
      });
    }
  };
  return api;
})();
