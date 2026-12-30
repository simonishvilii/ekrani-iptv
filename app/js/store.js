/* Persistent state: settings + playlists in localStorage, big caches in IndexedDB. */
(function () {
  'use strict';

  var PREFIX = 'ekrani.';

  function load(key, def) {
    try {
      var v = localStorage.getItem(PREFIX + key);
      return v == null ? def : JSON.parse(v);
    } catch (e) { return def; }
  }
  function save(key, val) {
    try { localStorage.setItem(PREFIX + key, JSON.stringify(val)); } catch (e) { console.warn('save failed', key, e); }
  }

  var DEFAULTS = {
    lang: 'ka',
    streamFormat: 'm3u8',   // live streams of Xtream and of Flussonic servers (tv.team): m3u8 | ts
    epgShift: 0,            // hours
    updateHours: 24,        // 0 = every launch
    autoplay: true,
    okMode: 'preview',      // old setting (before 1.3.2), replaced by chOk
    chOk: 'preview',        // auto: preview starts on focus, OK = fullscreen | preview: OK preview, OK again fullscreen | full
    aspect: 'contain',
    pin: '',
    clock: true,            // clock in the corner while watching
    tz: 'auto',             // 'auto' (TV zone) | 'net' (by location) | minutes east of UTC
    // remote buttons while watching live in fullscreen (see Player.ACTIONS)
    k_ok: 'info', k_left: 'list', k_right: 'epg', k_up: 'next', k_down: 'prev',
    k_chup: 'next', k_chdown: 'prev',
    k_red: 'fav', k_green: 'audio', k_yellow: 'last', k_blue: 'restart',
    chScope: 'group',       // CH± / ⬆⬇: group | all | fav
    failNext: true,         // skip a channel that will not play
    ytApiKey: '',           // YouTube Data API v3 key (optional): full channel lists + durations
    ytMinMin: 20,           // YouTube: hide videos shorter than this many minutes (only known with a key)
    ytQuality: 2160         // YouTube player is laid out at this height so YouTube serves up to that quality (0 = YouTube decides)
  };

  var settings = Object.assign({}, DEFAULTS, load('settings', {}));
  // 1.3.2 started channels on focus by default and saved that with the other settings: back to "OK = preview" once
  if (!settings.m133) { settings.chOk = 'preview'; settings.m133 = true; save('settings', settings); }
  // before 1.3.5 OK on the live picture opened the channel list; now it shows the info/progress bar
  if (!settings.m135) { if (settings.k_ok === 'list') settings.k_ok = 'info'; settings.m135 = true; save('settings', settings); }
  // before 1.3.20 yellow/blue were subtitles/picture size (both also in Settings): now the last channel and the programme from its start
  if (!settings.m1320) {
    if (settings.k_yellow === 'subs') settings.k_yellow = 'last';
    if (settings.k_blue === 'aspect') settings.k_blue = 'restart';
    settings.m1320 = true; save('settings', settings);
  }
  var playlists = load('playlists', []);
  var activeId = load('active', playlists.length ? playlists[0].id : null);

  var Store = {
    LOCAL_ID: 'plocal',
    ACC_ID: 'pacc',         // the playlist of the OnTV account (see Account in lan.js)
    get: function (k) { return settings[k]; },
    set: function (k, v) { settings[k] = v; save('settings', settings); },
    def: function (k) { return DEFAULTS[k]; },

    playlists: function () { return playlists; },
    playlist: function (id) {
      for (var i = 0; i < playlists.length; i++) if (playlists[i].id === id) return playlists[i];
      return null;
    },
    active: function () { return Store.playlist(activeId) || playlists[0] || null; },
    setActive: function (id) { activeId = id; save('active', id); },
    savePlaylist: function (pl) {
      if (!pl.id) pl.id = 'p' + Date.now().toString(36);
      var found = false;
      for (var i = 0; i < playlists.length; i++) {
        if (playlists[i].id === pl.id) { playlists[i] = pl; found = true; }
      }
      if (!found) playlists.push(pl);
      save('playlists', playlists);
      if (!activeId || !Store.playlist(activeId)) Store.setActive(pl.id);
      return pl;
    },
    deletePlaylist: function (id) {
      // the playlist file shipped with a test build (App: addLocalPlaylist) is never added again
      if (id === Store.LOCAL_ID) Store.set('localPlGone', true);
      playlists = playlists.filter(function (p) { return p.id !== id; });
      save('playlists', playlists);
      ['fav_live_', 'fav_movie_', 'fav_series_', 'recent_', 'locked_', 'last_', 'chedit_', 'chorder_', 'chaspect_', 'chaudio_', 'reminders_', 'watch_', 'lastplay_', 'archpos_', 'chids_'].forEach(function (k) {
        try { localStorage.removeItem(PREFIX + k + id); } catch (e) { /* ignore */ }
      });
      Cache.remove('pl:' + id);
      Cache.remove('epg:' + id);
      Cache.removePrefix('epgc:' + id + ':');
      if (activeId === id) Store.setActive(playlists.length ? playlists[0].id : null);
    },

    /* playlists come only from the OnTV account: ones added on the TV before 1.3.43 are deleted */
    dropOwn: function () {
      playlists.filter(function (p) { return p.id !== Store.ACC_ID; }).forEach(function (p) { Store.deletePlaylist(p.id); });
    },

    /* the account may not watch any more: its playlist goes, favourites etc. stay for when it is paid again
       (its channel list stays in the cache too: favourites are carried over from it to new addresses) */
    dropAccount: function () {
      playlists = playlists.filter(function (p) { return p.id !== Store.ACC_ID; });
      save('playlists', playlists);
      try { localStorage.removeItem(PREFIX + 'lastplay_' + Store.ACC_ID); } catch (e) { /* ignore */ }
      if (activeId === Store.ACC_ID) Store.setActive(playlists.length ? playlists[0].id : null);
    },

    /* the account may not watch for now: its channel list stays (Data removes the stream addresses), the playlist's address goes */
    lockAccount: function () {
      var p = Store.playlist(Store.ACC_ID);
      if (!p) return;
      p.url = ''; p.off = true;
      save('playlists', playlists);
      try { localStorage.removeItem(PREFIX + 'lastplay_' + Store.ACC_ID); } catch (e) { /* ignore */ }
    },

    /* per-playlist lists */
    list: function (name) {
      var pl = Store.active();
      return pl ? load(name + '_' + pl.id, []) : [];
    },
    setList: function (name, arr) {
      var pl = Store.active();
      if (pl) save(name + '_' + pl.id, arr);
    },
    /* per-playlist key -> value maps */
    map: function (name) {
      var pl = Store.active();
      var m = pl ? load(name + '_' + pl.id, {}) : {};
      return m && typeof m === 'object' && !Array.isArray(m) ? m : {};
    },
    setMap: function (name, m) {
      var pl = Store.active();
      if (pl) save(name + '_' + pl.id, m);
    },
    isFav: function (type, key) { return Store.list('fav_' + type).indexOf(key) >= 0; },
    toggleFav: function (type, key) {
      var l = Store.list('fav_' + type);
      var i = l.indexOf(key);
      if (i >= 0) l.splice(i, 1); else l.unshift(key);
      Store.setList('fav_' + type, l);
      return i < 0;
    },
    pushRecent: function (key) {
      var l = Store.list('recent').filter(function (k) { return k !== key; });
      l.unshift(key);
      Store.setList('recent', l.slice(0, 40));
    },
    isLocked: function (group) {
      var l = Store.list('locked');
      return l.indexOf(group) >= 0;
    },
    toggleLock: function (group) {
      var l = Store.list('locked');
      var i = l.indexOf(group);
      if (i >= 0) l.splice(i, 1); else l.push(group);
      Store.setList('locked', l);
      return i < 0;
    },
    lastChannel: function () { var pl = Store.active(); return pl ? load('last_' + pl.id, null) : null; },
    setLastChannel: function (key) { var pl = Store.active(); if (pl) save('last_' + pl.id, key); },
    /* {key, url, group} of the last live channel: lets the next start begin streaming before the playlist is loaded */
    lastPlay: function () { var pl = Store.active(); return pl ? load('lastplay_' + pl.id, null) : null; },
    setLastPlay: function (o) {
      var pl = Store.active();
      if (!pl) return;
      var old = load('lastplay_' + pl.id, null);
      if (!old || old.url !== o.url) save('lastplay_' + pl.id, o);
    },

    /* VOD resume positions (global for active playlist) */
    positions: function () { return Store.list('pos'); },
    getPos: function (key) {
      var l = Store.positions();
      for (var i = 0; i < l.length; i++) if (l[i].key === key) return l[i];
      return null;
    },
    setPos: function (key, pos, dur, meta) {
      var l = Store.positions().filter(function (p) { return p.key !== key; });
      var finished = dur > 0 && pos > dur * 0.95;
      if (!finished && pos > 30) l.unshift({ key: key, pos: pos, dur: dur, t: Date.now(), meta: meta });
      Store.setList('pos', l.slice(0, 60));
    },
    /* how far an archive programme of a channel was watched: [{key, s (its start), pos (seconds)}] */
    getArchPos: function (key, prog) {
      var l = Store.list('archpos');
      for (var i = 0; i < l.length; i++) if (l[i].key === key && l[i].s === prog.s) return l[i].pos;
      return 0;
    },
    setArchPos: function (key, prog, pos) {
      var l = Store.list('archpos').filter(function (p) { return !(p.key === key && p.s === prog.s); });
      if (pos > 60 && pos < (prog.e - prog.s) / 1000 * 0.95) l.unshift({ key: key, s: prog.s, pos: Math.floor(pos) });
      Store.setList('archpos', l.slice(0, 40));
    }
  };

  /* --- IndexedDB key/value cache for playlists and EPG --- */
  var dbp = null;
  function db() {
    if (dbp) return dbp;
    dbp = new Promise(function (resolve) {
      try {
        var req = indexedDB.open('ekrani', 1);
        req.onupgradeneeded = function () { req.result.createObjectStore('kv'); };
        req.onsuccess = function () { resolve(req.result); };
        req.onerror = function () { resolve(null); };
      } catch (e) { resolve(null); }
    });
    return dbp;
  }
  function tx(mode, fn) {
    return db().then(function (d) {
      if (!d) return null;
      return new Promise(function (resolve) {
        try {
          var t = d.transaction('kv', mode);
          var r = fn(t.objectStore('kv'));
          t.oncomplete = function () { resolve(r && r.result); };
          t.onerror = t.onabort = function () { resolve(null); };
        } catch (e) { resolve(null); }
      });
    });
  }
  var Cache = {
    get: function (k) { return tx('readonly', function (s) { return s.get(k); }); },
    set: function (k, v) { return tx('readwrite', function (s) { return s.put(v, k); }); },
    remove: function (k) { return tx('readwrite', function (s) { return s['delete'](k); }); },
    /* rows: [[key, value], …] in one transaction */
    setMany: function (rows) { return tx('readwrite', function (s) { rows.forEach(function (r) { s.put(r[1], r[0]); }); }); },
    /* walk every key that starts with p: fn(key, value); resolves when done */
    scan: function (p, fn) {
      return db().then(function (d) {
        if (!d) return;
        return new Promise(function (resolve) {
          try {
            var req = d.transaction('kv', 'readonly').objectStore('kv').openCursor(IDBKeyRange.bound(p, p + String.fromCharCode(0xffff)));
            req.onsuccess = function () {
              var c = req.result;
              if (!c) { resolve(); return; }
              if (fn(c.key, c.value) === false) { resolve(); return; }
              c['continue']();
            };
            req.onerror = function () { resolve(); };
          } catch (e) { resolve(); }
        });
      });
    },
    /* delete every key that starts with prefix */
    removePrefix: function (p) { return tx('readwrite', function (s) { return s['delete'](IDBKeyRange.bound(p, p + String.fromCharCode(0xffff))); }); }
  };

  /* --- backup: playlists, settings, favourites … as one short text (taken and given back through the phone page) ---
     "ONTV1.<checksum>.<LZW, base64url>." An M3U channel's key is its address (long, with the token), so channels
     are written as [name, tvgId, group] under the keys 'bk:N'; Data finds them again when the playlist loads. */
  var BK_MAX = 7000;          // the phone form takes 8000 characters
  var BK_LISTS = ['fav_live', 'locked', 'fav_youtube'], BK_MAPS = ['chedit', 'chaspect', 'chaudio'];

  function sum(bytes) {
    var h = 0x811c9dc5;
    for (var i = 0; i < bytes.length; i++) h = Math.imul(h ^ bytes[i], 16777619) >>> 0;
    return h.toString(36);
  }
  function pack(text) {
    var bytes = new TextEncoder().encode(text), dict = {}, n = 256, w = '', out = '', acc = 0, bits = 0, i;
    function put(code) {
      var width = Math.max(9, n.toString(2).length);
      for (var b = width - 1; b >= 0; b--) {
        acc = acc << 1 | code >> b & 1;
        if (++bits === 8) { out += String.fromCharCode(acc); acc = bits = 0; }
      }
    }
    function code(s) { return s.length === 1 ? s.charCodeAt(0) : dict['k' + s]; }
    for (i = 0; i < bytes.length; i++) {
      var c = String.fromCharCode(bytes[i]);
      if (!w || code(w + c) != null) { w += c; continue; }
      put(code(w));
      dict['k' + w + c] = n++;
      w = c;
    }
    if (w) put(code(w));
    if (bits) out += String.fromCharCode(acc << 8 - bits);
    return 'ONTV1.' + sum(bytes) + '.' + btoa(out).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') + '.';
  }
  function unpack(text) {
    var m = /ONTV1\.([0-9a-z]+)\.([\w-]+)\./.exec(String(text || '').replace(/\s+/g, ''));
    if (!m) return null;
    try {
      var bin = atob(m[2].replace(/-/g, '+').replace(/_/g, '/')), dict = [], out = [], prev = null, pos = 0, total = bin.length * 8, i;
      for (;;) {
        // the writer had one entry more than the reader has at this point (none before the first code)
        var width = Math.max(9, (256 + dict.length + (prev ? 1 : 0)).toString(2).length), code = 0;
        if (pos + width > total) break;
        for (i = 0; i < width; i++, pos++) code = code << 1 | bin.charCodeAt(pos >> 3) >> 7 - (pos & 7) & 1;
        var s = code < 256 ? String.fromCharCode(code) : dict[code - 256];
        if (s == null) { if (!prev || code !== 256 + dict.length) return null; s = prev + prev[0]; }
        if (prev) dict.push(prev + s[0]);
        for (i = 0; i < s.length; i++) out.push(s.charCodeAt(i));
        prev = s;
      }
      var bytes = new Uint8Array(out);
      if (sum(bytes) !== m[1]) return null;
      return JSON.parse(new TextDecoder('utf-8').decode(bytes));
    } catch (e) { return null; }
  }

  function isMap(m) { return !!m && typeof m === 'object' && !Array.isArray(m); }
  function kind(v) { return Array.isArray(v) ? 'array' : typeof v; }

  /* ids(playlist): promise of {channel key: [name, tvgId, group]}. Resolves {text, noOrder}, text null when it is too long */
  Store.exportData = function (ids) {
    var d = { v: 1, set: {}, pl: [], act: activeId, yt: load('ytChannels', []) };
    Object.keys(DEFAULTS).forEach(function (k) { if (settings[k] !== DEFAULTS[k]) d.set[k] = settings[k]; });
    return playlists.filter(function (p) { return p.id !== Store.LOCAL_ID && p.id !== Store.ACC_ID; }).reduce(function (chain, p) {
      return chain.then(function () { return p.type === 'xtream' ? {} : ids(p); }).then(function (known) {
        var o = { p: { id: p.id, type: p.type } }, bk = {}, list = [];
        var missing = load('chids_' + p.id, {});
        function key(k) {
          var id = known[k] || missing[k];
          if (!id) return k;
          if (!bk[k]) { bk[k] = 'bk:' + list.length; list.push(id); }
          return bk[k];
        }
        BK_LISTS.concat('chorder').forEach(function (n) {
          var l = load(n + '_' + p.id, []);
          if (l.length) o[n] = n === 'locked' || n === 'fav_youtube' ? l : l.map(key);
          if (n === 'fav_youtube' && l.length) o.favmeta = load('favmeta_' + p.id, undefined);
        });
        BK_MAPS.forEach(function (n) {
          var m = load(n + '_' + p.id, {}), out = {};
          Object.keys(m).forEach(function (k) {
            out[key(k)] = n === 'chedit' && m[k] && m[k].epg ? Object.assign({}, m[k], { epg: key(m[k].epg) }) : m[k];
          });
          if (Object.keys(m).length) o[n] = out;
        });
        o.ids = list;
        d.pl.push(o);
      });
    }, Promise.resolve()).then(function () {
      var text = pack(JSON.stringify(d)), noOrder = false;
      if (text.length > BK_MAX) {
        // a changed channel order names every channel of the playlist: the rest matters more
        d.pl.forEach(function (o) {
          if (!o.chorder) return;
          delete o.chorder;
          noOrder = true;
          var used = JSON.stringify([o.fav_live, o.chedit, o.chaspect, o.chaudio]);
          o.ids = o.ids.map(function (id, i) { return used.indexOf('"bk:' + i + '"') >= 0 ? id : 0; });
        });
        text = pack(JSON.stringify(d));
      }
      return { text: text.length > BK_MAX ? null : text, noOrder: noOrder };
    });
  };

  /* the checked contents of a backup text, or null */
  Store.readBackup = function (text) {
    var d = unpack(text);
    if (!isMap(d) || d.v !== 1 || !isMap(d.set) || !Array.isArray(d.pl)) return null;
    d.pl = d.pl.filter(function (o) {
      return isMap(o) && isMap(o.p) && /^\w+$/.test(o.p.id) && o.p.id !== Store.LOCAL_ID && o.p.id !== Store.ACC_ID && (o.p.type === 'm3u' || o.p.type === 'xtream');
    });
    return d;
  };

  /* replaces the settings, and what belongs to a playlist (favourites …), with those of the backup; the app has to be
     restarted afterwards. Playlists themselves are never taken from it: one that is not on this TV is left out. */
  Store.importData = function (d) {
    var act = activeId;
    var set = { m133: true, m135: true, m1320: true };
    if (settings.localPlGone) set.localPlGone = true;
    Object.keys(DEFAULTS).forEach(function (k) {
      var v = d.set[k];
      if (typeof v === typeof DEFAULTS[k] || (k === 'tz' && typeof v === 'number')) set[k] = v;
    });
    settings = Object.assign({}, DEFAULTS, set);
    save('settings', settings);
    d.pl.forEach(function (o) {
      var p = Store.playlist(o.p.id);
      if (!p) return;
      Store.deletePlaylist(p.id);   // its old favourites etc. go
      Store.savePlaylist(p);
      BK_LISTS.concat('chorder').forEach(function (n) {
        if (Array.isArray(o[n])) save(n + '_' + p.id, o[n].filter(function (x) { return typeof x === 'string'; }));
      });
      BK_MAPS.forEach(function (n) { if (isMap(o[n])) save(n + '_' + p.id, o[n]); });
      if (o.favmeta && kind(o.favmeta) === kind(load('favmeta_' + p.id, o.favmeta))) save('favmeta_' + p.id, o.favmeta);
      var ids = {};
      (Array.isArray(o.ids) ? o.ids : []).forEach(function (id, i) { if (Array.isArray(id)) ids['bk:' + i] = id.map(String); });
      save('chids_' + p.id, ids);
    });
    Store.setActive(Store.playlist(d.act) ? d.act : act);
    if (Array.isArray(d.yt)) save('ytChannels', d.yt.filter(function (c) { return isMap(c) && typeof c.id === 'string'; }));
  };

  I18n.setLang(settings.lang);
  window.Store = Store;
  window.Cache = Cache;
})();
