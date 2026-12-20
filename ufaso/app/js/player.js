/*
 * Full-screen player. The TV plays the server's HLS (master.m3u8, fMP4) natively; if a source fails,
 * the next one is tried: other HLS qualities, then the plain MP4 files. A browser without HLS
 * (the PC preview) starts with the MP4 files.
 * Controls: timeline, -10 / play / +10, previous / next episode, episodes, settings
 * (quality, subtitles, speed). The spot is saved every few seconds; series go on to the next episode.
 */
var Player = (function () {
  'use strict';

  var K = U.KEY;
  var SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2];
  var NEXT_WAIT = 10;

  var root, video, titleEl, subEl, curEl, durEl, bar, fill, buf, knob, tip, ctl, msgEl, spin, nextBox, panel = null;
  var o = null, v = null;              // open options, current video (full)
  var open_ = false;
  var sources = [], srcIdx = 0, qualityKey = 'auto';
  var idleTimer = 0, saveTimer = 0, loadTimer = 0, viewTimer = 0, stallTimer = 0, nextTimer = 0;
  var seekTarget = null, seekTimer = 0, seekStep = 10, lastSeekKey = 0;
  var speed = 1, pendingPos = 0, token = 0, playedOk = false, lastT = 0, lastProgress = 0, recover = 0;
  var subsOn = true, tracks = [];

  var NATIVE_HLS = /web0s|webos|netcast/i.test(navigator.userAgent) ||
    !!document.createElement('video').canPlayType('application/vnd.apple.mpegurl');

  function build() {
    root = U.el('div', 'hidden');
    root.id = 'player';
    root.innerHTML =
      '<video preload="auto"></video>' +
      '<div class="pspin hidden"></div>' +
      '<div class="pmsg hidden"></div>' +
      '<div class="ptop"><div class="pt"></div><div class="ps2"></div></div>' +
      '<div class="pbot">' +
        '<div class="tl"><span class="cur">0:00</span><div class="bar f"><div class="buf"></div><div class="fill"></div><div class="knob"></div><div class="tip"></div></div><span class="dur">0:00</span></div>' +
        '<div class="pctl"></div>' +
      '</div>' +
      '<div class="pnext hidden"></div>';
    document.body.appendChild(root);
    video = U.$('video', root);
    titleEl = U.$('.pt', root); subEl = U.$('.ps2', root); curEl = U.$('.cur', root); durEl = U.$('.dur', root);
    bar = U.$('.bar', root); fill = U.$('.fill', root); buf = U.$('.buf', root); knob = U.$('.knob', root); tip = U.$('.tip', root);
    ctl = U.$('.pctl', root); msgEl = U.$('.pmsg', root); spin = U.$('.pspin', root); nextBox = U.$('.pnext', root);

    video.addEventListener('timeupdate', onTime);
    video.addEventListener('durationchange', onTime);
    video.addEventListener('progress', onTime);
    video.addEventListener('playing', function () {
      busy(false); msg(''); updatePlayBtn(); kick();
      playedOk = true; lastProgress = Date.now();
    });
    video.addEventListener('play', function () { lastProgress = Date.now(); });
    video.addEventListener('pause', function () { updatePlayBtn(); showUi(); });
    video.addEventListener('waiting', function () { busy(true); });
    video.addEventListener('canplay', function () { busy(false); });
    video.addEventListener('loadedmetadata', onMeta);
    video.addEventListener('ended', onEnded);
    video.addEventListener('error', onError);
    bar.addEventListener('nav:blur', function () { if (seekTarget != null) commitSeek(); });
  }

  /* ---------- helpers ---------- */
  function busy(on) { spin.classList.toggle('hidden', !on); }
  function msg(t) { msgEl.textContent = t || ''; msgEl.classList.toggle('hidden', !t); }
  function showUi() { root.classList.remove('idle'); kick(); }
  function kick() {
    clearTimeout(idleTimer);
    idleTimer = setTimeout(function () {
      if (open_ && !video.paused && !panel && seekTarget == null && nextBox.classList.contains('hidden')) root.classList.add('idle');
    }, 4500);
  }
  function uiVisible() { return !root.classList.contains('idle'); }
  function duration() { var d = video.duration; return isFinite(d) && d > 0 ? d : (v && v.duration) || 0; }

  function pb(icon, cls, fn, k, label) {
    var b = Cards.act(U.el('div', 'pb f ' + (cls || '') + (label ? ' txt' : ''), Icons(icon) + (label ? '<span>' + label + '</span>' : '')), fn);
    if (k) b.setAttribute('data-k', k);
    return b;
  }

  /* ---------- series ---------- */
  function isSeries() { return !!(o && o.series && o.seasons); }
  function allEps() {
    var a = [];
    if (isSeries()) o.seasons.forEach(function (s) { a = a.concat(s.episodes); });
    return a;
  }
  function neighbour(d) {
    var a = allEps();
    for (var i = 0; i < a.length; i++) if (a[i].uuid === v.uuid) return a[i + d] || null;
    return null;
  }

  /* ---------- controls ---------- */
  function renderControls() {
    var keep = Nav.current() && ctl.contains(Nav.current()) ? Nav.current().getAttribute('data-k') : 'play';
    ctl.innerHTML = '';
    if (isSeries()) {
      var p = pb('prev', '', function () { var e = neighbour(-1); if (e) switchTo(e, 0); }, 'prev');
      if (!neighbour(-1)) p.classList.add('off');
      ctl.appendChild(p);
    }
    ctl.appendChild(pb('back10', '', function () { seekBy(-10); }, 'rw'));
    ctl.appendChild(pb('pause', 'main', togglePlay, 'play'));
    ctl.appendChild(pb('fwd10', '', function () { seekBy(10); }, 'ff'));
    if (isSeries()) {
      var n = pb('next', '', function () { var e = neighbour(1); if (e) switchTo(e, 0); }, 'next');
      if (!neighbour(1)) n.classList.add('off');
      ctl.appendChild(n);
      ctl.appendChild(pb('list', '', openEpisodes, 'eps', 'სერიები'));
    }
    if (tracks.length) ctl.appendChild(pb('cc', subsOn ? 'on' : '', function () { setSubs(!subsOn); renderControls(); }, 'cc'));
    ctl.appendChild(pb('settings', '', openSettings, 'set'));
    updatePlayBtn();
    Nav.focus(ctl.querySelector('[data-k="' + keep + '"]') || ctl.querySelector('[data-k="play"]'), { noScroll: true });
  }

  function updatePlayBtn() {
    var b = ctl && ctl.querySelector('[data-k="play"]');
    if (b) b.innerHTML = Icons(video.paused ? 'play' : 'pause');
  }

  function togglePlay() {
    if (video.paused) { var p = video.play(); if (p && p.catch) p.catch(function () {}); }
    else video.pause();
    updatePlayBtn();
    showUi();
  }

  /* ---------- time / seeking ---------- */
  function onTime() {
    if (!open_) return;
    if (video.currentTime && video.currentTime !== lastT) {
      lastT = video.currentTime;
      lastProgress = Date.now();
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
    if (pendingPos > 0) {
      var d = duration();
      var p = d && pendingPos > d - 5 ? 0 : pendingPos;
      try { video.currentTime = p; } catch (e) { /* ignore */ }
      pendingPos = 0;
    }
    if (speed !== 1) try { video.playbackRate = speed; } catch (e) { /* ignore */ }
    applySubs();
    onTime();
  }

  /* ---------- saving the spot ---------- */
  function save(finished) {
    if (!v || !open_) return;
    var d = duration(), pos = finished ? d : (seekTarget != null ? seekTarget : video.currentTime) || 0;
    if (pos < 5 && !finished) return;
    Store.pos(v.uuid, pos, d);
    if (isSeries()) {
      var c = Store.card(o.series);
      c.epUuid = v.uuid; c.epNum = v.epNum; c.season = v.season; c.pos = Math.floor(pos); c.dur = Math.floor(d);
      Store.history.save(c);
    } else {
      var f = Store.card(v);
      f.pos = Math.floor(pos); f.dur = Math.floor(d);
      Store.history.save(f);
    }
  }

  /* ---------- sources ---------- */
  function wantRes() { var q = Store.pref('quality'); return q === 'auto' ? 0 : +q; }

  // ordered list of { url, label, type }; key 'auto' or a resolution picks the start
  function makeSources(x, key) {
    var out = [], hls = x.hls, files = hls ? hls.files : [];
    var mp4 = (x.mp4 || []).slice();
    files.forEach(function (f) { if (f.mp4) mp4.push({ res: f.res, url: f.mp4 }); });
    mp4.sort(function (a, b) { return b.res - a.res; });
    function closest(list, res) {
      if (!list.length) return -1;
      if (!res) return 0;
      for (var i = 0; i < list.length; i++) if (list[i].res <= res) return i;
      return list.length - 1;
    }
    var res = key === 'auto' ? 0 : +key;
    if (NATIVE_HLS && hls) {
      if (!res && hls.master) out.push({ url: hls.master, label: 'auto', type: 'hls' });
      var s = closest(files, res || 1080);
      for (var i = Math.max(0, s); i < files.length; i++) if (files[i].url) out.push({ url: files[i].url, label: files[i].res, type: 'hls' });
    }
    var m = closest(mp4, res || 1080);
    for (var j = Math.max(0, m); j < mp4.length; j++) out.push({ url: mp4[j].url, label: mp4[j].res, type: 'mp4' });
    var seen = {};
    return out.filter(function (x2) { if (seen[x2.url]) return false; seen[x2.url] = true; return true; });
  }

  function qualities() {
    var list = [{ key: 'auto', label: 'ავტომატური' }], seen = {};
    var files = v.hls ? v.hls.files : [];
    files.concat(v.mp4 || []).forEach(function (f) {
      if (seen[f.res]) return;
      seen[f.res] = true;
      list.push({ key: String(f.res), label: f.res >= 2160 ? '4K' : f.res + 'p' });
    });
    list.sort(function (a, b) { return a.key === 'auto' ? -1 : b.key === 'auto' ? 1 : +b.key - +a.key; });
    return list;
  }

  function load(pos) {
    clearTimeout(loadTimer);
    var s = sources[srcIdx];
    if (!s) { busy(false); msg('ვიდეოს მისამართი ჯერ არ არის მზად — სცადეთ წამის შემდეგ.'); showUi(); return; }
    msg('');
    busy(true);
    pendingPos = pos || 0;
    playedOk = false;
    lastProgress = Date.now();
    var my = ++token;
    video.src = s.url;
    try { video.load(); } catch (e) { /* ignore */ }
    var p = video.play();
    if (p && p.catch) p.catch(function () {});
    loadTimer = setTimeout(function () {
      if (my === token && open_ && video.readyState < 2) onError();
    }, 25000);
  }

  function onError() {
    if (!open_) return;
    clearTimeout(loadTimer);
    var pos = video.currentTime || lastT || pendingPos || 0;
    // it was playing: the connection broke off, carry on from the same spot (a few times)
    if (playedOk && recover < 4) {
      recover++;
      App.toast('კავშირი შეწყდა, ვაგრძელებ…');
      return load(pos);
    }
    if (srcIdx + 1 < sources.length) {
      srcIdx++;
      App.toast('სხვა ხარისხით ვცდილობ…');
      return load(pos);
    }
    busy(false);
    var code = video.error ? video.error.code : 0;
    msg(code === 4 ? 'თქვენს ტელევიზორს არ აქვს ამ ვიდეოს ფორმატის მხარდაჭერა. სცადეთ სხვა ხარისხი.' :
      navigator.onLine === false ? 'ინტერნეტთან კავშირი არ არის' : 'ვიდეოს ჩატვირთვა ვერ მოხერხდა. სცადეთ თავიდან.');
    showUi();
  }

  // playing, but the picture has not moved for long: the stream hangs, reload it
  function watchStall() {
    if (!open_ || !playedOk || video.paused || seekTarget != null) { lastProgress = Date.now(); return; }
    if (Date.now() - lastProgress > 30000) { lastProgress = Date.now(); onError(); }
  }

  /* ---------- subtitles ---------- */
  function clearTracks() {
    U.$$('track', video).forEach(function (t) {
      try { URL.revokeObjectURL(t.src); } catch (e) { /* ignore */ }
      video.removeChild(t);
    });
  }
  // the subtitle file is fetched here and given to the video as a local blob (no CORS mode on the video itself)
  function addTracks(list, x) {
    clearTracks();
    tracks = [];
    list.slice(0, 3).forEach(function (c) {
      var r = new XMLHttpRequest();
      r.open('GET', c.url, true);
      r.timeout = 15000;
      r.onload = function () {
        if (v !== x || r.status !== 200 || !/WEBVTT/.test(r.responseText.slice(0, 20))) return;
        var t = document.createElement('track');
        t.kind = 'subtitles';
        t.label = c.label || c.lang;
        t.srclang = c.lang || 'ka';
        t.src = URL.createObjectURL(new Blob([r.responseText], { type: 'text/vtt' }));
        if (!tracks.length) t.default = true;
        video.appendChild(t);
        tracks.push(c);
        setTimeout(applySubs, 50);
        renderControls();
      };
      r.send();
    });
  }
  function applySubs() {
    try {
      for (var i = 0; i < video.textTracks.length; i++) video.textTracks[i].mode = subsOn && i === 0 ? 'showing' : 'hidden';
    } catch (e) { /* ignore */ }
  }
  function setSubs(on) { subsOn = on; Store.pref('subs', on); applySubs(); }

  /* ---------- start a video ---------- */
  function start(x, pos) {
    v = x;
    playedOk = false; recover = 0; lastT = 0; srcIdx = 0;
    hideNext();
    titleEl.textContent = isSeries() ? o.series.title : x.title;
    subEl.textContent = isSeries() ? 'სეზონი ' + (x.season || 1) + ' · სერია ' + x.epNum : [x.en, x.year].filter(Boolean).join(' · ');
    tracks = [];
    clearTracks();
    sources = makeSources(x, qualityKey);
    renderControls();
    load(pos);
    showUi();
    Api.captions(x.uuid).then(function (list) { if (v === x && list.length) addTracks(list, x); });
    clearInterval(viewTimer);
    var sent = false;
    viewTimer = setInterval(function () {
      if (!open_ || video.paused) return;
      if (!sent || Math.floor(video.currentTime) % 60 < 15) { sent = true; Api.view(x.uuid, video.currentTime); }
    }, 15000);
  }

  // o.video may be a light card (history, shelves): get the full video with its stream addresses first
  function withFull(x, then) {
    if (x.full && x.hls !== undefined) return then(x);
    busy(true);
    var my = ++token;
    Api.video(x.uuid).then(function (full) {
      if (my !== token || !open_) return;
      if (x.epNum) { full.epNum = x.epNum; full.season = x.season; }
      then(full);
    }).catch(function (e) {
      if (my !== token || !open_) return;
      busy(false);
      msg(Cards.errorText(e));
      showUi();
    });
  }

  function switchTo(ep, pos) {
    save(false);
    closePanel();
    hideNext();
    video.pause();
    withFull(ep, function (full) { start(full, pos); });
  }

  /* ---------- end: next episode ---------- */
  function onEnded() {
    if (!open_) return;
    save(true);
    var n = isSeries() ? neighbour(1) : null;
    if (n && Store.pref('autoNext')) return showNext(n);
    close();
  }

  function showNext(n) {
    var left = NEXT_WAIT;
    nextBox.innerHTML = '';
    nextBox.classList.remove('hidden');
    root.classList.remove('idle');
    var label = U.el('div', 'nl', '');
    nextBox.appendChild(U.el('img', '', null));
    U.$('img', nextBox).src = n.thumb;
    var txt = U.el('div', 'ntx');
    txt.appendChild(U.el('div', 'n1', 'შემდეგი სერია'));
    txt.appendChild(U.el('div', 'n2', U.esc('სეზონი ' + (n.season || 1) + ' · სერია ' + n.epNum)));
    txt.appendChild(label);
    var row = U.el('div', 'nbtns');
    var go = Cards.button('ჩართე ახლა', 'primary', function () { switchTo(n, 0); }, 'play');
    var stop = Cards.button('გაუქმება', '', function () { hideNext(); close(); }, 'close');
    row.appendChild(go); row.appendChild(stop);
    txt.appendChild(row);
    nextBox.appendChild(txt);
    Nav.focus(go, { noScroll: true });
    function tick() {
      label.textContent = 'ჩაირთვება ' + left + ' წამში';
      if (left-- <= 0) return switchTo(n, 0);
      nextTimer = setTimeout(tick, 1000);
    }
    tick();
  }
  function hideNext() {
    clearTimeout(nextTimer);
    if (nextBox) { nextBox.classList.add('hidden'); nextBox.innerHTML = ''; }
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
    panel = U.el('div', 'ppanel sy' + (cls ? ' ' + cls : ''));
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
    list.forEach(function (x) {
      box.appendChild(Cards.act(U.el('div', 'opt f' + (x.on ? ' on' : ''), U.esc(x.label)), function () { onPick(x); }));
    });
    g.appendChild(box);
    p.appendChild(g);
  }

  function openSettings() {
    var p = panelBase('ფილმის პარამეტრები');
    var qs = qualities();
    if (qs.length > 1) {
      optGroup(p, 'ხარისხი', qs.map(function (q) { return { label: q.label, on: q.key === qualityKey, key: q.key }; }), function (x) {
        var pos = video.currentTime;
        closePanel();
        if (x.key === qualityKey) return;
        qualityKey = x.key;
        sources = makeSources(v, qualityKey);
        srcIdx = 0;
        load(pos);
      });
    }
    if (tracks.length) {
      optGroup(p, 'სუბტიტრები', [{ label: 'გამორთული', on: !subsOn, v: false }, { label: tracks[0].label || 'ჩართული', on: subsOn, v: true }], function (x) {
        setSubs(x.v); closePanel(); renderControls();
      });
    }
    optGroup(p, 'ჩართვის სიჩქარე', SPEEDS.map(function (s) { return { label: s === 1 ? 'ნორმალური' : s + 'x', on: s === speed, s: s }; }), function (x) {
      speed = x.s;
      try { video.playbackRate = speed; } catch (e) { /* ignore */ }
      closePanel();
    });
    Nav.push(p, { focus: p.querySelector('.opt.on') || p.querySelector('.opt'), onKey: panelKey });
  }

  function openEpisodes() {
    var p = panelBase(o.series.title, 'eps');
    var seasons = o.seasons, sIdx = 0;
    seasons.forEach(function (s, i) { if (s.episodes.some(function (e) { return e.uuid === v.uuid; })) sIdx = i; });
    var chipsBox = U.el('div', 'opts');
    chipsBox.setAttribute('data-block', '');
    var list = U.el('div', '');
    function renderList() {
      chipsBox.innerHTML = '';
      if (seasons.length > 1) seasons.forEach(function (s, i) {
        chipsBox.appendChild(Cards.act(U.el('div', 'opt f' + (i === sIdx ? ' on' : ''), 'სეზონი ' + s.number), function () { sIdx = i; renderList(); Nav.focus(chipsBox.children[i]); }));
      });
      list.innerHTML = '';
      seasons[sIdx].episodes.forEach(function (ep) {
        var pp = Store.pos(ep.uuid);
        var r = Cards.act(U.el('div', 'eprow f' + (ep.uuid === v.uuid ? ' on' : ''),
          '<div class="ei"><img src="' + U.esc(ep.thumb) + '" alt="" onerror="this.style.visibility=\'hidden\'">' +
          (pp && pp.d ? '<div class="prog"><i style="width:' + Math.round(U.clamp(pp.p / pp.d, 0, 1) * 100) + '%"></i></div>' : '') + '</div>' +
          '<div><div class="e1">სერია ' + ep.epNum + '</div><div class="e2">' + U.esc(Cards.dur(ep.duration)) + '</div></div>'), function () {
          if (ep.uuid === v.uuid) return closePanel();
          switchTo(ep, 0);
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
    if (k === K.BACK || k === K.ESC || k === K.BACKSPACE || k === K.STOP) {
      if (!nextBox.classList.contains('hidden')) { hideNext(); close(); return true; }
      if (uiVisible() && !video.paused && k !== K.STOP) { root.classList.add('idle'); return true; }
      close();
      return true;
    }
    if (!nextBox.classList.contains('hidden')) return false;
    if (k === K.PLAY) { if (video.paused) togglePlay(); return true; }
    if (k === K.PAUSE) { if (!video.paused) togglePlay(); return true; }
    if (k === K.PLAYPAUSE) { togglePlay(); return true; }
    if (k === K.FF) { seekBy(30); return true; }
    if (k === K.RW) { seekBy(-30); return true; }
    if (k === K.CH_UP && isSeries()) { var n = neighbour(1); if (n) switchTo(n, 0); return true; }
    if (k === K.CH_DOWN && isSeries()) { var pr = neighbour(-1); if (pr) switchTo(pr, 0); return true; }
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
  // opts: { video, position, series?, seasons? }
  function open(opts) {
    if (!root) build();
    o = opts;
    open_ = true;
    speed = 1;
    subsOn = !!Store.pref('subs');
    qualityKey = wantRes() ? String(wantRes()) : 'auto';
    closePanel();
    msg('');
    root.classList.remove('hidden', 'idle');
    document.body.classList.add('playing');
    Nav.push(root, { onKey: onKey, focus: false });
    ctl.innerHTML = '';
    titleEl.textContent = opts.series ? opts.series.title : opts.video.title || '';
    subEl.textContent = '';
    clearInterval(saveTimer);
    saveTimer = setInterval(function () { if (!video.paused) save(false); }, 5000);
    clearInterval(stallTimer);
    stallTimer = setInterval(watchStall, 5000);
    withFull(opts.video, function (full) { start(full, opts.position || 0); });
  }

  function close() {
    if (!open_) return;
    save(false);
    open_ = false;
    clearInterval(saveTimer); clearInterval(viewTimer); clearInterval(stallTimer);
    clearTimeout(idleTimer); clearTimeout(loadTimer); clearTimeout(seekTimer);
    hideNext();
    closePanel();
    seekTarget = null;
    token++;
    try { video.pause(); } catch (e) { /* ignore */ }
    clearTracks();
    video.removeAttribute('src');
    try { video.load(); } catch (e) { /* ignore */ }
    busy(false);
    root.classList.add('hidden');
    document.body.classList.remove('playing');
    Nav.pop(root);
    App.refresh();
  }

  return { open: open, close: close, isOpen: function () { return open_; } };
})();
