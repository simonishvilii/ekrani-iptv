/* App shell: side rail, screen stack, keys that work everywhere, toast. */
var App = (function () {
  'use strict';

  var VERSION = '1.0.1';
  var K = U.KEY, side, box, stack = [], toastTimer = 0, exitAt = 0;

  function section(key, icon, title, sec) { return { key: key, icon: icon, label: title, name: 'catalog', params: { title: title, side: key, query: { section: sec, sort: 'newest' } } }; }
  var MENU = [
    { key: 'search', icon: 'search', label: 'ძიება', name: 'search' },
    { key: 'home', icon: 'home', label: 'მთავარი' },
    section('movies', 'film', 'ფილმები', 'movies'),
    section('series', 'tv', 'სერიალები', 'series'),
    section('turkish', 'heart', 'თურქული', 'turkish'),
    section('animation', 'sparkle', 'ანიმაცია', 'animation'),
    section('anime', 'star', 'ანიმე', 'anime'),
    { key: 'library', icon: 'bookmark', label: 'ჩემი სია', name: 'library' },
    { key: 'settings', icon: 'settings', label: 'პარამეტრები', name: 'settings' }
  ];

  function top() { return stack[stack.length - 1]; }

  function buildSide() {
    side = U.el('div', '', '<img class="logo" src="img/logo.png" alt="">');
    side.id = 'side';
    ['data-mem', 'data-nofirst'].forEach(function (a) { side.setAttribute(a, ''); });
    side.setAttribute('data-group', 'side');
    MENU.forEach(function (m) {
      var e = Ui.act(U.el('div', 'mi f', Icons(m.icon) + '<span>' + m.label + '</span>'), function () {
        // the menu entry of the open screen just leads back into it
        if (stack.length <= 2 && top().side === m.key) return enter();
        while (stack.length > 1) drop();
        if (m.name) push(create(m.name, m.params)); else { showTop(false); }
      });
      e.setAttribute('data-side', m.key);
      side.appendChild(e);
    });
    document.body.appendChild(side);
  }

  function create(name, params) { return name === 'details' ? Details.create(params) : Screens[name](params || {}); }
  function drop() { var s = stack.pop(); if (s.el.parentNode) s.el.parentNode.removeChild(s.el); }

  // focus back into the open screen
  function enter() {
    var s = top();
    if (s.last && s.el.contains(s.last)) return Nav.focus(s.last, { noScroll: true });
    var f = U.$('.f', s.el);
    if (f) Nav.focus(f);
  }
  function showTop(first) {
    var s = top(), key = '';
    stack.forEach(function (y) { y.el.style.display = y === s ? '' : 'none'; if (y.side) key = y.side; });
    U.$$('.mi', side).forEach(function (e) {
      var on = e.getAttribute('data-side') === key;
      e.classList.toggle('active', on);
      if (on) side.__last = e;
    });
    if (s.onShow) s.onShow(first);
    var c = Nav.current();
    if (!c || !s.el.contains(c)) enter();
  }
  function push(s) { stack.push(s); box.appendChild(s.el); showTop(true); }
  function open(name, params) { push(create(name, params)); }

  function back() {
    if (side.contains(Nav.current())) {
      if (stack.length === 1) return leave();
      return enter();
    }
    if (stack.length > 1) { drop(); return showTop(false); }
    // on home: first to the start of the page, then out
    var f = U.$('.shelf .f', top().el);
    if (f && Nav.current() !== f && U.$('.rows', top().el).scrollTop > 0) return Nav.focus(f);
    leave();
  }
  function leave() {
    if (Date.now() - exitAt > 2500) { exitAt = Date.now(); return toast('გასასვლელად კიდევ ერთხელ დააჭირე „უკან“-ს'); }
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

  function save(x) { toast((Store.saved.toggle(x) ? 'შენახულია: ' : 'სიიდან ამოღებულია: ') + x.title); }

  function onKey(ev) {
    var k = ev.keyCode, s = top(), c = Nav.current(), inSide = c && side.contains(c);
    var x = !inSide && c && c.__item && !c.__item.studio ? c.__item : null;
    if (s.onKey && !inSide && s.onKey(ev)) return true;
    if (k === K.PLAY && x) { Details.playCard(x); return true; }
    if (k === K.YELLOW) {
      x = x || (s.item && s.item());
      if (x) { save(x); if (s.redraw) s.redraw(); }
      return true;
    }
    if (k === K.LEFT && !inSide) { if (!Nav.move('left')) Nav.focus(side.__last || U.$('.mi', side)); return true; }
    if (k === K.RIGHT && inSide) { enter(); return true; }
    if (Ui.isBack(ev)) { back(); return true; }
    return false;
  }

  document.addEventListener('nav:change', function (ev) {
    var e = ev.detail, s = top(), inSide = side && side.contains(e);
    document.body.classList.toggle('side-open', !!inSide);
    if (s && s.el.contains(e)) { s.last = e; if (s.onFocus) s.onFocus(e); }
  });

  function applyAnim() { document.body.classList.toggle('noanim', !Store.pref('anim')); }

  function start() {
    applyAnim();
    Nav.push(document.body, { onKey: onKey, focus: false });
    document.addEventListener('keydown', function (ev) {
      if (ev.ctrlKey || ev.altKey || ev.metaKey) return;
      if (Nav.key(ev)) { ev.preventDefault(); ev.stopPropagation(); }
    }, true);
    // a hidden app must not keep playing
    document.addEventListener('visibilitychange', function () { if (document.hidden && Player.isOpen()) Player.close(); });
    buildSide();
    box = U.el('div', '');
    box.id = 'screens';
    box.setAttribute('data-group', 'main');
    document.body.appendChild(box);
    push(Screens.home());
    var sp = document.getElementById('splash');
    setTimeout(function () { sp.classList.add('out'); setTimeout(function () { sp.parentNode.removeChild(sp); }, 350); }, 400);
  }

  return { VERSION: VERSION, start: start, open: open, toast: toast, save: save, applyAnim: applyAnim,
    isTop: function (s) { return top() === s && !Player.isOpen() && !U.$('.dlg, .pick'); },
    refresh: function () { showTop(false); } };
})();
