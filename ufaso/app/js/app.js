/* App shell: side rail, screen stack, back key, splash, dialogs, update notice. */
var App = (function () {
  'use strict';

  var VERSION = '2.0.4';
  var BUILD = 33;
  var side, screensEl, stack = [], toastTimer = 0, exitArmed = 0, busyEl = null;

  function menu() {
    var C = Api.CAT;
    var kids = Store.kids();
    var m = [
      { key: 'home', icon: 'home', label: 'მთავარი', open: function () { goRoot(); } },
      { key: 'search', icon: 'search', label: 'ძიება', open: function () { openRoot('search'); } }
    ];
    if (!kids) {
      m.push({ key: 'films', icon: 'film', label: 'ფილმები', open: function () { openRoot('catalog', { title: 'ფილმები ქართულად', category: C.FILMS }); } });
      m.push({ key: 'series', icon: 'tv', label: 'სერიალები', open: function () { openRoot('seriesCatalog'); } });
    }
    m.push({ key: 'anim', icon: 'sparkle', label: 'ანიმაციები', open: function () { openRoot('catalog', { title: 'ანიმაციები', category: C.ANIM }); } });
    m.push({ key: 'explore', icon: 'grid', label: 'კატეგორიები', open: function () { openRoot('explore'); } });
    m.push({ key: 'library', icon: 'history', label: 'ჩემი ფილმები', open: function () { openRoot('library', { tab: 'history' }); } });
    m.push({ key: 'settings', icon: 'settings', label: 'პარამეტრები', open: function () { openRoot('settings'); } });
    return m;
  }

  function topScreen() { return stack[stack.length - 1]; }

  function buildSide() {
    if (side && side.parentNode) side.parentNode.removeChild(side);
    side = U.el('div', '');
    side.id = 'side';
    side.setAttribute('data-mem', '');
    side.setAttribute('data-nofirst', '');
    side.setAttribute('data-group', 'side');
    side.appendChild(U.el('div', 'rlogo', '<img src="img/rail.png" alt=""><span>უფასო<br>ფილმები</span>'));
    menu().forEach(function (m) {
      var e = Cards.act(U.el('div', 'mi f', Icons(m.icon) + '<span class="ml">' + m.label + '</span>'), function () {
        document.body.classList.remove('side-open');
        m.open();
      });
      e.setAttribute('data-side', m.key);
      side.appendChild(e);
    });
    if (Store.kids()) side.appendChild(U.el('div', 'kidsflag', Icons('baby') + '<span class="ml">ბავშვის რეჟიმი</span>'));
    document.body.appendChild(side);
  }

  function markSide() {
    var s = topScreen();
    var key = s && s.side;
    if (!key) for (var i = stack.length - 1; i >= 0; i--) if (stack[i].side) { key = stack[i].side; break; }
    U.$$('.mi', side).forEach(function (e) {
      var on = e.getAttribute('data-side') === key;
      e.classList.toggle('active', on);
      if (on) side.__last = e;
    });
  }

  function show(s, first) {
    stack.forEach(function (x) { x.el.style.display = x === s ? '' : 'none'; });
    markSide();
    if (s.onShow) s.onShow(first);
    if (!first && s.last && s.el.contains(s.last)) Nav.focus(s.last, { noScroll: true });
    else if (first && (!Nav.current() || !s.el.contains(Nav.current()))) Nav.first();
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

  function clearToRoot() {
    while (stack.length > 1) { var x = stack.pop(); if (x.el.parentNode) x.el.parentNode.removeChild(x.el); }
  }
  // side menu: the chosen section sits right above home
  function openRoot(name, params) { clearToRoot(); push(create(name, params)); }
  function goRoot() {
    clearToRoot();
    show(stack[0], false);
    if (!stack[0].last || !stack[0].el.contains(stack[0].last)) Nav.first();
  }

  function back() {
    if (document.body.classList.contains('side-open')) {
      var s = topScreen();
      document.body.classList.remove('side-open');
      if (s && s.last && s.el.contains(s.last)) Nav.focus(s.last, { noScroll: true }); else Nav.first();
      return;
    }
    if (stack.length > 1) {
      var x = stack.pop();
      if (x.el.parentNode) x.el.parentNode.removeChild(x.el);
      show(topScreen(), false);
      return;
    }
    if (Date.now() - exitArmed < 2500) return exit();
    exitArmed = Date.now();
    toast('გასასვლელად ისევ დააჭირე „უკან"');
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
    toastTimer = setTimeout(function () { e.classList.remove('show'); }, 2800);
  }

  function busy(on) {
    if (!busyEl) { busyEl = U.el('div', 'busy hidden', '<div class="loader"><i></i><i></i><i></i></div>'); document.body.appendChild(busyEl); }
    busyEl.classList.toggle('hidden', !on);
  }

  /* ---------- dialogs ---------- */
  // buttons: [{ label, cls, fn }] ; opts: { image, noBack }
  function dialog(title, text, buttons, opts) {
    opts = opts || {};
    var layer = U.el('div', 'dlg');
    var box = U.el('div', 'dbox');
    if (opts.image) box.appendChild(U.el('img', 'dimg')).src = opts.image;
    box.appendChild(U.el('div', 'dt', U.esc(title)));
    if (text) box.appendChild(U.el('div', 'dx', U.esc(text)));
    if (opts.body) box.appendChild(opts.body);
    var row = U.el('div', 'dbtns');
    function close() {
      Nav.pop(layer);
      if (layer.parentNode) layer.parentNode.removeChild(layer);
    }
    buttons.forEach(function (b) {
      row.appendChild(Cards.button(b.label, b.cls || '', function () { if (b.keep !== true) close(); if (b.fn) b.fn(); }));
    });
    box.appendChild(row);
    layer.appendChild(box);
    document.body.appendChild(layer);
    Nav.push(layer, {
      focus: row.querySelector('.btn'),
      onKey: function (ev) {
        var k = ev.keyCode;
        if (k === U.KEY.BACK || k === U.KEY.ESC || k === U.KEY.BACKSPACE) { if (!opts.noBack) close(); return true; }
        return false;
      }
    });
    return close;
  }

  function confirm(title, text, okLabel, fn) {
    dialog(title, text, [{ label: okLabel, cls: 'primary', fn: fn }, { label: 'გაუქმება' }]);
  }

  // four-digit PIN with the remote's digits or the on-screen pad; onDone(pin) -> true closes
  function askPin(title, text, onDone) {
    var val = '';
    var body = U.el('div', 'pinbox');
    var dots = U.el('div', 'pindots');
    var pad = U.el('div', 'pinpad');
    body.appendChild(dots); body.appendChild(pad);
    var close;
    function draw() {
      dots.innerHTML = [0, 1, 2, 3].map(function (i) { return '<i' + (i < val.length ? ' class="on"' : '') + '></i>'; }).join('');
    }
    function add(d) {
      if (val.length >= 4) return;
      val += d;
      draw();
      if (val.length === 4) setTimeout(function () {
        var pin = val;
        if (onDone(pin) !== false) close();
        else { val = ''; draw(); }
      }, 150);
    }
    ['1', '2', '3', '4', '5', '6', '7', '8', '9', '⌫', '0', '✓'].forEach(function (d) {
      pad.appendChild(Cards.act(U.el('div', 'pk f', d), function () {
        if (d === '⌫') { val = val.slice(0, -1); draw(); }
        else if (d === '✓') { /* four digits finish by themselves */ }
        else add(d);
      }));
    });
    draw();
    close = dialog(title, text, [{ label: 'გაუქმება' }], { body: body });
    var layer = body.closest('.dlg');
    Nav.focus(pad.children[0]);
    var handler = function (ev) {
      if (!document.body.contains(layer)) { document.removeEventListener('keydown', handler, true); return; }
      var k = ev.keyCode;
      if (k >= 48 && k <= 57) { add(String(k - 48)); ev.preventDefault(); ev.stopPropagation(); }
      else if (k >= 96 && k <= 105) { add(String(k - 96)); ev.preventDefault(); ev.stopPropagation(); }
    };
    document.addEventListener('keydown', handler, true);
  }

  /* ---------- update notice and maintenance (appebi/apisganaxleba.json, "webos" block) ---------- */
  function checkUpdate(manual) {
    Api.appConfig().then(function (c) {
      var g = c.global || {}, w = c.webos || {};
      if (g.maintenance) {
        dialog('ტექნიკური სამუშაოები', g.maintenanceMessage || 'სერვერი დროებით მიუწვდომელია. სცადეთ ცოტა ხანში.', [{ label: 'კარგი' }]);
        return;
      }
      if (w.enabled && +w.build > BUILD) {
        var text = (w.message || 'ახალი ვერსია უკვე ხელმისაწვდომია. განაახლე LG Content Store-იდან: ჩემი აპები → UFASOFILMEBI → განახლება.') +
          (w.changes && w.changes.length ? '\n\n' + w.changes.map(function (x) { return '• ' + x; }).join('\n') : '');
        var btns = w.forceUpdate ? [{ label: 'აპიდან გასვლა', cls: 'primary', fn: exit }] : [{ label: 'გასაგებია', cls: 'primary' }];
        dialog('ახალი განახლება ხელმისაწვდომია — ' + (w.version || ''), text, btns, { noBack: !!w.forceUpdate });
      } else if (manual) toast('აპი განახლებულია (' + VERSION + ')');
    }).catch(function () { if (manual) toast('განახლების შემოწმება ვერ მოხერხდა'); });
  }

  /* ---------- settings applied to the whole page ---------- */
  function applyOverscan() {
    var p = +Store.pref('overscan') || 0;
    var s = 1 - p * 2 / 100;
    document.documentElement.style.transform = p ? 'scale(' + s + ')' : '';
    document.documentElement.style.transformOrigin = '50% 50%';
  }
  function applyAnim() { document.body.classList.toggle('noanim', !Store.pref('anim')); }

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
    // the left edge of a screen opens the rail; right from the rail goes back in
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

  function splashOut() {
    var sp = document.getElementById('splash');
    if (!sp) return;
    sp.classList.add('out');
    setTimeout(function () { if (sp.parentNode) sp.parentNode.removeChild(sp); }, 500);
  }

  function startScreens() {
    buildSide();
    if (screensEl && screensEl.parentNode) screensEl.parentNode.removeChild(screensEl);
    screensEl = U.el('div', '');
    screensEl.id = 'screens';
    screensEl.setAttribute('data-group', 'main');
    document.body.appendChild(screensEl);
    stack = [];
    var home = Screens.home();
    stack.push(home);
    screensEl.appendChild(home.el);
    show(home, true);
  }

  function start() {
    applyOverscan();
    applyAnim();
    Nav.push(document.body, { onKey: onKey, focus: false });
    document.addEventListener('keydown', function (ev) {
      var r = Nav.key(ev);
      if (r === 'native') return;
      if (r) { ev.preventDefault(); ev.stopPropagation(); }
    }, true);
    // a hidden app must not keep playing
    document.addEventListener('visibilitychange', function () {
      if (document.hidden && Player.isOpen()) Player.close();
    });
    startScreens();
    setTimeout(splashOut, 1600);
    setTimeout(function () { checkUpdate(false); }, 2500);
  }

  // kids mode switched: everything is drawn again
  function restart() {
    if (Player.isOpen()) Player.close();
    startScreens();
  }

  return {
    VERSION: VERSION, BUILD: BUILD, start: start, open: open, back: back, toast: toast, busy: busy,
    dialog: dialog, confirm: confirm, askPin: askPin, checkUpdate: checkUpdate, restart: restart,
    applyOverscan: applyOverscan, applyAnim: applyAnim,
    openItem: function (x) { open('details', x); },
    play: function (x) { Details.play(x); },
    isTop: function (s) { return topScreen() === s && !Player.isOpen() && !document.querySelector('.dlg, .pick'); },
    refresh: function () {
      var s = topScreen();
      if (s && s.onShow) s.onShow(false);
      if (s && s.last && s.el.contains(s.last)) Nav.focus(s.last, { noScroll: true });
      else if (s) Nav.first();
    }
  };
})();
