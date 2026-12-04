/*
 * Computer drivers.
 *   Ai.cpu(level)  the opponent in a one-player game: attacks the other base, defends its own,
 *                  shoots incoming bullets out of the air (harder levels more often), takes bonuses.
 *   Ai.raider()    the classic enemy tanks: wander towards a base, shoot at what they meet.
 * Both steer with distance fields over tank positions (25 x 25, a brick costs extra: it can be shot
 * through), recomputed only when the map changes or the target moves.
 */
var Ai = (function () {
  'use strict';

  var Sim_ = typeof Sim !== 'undefined' ? Sim : require('./sim.js');
  var Maps_ = typeof Maps !== 'undefined' ? Maps : require('./maps.js');
  var C = Maps_.C, N = 26, M = 25, B = Sim_.BITS;
  var DX = Sim_.DX, DY = Sim_.DY;
  var DBIT = [B.up, B.right, B.down, B.left];
  var INF = 1e9;

  /* cost of a tank standing at x, y (top-left), -1 = cannot */
  function cost(g, x, y) {
    var c = 1;
    for (var dy = 0; dy < 2; dy++) for (var dx = 0; dx < 2; dx++) {
      var v = g[(y + dy) * N + x + dx];
      if (v === C.STEEL || v === C.WATER || v === C.BASE0 || v === C.BASE1) return -1;
      if (v === C.BRICK) c += 1.3;
    }
    return c;
  }

  /* Dijkstra from a list of [index, start cost] */
  function field(g, goals) {
    var d = new Float32Array(M * M), i;
    for (i = 0; i < d.length; i++) d[i] = INF;
    var heap = [];
    function push(k, v) {
      heap.push([v, k]);
      var j = heap.length - 1;
      while (j > 0) { var p = (j - 1) >> 1; if (heap[p][0] <= heap[j][0]) break; var s = heap[p]; heap[p] = heap[j]; heap[j] = s; j = p; }
    }
    function pop() {
      var top = heap[0], last = heap.pop();
      if (heap.length) {
        heap[0] = last;
        var j = 0;
        for (;;) {
          var l = j * 2 + 1, r = l + 1, m = j;
          if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
          if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
          if (m === j) break;
          var s = heap[m]; heap[m] = heap[j]; heap[j] = s; j = m;
        }
      }
      return top;
    }
    goals.forEach(function (gk) { if (gk[1] < d[gk[0]]) { d[gk[0]] = gk[1]; push(gk[0], gk[1]); } });
    while (heap.length) {
      var e = pop(), k = e[1];
      if (e[0] > d[k]) continue;
      var x = k % M, y = (k / M) | 0;
      for (var dir = 0; dir < 4; dir++) {
        var nx = x + DX[dir], ny = y + DY[dir];
        if (nx < 0 || ny < 0 || nx >= M || ny >= M) continue;
        var c = cost(g, nx, ny);
        if (c < 0) continue;
        var nk = ny * M + nx, nd = d[k] + c;
        if (nd < d[nk]) { d[nk] = nd; push(nk, nd); }
      }
    }
    return d;
  }

  /* positions from which a shot along a column / row reaches the 2 x 2 target at tx, ty */
  function aimGoals(g, tx, ty, range) {
    var goals = [];
    for (var dir = 0; dir < 4; dir++) {
      var bricks = 0, ok = true;
      for (var s = 2; s <= range && ok; s++) {
        // the shooter stands s cells away and fires in direction dir
        var x = tx - DX[dir] * s, y = ty - DY[dir] * s;
        if (x < 0 || y < 0 || x >= M || y >= M) break;
        if (s >= 3) {
          // the line of cells just in front of it lies between it and the target
          var any = false;
          for (var a = 0; a < 2; a++) {
            var cx = dir === 1 ? x + 2 : dir === 3 ? x - 1 : x + a;
            var cy = dir === 0 ? y - 1 : dir === 2 ? y + 2 : y + a;
            var v = g[cy * N + cx];
            if (v === C.STEEL || v === C.BASE0 || v === C.BASE1) ok = false;
            if (v === C.BRICK) any = true;
          }
          if (!ok) break;
          if (any) bricks++;
        }
        var c = cost(g, x, y);
        if (c < 0) continue;
        goals.push([y * M + x, bricks * 2.2 + s * 0.06 + (c - 1)]);
      }
    }
    return goals;
  }

  /* what a shot from tank t in direction d would meet first */
  function los(S, t, d, range) {
    var cx = t.x + 1, cy = t.y + 1, bricks = 0, lastLine = -99, g = S.g;
    var power = t.kind === 'player' && t.level >= 3 ? 2 : 1;
    range = range || 26;
    for (var s = 1.1; s <= range; s += 0.5) {
      var px = cx + DX[d] * s, py = cy + DY[d] * s;
      if (px < 0 || py < 0 || px >= N || py >= N) return { what: 'edge', dist: s, bricks: bricks };
      var x0 = Math.floor(px - 0.2), x1 = Math.floor(px + 0.2), y0 = Math.floor(py - 0.2), y1 = Math.floor(py + 0.2);
      for (var yy = y0; yy <= y1; yy++) for (var xx = x0; xx <= x1; xx++) {
        var v = g[yy * N + xx];
        if (v === C.BASE0 || v === C.BASE1) return { what: 'base', team: v === C.BASE0 ? 0 : 1, dist: s, bricks: bricks };
        if (v === C.STEEL && power < 2) return { what: 'steel', dist: s, bricks: bricks };
        if (v === C.BRICK || v === C.STEEL) {
          var line = d & 1 ? xx : yy;
          if (line !== lastLine) { bricks++; lastLine = line; }
        }
      }
      for (var i = 0; i < S.tanks.length; i++) {
        var o = S.tanks[i];
        if (o === t || o.dead || o.spawnT > 0) continue;
        if (px > o.x - 0.1 && px < o.x + 2.1 && py > o.y - 0.1 && py < o.y + 2.1) return { what: 'tank', tank: o, dist: s, bricks: bricks };
      }
    }
    return { what: 'none', dist: range, bricks: bricks };
  }

  /* cached fields: per map version and target */
  function cachedField(S, key, tx, ty, range) {
    var c = S.aiCache || (S.aiCache = {});
    var f = c[key];
    if (f && f.ver === S.ver && f.tx === tx && f.ty === ty) return f.d;
    if (f && S.time - f.at < 0.35 && f.d) return f.d;          // not more often than ~3x a second
    var d = field(S.g, aimGoals(S.g, tx, ty, range || 13));
    c[key] = { ver: S.ver, tx: tx, ty: ty, d: d, at: S.time };
    return d;
  }
  function pointField(S, key, tx, ty) {
    var c = S.aiCache || (S.aiCache = {});
    var f = c[key];
    if (f && f.ver === S.ver && f.tx === tx && f.ty === ty) return f.d;
    var goals = [];
    for (var dy = -1; dy <= 1; dy++) for (var dx = -1; dx <= 1; dx++) {
      var x = tx + dx, y = ty + dy;
      if (x >= 0 && y >= 0 && x < M && y < M && cost(S.g, x, y) > 0) goals.push([y * M + x, Math.abs(dx) + Math.abs(dy)]);
    }
    var d = field(S.g, goals);
    c[key] = { ver: S.ver, tx: tx, ty: ty, d: d, at: S.time };
    return d;
  }

  function clampPos(v) { return Math.max(0, Math.min(M - 1, Math.round(v))); }

  /* the direction that goes downhill on field f from tank t (-1: already at the bottom) */
  function downhill(S, t, f) {
    var rx = clampPos(t.x), ry = clampPos(t.y), here = f[ry * M + rx], best = -1, bestV = here - 0.01;
    for (var d = 0; d < 4; d++) {
      var nx = rx + DX[d], ny = ry + DY[d];
      if (nx < 0 || ny < 0 || nx >= M || ny >= M) continue;
      var v = f[ny * M + nx] + (d === (t.dir + 2) % 4 ? 0.3 : 0) - (d === t.dir ? 0.05 : 0);
      if (v < bestV) { bestV = v; best = d; }
    }
    if (here >= INF && best < 0) return -2;
    return best;
  }
  function bricksAhead(S, t, d) {
    var rx = clampPos(t.x) + DX[d], ry = clampPos(t.y) + DY[d];
    if (rx < 0 || ry < 0 || rx >= M || ry >= M) return false;
    for (var dy = 0; dy < 2; dy++) for (var dx = 0; dx < 2; dx++) if (S.g[(ry + dy) * N + rx + dx] === C.BRICK) return true;
    return false;
  }
  function dirTo(t, x, y) {
    var dx = x - t.x, dy = y - t.y;
    if (Math.abs(dx) > Math.abs(dy)) return dx > 0 ? 1 : 3;
    return dy > 0 ? 2 : 0;
  }
  function free(S, t, d) { return !S.blockedGrid(t.x + DX[d] * 0.3, t.y + DY[d] * 0.3); }

  /* an enemy bullet about to hit t: returns it */
  function danger(S, t, range) {
    var cx = t.x + 1, cy = t.y + 1, best = null, bestD = range;
    for (var i = 0; i < S.bullets.length; i++) {
      var b = S.bullets[i];
      if (b.team === t.team || (b.team === 2 && t.team === 2)) continue;
      var along, side;
      if (b.dir & 1) { side = Math.abs(b.y - cy); along = (cx - b.x) * DX[b.dir]; }
      else { side = Math.abs(b.x - cx); along = (cy - b.y) * DY[b.dir]; }
      if (side < 1.25 && along > 0 && along < bestD) { bestD = along; best = b; }
    }
    return best;
  }

  function nearestRaider(S, t) {
    var best = null, bd = 1e9;
    S.tanks.forEach(function (o) {
      if (o.team !== 2 || o.dead || o.spawnT > 0) return;
      var d = Math.abs(o.x - t.x) + Math.abs(o.y - t.y);
      if (d < bd) { bd = d; best = o; }
    });
    return best;
  }

  /* ---------- the opponent ---------- */
  var LEVELS = [
    { react: 0.55, attack: 0.3, speed: 0.82, hunt: 0.1, aim: 0.14, cancel: 0.05, dodge: 0.25, aimBricks: 0, grab: 0, defend: 0.3, wander: 0.22, range: 8 },
    { react: 0.26, attack: 0.6, speed: 0.92, hunt: 0.4, aim: 0.42, cancel: 0.45, dodge: 0.6, aimBricks: 1, grab: 9, defend: 0.7, wander: 0.07, range: 14 },
    { react: 0.12, attack: 1, speed: 1, hunt: 0.85, aim: 0.95, cancel: 0.85, dodge: 0.9, aimBricks: 2, grab: 13, defend: 1, wander: 0.02, range: 20 }
  ];

  function cpu(level) {
    var L = LEVELS[Math.max(0, Math.min(2, level))];
    var b = { t: 0, bits: 0, goal: 'attack', stuckT: 0, lastX: 0, lastY: 0, wanderT: 0, wanderDir: 0, level: level };
    b.think = function (t, S, dt) {
      var foe = 1 - t.team;
      t.speedMul = L.speed;
      // stuck: the same place for a while although it wants to move
      if (Math.abs(t.x - b.lastX) + Math.abs(t.y - b.lastY) > 0.05) { b.lastX = t.x; b.lastY = t.y; b.stuckT = 0; }
      else if (b.bits & 15) b.stuckT += dt;
      if (b.stuckT > 0.7) {
        b.stuckT = 0; b.wanderT = 0.5 + Math.random() * 0.4;
        b.wanderDir = (t.dir + (Math.random() < 0.5 ? 1 : 3)) % 4;
      }
      b.t -= dt;
      if (b.t <= 0) {
        b.t = L.react * (0.7 + Math.random() * 0.6);
        b.plan = decide(t, S, foe);
      }
      var bits = b.plan ? b.plan.bits : 0;
      if (b.plan && b.plan.move) {
        // steering runs every frame (cheap): downhill on the goal's field
        if (b.wanderT > 0) { b.wanderT -= dt; bits = DBIT[b.wanderDir] | (Math.random() < 0.05 ? B.fire : 0); }
        else {
          var d = downhill(S, t, b.plan.field);
          if (d === -2) d = b.plan.fallback;
          if (d >= 0) {
            bits = DBIT[d];
            if (bricksAhead(S, t, d) && safeToFire(S, t, d)) bits |= B.fire;
          } else if (b.plan.face >= 0) {
            bits = t.dir === b.plan.face ? 0 : DBIT[b.plan.face];
            if (safeToFire(S, t, b.plan.face)) bits |= B.fire;
          }
        }
      }
      b.bits = bits;
      t.input = bits;
    };

    function safeToFire(S, t, d) {
      var r = los(S, t, d, 26);
      return !(r.what === 'base' && r.team === t.team);
    }

    function decide(t, S, foe) {
      // 1. a bullet coming in: shoot it down, or step aside
      var bl = danger(S, t, 9);
      if (bl) {
        var face = (bl.dir + 2) % 4;
        if (Math.random() < L.cancel) return { bits: (t.dir === face ? 0 : DBIT[face]) | B.fire };
        if (Math.random() < L.dodge) {
          var p1 = (bl.dir + 1) % 4, p2 = (bl.dir + 3) % 4;
          if (free(S, t, p1) || free(S, t, p2)) return { bits: DBIT[free(S, t, p1) && (!free(S, t, p2) || Math.random() < 0.5) ? p1 : p2] };
        }
      }
      // 2. something worth shooting in a straight line
      var order = [t.dir, 0, 1, 2, 3];
      for (var i = 0; i < order.length; i++) {
        var d = order[i];
        if (i > 0 && d === t.dir) continue;
        var r = los(S, t, d, L.range);
        if (r.what === 'tank' && r.tank.team !== t.team && r.tank.shield <= 0 && r.bricks <= L.aimBricks && (r.tank.team === 2 || Math.random() < L.aim)) return { bits: DBIT[d] | B.fire, face: d };
        if (r.what === 'base' && r.team === foe && r.bricks <= 4) return { bits: (t.dir === d ? 0 : DBIT[d]) | B.fire, face: d };
      }
      if (Math.random() < L.wander) {
        var w = Math.floor(Math.random() * 4);
        return { bits: DBIT[w] | (Math.random() < 0.3 ? B.fire : 0) };
      }
      // 3. where to go
      var foeTank = S.players[foe].tank, myBase = S.bases[t.team];
      if (foeTank && !foeTank.dead && foeTank.spawnT <= 0) {
        var near = Math.abs(foeTank.x - myBase.x) + Math.abs(foeTank.y - myBase.y);
        var mine = Math.abs(t.x - S.bases[foe].x) + Math.abs(t.y - S.bases[foe].y);
        // go back when the other tank is near my base, or nearer to it than I am to theirs
        if ((near < 10 || (near < 16 && near < mine)) && Math.random() < L.defend) {
          var hx = clampPos(foeTank.x), hy = clampPos(foeTank.y);
          return { move: true, field: cachedField(S, 'hunt' + t.id, hx, hy, 12), face: dirTo(t, foeTank.x, foeTank.y), fallback: dirTo(t, foeTank.x, foeTank.y) };
        }
      }
      if (L.grab) {
        var best = null, bd = L.grab;
        S.powers.forEach(function (pu) { var dd = Math.abs(pu.x - t.x) + Math.abs(pu.y - t.y); if (dd < bd) { bd = dd; best = pu; } });
        if (best) return { move: true, field: pointField(S, 'pu' + best.id, best.x, best.y), face: -1, fallback: dirTo(t, best.x, best.y) };
      }
      var fb = S.bases[foe], bf = cachedField(S, 'base' + foe, fb.x, fb.y, 13);
      // the base cannot be shot from anywhere (steel all round), or it is not the time to attack it
      // (easier levels spend a good part of the time on the raiders): go after the tank, or the raiders
      if (b.mood === undefined || Math.random() < 0.08) b.mood = Math.random() < L.attack ? 'attack' : 'roam';
      if (bf[clampPos(t.y) * M + clampPos(t.x)] >= INF || b.mood === 'roam') {
        // easy and normal mostly hunt raiders (no camping at the other player's start), hard goes for the player
        var raider = nearestRaider(S, t), foeOk = foeTank && !foeTank.dead && foeTank.spawnT <= 0 && foeTank.shield <= 0;
        var prey = foeOk && (!raider || Math.random() < L.hunt) ? foeTank : raider;
        if (prey) return { move: true, field: cachedField(S, 'hunt' + t.id, clampPos(prey.x), clampPos(prey.y), 12), face: dirTo(t, prey.x, prey.y), fallback: dirTo(t, prey.x, prey.y) };
        return { bits: Math.random() < 0.3 ? DBIT[Math.floor(Math.random() * 4)] : 0 };
      }
      return { move: true, field: bf, face: dirTo(t, fb.x, fb.y), fallback: dirTo(t, fb.x, fb.y) };
    }
    return b;
  }

  /* ---------- raiders ---------- */
  var raidCount = 0;
  function raider() {
    var b = { t: 0.2, bits: 0, target: raidCount++ % 2, follow: true, dir: -1, stuckT: 0, lastX: -1, lastY: -1 };
    b.think = function (t, S, dt) {
      if (Math.abs(t.x - b.lastX) + Math.abs(t.y - b.lastY) > 0.05) { b.lastX = t.x; b.lastY = t.y; b.stuckT = 0; }
      else b.stuckT += dt;
      b.t -= dt;
      var fire = false;
      if (b.t <= 0) {
        b.t = 0.3 + Math.random() * 0.3;
        b.follow = Math.random() < 0.6;
        if (!b.follow && (b.dir < 0 || Math.random() < 0.25)) b.dir = Math.floor(Math.random() * 4);
        // shoot at people and bases in sight; otherwise now and then, at random (the classic way)
        for (var d = 0; d < 4; d++) {
          var r = los(S, t, d, 16);
          if ((r.what === 'tank' && r.tank.team !== 2 && r.bricks === 0 && Math.random() < 0.55) || (r.what === 'base' && r.bricks <= 2)) {
            b.dir = d; b.follow = false; fire = true; b.t = 0.5;
            break;
          }
        }
        if (Math.random() < 0.28) fire = true;
        b.fire = fire;
      }
      var dir = b.dir;
      if (b.follow) {
        var base = S.bases[b.target].alive ? S.bases[b.target] : S.bases[1 - b.target];
        var dd = downhill(S, t, cachedField(S, 'base' + base.team, base.x, base.y, 13));
        if (dd >= 0) dir = dd;
        else if (dd === -1) { dir = dirTo(t, base.x, base.y); b.fire = true; }
        if (dir >= 0 && bricksAhead(S, t, dir)) b.fire = true;
      }
      if (b.stuckT > 0.45) {
        b.stuckT = 0; b.follow = false;
        var opts = [];
        for (var k = 0; k < 4; k++) if (k !== t.dir && free(S, t, k)) opts.push(k);
        b.dir = opts.length ? opts[Math.floor(Math.random() * opts.length)] : (t.dir + 2) % 4;
        b.t = 0.6 + Math.random() * 0.6;
        dir = b.dir;
        if (Math.random() < 0.5) b.fire = true;
      }
      t.input = (dir >= 0 ? DBIT[dir] : 0) | (b.fire ? B.fire : 0);
      b.fire = false;
    };
    return b;
  }

  return { cpu: cpu, raider: raider, los: los, field: field };
})();
if (typeof module !== 'undefined') module.exports = Ai;
