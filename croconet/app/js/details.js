/* Details page of a film / series: poster, info, buttons, episodes, cast, similar titles. */
var Details = (function () {
  'use strict';

  function row(k, v) { return v ? '<div class="drow"><span class="k">' + k + '</span><span class="v">' + v + '</span></div>' : ''; }

  // m: the card's item (shown at once), full data loaded after
  function create(m) {
    var el = U.el('div', 'screen sy');
    el.setAttribute('data-top', '60');
    el.setAttribute('data-bottom', '40');
    el.innerHTML = '<img class="wordmark" src="img/wordmark.png" alt="">';
    var body = U.el('div', '');
    body.style.paddingBottom = '80px';
    el.appendChild(body);

    var movie = m, media = null, similar = [], epView = Media.pref('epView') || 'cards', season = 0;
    var epSec = null, btns = null, desc = null, openKeys = App.keys();

    function render() {
      var genres = U.list(movie.genres).map(function (g) { return '<span class="tag">' + U.esc(g) + '</span>'; }).join('');
      var addons = U.list(movie.addons);
      var langs = addons.filter(function (a) { return /ად$/.test(a); }).join(', ');
      var imdb = movie.imdb && movie.imdb !== '0' ? '<span class="bx">IMDb</span><span>' + U.esc(Number(movie.imdb).toFixed(1)) + '</span>' : '';
      var series = movie.type == 1 || movie.type == 3 || +movie.season_count > 0;
      var extra = series && +movie.season_count ? ' · ' + (+movie.season_count) + ' სეზონი' : '';
      body.innerHTML =
        '<div class="dtop" data-block data-top-snap>' +
          '<div class="dposter"><img src="' + U.esc(Api.poster(movie)) + '" alt="" onerror="this.style.visibility=\'hidden\'"></div>' +
          '<div class="dinfo">' +
            '<h1>' + U.txt(movie.name || movie.name_eng) + '</h1>' +
            '<div class="eng">' + U.txt(movie.name_eng) + (movie.year ? ' (' + U.esc(movie.year) + ')' : '') + '</div>' +
            '<div class="meta">' + imdb + (langs ? '<span class="lang">' + U.esc(langs) + '</span>' : '') +
              (movie.time_length && !series ? '<span class="rating">' + U.esc(String(movie.time_length).replace(/^00:/, '')) + '</span>' : '') + '</div>' +
            '<div class="drows">' +
              row('წელი:', U.esc(movie.year || '') + U.esc(extra)) +
              row('ქვეყანა:', U.txt(movie.country)) +
              row('ჟანრი:', genres) +
              row('რეჟისორი:', U.txt(movie.creator)) +
              row('მსახიობები:', U.txt(movie.actors)) +
            '</div>' +
            '<div class="dbtns"></div>' +
          '</div>' +
        '</div>';
      btns = U.$('.dbtns', body);
      if (movie.description) {
        desc = U.el('div', 'ddesc f', U.txt(movie.description));
        desc.setAttribute('data-block', '');
        body.appendChild(desc);
      }
      var secs = U.el('div', 'dsecs');
      body.appendChild(secs);
      epSec = U.el('div', '');
      secs.appendChild(epSec);
      body.secs = secs;
      renderButtons();
    }

    function playEntry() { return Media.history.get(movie.id); }

    function renderButtons() {
      if (!btns) return;
      var keep = Nav.current() && btns.contains(Nav.current()) ? Nav.current().getAttribute('data-k') : null;
      btns.innerHTML = '';
      var h = playEntry();
      var canPlay = media && (media.series ? media.seasons.length : media.langs.length);
      if (h && canPlay && h.pos > 30) {
        var label = 'განაგრძე ყურება (' + (h.season ? 'S' + h.season + ' E' + h.episode + ' · ' : '') + U.time(h.pos) + ')';
        var c = Cards.button(label, 'primary', function () { play(h.season ? findEp(h.season, h.episodeIndex) : null, h.pos, h.lang); });
        c.setAttribute('data-k', 'cont');
        btns.appendChild(c);
      }
      // an announced film (not out yet) has only its trailer: no watch button, the trailer leads
      var soon = media && !canPlay && media.announce;
      if (!soon) {
        var w = Cards.button(media ? 'უყურე' : 'იტვირთება…', h && h.pos > 30 && canPlay ? '' : 'primary', function () {
          if (!media) return;
          if (!canPlay) return App.toast('ვიდეო ჯერ არ არის ხელმისაწვდომი');
          play(media.series ? media.seasons[0].episodes[0] : null, 0);
        });
        w.setAttribute('data-k', 'watch');
        btns.appendChild(w);
      }
      if (movie.trailer) {
        var t = Cards.button('ტრეილერი', soon ? 'primary' : '', function () {
          Player.open({ title: U.decode(movie.name || movie.name_eng), trailer: movie.trailer });
        });
        t.setAttribute('data-k', 'trailer');
        btns.appendChild(t);
      }
      if (soon) btns.appendChild(U.el('span', 'soon', 'ანონსი · ფილმი ჯერ არ გამოსულა'));
      // nobody pressed a key since the page opened: start on the first button
      if (openKeys === App.keys()) keep = null;
      var again = keep && btns.querySelector('[data-k="' + keep + '"]');
      if (again) Nav.focus(again, { noScroll: true });
      else if (App.isTop(screen) && (openKeys === App.keys() || !Nav.current() || !el.contains(Nav.current()))) Nav.focus(btns.firstChild, { noScroll: true });
    }

    function findEp(s, idx) {
      for (var i = 0; i < media.seasons.length; i++) {
        if (media.seasons[i].number !== s) continue;
        var eps = media.seasons[i].episodes;
        for (var j = 0; j < eps.length; j++) if (eps[j].index === idx) return eps[j];
        return eps[0];
      }
      return media.seasons[0].episodes[0];
    }

    function play(ep, pos, lang) {
      Player.open({ movie: movie, media: media, episode: ep, position: pos || 0, lang: lang, ads: true });
    }

    function renderEpisodes() {
      if (!media || !media.series || !media.seasons.length) { epSec.innerHTML = ''; return; }
      var h = playEntry();
      var keep = Nav.current() && epSec.contains(Nav.current()) ? Nav.current() : null;
      var keepK = keep ? keep.getAttribute('data-k') : null;
      if (season >= media.seasons.length) season = 0;
      var s = media.seasons[season];
      var tools = U.el('div', 'eptools');
      var seasonsBox = U.el('div', 'seasons sx');
      seasonsBox.setAttribute('data-mem', '');
      if (media.seasons.length > 1) {
        media.seasons.forEach(function (ss, i) {
          var c = Cards.button('სეზონი ' + ss.number, 'chip' + (i === season ? ' on' : ''), function () { season = i; renderEpisodes(); });
          c.classList.remove('btn');
          c.setAttribute('data-k', 'season' + i);
          seasonsBox.appendChild(c);
        });
      }
      ['cards', 'numbers'].forEach(function (v) {
        var b = Cards.act(U.el('div', 'vtog f' + (epView === v ? ' on' : ''), Icons(v)), function () {
          epView = Media.pref('epView', v); renderEpisodes();
        });
        b.setAttribute('data-k', 'view' + v);
        tools.appendChild(b);
      });
      var sec = Cards.section({ icon: 'tv', title: 'ეპიზოდები', items: [] });
      // header line: title left, view toggles right; season chips under it
      var hl = U.el('div', 'ephead');
      sec.insertBefore(hl, sec.head);
      hl.appendChild(sec.head);
      hl.appendChild(U.el('span', 'sp'));
      hl.appendChild(tools);
      if (seasonsBox.children.length) sec.insertBefore(seasonsBox, sec.row);
      var onPlay = function (ep) {
        var hh = playEntry();
        var same = hh && hh.season === ep.season && hh.episodeIndex === ep.index;
        play(ep, same ? hh.pos : 0, hh && hh.lang);
      };
      if (epView === 'numbers') {
        var grid = U.el('div', 'enums');
        s.episodes.forEach(function (ep) {
          var cur = h && h.season === ep.season && h.episodeIndex === ep.index;
          var b = Cards.epNumber(ep, onPlay, cur);
          b.setAttribute('data-k', 'ep' + ep.index);
          grid.appendChild(b);
        });
        sec.replaceChild(grid, sec.row);
      } else {
        s.episodes.forEach(function (ep) {
          var cur = h && h.season === ep.season && h.episodeIndex === ep.index;
          var c = Cards.episode(ep, onPlay, cur && h.dur ? h.pos / h.dur : 0);
          if (cur) c.classList.add('cur');
          c.setAttribute('data-k', 'ep' + ep.index);
          sec.row.appendChild(c);
        });
        sec.row.setAttribute('data-pad', '200');
        sec.row.setAttribute('data-mem-first', '');
      }
      sec.style.marginTop = '0';
      epSec.innerHTML = '';
      epSec.appendChild(sec);
      if (keepK) {
        var again = epSec.querySelector('[data-k="' + keepK + '"]') || epSec.querySelector('.ecard, .enbtn');
        if (again) Nav.focus(again, { noScroll: true });
      }
      // start the row at the episode being watched
      if (h && h.season === s.number && sec.row && sec.row.parentNode) {
        var curCard = sec.row.querySelector('.cur');
        if (curCard) { sec.row.__last = curCard; sec.row.scrollLeft = Math.max(0, curCard.offsetLeft - 200); }
      }
    }

    function renderCast(list) {
      if (!list.length || !body.secs) return;
      var sec = Cards.section({ icon: 'star', title: 'მსახიობები', items: list.map(Cards.cast) });
      body.secs.appendChild(sec);
      // keep "similar" last
      var sim = body.secs.querySelector('.simsec');
      if (sim) body.secs.appendChild(sim);
    }

    function renderSimilar() {
      if (!similar.length || !body.secs) return;
      var sec = Cards.section({ icon: 'play', title: 'მსგავსი', items: similar.map(function (s) { return Cards.movie(s); }) });
      sec.classList.add('simsec');
      body.secs.appendChild(sec);
    }

    function load() {
      Api.movie(m.id).then(function (r) {
        if (!r || !r.movie) throw new Error('empty');
        movie = r.movie;
        similar = r.similar_movies || [];
        media = Media.parse(movie);
        var h = playEntry();
        if (h && h.season && media.series) {
          for (var i = 0; i < media.seasons.length; i++) if (media.seasons[i].number === h.season) season = i;
        }
        var focusedBtn = Nav.current() && btns && btns.contains(Nav.current());
        render();
        renderEpisodes();
        renderSimilar();
        if (focusedBtn || App.isTop(screen)) renderButtons();
        openKeys = -1;   // from now on keep whatever the user focused
        Api.credits(movie.mid, media.series).then(renderCast).catch(function () { /* no cast */ });
      }).catch(function () {
        if (!btns) render();
        App.toast('ინფორმაცია ვერ ჩაიტვირთა');
      });
    }

    var screen = {
      el: el, side: null,
      onShow: function (first) {
        if (first) { render(); load(); }
        else { renderButtons(); renderEpisodes(); }
      }
    };
    return screen;
  }

  return { create: create };
})();
