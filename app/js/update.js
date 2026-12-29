/* App updates from https://ontv.ge (GitHub when the site does not answer): checks version.json at start and every few hours; a newer version is offered
   on screen and, when accepted, downloaded and started (js/boot.js runs it from then on). */
(function () {
  'use strict';

  var FIRST = 8000, EVERY = 3 * 3600000;
  var declined = {};     // versions answered "No" in this session
  var busy = false, timer = null;

  function boot() { return window.Boot || { native: { v: '', h: '' }, newer: function () { return false; } }; }

  function fetchText(url) {
    return Net.text(url + '?t=' + Date.now(), { timeout: 60000 });
  }

  /* a small repo file as it is right now: raw.githubusercontent serves pushed changes up to ~5 min late,
     the GitHub API at once (60 requests an hour per address, plenty for a few checks); raw is the fallback */
  var API = 'https://api.github.com/repos/simonishvilii/ekrani-iptv/contents/';
  var RAW = 'https://raw.githubusercontent.com/simonishvilii/ekrani-iptv/main/';
  function fresh(path) {
    return Net.text(API + path + '?ref=main&t=' + Date.now(), { timeout: 30000 }).then(function (t) {
      var r = JSON.parse(t);
      if (!r || r.encoding !== 'base64' || !r.content) throw new Error('api');
      return U.b64(r.content.replace(/\s+/g, ''));
    })['catch'](function (e) {
      console.warn('GitHub API failed, using raw', path, e);
      return Net.text(RAW + path + '?t=' + Date.now(), { timeout: 30000 });
    });
  }

  /* what is the newest version: { …the json file…, base: where its files are } */
  var SITE = 'https://ontv.ge/';
  function manifest(name, repoPath) {
    return Net.text(SITE + 'api/app/' + name + '?t=' + Date.now(), { timeout: 20000 }).then(function (t) {
      var r = JSON.parse(t);
      if (!r || !(r.version || r.code)) throw new Error('site');
      r.base = SITE + 'app/';
      return r;
    })['catch'](function (e) {
      console.warn('no answer from the site, using GitHub', name, e);
      return fresh(repoPath).then(function (t) {
        var r = JSON.parse(t);
        if (r) r.base = RAW + 'ota/';
        return r;
      });
    });
  }

  /* the app is in a state where a question may pop up */
  function quiet() { return !Modal.isOpen() && !(window.YtPlayer && YtPlayer.isOpen()); }

  function later(ms) { clearTimeout(timer); timer = setTimeout(check, ms); }

  /* ---------- Android: the app itself (APK) ---------- */
  var AND = window.EkraniAndroid || null;
  /* a newer APK than this one, or null */
  function apkCheck() {
    if (!AND) return Promise.resolve(null);
    return manifest('android.json', 'apk/android.json').then(function (a) {
      return a && a.code > AND.code && a.apk ? a : null;
    })['catch'](function (e) { console.warn('apk check failed', e); return null; });
  }

  function offerApk(a, manual) {
    if (declined['apk' + a.code] && !manual) { later(EVERY); return; }
    Modal.confirm(I18n.t('upd_apk_q').replace('{v}', a.name), I18n.t('upd_yes'), I18n.t('upd_no')).then(function (yes) {
      if (!yes) { declined['apk' + a.code] = true; later(EVERY); return; }
      installApk(a);
    });
  }

  function installApk(a) {
    var bz = Modal.busy(I18n.t('upd_loading'));
    function done(alertText) {
      window.removeEventListener('ekapk', on);
      bz.close();
      if (alertText) Modal.alert(I18n.t('upd_title'), U.esc(alertText));
      later(EVERY);
    }
    function on(ev) {
      var o = ev.detail || {};
      switch (o.st) {
        case 'progress': bz.text(I18n.t('upd_loading') + ' ' + Math.round((o.p || 0) * 100) + '%'); break;
        case 'perm': done(I18n.t('upd_apk_perm')); break;
        case 'old': done(I18n.t('upd_apk_old')); break;
        case 'install': done(); U.toast(I18n.t('upd_apk_install'), 5000); break;
        case 'error': done(I18n.t('upd_failed') + (o.msg ? ': ' + o.msg : '')); break;
      }
    }
    window.addEventListener('ekapk', on);
    AND.installApk(a.apk);
  }

  /* manual: from Settings — always answers, also "you have the latest" */
  function check(manual) {
    if (busy) return;
    busy = true;
    if (manual === true) U.toast(I18n.t('upd_checking'));
    apkCheck().then(function (a) {
      if (!a) return checkOta(manual);
      busy = false;
      if (!quiet()) { later(60000); return; }
      offerApk(a, manual === true);
    });
  }

  function checkOta(manual) {
    manifest('version.json', 'ota/version.json').then(function (r) {
      busy = false;
      if (!r || !r.version || !boot().newer(r.version, App.version) || (declined[r.version] && manual !== true)) {
        if (manual === true) U.toast(I18n.t('upd_latest') + ' (' + App.version + ')', 3000);
        later(EVERY);
        return;
      }
      if (!quiet()) { later(60000); return; }   // a dialog is open: ask a little later
      offer(r, manual === true);
    })['catch'](function (e) {
      busy = false;
      console.warn('update check failed', e);
      if (manual === true) U.toast(I18n.t('upd_failed'), 3000);
      later(EVERY);
    });
  }

  function offer(r, manual) {
    var b = boot();
    // parts the update cannot change (TV service, icons, fonts…) differ: only a new install from the PC helps
    if (!b.native.h || r.native !== b.native.h) {
      // Android: it comes with the next APK (checked first, see check)
      if (AND) {
        if (manual) U.toast(I18n.t('upd_latest') + ' (' + App.version + ')', 3000);
        later(EVERY);
        return;
      }
      var seen = Store.get('updNative');
      if (seen !== r.version || manual) {
        Store.set('updNative', r.version);
        Modal.alert(I18n.t('upd_title'), U.esc(I18n.t('upd_native').replace('{v}', r.version)));
      }
      later(EVERY);
      return;
    }
    Modal.confirm(I18n.t('upd_q').replace('{v}', r.version), I18n.t('upd_yes'), I18n.t('upd_no')).then(function (yes) {
      if (!yes) { declined[r.version] = true; later(EVERY); return; }
      install(r);
    });
  }

  function install(r) {
    var bz = Modal.busy(I18n.t('upd_loading'));
    Promise.all([fetchText(r.base + (r.js || 'app.js')), fetchText(r.base + (r.css || 'app.css'))]).then(function (f) {
      var js = f[0], css = f[1];
      // whole files of this very version, or nothing
      if (!js || !css || (r.jsLen && js.length !== r.jsLen) || (r.cssLen && css.length !== r.cssLen) || js.indexOf(r.version) < 0) {
        throw new Error(I18n.t('upd_bad'));
      }
      if (!boot().install(r.version, r.native, js, css)) throw new Error(I18n.t('upd_space'));
      bz.close();
      U.toast(I18n.t('upd_done'), 3000);
      setTimeout(function () {
        try { Player.stop(); } catch (e) { /* ignore */ }
        location.reload();
      }, 1200);
    })['catch'](function (e) {
      bz.close();
      Modal.alert(I18n.t('upd_title'), U.esc(I18n.t('upd_failed') + (e && e.message ? ': ' + e.message : '')));
      later(EVERY);
    });
  }

  window.Update = {
    start: function () { later(FIRST); },
    check: check,
    /* version shown in Settings */
    label: function () {
      var b = boot();
      return App.version + (b.ota ? ' (' + I18n.t('upd_ota') + ')' : '') + (AND ? ' · Android ' + AND.name : '');
    }
  };
})();
