/*
 * Full-screen player: HLS into <video>, through the local proxy (Api.stream). Two engines: the TV's own
 * HLS player ('tv') and hls.js ('hls', for .m4s streams, see Api.engineFor); when one fails with a
 * source that never played, the other one gets a go before the next source.
 * Controls like the Android app: timeline, -10 / play / +10, previous / next episode,
 * episodes panel, settings (audio language, quality, speed), pre-roll ad with a skip button,
 * resume position kept in the watch history.
 */
var Player = (function () {
  'use strict';

  var K = U.KEY;
  var SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2];
  var AD_SKIP = 5;

  var root, video, top, bot, titleEl, curEl, durEl, bar, fill, buf, knob, tip, ctl, msgEl, spin, panel = null;
  var opts = null, item = null;      // item: { title, langs, lang, ep, quality }
  var mode = 'off';                  // off | ad | content
  var idleTimer = 0, saveTimer = 0, adTimer = 0, loadTimer = 0;
  var seekTarget = null, seekTimer = 0, seekStep = 10, lastSeekKey = 0;
  var speed = 1, pendingPos = 0, variants = null, triedSources = {}, loadToken = 0;
  // recovery: did the current source play, how often it was resumed, when the picture last moved
  var loadUrl = '', playedOk = false, proxyChecked = false, recoverCount = 0, recoverAt = 0;
  var lastT = 0, lastProgress = 0, stallTimer = null;
  // engine: what plays loadUrl now; engines: url -> { first, swapped }; recovering: a reload is on its way
  var hls = null, engine = 'tv', engines = {}, recovering = false, hlsNote = '';
  var adState = null;

  function build() {
    root = U.el('div', 'hidden');
    root.id = 'player';
    root.innerHTML =
      '<video preload="auto"></video>' +
      '<div class="pspin hidden"></div>' +
      '<div class="pmsg hidden"></div>' +
      '<div class="ptop"><span class="pt"></span></div>' +
      '<div class="pbot">' +
        '<div class="tl"><span class="cur">0:00</span><div class="bar f"><div class="buf"></div><div class="fill"></div><div class="knob"></div><div class="tip"></div></div><span class="dur">0:00</span></div>' +
        '<div class="pctl"></div>' +
      '</div>';
    document.body.appendChild(root);
    video = U.$('video', root);
    top = U.$('.ptop', root); bot = U.$('.pbot', root);
    titleEl = U.$('.pt', root); curEl = U.$('.cur', root); durEl = U.$('.dur', root);
    bar = U.$('.bar', root); fill = U.$('.fill', root); buf = U.$('.buf', root); knob = U.$('.knob', root); tip = U.$('.tip', root);
    ctl = U.$('.pctl', root); msgEl = U.$('.pmsg', root); spin = U.$('.pspin', root);

    video.addEventListener('timeupdate', onTime);
    video.addEventListener('durationchange', onTime);
    video.addEventListener('progress', onTime);
    video.addEventListener('playing', function () { busy(false); msg(''); updatePlayBtn(); kick(); });
    video.addEventListener('pause', function () { updatePlayBtn(); showUi(); });
    video.addEventListener('waiting', function () { busy(true); });
    video.addEventListener('canplay', function () { busy(false); });
    video.addEventListener('loadedmetadata', onMeta);
    video.addEventListener('ended', onEnded);
    video.addEventListener('error', onError);
    video.addEventListener('playing', function () { if (mode === 'content') playedOk = true; lastProgress = Date.now(); });
    video.addEventListener('play', function () { lastProgress = Date.now(); });
    bar.addEventListener('nav:blur', function () { if (seekTarget != null) commitSeek(); });
  }

  /* ---------- helpers ---------- */
  function busy(on) { spin.classList.toggle('hidden', !on); }
  function msg(t) { msgEl.textContent = t || ''; msgEl.classList.toggle('hidden', !t); }

  function showUi() {
    root.classList.remove('idle');
    kick();
  }
  function kick() {
    clearTimeout(idleTimer);
    idleTimer = setTimeout(function () {
      if (mode === 'content' && !video.paused && !panel && seekTarget == null) root.classList.add('idle');
    }, 4500);
  }
  function uiVisible() { return !root.classList.contains('idle'); }

  function pb(icon, cls, fn, k) {
    var b = Cards.act(U.el('div', 'pb f ' + (cls || 'dark'), Icons(icon)), fn);
    if (k) b.setAttribute('data-k', k);
    return b;
  }

  function isSeries() { return !!(item && item.ep); }
  function epList() {
    if (!isSeries()) return [];
    var all = [];
    opts.media.seasons.forEach(function (s) { all = all.concat(s.episodes); });
    return all;
  }
  function neighbour(d) {
    var all = epList();
    for (var i = 0; i < all.length; i++) {
      if (all[i] === item.ep) return all[i + d] || null;
    }
    return null;
  }

  /* ---------- controls ---------- */
  function renderControls() {
    var keep = Nav.current() && ctl.contains(Nav.current()) ? Nav.current().getAttribute('data-k') : 'play';
    ctl.innerHTML = '';
    if (isSeries()) {
      var p = pb('prev', 'dark', function () { var e = neighbour(-1); if (e) playEpisode(e, 0); }, 'prev');
      if (!neighbour(-1)) p.classList.add('off');
      ctl.appendChild(p);
    }
    ctl.appendChild(pb('replay', 'dark', function () { seekBy(-10); }, 'rw'));
    ctl.appendChild(pb('pause', 'main', togglePlay, 'play'));
    ctl.appendChild(pb('forward', 'dark', function () { seekBy(10); }, 'ff'));
    if (isSeries()) {
      var n = pb('next', 'dark', function () { var e = neighbour(1); if (e) playEpisode(e, 0); }, 'next');
      if (!neighbour(1)) n.classList.add('off');
      ctl.appendChild(n);
      var eb = Cards.act(U.el('div', 'pb f txt', 'ეპიზოდები'), openEpisodes);
      eb.setAttribute('data-k', 'eps');
      ctl.appendChild(eb);
    }
    if (!opts.trailer) ctl.appendChild(pb('settings', 'dark', openSettings, 'set'));
    updatePlayBtn();
    var again = ctl.querySelector('[data-k="' + keep + '"]') || ctl.querySelector('[data-k="play"]');
    Nav.focus(again, { noScroll: true });
  }

  function updatePlayBtn() {
    var b = ctl && ctl.querySelector('[data-k="play"]');
    if (b) b.innerHTML = Icons(video.paused ? 'playBig' : 'pause');
    var ab = root && root.querySelector('[data-k="adplay"]');
    if (ab) ab.innerHTML = Icons(video.paused ? 'playBig' : 'pause');
  }

  function togglePlay() {
    if (video.paused) { var p = video.play(); if (p && p.catch) p.catch(function () {}); }
    else video.pause();
    updatePlayBtn();
    showUi();
  }

  /* ---------- time / seeking ---------- */
  function duration() { var d = video.duration; return isFinite(d) && d > 0 ? d : 0; }

  function onTime() {
    if (mode !== 'content') { if (mode === 'ad') adTick(); return; }
    if (video.currentTime && video.currentTime !== lastT) {
      lastT = video.currentTime;
      lastProgress = Date.now();
      if (recoverCount && lastT > recoverAt + 120) recoverCount = 0;   // it runs again for good
    }
    var d = duration(), t = seekTarget != null ? seekTarget : video.currentTime;
    curEl.textContent = U.time(t);
    durEl.textContent = U.time(d);
    var pc = d ? U.clamp(t / d, 0, 1) * 100 : 0;
    fill.style.width = pc + '%';
    knob.style.left = pc + '%';
    tip.style.left = pc + '%';
    tip.textContent = U.time(t);
    try {
      var b = video.buffered;
      if (b.length && d) buf.style.width = U.clamp(b.end(b.length - 1) / d, 0, 1) * 100 + '%';
    } catch (e) { /* ignore */ }
  }

  function seekBy(sec) {
    if (mode !== 'content') return;
    var d = duration();
    var base = seekTarget != null ? seekTarget : video.currentTime;
    seekTarget = U.clamp(base + sec, 0, d ? d - 1 : base + sec);
    onTime();
    showUi();
    clearTimeout(seekTimer);
    seekTimer = setTimeout(commitSeek, 650);
  }
  function commitSeek() {
    clearTimeout(seekTimer);
    if (seekTarget == null) return;
    try { video.currentTime = seekTarget; } catch (e) { /* ignore */ }
    seekTarget = null;
    seekStep = 10;
    kick();
  }
  // holding left/right on the timeline speeds the jumps up
  function barSeek(dir) {
    var now = Date.now();
    seekStep = now - lastSeekKey < 400 ? Math.min(seekStep + 10, 120) : 10;
    lastSeekKey = now;
    seekBy(dir * seekStep);
  }

  function onMeta() {
    if (mode !== 'content') return;
    if (pendingPos > 0) {
      var d = duration();
      var p = d && pendingPos > d - 5 ? 0 : pendingPos;
      try { video.currentTime = p; } catch (e) { /* ignore */ }
      pendingPos = 0;
    }
    if (speed !== 1) try { video.playbackRate = speed; } catch (e) { /* ignore */ }
    onTime();
  }

  /* ---------- history ---------- */
  function save(finished) {
    if (mode !== 'content' || !opts.movie) return;
    var m = opts.movie, d = duration(), pos = video.currentTime || 0;
    if (pos < 5 && !finished) return;
    if (finished && !isSeries()) { Media.history.remove(m.id); return; }
    Media.history.save({
      id: m.id, name: m.name, name_eng: m.name_eng, thumbnail_url: m.thumbnail_url, poster_url: m.poster_url,
      type: m.type, imdb: m.imdb, year: m.year, season_count: m.season_count, episode_count: m.episode_count,
      season: item.ep ? item.ep.season : 0, episode: item.ep ? item.ep.number : 0, episodeIndex: item.ep ? item.ep.index : 0,
      pos: finished ? 0 : Math.floor(pos), dur: Math.floor(d), lang: item.wanted || (item.langs[item.lang] ? item.langs[item.lang].code : '')
    });
  }

  /* ---------- sources ---------- */
  function currentUrl() {
    var L = item.langs[item.lang];
    if (!L) return '';
    if (item.quality && item.quality.url) return item.quality.url;
    return L.qualities[0].url;
  }

  function hlsOk() { return !!(window.Hls && window.Hls.isSupported()); }

  function stopHls() {
    if (!hls) return;
    var h = hls;
    hls = null;
    try { h.destroy(); } catch (e) { /* ignore */ }
  }

  function startHls(playUrl, pos) {
    var h = new window.Hls({
      startPosition: pos > 0 ? pos : -1,
      abrEwmaDefaultEstimate: 8000000,      // start with the full quality, not the smallest
      maxBufferLength: 30, maxMaxBufferLength: 60, maxBufferSize: 60 * 1000 * 1000,
      backBufferLength: 30                  // the TV has little memory for video
    });
    var mediaFixes = 0;
    hls = h;
    h.on(window.Hls.Events.ERROR, function (ev, d) {
      if (h !== hls || !d.fatal) return;
      hlsNote = d.details + (d.response && d.response.code ? ' ' + d.response.code : '');
      if (d.type === window.Hls.ErrorTypes.MEDIA_ERROR && mediaFixes < 2) {
        mediaFixes++;
        h.recoverMediaError();
        var p = video.play();
        if (p && p.catch) p.catch(function () {});
        return;
      }
      onError();
    });
    h.loadSource(playUrl);
    h.attachMedia(video);
  }

  /* picks the engine for a source: the suitable one first, the other after a swap in onError */
  function pickEngine(url, playUrl) {
    var known = engines[url];
    if (known) return Promise.resolve(known);
    if (!hlsOk() || !/\.m3u8?($|\?)/i.test(url)) return Promise.resolve(engines[url] = { first: 'tv', swapped: !hlsOk() });
    return Api.engineFor(playUrl).then(function (e) { return (engines[url] = { first: e, swapped: false, now: e }); });
  }

  function load(url, pos) {
    clearTimeout(loadTimer);
    if (!url) { busy(false); msg('ვიდეო ჯერ არ არის ხელმისაწვდომი'); return; }
    msg('');
    busy(true);
    pendingPos = pos || 0;
    if (url !== loadUrl) playedOk = false;   // a reload of the same source keeps its "it played" mark
    loadUrl = url;
    lastProgress = Date.now();
    recovering = false;
    triedSources[url] = true;
    var token = ++loadToken;
    Api.stream(url).then(function (playUrl) {
      if (token !== loadToken || mode !== 'content') return;   // closed or another source meanwhile
      return pickEngine(url, playUrl).then(function (e) {
        if (token !== loadToken || mode !== 'content') return;
        stopHls();
        engine = e.now || e.first;
        if (engine === 'hls') startHls(playUrl, pendingPos);
        else {
          video.src = playUrl;
          try { video.load(); } catch (err) { /* ignore */ }
        }
        var p = video.play();
        if (p && p.catch) p.catch(function () {});
      });
    });
    loadTimer = setTimeout(function () {
      if (video.readyState < 2 && mode === 'content') onError();
    }, 30000);
  }

  function onError() {
    if (mode === 'ad') return endAd();
    if (mode !== 'content' || recovering) return;
    clearTimeout(loadTimer);
    var pos = video.currentTime || lastT || pendingPos || 0;
    /*
     * It was playing, so the source is fine and the connection broke off (or the TV's service was
     * restarted): make sure the proxy runs and carry on from the same spot. A source that never
     * played gets one such retry too, before the other sources.
     */
    if ((playedOk && recoverCount < 4) || !proxyChecked) {
      if (playedOk) { recoverCount++; recoverAt = pos; App.toast('კავშირი შეწყდა, ვაგრძელებ…'); }
      else proxyChecked = true;
      busy(true);
      recovering = true;
      stopHls();
      var token = ++loadToken, url = loadUrl;
      Api.checkProxy().then(function () {
        if (token === loadToken && mode === 'content') load(url, pos);
      });
      return;
    }
    // the other player may manage what this one cannot
    var eng = engines[loadUrl];
    if (eng && !eng.swapped) {
      eng.swapped = true;
      eng.now = engine === 'hls' ? 'tv' : 'hls';
      playedOk = false;
      return load(loadUrl, pos);
    }
    stopHls();
    // try another language / quality before giving up
    for (var i = 0; i < item.langs.length; i++) {
      var qs = item.langs[i].qualities;
      for (var j = 0; j < qs.length; j++) {
        if (!triedSources[qs[j].url]) {
          if (i !== item.lang) {
            App.toast(item.langs[item.lang].name + ' ვერ ჩაიტვირთა, ვრთავ: ' + item.langs[i].name);
            // the watch history keeps the language the user asked for
            if (!item.wanted) item.wanted = item.langs[item.lang].code;
            variants = null;
          } else App.toast('სხვა წყაროდან ვცდილობ…');
          item.lang = i; item.quality = null;
          return load(qs[j].url, pos);
        }
      }
    }
    busy(false);
    var text = 'ვიდეო ვერ ჩაიტვირთა. სცადეთ მოგვიანებით.';
    var code = video.error ? video.error.code : 0;
    msg(text);
    showUi();
    // a short note of what failed (video error code, the TV service's state), for a report
    var failedUrl = loadUrl;
    Api.checkProxy().then(function (r) {
      return Api.probe(failedUrl).then(function (status) { return { r: r, status: status }; });
    }).then(function (o) {
      if (mode !== 'content' || msgEl.textContent !== text) return;
      var r = o.r;
      var head = o.status === 404 || o.status === 403 ? 'ამ ვიდეოს ფაილი სერვერზე არ არის (' + o.status + ').' : text;
      var s = r ? 'სერვისი ' + Math.round(r.uptime / 60) + ' წთ · მოთხოვნა ' + r.requests + ' · შეცდომა ' + r.errors +
        (r.last && r.last.length ? ' · ' + r.last[r.last.length - 1] : '') + ' · node ' + r.node + ' ssl ' + r.ssl + ' dns ' + ((r.dns && r.dns.last) || '?') : 'სერვისი არ პასუხობს';
      msg(head + '\n' + 'ფლეერი ' + engine + (hlsNote ? ' (' + hlsNote + ')' : '') + ' · კოდი ' + code + ' · სია ' + (o.status || '?') + ' · ' + s);
    });
  }

  /* playing but the picture has not moved for long: treat it like an error (the stream hangs) */
  function watchStall() {
    if (mode !== 'content' || !playedOk || video.paused || seekTarget != null) { lastProgress = Date.now(); return; }
    if (Date.now() - lastProgress > 30000) { lastProgress = Date.now(); onError(); }
  }

  function onEnded() {
    if (mode === 'ad') return endAd();
    if (mode !== 'content') return;
    save(true);
    var n = isSeries() ? neighbour(1) : null;
    if (n) { App.toast('შემდეგი: ეპიზოდი ' + n.number); playEpisode(n, 0, true); }
    else close();
  }

  /* ---------- ads ---------- */
  function pickAd(list) {
    var ok = list.filter(function (a) { return a && a.video_url; });
    if (!ok.length) return null;
    var r = Math.random() * 100, acc = 0;
    for (var i = 0; i < ok.length; i++) {
      acc += +ok[i].percentage || 0;
      if (r < acc) return ok[i];
    }
    var any = ok.filter(function (a) { return +a.percentage > 0; });
    return any.length ? any[0] : null;
  }

  function withAd(then) {
    if (!opts.ads) return then();
    var done = false;
    var guard = setTimeout(function () { if (!done) { done = true; then(); } }, 4000);
    Api.ads().then(function (list) {
      if (done) return;
      done = true; clearTimeout(guard);
      var ad = pickAd(list);
      if (!ad) return then();
      startAd(ad, then);
    }).catch(function () { if (!done) { done = true; clearTimeout(guard); then(); } });
  }

  function startAd(ad, then) {
    mode = 'ad';
    stopHls();
    root.classList.add('admode');
    adState = { then: then, start: Date.now(), left: AD_SKIP };
    root.classList.add('idle');
    var bar2 = U.el('div', 'adbar');
    bar2.appendChild(pb('pause', 'dark', togglePlay, 'adplay'));
    bar2.appendChild(pb('volume', 'dark', null, 'admute'));
    var skip = Cards.act(U.el('div', 'adskip f', 'გამოტოვეთ ' + AD_SKIP + ' წამში'), function () { if (adState && adState.left <= 0) endAd(); });
    bar2.appendChild(skip);
    var tag = U.el('div', 'adtag', 'რეკლამა');
    adState.ui = [bar2, tag];
    adState.skip = skip;
    root.appendChild(tag);
    root.appendChild(bar2);
    var mute = bar2.querySelector('[data-k="admute"]');
    mute.__action = function () { video.muted = !video.muted; mute.innerHTML = Icons(video.muted ? 'mute' : 'volume'); };
    Nav.focus(skip, { noScroll: true });
    busy(true);
    var mine = adState;
    Api.stream(ad.video_url).then(function (playUrl) {
      if (mode !== 'ad' || adState !== mine) return;
      video.src = playUrl;
      try { video.load(); } catch (e) { /* ignore */ }
      var p = video.play();
      if (p && p.catch) p.catch(function () {});
    });
    clearInterval(adTimer);
    adTimer = setInterval(adTick, 250);
    // an ad that never starts must not block the film
    loadTimer = setTimeout(function () { if (mode === 'ad' && video.readyState < 2) endAd(); }, 12000);
  }

  function adTick() {
    if (!adState) return;
    var played = video.currentTime || 0;
    var left = Math.max(0, Math.ceil(AD_SKIP - played));
    if (left !== adState.left) {
      adState.left = left;
      adState.skip.textContent = left > 0 ? 'გამოტოვეთ ' + left + ' წამში' : 'გამოტოვეთ რეკლამა';
      adState.skip.classList.toggle('ready', left <= 0);
    }
  }

  function endAd() {
    if (!adState) return;
    clearInterval(adTimer);
    clearTimeout(loadTimer);
    var s = adState;
    adState = null;
    s.ui.forEach(function (n) { if (n.parentNode) n.parentNode.removeChild(n); });
    video.muted = false;
    root.classList.remove('admode');
    mode = 'content';
    root.classList.remove('idle');
    s.then();
  }

  /* ---------- start content ---------- */
  function startContent(pos) {
    mode = 'content';
    triedSources = {};
    variants = null;
    loadUrl = ''; playedOk = false; proxyChecked = false; recoverCount = 0; lastT = 0;
    engines = {}; hlsNote = ''; recovering = false;
    clearInterval(stallTimer);
    stallTimer = setInterval(watchStall, 5000);
    renderControls();
    titleEl.textContent = item.title;
    var url = currentUrl();
    if (!url) { msg('ვიდეო ჯერ არ არის ხელმისაწვდომი'); return; }
    load(url, pos);
    showUi();
    clearInterval(saveTimer);
    saveTimer = setInterval(function () { if (!video.paused) save(false); }, 5000);
  }

  function setupItem(ep, langCode) {
    var title = U.decode(opts.movie.name || opts.movie.name_eng);
    var langs = ep ? ep.langs : opts.media.langs;
    var li = 0;
    var want = langCode || Media.pref('lang');
    langs.forEach(function (l, i) { if (l.code === want) li = i; });
    item = { title: ep ? title + ' · ' + (ep.title && !/^(episode|ეპიზოდი)\s*\d+$/i.test(ep.title) ? ep.title : 'სეზონი ' + ep.season + ', ეპიზოდი ' + ep.number) : title,
      langs: langs, lang: li, ep: ep, quality: null };
  }

  function playEpisode(ep, pos, noAd) {
    save(false);
    closePanel();
    var lang = item && item.langs[item.lang] ? item.langs[item.lang].code : null;
    setupItem(ep, lang);
    video.pause();
    if (noAd) startContent(pos);
    else withAd(function () { startContent(pos); });
  }

  /* ---------- panels ---------- */
  function closePanel() {
    if (!panel) return;
    Nav.pop(panel);
    if (panel.parentNode) panel.parentNode.removeChild(panel);
    panel = null;
    kick();
  }

  function panelBase(title, cls) {
    closePanel();
    panel = U.el('div', 'ppanel' + (cls ? ' ' + cls : ''));
    panel.classList.add('sy');
    panel.setAttribute('data-top', '20');
    panel.setAttribute('data-bottom', '20');
    var head = U.el('div', 'phead', '<span class="pt">' + U.esc(title) + '</span>');
    head.setAttribute('data-block', '');
    head.appendChild(Cards.act(U.el('div', 'x f', Icons('close')), closePanel));
    panel.appendChild(head);
    root.appendChild(panel);
    showUi();
    return panel;
  }

  function optGroup(p, name, list, onPick) {
    var g = U.el('div', '');
    g.setAttribute('data-block', '');
    g.appendChild(U.el('div', 'ps', U.esc(name)));
    var box = U.el('div', 'opts');
    list.forEach(function (o) {
      box.appendChild(Cards.act(U.el('div', 'opt f' + (o.on ? ' on' : ''), U.esc(o.label)), function () { onPick(o); }));
    });
    g.appendChild(box);
    p.appendChild(g);
    return g;
  }

  function openSettings() {
    var p = panelBase('პარამეტრები');
    if (item.langs.length > 1) {
      optGroup(p, 'ხმა', item.langs.map(function (l, i) { return { label: l.name, on: i === item.lang, i: i }; }), function (o) {
        if (o.i === item.lang) return closePanel();
        var pos = video.currentTime;
        item.lang = o.i; item.quality = null; item.wanted = ''; variants = null;
        Media.pref('lang', item.langs[o.i].code);
        closePanel();
        load(currentUrl(), pos);
      });
    }
    var qBox = U.el('div', '');
    p.appendChild(qBox);
    optGroup(p, 'სიჩქარე', SPEEDS.map(function (s) { return { label: s + 'x', on: s === speed, s: s }; }), function (o) {
      speed = o.s;
      try { video.playbackRate = speed; } catch (e) { /* ignore */ }
      closePanel();
    });
    Nav.push(p, { focus: p.querySelector('.opt.on') || p.querySelector('.opt'), onKey: panelKey });
    fillQuality(qBox);
  }

  function fillQuality(qBox) {
    var L = item.langs[item.lang];
    function show(list) {
      if (!panel || !qBox.parentNode || list.length < 2) return;
      var g = optGroup(U.el('div', ''), 'ხარისხი', list, function (o) {
        var pos = video.currentTime;
        item.quality = o.url ? { url: o.url, label: o.label } : null;
        closePanel();
        load(currentUrl(), pos);
      });
      qBox.appendChild(g);
    }
    var curUrl = item.quality && item.quality.url;
    if (L.qualities.length > 1) {
      show(L.qualities.map(function (q, i) { return { label: q.q, url: i ? q.url : null, on: curUrl ? curUrl === q.url : i === 0 }; }));
      return;
    }
    var master = L.qualities[0].url;
    var got = function (vs) {
      variants = vs;
      if (vs.length < 2) return;
      show([{ label: 'ავტო', url: null, on: !curUrl }].concat(vs.map(function (v) {
        return { label: v.height ? v.height + 'p' : 'HD', url: v.url, on: curUrl === v.url };
      })));
    };
    if (variants) got(variants);
    else Api.variants(master).then(got).catch(function () { /* no list */ });
  }

  function openEpisodes() {
    var p = panelBase('ეპიზოდები', 'eps');
    var seasons = opts.media.seasons;
    var cur = item.ep;
    var sIdx = 0;
    seasons.forEach(function (s, i) { if (s.number === cur.season) sIdx = i; });
    var chipsBox = U.el('div', 'opts');
    chipsBox.setAttribute('data-block', '');
    var list = U.el('div', '');
    function renderList() {
      chipsBox.innerHTML = '';
      if (seasons.length > 1) {
        seasons.forEach(function (s, i) {
          chipsBox.appendChild(Cards.act(U.el('div', 'opt f' + (i === sIdx ? ' on' : ''), 'სეზონი ' + s.number), function () { sIdx = i; renderList(); }));
        });
      }
      list.innerHTML = '';
      seasons[sIdx].episodes.forEach(function (ep) {
        var t = ep.title && !/^(episode|ეპიზოდი)\s*\d+$/i.test(ep.title) ? ' · ' + U.esc(ep.title) : '';
        var r = Cards.act(U.el('div', 'eprow f' + (ep === cur ? ' on' : ''),
          '<img src="' + U.esc(Api.img(ep.thumb)) + '" alt="" onerror="this.style.visibility=\'hidden\'">' + 'ეპიზოდი ' + ep.number + t), function () {
          if (ep === cur) return closePanel();
          playEpisode(ep, 0);
        });
        r.setAttribute('data-block', '');
        list.appendChild(r);
      });
    }
    p.appendChild(chipsBox);
    p.appendChild(list);
    renderList();
    Nav.push(p, { focus: list.querySelector('.eprow.on') || list.querySelector('.eprow'), onKey: panelKey });
  }

  function panelKey(ev) {
    var k = ev.keyCode;
    kick();
    if (k === K.BACK || k === K.ESC || k === K.BACKSPACE) { closePanel(); return true; }
    return false;
  }

  /* ---------- keys ---------- */
  function onKey(ev) {
    var k = ev.keyCode;
    if (k === K.BACK || k === K.ESC || k === K.BACKSPACE) {
      if (mode === 'ad') return true;     // the ad is skipped with its button
      close();
      return true;
    }
    if (k === K.STOP) { close(); return true; }
    if (mode === 'ad') {
      if (k === K.PLAY || k === K.PAUSE || k === K.PLAYPAUSE) { togglePlay(); return true; }
      return false;
    }
    if (k === K.PLAY) { if (video.paused) togglePlay(); return true; }
    if (k === K.PAUSE) { if (!video.paused) togglePlay(); return true; }
    if (k === K.PLAYPAUSE) { togglePlay(); return true; }
    if (k === K.FF) { seekBy(30); return true; }
    if (k === K.RW) { seekBy(-30); return true; }
    if (k === K.CH_UP && isSeries()) { var n = neighbour(1); if (n) playEpisode(n, 0); return true; }
    if (k === K.CH_DOWN && isSeries()) { var pr = neighbour(-1); if (pr) playEpisode(pr, 0); return true; }
    if (!uiVisible()) {
      // hidden controls: arrows jump, OK pauses
      if (k === K.LEFT) { seekBy(-10); return true; }
      if (k === K.RIGHT) { seekBy(10); return true; }
      if (k === K.ENTER) { togglePlay(); return true; }
      showUi();
      Nav.focus(ctl.querySelector('[data-k="play"]'), { noScroll: true });
      return true;
    }
    kick();
    if (Nav.current() === bar) {
      if (k === K.LEFT) { barSeek(-1); return true; }
      if (k === K.RIGHT) { barSeek(1); return true; }
      if (k === K.ENTER) { commitSeek(); togglePlay(); return true; }
    }
    return false;
  }

  /* ---------- open / close ---------- */
  // o: { movie, media, episode, position, lang, ads } or { title, trailer }
  function open(o) {
    if (!root) build();
    opts = o;
    speed = 1;
    closePanel();
    root.classList.remove('hidden', 'idle');
    document.body.classList.add('playing');
    Nav.push(root, { onKey: onKey, focus: false });
    msg('');
    if (o.trailer) {
      mode = 'content';
      loadUrl = ''; playedOk = false; proxyChecked = false; recoverCount = 0; lastT = 0;
      triedSources = {}; engines = {}; hlsNote = ''; recovering = false;
      item = { title: o.title + ' · ტრეილერი', langs: [{ code: 'T', name: '', qualities: [{ q: 'HD', url: o.trailer }] }], lang: 0, ep: null, quality: null };
      renderControls();
      titleEl.textContent = item.title;
      load(o.trailer, 0);
      return;
    }
    setupItem(o.episode, o.lang);
    titleEl.textContent = item.title;
    ctl.innerHTML = '';
    withAd(function () { startContent(o.position || 0); });
  }

  function close() {
    if (!root || root.classList.contains('hidden')) return;
    save(false);
    clearInterval(saveTimer); clearInterval(adTimer); clearTimeout(idleTimer); clearTimeout(loadTimer); clearTimeout(seekTimer);
    if (adState) { adState.ui.forEach(function (n) { if (n.parentNode) n.parentNode.removeChild(n); }); adState = null; }
    root.classList.remove('admode');
    closePanel();
    seekTarget = null;
    mode = 'off';
    loadToken++;
    clearInterval(stallTimer);
    try { video.pause(); } catch (e) { /* ignore */ }
    stopHls();
    video.removeAttribute('src');
    try { video.load(); } catch (e) { /* ignore */ }
    busy(false);
    root.classList.add('hidden');
    document.body.classList.remove('playing');
    Nav.pop(root);
    App.refresh();
  }

  return { open: open, close: close, isOpen: function () { return mode !== 'off'; } };
})();
