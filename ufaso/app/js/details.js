/* Film page and series page, and starting playback of either. */
var Details = (function () {
  'use strict';

  function idOf(x) { return x.kind === 'series' ? x.id : x.uuid; }

  function head(x) {
    var el = U.el('div', 'screen sy details');
    el.setAttribute('data-top', '40');
    el.setAttribute('data-bottom', '50');
    var bg = U.el('div', 'backdrop fixed', '<img class="on" alt=""><div class="bshade"></div>');
    U.$('img', bg).src = x.backdrop || x.thumb || '';
    el.appendChild(bg);
    var info = U.el('div', 'dinfo');
    info.setAttribute('data-block', '');
    info.setAttribute('data-top-snap', '');
    info.innerHTML = '<div class="kick"></div><div class="htitle"></div><div class="hsub"></div><div class="hmeta"></div><div class="hdesc long"></div>';
    var btns = U.el('div', 'hbtns');
    btns.setAttribute('data-mem', '');
    info.appendChild(btns);
    var note = U.el('div', 'dnote');
    info.appendChild(note);
    el.appendChild(info);
    return { el: el, bg: bg, info: info, btns: btns, note: note };
  }

  function fill(h, x, kicker, meta) {
    U.$('.kick', h.info).innerHTML = kicker;
    U.$('.htitle', h.info).textContent = x.title;
    U.$('.hsub', h.info).textContent = [x.en, x.year].filter(Boolean).join(' · ');
    U.$('.hmeta', h.info).innerHTML = meta.join('');
    U.$('.hdesc', h.info).textContent = x.description || '';
  }

  function laterBtn(x, rerender) {
    var on = Store.later.has(idOf(x));
    var b = Cards.button(on ? 'სიაშია' : 'მოგვიანებით', on ? 'on' : '', function () {
      var now = Store.later.toggle(x);
      App.toast(now ? 'დაემატა „მოგვიანებით სანახავში"' : 'ამოიშალა „მოგვიანებით სანახავიდან"');
      rerender();
    }, on ? 'bookmarkOn' : 'bookmark');
    b.setAttribute('data-k', 'later');
    return b;
  }

  function keepFocus(box, fn) {
    var k = Nav.current() && box.contains(Nav.current()) ? Nav.current().getAttribute('data-k') : null;
    fn();
    if (k) Nav.focus(box.querySelector('[data-k="' + k + '"]') || box.querySelector('.f'), { noScroll: true });
  }

  /* ---------------- film ---------------- */
  function video(v) {
    var h = head(v);
    var full = v.full ? v : null;
    var simBox = U.el('div', '');
    h.el.appendChild(simBox);

    function render() {
      var x = full || v;
      var meta = [];
      if (x.duration) meta.push('<span>' + Icons('clock') + ' ' + Cards.dur(x.duration) + '</span>');
      if (x.views) meta.push('<span>' + Icons('eye') + ' ' + x.views + '</span>');
      Model.genresOf(x).slice(0, 4).forEach(function (g) { meta.push('<span class="g">' + U.esc(g) + '</span>'); });
      fill(h, x, U.esc(x.categoryLabel || 'ფილმი'), meta);
      keepFocus(h.btns, function () {
        h.btns.innerHTML = '';
        var p = Store.pos(x.uuid);
        var resume = p && p.p > 30 && (!p.d || p.p < p.d - 60);
        var pb = Cards.button(resume ? 'გაგრძელება' : 'ყურება', 'primary', function () { startFilm(x, resume ? p.p : 0); }, 'play');
        pb.setAttribute('data-k', 'play');
        h.btns.appendChild(pb);
        if (resume) {
          var again = Cards.button('თავიდან', '', function () { startFilm(x, 0); }, 'restart');
          again.setAttribute('data-k', 'again');
          h.btns.appendChild(again);
        }
        h.btns.appendChild(laterBtn(x, render));
        h.note.textContent = resume ? 'გაჩერდა ' + U.time(p.p) + '-ზე' + (p.d ? ' · დაგრჩათ ' + Cards.dur(p.d - p.p) : '') : '';
      });
    }

    function startFilm(x, pos) { Player.open({ video: x, position: pos }); }

    function loadSimilar(x) {
      Api.similar(x).then(function (list) {
        if (!list.length) return;
        simBox.innerHTML = '';
        simBox.appendChild(Cards.shelf({ title: 'მსგავსი ფილმები', items: list.map(function (s) { return Cards.video(s); }) }));
      }).catch(function () { /* the page works without them */ });
    }

    var screen = {
      el: h.el, side: null,
      onShow: function (first) {
        render();
        if (first) {
          Nav.focus(h.btns.querySelector('.btn'));
          Api.video(v.uuid).then(function (x) {
            full = x;
            render();
            loadSimilar(x);
          }).catch(function (e) {
            if (!v.title) h.note.textContent = Cards.errorText(e);
            loadSimilar(v);
          });
        }
      }
    };
    return screen;
  }

  /* ---------------- series ---------------- */
  function series(s) {
    var h = head(s);
    var seasons = null, sIdx = 0;
    var chips = U.el('div', 'chips seasons');
    chips.setAttribute('data-block', '');
    chips.setAttribute('data-mem', '');
    var epsBox = U.el('div', '');
    h.el.appendChild(chips);
    h.el.appendChild(epsBox);
    h.note.textContent = '';

    function allEps() {
      var a = [];
      (seasons || []).forEach(function (x) { a = a.concat(x.episodes); });
      return a;
    }

    function lastWatched() {
      var hist = Store.history.get(s.id);
      if (!hist || !seasons) return null;
      var list = allEps();
      for (var i = 0; i < list.length; i++) if (list[i].uuid === hist.epUuid) return { ep: list[i], i: i, h: hist };
      return null;
    }

    function render() {
      var meta = [];
      if (s.count) meta.push('<span>' + Icons('list') + ' ' + s.count + ' სერია</span>');
      if (seasons && seasons.length > 1) meta.push('<span>' + seasons.length + ' სეზონი</span>');
      fill(h, s, 'სერიალი', meta);
      keepFocus(h.btns, function () {
        h.btns.innerHTML = '';
        var lw = lastWatched();
        var label = 'ყურება', target = null, pos = 0;
        if (lw) {
          var p = Store.pos(lw.ep.uuid);
          var done = p && p.d && p.p > p.d - 120;
          if (done && allEps()[lw.i + 1]) { target = allEps()[lw.i + 1]; label = 'შემდეგი სერია'; }
          else { target = lw.ep; pos = p ? p.p : 0; label = 'გაგრძელება'; }
        } else if (seasons) target = allEps()[0];
        var play = Cards.button(label, 'primary', function () {
          if (!target) return App.toast('სერიები იტვირთება…');
          Player.open({ video: target, series: s, seasons: seasons, position: pos });
        }, 'play');
        play.setAttribute('data-k', 'play');
        h.btns.appendChild(play);
        h.btns.appendChild(laterBtn(s, render));
        h.note.textContent = target && lw ? 'სეზონი ' + (target.season || 1) + ' · სერია ' + target.epNum : '';
      });
      renderEpisodes();
    }

    function renderEpisodes() {
      if (!seasons) return;
      keepFocus(chips, function () {
        chips.innerHTML = '';
        if (seasons.length > 1) {
          seasons.forEach(function (x, i) {
            var c = Cards.chip('სეზონი ' + x.number, i === sIdx, function () { sIdx = i; renderEpisodes(); });
            c.setAttribute('data-k', 's' + i);
            chips.appendChild(c);
          });
        }
      });
      var keepUuid = Nav.current() && epsBox.contains(Nav.current()) && Nav.current().__item ? Nav.current().__item.uuid : null;
      epsBox.innerHTML = '';
      var lw = lastWatched();
      var sec = Cards.shelf({ title: seasons.length > 1 ? 'სეზონი ' + seasons[sIdx].number + ' · ' + seasons[sIdx].episodes.length + ' სერია' : 'სერიები',
        items: seasons[sIdx].episodes.map(function (ep) {
          var p = Store.pos(ep.uuid);
          return Cards.episode(ep, {
            current: lw && lw.ep === ep,
            progress: p && p.d ? p.p / p.d : 0,
            onPlay: function (e) {
              var pp = Store.pos(e.uuid);
              Player.open({ video: e, series: s, seasons: seasons, position: pp && pp.d && pp.p < pp.d - 60 ? pp.p : 0 });
            }
          });
        }) });
      sec.row.classList.add('eprow');
      epsBox.appendChild(sec);
      var again = keepUuid && U.$$('.ecard', epsBox).filter(function (c) { return c.__item.uuid === keepUuid; })[0];
      if (again) Nav.focus(again, { noScroll: true });
    }

    function load() {
      epsBox.innerHTML = '';
      epsBox.appendChild(Cards.loader());
      Api.episodes(s.id).then(function (list) {
        seasons = list;
        if (!seasons.length) { epsBox.innerHTML = ''; epsBox.appendChild(Cards.message('ამ სერიალის სერიები ჯერ არ არის ატვირთული')); return; }
        var lw = lastWatched();
        sIdx = 0;
        if (lw) seasons.forEach(function (x, i) { if (x.episodes.indexOf(lw.ep) >= 0) sIdx = i; });
        // the playlist has no picture of its own: take the first episode's
        if (!s.backdrop && seasons[0].episodes[0]) U.$('img', h.bg).src = seasons[0].episodes[0].backdrop;
        render();
      }).catch(function (e) {
        epsBox.innerHTML = '';
        epsBox.appendChild(Cards.message(Cards.errorText(e), load));
      });
    }

    var screen = {
      el: h.el, side: null,
      onShow: function (first) {
        if (first) {
          render();
          Nav.focus(h.btns.querySelector('.btn'));
          if (!s.description || !s.count) Api.series(s.id).then(function (full) {
            ['description', 'count', 'backdrop', 'thumb', 'title', 'en', 'year'].forEach(function (k) { if (full[k]) s[k] = full[k]; });
            render();
          }).catch(function () { /* the episodes are what matters */ });
          load();
        } else render();
      }
    };
    return screen;
  }

  function create(x) { return x.kind === 'series' ? series(x) : video(x); }

  /* "play" from a card or the hero: films start at their saved spot, series at the last episode watched */
  function play(x) {
    if (x.kind === 'series') {
      App.busy(true);
      Api.episodes(x.id).then(function (seasons) {
        App.busy(false);
        var all = [];
        seasons.forEach(function (s) { all = all.concat(s.episodes); });
        if (!all.length) return App.toast('ამ სერიალის სერიები ჯერ არ არის ატვირთული');
        var hist = Store.history.get(x.id), target = all[0], pos = 0;
        if (hist) {
          for (var i = 0; i < all.length; i++) {
            if (all[i].uuid !== hist.epUuid) continue;
            var p = Store.pos(all[i].uuid);
            if (p && p.d && p.p > p.d - 120 && all[i + 1]) target = all[i + 1];
            else { target = all[i]; pos = p ? p.p : 0; }
            break;
          }
        }
        Player.open({ video: target, series: x, seasons: seasons, position: pos });
      }).catch(function (e) { App.busy(false); App.toast(Cards.errorText(e)); });
      return;
    }
    var p = Store.pos(x.uuid);
    Player.open({ video: x, position: p && p.p > 30 && (!p.d || p.p < p.d - 60) ? p.p : 0 });
  }

  return { create: create, play: play };
})();
