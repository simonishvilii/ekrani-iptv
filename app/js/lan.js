/* Phone setup: the TV service serves a small form in the home network; the TV shows its address
   as a QR code and polls for what the phone sends. Plain HTTP inside the LAN, guarded by a 4-digit code. */
(function () {
  'use strict';

  var poll = null, dlg = null;

  function texts() {
    return {
      title: I18n.t('lan_page_title'), type: I18n.t('pl_type'), m3u: I18n.t('m3u_url'), xtream: I18n.t('xtream'),
      name: I18n.t('pl_name'), url: I18n.t('pl_url'), server: I18n.t('pl_server'), user: I18n.t('pl_user'), pass: I18n.t('pl_pass'),
      epg: I18n.t('pl_epg'), epgHint: I18n.t('epg_sources_hint'), codeHint: I18n.t('lan_code_hint'), send: I18n.t('lan_send'),
      sent: I18n.t('lan_sent'), badCode: I18n.t('lan_bad_code'),
      ytTitle: I18n.t('lan_yt_title'), ytKey: I18n.t('lan_yt_key'), ytChannels: I18n.t('lan_yt_channels')
    };
  }

  /* the QR library (~57 KB) is only needed here: load it on first use, not at every start */
  var qrLib = null;
  function loadQr() {
    if (window.qrcode) return Promise.resolve();
    if (!qrLib) {
      qrLib = new Promise(function (resolve, reject) {
        var s = document.createElement('script');
        s.src = 'js/lib/qrcode.js';
        s.onload = function () { resolve(); };
        s.onerror = function () { qrLib = null; reject(new Error('qrcode.js')); };
        document.head.appendChild(s);
      });
    }
    return qrLib;
  }

  function qrSvg(text) {
    var q = qrcode(0, 'M');
    q.addData(text);
    q.make();
    return q.createSvgTag({ cellSize: 6, margin: 0, scalable: true });
  }

  function stop() {
    clearInterval(poll); poll = null;
    Net.luna('lanStop', {})['catch'](function () {});
  }

  function available() { return !!window.PalmServiceBridge; }

  /*
   * Shows the QR dialog and waits for the phone.
   * opts: { title, intro (html above the QR), buttons: [{v,l,primary}], mode: 'yt' for the YouTube key/channels form }.
   * Resolves with { item } when the phone sent a playlist, with a button's v when one was pressed,
   * null on Back, or 'fail' when the page could not be started (no network / not on the TV).
   */
  function session(opts) {
    opts = opts || {};
    if (!available()) return Promise.resolve('fail');
    var code = String(1000 + Math.floor(Math.random() * 9000));
    var start = { code: code, texts: Object.assign(texts(), opts.texts), mode: opts.mode || 'playlist' };
    return Promise.all([Net.luna('lanStart', start), loadQr()]).then(function (res) {
      var r = res[0];
      if (!r.ip) throw new Error('no network');
      var url = 'http://' + r.ip + ':' + r.port + '/';
      var html = (opts.intro || '') + '<div class="lan-box"><div class="lan-qr">' + qrSvg(url) + '</div><div class="lan-text">' + U.esc(I18n.t('lan_scan')) +
        '<div class="lan-url">' + U.esc(url) + '</div><div class="lan-code">' + U.esc(I18n.t('lan_code')) + ':<b>' + code + '</b></div></div></div>';
      return new Promise(function (resolve) {
        var done = false;
        function finish(v) { if (done) return; done = true; dlg = null; stop(); resolve(v); }
        Modal.buttons(opts.title || I18n.t('lan_setup'), html, opts.buttons || [{ v: 'close', l: I18n.t('close'), primary: true }]).then(finish);
        dlg = Modal.top();
        clearInterval(poll);
        poll = setInterval(function () {
          Net.luna('lanPoll', {}).then(function (res) {
            var it = res.items && res.items[0];
            if (!it || done) return;
            if (dlg) { dlg.close(); dlg = null; }
            U.toast(I18n.t(opts.toast || 'lan_received'));
            finish({ item: it.type === 'yt' ? { type: 'yt', key: it.key, channels: it.channels }
              : { type: it.type, name: it.name, url: it.url, server: it.server, user: it.user, pass: it.pass, epg: it.epg } });
          })['catch'](function () { /* service restarted: ask again next tick */ Net.luna('lanStart', start)['catch'](function () {}); });
        }, 2000);
      });
    })['catch'](function (e) {
      U.toast(I18n.t('lan_failed') + (e && e.message ? ': ' + e.message : ''), 5000);
      return 'fail';
    });
  }

  /* Backup / restore through the 'yt' form of the phone page (its texts come from here, so the service needs no
     change): the backup text is the answer the phone gets once the code from the TV is right. */
  function save() {
    return Store.exportData(Data.identities).then(function (r) {
      if (!r.text) return Modal.alert(I18n.t('bak_save'), U.esc(I18n.t('bak_too_big')));
      return session({
        mode: 'yt', title: I18n.t('bak_save'), toast: 'bak_saved',
        intro: '<div class="lan-intro">' + U.esc(I18n.t('bak_save_intro') + (r.noOrder ? ' ' + I18n.t('bak_no_order') : '')) + '</div>',
        texts: { ytTitle: 'OnTV — ' + I18n.t('bak_save'), ytKey: I18n.t('bak_empty'), ytChannels: I18n.t('bak_empty'), send: I18n.t('bak_get'),
          sent: I18n.t('bak_copy') + ' ' + r.text.replace(/(.{32})/g, '$1 ') }
      });
    });
  }

  function restore() {
    return session({
      mode: 'yt', title: I18n.t('bak_restore'), intro: '<div class="lan-intro">' + U.esc(I18n.t('bak_restore_intro')) + '</div>',
      texts: { ytTitle: 'OnTV — ' + I18n.t('bak_restore'), ytKey: I18n.t('bak_empty'), ytChannels: I18n.t('bak_paste') }
    }).then(function (r) {
      if (!r || !r.item) return;
      var d = Store.readBackup(r.item.channels);
      if (!d) return Modal.alert(I18n.t('bak_restore'), U.esc(I18n.t('bak_bad')));
      return Modal.confirm(I18n.t('bak_replace') + '\n' + d.pl.map(function (o) { return o.p.name || 'M3U'; }).join(', ')).then(function (y) {
        if (!y) return;
        Player.stop();
        Store.importData(d);
        Modal.busy(I18n.t('loading'));
        return new Promise(function () { setTimeout(function () { location.reload(); }, 800); });   // the old caches are being removed
      });
    });
  }

  /* the backup holds the playlist password and the PIN: with a PIN set, it is asked first */
  function guarded(f) {
    if (!available()) { U.toast(I18n.t('lan_tv_only')); return Promise.resolve(); }
    return (Store.get('pin') ? App.askPin() : Promise.resolve(true)).then(function (ok) { return ok ? f() : null; });
  }

  var Lan = {
    restore: function () { return guarded(restore); },
    backup: function () {
      return Modal.menu(I18n.t('bak_title'), [
        { label: I18n.t('bak_save'), icon: 'archive', value: 'save' }, { label: I18n.t('bak_restore'), icon: 'rewind', value: 'restore' }
      ]).then(function (v) { return v === 'save' ? guarded(save) : v === 'restore' ? guarded(restore) : null; });
    },
    available: available,
    session: session,
    /* from Settings: on success open the normal playlist form, prefilled, to check it on the TV before saving */
    open: function () {
      if (!available()) { U.toast(I18n.t('lan_tv_only')); return; }
      session().then(function (r) { if (r && r.item) App.editPlaylist(r.item); });
    },
    stop: stop
  };

  window.Lan = Lan;
  window.Lan.qr = function (text) { return loadQr().then(function () { return qrSvg(text); }); };
})();

