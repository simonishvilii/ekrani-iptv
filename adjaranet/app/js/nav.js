/*
 * Remote-control focus: every focusable element has the class "f".
 * Arrows move to the nearest "f" in that direction inside the top layer (geometry based).
 * A container with data-mem remembers its last focused child and gives focus back to it
 * when entered from outside (rows, the side menu, tab bars).
 * Scroll containers: class "sx" (horizontal) / "sy" (vertical) follow the focus.
 */
var Nav = (function () {
  'use strict';

  var layers = [];      // [{ root, onKey, onBack, last }]
  var cur = null;

  function top() { return layers[layers.length - 1]; }

  function visible(e) {
    if (!e.offsetParent && getComputedStyle(e).position !== 'fixed') return false;
    var r = e.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  }

  function candidates(root) {
    var all = root.querySelectorAll('.f'), out = [];
    for (var i = 0; i < all.length; i++) {
      var e = all[i];
      if (e.classList.contains('off') || e.disabled) continue;
      if (visible(e)) out.push(e);
    }
    return out;
  }

  function memOf(e, root) {
    var p = e.parentNode;
    while (p && p !== root && p.nodeType === 1) {
      if (p.hasAttribute && p.hasAttribute('data-mem')) return p;
      p = p.parentNode;
    }
    return null;
  }

  /*
   * Scrolling works in content coordinates against the last target we set (not the live
   * position): with smooth scrolling, quick key presses would otherwise add up wrongly.
   */
  function scrollAxis(p, prop, target) {
    var max = prop === 'scrollTop' ? p.scrollHeight - p.clientHeight : p.scrollWidth - p.clientWidth;
    target = Math.max(0, Math.min(max, Math.round(target)));
    var key = prop === 'scrollTop' ? '__ty' : '__tx';
    p[key] = target;
    clearTimeout(p[key + 't']);
    p[key + 't'] = setTimeout(function () { p[key] = null; }, 600);
    p[prop] = target;
  }
  function viewStart(p, prop) {
    var t = prop === 'scrollTop' ? p.__ty : p.__tx;
    return t != null ? t : p[prop];
  }

  function scrollIntoView(e) {
    var p = e.parentNode;
    while (p && p.nodeType === 1) {
      if (p.classList.contains('sx')) {
        var pr = p.getBoundingClientRect(), r = e.getBoundingClientRect();
        var pad = +(p.getAttribute('data-pad') || 48);
        var left = r.left - pr.left + p.scrollLeft, right = r.right - pr.left + p.scrollLeft;
        var vx = viewStart(p, 'scrollLeft'), w = p.clientWidth;
        if (left < vx + pad) scrollAxis(p, 'scrollLeft', left - pad);
        else if (right > vx + w - pad) scrollAxis(p, 'scrollLeft', right - w + pad);
      } else if (p.classList.contains('sy')) {
        var block = e.closest('[data-block]') || e;
        if (!p.contains(block) || block === p) block = e;
        var qr = p.getBoundingClientRect(), b = block.getBoundingClientRect(), er = e.getBoundingClientRect();
        var top = +(p.getAttribute('data-top') || 40), bot = +(p.getAttribute('data-bottom') || 40);
        var h = p.clientHeight, vy = viewStart(p, 'scrollTop'), off = p.scrollTop - qr.top;
        var bt = b.top + off, bb = b.bottom + off, et = er.top + off, eb = er.bottom + off;
        if (block.hasAttribute('data-top-snap')) scrollAxis(p, 'scrollTop', 0);
        // data-snap: the focused block always sits at the top of the list
        else if (p.hasAttribute('data-snap')) scrollAxis(p, 'scrollTop', bt - top);
        else if (bb - bt > h - top - bot) {
          // a block taller than the view: keep the element itself in view
          if (et < vy + top) scrollAxis(p, 'scrollTop', et - top);
          else if (eb > vy + h - bot) scrollAxis(p, 'scrollTop', eb - h + bot);
        } else if (bt < vy + top) scrollAxis(p, 'scrollTop', bt - top);
        else if (bb > vy + h - bot) scrollAxis(p, 'scrollTop', bb - h + bot);
      }
      p = p.parentNode;
    }
  }

  function focus(e, opts) {
    if (!e) return;
    var L = top();
    if (cur && cur !== e) {
      cur.classList.remove('focus');
      cur.dispatchEvent(new CustomEvent('nav:blur'));
    }
    cur = e;
    e.classList.add('focus');
    if (L) L.last = e;
    var m = L ? memOf(e, L.root) : null;
    while (m) { m.__last = e; m = L ? memOf(m, L.root) : null; }
    if (!opts || !opts.noScroll) scrollIntoView(e);
    e.dispatchEvent(new CustomEvent('nav:focus'));
    document.dispatchEvent(new CustomEvent('nav:change', { detail: e }));
  }

  function rect(e) { return e.getBoundingClientRect(); }

  function move(dir) {
    var L = top();
    if (!L) return false;
    if (!cur || !L.root.contains(cur) || !visible(cur)) { first(); return true; }
    var a = rect(cur), list = candidates(L.root), best = null, bestScore = Infinity;
    // up / down: only the nearest line of elements counts (a short row is never skipped)
    if (dir === 'up' || dir === 'down') {
      var minMain = Infinity, ac = (a.top + a.bottom) / 2;
      // the side menu and the screen are separate groups: lines are looked for in our own group
      var grp = cur.closest('[data-group]');
      var same = list.filter(function (c) { return c.closest('[data-group]') === grp; });
      if (same.length > 1) list = same;
      for (var j = 0; j < list.length; j++) {
        var q = rect(list[j]), qc = (q.top + q.bottom) / 2;
        if (list[j] === cur) continue;
        if (dir === 'down' ? (q.top >= a.bottom - 2 || qc > ac + 2) && qc > ac : (q.bottom <= a.top + 2 || qc < ac - 2) && qc < ac) {
          var mm = dir === 'down' ? Math.max(0, q.top - a.bottom) : Math.max(0, a.top - q.bottom);
          if (mm < minMain) minMain = mm;
        }
      }
      if (minMain < Infinity) {
        list = list.filter(function (c) {
          var q = rect(c);
          var mm = dir === 'down' ? Math.max(0, q.top - a.bottom) : Math.max(0, a.top - q.bottom);
          return c === cur || mm <= minMain + 60;
        });
      }
    }
    var ax = (a.left + a.right) / 2, ay = (a.top + a.bottom) / 2;
    for (var i = 0; i < list.length; i++) {
      var c = list[i];
      if (c === cur) continue;
      var b = rect(c), bx = (b.left + b.right) / 2, by = (b.top + b.bottom) / 2, main, cross;
      if (dir === 'right') { if (b.left < a.right - 2 && bx <= ax + 2) continue; main = Math.max(0, b.left - a.right); cross = Math.max(0, Math.max(b.top - a.bottom, a.top - b.bottom)); if (bx <= ax) continue; }
      else if (dir === 'left') { if (b.right > a.left + 2 && bx >= ax - 2) continue; main = Math.max(0, a.left - b.right); cross = Math.max(0, Math.max(b.top - a.bottom, a.top - b.bottom)); if (bx >= ax) continue; }
      else if (dir === 'down') { if (b.top < a.bottom - 2 && by <= ay + 2) continue; main = Math.max(0, b.top - a.bottom); cross = Math.max(0, Math.max(b.left - a.right, a.left - b.right)); if (by <= ay) continue; }
      else { if (b.bottom > a.top + 2 && by >= ay - 2) continue; main = Math.max(0, a.top - b.bottom); cross = Math.max(0, Math.max(b.left - a.right, a.left - b.right)); if (by >= ay) continue; }
      var horiz = dir === 'left' || dir === 'right';
      var centre = horiz ? Math.abs(by - ay) : Math.abs(bx - ax);
      var score = main + cross * (horiz ? 6 : 2) + centre * 0.05;
      if (score < bestScore) { bestScore = score; best = c; }
    }
    if (!best) return false;
    // entering a remembering container from outside: go back to where we were in it
    var m = memOf(best, L.root);
    if (m && !m.contains(cur) && m.__last && m.contains(m.__last) && visible(m.__last) && !m.__last.classList.contains('off')) best = m.__last;
    else if (m && !m.contains(cur) && m.hasAttribute('data-mem-first')) {
      var f = candidates(m)[0];
      if (f) best = f;
    }
    focus(best);
    return true;
  }

  function first() {
    var L = top();
    if (!L) return;
    var pref = L.root.querySelector('.f.autofocus');
    var list = candidates(L.root).filter(function (e) { return !e.closest('[data-nofirst]'); });
    focus(pref && visible(pref) ? pref : list[0]);
  }

  function activate(e) {
    e = e || cur;
    if (!e) return;
    if (e.__action) e.__action(e);
    else e.click();
  }

  // root: element; opts: { onKey(e) -> true if handled, onBack() -> true if handled, keep: element to focus }
  function push(root, opts) {
    opts = opts || {};
    if (top() && cur) top().last = cur;
    layers.push({ root: root, onKey: opts.onKey, onBack: opts.onBack, last: null });
    if (opts.focus) focus(opts.focus); else if (opts.focus !== false) first();
  }

  function pop(root) {
    for (var i = layers.length - 1; i >= 0; i--) {
      if (!root || layers[i].root === root) { layers.splice(i, 1); break; }
    }
    var L = top();
    if (L) {
      if (L.last && L.root.contains(L.last) && visible(L.last)) focus(L.last, { noScroll: true });
      else first();
    }
  }

  // replace the root of the top layer (screen change); restore its own last focus if given
  function setRoot(root, keep) {
    var L = top();
    if (!L) return push(root, { focus: keep });
    L.root = root;
    if (keep && root.contains(keep) && visible(keep)) focus(keep, { noScroll: true }); else first();
  }

  function key(ev) {
    var L = top();
    if (!L) return false;
    if (L.onKey) {
      var r = L.onKey(ev);
      if (r === 'native') return 'native';
      if (r) return true;
    }
    var k = ev.keyCode, K = U.KEY;
    if (k === K.LEFT) return move('left') || true;
    if (k === K.RIGHT) return move('right') || true;
    if (k === K.UP) return move('up') || true;
    if (k === K.DOWN) return move('down') || true;
    if (k === K.ENTER) { activate(); return true; }
    if (k === K.BACK || k === K.ESC || k === K.BACKSPACE) {
      if (L.onBack && L.onBack()) return true;
      return false;
    }
    return false;
  }

  // magic remote / mouse: hover focuses, click activates
  // (mousemove, not mouseover: content moving under a still pointer must not steal the focus)
  var lastXY = '';
  document.addEventListener('mousemove', function (ev) {
    var xy = ev.screenX + ',' + ev.screenY;
    if (xy === lastXY) return;
    lastXY = xy;
    var e = ev.target.closest && ev.target.closest('.f');
    var L = top();
    if (e && L && L.root.contains(e) && e !== cur) focus(e, { noScroll: true });
  });
  document.addEventListener('click', function (ev) {
    var e = ev.target.closest && ev.target.closest('.f');
    var L = top();
    if (e && L && L.root.contains(e) && e.__action) { ev.preventDefault(); focus(e, { noScroll: true }); e.__action(e); }
  });

  return { push: push, pop: pop, setRoot: setRoot, focus: focus, first: first, move: move, key: key,
    activate: activate, current: function () { return cur; }, depth: function () { return layers.length; },
    scrollTo: scrollIntoView };
})();
