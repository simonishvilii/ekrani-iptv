/* App shell: side menu, screen stack, back key, intro, toast. */
var App = (function () {
  'use strict';

  var VERSION = '1.0.2';
  var side, screensEl, stack = [], toastTimer = 0, exitArmed = 0, keyCount = 0;

  var MENU = [
    { key: 'home', icon: 'home', label: 'მთავარი', open: function () { goRoot(); } },
    { key: 'search', icon: 'search', label: 'ძიება', open: function () { openRoot('search'); } },
    { key: 'movies', icon: 'movie', label: 'ფილმები', open: function () { openRoot('catalog', { type: 0 }); } },
    { key: 'series', icon: 'tv', label: 'სერიალები', open: function () { openRoot('catalog', { type: 1 }); } },
    { key: 'animations', icon: 'sparkle', label: 'ანიმაციები', open: function () { openRoot('catalog', { type: 2 }); } },
    { key: 'animes', icon: 'anime', label: 'ანიმეები', open: function () { openRoot('catalog', { type: 3 }); } },
    { key: 'genres', icon: 'popcorn', label: 'ჟანრები', open: function () { openRoot('genres'); } },
    { key: 'studios', icon: 'collection', label: 'სტუდიები', open: function () { openRoot('collections'); } }
  ];

  function topScreen() { return stack[stack.length - 1]; }

  function buildSide() {
    side = U.el('div', '');
    side.id = 'side';
    side.setAttribute('data-mem', '');
    side.setAttribute('data-nofirst', '');
    side.setAttribute('data-group', 'side');
    MENU.forEach(function (m) {
      var e = Cards.act(U.el('div', 'mi f', Icons(m.icon) + '<span class="ml">' + m.label + '</span>'), function () {
        document.body.classList.remove('side-open');
        m.open();
      });
      e.setAttribute('data-side', m.key);
      side.appendChild(e);
    });
    document.body.appendChild(side);
  }

  function markSide() {
    var s = topScreen();
    U.$$('.mi', side).forEach(function (e) {
      var on = s && e.getAttribute('data-side') === s.side;
      e.classList.toggle('active', on);
      if (on) side.__last = e;
    });
  }

  function show(s, first) {
    stack.forEach(function (x) { x.el.style.display = x === s ? '' : 'none'; });
    markSide();
    if (s.onShow) s.onShow(first);
    if (!first && s.last && s.el.contains(s.last)) Nav.focus(s.last, { noScroll: true });
    else if (first) Nav.first();
  }

  function remember() {
    var s = topScreen(), c = Nav.current();
    if (s && c && s.el.contains(c)) s.last = c;
  }

  function push(s) {
    remember();
    stack.push(s);
    screensEl.appendChild(s.el);
    show(s, true);
  }

  function create(name, params) {
    if (name === 'details') return Details.create(params);
    return Screens[name](params || {});
  }

  function open(name, params) { push(create(name, params)); }

  // side menu: the chosen section sits right above home
  function openRoot(name, params) {
    while (stack.length > 1) { var x = stack.pop(); x.el.parentNode && x.el.parentNode.removeChild(x.el); }
    push(create(name, params));
  }
  function goRoot() {
    while (stack.length > 1) { var x = stack.pop(); x.el.parentNode && x.el.parentNode.removeChild(x.el); }
    show(stack[0], false);
    if (!stack[0].last) Nav.first();
  }

  function back() {
    if (document.body.classList.contains('side-open')) {
      // menu open: go back into the screen
      var s = topScreen();
      document.body.classList.remove('side-open');
      if (s && s.last && s.el.contains(s.last)) Nav.focus(s.last, { noScroll: true }); else Nav.first();
      return;
    }
    if (stack.length > 1) {
      var x = stack.pop();
      x.el.parentNode && x.el.parentNode.removeChild(x.el);
      show(topScreen(), false);
      return;
    }
    // home: press back twice to leave
    if (Date.now() - exitArmed < 2500) return exit();
    exitArmed = Date.now();
    toast('გასასვლელად კიდევ ერთხელ დააჭირეთ „უკან“');
  }

  function exit() {
    try { if (window.webOS && window.webOS.platformBack) return window.webOS.platformBack(); } catch (e) { /* ignore */ }
    try { if (window.PalmSystem && window.PalmSystem.platformBack) return window.PalmSystem.platformBack(); } catch (e) { /* ignore */ }
    window.close();
  }

  function toast(t) {
    var e = document.getElementById('toast');
    e.textContent = t;
    e.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { e.classList.remove('show'); }, 2600);
  }

  /* ---------- intro ---------- */
  function intro(done) {
    var box = document.getElementById('intro');
    var v = U.$('video', box);
    var finished = false;
    function end() {
      if (finished) return;
      finished = true;
      box.classList.add('out');
      setTimeout(function () { if (box.parentNode) box.parentNode.removeChild(box); }, 450);
      done();
    }
    if (Media.pref('noIntro')) { box.parentNode.removeChild(box); return done(); }
    v.addEventListener('ended', end);
    v.addEventListener('error', end);
    setTimeout(end, 8000);
    var p = v.play();
    if (p && p.catch) p.catch(end);
    return end;
  }

  function onKey(ev) {
    var k = ev.keyCode;
    var s = topScreen();
    if (s && s.onKey) {
      var r = s.onKey(ev);
      if (r === 'native') return 'native';
      if (r) return true;
    }
    var cur = Nav.current();
    var inSide = cur && side.contains(cur);
    // left edge of a screen opens the menu; right from the menu closes it
    if (k === U.KEY.LEFT && !inSide) {
      if (!Nav.move('left')) Nav.focus(side.__last || U.$('.mi', side));
      return true;
    }
    if (k === U.KEY.RIGHT && inSide) {
      var t = topScreen();
      document.body.classList.remove('side-open');
      if (t && t.last && t.el.contains(t.last)) Nav.focus(t.last, { noScroll: true }); else Nav.move('right');
      return true;
    }
    if (k === U.KEY.BACK || k === U.KEY.ESC || (k === U.KEY.BACKSPACE && document.activeElement.tagName !== 'INPUT')) { back(); return true; }
    return false;
  }

  document.addEventListener('nav:change', function (ev) {
    var e = ev.detail;
    var inSide = side && side.contains(e);
    document.body.classList.toggle('side-open', !!inSide);
    var s = topScreen();
    if (s && s.el.contains(e)) s.last = e;
  });

  function start() {
    buildSide();
    screensEl = U.el('div', '');
    screensEl.id = 'screens';
    screensEl.setAttribute('data-group', 'main');
    document.body.appendChild(screensEl);
    Nav.push(document.body, { onKey: onKey, focus: false });

    document.addEventListener('keydown', function (ev) {
      keyCount++;
      var r = Nav.key(ev);
      if (r === 'native') return;
      if (r) { ev.preventDefault(); ev.stopPropagation(); }
    }, true);

    // webOS: coming back to the app pauses nothing, but a hidden app must stop the film
    document.addEventListener('visibilitychange', function () {
      if (document.hidden && Player.isOpen()) Player.close();
    });

    var home = Screens.home();
    stack.push(home);
    screensEl.appendChild(home.el);
    intro(function () {
      var c = Nav.current();
      if (!c || !document.body.contains(c)) Nav.first();
    });
    show(home, true);
  }

  return {
    VERSION: VERSION, start: start, open: open, back: back, toast: toast,
    openDetails: function (m) { open('details', m); },
    keys: function () { return keyCount; },
    isTop: function (s) { return topScreen() === s && !Player.isOpen(); },
    refresh: function () {
      var s = topScreen();
      if (s && s.onShow) s.onShow(false);
      if (s && s.last && s.el.contains(s.last)) Nav.focus(s.last, { noScroll: true });
    }
  };
})();
