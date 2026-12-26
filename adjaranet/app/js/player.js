/*
 * Full-screen player with two kinds of sources:
 *   direct – HLS / MP4 in our own <video>: full remote control, resume, quality, speed
 *   embed  – another site's player page in an <iframe>: only the pointer can control it
 * Direct sources go first. A source that fails is replaced by the next one without asking; the site
 * that failed is then tried last for the rest of the session.
 * HLS is played by the TV itself; when that fails hls.js (loaded only then) gets one go.
 */
var Player = (function () {
  'use strict';

  var K = U.KEY, SPEEDS = [0.75, 1, 1.25, 1.5, 2], NEXT_WAIT = 10;
  // sites the catalogue's own proxy is meant for (same list as in the Android app)
  var AUTOPLAY = /(^|\.)(ok\.ru|vk\.com|vk\.ru|vkvideo\.ru|my\.mail\.ru|dailymotion\.com)$/i;
  // foreign players known to work; unknown ones are tried after them
  var GOOD = /(^|\.)(ok\.ru|my\.mail\.ru|vk\.com|vk\.ru|vkvideo\.ru|csst\.online|fsst\.online|youtube\.com|dailymotion\.com)$/i;
  var NATIVE_HLS = !!document.createElement('video').canPlayType('application/vnd.apple.mpegurl') || /web0s|webos/i.test(navigator.userAgent) && !Api.DEV;

  var root, video, frame = null, titleEl, subEl, curEl, durEl, bar, fill, buf, knob, tip, ctl, msgEl, spin, nextBox, ebar;
  var o = null, x = null, cur = null, open_ = false;     // o: options, x: title, cur: { s, ep } of a series
  var sources = [], idx = 0, failed = {}, why = [];
  var levelUrl = null;
  var hls = null, engine = '', swapped = false, levels = [], level = null;
  var token = 0, playedOk = false, recover = 0, pendingPos = 0, lastT = 0, lastMove = 0, embedSince = 0;
  var seekTo = null, seekTimer = 0, step = 10, lastSeek = 0, speed = 1;
  var idleTimer = 0, loadTimer = 0, saveTimer = 0, nextTimer = 0, panel = null;

  function build() {
    root = U.el('div', 'hidden', '<video preload="auto"></video><div class="pspin hidden"></div><div class="pmsg hidden"></div>' +
      '<div class="ptop"><div class="pt"></div><div class="ps"></div></div>' +
      '<div class="pbot"><div class="tl"><span class="cur"></span><div class="bar f"><div class="buf"></div><div class="fill"></div><div class="knob"></div><div class="tip"></div></div><span class="dur"></span></div><div class="pctl" data-mem></div></div>' +
      '<div class="ebar" data-mem></div><div class="pnext hidden"></div>');
    root.id = 'player';
    document.body.appendChild(root);
    function $(c) { return U.$(c, root); }
    video = $('video'); titleEl = $('.pt'); subEl = $('.ps'); curEl = $('.cur'); durEl = $('.dur'); bar = $('.bar'); fill = $('.fill'); buf = $('.buf');
    knob = $('.knob'); tip = $('.tip'); ctl = $('.pctl'); msgEl = $('.pmsg'); spin = $('.pspin'); nextBox = $('.pnext'); ebar = $('.ebar');
    video.addEventListener('timeupdate', onTime);
    video.addEventListener('durationchange', onTime);
    video.addEventListener('progress', onTime);
    video.addEventListener('playing', function () {
      if (!open_) return;
      clearTimeout(loadTimer);
      busy(false); msg(''); playBtn(); kick();
      playedOk = true; lastMove = Date.now();
      Store.set('site', Object.assign(Store.get('site', {}), one(x.id, sources[idx].host)));
    });
    video.addEventListener('pause', function () { playBtn(); show(); });
    video.addEventListener('waiting', function () { busy(true); });
    video.addEventListener('canplay', function () { busy(false); });
    video.addEventListener('loadedmetadata', onMeta);
    video.addEventListener('ended', onEnded);
    video.addEventListener('error', function () { if (!hls && video.getAttribute('src')) onError('კოდი ' + (video.error ? video.error.code : '?')); });
    bar.addEventListener('nav:blur', function () { if (seekTo != null) commit(); });
    // a click inside the foreign player takes the keyboard with it: the Back key would then be lost
    window.addEventListener('blur', function () {
      if (open_ && frame) setTimeout(function () { if (frame) { frame.blur(); window.focus(); } }, 250);
    });
  }
  function one(k, v) { var r = {}; r[k] = v; return r; }

  /* ---------- small things ---------- */
  function busy(on) { spin.classList.toggle('hidden', !on); }
  function msg(t) { msgEl.textContent = t || ''; msgEl.classList.toggle('hidden', !t); }
  function visible() { return !root.classList.contains('idle'); }
  function show() { root.classList.remove('idle'); kick(); }
  function kick() {
    clearTimeout(idleTimer);
    idleTimer = setTimeout(function () {
      if (open_ && !panel && seekTo == null && nextBox.classList.contains('hidden') && msgEl.classList.contains('hidden') && (frame || !video.paused)) root.classList.add('idle');
    }, frame ? 7000 : 4000);
  }
  function dur() { var d = video.duration; return isFinite(d) && d > 0 ? d : 0; }
  function go() { var p = video.play(); if (p && p.catch) p.catch(function () { playBtn(); }); }

  /* ---------- series ---------- */
  function episodes(t) {
    var a = [];
    (t.seasons || []).forEach(function (s) { s.eps.forEach(function (ep) { a.push({ s: s.n, ep: ep }); }); });
    return a;
  }
  function neighbour(d) {
    if (!cur) return null;
    var a = episodes(x);
    for (var i = 0; i < a.length; i++) if (a[i].s === cur.s && a[i].ep === cur.ep) return a[i + d] || null;
    return null;
  }
  function epName(c) { return (x.seasons.length > 1 ? 'სეზონი ' + c.s + ' · ' : '') + 'სერია ' + c.ep.n; }

  /* ---------- sources ---------- */
  function source(p, i) {
    var u = String(p.url || '').trim().replace(/\\+$/, '');
    if (u.indexOf('//') === 0) u = 'https:' + u;
    u = u.replace(/^http:/, 'https:');
    var inner = /\/api\/proxy(?:\/mp4)?\?url=([^&]+)/.exec(u);
    if (inner) try { u = decodeURIComponent(inner[1]); } catch (e) { /* keep */ }
    var m = /^https:\/\/([^\/?#]+)([^?#]*)/.exec(u);
    if (!m) return null;
    var host = m[1].toLowerCase(), path = m[2];
    var isHls = /\.m3u8?$/i.test(path) || /\/hls\//.test(path);
    var direct = isHls || /\.(mp4|webm|mov|mkv|m4v)$/i.test(path);
    // their CDN host is only reachable as media.vdflow.space, unless the link already carries a signed grant
    if (host === 'cdn.adjaranet.to' && !/[?&](token|sig|signature|expires|hdnts|hmac|policy)=/i.test(u)) { u = u.replace(/cdn\.adjaranet\.to/i, 'media.vdflow.space'); host = 'media.vdflow.space'; }
    if (!direct && AUTOPLAY.test(host) && !/autoplay=/.test(u)) u += (u.indexOf('?') < 0 ? '?' : '&') + 'autoplay=1';
    return { url: u, page: u, host: host, direct: direct, hls: isHls, n: i + 1 };
  }
  function rank(s) {
    var site = Store.get('site', {})[x.id];
    return (failed[s.host] ? 100 : 0) + (s.direct ? 0 : GOOD.test(s.host) ? 10 : 20) - (site === s.host ? 5 : 0);
  }
  function makeSources(players) {
    var seen = {};
    return players.map(source).filter(function (s) { if (!s || seen[s.page]) return false; return (seen[s.page] = true); })
      .sort(function (a, b) { return rank(a) - rank(b) || a.n - b.n; });
  }

  function dropMedia() {
    clearTimeout(loadTimer);
    if (hls) { var h = hls; hls = null; try { h.destroy(); } catch (e) { /* ignore */ } }
    try { video.pause(); } catch (e2) { /* ignore */ }
    if (video.getAttribute('src')) { video.removeAttribute('src'); try { video.load(); } catch (e3) { /* ignore */ } }
    if (frame) { frame.src = 'about:blank'; root.removeChild(frame); frame = null; }
    root.classList.remove('embed');
  }

  function load(pos, keepEngine) {
    var my = ++token, s = sources[idx];
    dropMedia();
    msg('');
    if (!keepEngine) { swapped = false; engine = ''; levels = []; level = null; }
    playedOk = false; pendingPos = pos || 0; lastT = pendingPos; lastMove = Date.now();
    if (!s) return giveUp();
    subEl.textContent = [cur ? epName(cur) : x.en, sources.length > 1 ? 'წყარო ' + s.n : ''].filter(Boolean).join(' · ');
    if (!s.direct) return embed(s);
    controls();
    busy(true);
    show();
    engine = engine || (s.hls && !NATIVE_HLS ? 'hls' : 'tv');
    loadTimer = setTimeout(function () { if (my === token && open_ && !playedOk) onError('დრო ამოიწურა'); }, 25000);
    // the media CDNs need a Referer only the local proxy can add
    Api.stream(s.url).then(function (play) {
      if (my !== token || !open_) return;
      levelUrl = play;
      var ready = s.hls && !keepEngine ? readLevels(play) : Promise.resolve();
      return ready.then(function () {
        if (my !== token || !open_) return;
        var url = level ? level.url : play;
        if (engine === 'hls') return startHls(url, my);
        video.src = url;
        try { video.load(); } catch (e) { /* ignore */ }
        go();
      });
    }).catch(function () { if (my === token && open_) onError('proxy'); });
  }

  /* qualities of an HLS master list (only when the storage lets us read it) */
  function readLevels(url) {
    var slow = new Promise(function (r) { setTimeout(r, 4000); });
    var read = Api.readText(url).then(function (t) {
      if (levelUrl !== url) return;
      var lines = t.split(/\r?\n/), out = [];
      // with separate audio tracks one quality alone would be silent
      if (/#EXT-X-MEDIA:.*TYPE=AUDIO/.test(t)) return;
      lines.forEach(function (l, i) {
        var m = /^#EXT-X-STREAM-INF:.*RESOLUTION=\d+x(\d+)/.exec(l), u = (lines[i + 1] || '').trim();
        if (m && u) out.push({ h: +m[1], url: new URL(u, url).href });
      });
      levels = out.sort(function (a, b) { return b.h - a.h; });
      var max = +Store.pref('quality');
      level = max && levels.length ? levels.filter(function (q) { return q.h <= max; })[0] || levels[levels.length - 1] : null;
    }).catch(function () {});
    return Promise.race([read, slow]);
  }

  var libWait = null;
  function hlsLib() {
    if (window.Hls) return Promise.resolve();
    return libWait || (libWait = new Promise(function (ok, no) {
      var sc = document.createElement('script');
      sc.src = 'js/lib/hls.light.min.js';
      sc.onload = ok;
      sc.onerror = function () { libWait = null; no(new Error('hls.js')); };
      document.head.appendChild(sc);
    }));
  }
  function startHls(url, my) {
    hlsLib().then(function () {
      if (my !== token || !open_) return;
      if (!window.Hls.isSupported()) return onError('hls.js');
      var fixes = 0, h = hls = new window.Hls({ startPosition: pendingPos || -1, maxBufferLength: 30, maxMaxBufferLength: 60, maxBufferSize: 60e6, backBufferLength: 20, abrEwmaDefaultEstimate: 6e6 });
      h.on(window.Hls.Events.ERROR, function (ev, d) {
        if (h !== hls || !d.fatal) return;
        if (d.type === window.Hls.ErrorTypes.MEDIA_ERROR && fixes++ < 2) { h.recoverMediaError(); return go(); }
        onError(d.details + (d.response && d.response.code ? ' ' + d.response.code : ''));
      });
      h.loadSource(url);
      h.attachMedia(video);
      go();
    }, function () { if (my === token) onError('hls.js'); });
  }

  function onError(reason) {
    if (!open_ || frame) return;
    var pos = lastT || pendingPos, s = sources[idx];
    // it was playing: the connection broke, carry on from the same spot (the service may have restarted)
    if (playedOk && recover < 4) { recover++; App.toast('კავშირი შეწყდა, ვაგრძელებ…'); return Api.checkProxy().then(function () { if (open_) load(pos, true); }); }
    if (s.hls && !swapped) { swapped = true; engine = engine === 'hls' ? 'tv' : 'hls'; if (engine === 'hls' || NATIVE_HLS) return load(pos, true); }
    failed[s.host] = true;
    why.push(s);
    if (idx + 1 < sources.length) { idx++; App.toast('წყარო არ პასუხობს, ვცდი შემდეგს…'); return load(pos); }
    giveUp(reason);
  }

  function giveUp(reason) {
    dropMedia();
    busy(false);
    controls();
    show();
    if (!sources.length) return msg('ამ ვიდეოს წყარო ჯერ არ აქვს.');
    var my = ++token, text = 'ვიდეო ვერ ჩაირთო.';
    msg(text);
    // say what is wrong with the last direct source: it helps more than a bare error
    var s = why[why.length - 1];
    if (s) Api.status(s.url).then(function (st) {
      if (my !== token || !open_) return;
      msg(text + '\n' + (st === 403 ? 'სერვერი (' + s.host + ') ამ აპს ფაილზე წვდომას არ აძლევს.' : st === 404 ? 'ფაილი სერვერზე აღარ არის.' :
        st === 0 ? s.host + ' არ პასუხობს ან ამ ქსელიდან დაბლოკილია.' : 'სცადე სხვა წყარო ან მოგვიანებით.') + '\n' + [st ? 'HTTP ' + st : '', reason || ''].filter(Boolean).join(' · '));
    });
  }

  /* ---------- another site's player ---------- */
  function embed(s) {
    root.classList.add('embed');
    busy(false);
    frame = document.createElement('iframe');
    frame.setAttribute('allow', 'autoplay; fullscreen; encrypted-media');
    frame.setAttribute('allowfullscreen', '');
    // no pop-up windows and no leaving the app, unless allowed in the settings
    if (!Store.pref('popups')) frame.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms allow-presentation');
    frame.src = s.url;
    root.insertBefore(frame, root.firstChild);
    embedSince = Date.now();
    // its position is unknown to us: only remember what was opened
    remember(0, 0);
    ebar.innerHTML = '';
    ebar.appendChild(U.el('div', 'ehint', '<b>' + U.esc(x.title) + '</b><small>' + U.esc((cur ? epName(cur) + ' · ' : '') + s.host) + ' — ეს სხვა საიტის ფლეიერია, მართე პულტის კურსორით</small>'));
    if (neighbour(1)) ebar.appendChild(Ui.button('შემდეგი სერია', '', function () { step1(1); }, 'next'));
    if (cur) ebar.appendChild(Ui.button('სერიები', '', openEpisodes, 'list'));
    if (sources.length > 1) ebar.appendChild(Ui.button('სხვა წყარო', '', openSources, 'layers'));
    ebar.appendChild(Ui.button('დახურვა', '', close, 'close'));
    Nav.focus(U.$('.btn', ebar), { noScroll: true });
    show();
    window.focus();
  }

  /* ---------- controls ---------- */
  function pb(k, icon, fn, label) {
    var b = Ui.act(U.el('div', 'pb f' + (label ? ' txt' : '') + (k === 'play' ? ' main' : ''), Icons(icon) + (label ? '<span>' + label + '</span>' : '')), fn);
    b.setAttribute('data-k', k);
    ctl.appendChild(b);
    return b;
  }
  function controls() {
    var c = Nav.current(), keep = c && ctl.contains(c) ? c.getAttribute('data-k') : 'play';
    ctl.innerHTML = '';
    if (neighbour(-1)) pb('prev', 'prev', function () { step1(-1); });
    pb('rw', 'back10', function () { seek(-10); });
    pb('play', 'pause', toggle);
    pb('ff', 'fwd10', function () { seek(10); });
    if (neighbour(1)) pb('next', 'next', function () { step1(1); });
    if (cur) pb('eps', 'list', openEpisodes, 'სერიები');
    if (sources.length > 1) pb('src', 'layers', openSources, 'წყარო');
    pb('set', 'settings', openSettings);
    playBtn();
    if (!panel) Nav.focus(U.$('[data-k="' + keep + '"]', ctl) || U.$('[data-k="play"]', ctl), { noScroll: true });
  }
  function playBtn() { var b = ctl && U.$('[data-k="play"]', ctl); if (b) b.innerHTML = Icons(video.paused ? 'play' : 'pause'); }
  function toggle() {
    if (!msgEl.classList.contains('hidden')) { failed = {}; why = []; idx = 0; return load(lastT); }   // after a failure: once more from the start
    if (video.paused) go(); else video.pause();
    playBtn();
    show();
  }

  function onTime() {
    if (!open_ || frame) return;
    // (an episode of a reloaded source reports 0 until it has jumped to its spot)
    if (video.currentTime && video.currentTime !== lastT && !pendingPos) {
      lastT = video.currentTime;
      lastMove = Date.now();
      if (recover && lastT > recover * 60) recover = 0;
    }
    if (!visible()) return;   // nobody sees the timeline: save the work
    var d = dur(), t = seekTo != null ? seekTo : pendingPos || video.currentTime, pc = d ? U.clamp(t / d, 0, 1) * 100 : 0;
    curEl.textContent = tip.textContent = U.time(t);
    durEl.textContent = d ? '−' + U.time(d - t) : '';
    fill.style.transform = 'scaleX(' + pc / 100 + ')';
    knob.style.left = tip.style.left = pc + '%';
    try { var b = video.buffered; if (b.length && d) buf.style.transform = 'scaleX(' + U.clamp(b.end(b.length - 1) / d, 0, 1) + ')'; } catch (e) { /* ignore */ }
  }
  function seek(sec) {
    var d = dur();
    if (!d) return;
    seekTo = U.clamp((seekTo != null ? seekTo : video.currentTime) + sec, 0, d - 2);
    show();
    onTime();
    clearTimeout(seekTimer);
    seekTimer = setTimeout(commit, 600);
  }
  function commit() {
    clearTimeout(seekTimer);
    if (seekTo == null) return;
    try { video.currentTime = seekTo; } catch (e) { /* ignore */ }
    lastT = seekTo;
    seekTo = null;
    lastMove = Date.now();
    kick();
  }
  // the longer an arrow is held on the timeline, the bigger the jumps
  function hold(dir) {
    var now = Date.now();
    step = now - lastSeek < 350 ? Math.min(step + 5, 90) : 10;
    lastSeek = now;
    seek(dir * step);
  }
  function onMeta() {
    var d = dur();
    if (pendingPos && !(hls && Math.abs(video.currentTime - pendingPos) < 5)) {
      try { video.currentTime = d && pendingPos > d - 10 ? 0 : pendingPos; } catch (e) { /* ignore */ }
    }
    pendingPos = 0;
    video.playbackRate = speed;
    onTime();
  }

  /* playing, but the picture has not moved for long: reload */
  function watch() {
    if (!open_ || frame || !playedOk || video.paused || seekTo != null) { lastMove = Date.now(); return; }
    if (Date.now() - lastMove > 20000) { lastMove = Date.now(); onError('გაჩერდა'); }
  }

  /* ---------- remembering ---------- */
  function remember(pos, d) {
    Store.history.save(x, { pos: pos, dur: d, s: cur ? cur.s : undefined, e: cur ? cur.ep.n : undefined });
  }
  function save(finished) {
    if (!open_ || !x) return;
    var k = Store.key(x.id, cur ? cur.s : null, cur ? cur.ep.n : null);
    if (frame) {
      // no position from a foreign player: more than 20 minutes in it counts as watched (series only)
      if (cur && Date.now() - embedSince > 20 * 60000) Store.setPos(k, 1, 1);
      return;
    }
    var d = dur(), t = finished ? d : seekTo != null ? seekTo : lastT;
    if (!playedOk || !d || t < 10) return;
    Store.setPos(k, t, d);
    remember(t, d);
  }

  /* ---------- end of a video ---------- */
  function onEnded() {
    if (!open_ || frame) return;
    save(true);
    var n = neighbour(1);
    if (!n) return close();
    if (!Store.pref('autoNext')) { show(); return Nav.focus(U.$('[data-k="next"]', ctl), { noScroll: true }); }
    var left = NEXT_WAIT;
    nextBox.innerHTML = '<div class="n1">შემდეგი</div><div class="n2">' + U.esc(epName(n)) + '</div><div class="nl"></div>';
    var row = U.el('div', 'btns');
    row.appendChild(Ui.button('ჩართვა', 'primary', function () { switchTo(n); }, 'play'));
    row.appendChild(Ui.button('დახურვა', '', close));
    nextBox.appendChild(row);
    nextBox.classList.remove('hidden');
    show();
    Nav.focus(row.firstChild, { noScroll: true });
    (function tick() {
      U.$('.nl', nextBox).textContent = left + ' წამში';
      if (left-- <= 0) return switchTo(n);
      nextTimer = setTimeout(tick, 1000);
    })();
  }
  function hideNext() { clearTimeout(nextTimer); nextBox.classList.add('hidden'); nextBox.innerHTML = ''; }

  /* ---------- panels ---------- */
  function choose(title, groups) {
    show();
    panel = Ui.pick(title, groups, root, function () { panel = null; kick(); });
  }
  function openSources() {
    choose('წყარო', [{
      list: sources.map(function (s, i) { return { label: 'წყარო ' + s.n, note: s.host + (s.direct ? ' · პირდაპირი' : ' · სხვა საიტის ფლეიერი') + (failed[s.host] ? ' · არ პასუხობს' : ''), value: i, on: i === idx }; }),
      pick: function (i) { var at = lastT; idx = i; recover = 0; load(at); }
    }]);
  }
  function openSettings() {
    var g = [];
    if (levels.length > 1) g.push({
      title: 'ხარისხი',
      list: [{ label: 'ავტომატური', value: null, on: !level }].concat(levels.map(function (q) { return { label: q.h >= 2160 ? '4K' : q.h + 'p', value: q, on: level === q }; })),
      pick: function (q) { if (q !== level) { level = q; load(lastT, true); } }
    });
    g.push({
      title: 'სიჩქარე',
      list: SPEEDS.map(function (v) { return { label: v === 1 ? 'ჩვეულებრივი' : v + '×', value: v, on: v === speed }; }),
      pick: function (v) { speed = v; video.playbackRate = v; }
    });
    choose('პარამეტრები', g);
  }
  function openEpisodes() {
    choose(x.title, x.seasons.map(function (s) {
      return {
        title: x.seasons.length > 1 ? 'სეზონი ' + s.n : '',
        list: s.eps.map(function (ep) {
          return { label: 'სერია ' + ep.n, note: ep.title, value: { s: s.n, ep: ep }, on: cur.s === s.n && cur.ep === ep };
        }),
        pick: function (v) { if (v.ep !== cur.ep) switchTo(v); }
      };
    }));
  }

  /* ---------- keys ---------- */
  function step1(d) { var n = neighbour(d); if (n) switchTo(n); }
  function onKey(ev) {
    var k = ev.keyCode;
    if (Ui.isBack(ev) || k === K.STOP) {
      if (nextBox.classList.contains('hidden') && visible() && k !== K.STOP && msgEl.classList.contains('hidden') && (frame || playedOk && !video.paused)) root.classList.add('idle');
      else close();
      return true;
    }
    if (!nextBox.classList.contains('hidden')) return false;
    if (k === K.CH_UP) { step1(1); return true; }
    if (k === K.CH_DOWN) { step1(-1); return true; }
    if (frame) {
      if (visible()) { kick(); return false; }
      show();
      Nav.focus(U.$('.btn', ebar), { noScroll: true });
      return true;
    }
    if (k === K.PLAY) { if (video.paused) toggle(); return true; }
    if (k === K.PAUSE) { if (!video.paused) toggle(); return true; }
    if (k === K.PLAYPAUSE) { toggle(); return true; }
    if (k === K.FF) { seek(30); return true; }
    if (k === K.RW) { seek(-30); return true; }
    if (!visible()) {
      // hidden controls: arrows jump at once, OK pauses, up / down bring the controls
      if (k === K.LEFT || k === K.RIGHT) { Nav.focus(bar, { noScroll: true }); hold(k === K.LEFT ? -1 : 1); return true; }
      Nav.focus(U.$('[data-k="play"]', ctl), { noScroll: true });
      if (k === K.ENTER) toggle(); else show();
      return true;
    }
    kick();
    if (Nav.current() === bar) {
      if (k === K.LEFT || k === K.RIGHT) { hold(k === K.LEFT ? -1 : 1); return true; }
      if (k === K.ENTER) { if (seekTo != null) commit(); else toggle(); return true; }
    }
    return false;
  }

  /* ---------- open / close ---------- */
  function begin(pos) {
    hideNext();
    recover = 0; idx = 0; why = []; seekTo = null;
    sources = makeSources(cur ? cur.ep.players : x.players);
    titleEl.textContent = x.title;
    curEl.textContent = durEl.textContent = '';
    fill.style.transform = buf.style.transform = 'scaleX(0)';
    load(pos);
  }
  function switchTo(c) {
    save(false);
    cur = c;
    var p = Store.pos(Store.key(x.id, c.s, c.ep.n));
    begin(p && !Store.done(p) && p.p > 20 ? p.p : 0);
  }
  // opts: { item (full), s?, e?, pos }
  function open(opts) {
    if (!root) build();
    if (open_) close();
    o = opts; x = o.item; open_ = true; speed = 1; cur = null;
    if (o.s != null) cur = episodes(x).filter(function (c) { return c.s === o.s && c.ep.n === o.e; })[0] || episodes(x)[0];
    root.classList.remove('hidden', 'idle');
    document.body.classList.add('playing');
    Nav.push(root, { onKey: onKey, focus: false });
    clearInterval(saveTimer);
    var n = 0;
    saveTimer = setInterval(function () { watch(); if (++n % 2 === 0 && !video.paused) save(false); }, 5000);
    begin(o.pos);
  }
  function close() {
    if (!open_) return;
    save(false);
    if (panel) panel();
    hideNext();
    open_ = false;
    token++;
    clearInterval(saveTimer);
    clearTimeout(idleTimer); clearTimeout(seekTimer);
    seekTo = null;
    dropMedia();
    busy(false); msg('');
    root.classList.add('hidden');
    document.body.classList.remove('playing');
    Nav.pop(root);
    App.refresh();
  }
  document.addEventListener('mousemove', function () { if (open_ && !frame) { if (!visible()) show(); else kick(); } });

  return { open: open, close: close, episodes: episodes, isOpen: function () { return open_; },
    state: function () { return { source: sources[idx], engine: engine, t: video && video.currentTime, sources: sources }; } };
})();
