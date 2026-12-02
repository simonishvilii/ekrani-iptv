/*
 * City buses on the street circuit: blue Tbilisi buses driving round in the right-hand lane at city
 * speed, slowing for corners. They are traffic: the AI goes round them, and driving into one hurts
 * (a bus does not move for a car). The mountain track has none.
 */
var Buses = (function () {
  'use strict';

  var HALF_L = 6, HALF_W = 1.28, LANE = -4.2, R = 1.0;

  function part(g, x, y, z, color, list) {
    g.translate(x, y, z);
    g = g.index ? g.toNonIndexed() : g;
    g.deleteAttribute('uv');
    var c = new THREE.Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3);
    for (var i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(a, 3));
    list.push(g);
  }

  function model() {
    var L = [], W = 2.55, len = 12;
    part(new THREE.BoxGeometry(W, 1.15, len), 0, 0.95, 0, 0x1d63c9, L);                 // body
    part(new THREE.BoxGeometry(W * 1.004, 0.14, len * 0.985), 0, 1.5, 0, 0xf2f4f6, L);    // white line
    part(new THREE.BoxGeometry(W * 0.985, 1.12, len * 0.97), 0, 2.13, 0, 0x18212c, L);    // windows
    for (var k = -2; k <= 2; k++) part(new THREE.BoxGeometry(W * 0.995, 1.12, 0.22), 0, 2.13, k * 2.3, 0x1d63c9, L);   // pillars
    part(new THREE.BoxGeometry(W * 0.97, 0.36, len * 0.95), 0, 2.86, 0, 0xeef1f4, L);     // roof
    part(new THREE.BoxGeometry(W * 0.6, 0.3, 2.6), 0, 3.15, 1.2, 0xd8dde2, L);            // roof unit
    part(new THREE.BoxGeometry(W * 0.92, 0.28, 0.06), 0, 2.55, len / 2 + 0.01, 0xffa21f, L); // route display
    part(new THREE.BoxGeometry(W * 0.98, 0.32, 0.12), 0, 0.55, len / 2, 0x2a2d33, L);     // bumpers
    part(new THREE.BoxGeometry(W * 0.98, 0.32, 0.12), 0, 0.55, -len / 2, 0x2a2d33, L);
    [-1, 1].forEach(function (s) {
      part(new THREE.BoxGeometry(0.42, 0.18, 0.06), s * 0.9, 0.85, len / 2 + 0.02, 0xfff6dc, L);   // headlights
      part(new THREE.BoxGeometry(0.3, 0.32, 0.06), s * 1.0, 0.95, -len / 2 - 0.02, 0xd42a22, L);  // tail lights
      [-3.9, 3.6].forEach(function (z) {
        var w = new THREE.CylinderGeometry(0.52, 0.52, 0.34, 10); w.rotateZ(Math.PI / 2);
        part(w, s * 1.12, 0.52, z, 0x1b1b1d, L);
      });
    });
    var total = 0, i;
    for (i = 0; i < L.length; i++) total += L[i].attributes.position.count;
    var pos = new Float32Array(total * 3), col = new Float32Array(total * 3), o = 0;
    for (i = 0; i < L.length; i++) {
      pos.set(L[i].attributes.position.array, o * 3);
      col.set(L[i].attributes.color.array, o * 3);
      o += L[i].attributes.position.count;
    }
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.computeVertexNormals();
    return g;
  }

  function B(scene, tr) {
    this.tr = tr;
    this.list = [];
    var n = tr.style === 'city' ? Math.max(2, Math.round(tr.length / 650)) : 0;
    if (!n) return;
    for (var k = 0; k < n; k++) this.list.push({ along: 0, lat: LANE, v: 0, s: 0, vmax: 12.5 + k * 1.6, x: 0, z: 0, heading: 0, bus: true });
    this.mesh = new THREE.InstancedMesh(model(), new THREE.MeshLambertMaterial({ vertexColors: true }), n);
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
    this.m4 = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.p = new THREE.Vector3(); this.one = new THREE.Vector3(1, 1, 1); this.up = new THREE.Vector3(0, 1, 0);
    this.a = {}; this.b = {};
    this.reset();
  }

  /* spread round the lap, away from the starting grid */
  B.prototype.reset = function () {
    var n = this.list.length;
    for (var k = 0; k < n; k++) {
      var b = this.list[k];
      b.along = this.tr.length * (0.2 + 0.68 * k / Math.max(1, n - 1));
      b.v = 9;
      this.place(b, k);
    }
  };

  B.prototype.place = function (b, k) {
    var tr = this.tr;
    Track.pointAt(tr, b.along - 3, b.lat, this.a);
    Track.pointAt(tr, b.along + 3, b.lat, this.b);
    b.x = (this.a.x + this.b.x) / 2; b.z = (this.a.z + this.b.z) / 2;
    b.heading = Math.atan2(this.b.x - this.a.x, this.b.z - this.a.z);
    b.s = b.v;
    this.q.setFromAxisAngle(this.up, b.heading);
    this.p.set(b.x, 0, b.z);
    this.m4.compose(this.p, this.q, this.one);
    this.mesh.setMatrixAt(k, this.m4);
    this.mesh.instanceMatrix.needsUpdate = true;
  };

  B.prototype.update = function (dt) {
    var tr = this.tr, n = tr.n, L = tr.length;
    for (var k = 0; k < this.list.length; k++) {
      var b = this.list[k];
      // slow for the bends in the next 40 m
      var i0 = Math.floor(b.along / tr.seg), bend = 0;
      for (var j = 0; j < 14; j++) bend = Math.max(bend, tr.bend[(i0 + j) % n]);
      var vt = Math.min(b.vmax, bend > 1e-4 ? Math.sqrt(7 / bend) : b.vmax);
      var dv = vt - b.v;
      b.v += Math.max(-3 * dt, Math.min(1.3 * dt, dv));
      b.along = (b.along + b.v * dt) % L;
      this.place(b, k);
    }
  };

  /* cars bump off the buses' sides and ends; hit(car, nx, nz, speed) for a real crash */
  B.prototype.collide = function (cars, hit) {
    for (var c = 0; c < cars.length; c++) {
      var car = cars[c];
      if (car.air) continue;
      for (var k = 0; k < this.list.length; k++) {
        var b = this.list[k], dx0 = car.x - b.x, dz0 = car.z - b.z;
        if (dx0 * dx0 + dz0 * dz0 > 100) continue;
        var sh = Math.sin(b.heading), ch = Math.cos(b.heading);
        for (var e = -1; e <= 1; e += 2) {
          var px = car.x + Math.sin(car.heading) * 1.1 * e - b.x, pz = car.z + Math.cos(car.heading) * 1.1 * e - b.z;
          var lf = px * sh + pz * ch, ls = px * ch - pz * sh;
          var ef = HALF_L + R, es = HALF_W + R;
          if (Math.abs(lf) >= ef || Math.abs(ls) >= es) continue;
          var pf = ef - Math.abs(lf), ps = es - Math.abs(ls), nx, nz, pen;
          if (ps < pf) { var g = ls >= 0 ? 1 : -1; nx = ch * g; nz = -sh * g; pen = ps; }
          else { var f = lf >= 0 ? 1 : -1; nx = sh * f; nz = ch * f; pen = pf; }
          car.x += nx * pen; car.z += nz * pen;
          var rv = (car.vx - sh * b.v) * nx + (car.vz - ch * b.v) * nz;
          if (rv < 0) {
            car.vx -= nx * rv * 1.45; car.vz -= nz * rv * 1.45;
            car.impact = Math.max(car.impact, -rv);
            car.omega += (Math.random() - 0.5) * -rv * 0.05;
            if (hit) hit(car, nx, nz, -rv);
          }
        }
      }
    }
  };

  B.prototype.dispose = function (scene) {
    if (!this.mesh) return;
    scene.remove(this.mesh);
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  };

  return { create: function (scene, tr) { return new B(scene, tr); } };
})();
