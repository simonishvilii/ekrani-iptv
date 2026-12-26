/*
 * Screens: home, catalog (movies / series / animation / anime, and one genre), genres,
 * studios (collections), one studio, search. Each returns { el, side, onShow, onHide }.
 */
var Screens = (function () {
  'use strict';

  function wordmark() { return '<img class="wordmark" src="img/wordmark.png" alt="">'; }

  function fail(box, retry) {
    box.innerHTML = '';
    box.appendChild(Cards.message('ვერ ჩაიტვირთა. შეამოწმეთ ინტერნეტი.', retry));
    Nav.first();
  }

  /* ---------------- home ---------------- */
  function home() {
    var el = U.el('div', 'screen sy');
    el.setAttribute('data-top', '110');
    el.setAttribute('data-bottom', '30');
    el.innerHTML = wordmark();
    var page = U.el('div', 'page');
    page.style.paddingTop = '96px';
    el.appendChild(page);
    var contSec = null;
    var loaded = false;

    function movies(list, opts) { return (list || []).map(function (m, i) { return Cards.movie(m, opts && opts.rank ? { rank: i + 1 } : opts); }); }

    function continueRow() {
      var items = Media.history.unfinished().slice(0, 20);
      var sec = items.length ? Cards.section({
        icon: 'play', title: 'განაგრძე ყურება',
        items: items.map(function (h) {
          var sub = h.season ? 'სეზონი ' + h.season + ' · ეპიზოდი ' + h.episode : U.decode(h.name_eng || '');
          return Cards.movie(h, { progress: h.dur ? h.pos / h.dur : 0, sub: sub, noBadges: true });
        })
      }) : null;
      var hadFocus = contSec && Nav.current() && contSec.contains(Nav.current());
      if (contSec && contSec.parentNode) {
        if (sec) page.replaceChild(sec, contSec); else page.removeChild(contSec);
      } else if (sec) page.insertBefore(sec, page.firstChild);
      contSec = sec;
      if (hadFocus) {
        var f = (sec && sec.querySelector('.card')) || page.querySelector('.card');
        if (f) { Nav.focus(f, { noScroll: true }); screen.last = f; }
      }
    }

    function load() {
      page.innerHTML = '';
      page.appendChild(Cards.loader());
      Api.home().then(function (d) {
        page.innerHTML = '';
        contSec = null;
        var add = function (o) { if (o.items.length) page.appendChild(Cards.section(o)); };
        add({ icon: 'star', title: 'ფილმები', items: movies(d.populars), all: function () { App.open('catalog', { type: 0 }); } });
        var studios = Cards.section({ icon: 'collection', title: 'სტუდიები', items: [], all: function () { App.open('collections'); } });
        page.appendChild(studios);
        Api.collections().then(function (cs) {
          if (!cs.length) { studios.parentNode && studios.parentNode.removeChild(studios); return; }
          cs.forEach(function (c) { studios.row.appendChild(Cards.collection(c)); });
        }).catch(function () { studios.parentNode && studios.parentNode.removeChild(studios); });
        add({ icon: 'tv', title: 'ახალი ეპიზოდები', items: movies(d.news) });
        add({ icon: 'popcorn', title: 'ტოპ შოუები', items: movies(d.movies), all: function () { App.open('catalog', { type: 1 }); } });
        add({ icon: 'star', title: 'პოპულარული', items: movies(d.populars_list, { rank: true }) });
        add({ icon: 'tv', title: 'თურქული სერიალები', items: movies(d.tv_shows),
          all: function () { App.open('genre', { name: 'თურქული სერიალები', type: 1 }); } });
        add({ icon: 'anime', title: 'ანიმეები', items: movies(d.animes), all: function () { App.open('catalog', { type: 3 }); } });
        add({ icon: 'play', title: 'ანონსი', items: movies(d.anouncements, { noBadges: true }) });
        add({ icon: 'sparkle', title: 'ანიმაციები', items: movies(d.animations), all: function () { App.open('catalog', { type: 2 }); } });
        continueRow();
        loaded = true;
        var firstCard = page.querySelector('.card');
        if (firstCard && App.isTop(screen)) Nav.focus(firstCard);
        el.scrollTop = 0;
      }).catch(function () { fail(page, load); });
    }

    var screen = {
      el: el, side: 'home',
      onShow: function (first) {
        if (first) load();
        else if (loaded) continueRow();
      }
    };
    return screen;
  }

  /* ---------------- catalog ---------------- */
  // params: { type, title?, genre? (fixed genre: then the tabs choose the type) }
  function catalog(params) {
    var isGenre = !!params.genre;
    var typeInfo = Data.types.filter(function (t) { return t.type === (params.type || 0); })[0] || Data.types[0];
    var state = { type: params.type || 0, page: 1, sel: {}, tab: isGenre ? 'type' : 'genres', total: 0 };
    Data.filters.forEach(function (f) { state.sel[f.key] = []; });
    if (isGenre) state.sel.genres = [params.genre];

    var el = U.el('div', 'screen');
    el.innerHTML = '<div class="ctitle"><h1></h1><span class="count"></span></div>';
    U.$('h1', el).textContent = params.title || (isGenre ? params.genre : typeInfo.name);
    var countEl = U.$('.count', el);
    var tabs = U.el('div', 'tabs sx');
    tabs.setAttribute('data-mem', '');
    var chips = U.el('div', 'chips sx');
    chips.setAttribute('data-mem', '');
    chips.setAttribute('data-pad', '160');
    el.appendChild(tabs);
    el.appendChild(chips);
    var wrap = U.el('div', 'gridwrap sy');
    wrap.setAttribute('data-top', '20');
    wrap.setAttribute('data-bottom', '20');
    var grid = U.el('div', 'grid');
    wrap.appendChild(grid);
    el.appendChild(wrap);
    var pager = U.el('div', 'pager');
    var prev = Cards.button('წინა', '', function () { if (state.page > 1) { state.page--; load(true); } });
    var pn = U.el('span', 'pn', '1 / 1');
    var next = Cards.button('შემდეგი', '', function () { if (state.page < pages()) { state.page++; load(true); } });
    pager.appendChild(prev); pager.appendChild(pn); pager.appendChild(next);
    el.appendChild(pager);

    function pages() { return Math.max(1, Math.ceil(state.total / 32)); }
    function layout() {
      // the grid fills what the title, tabs and chips leave
      var top = chips.offsetTop + chips.offsetHeight + 16;
      wrap.style.top = top + 'px';
    }

    function renderTabs() {
      var keep = Nav.current();
      var keepTab = keep && tabs.contains(keep) ? keep.getAttribute('data-k') : null;
      tabs.innerHTML = '';
      var list = isGenre ? [{ key: 'type', name: 'ტიპი' }].concat(Data.filters.filter(function (f) { return f.key !== 'genres'; })) : Data.filters;
      var any = false;
      list.forEach(function (f) {
        var n = f.key === 'type' ? 0 : state.sel[f.key].length;
        if (n && !(isGenre && f.key === 'genres')) any = true;
        var t = Cards.button(f.name + (n ? ' ' + n : ''), 'chip' + (state.tab === f.key ? ' on' : ''), function () {
          state.tab = f.key;
          renderTabs();
          renderChips();
        });
        t.classList.remove('btn');
        t.setAttribute('data-k', f.key);
        tabs.appendChild(t);
      });
      if (any) {
        var clr = Cards.button('გასუფთავება', 'chip', function () {
          Data.filters.forEach(function (f) { if (!(isGenre && f.key === 'genres')) state.sel[f.key] = []; });
          state.page = 1;
          renderTabs(); renderChips(); load();
        });
        clr.classList.remove('btn');
        clr.setAttribute('data-k', 'clear');
        tabs.appendChild(clr);
      }
      if (keepTab) {
        var again = tabs.querySelector('[data-k="' + keepTab + '"]') || tabs.querySelector('.chip');
        Nav.focus(again, { noScroll: true });
      }
    }

    function renderChips() {
      var keep = Nav.current();
      var keepIdx = keep && chips.contains(keep) ? Array.prototype.indexOf.call(chips.children, keep) : -1;
      var sl = chips.scrollLeft;
      chips.innerHTML = '';
      if (state.tab === 'type') {
        Data.types.forEach(function (t) {
          var c = Cards.button(t.name, 'chip' + (state.type === t.type ? ' on' : ''), function () {
            state.type = t.type; state.page = 1; renderChips(); load();
          });
          c.classList.remove('btn');
          chips.appendChild(c);
        });
      } else {
        var f = Data.filters.filter(function (x) { return x.key === state.tab; })[0];
        f.options.forEach(function (o) {
          var on = state.sel[f.key].indexOf(o.v) >= 0;
          var c = Cards.button(U.esc(o.l), 'chip' + (on ? ' on' : ''), function () {
            var arr = state.sel[f.key], i = arr.indexOf(o.v);
            if (i >= 0) arr.splice(i, 1); else arr.push(o.v);
            state.page = 1;
            renderTabs(); renderChips(); load();
          });
          c.classList.remove('btn');
          chips.appendChild(c);
        });
      }
      chips.scrollLeft = keepIdx >= 0 ? sl : 0;
      chips.__last = null;
      if (keepIdx >= 0 && chips.children[keepIdx]) Nav.focus(chips.children[keepIdx], { noScroll: true });
      layout();
    }

    var seq = 0;
    function load(focusGrid) {
      var my = ++seq;
      grid.innerHTML = '';
      grid.appendChild(Cards.loader());
      wrap.scrollTop = 0;
      var opts = { type: state.type, page: state.page };
      Data.filters.forEach(function (f) { opts[f.key] = state.sel[f.key]; });
      Api.catalog(opts).then(function (r) {
        if (my !== seq) return;
        state.total = r.total;
        countEl.textContent = r.total + ' შედეგი';
        grid.innerHTML = '';
        if (!r.items.length) grid.appendChild(Cards.message('ვერაფერი მოიძებნა'));
        r.items.forEach(function (m) { grid.appendChild(Cards.movie(m)); });
        pn.textContent = state.page + ' / ' + pages();
        prev.classList.toggle('off', state.page <= 1);
        next.classList.toggle('off', state.page >= pages());
        var cur = Nav.current();
        if (focusGrid || !cur || !el.contains(cur)) {
          var f = grid.querySelector('.card');
          if (f && App.isTop(screen)) Nav.focus(f);
        }
      }).catch(function () { if (my === seq) fail(grid, function () { load(true); }); });
    }

    var screen = {
      el: el, side: isGenre ? 'genres' : ({ 0: 'movies', 1: 'series', 2: 'animations', 3: 'animes' })[state.type],
      onShow: function (first) {
        if (first) { renderTabs(); renderChips(); load(true); }
        layout();
      }
    };
    return screen;
  }

  /* ---------------- genres ---------------- */
  function genres() {
    var el = U.el('div', 'screen sy');
    el.setAttribute('data-top', '30');
    el.innerHTML = '<div class="ctitle"><h1>ჟანრები</h1></div>';
    var grid = U.el('div', 'grid');
    grid.style.paddingTop = '34px';
    Data.types.forEach(function (t) {
      var c = Cards.act(U.el('div', 'gcard type f', Icons(t.icon) + '<div class="gt">' + t.name + '</div>'), function () {
        App.open('catalog', { type: t.type });
      });
      grid.appendChild(c);
    });
    Data.genres.forEach(function (g) {
      var c = Cards.genre({ name: g.name, image: g.image });
      c.__action = function () { App.open('genre', { name: g.name, type: 0 }); };
      grid.appendChild(c);
    });
    el.appendChild(grid);
    return { el: el, side: 'genres', onShow: function () {} };
  }

  /* ---------------- studios ---------------- */
  function collections() {
    var el = U.el('div', 'screen sy');
    el.setAttribute('data-top', '30');
    el.innerHTML = '<div class="ctitle"><h1>სტუდიები</h1></div>';
    var grid = U.el('div', 'grid');
    grid.style.paddingTop = '34px';
    el.appendChild(grid);
    function load() {
      grid.innerHTML = '';
      grid.appendChild(Cards.loader());
      Api.collections().then(function (cs) {
        grid.innerHTML = '';
        cs.forEach(function (c) { grid.appendChild(Cards.collection(c)); });
        if (!cs.length) grid.appendChild(Cards.message('სტუდიები ვერ მოიძებნა'));
        if (App.isTop(screen)) Nav.first();
      }).catch(function () { fail(grid, load); });
    }
    var screen = { el: el, side: 'studios', onShow: function (first) { if (first) load(); } };
    return screen;
  }

  // params: { key, title }
  function collection(params) {
    var el = U.el('div', 'screen');
    el.innerHTML = '<div class="ctitle"><h1></h1><span class="count"></span></div>';
    U.$('h1', el).textContent = params.title || params.key;
    var countEl = U.$('.count', el);
    var wrap = U.el('div', 'gridwrap sy');
    wrap.style.top = '120px';
    wrap.setAttribute('data-top', '20');
    var grid = U.el('div', 'grid');
    wrap.appendChild(grid);
    el.appendChild(wrap);
    var pager = U.el('div', 'pager');
    var page = 1, total = 1;
    var prev = Cards.button('წინა', '', function () { if (page > 1) { page--; load(); } });
    var pn = U.el('span', 'pn', '1 / 1');
    var next = Cards.button('შემდეგი', '', function () { if (page < total) { page++; load(); } });
    pager.appendChild(prev); pager.appendChild(pn); pager.appendChild(next);
    el.appendChild(pager);

    function load() {
      grid.innerHTML = '';
      grid.appendChild(Cards.loader());
      wrap.scrollTop = 0;
      Api.collection(params.key, page).then(function (r) {
        var c = r.collection || {};
        if (c.title) U.$('h1', el).textContent = U.decode(c.title);
        var pg = r.pagination || {};
        total = pg.total_pages || 1;
        countEl.textContent = (pg.total_movies || (r.movies || []).length) + ' შედეგი';
        grid.innerHTML = '';
        (r.movies || []).forEach(function (m) { grid.appendChild(Cards.movie(m)); });
        pn.textContent = page + ' / ' + total;
        prev.classList.toggle('off', page <= 1);
        next.classList.toggle('off', page >= total);
        var f = grid.querySelector('.card');
        if (f && App.isTop(screen)) Nav.focus(f);
      }).catch(function () { fail(grid, load); });
    }
    var screen = { el: el, side: 'studios', onShow: function (first) { if (first) load(); } };
    return screen;
  }

  /* ---------------- search ---------------- */
  /*
   * Our own keyboard: the TV's has no Georgian letters. 36 letter keys, then digits, language, space.
   * The TV's keyboard still opens with OK on the text field.
   */
  var KB = {
    ka: 'აბგდევზთიკლმნოპჟრსტუფქღყშჩცძწჭხჯჰ-:.',
    en: 'abcdefghijklmnopqrstuvwxyz-:.,\'&!?+/'
  };
  function keyboard(onType, onDelete, onClear) {
    var el = U.el('div', 'kb');
    el.setAttribute('data-mem', '1');
    var lang = Media.pref('kbd') === 'en' ? 'en' : 'ka', letters = [], i;
    function add(label, cls, fn) {
      var k = Cards.act(U.el('div', 'key f' + (cls ? ' ' + cls : ''), label), fn);
      el.appendChild(k);
      return k;
    }
    function type(k) { onType(k.textContent); }
    for (i = 0; i < 36; i++) letters.push(add('', '', type));
    for (i = 1; i <= 10; i++) add(String(i % 10), 'num', type);
    add(Icons('erase'), 'num', onDelete);
    add(Icons('close'), 'num', onClear);
    var sw = add('', 'w2', function () {
      lang = lang === 'ka' ? 'en' : 'ka';
      Media.pref('kbd', lang);
      draw();
    });
    add('სივრცე', 'w4', function () { onType(' '); });
    function draw() {
      letters.forEach(function (k, n) { k.textContent = KB[lang].charAt(n); });
      sw.textContent = lang === 'ka' ? 'ABC' : 'აბგ';
    }
    draw();
    letters[0].classList.add('autofocus');
    return el;
  }

  function search() {
    var el = U.el('div', 'screen');
    var box = U.el('div', 'sbox f', Icons('search') + '<input type="text" placeholder="ძიება" autocomplete="off" spellcheck="false">');
    var input = U.$('input', box);
    // the field and the keyboard are one group for up / down, the results another
    var left = U.el('div', 'skb');
    left.setAttribute('data-group', 'kb');
    left.appendChild(box);
    left.appendChild(keyboard(function (c) {
      if (c === ' ' && !/\S$/.test(input.value)) return;
      edit(input.value + c);
    }, function () { edit(input.value.slice(0, -1)); }, function () { edit(''); }));
    el.appendChild(left);
    var hint = U.el('div', 'shint', 'ჩაწერეთ ფილმის ან სერიალის სახელი (ქართულად ან ინგლისურად)');
    el.appendChild(hint);
    var wrap = U.el('div', 'gridwrap sy sres');
    wrap.setAttribute('data-group', 'results');
    wrap.style.top = '230px';
    wrap.style.bottom = '0';
    wrap.setAttribute('data-top', '20');
    var grid = U.el('div', 'grid');
    wrap.appendChild(grid);
    el.appendChild(wrap);

    Cards.act(box, function () { input.focus(); });
    var seq = 0, last = null;
    function run() {
      var q = input.value.trim();
      if (q === last) return;
      last = q;
      var my = ++seq;
      if (q.length < 2) { suggestions(); return; }
      hint.textContent = 'ძიება: „' + q + '“';
      grid.innerHTML = '';
      grid.appendChild(Cards.loader());
      Api.search(q).then(function (list) {
        if (my !== seq) return;
        grid.innerHTML = '';
        hint.textContent = list.length ? 'შედეგი: ' + list.length : 'ვერაფერი მოიძებნა: „' + q + '“';
        list.forEach(function (m) { grid.appendChild(Cards.movie(m)); });
      }).catch(function () { if (my === seq) { grid.innerHTML = ''; hint.textContent = 'ძიება ვერ მოხერხდა'; } });
    }
    function suggestions() {
      grid.innerHTML = '';
      hint.textContent = 'პოპულარული';
      Api.home().then(function (d) {
        if (input.value.trim().length >= 2) return;
        grid.innerHTML = '';
        (d.populars_list || []).slice(0, 12).forEach(function (m) { grid.appendChild(Cards.movie(m)); });
      }).catch(function () { hint.textContent = ''; });
    }
    var later = U.debounce(run, 450);
    function edit(v) { input.value = v; input.scrollLeft = input.scrollWidth; later(); }
    input.addEventListener('input', later);
    input.addEventListener('keydown', function (ev) {
      if (ev.keyCode === U.KEY.ENTER) { ev.preventDefault(); input.blur(); run(); var f = grid.querySelector('.card'); if (f) Nav.focus(f); }
    });
    input.addEventListener('blur', run);

    var screen = {
      el: el, side: 'search',
      // while the text field has the cursor, keys belong to it (down leaves it)
      onKey: function (ev) {
        var k = ev.keyCode;
        if (document.activeElement !== input) {
          // up from the first line of results: the text field
          if (k !== U.KEY.UP || !wrap.contains(Nav.current())) return false;
          if (!Nav.move('up')) Nav.focus(box);
          return true;
        }
        if (k === U.KEY.DOWN) { input.blur(); Nav.move('down'); return true; }
        if (k === U.KEY.UP) { input.blur(); return true; }
        if (k === U.KEY.BACK || k === U.KEY.ESC) { input.blur(); return true; }
        return 'native';
      },
      onShow: function (first) {
        if (first) suggestions();
      }
    };
    return screen;
  }

  return { home: home, catalog: catalog, genre: function (g) { return catalog({ genre: g.name, type: g.type || 0, title: g.name }); },
    genres: genres, collections: collections, collection: collection, search: search };
})();
