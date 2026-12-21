/*
 * ufasofilmebi.net is a PeerTube server: its REST API sends CORS headers, so the TV app talks to it
 * directly (no service needed). Films are videos, series are video playlists, genres are tags.
 */
var Api = (function () {
  'use strict';

  var HOST = 'https://ufasofilmebi.net';
  var BASE = HOST + '/api/v1';
  var CONFIG_URL = HOST + '/appebi/apisganaxleba.json';

  // categories of the server (GET /videos/categories)
  var CAT = { SERIES: 23, ANIM: 24, DOC: 25, LIVE: 26, NATIVE: 29, FILMS: 30, COLLECTIONS: 277, THRILLERS: 287 };

  // genres are tags; a few have two spellings on the server
  var GENRES = [
    { name: 'დრამა', tags: ['დრამა'] },
    { name: 'ისტორიული', tags: ['ისტორიული'] },
    { name: 'ბიოგრაფიული', tags: ['ბიოგრაფიული'] },
    { name: 'თრილერი', tags: ['თრილერი', 'ტრილერი'] },
    { name: 'კომედია', tags: ['კომედია'] },
    { name: 'კრიმინალური', tags: ['კრიმინალური'] },
    { name: 'საოჯახო', tags: ['საოჯახო'] },
    { name: 'მძაფრსიუჟეტიანი', tags: ['მძაფრსიუჟეტიანი', 'მძაფრ-სიუჟეტიანი'] },
    { name: 'სათავგადასავლო', tags: ['სათავგადასავლო'] },
    { name: 'რომანტიკული', tags: ['რომანტიკული'] },
    { name: 'დეტექტივი', tags: ['დეტექტივი'] },
    { name: 'ფანტასტიკა', tags: ['ფანტასტიკა'] },
    { name: 'საშინელება', tags: ['საშინელება'] },
    { name: 'მისტიკა', tags: ['მისტიკა'] },
    { name: 'ანიმაცია', tags: ['ანიმაცია', 'ანიმაციური'] },
    { name: 'ფენტეზი', tags: ['ფენტეზი'] },
    { name: 'მელოდრამა', tags: ['მელოდრამა'] },
    { name: 'საომარი', tags: ['საომარი'] },
    { name: 'ანიმე', tags: ['ანიმე'] },
    { name: 'სპორტული', tags: ['სპორტული'] },
    { name: 'მუსიკალური', tags: ['მუსიკალური', 'მიუზიკლი'] },
    { name: 'დოკუმენტური', tags: ['დოკუმენტური'] },
    { name: 'საბავშვო', tags: ['საბავშვო'] },
    { name: 'ვესტერნი', tags: ['ვესტერნი'] }
  ];
  var KIDS_TAGS = ['ანიმაცია', 'ანიმაციური', 'საბავშვო', 'ანიმე'];

  var SORTS = [
    { key: '-publishedAt', label: 'ახლახან დამატებული' },
    { key: '-trending', label: 'ახლა ტრენდშია' },
    { key: '-views', label: 'ყველაზე ნახული' },
    { key: '-likes', label: 'ყველაზე მოწონებული' },
    { key: '-originallyPublishedAt', label: 'უახლესი' },
    { key: 'name', label: 'სახელით ა-ჰ' },
    { key: '-duration', label: 'ყველაზე ხანგრძლივი' }
  ];

  var cache = {};

  // wait ms, but stop waiting as soon as the TV reports it is back online
  function pause(ms) {
    return new Promise(function (r) {
      var done = false;
      function go() { if (done) return; done = true; window.removeEventListener('online', go); r(); }
      window.addEventListener('online', go);
      setTimeout(go, ms);
    });
  }

  function query(params) {
    var out = [];
    Object.keys(params || {}).forEach(function (k) {
      var v = params[k];
      if (v == null || v === '') return;
      if (Array.isArray(v)) v.forEach(function (x) { out.push(encodeURIComponent(k) + '=' + encodeURIComponent(x)); });
      else out.push(encodeURIComponent(k) + '=' + encodeURIComponent(v));
    });
    return out.length ? '?' + out.join('&') : '';
  }

  // GET with a timeout, a retry and a short cache (the server answers 429 when asked too fast)
  function get(url, ttl) {
    var c = cache[url];
    if (c && Date.now() - c.t < (ttl || 120000)) return Promise.resolve(c.v);
    function once() {
      return new Promise(function (resolve, reject) {
        var x = new XMLHttpRequest();
        x.open('GET', url, true);
        x.timeout = 20000;
        x.setRequestHeader('Accept', 'application/json');
        x.onload = function () {
          if (x.status >= 200 && x.status < 300) {
            try { resolve(JSON.parse(x.responseText)); } catch (e) { reject(new Error('json')); }
          } else {
            var err = new Error('http ' + x.status);
            err.status = x.status;
            reject(err);
          }
        };
        x.onerror = function () { var e = new Error('network'); e.status = 0; reject(e); };
        x.ontimeout = function () { var e = new Error('timeout'); e.status = 0; e.timeout = true; reject(e); };
        x.send();
      });
    }
    // right after the TV wakes up the network is not ready yet: keep trying for about half a minute
    var waits = [1000, 2000, 4000, 8000, 12000];
    function attempt(n) {
      return once().catch(function (e) {
        e.url = url;
        if (e.status && e.status < 500 && e.status !== 429) throw e;
        if (n >= waits.length || (e.status && n >= 2)) throw e;
        return pause(e.status === 429 ? 2500 : waits[n]).then(function () { return attempt(n + 1); });
      });
    }
    return attempt(0).then(function (v) {
      cache[url] = { t: Date.now(), v: v };
      return v;
    });
  }

  function post(url, body) {
    return new Promise(function (resolve) {
      try {
        var x = new XMLHttpRequest();
        x.open('POST', url, true);
        x.timeout = 15000;
        x.setRequestHeader('Content-Type', 'application/json');
        x.onloadend = function () { resolve(x.status); };
        x.send(JSON.stringify(body || {}));
      } catch (e) { resolve(0); }
    });
  }

  /* ---------- kids mode filter ---------- */
  function kidsLimit(p) {
    if (!Store.kids()) return p;
    p.categoryOneOf = [CAT.ANIM];
    return p;
  }

  /* ---------- videos ---------- */
  // o: { category, categories, genre (GENRES item), year, sort, start, count, live }
  function videos(o) {
    o = o || {};
    var p = { start: o.start || 0, count: o.count || 24, sort: o.sort || '-publishedAt', nsfw: 'false', isLocal: 'true' };
    if (o.categories) p.categoryOneOf = o.categories;
    else if (o.category) p.categoryOneOf = [o.category];
    if (o.genre) p.tagsOneOf = o.genre.tags;
    // a genre on its own means films: series episodes carry genre tags too
    if (o.genre && !p.categoryOneOf) p.categoryOneOf = [CAT.FILMS, CAT.NATIVE, CAT.ANIM, CAT.DOC, CAT.THRILLERS, CAT.COLLECTIONS];
    if (o.year) p.tagsAllOf = [String(o.year)];
    if (o.live) p.isLive = 'true';
    if (o.skipCount) p.skipCount = 'true';
    kidsLimit(p);
    return get(BASE + '/videos' + query(p)).then(function (r) {
      return { total: r.total || 0, data: (r.data || []).map(Model.video) };
    });
  }

  function video(id) {
    return get(BASE + '/videos/' + encodeURIComponent(id), 60000).then(Model.video);
  }

  function captions(id) {
    return get(BASE + '/videos/' + encodeURIComponent(id) + '/captions', 600000).then(function (r) {
      return (r.data || []).map(function (c) {
        return { lang: c.language ? c.language.id : '', label: c.language ? c.language.label : '',
          url: c.fileUrl || (c.captionPath ? HOST + c.captionPath : '') };
      }).filter(function (c) { return c.url; });
    }).catch(function () { return []; });
  }

  // films like this one: same first genre, the film itself left out
  function similar(v) {
    var g = null;
    (v.tags || []).some(function (t) {
      for (var i = 0; i < GENRES.length; i++) if (GENRES[i].tags.indexOf(t) >= 0) { g = GENRES[i]; return true; }
      return false;
    });
    var o = { count: 20, sort: '-trending', genre: g };
    if (v.category && v.category !== CAT.SERIES) o.category = v.category;
    return videos(o).then(function (r) {
      return r.data.filter(function (x) { return x.uuid !== v.uuid; });
    });
  }

  /* ---------- series (playlists) ---------- */
  function seriesList(o) {
    o = o || {};
    var p = { start: o.start || 0, count: o.count || 24, sort: o.sort || '-updatedAt', playlistType: 1 };
    return get(BASE + '/video-playlists' + query(p)).then(function (r) {
      return { total: r.total || 0, data: (r.data || []).filter(function (x) { return x.videosLength > 0; }).map(Model.series) };
    });
  }

  function series(id) {
    return get(BASE + '/video-playlists/' + encodeURIComponent(id), 120000).then(Model.series);
  }

  // every episode of a playlist (100 per page)
  function episodes(id) {
    var all = [];
    function page(start) {
      return get(BASE + '/video-playlists/' + encodeURIComponent(id) + '/videos' + query({ start: start, count: 100 }), 120000).then(function (r) {
        (r.data || []).forEach(function (el) { if (el.video) all.push(Model.video(el.video)); });
        var got = start + (r.data || []).length;
        if ((r.data || []).length && got < (r.total || 0) && got < 1000) return page(got);
        return all;
      });
    }
    return page(0).then(Model.seasons);
  }

  /* ---------- search ---------- */
  function search(text, o) {
    o = o || {};
    var p = { search: text, start: o.start || 0, count: o.count || 30, sort: '-match', nsfw: 'false' };
    kidsLimit(p);
    return get(BASE + '/search/videos' + query(p)).then(function (r) {
      return { total: r.total || 0, data: (r.data || []).map(Model.video) };
    });
  }
  function searchSeries(text) {
    if (Store.kids()) return Promise.resolve({ total: 0, data: [] });
    return get(BASE + '/search/video-playlists' + query({ search: text, count: 20 })).then(function (r) {
      return { total: r.total || 0, data: (r.data || []).filter(function (x) { return x.videosLength > 0; }).map(Model.series) };
    });
  }

  /* ---------- views (the server counts them like the website does) ---------- */
  function view(uuid, t) {
    return post(BASE + '/videos/' + encodeURIComponent(uuid) + '/views', { currentTime: Math.floor(t || 0) });
  }

  /* ---------- app config (update notice, maintenance) ---------- */
  function appConfig() {
    return get(CONFIG_URL + '?t=' + Math.floor(Date.now() / 600000), 600000);
  }

  function abs(path) {
    if (!path) return '';
    return /^https?:/i.test(path) ? path : HOST + path;
  }

  return { HOST: HOST, CAT: CAT, GENRES: GENRES, KIDS_TAGS: KIDS_TAGS, SORTS: SORTS,
    videos: videos, video: video, captions: captions, similar: similar,
    seriesList: seriesList, series: series, episodes: episodes,
    search: search, searchSeries: searchSeries, view: view, appConfig: appConfig, abs: abs };
})();

