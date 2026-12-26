/* Title page: what it is, one big "play / continue" button, episodes as compact numbered tiles, similar titles. */
var Details = (function () {
  'use strict';

  var CHUNK = 50;   // long series are shown in parts of 50 episodes

  function hasEpisodes(x) { return !!(x.seasons && x.seasons.length); }

  /* where to go on: { s, e, pos } for a series, { pos } for a film */
  function resumePoint(x) {
    if (!hasEpisodes(x)) {
      var p = Store.pos(Store.key(x.id));
      return { pos: p && !Store.done(p) && p.p > 20 ? p.p : 0, dur: p ? p.d : 0 };
    }
    var h = Store.history.get(x.id), all = Player.episodes(x), i = 0;
    if (h && h.s != null) {
      for (i = 0; i < all.length; i++) if (all[i].s === h.s && all[i].ep.n === h.e) break;
      if (i === all.length) i = 0;
      else if (Store.done(Store.pos(Store.key(x.id, h.s, h.e))) && all[i + 1]) i++;
    }
    var o = Store.pos(Store.key(x.id, all[i].s, all[i].ep.n));
    return { s: all[i].s, e: all[i].ep.n, pos: o && !Store.done(o) && o.p > 20 ? o.p : 0, dur: o ? o.d : 0, started: !!h };
  }

  function play(x, from) {
    var at = from || resumePoint(x);
    Player.open({ item: x, s: at.s, e: at.e, pos: at.pos || 0 });
  }

  // play key on any card: straight to the video
  function playCard(x) {
    App.toast('ირთვება: ' + x.title);
    Api.item(x.id).then(function (full) {
      if (playable(full)) play(full); else App.open('details', x);
    }, function (e) { App.toast(Ui.errorText(e)); });
  }

  function playable(x) { return hasEpisodes(x) || x.players.length > 0; }

  function create(card) {
    var s = { el: U.el('div', 'screen details') }, x = null, season = 0, part = 0, sig = '';
    s.el.innerHTML = '<img class="bd" alt=""><div class="veil"></div><div class="dbody sy" data-top="40" data-bottom="70">' +
      '<div class="dinfo" data-block data-top-snap></div><div class="eps"></div><div class="rel"></div></div>';
    var info = U.$('.dinfo', s.el), eps = U.$('.eps', s.el), rel = U.$('.rel', s.el), bd = U.$('.bd', s.el);
    bd.onload = function () { bd.classList.add('in'); };
    if (card.backdrop) bd.src = card.backdrop;

    function head(d) {
      info.innerHTML = '<div class="h1">' + U.esc(d.title) + '</div>' + (d.en ? '<div class="h2">' + U.esc(d.en) + '</div>' : '') +
        '<div class="meta">' + Ui.meta(d) + '</div>' + (d.genres.length ? '<div class="gen">' + U.esc(d.genres.join(', ')) + '</div>' : '') +
        '<div class="desc">' + U.esc(d.desc || '') + '</div>' +
        (d.cast && d.cast.length ? '<div class="cast"><b>როლებში</b> ' + U.esc(d.cast.slice(0, 6).join(', ')) + '</div>' : '') + '<div class="btns" data-mem></div><div class="left"></div>';
    }

    function buttons() {
      var box = U.$('.btns', info), c = Nav.current(), keep = c && box.contains(c) ? c.getAttribute('data-k') : '';
      box.innerHTML = '';
      function add(k, label, cls, fn, icon) { var b = Ui.button(label, cls, fn, icon); b.setAttribute('data-k', k); box.appendChild(b); }
      var at = playable(x) ? resumePoint(x) : null, name = at && at.s != null ? (x.seasons.length > 1 ? 'სეზონი ' + at.s + ', ' : '') + 'სერია ' + at.e : '';
      if (at) {
        add('play', (at.pos || at.started ? 'განაგრძე' : 'ყურება') + (name ? ' · ' + name : ''), 'primary', function () { play(x); }, 'play');
        if (at.pos) add('again', 'თავიდან', '', function () { play(x, { s: at.s, e: at.e, pos: 0 }); }, 'restart');
      }
      if (x.trailer) add('trailer', 'თრეილერი', at ? '' : 'primary', function () {
        Api.openYoutube(x.trailer).catch(function () { App.toast('თრეილერი ვერ გაიხსნა (საჭიროა YouTube აპი)'); });
      }, 'film');
      var on = Store.saved.has(x.id);
      add('save', on ? 'შენახულია' : 'შენახვა', on ? 'on' : '', function () { App.save(x); buttons(); }, on ? 'bookmarkOn' : 'bookmark');
      U.$('.left', info).innerHTML = !at ? 'ვიდეო ჯერ არ დამატებულა.' :
        at.pos && at.dur ? Ui.progress(at.pos / at.dur) + '<span>დარჩა ' + Math.max(1, Math.round((at.dur - at.pos) / 60)) + ' წთ</span>' : '';
      if (keep) Nav.focus(U.$('[data-k="' + keep + '"]', box) || box.firstChild, { noScroll: true });
    }

    function episodes(focusOn) {
      eps.innerHTML = '';
      if (!hasEpisodes(x)) return;
      var se = x.seasons[season], parts = Math.ceil(se.eps.length / CHUNK), h = Store.history.get(x.id);
      function chips(list, on, pick, cls) {
        var row = U.el('div', 'filters ' + cls);
        row.setAttribute('data-block', '');
        row.setAttribute('data-mem', '');
        list.forEach(function (t, i) {
          var e = Ui.act(U.el('div', 'chip f' + (i === on ? ' on' : ''), '<span>' + t + '</span>'), function () { pick(i); });
          row.appendChild(e);
          if (i === on) row.__last = e;
          if (focusOn === cls && i === on) setTimeout(function () { Nav.focus(e, { noScroll: true }); }, 0);
        });
        eps.appendChild(row);
      }
      if (x.seasons.length > 1) chips(x.seasons.map(function (q) { return 'სეზონი ' + q.n; }), season, function (i) { season = i; part = 0; episodes('sea'); }, 'sea');
      else eps.appendChild(U.el('div', 'stt', 'სერიები'));
      if (parts > 1) {
        var names = [];
        for (var i = 0; i < parts; i++) names.push(se.eps[i * CHUNK].n + '–' + se.eps[Math.min(se.eps.length, (i + 1) * CHUNK) - 1].n);
        chips(names, part, function (j) { part = j; episodes('prt'); }, 'prt');
      }
      var g = U.el('div', 'egrid');
      g.setAttribute('data-mem', '');
      se.eps.slice(part * CHUNK, (part + 1) * CHUNK).forEach(function (ep) {
        var o = Store.pos(Store.key(x.id, se.n, ep.n)), cur = h && h.s === se.n && h.e === ep.n;
        var e = Ui.act(U.el('div', 'ep f' + (cur ? ' cur' : '') + (Store.done(o) ? ' done' : ''), '<b>' + ep.n + '</b><span>' + U.esc(ep.title || 'სერია ' + ep.n) +
          (ep.duration ? '<small>' + U.esc(ep.duration) + '</small>' : '') + '</span>' + (Store.done(o) ? Icons('check') : '') + (Store.done(o) ? '' : Ui.progress(Store.part(o)))),
          function () { var p = Store.pos(Store.key(x.id, se.n, ep.n)); play(x, { s: se.n, e: ep.n, pos: p && !Store.done(p) && p.p > 20 ? p.p : 0 }); });
        g.appendChild(e);
        if (cur) g.__last = e;
      });
      eps.appendChild(g);
    }

    function related() {
      var g = x.genres[0];
      if (!g) return;
      var sec = { series: 'series', anime: 'anime', animation: 'animation', turkish: 'turkish' }[x.type] || 'movies';
      Api.content({ section: sec, genre: Api.genreParam(g), sort: 'popular', limit: 16 }).then(function (r) {
        var list = r.items.filter(function (y) { return y.id !== x.id; });
        if (list.length > 2) rel.appendChild(Ui.shelf('მსგავსი', list.map(function (y) { return Ui.poster(y); })));
      }, function () {});
    }

    function openSeason() {
      if (!hasEpisodes(x)) return;
      var at = resumePoint(x);
      x.seasons.forEach(function (q, i) { if (q.n === at.s) { season = i; q.eps.forEach(function (e, j) { if (e.n === at.e) part = Math.floor(j / CHUNK); }); } });
    }

    function load() {
      head(card);
      U.$('.btns', info).appendChild(Ui.loader());
      Api.item(card.id).then(function (full) {
        x = full;
        head(x);
        if (!card.backdrop && x.backdrop) bd.src = x.backdrop;
        openSeason();
        buttons();
        episodes();
        related();
        sig = mark();
        if (App.isTop(s)) Nav.focus(U.$('.btn', info));
      }).catch(function (e) {
        var b = U.$('.btns', info);
        b.innerHTML = '';
        b.appendChild(Ui.message(Ui.errorText(e), load));
        if (App.isTop(s)) Nav.first();
      });
    }
    function mark() { var h = Store.history.get(card.id); return h ? h.time : 0; }

    s.onKey = function (ev) {
      var c = Nav.current();
      if (ev.keyCode === U.KEY.PLAY && x && playable(x) && !(c && c.__item)) { play(x); return true; }
      return false;
    };
    s.item = function () { return x || card; };
    s.redraw = function () { if (x) buttons(); };
    s.onShow = function (first) {
      if (first) return load();
      // back from the player: the button and the tiles show the new spot
      if (x && mark() !== sig) {
        sig = mark();
        openSeason();
        var inEps = s.last && eps.contains(s.last);
        buttons();
        episodes();
        s.last = inEps ? U.$('.ep.cur', eps) || U.$('.ep', eps) : U.$('.btn', info);
      }
    };
    return s;
  }

  return { create: create, playCard: playCard };
})();
