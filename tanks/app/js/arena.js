/*
 * The battlefield in 3D: ground (with soft shadows of the walls baked into its texture), brick and
 * steel blocks (one instanced mesh each, a block per cell: destroying one hides its instance), water,
 * ice, trees (taller than the tanks, so they hide them, as in the classic game), the steel frame
 * around the field, the bases and some scenery outside.
 * World: cell (x, y) has its centre at (x - 12.5, 0, y - 12.5).
 */
var Arena = (function () {
  'use strict';

  var N = 26, C = Maps.C, H = N / 2;
  var BRICK_H = 0.72, STEEL_H = 0.78;

  function cx(x) { return x + 0.5 - H; }

  /* ---------- textures ---------- */
  function rnd(seed) { var s = seed; return function () { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; }

  function brickTexture() {
    var S = 64, c = Models.canvas(S, S), x = c.getContext('2d'), r = rnd(7);
    x.fillStyle = '#6d5f52'; x.fillRect(0, 0, S, S);
    for (var row = 0; row < 2; row++) {
      var off = row % 2 ? -16 : 0;
      for (var k = -1; k < 3; k++) {
        var bx = off + k * 32 + 2, by = row * 32 + 2, bw = 28, bh = 28;
        var red = 150 + r() * 40, g = 64 + r() * 22, b = 40 + r() * 14;
        x.fillStyle = 'rgb(' + (red | 0) + ',' + (g | 0) + ',' + (b | 0) + ')';
        x.fillRect(bx, by, bw, bh);
        x.fillStyle = 'rgba(255,220,190,0.22)'; x.fillRect(bx, by, bw, 3);
        x.fillStyle = 'rgba(0,0,0,0.28)'; x.fillRect(bx, by + bh - 4, bw, 4);
        for (var n = 0; n < 26; n++) { x.fillStyle = 'rgba(' + (r() < 0.5 ? '0,0,0' : '255,230,200') + ',' + (0.05 + r() * 0.1) + ')'; x.fillRect(bx + r() * bw, by + r() * bh, 2, 2); }
      }
    }
    var t = new THREE.CanvasTexture(c);
    t.anisotropy = 1;
    return t;
  }

  function steelTexture() {
    var S = 64, c = Models.canvas(S, S), x = c.getContext('2d');
    var gr = x.createLinearGradient(0, 0, S, S);
    gr.addColorStop(0, '#d9dee6'); gr.addColorStop(0.5, '#9aa3ae'); gr.addColorStop(1, '#6b737e');
    x.fillStyle = gr; x.fillRect(0, 0, S, S);
    x.fillStyle = 'rgba(255,255,255,0.55)'; x.fillRect(0, 0, S, 4); x.fillRect(0, 0, 4, S);
    x.fillStyle = 'rgba(0,0,0,0.4)'; x.fillRect(0, S - 4, S, 4); x.fillRect(S - 4, 0, 4, S);
    x.fillStyle = 'rgba(255,255,255,0.35)'; x.fillRect(14, 14, 36, 36);
    x.fillStyle = 'rgba(0,0,0,0.18)'; x.fillRect(18, 18, 32, 32);
    [[9, 9], [55, 9], [9, 55], [55, 55]].forEach(function (p) {
      x.beginPath(); x.arc(p[0], p[1], 3.2, 0, Math.PI * 2); x.fillStyle = '#4b525c'; x.fill();
      x.beginPath(); x.arc(p[0] - 1, p[1] - 1, 1.4, 0, Math.PI * 2); x.fillStyle = '#f2f5f8'; x.fill();
    });
    return new THREE.CanvasTexture(c);
  }

  function waterTexture() {
    var S = 128, c = Models.canvas(S, S), x = c.getContext('2d'), r = rnd(11);
    var gr = x.createLinearGradient(0, 0, 0, S);
    gr.addColorStop(0, '#1f5fa8'); gr.addColorStop(1, '#2a77c4');
    x.fillStyle = gr; x.fillRect(0, 0, S, S);
    x.lineWidth = 2.2; x.lineCap = 'round';
    for (var i = 0; i < 26; i++) {
      var px = r() * S, py = r() * S, w = 10 + r() * 14;
      x.strokeStyle = 'rgba(190,230,255,' + (0.25 + r() * 0.35) + ')';
      for (var k = -1; k <= 1; k++) for (var l = -1; l <= 1; l++) {
        x.beginPath(); x.moveTo(px - w + k * S, py + l * S); x.quadraticCurveTo(px + k * S, py - 5 + l * S, px + w + k * S, py + l * S); x.stroke();
      }
    }
    var t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
  }

  function iceTexture() {
    var S = 128, c = Models.canvas(S, S), x = c.getContext('2d'), r = rnd(5);
    x.fillStyle = '#bfe3f2'; x.fillRect(0, 0, S, S);
    for (var i = 0; i < 40; i++) { x.fillStyle = 'rgba(255,255,255,' + r() * 0.35 + ')'; x.fillRect(r() * S, r() * S, 8 + r() * 30, 2); }
    x.strokeStyle = 'rgba(90,150,190,0.55)'; x.lineWidth = 1.3;
    for (var k = 0; k < 7; k++) {
      var px = r() * S, py = r() * S;
      x.beginPath(); x.moveTo(px, py);
      for (var s = 0; s < 4; s++) { px += (r() - 0.5) * 40; py += (r() - 0.5) * 40; x.lineTo(px, py); }
      x.stroke();
    }
    var t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
  }

  /* the field's floor: packed earth with faint tile lines; the wall shadows are drawn over it */
  var PX = 40, GS = N * PX;   // 1040 px
  function groundBase() {
    var c = Models.canvas(GS, GS), x = c.getContext('2d'), r = rnd(3);
    x.fillStyle = '#3b3a33'; x.fillRect(0, 0, GS, GS);
    for (var i = 0; i < 2600; i++) {
      var v = r();
      x.fillStyle = v < 0.5 ? 'rgba(0,0,0,' + (0.05 + r() * 0.08) + ')' : 'rgba(255,240,210,' + (0.03 + r() * 0.05) + ')';
      var s = 2 + r() * 10;
      x.fillRect(r() * GS, r() * GS, s, s * (0.4 + r()));
    }
    for (var k = 0; k < 40; k++) {
      x.fillStyle = 'rgba(80,90,50,' + (0.08 + r() * 0.1) + ')';
      x.beginPath(); x.arc(r() * GS, r() * GS, 20 + r() * 70, 0, Math.PI * 2); x.fill();
    }
    x.strokeStyle = 'rgba(0,0,0,0.22)'; x.lineWidth = 2;
    for (var t = 0; t <= N; t += 2) {
      x.beginPath(); x.moveTo(t * PX, 0); x.lineTo(t * PX, GS); x.stroke();
      x.beginPath(); x.moveTo(0, t * PX); x.lineTo(GS, t * PX); x.stroke();
    }
    return c;
  }

  function outsideTexture() {
    var S = 256, c = Models.canvas(S, S), x = c.getContext('2d'), r = rnd(9);
    x.fillStyle = '#2b3524'; x.fillRect(0, 0, S, S);
    for (var i = 0; i < 900; i++) {
      x.fillStyle = r() < 0.5 ? 'rgba(0,0,0,0.12)' : 'rgba(150,180,90,0.08)';
      var s = 2 + r() * 8; x.fillRect(r() * S, r() * S, s, s);
    }
    var t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(14, 14);
    return t;
  }

  /* one bush: three low-poly balls in different greens */
  function bushGeometry() {
    var ico = new THREE.IcosahedronBufferGeometry(0.5, 0);
    return Models.merge([
      { g: ico, pos: [-0.18, 0.95, 0.12], scale: [1.05, 0.95, 1.05], color: 0x3f8f3a },
      { g: ico, pos: [0.22, 1.08, -0.1], scale: [0.95, 1, 0.95], color: 0x4fa844 },
      { g: ico, pos: [0.05, 1.32, 0.2], scale: [0.8, 0.8, 0.8], color: 0x67c058 },
      { g: Models.cyl(0.07, 0.1, 0.8, 5), pos: [0, 0.4, 0], color: 0x5a4330 }
    ]);
  }

  /* ---------- the arena ---------- */
  function build(scene, sim, colors) {
    var group = new THREE.Group();
    scene.add(group);
    var g = sim.g, i, x, y;
    var disposables = [];
    function keep(o) { disposables.push(o); return o; }

    // ground + baked wall shadows
    var gbase = groundBase();
    var gcan = Models.canvas(1024, 1024), gx = gcan.getContext('2d');
    var shadowCan = Models.canvas(N * 6, N * 6), sx = shadowCan.getContext('2d');
    var groundTex = keep(new THREE.CanvasTexture(gcan));
    groundTex.minFilter = THREE.LinearFilter; groundTex.generateMipmaps = false;
    var ground = new THREE.Mesh(keep(new THREE.PlaneBufferGeometry(N, N)), keep(new THREE.MeshLambertMaterial({ map: groundTex })));
    ground.rotation.x = -Math.PI / 2;
    group.add(ground);
    var shadowsDirty = true;
    function bakeShadows() {
      // each block throws a soft shadow down-right (the sun is up-left); drawn small and scaled up = blurred
      sx.clearRect(0, 0, shadowCan.width, shadowCan.height);
      sx.fillStyle = '#000';
      for (y = 0; y < N; y++) for (x = 0; x < N; x++) {
        var v = g[y * N + x];
        if (v === C.BRICK || v === C.STEEL || v === C.BASE0 || v === C.BASE1) sx.fillRect(x * 6 + 2, y * 6 + 3, 6, 6);
        else if (v === C.TREES) { sx.globalAlpha = 0.5; sx.fillRect(x * 6 + 2, y * 6 + 4, 6, 6); sx.globalAlpha = 1; }
      }
      gx.drawImage(gbase, 0, 0, 1024, 1024);
      gx.globalAlpha = 0.5;
      gx.imageSmoothingEnabled = true;
      gx.drawImage(shadowCan, 0, 0, 1024, 1024);
      gx.globalAlpha = 1;
      groundTex.needsUpdate = true;
      shadowsDirty = false;
    }

    // outside the frame: grass, dark bushes, scattered rocks
    var outside = new THREE.Mesh(keep(new THREE.PlaneBufferGeometry(200, 200)), keep(new THREE.MeshLambertMaterial({ map: keep(outsideTexture()) })));
    outside.rotation.x = -Math.PI / 2; outside.position.y = -0.02;
    group.add(outside);

    // steel frame around the field
    var frameTex = keep(steelTexture());
    frameTex.wrapS = frameTex.wrapT = THREE.RepeatWrapping;
    var frameMat = keep(new THREE.MeshPhongMaterial({ map: frameTex, color: 0x5f6670, shininess: 20, specular: 0x1a1a1a }));
    [[0, -H - 0.6, N + 2.4, 1.2], [0, H + 0.6, N + 2.4, 1.2], [-H - 0.6, 0, 1.2, N], [H + 0.6, 0, 1.2, N]].forEach(function (f) {
      var geo = keep(new THREE.BoxBufferGeometry(f[2], 0.9, f[3]));
      var uv = geo.attributes.uv;
      for (var k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * Math.max(f[2], f[3]) / 1.2, uv.getY(k));
      var m = new THREE.Mesh(geo, frameMat);
      m.position.set(f[0], 0.45, f[1]);
      group.add(m);
    });

    // bricks and steel: one instance per cell, shown or hidden
    var dummy = new THREE.Object3D(), zero = new THREE.Matrix4().makeScale(0, 0, 0);
    var brickMat = keep(new THREE.MeshLambertMaterial({ map: keep(brickTexture()) }));
    var bricks = new THREE.InstancedMesh(keep(new THREE.BoxBufferGeometry(1, BRICK_H, 1)), brickMat, N * N);
    var steelMat = keep(new THREE.MeshPhongMaterial({ map: keep(steelTexture()), color: 0xa9b1bb, shininess: 24, specular: 0x262626 }));
    var steel = new THREE.InstancedMesh(keep(new THREE.BoxBufferGeometry(0.98, STEEL_H, 0.98)), steelMat, N * N);
    var tint = new THREE.Color();
    var r = rnd(17);
    for (i = 0; i < N * N; i++) {
      var k2 = 0.86 + r() * 0.14;
      tint.setRGB(k2, k2 * (0.96 + r() * 0.04), k2);
      bricks.setColorAt(i, tint);
    }
    bricks.instanceColor.needsUpdate = true;
    group.add(bricks); group.add(steel);

    function showCell(cx_, cy_, v) {
      var k = cy_ * N + cx_;
      if (v === C.BRICK) { dummy.position.set(cx(cx_), BRICK_H / 2, cx(cy_)); dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix(); bricks.setMatrixAt(k, dummy.matrix); }
      else bricks.setMatrixAt(k, zero);
      if (v === C.STEEL) { dummy.position.set(cx(cx_), STEEL_H / 2, cx(cy_)); dummy.scale.set(1, 1, 1); dummy.updateMatrix(); steel.setMatrixAt(k, dummy.matrix); }
      else steel.setMatrixAt(k, zero);
      bricks.instanceMatrix.needsUpdate = true;
      steel.instanceMatrix.needsUpdate = true;
    }
    for (y = 0; y < N; y++) for (x = 0; x < N; x++) showCell(x, y, g[y * N + x]);

    // water and ice: static, merged quads with world-space texture coordinates (seamless)
    function flat(type, yy, mat) {
      var pos = [], uv = [], nor = [], idx = [], n = 0;
      for (y = 0; y < N; y++) for (x = 0; x < N; x++) {
        if (g[y * N + x] !== type) continue;
        var x0 = x - H, z0 = y - H;
        pos.push(x0, yy, z0, x0 + 1, yy, z0, x0, yy, z0 + 1, x0 + 1, yy, z0 + 1);
        uv.push(x / 3, -y / 3, (x + 1) / 3, -y / 3, x / 3, -(y + 1) / 3, (x + 1) / 3, -(y + 1) / 3);
        nor.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0);
        idx.push(n, n + 2, n + 1, n + 1, n + 2, n + 3);
        n += 4;
      }
      if (!n) return null;
      var geo = keep(new THREE.BufferGeometry());
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      geo.setIndex(idx);
      var m = new THREE.Mesh(geo, mat);
      group.add(m);
      return m;
    }
    var waterTex = keep(waterTexture());
    var water = flat(C.WATER, 0.03, keep(new THREE.MeshPhongMaterial({ map: waterTex, shininess: 30, specular: 0x23384a, emissive: 0x0a2240 })));
    var iceTex = keep(iceTexture());
    flat(C.ICE, 0.02, keep(new THREE.MeshPhongMaterial({ map: iceTex, color: 0x86a6b8, shininess: 30, specular: 0x333333 })));
    // water edges: a dark bank line where water meets ground
    if (water) {
      var bank = [];
      for (y = 0; y < N; y++) for (x = 0; x < N; x++) {
        if (g[y * N + x] !== C.WATER) continue;
        [[0, -1], [1, 0], [0, 1], [-1, 0]].forEach(function (d) {
          var nx = x + d[0], ny = y + d[1];
          if (nx < 0 || ny < 0 || nx >= N || ny >= N || g[ny * N + nx] === C.WATER) return;
          bank.push({ g: Models.box(d[0] ? 0.08 : 1, 0.1, d[0] ? 1 : 0.08), pos: [cx(x) + d[0] * 0.46, 0.05, cx(y) + d[1] * 0.46], color: 0x6b5a44 });
        });
      }
      if (bank.length) group.add(new THREE.Mesh(keep(Models.merge(bank)), keep(new THREE.MeshLambertMaterial({ vertexColors: true }))));
    }

    // trees: inside the field (hide tanks) and around it (scenery)
    var bushGeo = keep(bushGeometry());
    var bushMat = keep(new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
    var spots = [];
    for (y = 0; y < N; y++) for (x = 0; x < N; x++) if (g[y * N + x] === C.TREES) spots.push([cx(x), cx(y), 0.9 + r() * 0.25, true]);
    for (i = 0; i < 70; i++) {
      var side = i % 2 ? 1 : -1, ox = side * (H + 2 + r() * 14), oz = (r() - 0.5) * (N + 14);
      if (i % 5 === 0) { ox = (r() - 0.5) * (N + 20); oz = (r() < 0.5 ? -1 : 1) * (H + 2.5 + r() * 6); }
      spots.push([ox, oz, 1.3 + r() * 1.3, false]);
    }
    var trees = new THREE.InstancedMesh(bushGeo, bushMat, spots.length);
    spots.forEach(function (s, k) {
      dummy.position.set(s[0], 0, s[1]); dummy.rotation.set(0, r() * 6.28, 0); dummy.scale.set(s[2], s[3] ? 1.05 : s[2], s[2]); dummy.updateMatrix();
      trees.setMatrixAt(k, dummy.matrix);
      var gg = 0.8 + r() * 0.3; tint.setRGB(gg * (s[3] ? 1 : 0.75), gg * (s[3] ? 1 : 0.8), gg * (s[3] ? 1 : 0.7));
      trees.setColorAt(k, tint);
    });
    trees.instanceColor.needsUpdate = true;
    group.add(trees);

    // rocks outside the frame
    var rocks = [];
    for (i = 0; i < 26; i++) {
      var sd = i % 2 ? 1 : -1, rs = 0.3 + r() * 0.7;
      rocks.push({ g: new THREE.DodecahedronBufferGeometry(1, 0), pos: [sd * (H + 1.8 + r() * 12), rs * 0.4, (r() - 0.5) * (N + 6)], rot: [r() * 3, r() * 3, r() * 3], scale: [rs * 1.3, rs * 0.8, rs], color: 0x7b7a72 });
    }
    group.add(new THREE.Mesh(keep(Models.merge(rocks)), keep(new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }))));

    // spawn pads: a team coloured ring painted on the ground
    var padGeo = keep(new THREE.RingBufferGeometry(0.75, 0.95, 32));
    padGeo.rotateX(-Math.PI / 2);
    sim.map.spawns.forEach(function (s, k) {
      var m = new THREE.Mesh(padGeo, keep(new THREE.MeshBasicMaterial({ color: colors[k], transparent: true, opacity: 0.45, depthWrite: false })));
      m.position.set(s.x + 1 - H, 0.025, s.y + 1 - H);
      group.add(m);
    });

    // bases
    var bases = sim.bases.map(function (b, k) {
      var m = Models.base(colors[k]);
      m.group.position.set(b.x + 1 - H, 0, b.y + 1 - H);
      if (k === 1) m.group.rotation.y = Math.PI;
      group.add(m.group);
      return m;
    });

    bakeShadows();

    // fortress: the ring blinks between steel and brick in its last seconds
    var blinkT = 0, blinking = [false, false];
    var arena = {
      group: group, bases: bases,
      cell: function (x_, y_, v) { showCell(x_, y_, v); if (v !== C.TREES) shadowsDirty = true; },
      update: function (dt, clock) {
        waterTex.offset.set(clock * 0.05, clock * 0.03);
        bases.forEach(function (b) { b.update(dt, clock); });
        blinkT -= dt;
        if (blinkT <= 0) { blinkT = 0.3; if (shadowsDirty) bakeShadows(); }
        for (var k = 0; k < 2; k++) {
          var f = sim.fort[k], was = blinking[k], show = Math.floor(clock * 4) % 2 === 0;
          blinking[k] = f.t > 0 && f.t < 4;
          if (blinking[k]) {
            sim.map.rings[k].forEach(function (c) { if (g[c[1] * N + c[0]] === C.STEEL) showCell(c[0], c[1], show ? C.BRICK : C.STEEL); });
          } else if (was) {
            sim.map.rings[k].forEach(function (c) { showCell(c[0], c[1], g[c[1] * N + c[0]]); });   // fortified again: steel for good
          }
        }
      },
      dispose: function () {
        scene.remove(group);
        bases.forEach(function (b) { b.group.traverse(function (o) { if (o.material && o.material.dispose) o.material.dispose(); }); b.body.geometry.dispose(); b.ruin.geometry.dispose(); });
        disposables.forEach(function (d) { if (d && d.dispose) d.dispose(); });
        bricks.dispose && bricks.dispose(); steel.dispose && steel.dispose(); trees.dispose && trees.dispose();
      }
    };
    return arena;
  }

  /* a small top view of a map for the lobby cards */
  function preview(name, size) {
    var m = Maps.build(name), c = Models.canvas(size, size), x = c.getContext('2d'), s = size / N;
    var col = {}; col[C.BRICK] = '#b5502f'; col[C.STEEL] = '#c9d0d8'; col[C.WATER] = '#2a77c4'; col[C.TREES] = '#3f9a3a'; col[C.ICE] = '#bfe3f2';
    x.fillStyle = '#2f2e29'; x.fillRect(0, 0, size, size);
    for (var yy = 0; yy < N; yy++) for (var xx = 0; xx < N; xx++) {
      var v = m.g[yy * N + xx];
      if (col[v]) { x.fillStyle = col[v]; x.fillRect(xx * s, yy * s, Math.ceil(s), Math.ceil(s)); }
    }
    x.fillStyle = '#ffc933'; x.fillRect(12 * s, 24 * s, 2 * s, 2 * s);
    x.fillStyle = '#3ddc84'; x.fillRect(12 * s, 0, 2 * s, 2 * s);
    return c;
  }

  return { build: build, preview: preview, H: H };
})();
