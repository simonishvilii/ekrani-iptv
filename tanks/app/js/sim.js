/*
 * The rules of the battle, without any graphics (runs the same in node for tests).
 *
 * Two teams, each with a base (HQ) and one tank with 3 lives: team 0 at the bottom, team 1 at the top
 * (a person or the computer). Raiders (team 2, the classic four kinds of enemy tank) come in from the
 * sides and attack both. A team loses when its base is hit or its last tank is destroyed.
 *
 * Units are cells (the field is 26 x 26). A tank is 2 x 2; x, y is its top-left corner; y grows towards
 * the bottom of the screen. dir: 0 up, 1 right, 2 down, 3 left.
 *
 * Classic rules kept: bricks are shot away a cell at a time, steel only by a 3-star tank, water stops
 * tanks but not bullets, trees hide tanks, tanks slide on ice; a flashing raider drops a bonus when hit;
 * a tank turning a corner snaps onto the cell grid, so it fits into gaps. Added: bullets that meet
 * cancel each other out, and the shovel fortifies the base for one or two minutes.
 */
var Sim = (function () {
  'use strict';

  var Maps_ = typeof Maps !== 'undefined' ? Maps : require('./maps.js');
  var N = 26, C = Maps_.C;
  var DX = [0, 1, 0, -1], DY = [-1, 0, 1, 0];
  var BITS = { up: 1, down: 2, left: 4, right: 8, fire: 16 };
  var E = 0.001;

  var KINDS = {
    player: { speed: 5.2, hp: 1, bullet: 14, cool: 0.14 },
    scout:  { speed: 3.4, hp: 1, bullet: 12, cool: 0.5, pts: 100 },
    runner: { speed: 6.8, hp: 1, bullet: 13, cool: 0.5, pts: 200 },
    gunner: { speed: 4.3, hp: 1, bullet: 24, cool: 0.4, pts: 300 },
    heavy:  { speed: 3.3, hp: 4, bullet: 14, cool: 0.5, pts: 400 }
  };
  var POWERS = ['helmet', 'star', 'grenade', 'clock', 'shovel', 'shovel2', 'tank'];
  var POWER_W = { helmet: 2, star: 3, grenade: 1, clock: 1.4, shovel: 2, shovel2: 1.1, tank: 1 };
  var FORT = { shovel: 60, shovel2: 120 };
  var LIVES = 3, MAX_RAID = 3, BASE_HP = 3, BASE_GRACE = 1, START_FORT = 30;

  function create(mapName, opts, hook) {
    opts = opts || {};
    var map = Maps_.build(mapName);
    var g = map.g;
    var S = {
      map: map, g: g, n: N, time: 0, ver: 0,
      tanks: [], bullets: [], powers: [],
      bases: [0, 1].map(function (k) { return { team: k, x: map.bases[k].x, y: map.bases[k].y, alive: true, hp: BASE_HP, maxHp: BASE_HP, hitT: -9 }; }),
      fort: [{ t: 0 }, { t: 0 }],
      freeze: [0, 0, 0],
      players: [], over: null, overT: 0,
      raidT: 3.5, raidN: 0, raiders: opts.raiders !== false,
      powerT: 22, nextId: 1
    };
    hook = hook || function () {};
    S.hook = hook;

    for (var p = 0; p < 2; p++) {
      S.players.push({ team: p, lives: LIVES, score: 0, kills: 0, raidKills: 0, deaths: 0, picks: 0, tank: null, respawnT: 0.6 + p * 0.15, level: 0 });
    }

    /* ---------- grid ---------- */
    function cell(x, y) { return (x < 0 || y < 0 || x >= N || y >= N) ? -1 : g[y * N + x]; }
    function setCell(x, y, v) {
      if (g[y * N + x] === v) return;
      g[y * N + x] = v; S.ver++;
      hook('cell', x, y, v);
    }
    function solidForTank(v) { return v === -1 || v === C.BRICK || v === C.STEEL || v === C.WATER || v === C.BASE0 || v === C.BASE1; }
    function blockedGrid(x, y) {
      var x0 = Math.floor(x + E), x1 = Math.floor(x + 2 - E), y0 = Math.floor(y + E), y1 = Math.floor(y + 2 - E);
      for (var yy = y0; yy <= y1; yy++) for (var xx = x0; xx <= x1; xx++) if (solidForTank(cell(xx, yy))) return true;
      return false;
    }
    function onIce(t) {
      var x0 = Math.floor(t.x + E), x1 = Math.floor(t.x + 2 - E), y0 = Math.floor(t.y + E), y1 = Math.floor(t.y + 2 - E);
      for (var yy = y0; yy <= y1; yy++) for (var xx = x0; xx <= x1; xx++) if (cell(xx, yy) === C.ICE) return true;
      return false;
    }
    function overlap(ax, ay, bx, by) { return Math.abs(ax - bx) < 2 - E && Math.abs(ay - by) < 2 - E; }
    function blockedTank(t, x, y) {
      for (var i = 0; i < S.tanks.length; i++) {
        var o = S.tanks[i];
        if (o === t || o.dead) continue;
        if (overlap(x, y, o.x, o.y) && !overlap(t.x, t.y, o.x, o.y)) return true;
      }
      return false;
    }
    function free2(x, y) {
      for (var i = 0; i < S.tanks.length; i++) if (!S.tanks[i].dead && overlap(x, y, S.tanks[i].x, S.tanks[i].y)) return false;
      return true;
    }

    /* ---------- tanks ---------- */
    function addTank(o) {
      var k = KINDS[o.kind];
      var t = {
        id: S.nextId++, team: o.team, kind: o.kind, player: o.player !== undefined ? o.player : -1,
        x: o.x, y: o.y, dir: o.dir, hp: k.hp, maxHp: k.hp, level: o.level || 0,
        spawnT: 1.0, shield: 0, cool: 0, input: 0, prevInput: 0, pref: -1, moving: false, slideT: 0,
        bonus: !!o.bonus, dead: false, dist: 0, bump: false, ai: null
      };
      S.tanks.push(t);
      hook('spawning', t);
      return t;
    }
    function spawnPlayer(p) {
      var sp = map.spawns[p.team];
      p.tank = addTank({ team: p.team, kind: 'player', player: p.team, x: sp.x, y: sp.y, dir: sp.dir, level: 0 });
      return p.tank;
    }

    function pickDir(t) {
      var b = t.input, now = b & 15, fresh = now & ~(t.prevInput & 15);
      t.prevInput = b;
      // the button pressed last wins (holding two never makes the tank wobble between them)
      if (fresh) t.pref = fresh & 1 ? 0 : fresh & 8 ? 1 : fresh & 2 ? 2 : 3;
      var has = [!!(now & 1), !!(now & 8), !!(now & 2), !!(now & 4)];
      if (t.pref >= 0 && has[t.pref]) return t.pref;
      for (var d = 0; d < 4; d++) if (has[d]) { t.pref = d; return d; }
      t.pref = -1;
      return -1;
    }

    function turn(t, d) {
      if (d === t.dir) return;
      if ((d & 1) !== (t.dir & 1)) {
        // a corner: snap onto the cell grid along the old direction (never moves into a new cell)
        if (t.dir & 1) t.x = Math.round(t.x); else t.y = Math.round(t.y);
      }
      t.dir = d;
    }

    function move(t, d) {
      var nx = t.x + DX[t.dir] * d, ny = t.y + DY[t.dir] * d;
      t.bump = false;
      if (blockedGrid(nx, ny)) {
        if (DX[t.dir] > 0) nx = Math.floor(nx); else if (DX[t.dir] < 0) nx = Math.ceil(nx);
        if (DY[t.dir] > 0) ny = Math.floor(ny); else if (DY[t.dir] < 0) ny = Math.ceil(ny);
        t.bump = true;
        if (blockedGrid(nx, ny)) return;
      }
      if (blockedTank(t, nx, ny)) { t.bump = true; return; }
      t.dist += Math.abs(nx - t.x) + Math.abs(ny - t.y);
      t.x = nx; t.y = ny;
    }

    function maxBullets(t) { return t.kind === 'player' ? (t.level >= 2 ? 2 : 1) : 1; }
    function bulletsOf(t) { var n = 0; for (var i = 0; i < S.bullets.length; i++) if (S.bullets[i].owner === t) n++; return n; }

    function fire(t) {
      if (t.cool > 0 || bulletsOf(t) >= maxBullets(t)) return false;
      var k = KINDS[t.kind];
      var speed = t.kind === 'player' ? (t.level >= 1 ? 24 : k.bullet) : k.bullet;
      var b = {
        x: t.x + 1 + DX[t.dir] * 0.95, y: t.y + 1 + DY[t.dir] * 0.95, dir: t.dir, speed: speed,
        owner: t, team: t.team, player: t.player, power: t.kind === 'player' && t.level >= 3 ? 2 : 1, dead: false, id: S.nextId++
      };
      S.bullets.push(b);
      t.cool = k.cool;
      hook('shot', t, b);
      return true;
    }

    function frozen(t) { return S.freeze[t.team] > 0; }

    function stepTank(t, dt) {
      if (t.spawnT > 0) {
        t.spawnT -= dt;
        if (t.spawnT <= 0) {
          t.spawnT = 0;
          if (t.kind === 'player') t.shield = Math.max(t.shield, 4);
          hook('spawn', t);
        }
        return;
      }
      if (t.shield > 0) t.shield = Math.max(0, t.shield - dt);
      if (t.cool > 0) t.cool -= dt;
      if (S.over || frozen(t)) { t.moving = false; t.prevInput = t.input; return; }
      var want = pickDir(t);
      var speed = KINDS[t.kind].speed * (t.speedMul || 1);
      if (want >= 0) {
        turn(t, want);
        move(t, speed * dt);
        t.moving = true;
        t.slideT = 0.32;
      } else if (t.slideT > 0 && onIce(t)) {
        // ice: keeps going a little after the button is let go
        t.slideT -= dt;
        move(t, speed * dt * Math.min(1, t.slideT / 0.32 + 0.3));
        t.moving = true;
      } else {
        t.moving = false; t.slideT = 0;
      }
      if (t.input & BITS.fire) fire(t);
    }

    /* ---------- damage ---------- */
    function killTank(t, by, how) {
      if (t.dead) return;
      t.dead = true;
      hook('boom', t, by, how);
      if (t.kind === 'player') {
        var p = S.players[t.player];
        p.tank = null; p.deaths++; p.lives--;
        if (by && by.player >= 0 && by.player !== t.player) { S.players[by.player].kills++; S.players[by.player].score += 500; }
        if (p.lives > 0) p.respawnT = 1.4;
        else checkOver();
      } else if (by && by.player >= 0) {
        var q = S.players[by.player];
        q.score += KINDS[t.kind].pts; q.raidKills++;
        hook('points', t, KINDS[t.kind].pts);
      }
    }

    function hitTank(t, b) {
      if (t.shield > 0) { hook('deflect', t, b); return; }
      if (t.bonus) { t.bonus = false; dropPower(); }
      t.hp--;
      if (t.hp > 0) { hook('armor', t, b); return; }
      killTank(t, b.owner, 'shot');
    }

    function hitBase(base, b) {
      if (!base.alive) return;
      if (S.time - base.hitT < BASE_GRACE) { hook('baseShrug', base, b); return; }   // a moment to come back and defend
      base.hp--; base.hitT = S.time;
      if (base.hp > 0) { hook('baseHit', base, b); return; }
      base.alive = false;
      hook('base', base, b);
      checkOver();
    }

    function checkOver() {
      if (S.over) return;
      var lost = [false, false];
      for (var k = 0; k < 2; k++) lost[k] = !S.bases[k].alive || (S.players[k].lives <= 0 && !S.players[k].tank);
      if (!lost[0] && !lost[1]) return;
      S.over = { winner: lost[0] && lost[1] ? -1 : (lost[0] ? 1 : 0), why: !S.bases[0].alive || !S.bases[1].alive ? 'base' : 'lives' };
      S.overT = 0;
      hook('over', S.over);
    }

    /* ---------- bullets ---------- */
    function bulletGrid(b) {
      var r = 0.2;
      var x0 = Math.floor(b.x - r), x1 = Math.floor(b.x + r), y0 = Math.floor(b.y - r), y1 = Math.floor(b.y + r);
      if (b.x < 0 || b.y < 0 || b.x > N || b.y > N) { b.dead = true; hook('edge', b); return; }
      var hitLine = null, xx, yy, v, any = false;
      for (yy = y0; yy <= y1; yy++) for (xx = x0; xx <= x1; xx++) {
        v = cell(xx, yy);
        if (v === C.BRICK || v === C.STEEL || v === C.BASE0 || v === C.BASE1) {
          any = true;
          // the line met first: the row (or column) nearest to where the bullet came from
          var line = b.dir & 1 ? xx : yy;
          if (hitLine === null || (b.dir === 0 && line > hitLine) || (b.dir === 2 && line < hitLine) ||
              (b.dir === 1 && line < hitLine) || (b.dir === 3 && line > hitLine)) hitLine = line;
        }
      }
      if (!any) return;
      b.dead = true;
      // a base touched by the bullet itself
      for (yy = y0; yy <= y1; yy++) for (xx = x0; xx <= x1; xx++) {
        v = cell(xx, yy);
        if (v === C.BASE0 || v === C.BASE1) { hitBase(S.bases[v === C.BASE0 ? 0 : 1], b); return; }
      }
      // the blast is as wide as a tank: the cells left and right of the bullet on that line
      var broke = 0, steel = 0, a0, a1, i;
      if (b.dir & 1) { a0 = Math.floor(b.y - 1 + E); a1 = Math.floor(b.y + 1 - E); }
      else { a0 = Math.floor(b.x - 1 + E); a1 = Math.floor(b.x + 1 - E); }
      for (i = a0; i <= a1; i++) {
        xx = b.dir & 1 ? hitLine : i; yy = b.dir & 1 ? i : hitLine;
        v = cell(xx, yy);
        if (v === C.BRICK) { setCell(xx, yy, C.EMPTY); broke++; hook('brick', xx, yy, b); }
        else if (v === C.STEEL) {
          if (b.power >= 2) { setCell(xx, yy, C.EMPTY); broke++; hook('steelBreak', xx, yy, b); }
          else steel++;
        }
      }
      if (!broke) hook(steel ? 'steel' : 'wall', b);
    }

    function stepBullets(dt) {
      var i, j, b, o;
      for (i = 0; i < S.bullets.length; i++) {
        b = S.bullets[i];
        if (b.dead) continue;
        b.x += DX[b.dir] * b.speed * dt; b.y += DY[b.dir] * b.speed * dt;
        bulletGrid(b);
        if (b.dead) continue;
        for (j = 0; j < S.tanks.length; j++) {
          o = S.tanks[j];
          if (o.dead || o.spawnT > 0 || o === b.owner) continue;
          if (b.team === 2 && o.team === 2) continue;           // raiders do not shoot each other
          if (o.team === b.team && o.kind === 'player') continue;
          if (b.x > o.x - 0.15 && b.x < o.x + 2.15 && b.y > o.y - 0.15 && b.y < o.y + 2.15) {
            b.dead = true;
            hitTank(o, b);
            break;
          }
        }
      }
      // bullets that meet cancel out (raider bullets pass through each other)
      for (i = 0; i < S.bullets.length; i++) {
        b = S.bullets[i];
        if (b.dead) continue;
        for (j = i + 1; j < S.bullets.length; j++) {
          o = S.bullets[j];
          if (o.dead || o.team === b.team) continue;
          if (Math.abs(b.x - o.x) < 0.5 && Math.abs(b.y - o.y) < 0.5) {
            b.dead = o.dead = true;
            hook('cancel', (b.x + o.x) / 2, (b.y + o.y) / 2, b, o);
            break;
          }
        }
      }
      S.bullets = S.bullets.filter(function (q) { if (q.dead) hook('bulletGone', q); return !q.dead; });
    }

    /* ---------- bonuses ---------- */
    function pickType() {
      var sum = 0, k;
      for (k = 0; k < POWERS.length; k++) sum += POWER_W[POWERS[k]];
      var r = Math.random() * sum;
      for (k = 0; k < POWERS.length; k++) { r -= POWER_W[POWERS[k]]; if (r <= 0) return POWERS[k]; }
      return 'star';
    }
    function dropPower(type) {
      if (S.powers.length >= 2) S.powers.shift().gone = true;
      // somewhere in the middle band, on open ground, the same distance from both bases on average
      for (var tries = 0; tries < 80; tries++) {
        var x = 2 + Math.floor(Math.random() * 21), y = 6 + Math.floor(Math.random() * 13);
        var ok = true;
        for (var yy = y; yy < y + 2; yy++) for (var xx = x; xx < x + 2; xx++) {
          var v = cell(xx, yy);
          if (v !== C.EMPTY && v !== C.ICE && v !== C.TREES) ok = false;
        }
        if (!ok) continue;
        var pu = { type: type || pickType(), x: x, y: y, t: 16, id: S.nextId++ };
        S.powers.push(pu);
        hook('power', pu);
        return pu;
      }
      return null;
    }

    function fortify(team, secs) {
      var f = S.fort[team];
      f.t = Math.max(f.t, secs);
      f.full = secs;
      map.rings[team].forEach(function (c) {
        if (occupied(c[0], c[1])) return;    // a tank standing in the ring keeps its cell open
        setCell(c[0], c[1], C.STEEL);
      });
    }
    function occupied(x, y) {
      for (var i = 0; i < S.tanks.length; i++) {
        var t = S.tanks[i];
        if (!t.dead && x + 1 > t.x + E && x < t.x + 2 - E && y + 1 > t.y + E && y < t.y + 2 - E) return true;
      }
      return false;
    }
    function unfortify(team) {
      map.rings[team].forEach(function (c) {
        var v = cell(c[0], c[1]);
        if ((v === C.STEEL || v === C.EMPTY) && !occupied(c[0], c[1])) setCell(c[0], c[1], C.BRICK);
      });
    }

    function take(t, pu) {
      var p = S.players[t.player], foe = S.players[1 - t.player];
      p.score += 500; p.picks++;
      switch (pu.type) {
        case 'helmet': t.shield = Math.max(t.shield, 10); break;
        case 'star': t.level = Math.min(3, t.level + 1); p.level = t.level; break;
        case 'grenade':
          S.tanks.forEach(function (o) { if (o.team === 2 && !o.dead && o.spawnT <= 0) killTank(o, null, 'grenade'); });
          if (foe.tank && !foe.tank.dead && foe.tank.spawnT <= 0 && foe.tank.shield <= 0) killTank(foe.tank, t, 'grenade');
          break;
        case 'clock': S.freeze[2] = 8; S.freeze[1 - t.team] = 5; break;
        case 'shovel': case 'shovel2': fortify(t.team, FORT[pu.type]); break;
        case 'tank': p.lives = Math.min(9, p.lives + 1); break;
      }
      hook('pick', t, pu);
    }

    function stepPowers(dt) {
      for (var i = 0; i < S.powers.length; i++) {
        var pu = S.powers[i];
        pu.t -= dt;
        if (pu.t <= 0) { pu.gone = true; continue; }
        for (var j = 0; j < S.tanks.length; j++) {
          var t = S.tanks[j];
          if (t.dead || t.spawnT > 0 || t.kind !== 'player') continue;
          if (Math.abs(t.x - pu.x) < 1.6 && Math.abs(t.y - pu.y) < 1.6) { pu.gone = true; take(t, pu); break; }
        }
      }
      S.powers = S.powers.filter(function (q) { if (q.gone) hook('powerGone', q); return !q.gone; });
    }

    /* ---------- raiders ---------- */
    var RAID_ORDER = ['scout', 'scout', 'runner', 'scout', 'gunner', 'runner', 'heavy', 'scout', 'gunner', 'runner', 'heavy', 'gunner'];
    function stepRaid(dt) {
      if (!S.raiders || S.over) return;
      S.raidT -= dt;
      if (S.raidT > 0) return;
      var alive = 0;
      S.tanks.forEach(function (t) { if (t.team === 2 && !t.dead) alive++; });
      if (alive >= MAX_RAID) { S.raidT = 1; return; }
      var pts = map.raid.slice();
      if (Math.random() < 0.5) pts.reverse();
      for (var i = 0; i < pts.length; i++) {
        if (!free2(pts[i].x, pts[i].y)) continue;
        var n = S.raidN++;
        var kind = RAID_ORDER[n % RAID_ORDER.length];
        if (n >= 12 && Math.random() < 0.3) kind = Math.random() < 0.5 ? 'heavy' : 'gunner';
        var t = addTank({ team: 2, kind: kind, x: pts[i].x, y: pts[i].y, dir: pts[i].dir, bonus: n % 4 === 3 });
        if (S.onRaider) S.onRaider(t);
        S.raidT = Math.max(4.5, 7.5 - S.time / 60);
        return;
      }
      S.raidT = 0.8;
    }

    /* ---------- step ---------- */
    function step(dt) {
      S.time += dt;
      for (var k = 0; k < 3; k++) if (S.freeze[k] > 0) S.freeze[k] = Math.max(0, S.freeze[k] - dt);
      for (k = 0; k < 2; k++) {
        var f = S.fort[k];
        if (f.t > 0) { f.t -= dt; if (f.t <= 0) { f.t = 0; unfortify(k); hook('fortEnd', k); } }
        var p = S.players[k];
        if (!p.tank && p.lives > 0 && !S.over) {
          p.respawnT -= dt;
          if (p.respawnT <= 0) spawnPlayer(p);
        }
      }
      if (S.over) S.overT += dt;
      if (!S.over) {
        S.powerT -= dt;
        if (S.powerT <= 0) { S.powerT = 24; if (!S.powers.length) dropPower(); }
      }
      stepRaid(dt);
      for (var i = 0; i < S.tanks.length; i++) {
        var t = S.tanks[i];
        if (t.dead) continue;
        if (t.ai && t.spawnT <= 0 && !S.over) t.ai.think(t, S, dt);
        stepTank(t, dt);
      }
      stepBullets(dt);
      stepPowers(dt);
      S.tanks = S.tanks.filter(function (t) { return !t.dead; });
    }

    // both bases start behind steel: the opening is about the raiders, the bonuses and each other
    var startFort = opts.startFort !== undefined ? opts.startFort : START_FORT;
    if (startFort > 0) { fortify(0, startFort); fortify(1, startFort); }

    S.step = step;
    S.cell = cell;
    S.blockedGrid = blockedGrid;
    S.dropPower = dropPower;
    S.fortify = fortify;
    S.kill = killTank;
    S.player = function (i) { return S.players[i]; };
    return S;
  }

  return { create: create, BASE_HP: BASE_HP, KINDS: KINDS, BITS: BITS, DX: DX, DY: DY, POWERS: POWERS, FORT: FORT, LIVES: LIVES };
})();
if (typeof module !== 'undefined') module.exports = Sim;