/* The subscriber's account on the OnTV site. The TV shows a code, the subscriber confirms it on the site, and from
   then on the site says whether this TV may watch and which playlist it uses. The address of that playlist is shown
   nowhere in the app. With SITE empty all of this is off and the app works as before. */
(function () {
  'use strict';

  var SITE = 'https://ontv.ge';        // no slash at the end; empty = no accounts
  var KEY = 'ekrani.account';
  var EVERY = 5 * 60000;               // how often the site is asked while the app is open
  var SOON = 30000;                    // … while it does not let this TV watch: a payment is noticed quickly
  var GRACE = 3 * 86400000;            // the site cannot be reached: watching goes on this long, never past `until`

  // development only (npm run dev): try it against a local copy of the site
  if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) { try { SITE = localStorage.getItem('ekrani.site') || SITE; } catch (e) { /* ignore */ } }

  var acc = {}, asking = null, screen = null;
  try { acc = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { acc = {}; }
  function keep() { try { localStorage.setItem(KEY, JSON.stringify(acc)); } catch (e) { console.warn(e); } }

  function uuid() {
    var b = new Uint8Array(16), s = '';
    crypto.getRandomValues(b);
    for (var i = 0; i < 16; i++) s += (b[i] + 256).toString(16).slice(1);
    return s;
  }

  function info() {
    var ua = navigator.userAgent, m = /Android[^;)]*;\s*([^;)]+?)(\s+Build|[;)])/.exec(ua);
    var android = !!window.EkraniAndroid;
    return { platform: android ? 'android' : window.PalmServiceBridge ? 'webos' : 'web', model: android ? (m ? m[1].slice(0, 80) : 'Android TV') : 'LG webOS', app_version: App.version };
  }

  function post(path, body) {
    return new Promise(function (resolve, reject) {
      var x = new XMLHttpRequest();
      x.open('POST', SITE + '/api/tv/' + path, true);
      x.timeout = 15000;
      x.setRequestHeader('Content-Type', 'application/json');
      x.setRequestHeader('Accept', 'application/json');
      if (acc.token) x.setRequestHeader('Authorization', 'Bearer ' + acc.token);
      function fail(st) { var e = new Error('site'); e.status = st; reject(e); }
      x.onload = function () {
        if (x.status !== 200) { fail(x.status); return; }
        try { resolve(JSON.parse(x.responseText)); } catch (e) { fail(0); }
      };
      x.onerror = x.ontimeout = function () { fail(0); };
      x.send(JSON.stringify(body || {}));
    });
  }

  function register() {
    acc = {};
    return post('register', Object.assign({ uid: uuid() }, info())).then(function (r) { acc.token = r.token; keep(); return r; });
  }

  /* asks the site; resolves with its answer. One question at a time. */
  function ask() {
    if (asking) return asking;
    asking = (acc.token ? post('state', info())['catch'](function (e) {
      if (e.status === 401) return register();      // the TV was removed in the admin panel
      throw e;
    }) : register()).then(function (r) {
      acc.state = r.state; acc.until = r.until || 0; acc.seen = Date.now(); acc.name = r.account || '';
      acc.message = r.message || null;
      keep();
      return r;
    });
    function end() { asking = null; }
    asking.then(end, end);
    return asking;
  }

  function mine() { return Store.playlist(Store.ACC_ID); }

  /* takes over the site's answer; resolves nothing, returns 'on' | 'changed' | 'off' */
  function apply(r) {
    var p = mine();
    if (!r.playlist) {
      // still this subscriber's TV: the channel list stays, playing asks for a package
      if (p) { if (/^(unpaired|pending|rejected|new)$/.test(r.state)) Store.dropAccount(); else if (!p.off) Store.lockAccount(); }
      return 'off';
    }
    if (p && p.url === r.playlist.url && (p.epg || '') === (r.playlist.epg || '')) return 'on';
    Store.savePlaylist({ id: Store.ACC_ID, type: 'm3u', name: 'OnTV', url: r.playlist.url, epg: r.playlist.epg || '', managed: true });
    if (!p) Store.setActive(Store.ACC_ID);
    return 'changed';
  }

  function locked() { var p = Store.active(); return !!(p && p.managed && p.off); }

  /* a channel was chosen that may not be played */
  function refuse() {
    if (Modal.isOpen()) return;
    Modal.alert('OnTV', U.esc(text()));
    check();                             // perhaps it is paid by now
  }

  function stale() { return (acc.until && Date.now() > acc.until) || Date.now() - (acc.seen || 0) > GRACE; }

  function text() {
    var m = acc.message;
    return (m && (m[Store.get('lang')] || m.en)) || I18n.t('acc_offline');
  }

  /* the right to watch ended while the app is open */
  function cut(watching) {
    if (!watching) return;               // one of the user's own playlists is on: only the entry disappears
    var playing = !!Player.current();
    Player.stop();
    if (!locked()) { Modal.closeAll(); show(); return; }
    if (window.YtPlayer && YtPlayer.isOpen()) return;   // a YouTube video goes on; channels are refused anyway
    App.reload(false).then(function () { if (playing && locked()) refuse(); });
  }

  function check() {
    if (!SITE || !acc.token || screen || document.hidden) return;
    var pl = Store.active(), had = !!mine() && !mine().off, watching = !!pl && pl.id === Store.ACC_ID;
    ask().then(function (r) {
      if (screen) return;
      var res = apply(r);
      if (res === 'off' && (had || (watching && !mine()))) cut(watching);
      else if (res === 'changed' && (watching || !pl)) App.reload(true);
    }, function () {
      if (had && stale()) { acc.message = null; keep(); Store.lockAccount(); cut(watching); }
    });
  }

  /* the account screen: QR code while the TV is not linked, otherwise what the site says. Goes on by itself. */
  function show() {
    if (screen) return;
    var me = screen = { t: null };
    var busy = Modal.busy(I18n.t('loading'));
    function over() { clearTimeout(me.t); if (screen === me) screen = null; }
    function step() { return ask().then(function (r) { return { r: r }; }, function () { return { r: null }; }); }
    function draw(a) {
      if (screen !== me) return;
      busy.close();
      var r = a.r;
      if (r && r.playlist) {
        var res = apply(r), own = Store.active();
        over();
        if (res === 'changed' || !own || !Data.state.loaded) { Store.setActive(Store.ACC_ID); App.reload(true); return; }
        linked();
        return;
      }
      if (r) apply(r); else if (mine() && !mine().off && stale()) { acc.message = null; keep(); Store.lockAccount(); }
      if (locked() && !(Data.state.loaded && Data.state.pl && Data.state.pl.id === Store.ACC_ID)) { over(); App.reload(false); return; }   // at start-up: the list
      var un = r && r.state === 'unpaired';
      (un ? Lan.qr(r.url)['catch'](function () { return ''; }) : Promise.resolve('')).then(function (svg) {
        if (screen !== me) return;
        var html = un
          ? '<div class="lan-box"><div class="lan-qr">' + svg + '</div><div class="lan-text">' + U.esc(I18n.t('acc_scan')) +
            '<div class="lan-url">' + U.esc(r.url.replace(/^https?:\/\//, '')) + '</div><div class="lan-code">' + U.esc(I18n.t('lan_code')) + ':<b>' + U.esc(r.code) + '</b></div></div></div>'
          : U.esc(r ? text() : I18n.t('acc_offline'));
        var btns = un ? [] : [{ v: 'again', l: I18n.t('acc_again'), primary: true }];
        if (r && !un && r.state !== 'rejected') btns.push({ v: 'out', l: I18n.t('acc_out') });
        Modal.buttons(un ? I18n.t('acc_link') : 'OnTV', html, btns).then(function (v) {
          if (screen !== me) return;
          clearTimeout(me.t);
          if (v === 'again') { busy = Modal.busy(I18n.t('loading')); step().then(draw); return; }
          over();
          if (v === 'out') { signOut(); return; }
          // Back: Settings also has "add a playlist"
          if (!Store.active()) App.show('settings');
          else if (!Data.state.loaded || !Data.state.pl || Data.state.pl.id !== Store.active().id) App.reload(false);
        });
        var d = Modal.top();
        (function wait() {
          me.t = setTimeout(function () {
            if (!d.root.parentNode) { over(); return; }          // closed from elsewhere
            step().then(function (b) {
              if (screen !== me || !d.root.parentNode) return;
              if (!b.r || (r && b.r.state === r.state && b.r.code === r.code)) { wait(); return; }
              d.close();
              draw(b);
            });
          }, un ? 5000 : 30000);
        })();
      });
    }
    step().then(draw);
  }

  function status() {
    if (!acc.token || !acc.state || acc.state === 'unpaired') return I18n.t('acc_none');
    return (acc.name || '') + (acc.until ? ' • ' + I18n.t('expires') + ': ' + U.dateTime(acc.until) : '');
  }

  function linked() {
    Modal.buttons('OnTV', U.esc(status()), [{ v: 'ok', l: I18n.t('ok'), primary: true }, { v: 'out', l: I18n.t('acc_out') }]).then(function (v) { if (v === 'out') signOut(); });
  }

  function signOut() {
    Modal.confirm(I18n.t('acc_out_q')).then(function (y) {
      if (!y) { if (!Store.active()) show(); return; }
      post('unlink').then(function () {
        Player.stop();
        acc.state = 'unpaired'; acc.until = 0; acc.message = null; keep();
        Store.dropAccount();
        App.reload(false);
      }, function () { U.toast(I18n.t('acc_offline')); if (!Store.active()) show(); });
    });
  }

  window.Account = {
    on: function () { return !!SITE; },
    show: show,
    status: status,
    /* before the first playlist is loaded: may the account's playlist be used without asking the site first? */
    ready: function () { return !mine() || mine().off || !stale(); },
    /* the active playlist is the account's and may not be played now */
    locked: locked,
    refuse: refuse,
    start: function () {
      if (!SITE) return;
      setTimeout(check, 4000);
      setInterval(check, EVERY);
      // the minute the paid time ends
      setInterval(function () { if (mine() && (mine().off || (acc.until && Date.now() > acc.until))) check(); }, SOON);
      document.addEventListener('visibilitychange', function () { if (!document.hidden) setTimeout(check, 3000); });
    }
  };
})();
