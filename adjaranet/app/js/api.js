/*
 * Catalogue API. On the TV requests go through the app's own service (see service/index.js for why);
 * on a computer through the dev server. Failed requests are repeated with growing pauses, because
 * a TV that has just been switched on needs some seconds until its network works.
 */
var Api = (function () {
  'use strict';

  var ORIGIN = 'https://tv.vdflow.space';
  var BASE = ORIGIN + '/api/';
  var SERVICE = 'luna://to.adjaranet.webos.service/';
  var Bridge = window.PalmServiceBridge;
  var DEV = /^https?:$/.test(location.protocol) && !Bridge;
  var PAUSES = [800, 2000, 4000, 7000];
  var cache = {}, order = [], flying = {}, bridges = [];

  function luna(uri, params) {
    return new Promise(function (resolve, reject) {
      if (!Bridge) return reject(new Error('no luna'));
      var b = new Bridge(), over = false;
      bridges.push(b);   // must stay referenced until it answers
      function end(fn, v) {
        if (over) return;
        over = true;
        clearTimeout(timer);
        bridges.splice(bridges.indexOf(b), 1);
        fn(v);
      }
      var timer = setTimeout(function () { end(reject, new Error('service timeout')); }, 25000);
      b.onservicecallback = function (msg) {
        var r;
        try { r = JSON.parse(msg); } catch (e) { return end(reject, e); }
        if (r.returnValue === false) end(reject, new Error(r.errorText || 'service error')); else end(resolve, r);
      };
      b.call(uri, JSON.stringify(params || {}));
    });
  }

  function xhr(url, timeout) {
    return new Promise(function (resolve, reject) {
      var x = new XMLHttpRequest();
      function fail(m, s) { var e = new Error(m); e.status = s || 0; reject(e); }
      x.open('GET', url, true);
      x.timeout = timeout || 20000;
      x.onload = function () { if (x.status >= 200 && x.status < 300) resolve(x.responseText); else fail('HTTP ' + x.status, x.status); };
      x.onerror = function () { fail('network'); };
      x.ontimeout = function () { fail('timeout'); };
      x.send();
    });
  }

  function viaService(url) {
    return luna(SERVICE + 'fetch', { url: url }).then(function (h) {
      if (h.status >= 400) { var err = new Error('HTTP ' + h.status); err.status = h.status; throw err; }
      var parts = [], at = 0, LEN = 256 * 1024;
      function next() {
        return luna(SERVICE + 'chunk', { id: h.id, offset: at, length: LEN }).then(function (r) {
          parts.push(r.data);
          at += LEN;
          return r.done ? parts.join('') : next();
        });
      }
      return next();
    });
  }

  function text(url) {
    if (DEV) return xhr('/proxy?url=' + encodeURIComponent(url));
    return Bridge ? viaService(url) : xhr(url);
  }

  /*
   * The local stream proxy (hlsproxy.js). The media CDNs want "Referer: https://adjaranet.to/" and
   * the player cannot send it, so a stream plays through http://127.0.0.1:<port>/p/..?u=<real url>.
   * One subscription for the app's lifetime keeps the service (and the proxy) running.
   */
  var proxyPort = 0, proxyWait = null, proxyBridge = null;
  function startProxy() {
    if (proxyPort) return Promise.resolve(proxyPort);
    if (!Bridge) return Promise.resolve(0);
    if (proxyWait) return proxyWait;
    proxyWait = new Promise(function (resolve) {
      var b = new Bridge();
      proxyBridge = b;   // must stay referenced, or the subscription ends
      var done = false;
      function settle(port) { if (done) return; done = true; if (!port) proxyWait = null; resolve(port); }
      b.onservicecallback = function (msg) {
        if (b !== proxyBridge) return;
        var r; try { r = JSON.parse(msg); } catch (e) { return settle(0); }
        if (r && r.returnValue && r.port) { proxyPort = r.port; settle(r.port); } else settle(0);
      };
      setTimeout(function () { settle(0); }, 8000);
      b.call(SERVICE + 'proxy', JSON.stringify({ subscribe: true }));
    });
    return proxyWait;
  }
  // a restarted service has no proxy: ping tells, and we start it again
  function checkProxy() {
    if (!Bridge) return Promise.resolve(null);
    return luna(SERVICE + 'ping', {}).then(function (r) {
      if (!r || !r.port || r.port !== proxyPort) { proxyPort = 0; proxyWait = null; proxyBridge = null; return startProxy().then(function () { return r; }); }
      return r;
    }, function () { proxyPort = 0; proxyWait = null; proxyBridge = null; return startProxy().then(function () { return null; }); });
  }
  if (Bridge) { startProxy(); setInterval(function () { if (proxyPort) checkProxy(); }, 30000); }

  function proxyPath(url) {
    var name = (/\/([^\/?#]+)(?:[?#]|$)/.exec(url) || [0, 'file'])[1];
    return '/p/' + encodeURIComponent(name) + '?u=' + encodeURIComponent(url);
  }
  // the playable address of a direct stream: through the proxy, so the Referer is added
  function stream(url) {
    if (DEV) return Promise.resolve(proxyPath(url));
    if (!Bridge) return Promise.resolve(url);
    return startProxy().then(function (port) { return port ? 'http://127.0.0.1:' + port + proxyPath(url) : url; });
  }

  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  function patient(url, n) {
    return text(url).catch(function (e) {
      // 4xx will not get better by asking again (429 = "slow down" will)
      if ((e.status >= 400 && e.status < 500 && e.status !== 429) || n >= PAUSES.length) throw e;
      return wait(PAUSES[n]).then(function () { return patient(url, n + 1); });
    });
  }

  /* GET + JSON; answers are kept for `ttl` ms, equal requests in flight are shared */
  function json(path, ttl) {
    var url = BASE + path, c = cache[url];
    if (c && Date.now() - c.t < (ttl || 300000)) return Promise.resolve(c.v);
    if (flying[url]) return flying[url];
    function clear() { delete flying[url]; }
    var p = flying[url] = patient(url, 0).then(function (t) {
      var v = JSON.parse(t);
      cache[url] = { t: Date.now(), v: v };
      order.push(url);
      if (order.length > 60) delete cache[order.shift()];
      return v;
    });
    p.then(clear, clear);
    return p;
  }

  function query(o) {
    return Object.keys(o).filter(function (k) { return o[k] != null && o[k] !== ''; }).map(function (k) {
      return k + '=' + encodeURIComponent(o[k]);
    }).join('&');
  }

  /* ---------- data clean-up ---------- */
  function image(u) {
    u = String(u || '').trim();
    if (!u || /^data:/.test(u)) return u;
    if (u.indexOf('//') === 0) u = 'https:' + u;
    if (u.charAt(0) === '/') return ORIGIN + u;
    // the site's own domain does not resolve everywhere; the TV host serves the same pictures
    return u.replace(/^http:/, 'https:').replace(/^https:\/\/(www\.)?adjaranet\.to(?=\/(uploads|api)\/)/i, ORIGIN);
  }

  function plain(s) { return U.decode(String(s || '').replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim(); }

  // the catalogue spells several genres in two ways: shown once, asked for together
  var SAME = {
    'კრიმინალური': ['კრიმინალი'], 'მძაფრსიუჟეტიანი': ['მძაფრ-სიუჟეტიანი'], 'რომანტიკა': ['რომანტიული'],
    'საშინელება': ['საშინელებათა'], 'თრილერი': ['ტრილერი'], 'სათავგადასავლო': ['Action & Adventure'],
    'ფანტასტიკა': ['Sci-Fi & Fantasy'], 'რეალითი': ['Reality']
  };
  var NOISE = ['სერიალები', 'თურქული სერიალები', 'ჩახმოვანებული ფილმები', 'ანიმე', 'ანიმაცია', 'ანიმე სერიალი'];
  var CANON = {};
  Object.keys(SAME).forEach(function (k) { SAME[k].forEach(function (a) { CANON[a] = k; }); });
  function genres(list) {
    var out = [];
    U.list(list).forEach(function (g) {
      g = CANON[g] || g;
      if (g && NOISE.indexOf(g) < 0 && out.indexOf(g) < 0) out.push(g);
    });
    return out;
  }
  function genreParam(g) { return [g].concat(SAME[g] || []).join(','); }

  function norm(x) {
    var r = parseFloat(x.imdb_rating || x.rating);
    return {
      id: String(x.id), title: plain(x.title), en: plain(x.subtitle), year: +x.year || 0, type: x.type || 'movie',
      rating: r > 0 ? r.toFixed(1) : '', genres: genres(x.genres), cast: U.list(x.cast), director: plain(x.director),
      country: plain(x.country), duration: plain(x.duration), poster: image(x.poster || x.image), backdrop: image(x.backdrop),
      desc: plain(x.description), trailer: x.trailer_url || x.trailerUrl || '',
      ep: x.latest_episode ? (x.latest_season > 1 ? 'ს' + x.latest_season + ' · ' : '') + 'სერია ' + x.latest_episode : ''
    };
  }

  function list(path, ttl) {
    return json(path, ttl).then(function (r) {
      var seen = {}, pg = r.pagination || {};
      return {
        total: pg.total || (r.content || []).length, pages: pg.totalPages || 1,
        items: (r.content || []).filter(function (x) { if (seen[x.id]) return false; return (seen[x.id] = true); }).map(norm)
      };
    });
  }

  /* ---------- home rows ---------- */
  var ROWS = {
    movies: { section: 'movies', sort: 'newest' }, series: { section: 'series', sort: 'newest' },
    newyear: { section: 'newyear', sort: 'rating' }, animations: { section: 'animation', sort: 'newest' },
    popular: { section: 'popular', sort: 'popular' }, turkish: { section: 'turkish', sort: 'newest' },
    announcements: { section: 'classics', sort: 'rating' }, anime: { section: 'anime', sort: 'newest' }
  };
  var SORTS = { views: 'popular', popularity: 'popular', rating: 'rating', imdb_rating: 'rating', year: 'year' };

  // what the catalogue has to be asked for a row; null = a row we cannot show
  function rowQuery(s) {
    if (ROWS[s.id]) return ROWS[s.id];
    if (s.movie_ids && s.movie_ids.length) return { ids: s.movie_ids.join(','), sort: 'manual' };
    var q = {}, any = false;
    ((s.filters && s.filters.rules) || []).forEach(function (r) {
      var v = Array.isArray(r.value) ? r.value.join(',') : r.value;
      if (r.field === 'section' || r.field === 'category') { q.section = v; any = true; }
      else if (r.field === 'genre') { q.genre = v; any = true; }
      else if (r.field === 'studio') { q.studio = v; any = true; }
    });
    if (!any && !s.sort_by) return null;
    var by = (s.sorting_rules && s.sorting_rules[0] && s.sorting_rules[0].field) || s.sort_by;
    q.sort = SORTS[by] || 'newest';
    return q;
  }

  function inTime(s) {
    var now = Date.now(), a = s.start_date && Date.parse(s.start_date), b = s.end_date && Date.parse(s.end_date);
    return !(a && a > now) && !(b && b < now);
  }

  var api = {
    DEV: DEV, ORIGIN: ORIGIN, luna: luna, xhr: xhr, genreParam: genreParam,

    rows: function () {
      return json('sections').then(function (r) {
        return (r.sections || r.content || r).filter(function (s) {
          return s.is_visible && s.status !== 'inactive' && !/mobile|desktop/.test(s.device_visibility || '') && inTime(s);
        }).sort(function (a, b) { return a.sort_order - b.sort_order; }).map(function (s) {
          return { id: String(s.id), title: plain(s.title), query: s.id === 'studios' ? null : rowQuery(s) };
        }).filter(function (s) { return s.query || s.id === 'studios'; });
      });
    },
    hero: function () { return list('content?section=hero&limit=8'); },
    // q: { section, sort, genre, studio, ids, page, limit, yearFrom, yearTo, minRating }
    content: function (q) { return list('content?' + query(q)); },
    facets: function (section) {
      return json('content/facets?section=' + encodeURIComponent(section || ''), 3600000).then(function (r) { return genres(r.genres).sort(); });
    },
    studios: function () {
      return json('content/studios-index', 3600000).then(function (r) {
        return (r.featured || []).map(function (s) { return { key: s.slug || s.name, title: plain(s.label || s.name), logo: image(s.logo), count: s.count }; });
      });
    },
    item: function (id) {
      return json('content/' + encodeURIComponent(id), 600000).then(function (r) {
        var c = r.content || r, x = norm(c);
        x.players = U.list(c.players);
        x.seasons = U.list(c.seasons).map(function (s) {
          return { n: +s.number || 1, eps: U.list(s.episodes).map(function (e, i) {
            var name = plain(e.title), n = +e.number || i + 1;
            return { n: n, title: name === 'სერია ' + n ? '' : name, duration: plain(e.duration), players: U.list(e.players) };
          }) };
        }).filter(function (s) { return s.eps.length; });
        return x;
      });
    },
    search: function (q) {
      var tried = [q], out = [], seen = {};
      function add(r) { r.items.forEach(function (x) { if (!seen[x.id]) { seen[x.id] = true; out.push(x); } }); }
      function ask(t) { return list('content?' + query({ limit: 24, page: 1, search: t })).then(add); }
      return ask(q).then(function () {
        // Latin letters may be a Georgian title: ask again in Georgian, but only when little was found
        var more = readings(q).filter(function (t) { return tried.indexOf(t) < 0; });
        return more.reduce(function (p, t) {
          return p.then(function () { return out.length < 6 ? ask(t).catch(function () {}) : null; });
        }, Promise.resolve());
      }).then(function () { return out; });
    },

    stream: stream, checkProxy: checkProxy,

    // is the catalogue API reachable (for the settings line): HTTP status, or 0 = no connection
    apiStatus: function () {
      return text(BASE + 'sections').then(function () { return 200; }, function (e) { return e.status || 0; });
    },
    // state of a media address through the proxy, for the message when a video fails; 0 = no answer
    status: function (url) {
      return stream(url).then(function (p) { return xhr(p, 8000); }).then(function () { return 200; }, function (e) { return e.status || 0; });
    },
    readText: function (url) { return xhr(url, 10000); },

    openYoutube: function (url) {
      var m = /(?:v=|youtu\.be\/|embed\/|shorts\/)([\w-]{11})/.exec(url || '');
      if (!m) return Promise.reject(new Error('no id'));
      if (!Bridge) { window.open('https://www.youtube.com/watch?v=' + m[1]); return Promise.resolve(); }
      return luna('luna://com.webos.applicationManager/launch', {
        id: 'youtube.leanback.v4', params: { contentTarget: 'https://www.youtube.com/tv?v=' + m[1] }
      });
    }
  };

  /* "matrica" -> მატრიცა: letters with two readings give two spellings */
  var TWO = { sh: 'შ', ch: 'ჩჭ', zh: 'ჟ', dz: 'ძ', ts: 'ცწ', tz: 'წ', kh: 'ხ', gh: 'ღ', ph: 'ფ', th: 'თ' };
  var ONE = { a: 'ა', b: 'ბ', c: 'ც', d: 'დ', e: 'ე', f: 'ფ', g: 'გ', h: 'ჰ', i: 'ი', j: 'ჯ', k: 'კქ', l: 'ლ', m: 'მ', n: 'ნ',
    o: 'ო', p: 'პფ', q: 'ქყ', r: 'რ', s: 'ს', t: 'ტთ', u: 'უ', v: 'ვ', w: 'წ', x: 'ხ', y: 'ყ', z: 'ზ' };
  function readings(q) {
    var low = q.toLowerCase();
    if (!/[a-z]/.test(low) || /[ა-ჰ]/.test(low)) return [];
    function spell(n) {
      var s = '';
      for (var i = 0; i < low.length; i++) {
        var two = TWO[low.substr(i, 2)], set = two || ONE[low[i]];
        if (two) i++;
        s += set ? set[Math.min(n, set.length - 1)] : low[i];
      }
      return s;
    }
    var a = spell(0), b = spell(1);
    return a === b ? [a] : [a, b];
  }
  api.readings = readings;
  return api;
})();