/* Turns server objects into what the screens need. */
var Model = (function () {
  'use strict';

  // "ერთი გასროლა ქართულად / One Shot (2021)" -> { ka: "ერთი გასროლა", en: "One Shot", year: 2021 }
  function splitName(name) {
    name = U.decode(name || '').replace(/\s+/g, ' ').trim();
    var year = 0, m = name.match(/\((\d{4})\)/) || name.match(/\[(\d{4})\]/) || name.match(/\b(19[2-9]\d|20[0-4]\d)\b/);
    if (m) year = +m[1];
    var parts = name.split(/\s+\/\s+/);
    function clean(s) {
      return (s || '')
        .replace(/\((ქართულად|qartulad)\)/gi, '')
        .replace(/\s*ქართულად\s*/g, ' ')
        .replace(/\(\d{4}\)|\[\d{4}\]/g, '')
        .replace(/^\s*\[[^\]]*\]\s*/, '')
        .replace(/^\s*სერიალი\s+/, '')
        .replace(/\s*[-–]\s*(სრული ქართული ფილმი|ყველა სერია!?|სეზონი \d+ ყველა სერია)\s*$/i, '')
        .replace(/\s*(ყველა სერია|ყველა სეზონი)\s*!?\s*$/i, '')
        .replace(/\s{2,}/g, ' ').replace(/^[\s\-–\/]+|[\s\-–\/]+$/g, '');
    }
    var ka = clean(parts[0]), en = parts.length > 1 ? clean(parts.slice(1).join(' / ')) : '';
    if (!ka) { ka = en; en = ''; }
    return { ka: ka || name, en: en, year: year };
  }

  // "4x66 ...", "ვამპირის_დღიურები_5x10", "სეზონი 2 I სერია 5", "| სეზონი 1 | სერია 6 |", "სერია 7" -> { s, e }
  function episodeOf(name) {
    var m = name.match(/(?:^|[^\d])(\d{1,2})\s*[xX×хХ]\s*(\d{1,4})(?!\d)/);
    if (m) return { s: +m[1], e: +m[2] };
    m = name.match(/სეზონი?\s*(\d{1,2}).{0,14}?სერია\s*(\d{1,4})/);
    if (m) return { s: +m[1], e: +m[2] };
    m = name.match(/(\d{1,2})\s*სეზონი?.{0,14}?(\d{1,4})\s*სერია/);
    if (m) return { s: +m[1], e: +m[2] };
    m = name.match(/\bS(\d{1,2})\s*E(\d{1,4})\b/i);
    if (m) return { s: +m[1], e: +m[2] };
    m = name.match(/სერია\s*(\d{1,4})|მე-(\d{1,4})\s*სერია|(\d{1,4})\s*სერია/);
    if (m) return { s: 0, e: +(m[1] || m[2] || m[3]) };
    return null;
  }

  // "1x2 მობლენდი ქართულად — თავსატეხი / MobLand (2025)" -> "თავსატეხი"; "| სერია 2 | დიოსკურები" -> "დიოსკურები"
  function episodeTitle(name) {
    var m = name.match(/[—–]\s*([^\/|]+?)\s*(?:\/|$)/) || name.match(/სერია\s*\d+\s*\|\s*([^\/|]+?)\s*$/);
    if (!m) return '';
    var t = m[1].replace(/\((ქართულად)\)/g, '').replace(/\(\d{4}\)/g, '').trim();
    return /^(სერიალის დასასრული)$/.test(t) ? t : (t.length > 1 && t.length < 80 ? t : '');
  }

  function pickThumb(list, minW, square) {
    var best = null;
    (list || []).forEach(function (t) {
      var sq = t.aspectRatio === '1:1';
      if (!!square !== sq) return;
      if (!best || (best.width < minW && t.width > best.width) || (t.width >= minW && t.width < best.width)) best = t;
    });
    return best ? best.fileUrl : '';
  }

  function video(v) {
    var n = splitName(v.name);
    var thumbs = v.thumbnails || [];
    return {
      kind: 'video',
      id: v.id, uuid: v.uuid || v.shortUUID, shortUUID: v.shortUUID,
      name: v.name, title: n.ka, en: n.en, year: n.year,
      ep: episodeOf(U.decode(v.name || '')),
      epTitle: episodeTitle(U.decode(v.name || '')),
      category: v.category ? v.category.id : 0, categoryLabel: v.category ? v.category.label : '',
      description: U.decode(v.description || v.truncatedDescription || ''),
      duration: v.duration || 0, views: v.views || 0, likes: v.likes || 0, isLive: !!v.isLive,
      tags: v.tags || [],
      thumb: pickThumb(thumbs, 480) || Api.abs(v.thumbnailPath),
      backdrop: pickThumb(thumbs, 1280) || Api.abs(v.previewPath) || Api.abs(v.thumbnailPath),
      poster: pickThumb(thumbs, 600, true),
      publishedAt: v.publishedAt,
      hls: v.streamingPlaylists && v.streamingPlaylists[0] ? {
        master: v.streamingPlaylists[0].playlistUrl,
        files: (v.streamingPlaylists[0].files || []).map(function (f) {
          return { res: f.resolution ? f.resolution.id : 0, url: f.playlistUrl, mp4: f.fileUrl };
        }).filter(function (f) { return f.res > 0; }).sort(function (a, b) { return b.res - a.res; })
      } : null,
      mp4: (v.files || []).filter(function (f) { return f.resolution && f.resolution.id > 0; })
        .sort(function (a, b) { return b.resolution.id - a.resolution.id; })
        .map(function (f) { return { res: f.resolution.id, url: f.fileUrl }; }),
      full: !!(v.streamingPlaylists || v.files)
    };
  }

  function series(p) {
    var n = splitName(p.displayName);
    return {
      kind: 'series',
      id: p.uuid || p.shortUUID, shortUUID: p.shortUUID,
      name: p.displayName, title: n.ka, en: n.en, year: n.year,
      description: U.decode(p.description || ''),
      count: p.videosLength || 0,
      thumb: pickThumb(p.thumbnails, 480) || Api.abs(p.thumbnailPath),
      backdrop: pickThumb(p.thumbnails, 1280) || Api.abs(p.thumbnailPath),
      updatedAt: p.updatedAt
    };
  }

  // episodes -> [{ number, episodes: [...] }], sorted. An episode without a number goes after the one before it.
  function seasons(list) {
    var map = {}, order = [], lastS = 1, lastE = 0;
    list.forEach(function (v) {
      var s, e;
      if (v.ep) { s = v.ep.s || lastS; e = v.ep.e; }
      else { s = lastS; e = lastE + 1; }
      lastS = s; lastE = e;
      v.season = s;
      v.epNum = e;
      if (!map[s]) { map[s] = []; order.push(s); }
      // the same episode twice in a playlist: keep one
      if (map[s].some(function (x) { return x.uuid === v.uuid; })) return;
      map[s].push(v);
    });
    order.sort(function (a, b) { return a - b; });
    return order.map(function (s) {
      var eps = map[s];
      eps.sort(function (a, b) { return a.epNum - b.epNum; });
      return { number: s, episodes: eps };
    });
  }

  function genresOf(v) {
    var out = [];
    (v.tags || []).forEach(function (t) {
      Api.GENRES.forEach(function (g) { if (g.tags.indexOf(t) >= 0 && out.indexOf(g.name) < 0) out.push(g.name); });
    });
    return out;
  }

  return { video: video, series: series, seasons: seasons, splitName: splitName, episodeOf: episodeOf, genresOf: genresOf };
})();
