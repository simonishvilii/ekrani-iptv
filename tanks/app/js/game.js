/*
 * Tanks – the game on the TV: lobby (map and computer level, QR code for the phones), countdown,
 * battle, results. One player plays against the computer; two players (two phones, or a phone and
 * the remote) play against each other. Each defends a base; raiders attack both.
 */
(function () {
  'use strict';

  var VERSION = '0.1.0';
  var COLORS = [0xf2c12e, 0x3fbf5f];
  var CSS = ['#ffc933', '#3ddc84'];
  var RAID = 0x8e9bb0, BONUS_RED = 0xe2362b, HEAVY = [0, 0x9aa5b5, 0xd9a441, 0xb5c95a, 0x6f9a52];
  var B = Sim.BITS, DX = Sim.DX, DY = Sim.DY, H = 13;

  var T = {
    ka: {
      join: 'შემოუერთდი ტელეფონით', s1: 'ტელეფონი იმავე Wi-Fi ქსელში უნდა იყოს', s2: 'დაასკანერე QR კოდი კამერით', s3: 'ან გახსენი ბრაუზერში:', code: 'კოდი',
      free: 'თავისუფალი', ready: 'დაკავშირებულია', remote: 'პულტი', cpu: 'კომპიუტერი',
      start: 'დასაწყებად: ტელეფონზე „ბრძოლის დაწყება“ ან პულტზე OK', mapHint: 'რუკა: ◀ ▶ · კომპიუტერი: ▲ ▼',
      maps: { classic: 'კლასიკა', river: 'მდინარე', ice: 'ყინული', maze: 'ლაბირინთი' },
      mapDesc: { classic: 'აგურის კედლები', river: 'ორი ხიდი, ტყე', ice: 'მოსრიალე ყინული', maze: 'ვიწრო გასასვლელები' },
      levels: ['ადვილი', 'საშუალო', 'რთული'], level: 'კომპიუტერი',
      vsCpu: '1 მოთამაშე: შენ კომპიუტერის წინააღმდეგ', vsPvp: '2 მოთამაშე: ერთმანეთის წინააღმდეგ',
      rules: 'დაიცავი შენი ბაზა, გაანადგურე მოწინააღმდეგის ბაზა ან ტანკი. 3 სიცოცხლე. შემხვედრი ტყვიები ერთმანეთს აქრობს.',
      lives: 'სიცოცხლე', base: 'ბაზა', fort: 'სიმაგრე', shield: 'ფარი', frozen: 'გაყინულია', score: 'ქულა', stars: 'ძალა',
      go: 'ბრძოლა!', paused: 'პაუზა', pausedHint: '▲ ▼ არჩევა · OK', mResume: 'გაგრძელება', mRestart: 'თავიდან', mQuit: 'ლობიში გასვლა',
      win: 'გაიმარჯვა', draw: 'ფრე', byBase: 'ბაზა განადგურდა', byLives: 'სიცოცხლეები ამოიწურა',
      again: 'OK — რევანში · Back — ლობი', killsT: 'ტანკი', raidT: 'მტერი', picksT: 'ბონუსი', scoreT: 'ქულა',
      attack: 'ბაზაზე თავს ესხმიან!', baseLost: 'ბაზა განადგურდა!',
      powers: { helmet: 'ფარი', star: 'ვარსკვლავი', grenade: 'ყუმბარა!', clock: 'მტრები გაიყინა', shovel: 'სიმაგრე 1 წუთით', shovel2: 'სიმაგრე 2 წუთით', tank: '+1 სიცოცხლე' },
      noNet: 'ქსელის სერვერი არ ეშვება', connecting: 'ქსელი იტვირთება…', player: 'მოთამაშე'
    },
    en: {
      join: 'Join with your phone', s1: 'The phone must be on the same Wi-Fi', s2: 'Scan the QR code with the camera', s3: 'or open in the browser:', code: 'Code',
      free: 'Free', ready: 'Connected', remote: 'Remote', cpu: 'Computer',
      start: 'To start: “Start battle” on a phone or OK on the remote', mapHint: 'Map: ◀ ▶ · Computer: ▲ ▼',
      maps: { classic: 'Classic', river: 'River', ice: 'Ice', maze: 'Maze' },
      mapDesc: { classic: 'Brick walls', river: 'Two bridges, woods', ice: 'Slippery ice', maze: 'Narrow passages' },
      levels: ['Easy', 'Normal', 'Hard'], level: 'Computer',
      vsCpu: '1 player: you against the computer', vsPvp: '2 players: against each other',
      rules: 'Defend your base, destroy the other base or tank. 3 lives. Bullets that meet cancel out.',
      lives: 'Lives', base: 'Base', fort: 'Fortress', shield: 'Shield', frozen: 'Frozen', score: 'Score', stars: 'Power',
      go: 'Battle!', paused: 'Paused', pausedHint: '▲ ▼ select · OK', mResume: 'Resume', mRestart: 'Restart', mQuit: 'Quit to lobby',
      win: 'wins', draw: 'Draw', byBase: 'Base destroyed', byLives: 'Out of lives',
      again: 'OK — rematch · Back — lobby', killsT: 'Tanks', raidT: 'Raiders', picksT: 'Bonuses', scoreT: 'Score',
      attack: 'Base under attack!', baseLost: 'Base destroyed!',
      powers: { helmet: 'Shield', star: 'Star', grenade: 'Grenade!', clock: 'Enemies frozen', shovel: 'Fortress for 1 minute', shovel2: 'Fortress for 2 minutes', tank: '+1 life' },
      noNet: 'The network server does not start', connecting: 'Starting the network…', player: 'Player'
    },
    ru: {
      join: 'Подключитесь с телефона', s1: 'Телефон должен быть в той же сети Wi-Fi', s2: 'Отсканируйте QR-код камерой', s3: 'или откройте в браузере:', code: 'Код',
      free: 'Свободно', ready: 'Подключён', remote: 'Пульт', cpu: 'Компьютер',
      start: 'Старт: «Начать бой» на телефоне или OK на пульте', mapHint: 'Карта: ◀ ▶ · Компьютер: ▲ ▼',
      maps: { classic: 'Классика', river: 'Река', ice: 'Лёд', maze: 'Лабиринт' },
      mapDesc: { classic: 'Кирпичные стены', river: 'Два моста, лес', ice: 'Скользкий лёд', maze: 'Узкие проходы' },
      levels: ['Легко', 'Средне', 'Сложно'], level: 'Компьютер',
      vsCpu: '1 игрок: против компьютера', vsPvp: '2 игрока: друг против друга',
      rules: 'Защищай свою базу, уничтожь базу или танк соперника. 3 жизни. Встречные пули гасят друг друга.',
      lives: 'Жизни', base: 'База', fort: 'Крепость', shield: 'Щит', frozen: 'Заморожен', score: 'Очки', stars: 'Сила',
      go: 'В бой!', paused: 'Пауза', pausedHint: '▲ ▼ выбор · OK', mResume: 'Продолжить', mRestart: 'Заново', mQuit: 'В лобби',
      win: 'победил', draw: 'Ничья', byBase: 'База уничтожена', byLives: 'Жизни кончились',
      again: 'OK — реванш · Back — лобби', killsT: 'Танки', raidT: 'Враги', picksT: 'Бонусы', scoreT: 'Очки',
      attack: 'База под атакой!', baseLost: 'База уничтожена!',
      powers: { helmet: 'Щит', star: 'Звезда', grenade: 'Граната!', clock: 'Враги заморожены', shovel: 'Крепость на 1 минуту', shovel2: 'Крепость на 2 минуты', tank: '+1 жизнь' },
      noNet: 'Сетевой сервер не запускается', connecting: 'Запуск сети…', player: 'Игрок'
    }
  };
  var lang = ((/[?&]l=(\w\w)/.exec(location.search) || [])[1] || navigator.language || 'ka').slice(0, 2);
  if (!T[lang]) lang = 'ka';
  var t = T[lang];
  var $ = function (id) { return document.getElementById(id); };

  /* ---------- renderer / scene ---------- */
  var W = window.innerWidth, Hh = window.innerHeight;
  var canvas = $('gl');
  var renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, powerPreference: 'high-performance', stencil: false });
  var scale = 1;
  renderer.setPixelRatio(scale);
  renderer.setSize(W, Hh);
  var scene = new THREE.Scene();
  scene.background = new THREE.Color(0x1a2216);
  scene.fog = new THREE.Fog(0x1a2216, 46, 110);
  var hemi = new THREE.HemisphereLight(0xe4ecff, 0x50503e, 0.78);
  scene.add(hemi);
  var sun = new THREE.DirectionalLight(0xfff0d8, 0.85);
  sun.position.set(-14, 30, -10);
  scene.add(sun);
  var camera = new THREE.PerspectiveCamera(28, W / Hh, 1, 300);
  var fx = Fx.create(scene);

  /* ---------- settings ---------- */
  var mapName = 'classic', cpuLevel = 1;
  try { mapName = localStorage.getItem('tanks.map') || mapName; cpuLevel = +(localStorage.getItem('tanks.cpu') || 1); } catch (e) { /* no storage */ }
  if (Maps.names().indexOf(mapName) < 0) mapName = 'classic';
  if (!(cpuLevel >= 0 && cpuLevel <= 2)) cpuLevel = 1;

  /* ---------- people ---------- */
  // { id (phone id or 'kb'), slot 0/1, bits, online }
  var humans = [];
  function human(slot) { for (var i = 0; i < humans.length; i++) if (humans[i].slot === slot) return humans[i]; return null; }
  function findHuman(id) { for (var i = 0; i < humans.length; i++) if (humans[i].id === id) return humans[i]; return null; }
  function freeSlot() { return !human(0) ? 0 : (!human(1) ? 1 : -1); }
  function pvp() { return !!(human(0) && human(1)); }

  /* ---------- battle ---------- */
  var sim = null, arena = null, views = {}, shots = {}, bonuses = {};
  var state = 'lobby', paused = false, clock = 0, introT = 0, lastCount = 0, overT = 0, result = null;

  function clearViews() {
    Object.keys(views).forEach(function (k) { dropView(views[k]); });
    Object.keys(shots).forEach(function (k) { scene.remove(shots[k]); });
    Object.keys(bonuses).forEach(function (k) { dropBonus(bonuses[k]); });
    views = {}; shots = {}; bonuses = {};
  }

  function newBattle() {
    clearViews();
    if (arena) arena.dispose();
    fx.clear();
    sim = Sim.create(mapName, {}, onSim);
    sim.onRaider = function (tk) { tk.ai = Ai.raider(); };
    arena = Arena.build(scene, sim, COLORS);
    result = null;
  }

  function startBattle() {
    if (!humans.length) addKeyboard();
    newBattle();
    Sfx.init(); Sfx.resume();
    introT = 3.2; lastCount = 4;
    camFrom = { pos: camera.position.clone(), look: camLook.clone() };
    setState('intro');
    Sfx.start();
  }

  function addKeyboard() {
    if (findHuman('kb')) return;
    var s = freeSlot();
    if (s < 0) return;
    humans.push({ id: 'kb', slot: s, bits: 0, online: true });
    renderSlots();
  }

  function setState(s) {
    state = s;
    paused = false;
    $('lobby').className = s === 'lobby' ? 'on' : '';
    $('hud').className = s === 'lobby' ? '' : 'on';
    $('results').className = '';
    $('pause').className = '';
    if (s === 'lobby') { Sfx.silence(); $('banner').className = ''; }
    renderSlots();
    tellPhones();
  }

  /* ---------- simulation events -> pictures, sounds, phones ---------- */
  function wx(x) { return x - H; }
  function tankPos(tk) { return { x: tk.x + 1 - H, z: tk.y + 1 - H }; }
  function humanOfTeam(team) { return team < 2 ? human(team) : null; }
  function buzz(team, ms) { var h = humanOfTeam(team); if (h && typeof h.id === 'number') Net.to(h.id, { t: 'buzz', ms: ms }); }
  var brickSnd = 0;

  function onSim(type, a, b, c) {
    var p, v;
    switch (type) {
      case 'cell': if (arena) arena.cell(a, b, c); break;
      case 'spawning':
        if (a.kind === 'player' && !human(a.team)) a.ai = Ai.cpu(cpuLevel);
        views[a.id] = makeView(a);
        break;
      case 'spawn':
        if (views[a.id]) views[a.id].model.group.visible = true;
        if (a.kind === 'player' && state === 'play') Sfx.spawn();
        break;
      case 'shot':
        p = tankPos(a);
        fx.muzzle(p.x + DX[a.dir] * 1.45, p.z + DY[a.dir] * 1.45, a.dir);
        if (a.kind === 'player') { Sfx.shot(b.speed > 20); buzz(a.team, 12); }
        else if (Math.random() < 0.5) Sfx.shot(false);
        break;
      case 'brick':
        fx.brick(wx(a) + 0.5, wx(b) + 0.5, c.dir);
        if (brickSnd <= 0) { Sfx.brick(); brickSnd = 0.05; }
        break;
      case 'steelBreak':
        fx.sparks(wx(a) + 0.5, 0.6, wx(b) + 0.5, 10, 0.9, 0.95, 1);
        fx.brick(wx(a) + 0.5, wx(b) + 0.5, c.dir);
        Sfx.steel();
        break;
      case 'steel': fx.sparks(wx(a.x), 0.85, wx(a.y), 8, 1, 0.9, 0.6); Sfx.steel(); break;
      case 'wall': case 'edge': fx.sparks(wx(Math.max(0, Math.min(26, a.x))), 0.85, wx(Math.max(0, Math.min(26, a.y))), 5, 1, 0.7, 0.4); if (a.player >= 0) Sfx.wall(); break;
      case 'boom':
        p = tankPos(a);
        fx.explosion(p.x, p.z, a.kind === 'player' || a.kind === 'heavy');
        Sfx.boom(a.kind === 'player');
        if (a.kind === 'player') { buzz(a.team, 350); if (b && b.player >= 0) buzz(b.player, 80); }
        v = views[a.id];
        if (v) { dropView(v); delete views[a.id]; }
        break;
      case 'points': p = tankPos(a); fx.popup(p.x, p.z, '+' + b, '#fff'); break;
      case 'armor': v = views[a.id]; if (v) v.flash = 0.2; p = tankPos(a); fx.sparks(p.x, 0.9, p.z, 8, 1, 0.9, 0.5); Sfx.armor(); break;
      case 'deflect': v = views[a.id]; if (v) v.shieldHit = 0.3; Sfx.deflect(); break;
      case 'baseHit':
        arena.bases[a.team].hit();
        fx.sparks(wx(a.x + 1), 1, wx(a.y + 1), 14, 1, 0.6, 0.3);
        fx.explosion(wx(a.x + 1), wx(a.y + 1), false);
        Sfx.alarm();
        buzz(a.team, 400);
        banner(t.attack, CSS[a.team], 1.6);
        break;
      case 'base':
        arena.bases[a.team].destroy();
        for (var k = 0; k < 3; k++) fx.explosion(wx(a.x + 1) + (Math.random() - 0.5) * 1.5, wx(a.y + 1) + (Math.random() - 0.5) * 1.5, true);
        fx.shake = 1;
        Sfx.baseDown();
        buzz(a.team, 700);
        banner(t.baseLost, CSS[a.team], 2.5);
        break;
      case 'cancel': fx.cancel(wx(a), wx(b)); Sfx.cancel(); break;
      case 'bulletGone': if (shots[a.id]) { shotPool.push(shots[a.id]); shots[a.id].visible = false; delete shots[a.id]; } break;
      case 'power': bonuses[a.id] = makeBonus(a); Sfx.power(); break;
      case 'powerGone': if (bonuses[a.id]) { dropBonus(bonuses[a.id]); delete bonuses[a.id]; } break;
      case 'pick':
        p = tankPos(a);
        var col = new THREE.Color(Models.ICON_BG[b.type]);
        fx.burst(p.x, p.z, col.r, col.g, col.b);
        fx.popup(p.x, p.z, '+500', CSS[a.team]);
        if (b.type === 'star') Sfx.star(); else if (b.type === 'clock') Sfx.freeze(); else if (b.type === 'shovel' || b.type === 'shovel2') Sfx.fort();
        else if (b.type === 'tank') Sfx.life(); else Sfx.pick();
        buzz(a.team, 60);
        banner(name(a.team) + ': ' + t.powers[b.type], CSS[a.team], 1.6);
        break;
      case 'over':
        overT = 0;
        result = a;
        break;
    }
  }

  function name(team) {
    var h = human(team);
    if (!h) return t.cpu;
    return 'P' + (team + 1);
  }

  /* ---------- tank views ---------- */
  var sparkMat = new THREE.SpriteMaterial({ map: Models.sparkle(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  var shieldGeo = new THREE.SphereBufferGeometry(1.35, 20, 12);

  function paintOf(tk) {
    if (tk.kind === 'player') return COLORS[tk.team];
    if (tk.kind === 'heavy') return HEAVY[Math.max(1, tk.hp)];
    return RAID;
  }
  function makeView(tk) {
    var m = Models.tank(tk.kind, tk.level, paintOf(tk));
    m.group.visible = tk.spawnT <= 0;
    scene.add(m.group);
    var sp = new THREE.Sprite(sparkMat);
    sp.scale.set(2.6, 2.6, 1);
    sp.renderOrder = 5;
    scene.add(sp);
    var sh = new THREE.Mesh(shieldGeo, new THREE.MeshBasicMaterial({ map: Models.shield(), transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending, color: tk.kind === 'player' ? 0xbfe6ff : 0xffffff }));
    sh.visible = false;
    sh.position.y = 0.6;
    m.group.add(sh);
    var p = tankPos(tk);
    m.group.position.set(p.x, 0, p.z);
    var yaw = -tk.dir * Math.PI / 2;
    m.inner.rotation.y = yaw;
    return { tk: tk, model: m, spark: sp, shield: sh, yaw: yaw, flash: 0, shieldHit: 0, dustT: 0 };
  }
  function dropView(v) {
    scene.remove(v.model.group);
    scene.remove(v.spark);
    v.shield.material.dispose();
    Models.disposeTank(v.model);
  }

  function syncTanks(dt) {
    for (var id in views) {
      var v = views[id], tk = v.tk, m = v.model;
      var p = tankPos(tk);
      if (tk.spawnT > 0) {
        v.spark.visible = true;
        v.spark.position.set(p.x, 0.9, p.z);
        var k = (clock * 5) % 1;
        v.spark.scale.setScalar(1.6 + Math.sin(clock * 18) * 0.7);
        v.spark.material.rotation = clock * 4;
        m.group.visible = false;
        continue;
      }
      v.spark.visible = false;
      m.group.visible = true;
      m.group.position.set(p.x, 0, p.z);
      // turn smoothly towards the direction
      var target = -tk.dir * Math.PI / 2, d = target - v.yaw;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      v.yaw += d * Math.min(1, dt * 22);
      m.inner.rotation.y = v.yaw;
      m.treadMat.map.offset.y = -tk.dist * 0.55;
      if (tk.kind === 'player' && m.level !== tk.level) m.rebuild(tk.level);
      // paint: flashing red for a bonus carrier, the armour colour for a heavy one
      var paint = paintOf(tk);
      if (tk.bonus && Math.floor(clock * 5) % 2 === 0) paint = BONUS_RED;
      m.setPaint(paint);
      var fr = sim.freeze[tk.team] > 0;
      if (v.flash > 0) { v.flash -= dt; m.mat.emissive.setRGB(0.9, 0.8, 0.6); }
      else if (fr) m.mat.emissive.setRGB(0.05, 0.25, 0.45 + Math.sin(clock * 6) * 0.1);
      else m.mat.emissive.setRGB(0, 0, 0);
      // shield bubble
      var on = tk.shield > 0;
      v.shield.visible = on && (tk.shield > 1.5 || Math.floor(clock * 8) % 2 === 0);
      if (on) {
        v.shield.rotation.y += dt * 2;
        v.shield.material.map.offset.y = clock * 0.4;
        v.shield.material.opacity = 0.55 + Math.sin(clock * 10) * 0.15 + (v.shieldHit > 0 ? 0.4 : 0);
        if (v.shieldHit > 0) v.shieldHit -= dt;
      }
      if (tk.moving) {
        v.dustT -= dt;
        if (v.dustT <= 0) { v.dustT = 0.12; fx.dust(p.x, p.z); if (Math.random() < 0.4) fx.exhaust(p.x, p.z, tk.dir); }
      }
    }
  }

  /* ---------- bullets ---------- */
  var shotGeo = new THREE.SphereBufferGeometry(0.15, 8, 6);
  shotGeo.scale(1, 1, 2.2);
  var shotMat = new THREE.MeshBasicMaterial({ color: 0xfff1c2 });
  var shotPool = [];
  function syncShots() {
    for (var i = 0; i < sim.bullets.length; i++) {
      var b = sim.bullets[i], m = shots[b.id];
      if (!m) {
        m = shotPool.pop();
        if (!m) { m = new THREE.Mesh(shotGeo, shotMat); scene.add(m); }
        m.visible = true;
        shots[b.id] = m;
        m.rotation.y = -b.dir * Math.PI / 2;
      }
      m.position.set(wx(b.x), 0.88, wx(b.y));
      fx.trail(wx(b.x) - DX[b.dir] * 0.25, wx(b.y) - DY[b.dir] * 0.25, b.speed > 20);
    }
  }

  /* ---------- bonuses ---------- */
  var ringGeo = new THREE.RingBufferGeometry(0.6, 1.15, 32);
  ringGeo.rotateX(-Math.PI / 2);
  function makeBonus(pu) {
    var sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: Models.icon(pu.type), transparent: true }));
    sp.scale.set(1.8, 1.8, 1);
    sp.renderOrder = 4;
    var ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: Models.ICON_BG[pu.type], transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false }));
    var x = pu.x + 1 - H, z = pu.y + 1 - H;
    sp.position.set(x, 1.7, z); ring.position.set(x, 0.05, z);
    scene.add(sp); scene.add(ring);
    fx.burst(x, z, 1, 1, 1);
    return { pu: pu, sp: sp, ring: ring };
  }
  function dropBonus(b) { scene.remove(b.sp); scene.remove(b.ring); b.sp.material.dispose(); b.ring.material.dispose(); }
  function syncBonuses() {
    for (var id in bonuses) {
      var b = bonuses[id];
      b.sp.position.y = 1.7 + Math.sin(clock * 3 + b.pu.id) * 0.18;
      b.ring.rotation.y = clock * 1.5;
      b.ring.scale.setScalar(1 + Math.sin(clock * 4) * 0.08);
      var blink = b.pu.t < 4 && Math.floor(clock * 6) % 2 === 0;
      b.sp.visible = !blink;
    }
  }

  /* ---------- the bases: smoke and fire when damaged ---------- */
  var baseFxT = 0;
  function baseFx(dt) {
    baseFxT -= dt;
    if (baseFxT > 0) return;
    baseFxT = 0.12;
    sim.bases.forEach(function (b) {
      var x = wx(b.x + 1), z = wx(b.y + 1);
      if (!b.alive) { fx.puff(x, 0.6, z, true, 1); if (Math.random() < 0.5) fx.flame(x, 0.5, z); }
      else if (b.hp < b.maxHp) { if (Math.random() < (b.hp === 1 ? 0.9 : 0.4)) fx.puff(x, 1, z, b.hp === 1, 0.6); if (b.hp === 1 && Math.random() < 0.5) fx.flame(x, 0.9, z); }
    });
  }

  /* ---------- banner (one line in the middle top) ---------- */
  var bannerT = 0;
  function banner(text, color, secs) {
    var e = $('banner');
    e.textContent = text;
    e.style.color = color || '#fff';
    e.className = 'on';
    bannerT = secs || 1.5;
  }

  /* ---------- camera ---------- */
  var camLook = new THREE.Vector3(), gameCam = null, camFrom = null;
  var PITCH = 66 * Math.PI / 180;
  function fitCamera() {
    // the whole field (and its frame) fills the screen height, and its near edge leaves room
    // for the side panels (360 px each side at 1920)
    var zc = 0.6, D = 40, v = new THREE.Vector3(), maxX = 1 - 2 * 370 / 1920 * Math.max(1, (16 / 9) / (W / Hh));
    camera.aspect = W / Hh; camera.updateProjectionMatrix();
    for (var i = 0; i < 80; i++) {
      camera.position.set(0, Math.sin(PITCH) * D, zc + Math.cos(PITCH) * D);
      camera.lookAt(0, 0, zc);
      camera.updateMatrixWorld();
      var top = v.set(0, 0.9, -H - 1.2).project(camera).y, bot = v.set(0, 0, H + 1.2).project(camera).y;
      var side = Math.abs(v.set(H + 1.2, 0.9, H + 1.2).project(camera).x);
      var mid = (top + bot) / 2, ext = (top - bot) / 2;
      zc -= mid * D * 0.3;
      D *= Math.max(ext / 0.95, side / maxX);
    }
    gameCam = { pos: camera.position.clone(), look: new THREE.Vector3(0, 0, zc) };
  }
  function lobbyCam(out) {
    var a = clock * 0.08;
    out.pos.set(Math.sin(a) * 34, 24 + Math.sin(clock * 0.15) * 3, Math.cos(a) * 34);
    out.look.set(0, 0, 0);
    return out;
  }
  var lobbyView = { pos: new THREE.Vector3(), look: new THREE.Vector3() };
  function updateCamera(dt) {
    var shake = fx.shake * 0.35;
    if (state === 'lobby') {
      lobbyCam(lobbyView);
      camera.position.copy(lobbyView.pos);
      camLook.copy(lobbyView.look);
    } else if (state === 'intro' && camFrom) {
      // fly from the lobby view to the battle view
      var k = Math.min(1, (3.2 - introT) / 1.8);
      k = k * k * (3 - 2 * k);
      camera.position.lerpVectors(camFrom.pos, gameCam.pos, k);
      camLook.lerpVectors(camFrom.look, gameCam.look, k);
    } else {
      camera.position.copy(gameCam.pos);
      camLook.copy(gameCam.look);
    }
    if (shake > 0.001) { camera.position.x += (Math.random() - 0.5) * shake; camera.position.y += (Math.random() - 0.5) * shake; }
    camera.lookAt(camLook);
  }

  /* ---------- the HUD: one panel per side ---------- */
  var hudT = 0;
  function sideHtml(team) {
    return '<div class="who"><i style="background:' + CSS[team] + '"></i><b>P' + (team + 1) + '</b><span class="nm"></span></div>' +
      '<div class="lbl">' + t.lives + '</div><div class="lives"></div>' +
      '<div class="lbl">' + t.base + '</div><div class="bhp"></div>' +
      '<div class="lbl">' + t.stars + '</div><div class="stars"></div>' +
      '<div class="tags"></div>' +
      '<div class="lbl">' + t.score + '</div><div class="score">0</div>';
  }
  $('side0').innerHTML = sideHtml(0);
  $('side1').innerHTML = sideHtml(1);
  var sideCache = ['', ''];
  function hud(dt) {
    if (bannerT > 0) { bannerT -= dt; if (bannerT <= 0) $('banner').className = ''; }
    hudT -= dt;
    if (hudT > 0 || !sim) return;
    hudT = 0.1;
    for (var k = 0; k < 2; k++) {
      var p = sim.players[k], tk = p.tank, b = sim.bases[k], f = sim.fort[k];
      var lives = '', i;
      for (i = 0; i < Math.max(3, p.lives); i++) lives += '<u class="' + (i < p.lives ? 'on' : '') + '"></u>';
      var bhp = '';
      for (i = 0; i < b.maxHp; i++) bhp += '<u class="' + (i < b.hp ? 'on' : '') + '"></u>';
      var lv = tk ? tk.level : 0, stars = '';
      for (i = 0; i < 3; i++) stars += '<s class="' + (i < lv ? 'on' : '') + '">★</s>';
      var tags = '';
      if (f.t > 0) tags += '<em class="fort">' + t.fort + ' ' + mmss(f.t) + '</em>';
      if (tk && tk.shield > 0 && tk.spawnT <= 0) tags += '<em class="shield">' + t.shield + ' ' + Math.ceil(tk.shield) + '</em>';
      if (sim.freeze[k] > 0) tags += '<em class="frz">' + t.frozen + ' ' + Math.ceil(sim.freeze[k]) + '</em>';
      var key = lives + bhp + stars + tags + p.score + name(k);
      if (key === sideCache[k]) continue;
      sideCache[k] = key;
      var s = $('side' + k);
      s.querySelector('.nm').textContent = human(k) ? (human(k).id === 'kb' ? t.remote : t.player + ' ' + (k + 1)) : t.cpu + ' · ' + t.levels[cpuLevel];
      s.querySelector('.lives').innerHTML = lives;
      s.querySelector('.bhp').innerHTML = bhp;
      s.querySelector('.bhp').className = 'bhp' + (b.alive ? (b.hp < b.maxHp ? ' hurt' : '') : ' dead');
      s.querySelector('.stars').innerHTML = stars;
      s.querySelector('.tags').innerHTML = tags;
      s.querySelector('.score').textContent = p.score;
    }
    phoneT -= 0.1;
    if (phoneT <= 0) { phoneT = 0.5; if (state !== 'lobby') tellPhones(); }
  }
  var phoneT = 0;
  function mmss(s) { s = Math.ceil(s); var m = Math.floor(s / 60), r = s % 60; return m + ':' + (r < 10 ? '0' : '') + r; }

  /* ---------- results ---------- */
  function showResults() {
    var r = result, html;
    if (r.winner < 0) html = '<h2>' + t.draw + '</h2>';
    else html = '<h2 style="color:' + CSS[r.winner] + '">' + (human(r.winner) ? 'P' + (r.winner + 1) : t.cpu) + ' ' + t.win + '!</h2>';
    html += '<p class="why">' + (r.why === 'base' ? t.byBase : t.byLives) + '</p>';
    html += '<table><tr><th></th><th>' + t.killsT + '</th><th>' + t.raidT + '</th><th>' + t.picksT + '</th><th>' + t.scoreT + '</th></tr>';
    for (var k = 0; k < 2; k++) {
      var p = sim.players[k];
      html += '<tr' + (r.winner === k ? ' class="win"' : '') + '><td><i style="background:' + CSS[k] + '"></i>' + (human(k) ? 'P' + (k + 1) : t.cpu) + '</td><td>' + p.kills + '</td><td>' + p.raidKills + '</td><td>' + p.picks + '</td><td>' + p.score + '</td></tr>';
    }
    html += '</table><p>' + t.again + '</p>';
    $('results').innerHTML = html;
    $('results').className = 'on';
    state = 'over';
    var anyHumanWon = r.winner >= 0 && human(r.winner);
    if (anyHumanWon || pvp()) Sfx.win(); else Sfx.lose();
    tellPhones();
  }

  /* ---------- network (phones) ---------- */
  var netInfo = null;
  function onNet(m) {
    if (m.t === 'info') { netInfo = m; showQr(); return; }
    if (m.t === 'neterr') { $('qrUrl').textContent = t.noNet + ' (' + m.e + ')'; return; }
    if (m.t === 'down') return;
    if (m.t === 'join') {
      var p = findHuman(m.id);
      if (!p) {
        var slot = freeSlot();
        var kb = findHuman('kb');
        // a phone takes over the remote's place in the lobby
        if (kb && state === 'lobby' && (slot < 0 || slot === kb.slot || kb.slot === 0)) { humans.splice(humans.indexOf(kb), 1); slot = freeSlot(); }
        if (slot < 0) { Net.kick(m.id); return; }
        p = { id: m.id, slot: slot, bits: 0, online: true };
        humans.push(p);
        if (state !== 'lobby' && sim) {
          // joining mid-battle: takes over the computer's tank from now on
          var tk = sim.players[slot].tank;
          if (tk) tk.ai = null;
        }
      }
      p.online = true;
      renderSlots();
      tellPhone(p);
      Net.to(p.id, { t: 'buzz', ms: 60 });
      return;
    }
    if (m.t === 'leave') {
      var q = findHuman(m.id);
      if (!q) return;
      q.online = false; q.bits = 0;
      if (state === 'lobby') humans.splice(humans.indexOf(q), 1);
      renderSlots();
      return;
    }
    if (m.t === 'in') { var r = findHuman(m.id); if (r) r.bits = m.k; return; }
    if (m.t === 'cmd') command(m.c);
  }

  function command(c) {
    if (c === 'start') {
      if (state === 'lobby' || state === 'over') startBattle();
      else if (paused) resume();
    } else if (c === 'pause') { if ((state === 'play' || state === 'intro') && !paused) pause(); }
    else if (c === 'resume') { if (paused) resume(); }
    else if (c === 'restart') { if (state !== 'lobby') startBattle(); }
    else if (c === 'lobby') { if (state !== 'lobby') toLobby(); }
    else if (c.indexOf('map:') === 0) selectMap(c.slice(4));
    else if (c.indexOf('cpu:') === 0) selectLevel(+c.slice(4));
  }
  function pause() { paused = true; pauseSel = 0; renderPause(); $('pause').className = 'on'; Sfx.silence(); tellPhones(); }
  function resume() { paused = false; $('pause').className = ''; tellPhones(); }
  function toLobby() {
    humans = humans.filter(function (p) { return p.online; });
    newBattle();
    setState('lobby');
  }

  function tellPhone(p) {
    if (typeof p.id !== 'number') return;
    var k = p.slot, pl = sim ? sim.players[k] : null, tk = pl && pl.tank;
    var res = '';
    if (state === 'over' && result) res = result.winner < 0 ? 'draw' : (result.winner === k ? 'win' : 'lose');
    Net.to(p.id, {
      t: 'p', n: k + 1, c: CSS[k], s: state, paused: paused, vs: pvp() ? 'pvp' : 'cpu',
      lives: pl ? pl.lives : 3, lvl: tk ? tk.level : 0, hp: sim ? sim.bases[k].hp : 3, score: pl ? pl.score : 0,
      mp: mapName, mps: Maps.names(), cpu: cpuLevel, res: res
    });
  }
  function tellPhones() { humans.forEach(tellPhone); }

  /* ---------- lobby ---------- */
  function showQr() {
    if (!netInfo || !netInfo.ip) { $('qrUrl').textContent = t.connecting; return; }
    var url = 'http://' + netInfo.ip + ':' + netInfo.port + '/';
    var full = url + '?c=' + Net.code() + '&l=' + lang;
    $('qrUrl').textContent = url.replace(/\/$/, '');
    $('qrCode').textContent = Net.code();
    var q = qrcode(0, 'M');
    q.addData(full); q.make();
    var n = q.getModuleCount(), cv = $('qr'), px = Math.floor(260 / (n + 8)), size = px * (n + 8);
    cv.width = cv.height = size;
    var x = cv.getContext('2d');
    x.fillStyle = '#fff'; x.fillRect(0, 0, size, size);
    x.fillStyle = '#0b0f1a';
    for (var r = 0; r < n; r++) for (var c = 0; c < n; c++) if (q.isDark(r, c)) x.fillRect((c + 4) * px, (r + 4) * px, px, px);
  }

  function renderSlots() {
    var html = '';
    for (var s = 0; s < 2; s++) {
      var p = human(s);
      html += '<div class="slot on"><i style="background:' + CSS[s] + '"></i><b>P' + (s + 1) + '</b><span>' +
        (p ? (p.id === 'kb' ? t.remote : t.ready) + (p.online ? '' : ' …') : (s === 0 ? t.free : t.cpu + ' · ' + t.levels[cpuLevel])) + '</span></div>';
    }
    $('slots').innerHTML = html;
    $('mode').textContent = pvp() ? t.vsPvp : t.vsCpu;
    $('levels').style.opacity = pvp() ? 0.35 : 1;
    Net.allowScreenSaver(!humans.length && state === 'lobby');
  }

  var hoverMap = null;
  function renderMaps() {
    var box = $('mapCards'), names = Maps.names();
    if (box.children.length !== names.length) {
      box.innerHTML = '';
      names.forEach(function (n) {
        var c = document.createElement('div');
        c.className = 'mcard'; c.setAttribute('data-map', n);
        c.innerHTML = '<canvas width="156" height="156"></canvas><b></b><span></span>';
        c.firstChild.getContext('2d').drawImage(Arena.preview(n, 156), 0, 0);
        box.appendChild(c);
      });
    }
    for (var i = 0; i < box.children.length; i++) {
      var c = box.children[i], n = c.getAttribute('data-map');
      c.className = 'mcard' + (n === mapName ? ' on' : '') + (n === hoverMap ? ' hover' : '');
      c.children[1].textContent = t.maps[n];
      c.children[2].textContent = t.mapDesc[n];
    }
    var lv = '';
    for (var k = 0; k < 3; k++) lv += '<div class="lv' + (k === cpuLevel ? ' on' : '') + '" data-lv="' + k + '">' + t.levels[k] + '</div>';
    $('lvChips').innerHTML = lv;
  }
  function selectMap(n) {
    if (state !== 'lobby' || Maps.names().indexOf(n) < 0 || n === mapName) return;
    mapName = n;
    try { localStorage.setItem('tanks.map', n); } catch (e) { /* no storage */ }
    newBattle();
    renderMaps();
    tellPhones();
  }
  function selectLevel(k) {
    if (!(k >= 0 && k <= 2)) return;
    cpuLevel = k;
    try { localStorage.setItem('tanks.cpu', String(k)); } catch (e) { /* no storage */ }
    renderMaps(); renderSlots(); tellPhones();
  }
  function attrUp(e, a) { for (var el = e.target; el && el !== document; el = el.parentNode) if (el.getAttribute && el.getAttribute(a) !== null) return el.getAttribute(a); return null; }
  $('mapCards').addEventListener('mouseover', function (e) { var n = attrUp(e, 'data-map'); if (n !== hoverMap) { hoverMap = n; renderMaps(); } });
  $('mapCards').addEventListener('mouseleave', function () { if (hoverMap) { hoverMap = null; renderMaps(); } });
  $('mapCards').addEventListener('click', function (e) { var n = attrUp(e, 'data-map'); if (n) selectMap(n); });
  $('lvChips').addEventListener('click', function (e) { var k = attrUp(e, 'data-lv'); if (k !== null) selectLevel(+k); });
  var hoverLv = null;
  $('lvChips').addEventListener('mouseover', function (e) { hoverLv = attrUp(e, 'data-lv'); });
  $('lvChips').addEventListener('mouseleave', function () { hoverLv = null; });

  /* pause menu */
  var pauseSel = 0, PAUSE_ITEMS = ['resume', 'restart', 'lobby'];
  function renderPause() {
    var labels = [t.mResume, t.mRestart, t.mQuit], html = '';
    for (var i = 0; i < 3; i++) html += '<div class="item' + (i === pauseSel ? ' sel' : '') + '" data-i="' + i + '">' + labels[i] + '</div>';
    $('pmenu').innerHTML = html;
  }
  function pauseChoose(i) { var c = PAUSE_ITEMS[i]; if (c === 'resume') resume(); else command(c); }
  $('pmenu').addEventListener('mousemove', function (e) { var i = attrUp(e, 'data-i'); if (i !== null && +i !== pauseSel) { pauseSel = +i; renderPause(); } });
  $('pmenu').addEventListener('click', function (e) { var i = attrUp(e, 'data-i'); if (i !== null) pauseChoose(+i); });

  /* ---------- keyboard / TV remote ---------- */
  var KEYS = { 38: B.up, 40: B.down, 37: B.left, 39: B.right, 13: B.fire, 32: B.fire, 17: B.fire };
  var kbBits = 0;
  document.addEventListener('keydown', function (e) {
    var k = e.keyCode;
    Sfx.init(); Sfx.resume();
    if (k === 461 || k === 27 || k === 8) {       // Back
      e.preventDefault();
      if ((state === 'play' || state === 'intro') && !paused) pause();
      else if (paused) resume();
      else if (state === 'lobby') { try { window.close(); } catch (x) { /* ignore */ } }
      else toLobby();
      return;
    }
    if (paused) {
      e.preventDefault();
      if (k === 38) { pauseSel = (pauseSel + 2) % 3; renderPause(); }
      else if (k === 40) { pauseSel = (pauseSel + 1) % 3; renderPause(); }
      else if (k === 13) pauseChoose(pauseSel);
      return;
    }
    if (k === 49 || k === 406) { $('dbg').classList.toggle('on'); return; }   // 1 / blue button: debug line
    if (state === 'lobby') {
      e.preventDefault();
      var names = Maps.names(), i = names.indexOf(mapName);
      if (k === 13) { if (hoverMap) selectMap(hoverMap); else if (hoverLv !== null) selectLevel(+hoverLv); else startBattle(); }
      else if (k === 37 || k === 39) { hoverMap = null; selectMap(names[(i + (k === 39 ? 1 : -1) + names.length) % names.length]); }
      else if (k === 38) selectLevel(Math.min(2, cpuLevel + 1));
      else if (k === 40) selectLevel(Math.max(0, cpuLevel - 1));
      return;
    }
    if (state === 'over' && k === 13) { startBattle(); return; }
    if (KEYS[k]) { e.preventDefault(); kbBits |= KEYS[k]; applyKb(); }
  });
  document.addEventListener('keyup', function (e) { if (KEYS[e.keyCode]) { kbBits &= ~KEYS[e.keyCode]; applyKb(); } });
  function applyKb() { var p = findHuman('kb'); if (p) p.bits = kbBits; }

  /* ---------- loop ---------- */
  function step(dt) {
    if (state === 'intro') {
      introT -= dt;
      var n = Math.ceil(introT - 0.2);
      if (n !== lastCount && n >= 0 && introT < 3) {
        lastCount = n;
        if (n > 0) { banner(String(n), '#fff', 0.9); Sfx.beep(false); }
        else { banner(t.go, '#ffd24a', 1.2); Sfx.beep(true); }
        humans.forEach(function (p) { if (typeof p.id === 'number') Net.to(p.id, { t: 'buzz', ms: n > 0 ? 25 : 90 }); });
      }
      if (introT <= 0.2) { state = 'play'; tellPhones(); }
      return;
    }
    if (state !== 'play' && state !== 'over') return;
    // people's buttons go to their tanks
    for (var k = 0; k < 2; k++) {
      var tk = sim.players[k].tank, h = human(k);
      if (tk && h) { tk.ai = null; tk.input = state === 'play' ? h.bits : 0; }
    }
    var steps = Math.max(1, Math.round(dt * 120)), hstep = dt / steps;
    for (var s = 0; s < steps; s++) sim.step(hstep);
    if (state === 'play' && result) {
      overT += dt;
      if (overT > 2.6) showResults();
    }
  }

  var last = performance.now();
  function frame(now) {
    requestAnimationFrame(frame);
    tick(now);
  }
  function tick(now) {
    var t0 = performance.now();
    var dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    clock += dt;
    if (!paused) {
      brickSnd -= dt;
      step(dt);
      if (sim) {
        syncTanks(dt);
        syncShots();
        syncBonuses();
        baseFx(dt);
      }
      fx.update(dt);
      if (arena) arena.update(dt, clock);
      engines();
    }
    updateCamera(dt);
    hud(dt);
    renderer.render(scene, camera);
    adapt(dt, performance.now() - t0);
  }
  function engines() {
    for (var k = 0; k < 2; k++) {
      var e = Sfx.engine(k);
      if (!e) return;
      var tk = sim && sim.players[k].tank;
      e.set(!!(tk && tk.spawnT <= 0 && (state === 'play') && human(k)), !!(tk && tk.moving), pvp() ? 0.7 : 1);
    }
  }

  /* dynamic resolution, as in Racing: step down when the frame rate stays low, climb back when it is good */
  var frames = 0, acc = 0, adaptT = 0, good = 0, low = 0, fps = 60, warm = 3, cap = 1, capT = 0, cpuAcc = 0;
  function adapt(dt, cpu) {
    frames++; acc += dt; adaptT += dt; cpuAcc += cpu;
    if (adaptT < 1) return;
    fps = frames / acc;
    var cpuMs = cpuAcc / frames;
    frames = 0; acc = 0; adaptT = 0; cpuAcc = 0;
    var target = scale;
    if (capT > 0) { capT -= 1; if (capT <= 0) cap = 1; }
    if (warm > 0) warm -= 1;
    else if (fps < 47) {
      low++; good = 0;
      if (low >= 2 && scale > 0.6) { target = Math.max(0.6, scale - 0.1); cap = scale - 0.05; capT = 30; low = 0; }
    } else {
      low = 0;
      if (fps >= 55) { good++; if (good >= 3 && scale < cap - 0.001) { target = Math.min(cap, scale + 0.05); good = 0; } }
      else good = 0;
    }
    if (target !== scale) { scale = target; renderer.setPixelRatio(scale); renderer.setSize(W, Hh); pointScale(); }
    var info = renderer.info.render;
    $('dbg').textContent = VERSION + ' · ' + Math.round(fps) + ' fps · ' + Math.round(W * scale) + '×' + Math.round(Hh * scale) +
      ' · cpu ' + cpuMs.toFixed(1) + ' ms · ' + info.calls + ' calls · ' + Math.round(info.triangles / 1000) + 'k tris · audio ' + Sfx.state() + ' · ' + Net.awake();
  }
  function pointScale() { fx.setScale(Hh * scale / (2 * Math.tan(camera.fov * Math.PI / 360))); }

  window.addEventListener('resize', function () {
    W = window.innerWidth; Hh = window.innerHeight;
    renderer.setSize(W, Hh);
    fitCamera(); pointScale();
  });

  /* ---------- start ---------- */
  function texts() {
    $('tJoin').textContent = t.join; $('tS1').textContent = t.s1; $('tS2').textContent = t.s2; $('tS3').textContent = t.s3;
    $('tCode').textContent = t.code; $('tStart').textContent = t.start; $('tPaused').textContent = t.paused; $('tPausedHint').textContent = t.pausedHint;
    $('mapHint').textContent = t.mapHint; $('tLevel').textContent = t.level; $('rules').textContent = t.rules;
    $('qrUrl').textContent = t.connecting;
    renderPause(); renderMaps();
  }
  fitCamera();
  pointScale();
  texts();
  newBattle();
  setState('lobby');
  Net.start(onNet);
  requestAnimationFrame(frame);
  window.Game = {
    get sim() { return sim; }, get state() { return state; }, start: startBattle, renderer: renderer, scene: scene, camera: camera,
    humans: function () { return humans; }, map: selectMap, level: selectLevel, command: command,
    // testing without a visible page: run n frames of ms each
    frames: function (n, ms) { for (var i = 0; i < n; i++) tick(last + (ms || 16.7)); }
  };
})();
