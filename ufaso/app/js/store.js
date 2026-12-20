/* What the TV remembers (localStorage): watch history, "watch later", settings, kids mode. */
var Store = (function () {
  'use strict';

  var P = 'ufaso_';

  function read(k, def) {
    try { var v = JSON.parse(localStorage.getItem(P + k)); return v == null ? def : v; } catch (e) { return def; }
  }
  function write(k, v) {
    try { localStorage.setItem(P + k, JSON.stringify(v)); } catch (e) { /* storage full */ }
    return v;
  }

  // a small copy of a film / series, enough to draw its card without asking the server
  function card(x) {
    return { kind: x.kind, id: x.kind === 'series' ? x.id : x.uuid, uuid: x.uuid, title: x.title, en: x.en, year: x.year,
      thumb: x.thumb, backdrop: x.backdrop, duration: x.duration, count: x.count, category: x.category, tags: x.tags,
      description: (x.description || '').slice(0, 400) };
  }

  /* ---------- history ---------- */
  // entry: card + { pos, dur, time } ; for series: + { epUuid, epTitle, season, epNum }
  var history = {
    all: function () { return read('history', []); },
    get: function (id) {
      var a = read('history', []);
      for (var i = 0; i < a.length; i++) if (a[i].id === id) return a[i];
      return null;
    },
    save: function (e) {
      var a = read('history', []).filter(function (x) { return x.id !== e.id; });
      e.time = Date.now();
      a.unshift(e);
      write('history', a.slice(0, 80));
    },
    remove: function (id) { write('history', read('history', []).filter(function (x) { return x.id !== id; })); },
    clear: function () { write('history', []); write('pos', {}); },
    // left to watch: a series always, a film unless only the last minutes are left
    unfinished: function () {
      return read('history', []).filter(function (x) {
        if (x.kind === 'series') return true;
        return x.pos > 30 && (!x.dur || x.pos < x.dur - 180);
      });
    }
  };

  // position in every video watched (episodes too), by uuid
  function pos(uuid, value, dur) {
    var m = read('pos', {});
    if (arguments.length > 1) {
      if (value == null) delete m[uuid];
      else m[uuid] = { p: Math.floor(value), d: Math.floor(dur || 0), t: Date.now() };
      var keys = Object.keys(m);
      if (keys.length > 400) {
        keys.sort(function (a, b) { return m[a].t - m[b].t; });
        keys.slice(0, keys.length - 400).forEach(function (k) { delete m[k]; });
      }
      write('pos', m);
      return;
    }
    return m[uuid] || null;
  }

  /* ---------- watch later ---------- */
  var later = {
    all: function () { return read('later', []); },
    has: function (id) { return read('later', []).some(function (x) { return x.id === id; }); },
    toggle: function (x) {
      var c = card(x), a = read('later', []);
      var had = a.some(function (y) { return y.id === c.id; });
      a = a.filter(function (y) { return y.id !== c.id; });
      if (!had) a.unshift(c);
      write('later', a.slice(0, 200));
      return !had;
    }
  };

  /* ---------- settings ---------- */
  var DEFAULTS = { autoNext: true, quality: 'auto', overscan: 0, subs: true, anim: true };
  function pref(name, value) {
    var all = read('prefs', {});
    if (arguments.length > 1) { all[name] = value; write('prefs', all); return value; }
    return all[name] == null ? DEFAULTS[name] : all[name];
  }

  /* ---------- kids mode (PIN protected) ---------- */
  function kids() { return !!read('kidsPin', ''); }
  function kidsOn(pin) { write('kidsPin', String(pin)); }
  function kidsOff(pin) {
    if (String(pin) !== String(read('kidsPin', ''))) return false;
    write('kidsPin', '');
    return true;
  }

  // in kids mode only animations show up in the lists kept on the TV
  function kidsOk(x) { return !kids() || (x.kind !== 'series' && x.category === 24); }

  return { card: card, history: history, pos: pos, later: later, pref: pref, kids: kids, kidsOn: kidsOn, kidsOff: kidsOff, kidsOk: kidsOk,
    get: read, set: write };
})();
