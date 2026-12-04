/*
 * Effects: fire and sparks (additive points), smoke (soft points), debris (small instanced blocks
 * that fly and bounce), floating score numbers, camera shake. Everything comes from fixed pools:
 * nothing is allocated while playing.
 */
var Fx = (function () {
  'use strict';

  var VS = [
    'attribute float size;', 'attribute float alpha;', 'attribute vec3 tint;',
    'uniform float scale;',
    'varying float vA;', 'varying vec3 vC;',
    'void main() {',
    '  vA = alpha; vC = tint;',
    '  vec4 mv = modelViewMatrix * vec4(position, 1.0);',
    '  gl_PointSize = size * scale / -mv.z;',
    '  gl_Position = projectionMatrix * mv;',
    '}'
  ].join('\n');
  var FS_GLOW = [
    'precision mediump float;',
    'varying float vA; varying vec3 vC;',
    'void main() {',
    '  vec2 p = gl_PointCoord - 0.5; float d = dot(p, p) * 4.0;',
    '  if (d > 1.0) discard;',
    '  float a = (1.0 - d); a = a * a;',
    '  gl_FragColor = vec4(vC * (0.6 + a), vA * a);',
    '}'
  ].join('\n');
  var FS_SMOKE = [
    'precision mediump float;',
    'varying float vA; varying vec3 vC;',
    'void main() {',
    '  vec2 p = gl_PointCoord - 0.5; float d = dot(p, p) * 4.0;',
    '  if (d > 1.0) discard;',
    '  float a = smoothstep(1.0, 0.2, d);',
    '  gl_FragColor = vec4(vC * (0.85 + 0.15 * (1.0 - d)), vA * a);',
    '}'
  ].join('\n');

  function Pool(scene, n, additive) {
    this.n = n;
    this.p = [];
    for (var i = 0; i < n; i++) this.p.push({ life: 0 });
    this.next = 0;
    var g = new THREE.BufferGeometry();
    this.pos = new Float32Array(n * 3); this.size = new Float32Array(n); this.alpha = new Float32Array(n); this.tint = new Float32Array(n * 3);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('size', new THREE.BufferAttribute(this.size, 1));
    g.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1));
    g.setAttribute('tint', new THREE.BufferAttribute(this.tint, 3));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 100);
    this.uni = { scale: { value: 800 } };
    var m = new THREE.ShaderMaterial({
      uniforms: this.uni, vertexShader: VS, fragmentShader: additive ? FS_GLOW : FS_SMOKE,
      transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending
    });
    this.geo = g;
    this.points = new THREE.Points(g, m);
    this.points.frustumCulled = false;
    this.points.renderOrder = additive ? 3 : 2;
    scene.add(this.points);
  }
  Pool.prototype.emit = function (o) {
    var q = this.p[this.next];
    this.next = (this.next + 1) % this.n;
    q.x = o.x; q.y = o.y; q.z = o.z;
    q.vx = o.vx || 0; q.vy = o.vy || 0; q.vz = o.vz || 0;
    q.life = q.max = o.life;
    q.s0 = o.s0; q.s1 = o.s1 !== undefined ? o.s1 : o.s0;
    q.a0 = o.a !== undefined ? o.a : 1;
    q.r = o.r; q.g = o.g; q.b = o.b;
    q.r1 = o.r1 !== undefined ? o.r1 : o.r; q.g1 = o.g1 !== undefined ? o.g1 : o.g; q.b1 = o.b1 !== undefined ? o.b1 : o.b;
    q.drag = o.drag || 0; q.grav = o.grav || 0;
  };
  Pool.prototype.update = function (dt) {
    var live = 0;
    for (var i = 0; i < this.n; i++) {
      var q = this.p[i];
      if (q.life <= 0) { this.alpha[i] = 0; this.size[i] = 0; continue; }
      live++;
      q.life -= dt;
      var k = Math.max(0, q.life / q.max), u = 1 - k;
      var dr = Math.exp(-q.drag * dt);
      q.vx *= dr; q.vy = q.vy * dr - q.grav * dt; q.vz *= dr;
      q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt;
      if (q.y < 0.05) { q.y = 0.05; q.vy = Math.abs(q.vy) * 0.3; }
      this.pos[i * 3] = q.x; this.pos[i * 3 + 1] = q.y; this.pos[i * 3 + 2] = q.z;
      this.size[i] = q.s0 + (q.s1 - q.s0) * u;
      this.alpha[i] = q.a0 * (k < 0.3 ? k / 0.3 : 1) * (u < 0.08 ? 0.4 + u / 0.08 * 0.6 : 1);
      this.tint[i * 3] = q.r + (q.r1 - q.r) * u; this.tint[i * 3 + 1] = q.g + (q.g1 - q.g) * u; this.tint[i * 3 + 2] = q.b + (q.b1 - q.b) * u;
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.size.needsUpdate = true;
    this.geo.attributes.alpha.needsUpdate = true;
    this.geo.attributes.tint.needsUpdate = true;
    this.points.visible = live > 0;
  };

  function create(scene) {
    var fire = new Pool(scene, 700, true);
    var smoke = new Pool(scene, 360, false);

    // debris
    var DN = 160;
    var debMat = new THREE.MeshLambertMaterial();
    var deb = new THREE.InstancedMesh(new THREE.BoxBufferGeometry(1, 1, 1), debMat, DN);
    deb.frustumCulled = false;
    scene.add(deb);
    var dp = [], dnext = 0, dummy = new THREE.Object3D(), zero = new THREE.Matrix4().makeScale(0, 0, 0), col = new THREE.Color();
    for (var i = 0; i < DN; i++) { dp.push({ life: 0 }); deb.setMatrixAt(i, zero); deb.setColorAt(i, col.setRGB(1, 1, 1)); }

    function debris(x, y, z, vx, vy, vz, size, hex, life) {
      var q = dp[dnext]; var k = dnext;
      dnext = (dnext + 1) % DN;
      q.x = x; q.y = y; q.z = z; q.vx = vx; q.vy = vy; q.vz = vz; q.s = size; q.life = q.max = life || 1.4;
      q.rx = Math.random() * 6; q.ry = Math.random() * 6; q.wr = (Math.random() - 0.5) * 16;
      deb.setColorAt(k, col.setHex(hex));
      deb.instanceColor.needsUpdate = true;
    }

    // floating score numbers
    var pops = [];
    for (i = 0; i < 6; i++) {
      var cv = Models.canvas(128, 64);
      var tex = new THREE.CanvasTexture(cv);
      var sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
      sp.scale.set(2.4, 1.2, 1); sp.visible = false; sp.renderOrder = 6;
      scene.add(sp);
      pops.push({ cv: cv, tex: tex, sp: sp, life: 0 });
    }
    var popNext = 0;

    var fx = {
      shake: 0,
      setScale: function (s) { fire.uni.scale.value = s; smoke.uni.scale.value = s; },

      explosion: function (x, z, big) {
        var n = big ? 46 : 26, i;
        for (i = 0; i < n; i++) {
          var a = Math.random() * 6.283, sp = (big ? 3 : 2) + Math.random() * (big ? 7 : 4);
          fire.emit({ x: x, y: 0.6, z: z, vx: Math.cos(a) * sp, vy: 1 + Math.random() * (big ? 6 : 4), vz: Math.sin(a) * sp,
            life: 0.35 + Math.random() * 0.4, s0: (big ? 1.6 : 1.1) + Math.random(), s1: 0.2, r: 1, g: 0.95, b: 0.7, r1: 1, g1: 0.35, b1: 0.05, drag: 3.5 });
        }
        fire.emit({ x: x, y: 0.9, z: z, life: 0.22, s0: big ? 7 : 4.5, s1: big ? 4 : 2.5, r: 1, g: 0.62, b: 0.28, a: 0.55 });
        for (i = 0; i < (big ? 18 : 10); i++) {
          smoke.emit({ x: x + (Math.random() - 0.5), y: 0.6 + Math.random(), z: z + (Math.random() - 0.5), vx: (Math.random() - 0.5) * 2, vy: 1.2 + Math.random() * 2, vz: (Math.random() - 0.5) * 2,
            life: 1.2 + Math.random() * 1.2, s0: 1.2, s1: big ? 4.5 : 3, r: 0.28, g: 0.26, b: 0.24, r1: 0.5, g1: 0.49, b1: 0.47, a: 0.75, drag: 1.5 });
        }
        for (i = 0; i < (big ? 16 : 8); i++) {
          var b = Math.random() * 6.283, v = 3 + Math.random() * 5;
          debris(x, 0.8, z, Math.cos(b) * v, 4 + Math.random() * 6, Math.sin(b) * v, 0.12 + Math.random() * 0.16, Math.random() < 0.5 ? 0x2a2c30 : 0x5d5a52, 1.6);
        }
        fx.shake = Math.max(fx.shake, big ? 0.55 : 0.22);
      },

      brick: function (x, z, dir) {
        var bx = [0, 1, 0, -1][dir], bz = [-1, 0, 1, 0][dir];
        for (var i = 0; i < 5; i++) {
          debris(x + (Math.random() - 0.5) * 0.8, 0.4 + Math.random() * 0.3, z + (Math.random() - 0.5) * 0.8,
            bx * (1 + Math.random() * 3) + (Math.random() - 0.5) * 3, 2 + Math.random() * 4, bz * (1 + Math.random() * 3) + (Math.random() - 0.5) * 3,
            0.14 + Math.random() * 0.14, Math.random() < 0.7 ? 0xa4482a : 0x7d6b5b, 1.3);
        }
        for (i = 0; i < 4; i++) smoke.emit({ x: x, y: 0.4, z: z, vx: (Math.random() - 0.5) * 1.5, vy: 0.8 + Math.random(), vz: (Math.random() - 0.5) * 1.5,
          life: 0.7 + Math.random() * 0.5, s0: 0.6, s1: 1.8, r: 0.55, g: 0.42, b: 0.34, a: 0.55, drag: 2 });
      },

      sparks: function (x, y, z, n, r, g, b) {
        for (var i = 0; i < n; i++) {
          var a = Math.random() * 6.283, sp = 2 + Math.random() * 6;
          fire.emit({ x: x, y: y, z: z, vx: Math.cos(a) * sp, vy: 1 + Math.random() * 4, vz: Math.sin(a) * sp, life: 0.2 + Math.random() * 0.3,
            s0: 0.35, s1: 0.05, r: r, g: g, b: b, r1: r, g1: g * 0.5, b1: 0, grav: 12 });
        }
        fire.emit({ x: x, y: y, z: z, life: 0.12, s0: 2.2, s1: 1, r: r, g: g, b: b, a: 0.8 });
      },

      muzzle: function (x, z, dir) {
        var bx = [0, 1, 0, -1][dir], bz = [-1, 0, 1, 0][dir];
        fire.emit({ x: x, y: 0.9, z: z, life: 0.09, s0: 1.6, s1: 0.6, r: 1, g: 0.85, b: 0.45 });
        for (var i = 0; i < 4; i++) fire.emit({ x: x, y: 0.9, z: z, vx: bx * (4 + Math.random() * 4) + (Math.random() - 0.5) * 2, vy: Math.random(), vz: bz * (4 + Math.random() * 4) + (Math.random() - 0.5) * 2,
          life: 0.12, s0: 0.6, s1: 0.1, r: 1, g: 0.7, b: 0.3, drag: 6 });
        smoke.emit({ x: x, y: 0.9, z: z, vx: bx * 1.5, vy: 0.6, vz: bz * 1.5, life: 0.6, s0: 0.5, s1: 1.4, r: 0.6, g: 0.6, b: 0.6, a: 0.4, drag: 2 });
      },

      trail: function (x, z, hot) {
        fire.emit({ x: x, y: 0.88, z: z, life: 0.16, s0: hot ? 0.55 : 0.42, s1: 0.05, r: 1, g: hot ? 0.6 : 0.8, b: hot ? 0.3 : 0.5 });
      },

      cancel: function (x, z) {
        // two bullets meet: a white flash ring
        for (var i = 0; i < 16; i++) {
          var a = i / 16 * 6.283;
          fire.emit({ x: x, y: 0.9, z: z, vx: Math.cos(a) * 7, vy: 0, vz: Math.sin(a) * 7, life: 0.25, s0: 0.5, s1: 0.1, r: 0.8, g: 0.95, b: 1, drag: 5 });
        }
        fire.emit({ x: x, y: 0.9, z: z, life: 0.18, s0: 3, s1: 1, r: 0.85, g: 0.95, b: 1 });
      },

      puff: function (x, y, z, dark, size) {
        smoke.emit({ x: x + (Math.random() - 0.5) * 0.4, y: y, z: z + (Math.random() - 0.5) * 0.4, vx: 0.3 + (Math.random() - 0.5) * 0.4, vy: 1.4 + Math.random(), vz: -0.2,
          life: 2 + Math.random(), s0: size || 0.8, s1: (size || 0.8) * 3.5, r: dark ? 0.12 : 0.45, g: dark ? 0.12 : 0.45, b: dark ? 0.12 : 0.45, r1: dark ? 0.3 : 0.6, g1: dark ? 0.3 : 0.6, b1: dark ? 0.3 : 0.6, a: dark ? 0.75 : 0.45, drag: 0.6 });
      },

      flame: function (x, y, z) {
        fire.emit({ x: x + (Math.random() - 0.5) * 0.5, y: y, z: z + (Math.random() - 0.5) * 0.5, vy: 1.5 + Math.random(), life: 0.45, s0: 0.9, s1: 0.2, r: 1, g: 0.75, b: 0.3, r1: 1, g1: 0.25, b1: 0 });
      },

      burst: function (x, z, r, g, b) {
        for (var i = 0; i < 24; i++) {
          var a = i / 24 * 6.283;
          fire.emit({ x: x, y: 1.2, z: z, vx: Math.cos(a) * 5, vy: 2 + Math.random() * 2, vz: Math.sin(a) * 5, life: 0.5, s0: 0.7, s1: 0.1, r: r, g: g, b: b, drag: 3 });
        }
      },

      exhaust: function (x, z, dir) {
        var bx = [0, 1, 0, -1][dir], bz = [-1, 0, 1, 0][dir];
        smoke.emit({ x: x - bx * 0.95, y: 0.6, z: z - bz * 0.95, vx: -bx * 0.6, vy: 0.7, vz: -bz * 0.6, life: 0.7, s0: 0.3, s1: 0.9, r: 0.4, g: 0.4, b: 0.4, a: 0.3, drag: 1 });
      },

      dust: function (x, z) {
        smoke.emit({ x: x + (Math.random() - 0.5) * 1.4, y: 0.15, z: z + (Math.random() - 0.5) * 1.4, vy: 0.4, life: 0.6, s0: 0.4, s1: 1.1, r: 0.5, g: 0.45, b: 0.36, a: 0.28, drag: 1 });
      },

      popup: function (x, z, text, color) {
        var p = pops[popNext]; popNext = (popNext + 1) % pops.length;
        var c = p.cv.getContext('2d');
        c.clearRect(0, 0, 128, 64);
        c.font = '700 40px "Noto Sans Georgian", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
        c.lineWidth = 7; c.strokeStyle = 'rgba(0,0,0,0.75)'; c.strokeText(text, 64, 34);
        c.fillStyle = color || '#fff'; c.fillText(text, 64, 34);
        p.tex.needsUpdate = true;
        p.sp.position.set(x, 1.6, z); p.sp.visible = true; p.life = 1.1;
        p.sp.material.opacity = 1;
      },

      update: function (dt) {
        fire.update(dt); smoke.update(dt);
        var any = false;
        for (var i = 0; i < DN; i++) {
          var q = dp[i];
          if (q.life <= 0) continue;
          any = true;
          q.life -= dt;
          q.vy -= 22 * dt;
          q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt;
          if (q.y < q.s / 2) { q.y = q.s / 2; q.vy = Math.abs(q.vy) * 0.35; q.vx *= 0.6; q.vz *= 0.6; q.wr *= 0.6; }
          q.rx += q.wr * dt; q.ry += q.wr * 0.7 * dt;
          var s = q.life <= 0 ? 0 : q.s * Math.min(1, q.life / 0.3);
          dummy.position.set(q.x, q.y, q.z); dummy.rotation.set(q.rx, q.ry, 0); dummy.scale.set(s, s, s); dummy.updateMatrix();
          deb.setMatrixAt(i, dummy.matrix);
        }
        deb.instanceMatrix.needsUpdate = true;
        deb.visible = any;
        for (i = 0; i < pops.length; i++) {
          var p = pops[i];
          if (p.life <= 0) continue;
          p.life -= dt;
          p.sp.position.y += dt * 1.2;
          p.sp.material.opacity = Math.min(1, p.life / 0.35);
          if (p.life <= 0) p.sp.visible = false;
        }
        fx.shake = Math.max(0, fx.shake - dt * 1.2);
      },

      clear: function () {
        fire.p.forEach(function (q) { q.life = 0; }); smoke.p.forEach(function (q) { q.life = 0; });
        dp.forEach(function (q, k) { q.life = 0; deb.setMatrixAt(k, zero); });
        deb.instanceMatrix.needsUpdate = true;
        pops.forEach(function (p) { p.life = 0; p.sp.visible = false; });
        fx.shake = 0;
      }
    };
    return fx;
  }

  return { create: create };
})();
