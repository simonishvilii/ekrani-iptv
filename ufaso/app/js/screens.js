/* Screens: home (hero + shelves), explore, catalog with filters, series, search, library, settings. */
var Screens = (function () {
  'use strict';

  var K = U.KEY;
  var IMG = { all: 'img/cat_all.jpg', anim: 'img/cat_anim.jpg', fresh: 'img/cat_new.jpg', tv: 'img/cat_tv.jpg' };

  /* ---------- shared: a grid that loads more as the focus nears its end ---------- */
  // fetch(start, count) -> Promise<{ total, data }> ; make(item) -> card element
  function pagedGrid(fetch, make, opts) {
    opts = opts || {};
    var wrap = U.el('div', 'gridwrap sy');
    wrap.setAttribute('data-top', String(opts.top || 30));
    wrap.setAttribute('data-bottom', '60');
    var grid = U.el('div', 'grid');
    var foot = U.el('div', 'gfoot');
    wrap.appendChild(grid);
    wrap.appendChild(foot);
    var start = 0, total = Infinity, busy = false, token = 0, PAGE = opts.page || 30, seen = {};

    function more() {
      if (busy || start >= total) return;
      busy = true;
      var my = token;
      foot.innerHTML = '';
      foot.appendChild(Cards.loader());
      fetch(start, PAGE).then(function (r) {
        if (my !== token) return;
        busy = false;
        foot.innerHTML = '';
        total = r.total;
        start += PAGE;
        r.data.forEach(function (x) {
          var key = x.kind + ':' + (x.uuid || x.id);
          if (seen[key]) return;
          seen[key] = true;
          grid.appendChild(make(x));
        });
        if (!grid.children.length) foot.appendChild(Cards.message(opts.empty || 'ვერაფერი მოიძებნა'));
        if (opts.onCount) opts.onCount(r.total);
        if (!Nav.current() || !document.body.contains(Nav.current())) Nav.first();
      }).catch(function (e) {
        if (my !== token) return;
        busy = false;
        foot.innerHTML = '';
        foot.appendChild(Cards.message(Cards.errorText(e), function () { more(); }));
      });
    }
    function reload() {
      token++;
      busy = false; start = 0; total = Infinity; seen = {};
      grid.innerHTML = '';
      wrap.scrollTop = 0;
      more();
    }
    // the focus came near the end: fetch the next page
    document.addEventListener('nav:change', function (ev) {
      var e = ev.detail;
      if (!grid.contains(e)) return;
      var idx = Array.prototype.indexOf.call(grid.children, e);
      if (idx >= grid.children.length - 12) more();
    });
    return { el: wrap, grid: grid, reload: reload, more: more };
  }

  // a choice panel over the screen (genre, year, sort ...): list of { label, on, value }
  function pick(title, list, onPick) {
    var layer = U.el('div', 'pick');
    var box = U.el('div', 'pbox');
    box.appendChild(U.el('div', 'ptitle', U.esc(title)));
    var scroll = U.el('div', 'plist sy');
    scroll.setAttribute('data-top', '20');
    scroll.setAttribute('data-bottom', '20');
    var on = null;
    list.forEach(function (o) {
      var e = Cards.act(U.el('div', 'popt f' + (o.on ? ' on' : ''), '<span>' + U.esc(o.label) + '</span>' + (o.on ? Icons('check') : '')), function () {
        close();
        onPick(o);
      });
      if (o.on) on = e;
      scroll.appendChild(e);
    });
    box.appendChild(scroll);
    layer.appendChild(box);
    document.body.appendChild(layer);
    function close() {
      Nav.pop(layer);
      if (layer.parentNode) layer.parentNode.removeChild(layer);
    }
    Nav.push(layer, {
      focus: on || scroll.querySelector('.popt'),
      onKey: function (ev) {
        var k = ev.keyCode;
        if (k === K.BACK || k === K.ESC || k === K.BACKSPACE) { close(); return true; }
        if (k === K.LEFT || k === K.RIGHT) return true;
        return false;
      }
    });
    layer.addEventListener('click', function (ev) { if (ev.target === layer) close(); });
  }

  /* ---------------- home ---------------- */
  function home() {
    var el = U.el('div', 'screen home');
    var bg = U.el('div', 'backdrop', '<img class="b1" alt=""><img class="b2" alt=""><div class="bshade"></div>');
    el.appendChild(bg);
    var hero = U.el('div', 'hero');
    hero.innerHTML = '<div class="kick"></div><div class="htitle"></div><div class="hsub"></div><div class="hmeta"></div><div class="hdesc"></div>';
    var hbtns = U.el('div', 'hbtns');
    hbtns.setAttribute('data-mem', '');
    hero.appendChild(hbtns);
    var dots = U.el('div', 'hdots');
    hero.appendChild(dots);
    el.appendChild(hero);
    var shelves = U.el('div', 'shelves sy');
    shelves.setAttribute('data-top', '12');
    shelves.setAttribute('data-bottom', '40');
    el.appendChild(shelves);

    var featured = [], fIdx = 0, shown = null, rotateTimer = 0, imgFlip = false, touched = false;
    document.addEventListener('keydown', function () { touched = true; }, true);
    var b1 = U.$('.b1', bg), b2 = U.$('.b2', bg);

    function setBackdrop(src) {
      var next = imgFlip ? b1 : b2, prev = imgFlip ? b2 : b1;
      if (prev.getAttribute('src') === src) return;
      imgFlip = !imgFlip;
      next.onload = function () { next.classList.add('on'); prev.classList.remove('on'); };
      next.onerror = function () { next.classList.remove('on'); };
      next.src = src;
    }

    function showItem(x, kicker) {
      if (!x) return;
      shown = x;
      setBackdrop(x.backdrop || x.thumb);
      U.$('.kick', hero).innerHTML = kicker || (x.kind === 'series' ? 'სერიალი' : U.esc(x.categoryLabel || 'ფილმი'));
      U.$('.htitle', hero).textContent = x.title;
      U.$('.hsub', hero).textContent = [x.en, x.year].filter(Boolean).join(' · ');
      var meta = [];
      if (x.kind === 'series') { if (x.count) meta.push(x.count + ' სერია'); }
      else {
        if (x.duration) meta.push(Cards.dur(x.duration));
        if (x.views) meta.push(Icons('eye') + ' ' + x.views);
      }
      var genres = x.kind === 'video' ? Model.genresOf(x).slice(0, 3) : [];
      U.$('.hmeta', hero).innerHTML = meta.map(function (m) { return '<span>' + m + '</span>'; }).join('') +
        genres.map(function (g) { return '<span class="g">' + U.esc(g) + '</span>'; }).join('');
      U.$('.hdesc', hero).textContent = x.description || '';
      renderButtons();
    }

    function renderButtons() {
      var keep = Nav.current() && hbtns.contains(Nav.current()) ? Nav.current().getAttribute('data-k') : null;
      hbtns.innerHTML = '';
      var x = shown;
      if (!x) return;
      var h = Store.history.get(x.kind === 'series' ? x.id : x.uuid);
      var resume = h && (x.kind === 'series' || h.pos > 30);
      var play = Cards.button(resume ? 'გაგრძელება' : 'ყურება', 'primary', function () { App.play(x); }, 'play');
      play.setAttribute('data-k', 'play');
      var info = Cards.button('დეტალები', '', function () { App.openItem(x); }, 'info');
      info.setAttribute('data-k', 'info');
      var later = Cards.button('', 'round', function () {
        var on = Store.later.toggle(x);
        App.toast(on ? 'დაემატა „მოგვიანებით სანახავში"' : 'ამოიშალა „მოგვიანებით სანახავიდან"');
        renderButtons();
      }, Store.later.has(x.kind === 'series' ? x.id : x.uuid) ? 'bookmarkOn' : 'bookmark');
      later.setAttribute('data-k', 'later');
      hbtns.appendChild(play); hbtns.appendChild(info); hbtns.appendChild(later);
      if (keep) Nav.focus(hbtns.querySelector('[data-k="' + keep + '"]'), { noScroll: true });
    }

    function renderDots() {
      dots.innerHTML = featured.map(function (x, i) { return '<i' + (i === fIdx ? ' class="on"' : '') + '></i>'; }).join('');
    }
    function rotate() {
      clearTimeout(rotateTimer);
      rotateTimer = setTimeout(function () {
        var c = Nav.current();
        if (featured.length > 1 && App.isTop(screen) && (!c || hbtns.contains(c))) {
          fIdx = (fIdx + 1) % featured.length;
          showItem(featured[fIdx], 'ახლა ტრენდშია');
          renderDots();
        }
        rotate();
      }, 9000);
    }

    // a card got the focus: the hero tells about it
    var onCardFocus = U.debounce(function (x) {
      if (App.isTop(screen) && shown !== x) showItem(x);
    }, 260);

    function cardFor(x, opts) {
      opts = opts || {};
      opts.onFocus = onCardFocus;
      return Cards.item(x, opts);
    }

    // hero buttons focused: show the featured film again and keep the shelves at the top
    hbtns.addEventListener('nav:focus', function () {
      el.classList.remove('deep');
      if (featured.length && featured.indexOf(shown) < 0) { showItem(featured[fIdx], 'ახლა ტრენდშია'); renderDots(); }
    }, true);
    document.addEventListener('nav:change', function (ev) {
      if (shelves.contains(ev.detail)) el.classList.add('deep');
      else if (hbtns.contains(ev.detail)) el.classList.remove('deep');
    });

    function more(name, params) { return function () { App.open(name, params); }; }

    function defs() {
      var C = Api.CAT;
      if (Store.kids()) {
        return [
          { title: 'ახალი ანიმაციები', load: function () { return Api.videos({ category: C.ANIM, count: 20 }); }, more: more('catalog', { title: 'ანიმაციები', category: C.ANIM }) },
          { title: 'ახლა ტრენდშია', featured: true, load: function () { return Api.videos({ category: C.ANIM, sort: '-trending', count: 20 }); } },
          { title: 'ყველაზე ნახული', load: function () { return Api.videos({ category: C.ANIM, sort: '-views', count: 20 }); } },
          { title: 'საოჯახო', load: function () { return Api.videos({ category: C.ANIM, genre: { tags: ['საოჯახო'] }, count: 20 }); } },
          { title: 'სათავგადასავლო', load: function () { return Api.videos({ category: C.ANIM, genre: { tags: ['სათავგადასავლო'] }, count: 20 }); } }
        ];
      }
      var g = function (name) { for (var i = 0; i < Api.GENRES.length; i++) if (Api.GENRES[i].name === name) return Api.GENRES[i]; return null; };
      return [
        { title: 'ახლა ტრენდშია', featured: true, load: function () { return Api.videos({ category: C.FILMS, sort: '-trending', count: 20 }); },
          more: more('catalog', { title: 'ფილმები ქართულად', category: C.FILMS, sort: '-trending' }) },
        { title: 'ახალი ფილმები', load: function () { return Api.videos({ category: C.FILMS, count: 20 }); }, more: more('catalog', { title: 'ფილმები ქართულად', category: C.FILMS }) },
        { title: 'ახალი სერიალები', load: function () { return Api.seriesList({ count: 20 }); }, more: more('seriesCatalog', {}) },
        { title: 'პირდაპირი ეთერები', load: function () { return Api.videos({ live: true, count: 20, sort: '-publishedAt' }); } },
        { title: 'ანიმაციები', load: function () { return Api.videos({ category: C.ANIM, count: 20 }); }, more: more('catalog', { title: 'ანიმაციები', category: C.ANIM }) },
        { title: 'მშობლიური ფილმები', load: function () { return Api.videos({ category: C.NATIVE, count: 20 }); }, more: more('catalog', { title: 'მშობლიური ფილმები', category: C.NATIVE }) },
        { title: 'ყველაზე ნახული', load: function () { return Api.videos({ category: C.FILMS, sort: '-views', count: 20 }); }, more: more('catalog', { title: 'ფილმები ქართულად', category: C.FILMS, sort: '-views' }) },
        { title: 'ჩვენი თრილერები', load: function () { return Api.videos({ category: C.THRILLERS, count: 20 }); }, more: more('catalog', { title: 'ჩვენი თრილერები', category: C.THRILLERS }) },
        { title: 'კოლექციები', load: function () { return Api.videos({ category: C.COLLECTIONS, count: 20 }); }, more: more('catalog', { title: 'კოლექციები', category: C.COLLECTIONS }) },
        { title: 'კომედია', load: function () { return Api.videos({ genre: g('კომედია'), sort: '-trending', count: 20 }); }, more: more('catalog', { title: 'კომედია', genre: g('კომედია') }) },
        { title: 'საშინელება', load: function () { return Api.videos({ genre: g('საშინელება'), sort: '-trending', count: 20 }); }, more: more('catalog', { title: 'საშინელება', genre: g('საშინელება') }) },
        { title: 'ფანტასტიკა', load: function () { return Api.videos({ genre: g('ფანტასტიკა'), sort: '-trending', count: 20 }); }, more: more('catalog', { title: 'ფანტასტიკა', genre: g('ფანტასტიკა') }) },
        { title: 'დოკუმენტური', load: function () { return Api.videos({ category: C.DOC, count: 20 }); }, more: more('catalog', { title: 'დოკუმენტური', category: C.DOC }) }
      ];
    }

    // continue watching + watch later come from the TV itself (redrawn on every return to home)
    var localBox = U.el('div', '');
    function renderLocal() {
      var keepId = Nav.current() && localBox.contains(Nav.current()) && Nav.current().__item ? (Nav.current().__item.uuid || Nav.current().__item.id) : null;
      localBox.innerHTML = '';
      var cont = Store.history.unfinished().filter(Store.kidsOk).slice(0, 20);
      if (cont.length) {
        localBox.appendChild(Cards.shelf({ title: 'განაგრძე ყურება', more: more('library', { tab: 'history' }),
          items: cont.map(function (h) {
            var p = h.kind === 'series' ? (h.dur ? h.pos / h.dur : 0) : h.pos / (h.dur || h.duration || 1);
            return cardFor(h, { progress: p, sub: h.kind === 'series' && h.epNum ? 'სეზონი ' + (h.season || 1) + ' · სერია ' + h.epNum : null,
              onOpen: function () { App.play(h); } });
          }) }));
      }
      var later = Store.later.all().filter(Store.kidsOk).slice(0, 20);
      if (later.length) {
        localBox.appendChild(Cards.shelf({ title: 'მოგვიანებით სანახავი', more: more('library', { tab: 'later' }),
          items: later.map(function (x) { return cardFor(x); }) }));
      }
      if (keepId) {
        var again = U.$$('.card', localBox).filter(function (c) { return c.__item && (c.__item.uuid || c.__item.id) === keepId; })[0];
        if (again) Nav.focus(again, { noScroll: true });
      }
    }

    function build() {
      shelves.innerHTML = '';
      shelves.appendChild(localBox);
      renderLocal();
      var list = defs();
      var queue = [];
      list.forEach(function (d) {
        var sec = Cards.shelf({ title: d.title, more: d.more, items: [Cards.loader()] });
        sec.classList.add('loading');
        shelves.appendChild(sec);
        queue.push({ d: d, sec: sec });
      });
      // two requests at a time: the server refuses bursts
      var running = 0;
      function next() {
        while (running < 2 && queue.length) run(queue.shift());
      }
      function run(q) {
        running++;
        q.d.load().then(function (r) {
          running--; next();
          q.sec.row.innerHTML = '';
          q.sec.classList.remove('loading');
          if (!r.data.length) { q.sec.parentNode && q.sec.parentNode.removeChild(q.sec); return; }
          r.data.forEach(function (x) { q.sec.row.appendChild(cardFor(x)); });
          if (q.d.featured && !featured.length) {
            featured = r.data.filter(function (x) { return x.backdrop; }).slice(0, 6);
            fIdx = 0;
            var c = Nav.current();
            if (!shown || !c || hbtns.contains(c) || !document.body.contains(c)) showItem(featured[0], 'ახლა ტრენდშია');
            renderDots();
            // nobody has pressed a key yet: start on "watch"
            if (!touched || !Nav.current() || !document.body.contains(Nav.current())) Nav.focus(hbtns.querySelector('.btn'));
            rotate();
          }
        }).catch(function (e) {
          running--; next();
          q.sec.row.innerHTML = '';
          q.sec.row.appendChild(Cards.message(Cards.errorText(e), function () {
            q.sec.row.innerHTML = '';
            q.sec.row.appendChild(Cards.loader());
            queue.push(q); next();
          }));
        });
      }
      next();
    }

    var screen = {
      el: el, side: 'home',
      onShow: function (first) {
        if (first) build();
        else { renderLocal(); if (shown) renderButtons(); }
      },
      rebuild: function () { featured = []; shown = null; build(); }
    };
    return screen;
  }

  /* ---------------- catalog (films of a category / genre) with filters ---------------- */
  // p: { title, category, genre, sort, side }
  function catalog(p) {
    var el = U.el('div', 'screen catalog');
    var state = { genre: p.genre || null, year: 0, sort: p.sort || '-publishedAt' };
    var head = U.el('div', 'chead');
    head.innerHTML = '<div class="ctitle">' + U.esc(p.title) + '</div><div class="ccount"></div>';
    var bar = U.el('div', 'fbar');
    bar.setAttribute('data-mem', '');
    head.appendChild(bar);
    el.appendChild(head);

    var grid = pagedGrid(function (start, count) {
      return Api.videos({ category: p.category, categories: p.categories, genre: state.genre, year: state.year, sort: state.sort, start: start, count: count });
    }, function (x) { return Cards.video(x); }, {
      empty: 'ამ პირობებით ფილმი ვერ მოიძებნა',
      onCount: function (n) { U.$('.ccount', head).textContent = n ? n + ' ფილმი' : ''; }
    });
    el.appendChild(grid.el);

    function sortLabel() { for (var i = 0; i < Api.SORTS.length; i++) if (Api.SORTS[i].key === state.sort) return Api.SORTS[i].label; return ''; }
    function renderBar() {
      var keep = Nav.current() && bar.contains(Nav.current()) ? Nav.current().getAttribute('data-k') : null;
      bar.innerHTML = '';
      var g = Cards.button(state.genre ? state.genre.name : 'ჟანრი', state.genre ? 'chipbtn on' : 'chipbtn', function () {
        var list = [{ label: 'ყველა ჟანრი', on: !state.genre, value: null }].concat(Api.GENRES.filter(function (x) {
          return !Store.kids() || x.tags.some(function (t) { return Api.KIDS_TAGS.indexOf(t) >= 0; }) || ['საოჯახო', 'სათავგადასავლო', 'კომედია', 'ფენტეზი'].indexOf(x.name) >= 0;
        }).map(function (x) {
          return { label: x.name, on: state.genre && state.genre.name === x.name, value: x };
        }));
        pick('ჟანრი', list, function (o) { state.genre = o.value; renderBar(); grid.reload(); });
      }, 'tag');
      g.setAttribute('data-k', 'g');
      var y = Cards.button(state.year ? String(state.year) : 'წელი', state.year ? 'chipbtn on' : 'chipbtn', function () {
        var list = [{ label: 'ნებისმიერი წელი', on: !state.year, value: 0 }];
        for (var yr = new Date().getFullYear(); yr >= 1950; yr--) list.push({ label: String(yr), on: state.year === yr, value: yr });
        pick('ფილმის გამოშვების წელი', list, function (o) { state.year = o.value; renderBar(); grid.reload(); });
      }, 'calendar');
      y.setAttribute('data-k', 'y');
      var s = Cards.button(sortLabel(), 'chipbtn', function () {
        pick('დალაგება', Api.SORTS.map(function (x) { return { label: x.label, on: x.key === state.sort, value: x.key }; }), function (o) {
          state.sort = o.value; renderBar(); grid.reload();
        });
      }, 'sort');
      s.setAttribute('data-k', 's');
      bar.appendChild(g); bar.appendChild(y); bar.appendChild(s);
      if (state.genre || state.year) {
        var c = Cards.button('გასუფთავება', 'chipbtn ghost', function () { state.genre = p.genre || null; state.year = 0; renderBar(); grid.reload(); }, 'close');
        c.setAttribute('data-k', 'c');
        bar.appendChild(c);
      }
      if (keep) Nav.focus(bar.querySelector('[data-k="' + keep + '"]') || bar.querySelector('.btn'), { noScroll: true });
    }
    renderBar();

    return { el: el, side: p.side || sideFor(p), onShow: function (first) { if (first) grid.reload(); } };
  }

  function sideFor(p) {
    var C = Api.CAT;
    if (p.category === C.FILMS) return 'films';
    if (p.category === C.ANIM) return 'anim';
    return 'explore';
  }

  /* ---------------- series catalog ---------------- */
  function seriesCatalog() {
    var el = U.el('div', 'screen catalog');
    var SORTS = [
      { key: '-updatedAt', label: 'ახლახან განახლებული' },
      { key: '-createdAt', label: 'ახალი სერიალები' },
      { key: 'displayName', label: 'სახელით ა-ჰ' }
    ];
    var sort = '-updatedAt';
    var head = U.el('div', 'chead', '<div class="ctitle">სერიალები</div><div class="ccount"></div>');
    var bar = U.el('div', 'fbar');
    head.appendChild(bar);
    el.appendChild(head);
    var grid = pagedGrid(function (start, count) { return Api.seriesList({ start: start, count: count, sort: sort }); },
      function (x) { return Cards.series(x); },
      { onCount: function (n) { U.$('.ccount', head).textContent = n ? n + ' სერიალი' : ''; } });
    el.appendChild(grid.el);
    function renderBar() {
      bar.innerHTML = '';
      var label = SORTS.filter(function (s) { return s.key === sort; })[0].label;
      bar.appendChild(Cards.button(label, 'chipbtn', function () {
        pick('დალაგება', SORTS.map(function (s) { return { label: s.label, on: s.key === sort, value: s.key }; }), function (o) {
          sort = o.value; renderBar(); grid.reload(); Nav.focus(bar.querySelector('.btn'));
        });
      }, 'sort'));
    }
    renderBar();
    return { el: el, side: 'series', onShow: function (first) { if (first) grid.reload(); } };
  }

  /* ---------------- explore: categories and genres ---------------- */
  function explore() {
    var el = U.el('div', 'screen sy explore');
    el.setAttribute('data-top', '40');
    el.setAttribute('data-bottom', '60');
    var C = Api.CAT;
    el.appendChild(U.el('div', 'ptitle2', 'კატეგორიები'));
    var tiles = U.el('div', 'tiles');
    tiles.setAttribute('data-block', '');
    var list = Store.kids() ? [
      { label: 'ანიმაციები', icon: 'sparkle', image: IMG.anim, open: function () { App.open('catalog', { title: 'ანიმაციები', category: C.ANIM }); } }
    ] : [
      { label: 'ფილმები ქართულად', icon: 'film', image: IMG.all, open: function () { App.open('catalog', { title: 'ფილმები ქართულად', category: C.FILMS }); } },
      { label: 'სერიალები', icon: 'tv', image: IMG.tv, open: function () { App.open('seriesCatalog', {}); } },
      { label: 'ანიმაციები', icon: 'sparkle', image: IMG.anim, open: function () { App.open('catalog', { title: 'ანიმაციები', category: C.ANIM }); } },
      { label: 'ახალი დამატებული', icon: 'clock', image: IMG.fresh, open: function () { App.open('catalog', { title: 'ახალი დამატებული', categories: [C.FILMS, C.ANIM, C.NATIVE, C.DOC] }); } }
    ];
    list.forEach(function (c) { tiles.appendChild(Cards.category(c)); });
    el.appendChild(tiles);
    if (!Store.kids()) {
      var small = U.el('div', 'chips');
      small.setAttribute('data-block', '');
      [{ l: 'მშობლიური ფილმები', c: C.NATIVE }, { l: 'დოკუმენტური', c: C.DOC }, { l: 'ჩვენი თრილერები', c: C.THRILLERS },
        { l: 'კოლექციები', c: C.COLLECTIONS }, { l: 'პირდაპირი ეთერები', c: C.LIVE }].forEach(function (x) {
        small.appendChild(Cards.chip(x.l, false, function () { App.open('catalog', { title: x.l, category: x.c }); }));
      });
      el.appendChild(small);
    }
    el.appendChild(U.el('div', 'ptitle2', 'ჟანრები'));
    var gbox = U.el('div', 'chips genres');
    gbox.setAttribute('data-block', '');
    Api.GENRES.forEach(function (g) {
      if (Store.kids() && !g.tags.some(function (t) { return Api.KIDS_TAGS.indexOf(t) >= 0; })) return;
      gbox.appendChild(Cards.genre(g, function (gg) { App.open('catalog', { title: gg.name, genre: gg }); }));
    });
    el.appendChild(gbox);
    return { el: el, side: 'explore' };
  }

  /* ---------------- search ---------------- */
  function search() {
    var el = U.el('div', 'screen search');
    var box = U.el('div', 'sbox f autofocus', Icons('search') + '<input type="text" placeholder="რა ფილმს ეძებ?" autocomplete="off" spellcheck="false">');
    var input = U.$('input', box);
    el.appendChild(box);
    var hint = U.el('div', 'shint', 'მოძებნე სასურველი ფილმი ან სერიალი — ქართულად ან ინგლისურად');
    el.appendChild(hint);
    var wrap = U.el('div', 'gridwrap sy');
    wrap.setAttribute('data-top', '20');
    wrap.setAttribute('data-bottom', '60');
    var seriesBox = U.el('div', '');
    var grid = U.el('div', 'grid');
    wrap.appendChild(seriesBox);
    wrap.appendChild(grid);
    el.appendChild(wrap);

    Cards.act(box, function () { input.focus(); });
    var seq = 0, last = null;
    function run() {
      var q = input.value.trim();
      if (q === last) return;
      last = q;
      var my = ++seq;
      seriesBox.innerHTML = '';
      if (q.length < 2) { suggestions(); return; }
      hint.textContent = 'ძიება: „' + q + '"';
      grid.innerHTML = '';
      grid.appendChild(Cards.loader());
      Promise.all([Api.search(q), Api.searchSeries(q).catch(function () { return { data: [] }; })]).then(function (r) {
        if (my !== seq) return;
        grid.innerHTML = '';
        var films = r[0].data.filter(function (v) { return v.category !== Api.CAT.SERIES; });
        var eps = r[0].data.filter(function (v) { return v.category === Api.CAT.SERIES; });
        var ser = r[1].data;
        if (ser.length) {
          var sh = Cards.shelf({ title: 'სერიალები', items: ser.map(function (s) { return Cards.series(s); }) });
          seriesBox.appendChild(sh);
        }
        if (films.length && ser.length) grid.appendChild(U.el('div', 'gtitle', 'ფილმები'));
        films.concat(ser.length ? [] : eps).forEach(function (v) { grid.appendChild(Cards.video(v)); });
        var n = films.length + ser.length + (ser.length ? 0 : eps.length);
        hint.textContent = n ? 'შედეგები: „' + q + '"' : 'ვერაფერი მოიძებნა: „' + q + '"';
      }).catch(function (e) {
        if (my === seq) { grid.innerHTML = ''; hint.textContent = Cards.errorText(e); }
      });
    }
    function suggestions() {
      grid.innerHTML = '';
      hint.textContent = 'ახლა ტრენდშია';
      Api.videos({ category: Store.kids() ? Api.CAT.ANIM : Api.CAT.FILMS, sort: '-trending', count: 15 }).then(function (r) {
        if (input.value.trim().length >= 2) return;
        grid.innerHTML = '';
        r.data.forEach(function (v) { grid.appendChild(Cards.video(v)); });
      }).catch(function () { hint.textContent = ''; });
    }
    var later = U.debounce(run, 500);
    input.addEventListener('input', later);
    input.addEventListener('keydown', function (ev) {
      if (ev.keyCode === K.ENTER) {
        ev.preventDefault(); input.blur(); run();
        var f = wrap.querySelector('.card'); if (f) Nav.focus(f);
      }
    });
    input.addEventListener('blur', run);

    var screen = {
      el: el, side: 'search',
      // while the text field has the cursor, keys belong to it (down leaves it)
      onKey: function (ev) {
        if (document.activeElement !== input) return false;
        var k = ev.keyCode;
        if (k === K.DOWN) { input.blur(); Nav.move('down'); return true; }
        if (k === K.UP) { input.blur(); return true; }
        if (k === K.BACK || k === K.ESC) { input.blur(); return true; }
        return 'native';
      },
      onShow: function (first) {
        if (first) { suggestions(); setTimeout(function () { if (App.isTop(screen)) input.focus(); }, 300); }
      }
    };
    return screen;
  }

  /* ---------------- library: history and watch later ---------------- */
  function library(p) {
    var el = U.el('div', 'screen catalog');
    var tab = p.tab || 'history';
    var head = U.el('div', 'chead', '<div class="ctitle">ჩემი ფილმები</div>');
    var bar = U.el('div', 'fbar');
    bar.setAttribute('data-mem', '');
    head.appendChild(bar);
    el.appendChild(head);
    var wrap = U.el('div', 'gridwrap sy');
    wrap.setAttribute('data-top', '30');
    var grid = U.el('div', 'grid');
    wrap.appendChild(grid);
    el.appendChild(wrap);

    function render() {
      var keep = Nav.current() && bar.contains(Nav.current()) ? Nav.current().getAttribute('data-k') : null;
      bar.innerHTML = '';
      var t1 = Cards.chip('ისტორია', tab === 'history', function () { tab = 'history'; render(); });
      t1.setAttribute('data-k', 'history');
      var t2 = Cards.chip('მოგვიანებით სანახავი', tab === 'later', function () { tab = 'later'; render(); });
      t2.setAttribute('data-k', 'later');
      bar.appendChild(t1); bar.appendChild(t2);
      var items = (tab === 'history' ? Store.history.all() : Store.later.all()).filter(Store.kidsOk);
      if (tab === 'history' && items.length) {
        var c = Cards.button('ისტორიის გასუფთავება', 'chipbtn ghost', function () {
          App.confirm('ყველას წაშლა?', 'ნახვის ისტორია და გაჩერების ადგილები წაიშლება.', 'წაშლა', function () { Store.history.clear(); render(); });
        }, 'trash');
        c.setAttribute('data-k', 'clear');
        bar.appendChild(c);
      }
      grid.innerHTML = '';
      items.forEach(function (x) {
        var opts = {};
        if (tab === 'history') {
          opts.progress = x.dur ? x.pos / x.dur : 0;
          if (x.kind === 'series' && x.epNum) opts.sub = 'სეზონი ' + (x.season || 1) + ' · სერია ' + x.epNum;
        }
        grid.appendChild(Cards.item(x, opts));
      });
      if (!items.length) grid.appendChild(Cards.message(tab === 'history' ? 'ისტორიაში ფილმები არ არის' : 'მოგვიანებით სანახავებში ფილმები არ არის'));
      Nav.focus(bar.querySelector('[data-k="' + (keep || tab) + '"]') || bar.querySelector('.f'), { noScroll: true });
    }
    return { el: el, side: 'library', onShow: function (first) { render(); } };
  }

  /* ---------------- settings ---------------- */
  function settings() {
    var el = U.el('div', 'screen sy settings');
    el.setAttribute('data-top', '40');
    el.setAttribute('data-bottom', '60');
    var list = U.el('div', 'slist');
    el.appendChild(U.el('div', 'ptitle2', 'პარამეტრები'));
    el.appendChild(list);

    function row(icon, title, value, fn, k) {
      var e = Cards.act(U.el('div', 'srow f', Icons(icon) + '<div class="stx"><div class="s1">' + U.esc(title) + '</div>' +
        (value ? '<div class="s2">' + U.esc(value) + '</div>' : '') + '</div>' + Icons('right', 'arr')), fn);
      e.setAttribute('data-k', k);
      e.setAttribute('data-block', '');
      return e;
    }

    function render() {
      var keep = Nav.current() && list.contains(Nav.current()) ? Nav.current().getAttribute('data-k') : null;
      list.innerHTML = '';
      var q = Store.pref('quality');
      list.appendChild(row('hd', 'ვიდეოს ხარისხი', q === 'auto' ? 'ავტომატური' : q + 'p', function () {
        pick('ვიდეოს ხარისხი', [{ label: 'ავტომატური', value: 'auto' }, { label: '1080p', value: '1080' }, { label: '720p', value: '720' }, { label: '480p', value: '480' }]
          .map(function (o) { o.on = String(q) === o.value; return o; }), function (o) { Store.pref('quality', o.value); render(); });
      }, 'q'));
      list.appendChild(row('skip', 'შემდეგი სერიის ავტომატური ჩართვა', Store.pref('autoNext') ? 'ჩართულია' : 'გამორთულია', function () {
        Store.pref('autoNext', !Store.pref('autoNext')); render();
      }, 'next'));
      list.appendChild(row('cc', 'სუბტიტრები (როცა ფილმს აქვს)', Store.pref('subs') ? 'ჩართულია' : 'გამორთულია', function () {
        Store.pref('subs', !Store.pref('subs')); render();
      }, 'subs'));
      list.appendChild(row('screen', 'ეკრანის მორგება', Store.pref('overscan') ? 'ზღვარი: ' + Store.pref('overscan') + '%' : 'ზღვარის გარეშე', function () {
        var opts = [0, 1, 2, 3, 4, 5].map(function (v) { return { label: v ? v + '%' : 'ზღვარის გარეშე', value: v, on: Store.pref('overscan') === v }; });
        pick('თუ აპის კიდეები ტელევიზორზე იჭრება — აქ გაასწორე', opts, function (o) { Store.pref('overscan', o.value); App.applyOverscan(); render(); });
      }, 'scan'));
      list.appendChild(row('sparkle', 'ინტერფეისის ანიმაციები', Store.pref('anim') ? 'ჩართულია' : 'გამორთულია — პულტი უფრო სწრაფად რეაგირებს', function () {
        Store.pref('anim', !Store.pref('anim')); App.applyAnim(); render();
      }, 'anim'));
      list.appendChild(row('baby', 'ბავშვის რეჟიმი', Store.kids() ? 'ჩართულია — გამორთვა PIN-ით' : 'გამორთულია — მხოლოდ ანიმაციები, PIN-ით დაცული', function () {
        if (Store.kids()) App.askPin('შეიყვანე PIN', 'რეჟიმის გამოსართავად', function (pin) {
          if (!Store.kidsOff(pin)) { App.toast('PIN არასწორია'); return false; }
          App.toast('ბავშვის რეჟიმი გამოირთო');
          App.restart();
          return true;
        });
        else App.askPin('შექმენი PIN', 'ოთხნიშნა კოდი, რომლითაც რეჟიმს გამორთავ', function (pin) {
          App.askPin('გაიმეორე PIN', 'იმავე ოთხი ციფრი, შესამოწმებლად', function (pin2) {
            if (pin2 !== pin) { App.toast('კოდები არ დაემთხვა — სცადე თავიდან'); return true; }
            Store.kidsOn(pin);
            App.toast('ბავშვის რეჟიმი ჩაირთო');
            App.restart();
            return true;
          });
          return true;
        });
      }, 'kids'));
      list.appendChild(row('trash', 'ისტორიის გასუფთავება', '', function () {
        App.confirm('ყველას წაშლა?', 'ნახვის ისტორია და გაჩერების ადგილები წაიშლება.', 'წაშლა', function () { Store.history.clear(); App.toast('ისტორია გასუფთავდა'); });
      }, 'clear'));
      list.appendChild(row('info', 'აპის ვერსია', App.VERSION + ' (' + App.BUILD + ') · LG webOS', function () { App.checkUpdate(true); }, 'ver'));
      var about = U.el('div', 'about',
        '<img src="img/logo.png" alt=""><div><div class="a1">UFASOFILMEBI.NET</div>' +
        '<div class="a2">ყველაზე პოპულარული ფილმები, საინტერესო სერიალები და საყვარელი ანიმაციები ერთ სივრცეში.</div>' +
        '<div class="a3">ufasofilmebi.net · facebook.com/ufasofilmebi.org · instagram.com/ufasofilmebiqartulad</div></div>');
      list.appendChild(about);
      if (keep) Nav.focus(list.querySelector('[data-k="' + keep + '"]'), { noScroll: true });
    }
    return { el: el, side: 'settings', onShow: function () { render(); } };
  }

  return { home: home, catalog: catalog, seriesCatalog: seriesCatalog, explore: explore, search: search,
    library: library, settings: settings, pick: pick };
})();
