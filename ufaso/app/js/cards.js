/* Building blocks: cards, shelves, buttons, chips. */
var Cards = (function () {
  'use strict';

  function act(e, fn) { e.__action = fn; return e; }

  function dur(sec) {
    sec = Math.floor(sec || 0);
    if (!sec) return '';
    var h = Math.floor(sec / 3600), m = Math.round((sec % 3600) / 60);
    return h ? h + ' სთ ' + (m ? m + ' წთ' : '') : m + ' წთ';
  }

  function img(src) {
    return '<img src="' + U.esc(src || '') + '" alt="" loading="lazy" onerror="this.style.visibility=\'hidden\'">';
  }

  function progressBar(p) {
    return p ? '<div class="prog"><i style="width:' + Math.round(U.clamp(p, 0, 1) * 100) + '%"></i></div>' : '';
  }

  // film card (16:9). opts: { progress, sub, onOpen, onFocus, wide }
  function video(v, opts) {
    opts = opts || {};
    var sub = opts.sub != null ? opts.sub : [v.en, v.year].filter(Boolean).join(' · ');
    var badge = v.isLive ? '<span class="badge live">ლაივი</span>' : (v.category === Api.CAT.SERIES && v.ep ? '<span class="badge">' + (v.ep.s ? v.ep.s + '×' : '') + v.ep.e + '</span>' : '');
    var e = U.el('div', 'card f' + (opts.wide ? ' wide' : ''),
      '<div class="cimg">' + img(v.thumb) + badge +
      (v.duration && !v.isLive ? '<span class="cdur">' + U.esc(U.time(v.duration)) + '</span>' : '') +
      progressBar(opts.progress) + '</div>' +
      '<div class="cap"><div class="t1">' + U.esc(v.title) + '</div><div class="t2">' + U.esc(sub) + '</div></div>');
    e.__item = v;
    if (opts.onFocus) e.addEventListener('nav:focus', function () { opts.onFocus(v); });
    return act(e, function () { if (opts.onOpen) opts.onOpen(v); else App.openItem(v); });
  }

  // series card: same size, with the number of episodes
  function series(s, opts) {
    opts = opts || {};
    var sub = opts.sub != null ? opts.sub : (s.count ? s.count + ' სერია' : '') + (s.year ? ' · ' + s.year : '');
    var e = U.el('div', 'card f series' + (opts.wide ? ' wide' : ''),
      '<div class="cimg">' + img(s.thumb) + '<span class="badge acc">სერიალი</span>' + progressBar(opts.progress) + '</div>' +
      '<div class="cap"><div class="t1">' + U.esc(s.title) + '</div><div class="t2">' + U.esc(sub) + '</div></div>');
    e.__item = s;
    if (opts.onFocus) e.addEventListener('nav:focus', function () { opts.onFocus(s); });
    return act(e, function () { if (opts.onOpen) opts.onOpen(s); else App.openItem(s); });
  }

  function item(x, opts) { return x.kind === 'series' ? series(x, opts) : video(x, opts); }

  // big category tile with a picture (explore screen)
  function category(c) {
    var e = U.el('div', 'ctile f',
      '<img src="' + U.esc(c.image) + '" alt=""><div class="shade"></div>' +
      '<div class="ctl">' + Icons(c.icon) + '<span>' + U.esc(c.label) + '</span></div>' +
      (c.sub ? '<div class="cts">' + U.esc(c.sub) + '</div>' : ''));
    return act(e, c.open);
  }

  function genre(g, fn) {
    return act(U.el('div', 'gchip f', U.esc(g.name)), function () { fn(g); });
  }

  // episode card. opts: { current, progress, onPlay }
  function episode(v, opts) {
    var label = 'სერია ' + v.epNum;
    var e = U.el('div', 'ecard f' + (opts.current ? ' cur' : ''),
      '<div class="cimg">' + img(v.thumb) + '<span class="badge">' + v.epNum + '</span>' +
      (v.duration ? '<span class="cdur">' + U.esc(U.time(v.duration)) + '</span>' : '') +
      progressBar(opts.progress) + '</div>' +
      '<div class="cap"><div class="t1">' + U.esc(label) + '</div><div class="t2">' + U.esc(v.epTitle || dur(v.duration)) + '</div></div>');
    e.__item = v;
    return act(e, function () { opts.onPlay(v); });
  }

  function button(label, cls, fn, icon) {
    var e = U.el('div', 'btn f' + (cls ? ' ' + cls : ''), (icon ? Icons(icon) : '') + (label ? '<span>' + label + '</span>' : ''));
    return act(e, fn);
  }

  function chip(label, on, fn) {
    return act(U.el('div', 'chip f' + (on ? ' on' : ''), label), fn);
  }

  // shelf: { title, icon, more: fn, items: [elements] }
  function shelf(o) {
    var sec = U.el('div', 'shelf');
    sec.setAttribute('data-block', '');
    var head = U.el('div', 'sh' + (o.more ? ' f' : ''),
      '<span class="stt">' + U.esc(o.title) + '</span>' + (o.more ? '<span class="more">ყველას ნახვა' + Icons('right') + '</span>' : ''));
    if (o.more) act(head, o.more);
    sec.appendChild(head);
    var row = U.el('div', 'row sx');
    row.setAttribute('data-mem', '');
    row.setAttribute('data-pad', '90');
    (o.items || []).forEach(function (it) { row.appendChild(it); });
    sec.appendChild(row);
    sec.row = row;
    return sec;
  }

  function loader() { return U.el('div', 'loader', '<i></i><i></i><i></i>'); }

  // messages with a retry button try again by themselves when the network comes back
  // or the app is brought to the front again
  var pending = [];
  function message(text, retry) {
    var e = U.el('div', 'msg', '<div>' + U.esc(text) + '</div>');
    if (retry) {
      var once = function () {
        var i = pending.indexOf(item);
        if (i >= 0) pending.splice(i, 1);
        retry();
      };
      var item = { el: e, run: once };
      pending.push(item);
      e.appendChild(button('თავიდან ცდა', 'primary', once));
    }
    return e;
  }
  function retryAll() {
    var list = pending.slice();
    pending = [];
    list.forEach(function (p) { if (document.body.contains(p.el)) p.run(); });
  }
  window.addEventListener('online', function () { setTimeout(retryAll, 1500); });
  document.addEventListener('visibilitychange', function () { if (!document.hidden) setTimeout(retryAll, 1500); });
  document.addEventListener('webOSRelaunch', function () { setTimeout(retryAll, 1500); });

  // short code under the message so a failure on the TV can be told apart
  function errorCode(e) {
    if (!e) return '';
    if (e.timeout) return 'timeout';
    if (e.status) return 'HTTP ' + e.status;
    if (e.message === 'json') return 'json';
    return 'net' + (navigator.onLine ? '' : ' offline');
  }

  function errorText(e) {
    var code = errorCode(e);
    code = code ? ' (' + code + ')' : '';
    if (e && e.status === 429) return 'სერვერი დაკავებულია. სცადეთ ცოტა ხანში.' + code;
    if (e && e.status >= 500) return 'სერვერი დროებით მიუწვდომელია. სცადეთ ცოტა ხანში.' + code;
    if (!navigator.onLine) return 'ინტერნეტთან კავშირი არ არის. ვცდი ხელახლა...' + code;
    return 'სერვერთან დაკავშირება ვერ მოხერხდა. სცადეთ თავიდან.' + code;
  }

  return { act: act, dur: dur, video: video, series: series, item: item, category: category, genre: genre,
    episode: episode, button: button, chip: chip, shelf: shelf, loader: loader, message: message, errorText: errorText };
})();
