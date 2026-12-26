/* Building blocks: poster cards, shelves, buttons, messages, choice panel, dialog. */
var Ui = (function () {
  'use strict';

  var TYPES = { movie: 'ფილმი', series: 'სერიალი', anime: 'ანიმე', animation: 'ანიმაცია', turkish: 'თურქული სერიალი', kids: 'საბავშვო' };

  function act(e, fn) { e.__action = fn; return e; }

  function button(label, cls, fn, icon) {
    return act(U.el('div', 'btn f' + (cls ? ' ' + cls : ''), (icon ? Icons(icon) : '') + (label ? '<span>' + U.esc(label) + '</span>' : '')), fn);
  }

  function progress(p) { return p > 0.01 ? '<div class="prog"><i style="width:' + Math.round(U.clamp(p, 0, 1) * 100) + '%"></i></div>' : ''; }

  // year · type · rating · genres, for the stage and the title page
  function meta(x) {
    var a = [];
    if (x.rating) a.push('<b class="imdb">IMDb</b> ' + U.esc(x.rating));
    if (x.year) a.push(String(x.year));
    a.push(U.esc(TYPES[x.type] || TYPES.movie));
    if (x.duration) a.push(U.esc(x.duration));
    if (x.country) a.push(U.esc(x.country.split(',').slice(0, 2).join(', ')));
    return a.join('<s></s>');
  }

  /* poster card; opts: { sub, progress, open } */
  function poster(x, opts) {
    opts = opts || {};
    var sub = opts.sub != null ? opts.sub : x.ep;
    var e = U.el('div', 'card f', '<div class="cimg"><span class="noimg">' + U.esc(x.title) + '</span>' +
      (x.poster ? '<img src="' + U.esc(x.poster) + '" alt="" loading="lazy" onerror="this.style.display=\'none\'">' : '') +
      (sub ? '<span class="tag">' + U.esc(sub) + '</span>' : '') + progress(opts.progress) + '</div>' +
      '<div class="cap">' + U.esc(x.title) + '</div>');
    e.__item = x;
    return act(e, opts.open || function () { App.open('details', x); });
  }

  // card of a title from the history: where it was stopped
  function resumeCard(h) {
    return poster(h, { sub: h.s != null ? 'ს' + h.s + ' · სერია ' + h.e : '', progress: h.dur ? h.pos / h.dur : 0 });
  }

  function shelf(title, cards) {
    var sec = U.el('div', 'shelf', '<div class="stt">' + U.esc(title) + '</div>');
    sec.setAttribute('data-block', '');
    var row = U.el('div', 'row sx');
    row.setAttribute('data-mem', '');
    row.setAttribute('data-pad', '60');
    cards.forEach(function (c) { row.appendChild(c); });
    sec.appendChild(row);
    sec.row = row;
    return sec;
  }

  function loader() { return U.el('div', 'loader', '<i></i><i></i><i></i>'); }

  /* a message with a retry button also retries by itself when the network or the app comes back */
  var waiting = [];
  function message(text, retry) {
    var e = U.el('div', 'msg', '<div>' + U.esc(text) + '</div>');
    if (retry) {
      var item = { el: e, run: function () { waiting.splice(waiting.indexOf(item), 1); retry(); } };
      waiting.push(item);
      e.appendChild(button('თავიდან ცდა', 'primary', item.run, 'restart'));
    }
    return e;
  }
  function retryAll() {
    setTimeout(function () {
      waiting.slice().forEach(function (w) {
        if (document.body.contains(w.el)) w.run(); else waiting.splice(waiting.indexOf(w), 1);
      });
    }, 1500);
  }
  window.addEventListener('online', retryAll);
  document.addEventListener('webOSRelaunch', retryAll);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) retryAll(); });

  function errorText(e) {
    var code = e && (e.status ? 'HTTP ' + e.status : e.message) || '?';
    if (navigator.onLine === false) return 'ინტერნეტთან კავშირი არ არის.';
    if (e && e.status >= 400) return 'სერვერი დროებით არ პასუხობს (' + code + ').';
    return 'სერვერთან დაკავშირება ვერ მოხერხდა (' + code + ').';
  }

  function isBack(ev) { var k = ev.keyCode, K = U.KEY; return k === K.BACK || k === K.ESC || k === K.BACKSPACE; }

  // a layer above everything; returns its close()
  function layer(el, parent, opts) {
    (parent || document.body).appendChild(el);
    function close() {
      if (!el.parentNode) return;
      Nav.pop(el);
      el.parentNode.removeChild(el);
      if (opts && opts.onClose) opts.onClose();
    }
    Nav.push(el, { focus: opts && opts.focus, onKey: function (ev) { if (isBack(ev)) { close(); return true; } return false; } });
    return close;
  }

  /* choice panel on the right. groups: [{ title, list: [{ label, on, value, note }], pick(value) }] */
  function pick(title, groups, parent, onClose) {
    var back = U.el('div', 'pick'), box = U.el('div', 'pbox', '<div class="ptitle">' + U.esc(title) + '</div>'), body = U.el('div', 'plist sy');
    var close, on = null, first = null;
    groups.forEach(function (g) {
      if (g.title) body.appendChild(U.el('div', 'pgroup', U.esc(g.title)));
      g.list.forEach(function (o) {
        var e = act(U.el('div', 'popt f' + (o.on ? ' on' : ''), '<span>' + U.esc(o.label) + (o.note ? '<small>' + U.esc(o.note) + '</small>' : '') + '</span>' + (o.on ? Icons('check') : '')),
          function () { close(); g.pick(o.value); });
        if (o.on && !on) on = e;
        first = first || e;
        body.appendChild(e);
      });
    });
    box.appendChild(body);
    back.appendChild(box);
    back.addEventListener('click', function (ev) { if (ev.target === back) close(); });
    close = layer(back, parent, { focus: on || first, onClose: onClose });
    return close;
  }

  // buttons: [{ label, cls, fn }]
  function dialog(title, text, buttons) {
    var back = U.el('div', 'dlg'), box = U.el('div', 'dbox', '<div class="dt">' + U.esc(title) + '</div><div class="dx">' + U.esc(text) + '</div>'), row = U.el('div', 'btns');
    var close;
    buttons.forEach(function (b) { row.appendChild(button(b.label, b.cls, function () { close(); if (b.fn) b.fn(); })); });
    box.appendChild(row);
    back.appendChild(box);
    close = layer(back, null, { focus: row.firstChild });
  }

  return { TYPES: TYPES, act: act, button: button, progress: progress, meta: meta, poster: poster, resumeCard: resumeCard, shelf: shelf,
    loader: loader, message: message, errorText: errorText, isBack: isBack, pick: pick, dialog: dialog };
})();
