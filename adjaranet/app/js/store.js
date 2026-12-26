/* What the TV remembers (localStorage): history, saved titles, watched episodes, settings, cached rows. */
var Store = (function () {
  'use strict';

  var P = 'adj_';
  var mem = {};   // parsed copies: localStorage + JSON.parse on every card would be slow

  function read(k, def) {
    if (!(k in mem)) {
      try { mem[k] = JSON.parse(localStorage.getItem(P + k)); } catch (e) { mem[k] = null; }
    }
    return mem[k] == null ? def : mem[k];
  }
  function write(k, v) {
    mem[k] = v;
    try { localStorage.setItem(P + k, JSON.stringify(v)); } catch (e) {
      // full: the cached rows can always be fetched again
      try { localStorage.removeItem(P + 'rows'); localStorage.setItem(P + k, JSON.stringify(v)); } catch (e2) { /* give up */ }
    }
  }

  // enough of a title to draw its card and the stage without asking the server
  function card(x) {
    return { id: x.id, title: x.title, en: x.en, year: x.year, type: x.type, rating: x.rating, genres: x.genres,
      country: x.country, duration: x.duration, poster: x.poster, backdrop: x.backdrop, ep: x.ep, trailer: x.trailer,
      desc: (x.desc || '').slice(0, 320) };
  }

  /* entry: card + { pos, dur, s, e, time }; s / e only for series */
  var history = {
    all: function () { return read('history', []); },
    get: function (id) { return history.all().filter(function (x) { return x.id === id; })[0] || null; },
    save: function (x, st) {
      var c = card(x);
      c.pos = Math.floor(st.pos || 0); c.dur = Math.floor(st.dur || 0); c.s = st.s; c.e = st.e; c.time = Date.now();
      write('history', [c].concat(history.all().filter(function (y) { return y.id !== c.id; })).slice(0, 100));
    },
    remove: function (id) { write('history', history.all().filter(function (x) { return x.id !== id; })); },
    clear: function () { write('history', []); write('pos', {}); }
  };

  // position in a film ("<id>") or an episode ("<id>:s1e4"): { p, d, t }
  function key(id, s, e) { return s == null ? String(id) : id + ':s' + s + 'e' + e; }
  function pos(k) { return read('pos', {})[k] || null; }
  function setPos(k, p, d) {
    var m = read('pos', {});
    m[k] = { p: Math.floor(p), d: Math.floor(d || 0), t: Date.now() };
    var ks = Object.keys(m);
    if (ks.length > 600) ks.sort(function (a, b) { return m[a].t - m[b].t; }).slice(0, ks.length - 600).forEach(function (x) { delete m[x]; });
    write('pos', m);
  }
  // watched to the end: all but the last 4 % (or 3 minutes) is behind
  function done(o) { return !!(o && o.d && o.p >= Math.min(o.d * 0.96, Math.max(o.d - 180, o.d * 0.9))); }
  function part(o) { return o && o.d ? U.clamp(o.p / o.d, 0, 1) : 0; }

  // still worth a place in "continue watching"
  function unfinished() {
    return history.all().filter(function (x) {
      return x.s != null || !done({ p: x.pos, d: x.dur });
    });
  }

  var saved = {
    all: function () { return read('saved', []); },
    has: function (id) { return saved.all().some(function (x) { return x.id === id; }); },
    toggle: function (x) {
      var had = saved.has(x.id), rest = saved.all().filter(function (y) { return y.id !== x.id; });
      write('saved', had ? rest : [card(x)].concat(rest).slice(0, 300));
      return !had;
    }
  };

  var DEFAULTS = { autoNext: true, quality: 'auto', popups: false, anim: true, kb: 'ka' };
  function pref(name, value) {
    var all = read('prefs', {});
    if (arguments.length > 1) { all[name] = value; write('prefs', all); return value; }
    return all[name] == null ? DEFAULTS[name] : all[name];
  }

  return { card: card, history: history, unfinished: unfinished, key: key, pos: pos, setPos: setPos, done: done, part: part,
    saved: saved, pref: pref, get: read, set: write };
})();
