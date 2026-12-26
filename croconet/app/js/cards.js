/* Building blocks: cards, section rows, buttons. */
var Cards = (function () {
  'use strict';

  function act(e, fn) { e.__action = fn; return e; }

  function quality(addons) {
    if (addons.indexOf('4K') >= 0) return '4K';
    if (addons.indexOf('2K') >= 0) return '2K';
    if (addons.indexOf('HD') >= 0) return 'HD';
    return '';
  }

  // landscape card used in rows and grids
  // opts: { rank, progress (0..1), noBadges, onOpen }
  function movie(m, opts) {
    opts = opts || {};
    var addons = U.list(m.addons);
    var q = opts.noBadges ? '' : quality(addons);
    var eng = !opts.noBadges && addons.indexOf('ინგლისურად') >= 0 && addons.indexOf('ქართულად') < 0;
    var tl = '';
    if (opts.rank) tl += '<span class="rank">' + opts.rank + '</span>';
    else if (q) tl += '<span class="bx">' + q + '</span>';
    if (eng) tl += '<span class="bx">ENG</span>';
    var se = '';
    if (+m.season_count) se = '<span class="se"><b>SE</b> ' + (+m.season_count) + ' <i>|</i> <b>EP</b> ' + (+m.episode_count || 1) + '</span>';
    var bl = m.imdb && m.imdb !== '0' ? '<span class="bx">IMDb</span><span class="rt">' + U.esc(Number(m.imdb).toFixed(1)) + '</span>' : '';
    var br = m.year ? '<span class="bx">' + U.esc(m.year) + '</span>' : '';
    var prog = opts.progress ? '<div class="prog"><i style="width:' + Math.round(U.clamp(opts.progress, 0, 1) * 100) + '%"></i></div>' : '';
    var sub = opts.sub != null ? opts.sub : U.decode(m.name_eng || '');
    var e = U.el('div', 'card f',
      '<div class="cimg"><img src="' + U.esc(Api.thumb(m)) + '" alt="" onerror="this.style.visibility=\'hidden\'">' +
      '<div class="ctop">' + tl + '<span class="sp"></span>' + se + '</div>' +
      '<div class="cbot">' + bl + '<span class="sp"></span>' + br + '</div>' + prog + '</div>' +
      '<div class="cap"><div class="t1">' + U.txt(m.name || m.name_eng) + '</div><div class="t2">' + U.esc(sub) + '</div></div>');
    e.setAttribute('data-id', m.id);
    return act(e, function () { if (opts.onOpen) opts.onOpen(m); else App.openDetails(m); });
  }

  function collection(c) {
    var e = U.el('div', 'ccard f',
      '<img class="bg" src="' + U.esc(Api.img(c.image)) + '" alt="">' +
      '<div class="shade"></div>' +
      (c.logo ? '<img class="logo" src="' + U.esc(Api.img(c.logo)) + '" alt="">' : '') +
      '<div class="ct">' + U.esc(c.title) + '</div>');
    return act(e, function () { App.open('collection', { key: c.key, title: c.title }); });
  }

  function genre(g) {
    var e = U.el('div', 'gcard f',
      (g.image ? '<img src="' + U.esc(Api.img(g.image)) + '" alt="">' : '') + '<div class="shade"></div><div class="gt">' + U.esc(g.name) + '</div>');
    return act(e, function () { App.open('genre', g); });
  }

  function cast(c) {
    return U.el('div', 'pcard f',
      '<div class="pimg">' + (c.photo ? '<img src="' + U.esc(Api.img(c.photo)) + '" alt="">' : '') + '</div>' +
      '<div class="pn">' + U.esc(c.name) + '</div><div class="pr">' + U.esc(c.role) + '</div>');
  }

  function episode(ep, onPlay, progress) {
    var e = U.el('div', 'ecard f',
      '<div class="eimg"><img src="' + U.esc(Api.img(ep.thumb)) + '" alt="" onerror="this.style.visibility=\'hidden\'">' +
      '<span class="enum">E' + ep.number + '</span>' +
      (ep.title && !/^(episode|ეპიზოდი)\s*\d+$/i.test(ep.title) ? '<div class="et">' + U.esc(ep.title) + '</div>' : '') +
      (progress ? '<div class="prog"><i style="width:' + Math.round(progress * 100) + '%"></i></div>' : '') + '</div>' +
      '<div class="cap"><div class="t1">ეპიზოდი ' + ep.number + '</div><div class="t2">სეზონი ' + ep.season + '</div></div>');
    return act(e, function () { onPlay(ep); });
  }

  function epNumber(ep, onPlay, current) {
    var e = U.el('div', 'enbtn f' + (current ? ' cur' : ''), String(ep.number));
    return act(e, function () { onPlay(ep); });
  }

  function button(label, cls, fn) {
    var e = U.el('div', 'btn f' + (cls ? ' ' + cls : ''), label);
    return act(e, fn);
  }

  // row section: { icon, title, all: fn, items: [elements] }
  function section(o) {
    var sec = U.el('div', 'sec');
    sec.setAttribute('data-block', '');
    var head = U.el('div', 'sh' + (o.all ? ' f' : ''),
      '<span class="sico">' + Icons(o.icon || 'star') + '</span><span class="stt">' + U.esc(o.title) + '</span>' +
      (o.all ? '<span class="all">ყველა</span>' : '') + (o.right || ''));
    if (o.all) act(head, o.all);
    sec.appendChild(head);
    var row = U.el('div', 'row sx' + (o.rowCls ? ' ' + o.rowCls : ''));
    row.setAttribute('data-mem', '');
    row.setAttribute('data-pad', '120');
    (o.items || []).forEach(function (it) { row.appendChild(it); });
    sec.appendChild(row);
    sec.row = row;
    sec.head = head;
    return sec;
  }

  function loader() { return U.el('div', 'loader', '<i></i><i></i><i></i>'); }
  function message(text, retry) {
    var e = U.el('div', 'msg', '<div>' + U.esc(text) + '</div>');
    if (retry) e.appendChild(button('ხელახლა ცდა', 'primary', retry));
    return e;
  }

  return { movie: movie, collection: collection, genre: genre, cast: cast, episode: episode, epNumber: epNumber,
    button: button, section: section, loader: loader, message: message, act: act };
})();
