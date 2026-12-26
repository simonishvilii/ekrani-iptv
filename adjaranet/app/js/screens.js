/*
 * Screens. Each returns { el, side, onShow(first)?, onKey(ev)?, onFocus(e)? }.
 * Home: a "stage" on top describes the focused title, the shelves run below it.
 */
var Screens = (function () {
  'use strict';

  function screen(cls, side) { return { el: U.el('div', 'screen ' + cls), side: side }; }
  function empty(e) { while (e.firstChild) e.removeChild(e.firstChild); }

  /* ---------- home ---------- */
  function home() {
    var s = screen('home', 'home');
    s.el.innerHTML = '<div class="stage"><img class="bd" alt=""><div class="veil"></div><div class="sinfo"></div></div>' +
      '<div class="rows sy" data-snap data-top="0"></div>';
    var bd = U.$('.bd', s.el), info = U.$('.sinfo', s.el), rows = U.$('.rows', s.el);
    var shown = null, timer = 0, dwell = 0, slots = {}, resumeRow = null, stamp = 0, run = 0;

    function describe(x) {
      info.innerHTML = '<div class="h1">' + U.esc(x.title) + '</div>' + (x.en ? '<div class="h2">' + U.esc(x.en) + '</div>' : '') +
        '<div class="meta">' + Ui.meta(x) + '</div>' +
        (x.genres && x.genres.length ? '<div class="gen">' + U.esc(x.genres.slice(0, 4).join(', ')) + '</div>' : '') +
        '<div class="desc">' + U.esc(x.desc || '') + '</div>';
    }
    function stage(x) {
      if (!x || shown === x) return;
      shown = x;
      describe(x);
      clearTimeout(timer); clearTimeout(dwell);
      bd.classList.remove('in');
      // the picture and the text of the title come only once the focus rests on it
      timer = setTimeout(function () {
        if (!x.backdrop) return;
        var im = new Image();
        im.onload = function () { if (shown === x) { bd.src = im.src; bd.classList.add('in'); } };
        im.src = x.backdrop;
      }, 220);
      if (!x.desc && !x.studio) dwell = setTimeout(function () {
        Api.item(x.id).then(function (full) { x.desc = full.desc; if (shown === x) U.$('.desc', info).textContent = x.desc; }, function () {});
      }, 900);
    }

    function slot(id) {
      if (!slots[id]) { slots[id] = U.el('div', 'slot'); rows.appendChild(slots[id]); }
      return slots[id];
    }
    // put a shelf into its place without losing the focus inside it
    function fill(id, sec) {
      var box = slot(id), c = Nav.current(), had = c && box.contains(c), idx = had && c.parentNode ? Array.prototype.indexOf.call(c.parentNode.children, c) : 0;
      empty(box);
      if (sec) box.appendChild(sec);
      if (had) { if (sec) Nav.focus(sec.row.children[Math.min(idx, sec.row.children.length - 1)]); else Nav.first(); }
    }
    function titles(row, items) {
      var cards = items.map(function (x) { return Ui.poster(x); });
      if (row.query && !row.query.ids) cards.push(Ui.act(U.el('div', 'card more f', '<div class="cimg">' + Icons('grid') + '<span>ყველა</span></div>'), function () {
        App.open('catalog', { title: row.title, query: row.query });
      }));
      return Ui.shelf(row.title, cards);
    }
    function studios(list) {
      return Ui.shelf('სტუდიები', list.map(function (st) {
        var e = Ui.act(U.el('div', 'studio f', st.logo ? '<img src="' + st.logo + '" alt="">' : '<span>' + U.esc(st.title) + '</span>'), function () {
          App.open('catalog', { title: st.title, query: { studio: st.key, sort: 'newest' } });
        });
        e.__item = { studio: true, title: st.title, type: 'movie', genres: [], desc: st.count + ' სათაური' };
        return e;
      }));
    }
    function resume() {
      var list = Store.unfinished().slice(0, 20), key = list.map(function (h) { return h.id + ':' + h.time; }).join();
      if (key === resumeRow) return;
      resumeRow = key;
      fill('resume', list.length ? Ui.shelf('განაგრძე ყურება', list.map(Ui.resumeCard)) : null);
    }

    /* the rows of the last visit are drawn at once; the server's answer then replaces what changed */
    function load() {
      var my = ++run, saved = Store.get('rows', []), sig = {}, first = !stamp;
      stamp = Date.now();
      slot('resume'); slot('msg');
      if (first) {
        resume();
        saved.forEach(function (r) { sig[r.id] = ids(r.items); fill(r.id, titles(r, r.items)); });
        if (!saved.length) slot('msg').appendChild(Ui.loader());
      }
      function ids(a) { return a.map(function (x) { return x.id + x.ep; }).join(); }

      Promise.all([Api.hero().catch(function () { return { items: [] }; }), Api.rows()]).then(function (r) {
        if (my !== run) return;
        var list = r[1], fresh = [];
        empty(slot('msg'));
        if (r[0].items.length) list.unshift({ id: 'hero', title: 'რჩეული', items: r[0].items });
        // rows the server no longer has go away, the rest take the server's order
        Object.keys(slots).forEach(function (id) {
          if (id !== 'resume' && id !== 'msg' && !list.some(function (x) { return x.id === id; })) { fill(id, null); rows.removeChild(slots[id]); delete slots[id]; }
        });
        list.forEach(function (row) { rows.appendChild(slot(row.id)); });

        // two rows at a time: quick to appear, and light on the server
        var i = 0, failed = 0;
        function next() {
          if (my !== run || i >= list.length) return Promise.resolve();
          var row = list[i++];
          var job = row.id === 'studios' ? Api.studios().then(function (st) { fill(row.id, st.length ? studios(st) : null); }) :
            (row.items ? Promise.resolve(row) : Api.content({ section: row.query.section, ids: row.query.ids, genre: row.query.genre, studio: row.query.studio, sort: row.query.sort, limit: 18 })).then(function (c) {
              if (my !== run) return;
              if (c.items.length) fresh.push({ id: row.id, title: row.title, query: row.query, items: c.items.map(Store.card) });
              if (sig[row.id] !== ids(c.items)) fill(row.id, c.items.length ? titles(row, c.items) : null);
              if (!shown) Nav.first();
            });
          return job.catch(function () { failed++; }).then(next);
        }
        return Promise.all([next(), next()]).then(function () {
          if (my !== run) return;
          fresh.sort(function (a, b) { return pos(a) - pos(b); });
          if (fresh.length && !failed) Store.set('rows', fresh);
          if (!fresh.length) throw new Error('empty');
        });
        function pos(a) { for (var j = 0; j < list.length; j++) if (list[j].id === a.id) return j; return 99; }
      }).catch(function (e) {
        if (my !== run) return;
        stamp = 1;   // asks again on the next visit
        empty(slot('msg'));
        if (saved.length || shown) return App.toast(Ui.errorText(e));
        rows.insertBefore(slot('msg'), rows.firstChild);
        slot('msg').appendChild(Ui.message(Ui.errorText(e), function () { empty(slot('msg')); slot('msg').appendChild(Ui.loader()); load(); }));
        Nav.first();
      });
    }

    s.onFocus = function (e) { if (e.__item) stage(e.__item); };
    s.onShow = function (first) {
      if (!first) resume();
      if (Date.now() - stamp > 15 * 60000) load();
    };
    return s;
  }

  /* ---------- poster grid with endless pages ---------- */
  // fetch(page) -> { items, pages, total }
  function grid(box, fetch, opts) {
    opts = opts || {};
    var list = U.el('div', 'grid'), foot = U.el('div', 'foot'), page = 0, pages = 1, busy = false, dead = false, seen = {}, n = 0;
    box.appendChild(list);
    box.appendChild(foot);
    function more() {
      if (busy || dead || page >= pages) return;
      busy = true;
      empty(foot);
      foot.appendChild(Ui.loader());
      fetch(page + 1).then(function (r) {
        if (dead) return;
        busy = false;
        page++;
        pages = r.pages;
        empty(foot);
        var hadFocus = n > 0;
        r.items.forEach(function (x) {
          if (seen[x.id]) return;
          seen[x.id] = true;
          n++;
          list.appendChild(Ui.poster(x));
        });
        if (opts.onCount) opts.onCount(r.total);
        if (!n) foot.appendChild(Ui.message(opts.none || 'ვერაფერი მოიძებნა'));
        else if (!hadFocus && opts.onFirst) opts.onFirst(list);
        trim();
      }).catch(function (e) {
        if (dead) return;
        busy = false;
        empty(foot);
        foot.appendChild(Ui.message(Ui.errorText(e), more));
        if (!n && opts.onFail) opts.onFail(foot);
      });
    }
    // posters far from the view give their memory back (the TV has little)
    function trim() {
      if (n < 120) return;
      var top = box.scrollTop - 2600, bottom = box.scrollTop + 3700;
      U.$$('img', list).forEach(function (im) {
        var y = im.parentNode.parentNode.offsetTop, near = y > top && y < bottom;
        if (!near && im.src && !im.__src) { im.__src = im.src; im.removeAttribute('src'); }
        else if (near && im.__src) { im.src = im.__src; im.__src = null; }
      });
    }
    var tick = 0;
    box.onscroll = function () {
      if (box.scrollTop + box.clientHeight > box.scrollHeight - 1500) more();
      clearTimeout(tick);
      tick = setTimeout(trim, 200);
    };
    more();
    return { stop: function () { dead = true; } };
  }

  /* ---------- catalogue ---------- */
  var SORTS = [['newest', 'ახალი დამატებული'], ['popular', 'პოპულარული'], ['rating', 'რეიტინგით'], ['title', 'ანბანით']];
  var YEAR = new Date().getFullYear();
  var YEARS = [['', 'ყველა წელი'], [YEAR + '-' + YEAR, String(YEAR)], [(YEAR - 1) + '-' + (YEAR - 1), String(YEAR - 1)], [(YEAR - 5) + '-' + YEAR, 'ბოლო 5 წელი'],
    ['2010-2019', '2010–2019'], ['2000-2009', '2000–2009'], ['1990-1999', '1990–1999'], ['-1989', '1989-მდე']];
  var RATINGS = [['', 'ნებისმიერი'], ['6', '6-დან'], ['7', '7-დან'], ['8', '8-დან']];
  function label(set, v) { for (var i = 0; i < set.length; i++) if (set[i][0] === v) return set[i][1]; return set[0][1]; }

  // params: { title, query: { section?, sort?, genre?, studio? }, side? }
  function catalog(p) {
    var s = screen('catalog', p.side);
    var q = { sort: p.query.sort || 'newest', genre: '', years: '', rating: '' }, g = null;
    s.el.innerHTML = '<div class="chead"><div class="h1">' + U.esc(p.title) + '</div><div class="count"></div><div class="filters" data-mem></div></div><div class="gbox sy" data-top="16" data-bottom="60"></div>';
    var bar = U.$('.filters', s.el), box = U.$('.gbox', s.el), count = U.$('.count', s.el);

    function chip(icon, text, on, open) { bar.appendChild(Ui.act(U.el('div', 'chip f' + (on ? ' on' : ''), Icons(icon) + '<span>' + U.esc(text) + '</span>'), open)); }
    function choose(title, set, name) {
      Ui.pick(title, [{ list: set.map(function (o) { return { label: o[1], value: o[0], on: o[0] === q[name] }; }), pick: function (v) { if (v !== q[name]) { q[name] = v; reload(); } } }]);
    }
    function drawBar() {
      var c = Nav.current(), i = c && bar.contains(c) ? Array.prototype.indexOf.call(bar.children, c) : -1;
      empty(bar);
      chip('sort', label(SORTS, q.sort), false, function () { choose('დალაგება', SORTS, 'sort'); });
      if (!p.query.genre) chip('tag', q.genre || 'ჟანრი', !!q.genre, function () {
        Api.facets(p.query.section).then(function (list) {
          choose('ჟანრი', [['', 'ყველა ჟანრი']].concat(list.map(function (x) { return [x, x]; })), 'genre');
        }, function (e) { App.toast(Ui.errorText(e)); });
      });
      chip('calendar', q.years ? label(YEARS, q.years) : 'წელი', !!q.years, function () { choose('გამოსვლის წელი', YEARS, 'years'); });
      chip('star', q.rating ? 'IMDb ' + label(RATINGS, q.rating) : 'რეიტინგი', !!q.rating, function () { choose('IMDb რეიტინგი', RATINGS, 'rating'); });
      if (q.genre || q.years || q.rating) chip('close', 'გასუფთავება', false, function () { q.genre = q.years = q.rating = ''; reload(); });
      if (i >= 0) Nav.focus(bar.children[Math.min(i, bar.children.length - 1)]);
    }
    function reload() {
      if (g) g.stop();
      drawBar();
      empty(box);
      box.scrollTop = 0;
      count.textContent = '';
      var y = q.years.split('-');
      g = grid(box, function (page) {
        return Api.content({ section: p.query.section, studio: p.query.studio, genre: p.query.genre || (q.genre && Api.genreParam(q.genre)), sort: q.sort,
          yearFrom: y[0], yearTo: y[1], minRating: q.rating, page: page, limit: 24 });
      }, {
        none: 'ამ ფილტრებით ვერაფერი მოიძებნა',
        onCount: function (t) { count.textContent = t; },
        onFirst: function (list) { if (App.isTop(s) && !(Nav.current() && (bar.contains(Nav.current()) && s.used))) Nav.focus(list.firstChild); },
        onFail: function (foot) { if (App.isTop(s)) Nav.focus(U.$('.btn', foot)); }
      });
    }
    s.onKey = function (ev) {
      if (Nav.current() && bar.contains(Nav.current())) s.used = true;
      // Back from deep in the list first returns to its start
      if (Ui.isBack(ev) && box.scrollTop > 900) { var f = U.$('.card', box); box.scrollTop = 0; if (f) Nav.focus(f); return true; }
      return false;
    };
    s.onShow = function (first) { if (first) reload(); };
    return s;
  }

  /* ---------- search ---------- */
  var KEYS = { ka: 'აბგდევზთიკლმნოპჟრსტუფქღყშჩცძწჭხჯჰ1234567890', en: 'abcdefghijklmnopqrstuvwxyz1234567890' };
  function search() {
    var s = screen('search', 'search'), q = '', asked = null, timer = 0;
    s.el.innerHTML = '<div class="kbox"><div class="field"></div><div class="keys" data-mem></div><div class="recent"></div></div><div class="gbox sy" data-top="16" data-bottom="60"></div>';
    var field = U.$('.field', s.el), keys = U.$('.keys', s.el), recent = U.$('.recent', s.el), box = U.$('.gbox', s.el);

    function draw() { field.innerHTML = Icons('search') + (q ? '<span>' + U.esc(q) + '</span><u></u>' : '<em>ფილმის ან სერიალის სახელი</em>'); }
    function set(t, now) {
      q = t.slice(0, 60);
      draw();
      clearTimeout(timer);
      timer = setTimeout(go, now ? 0 : 550);
    }
    function key(html, cls, fn) { keys.appendChild(Ui.act(U.el('div', 'key f ' + cls, html), fn)); }
    function drawKeys() {
      empty(keys);
      KEYS[Store.pref('kb')].split('').forEach(function (c) { key(c, '', function () { set(q + c); }); });
      key('', 'w2 lang', function () { Store.pref('kb', Store.pref('kb') === 'ka' ? 'en' : 'ka'); drawKeys(); Nav.focus(U.$('.lang', keys)); });
      U.$('.lang', keys).textContent = Store.pref('kb') === 'ka' ? 'ABC' : 'აბგ';
      key('სივრცე', 'w3', function () { if (q && !/ $/.test(q)) set(q + ' '); });
      key(Icons('close'), 'w1', function () { set('', true); });
      key('⌫', 'w2', function () { set(q.slice(0, -1)); });
    }
    function drawRecent() {
      var list = Store.get('searches', []);
      empty(recent);
      if (!list.length) return;
      recent.appendChild(U.el('div', 'pgroup', 'ბოლო ძიებები'));
      list.slice(0, 5).forEach(function (t) { recent.appendChild(Ui.act(U.el('div', 'chip f', '<span>' + U.esc(t) + '</span>'), function () { set(t, true); })); });
    }
    function cards(title, items) {
      empty(box);
      box.scrollTop = 0;
      box.appendChild(U.el('div', 'stt', U.esc(title)));
      var g = U.el('div', 'grid five');
      items.forEach(function (x) {
        g.appendChild(Ui.poster(x, { open: function () {
          var t = q.trim();
          if (t.length > 1) Store.set('searches', [t].concat(Store.get('searches', []).filter(function (y) { return y !== t; })).slice(0, 8));
          App.open('details', x);
        } }));
      });
      box.appendChild(g);
    }
    function go() {
      var t = q.trim();
      if (t === asked) return;
      asked = t;
      if (t.length < 2) {
        return Api.content({ section: 'popular', sort: 'popular', limit: 20 }).then(function (r) { if (asked === t) cards('ხშირად უყურებენ', r.items); }, function () { asked = null; });
      }
      box.classList.add('dim');
      Api.search(t).then(function (items) {
        if (asked !== t) return;
        box.classList.remove('dim');
        if (items.length) return cards('ნაპოვნია ' + items.length, items);
        empty(box);
        box.appendChild(Ui.message('„' + t + '“ ვერ მოიძებნა. სცადე უფრო მოკლედ ან ინგლისური სახელით.'));
      }).catch(function (e) {
        if (asked !== t) return;
        asked = null;
        box.classList.remove('dim');
        empty(box);
        box.appendChild(Ui.message(Ui.errorText(e), go));
      });
    }
    s.onKey = function (ev) {
      var k = ev.keyCode;
      if (k >= 48 && k <= 57 || k >= 96 && k <= 105) { set(q + String(k - (k >= 96 ? 96 : 48))); return true; }
      // a real keyboard
      if (ev.key && ev.key.length === 1 && /[a-zა-ჰ '\-]/i.test(ev.key)) { set(q + ev.key); return true; }
      if (k === U.KEY.BACKSPACE && q) { set(q.slice(0, -1)); return true; }
      return false;
    };
    s.onShow = function (first) {
      if (first) { drawKeys(); draw(); go(); }
      drawRecent();
    };
    return s;
  }

  /* ---------- my list ---------- */
  function library() {
    var s = screen('library', 'library'), tab = 'resume';
    s.el.innerHTML = '<div class="chead"><div class="h1">ჩემი სია</div><div class="filters" data-mem></div></div><div class="gbox sy" data-top="16" data-bottom="60"></div>';
    var bar = U.$('.filters', s.el), box = U.$('.gbox', s.el);
    var TABS = [['resume', 'ნანახი', 'history'], ['saved', 'შენახული', 'bookmark']];
    function draw(focusTab) {
      empty(bar); empty(box);
      TABS.forEach(function (t) {
        var e = Ui.act(U.el('div', 'chip f' + (t[0] === tab ? ' on' : ''), Icons(t[2]) + '<span>' + t[1] + '</span>'), function () { tab = t[0]; draw(true); });
        bar.appendChild(e);
        if (focusTab && t[0] === tab) Nav.focus(e);
      });
      var items = tab === 'saved' ? Store.saved.all() : Store.history.all();
      if (!items.length) {
        return box.appendChild(Ui.message(tab === 'saved' ? 'შენახული ჯერ არაფერია. ნებისმიერ სათაურზე დააჭირე პულტის ყვითელ ღილაკს.' : 'აქ გამოჩნდება ყველაფერი, რასაც უყურებ.'));
      }
      var g = U.el('div', 'grid');
      items.forEach(function (x) { g.appendChild(tab === 'saved' ? Ui.poster(x) : Ui.resumeCard(x)); });
      box.appendChild(g);
    }
    s.onKey = function (ev) {
      var c = Nav.current();
      if (ev.keyCode === U.KEY.RED && tab === 'resume' && c && c.__item) { Store.history.remove(c.__item.id); draw(true); App.toast('ისტორიიდან წაიშალა'); return true; }
      return false;
    };
    s.redraw = function () { draw(true); };
    s.onShow = function (first) {
      var c = s.last && s.last.__item, sc = box.scrollTop;
      draw(false);
      box.scrollTop = sc;
      if (!first) s.last = (c && U.$$('.card', box).filter(function (e) { return e.__item.id === c.id; })[0]) || U.$('.card', box) || bar.firstChild;
    };
    return s;
  }

  /* ---------- settings ---------- */
  var QUALITY = [['auto', 'ავტომატური'], ['2160', '4K-მდე'], ['1080', '1080p-მდე'], ['720', '720p-მდე'], ['480', '480p-მდე']];
  function settings() {
    var s = screen('settings', 'settings');
    s.el.innerHTML = '<div class="chead"><div class="h1">პარამეტრები</div></div><div class="gbox sy" data-top="16" data-bottom="60"></div>';
    var box = U.$('.gbox', s.el);
    function onoff(name) { return Store.pref(name) ? 'ჩართულია' : 'გამორთულია'; }
    function draw(keep) {
      empty(box);
      var rows = [
        ['next', 'შემდეგი სერია ავტომატურად', 'სერიის ბოლოს 10 წამში თავისით გადადის', onoff('autoNext'), function () { Store.pref('autoNext', !Store.pref('autoNext')); }],
        ['hd', 'ვიდეოს ხარისხი', 'ნელ ინტერნეტზე აირჩიე დაბალი', label(QUALITY, Store.pref('quality')), function () {
          Ui.pick('ვიდეოს ხარისხი', [{ list: QUALITY.map(function (o) { return { label: o[1], value: o[0], on: o[0] === Store.pref('quality') }; }), pick: function (v) { Store.pref('quality', v); draw(1); } }]);
        }],
        ['lock', 'უცხო ფლეიერების ამომხტარი ფანჯრები', 'თუ რომელიმე ფლეიერი არ ირთვება, სცადე დაშვება', Store.pref('popups') ? 'დაშვებულია' : 'დაბლოკილია', function () { Store.pref('popups', !Store.pref('popups')); }],
        ['sparkle', 'ანიმაციები', 'გამორთე, თუ გინდა მაქსიმალურად სწრაფი მუშაობა', onoff('anim'), function () { Store.pref('anim', !Store.pref('anim')); App.applyAnim(); }],
        ['trash', 'ისტორიის გასუფთავება', 'იშლება ნანახი და გაჩერების ადგილები, შენახული რჩება', '', function () {
          Ui.dialog('გავასუფთავო ისტორია?', 'ამის უკან დაბრუნება შეუძლებელია.', [{ label: 'გაუქმება' }, { label: 'გასუფთავება', cls: 'danger', fn: function () { Store.history.clear(); App.toast('ისტორია გასუფთავდა'); } }]);
        }]
      ];
      rows.forEach(function (r, i) {
        var e = Ui.act(U.el('div', 'srow f', Icons(r[0]) + '<div class="stx"><div>' + r[1] + '</div><small>' + r[2] + '</small></div><b>' + r[3] + '</b>'), function () { r[4](); if (i !== 1 && i !== 4) draw(i); });
        box.appendChild(e);
        if (keep === i) Nav.focus(e);
      });
      var about = U.el('div', 'about', '<div><b>პულტი</b> ▶ ჩართვა პირდაპირ სიიდან · <i class="dot y"></i> შენახვა · <i class="dot r"></i> ისტორიიდან წაშლა · CH +/− შემდეგი / წინა სერია</div>' +
        '<div class="ver">Adjaranet webOS ' + App.VERSION + ' · სერვერი: <span>მოწმდება…</span></div>');
      box.appendChild(about);
      var t = Date.now();
      Api.status(Api.ORIGIN + '/api/sections').then(function (st) {
        U.$('.ver span', about).textContent = st === 200 ? 'მუშაობს (' + (Date.now() - t) + ' მწმ)' : 'არ პასუხობს (' + (st || 'კავშირი') + ')';
      });
    }
    s.onShow = function (first) { if (first) draw(); };
    return s;
  }

  return { home: home, catalog: catalog, search: search, library: library, settings: settings };
})();
