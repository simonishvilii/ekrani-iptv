/*
 * The "players" field of /movie/get and the watch history.
 *   movie:  { "1": { "GEO": { "HD": url, "SD": url }, "ENG": {...} }, "1000": ... }
 *   series: { "1": { "1": [ { title, languages: { GEO: { HD: url } } }, ... ], "2": [...] } }
 */
var Media = (function () {
  'use strict';

  var LANG = { GEO: 'ქართული', ENG: 'ინგლისური', RUS: 'რუსული', TUR: 'თურქული', ORIG: 'ორიგინალი' };
  var LANG_ORDER = ['GEO', 'ENG', 'RUS'];

  function langName(code) { return LANG[code] || code; }

  // a real stream address (an announced film has the word "announce" in its place)
  function isUrl(u) { return typeof u === 'string' && /^https?:\/\//i.test(u); }

  // { GEO: { HD, SD } } -> [{ code, name, qualities: [{ q, url }] }] (only the ones with a link)
  function langList(languages) {
    var out = [];
    Object.keys(languages || {}).forEach(function (code) {
      var qs = languages[code], list = [];
      if (typeof qs === 'string') { if (isUrl(qs)) list.push({ q: 'HD', url: qs }); }
      else Object.keys(qs || {}).forEach(function (q) { if (isUrl(qs[q])) list.push({ q: q, url: qs[q] }); });
      // HD and SD are sometimes the same file
      if (list.length === 2 && list[0].url === list[1].url) list.length = 1;
      if (list.length) out.push({ code: code, name: langName(code), qualities: list });
    });
    out.sort(function (a, b) {
      var ia = LANG_ORDER.indexOf(a.code), ib = LANG_ORDER.indexOf(b.code);
      return (ia < 0 ? 9 : ia) - (ib < 0 ? 9 : ib);
    });
    return out;
  }

  // episode stream ".../EP1_GEO/index.m3u8" -> ".../EP1_GEO/thumbnail_sm.webp"
  function epThumb(url) {
    if (!url) return '';
    return url.split('?')[0].replace(/[^\/]*$/, 'thumbnail_sm.webp');
  }

  function parse(movie) {
    var players = {};
    try { players = typeof movie.players === 'string' ? JSON.parse(movie.players || '{}') : (movie.players || {}); } catch (e) { players = {}; }
    var keys = Object.keys(players).filter(function (k) { return k !== '1000'; });
    var root = players[keys[0]] || {};
    var seasonKeys = Object.keys(root).filter(function (k) { return /^\d+$/.test(k) && Array.isArray(root[k]); });
    // announce: not out yet (only a trailer); the players field says "announce" instead of links
    var res = { series: false, langs: [], seasons: [], announce: /"announce"/i.test(JSON.stringify(players)) };
    if (seasonKeys.length) {
      res.series = true;
      seasonKeys.sort(function (a, b) { return a - b; });
      seasonKeys.forEach(function (sk) {
        var eps = [];
        root[sk].forEach(function (e, i) {
          var langs = langList(e && e.languages);
          if (!langs.length) return;
          eps.push({ season: +sk, index: i, number: i + 1, title: U.decode((e.title || '').trim()),
            langs: langs, thumb: epThumb(langs[0].qualities[0].url) });
        });
        if (eps.length) res.seasons.push({ number: +sk, episodes: eps });
      });
    } else {
      res.langs = langList(root);
    }
    return res;
  }

  /* ---------- watch history (localStorage) ---------- */
  var KEY = 'croco_watch_history';
  var MAX = 60;

  function readAll() {
    try { var a = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; }
  }
  function writeAll(a) {
    try { localStorage.setItem(KEY, JSON.stringify(a.slice(0, MAX))); } catch (e) { /* storage full */ }
  }

  var history = {
    all: function () { return readAll(); },
    get: function (id) {
      var a = readAll();
      for (var i = 0; i < a.length; i++) if (String(a[i].id) === String(id)) return a[i];
      return null;
    },
    // entry: { id, name, name_eng, thumbnail_url, poster_url, type, imdb, year, season, episode, pos, dur, lang }
    save: function (entry) {
      var a = readAll().filter(function (x) { return String(x.id) !== String(entry.id); });
      entry.time = Date.now();
      a.unshift(entry);
      writeAll(a);
    },
    remove: function (id) { writeAll(readAll().filter(function (x) { return String(x.id) !== String(id); })); },
    // something left to watch (not the last minutes of a film)
    unfinished: function () {
      return readAll().filter(function (x) { return x.pos > 30 && (!x.dur || x.pos < x.dur - 120 || x.season); });
    }
  };

  /* ---------- settings ---------- */
  function pref(name, value) {
    var k = 'croco_' + name;
    if (arguments.length > 1) { try { localStorage.setItem(k, JSON.stringify(value)); } catch (e) { /* ignore */ } return value; }
    try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; }
  }

  return { parse: parse, langName: langName, history: history, pref: pref };
})();
