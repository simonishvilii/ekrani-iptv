/*
 * 3D models, all built in code (no model files): tanks (player and the four raider kinds, with the
 * upgrades of the star levels), the bases (HQ bunkers), bonus icons and small shared textures.
 * Every tank is two meshes: the body (all parts merged, vertex colours) and both tracks (a scrolling
 * texture), so a tank costs two draw calls.
 * A tank model faces -z (up the screen); one cell = 1 unit.
 */
var Models = (function () {
  'use strict';

  var geoCache = {};
  function box(w, h, d) { var k = 'b' + w + ',' + h + ',' + d; return geoCache[k] || (geoCache[k] = new THREE.BoxBufferGeometry(w, h, d)); }
  function cyl(rt, rb, h, seg) { var k = 'c' + rt + ',' + rb + ',' + h + ',' + seg; return geoCache[k] || (geoCache[k] = new THREE.CylinderBufferGeometry(rt, rb, h, seg)); }

  /* merge parts { g, pos [x,y,z], rot [x,y,z], scale, color (hex), paint (bool) } into one geometry with colours */
  var _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color();
  function merge(parts) {
    var pos = [], nor = [], col = [], paint = [];
    parts.forEach(function (pt) {
      var g = pt.g.index ? pt.g.toNonIndexed() : pt.g.clone();
      _e.set(pt.rot ? pt.rot[0] : 0, pt.rot ? pt.rot[1] : 0, pt.rot ? pt.rot[2] : 0);
      _q.setFromEuler(_e);
      _p.set(pt.pos[0], pt.pos[1], pt.pos[2]);
      var sc = pt.scale || [1, 1, 1];
      _s.set(sc[0], sc[1], sc[2]);
      _m.compose(_p, _q, _s);
      g.applyMatrix4(_m);
      var P = g.attributes.position.array, Nn = g.attributes.normal.array;
      _c.setHex(pt.color);
      for (var i = 0; i < P.length; i += 3) {
        pos.push(P[i], P[i + 1], P[i + 2]);
        nor.push(Nn[i], Nn[i + 1], Nn[i + 2]);
        // a little shade by height: lower parts darker (cheap ambient occlusion)
        var ao = Math.min(1, 0.72 + P[i + 1] * 0.35);
        col.push(_c.r * ao, _c.g * ao, _c.b * ao);
        paint.push(pt.paint || 0);     // 1 paint, 2 darker paint (fenders), 0 fixed colour
      }
      g.dispose();
    });
    var out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    out.userData.paint = paint;
    out.userData.ao = pos.filter(function (v, i) { return i % 3 === 1; }).map(function (y) { return Math.min(1, 0.72 + y * 0.35); });
    out.computeBoundingSphere();
    return out;
  }
  /* repaint the painted parts of a merged geometry */
  function repaint(geo, hex, dark) {
    var c = new THREE.Color(hex), col = geo.attributes.color.array, paint = geo.userData.paint, ao = geo.userData.ao;
    for (var i = 0; i < paint.length; i++) {
      if (!paint[i]) continue;
      var k = paint[i] === 2 ? dark : 1;
      col[i * 3] = c.r * ao[i] * k; col[i * 3 + 1] = c.g * ao[i] * k; col[i * 3 + 2] = c.b * ao[i] * k;
    }
    geo.attributes.color.needsUpdate = true;
  }

  function canvas(w, h) { var c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
  function shade(hex, k) { var c = new THREE.Color(hex); c.multiplyScalar(k); return c.getHex(); }

  /* track links: a grid of dark plates that scrolls when the tank moves */
  var treadTex = null;
  function tread() {
    if (treadTex) return treadTex;
    var c = canvas(32, 32), x = c.getContext('2d');
    x.fillStyle = '#1c1d20'; x.fillRect(0, 0, 32, 32);
    for (var i = 0; i < 4; i++) {
      x.fillStyle = '#3a3c41'; x.fillRect(0, i * 8 + 1, 32, 5);
      x.fillStyle = '#55585e'; x.fillRect(0, i * 8 + 1, 32, 1);
    }
    treadTex = new THREE.CanvasTexture(c);
    treadTex.wrapS = treadTex.wrapT = THREE.RepeatWrapping;
    return treadTex;
  }

  /* ---------- tanks ---------- */
  var METAL = 0x2c2f35, DARK = 0x1b1d21;

  function tankParts(kind, level, color) {
    var P = [], dark = shade(color, 0.62);
    function add(g, pos, col, paint, rot, scale) { P.push({ g: g, pos: pos, color: col, paint: paint, rot: rot, scale: scale }); }
    var w = 1.05, len = 1.62, hullY = 0.55, tr = 0.66, tw = 0.44, turR = 0.42, turY = 0.88, barL = 0.78, twin = false, skirts = false, boxTurret = false, s = 1;
    if (kind === 'player') {
      if (level >= 1) barL = 0.95;
      if (level >= 2) twin = true;
      if (level >= 3) { skirts = true; turR = 0.47; }
    } else if (kind === 'scout') { s = 0.92; barL = 0.7; }
    else if (kind === 'runner') { len = 1.75; hullY = 0.48; turR = 0.34; turY = 0.78; barL = 0.85; tw = 0.4; }
    else if (kind === 'gunner') { boxTurret = true; barL = 1.12; }
    else if (kind === 'heavy') { w = 1.2; tr = 0.72; turR = 0.5; twin = true; skirts = true; barL = 0.85; }

    // hull and fenders
    add(box(1.84, 0.07, 1.86), [0, 0.43, 0], dark, 2);
    add(box(w, 0.34, len), [0, hullY, 0.02], color, 1);
    add(box(w * 0.92, 0.08, 0.42), [0, hullY + 0.06, -len / 2 - 0.06], color, 1, [0.62, 0, 0]);   // sloped front plate
    add(box(w * 0.7, 0.05, 0.42), [0, hullY + 0.19, len / 2 - 0.3], DARK, 0);                     // engine grille
    add(box(0.16, 0.12, 0.1), [w / 2 - 0.12, hullY + 0.1, -len / 2 + 0.05], 0xffe9b0, 0);         // lamps
    add(box(0.16, 0.12, 0.1), [-w / 2 + 0.12, hullY + 0.1, -len / 2 + 0.05], 0xffe9b0, 0);
    add(box(0.5, 0.14, 0.14), [0, hullY + 0.12, len / 2 + 0.02], METAL, 0);                       // exhaust box
    // road wheels on the outer side of each track (hidden by the skirts on armoured tanks)
    if (!skirts) {
      for (var wi = 0; wi < 5; wi++) {
        var wz = -0.66 + wi * 0.33;
        add(cyl(0.15, 0.15, 0.05, 10), [tr + tw / 2 + 0.02, 0.2, wz], 0x4a4d54, 0, [0, 0, Math.PI / 2]);
        add(cyl(0.15, 0.15, 0.05, 10), [-tr - tw / 2 - 0.02, 0.2, wz], 0x4a4d54, 0, [0, 0, Math.PI / 2]);
        add(cyl(0.06, 0.06, 0.07, 6), [tr + tw / 2 + 0.03, 0.2, wz], 0x8a8f99, 0, [0, 0, Math.PI / 2]);
        add(cyl(0.06, 0.06, 0.07, 6), [-tr - tw / 2 - 0.03, 0.2, wz], 0x8a8f99, 0, [0, 0, Math.PI / 2]);
      }
    }
    if (skirts) {
      add(box(0.06, 0.24, 1.66), [0.93, 0.36, 0], dark, 2);
      add(box(0.06, 0.24, 1.66), [-0.93, 0.36, 0], dark, 2);
    }
    if (kind === 'runner') {
      add(box(0.12, 0.02, len * 0.9), [0.24, hullY + 0.18, 0], 0xf2f2f2, 0);
      add(box(0.12, 0.02, len * 0.9), [-0.24, hullY + 0.18, 0], 0xf2f2f2, 0);
    }
    // turret
    if (boxTurret) {
      add(box(0.78, 0.3, 0.86), [0, turY, 0.08], color, 1);
      add(box(0.6, 0.06, 0.5), [0, turY + 0.18, 0.12], dark, 2);
    } else {
      add(cyl(turR * 0.84, turR, 0.3, 14), [0, turY, 0.05], color, 1);
      add(cyl(turR * 0.6, turR * 0.84, 0.06, 14), [0, turY + 0.18, 0.05], dark, 2);
    }
    add(box(0.34, 0.24, 0.22), [0, turY, -turR + 0.02], dark, 2);                                  // gun mantlet
    add(cyl(0.13, 0.14, 0.07, 10), [0.14, turY + 0.2, 0.18], dark, 2);                             // hatch
    if (kind === 'heavy' || level >= 3) add(cyl(0.012, 0.012, 0.8, 4), [-0.26, turY + 0.5, 0.3], DARK, 0);   // antenna
    // gun(s)
    var gx = twin ? [-0.11, 0.11] : [0];
    gx.forEach(function (x) {
      add(cyl(0.065, 0.08, barL, 10), [x, turY + 0.02, -turR - barL / 2 + 0.05], METAL, 0, [Math.PI / 2, 0, 0]);
      add(cyl(0.1, 0.1, 0.14, 10), [x, turY + 0.02, -turR - barL + 0.02], DARK, 0, [Math.PI / 2, 0, 0]);
    });
    if (s !== 1) P.forEach(function (p) { p.pos = [p.pos[0] * s, p.pos[1] * s, p.pos[2] * s]; p.scale = [s, s, s]; });
    return { parts: P, tw: tw, tr: tr, s: s };
  }

  var treadGeo = {};
  function treads(tw, tr, s) {
    var k = tw + ',' + tr + ',' + s;
    if (treadGeo[k]) return treadGeo[k];
    var g1 = new THREE.BoxBufferGeometry(tw * s, 0.4 * s, 1.84 * s);
    var parts = [g1.clone().translate(tr * s, 0.21 * s, 0), g1.clone().translate(-tr * s, 0.21 * s, 0)];
    // merge with uvs (treads need the texture)
    var pos = [], nor = [], uv = [];
    parts.forEach(function (g) {
      var n = g.toNonIndexed();
      pos = pos.concat(Array.prototype.slice.call(n.attributes.position.array));
      nor = nor.concat(Array.prototype.slice.call(n.attributes.normal.array));
      // the links run along the track on every face: v follows z (the texture scrolls in v)
      var P = n.attributes.position.array;
      for (var i = 0; i < P.length; i += 3) uv.push((P[i] + P[i + 1]) * 1.2, P[i + 2] / s * 1.1);
    });
    var out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    treadGeo[k] = out;
    return out;
  }

  var shadowTex = null;
  function blobTexture() {
    if (shadowTex) return shadowTex;
    var c = canvas(64, 64), x = c.getContext('2d');
    var gr = x.createRadialGradient(32, 32, 4, 32, 32, 31);
    gr.addColorStop(0, 'rgba(0,0,0,0.75)'); gr.addColorStop(0.55, 'rgba(0,0,0,0.45)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
    shadowTex = new THREE.CanvasTexture(c);
    return shadowTex;
  }
  var blobGeo = null, blobMat = null;
  function blob(size) {
    if (!blobGeo) {
      blobGeo = new THREE.PlaneBufferGeometry(1, 1); blobGeo.rotateX(-Math.PI / 2);
      blobMat = new THREE.MeshBasicMaterial({ map: blobTexture(), transparent: true, depthWrite: false });
    }
    var m = new THREE.Mesh(blobGeo, blobMat);
    m.scale.set(size, 1, size);
    m.position.y = 0.03;
    m.renderOrder = 1;
    return m;
  }

  /* a tank: { group, body, tracks, mat, treadMat, setPaint(hex), rebuild(level) } */
  function tank(kind, level, color) {
    var group = new THREE.Group();
    var mat = new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 38, specular: 0x2a2a2a });
    var treadMat = new THREE.MeshLambertMaterial({ map: tread().clone() });
    treadMat.map.needsUpdate = true;
    var o = { group: group, mat: mat, treadMat: treadMat, color: color, body: null, tracks: null, kind: kind, level: level };
    var inner = new THREE.Group();     // turns with the tank; the group itself carries the position
    group.add(inner);
    o.inner = inner;
    o.rebuild = function (lv) {
      if (o.body) { inner.remove(o.body); o.body.geometry.dispose(); }
      if (o.tracks) inner.remove(o.tracks);
      var tp = tankParts(kind, lv, o.color);
      o.body = new THREE.Mesh(merge(tp.parts), mat);
      o.tracks = new THREE.Mesh(treads(tp.tw, tp.tr, tp.s), treadMat);
      inner.add(o.body); inner.add(o.tracks);
      o.level = lv;
    };
    o.setPaint = function (hex) { if (hex !== o.paint) { o.paint = hex; repaint(o.body.geometry, hex, 0.62); } };
    o.rebuild(level);
    o.paint = color;
    var sh = blob(2.7);
    group.add(sh);
    o.shadow = sh;
    return o;
  }
  function disposeTank(o) {
    if (o.body) o.body.geometry.dispose();
    o.mat.dispose();
    o.treadMat.map.dispose(); o.treadMat.dispose();
  }

  /* ---------- bases ---------- */
  function starShape(r1, r2) {
    var s = new THREE.Shape();
    for (var i = 0; i < 10; i++) {
      var a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? r2 : r1;
      if (i) s.lineTo(Math.cos(a) * r, Math.sin(a) * r); else s.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    s.closePath();
    return s;
  }
  var starGeo = null;
  function base(color) {
    var group = new THREE.Group();
    var concrete = 0x9a9890, dark = 0x5c5b57;
    var parts = [
      { g: box(1.96, 0.12, 1.96), pos: [0, 0.06, 0], color: dark },
      { g: cyl(0.72, 0.86, 0.5, 8), pos: [0, 0.37, 0], color: concrete },
      { g: cyl(0.74, 0.74, 0.09, 8), pos: [0, 0.5, 0], color: color, paint: 1 },
      { g: cyl(0.5, 0.66, 0.16, 8), pos: [0, 0.68, 0], color: concrete },
      { g: box(0.46, 0.08, 0.06), pos: [0, 0.42, -0.79], color: 0x111111 },     // firing slits
      { g: box(0.46, 0.08, 0.06), pos: [0, 0.42, 0.79], color: 0x111111 },
      { g: box(0.06, 0.08, 0.46), pos: [0.79, 0.42, 0], color: 0x111111 },
      { g: box(0.06, 0.08, 0.46), pos: [-0.79, 0.42, 0], color: 0x111111 },
      { g: cyl(0.025, 0.03, 1.5, 6), pos: [0.78, 0.8, 0.78], color: 0xd8d8d8 }     // flag pole
    ];
    var mat = new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 12, specular: 0x111111 });
    var body = new THREE.Mesh(merge(parts), mat);
    group.add(body);
    if (!starGeo) {
      starGeo = new THREE.ExtrudeBufferGeometry(starShape(0.42, 0.18), { depth: 0.1, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 1 });
      starGeo.center();
    }
    var starMat = new THREE.MeshPhongMaterial({ color: color, emissive: shade(color, 0.25), shininess: 90, specular: 0x888888 });
    var star = new THREE.Mesh(starGeo, starMat);
    star.position.y = 1.18;
    group.add(star);
    var flagMat = new THREE.MeshLambertMaterial({ color: color, side: THREE.DoubleSide });
    var flagGeo = new THREE.PlaneBufferGeometry(0.62, 0.38, 6, 1);
    var flag = new THREE.Mesh(flagGeo, flagMat);
    flag.position.set(0.78 - 0.31, 1.36, 0.78);
    group.add(flag);
    // the ruin, shown when the base is destroyed
    var ruinParts = [];
    for (var i = 0; i < 9; i++) {
      var a = i / 9 * Math.PI * 2;
      ruinParts.push({ g: box(0.34 + (i % 3) * 0.08, 0.16 + (i % 2) * 0.12, 0.3), pos: [Math.cos(a) * 0.55, 0.12 + (i % 2) * 0.05, Math.sin(a) * 0.55], rot: [0.3 * (i % 3), a, 0.2], color: i % 2 ? 0x55534e : 0x403e3a });
    }
    ruinParts.push({ g: box(1.96, 0.12, 1.96), pos: [0, 0.06, 0], color: 0x2a2826 });
    var ruin = new THREE.Mesh(merge(ruinParts), new THREE.MeshLambertMaterial({ vertexColors: true }));
    ruin.visible = false;
    group.add(ruin);
    var shadow = blob(2.9);
    group.add(shadow);
    var t0 = Math.random() * 6;
    var b = {
      group: group, star: star, flag: flag, body: body, ruin: ruin, mat: mat, starMat: starMat, flash: 0, dead: false,
      update: function (dt, clock) {
        star.rotation.y += dt * 1.2;
        star.position.y = 1.18 + Math.sin(clock * 2 + t0) * 0.05;
        // the flag waves: bend the free end of the cloth
        var p = flagGeo.attributes.position;
        for (var i = 0; i < p.count; i++) {
          var u = (p.getX(i) + 0.31) / 0.62;
          p.setZ(i, Math.sin(clock * 6 + u * 4 + t0) * 0.07 * (1 - u));
        }
        p.needsUpdate = true;
        if (b.flash > 0) {
          b.flash = Math.max(0, b.flash - dt);
          mat.emissive.setRGB(b.flash * 1.4, b.flash * 0.25, 0);
        }
      },
      hit: function () { b.flash = 0.6; },
      destroy: function () {
        b.dead = true; body.visible = false; star.visible = false; flag.visible = false; ruin.visible = true;
        mat.emissive.setRGB(0, 0, 0);
      }
    };
    return b;
  }

  /* ---------- bonus icons (canvas, drawn on a sprite) ---------- */
  var ICON_BG = { helmet: '#3d8bff', star: '#ffc933', grenade: '#ff5a4a', clock: '#2fc4d6', shovel: '#9aa5b5', shovel2: '#ffb43d', tank: '#3ddc84' };
  var iconCache = {};
  function icon(type) {
    if (iconCache[type]) return iconCache[type];
    var S = 128, c = canvas(S, S), x = c.getContext('2d');
    function rr(px, py, w, h, r) { x.beginPath(); x.moveTo(px + r, py); x.arcTo(px + w, py, px + w, py + h, r); x.arcTo(px + w, py + h, px, py + h, r); x.arcTo(px, py + h, px, py, r); x.arcTo(px, py, px + w, py, r); x.closePath(); }
    // plate
    rr(6, 6, S - 12, S - 12, 26);
    var gr = x.createLinearGradient(0, 6, 0, S - 6);
    gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.08, ICON_BG[type]); gr.addColorStop(1, shadeCss(ICON_BG[type], 0.55));
    x.fillStyle = gr; x.fill();
    x.lineWidth = 6; x.strokeStyle = 'rgba(255,255,255,0.9)'; x.stroke();
    x.save(); x.translate(S / 2, S / 2);
    x.fillStyle = '#fff'; x.strokeStyle = '#fff'; x.lineCap = 'round'; x.lineJoin = 'round';
    x.shadowColor = 'rgba(0,0,0,0.45)'; x.shadowBlur = 6; x.shadowOffsetY = 3;
    switch (type) {
      case 'helmet':
        x.beginPath(); x.arc(0, 10, 34, Math.PI, 0); x.lineTo(42, 18); x.lineTo(-42, 18); x.closePath(); x.fill();
        x.fillStyle = shadeCss(ICON_BG[type], 0.7); x.fillRect(-30, 4, 60, 6);
        break;
      case 'star':
        starPath(x, 40, 17); x.fill();
        break;
      case 'grenade':
        x.beginPath(); x.arc(0, 10, 30, 0, Math.PI * 2); x.fill();
        x.fillRect(-10, -30, 20, 14);
        x.lineWidth = 7; x.beginPath(); x.moveTo(10, -26); x.quadraticCurveTo(34, -34, 30, -6); x.stroke();
        x.fillStyle = shadeCss(ICON_BG[type], 0.75);
        x.fillRect(-30, 6, 60, 5); x.fillRect(-2, -18, 5, 56);
        break;
      case 'clock':
        x.beginPath(); x.arc(0, 4, 36, 0, Math.PI * 2); x.fill();
        x.strokeStyle = shadeCss(ICON_BG[type], 0.6); x.lineWidth = 7;
        x.beginPath(); x.moveTo(0, 4); x.lineTo(0, -20); x.moveTo(0, 4); x.lineTo(17, 14); x.stroke();
        x.fillStyle = '#fff'; x.fillRect(-8, -42, 16, 8);
        break;
      case 'shovel': case 'shovel2':
        x.rotate(-0.6);
        x.fillRect(-5, -44, 10, 52);
        x.lineWidth = 7; x.beginPath(); x.moveTo(-14, -44); x.lineTo(14, -44); x.stroke();
        x.beginPath(); x.moveTo(-20, 6); x.lineTo(20, 6); x.lineTo(20, 26); x.quadraticCurveTo(0, 50, -20, 26); x.closePath(); x.fill();
        x.rotate(0.6);
        x.font = '700 34px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
        x.fillStyle = '#10131c'; x.shadowBlur = 0; x.shadowOffsetY = 0;
        x.beginPath(); x.arc(30, 30, 20, 0, Math.PI * 2); x.fillStyle = '#fff'; x.fill();
        x.fillStyle = '#10131c'; x.fillText(type === 'shovel2' ? '2' : '1', 30, 32);
        break;
      case 'tank':
        x.fillRect(-36, -2, 72, 24);
        x.fillRect(-22, -20, 40, 20);
        x.fillRect(14, -14, 30, 8);
        x.fillStyle = shadeCss(ICON_BG[type], 0.6);
        for (var i = 0; i < 5; i++) { x.beginPath(); x.arc(-28 + i * 14, 10, 5, 0, Math.PI * 2); x.fill(); }
        break;
    }
    x.restore();
    var tex = new THREE.CanvasTexture(c);
    iconCache[type] = tex;
    return tex;
  }
  function starPath(x, r1, r2) {
    x.beginPath();
    for (var i = 0; i < 10; i++) {
      var a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? r2 : r1;
      if (i) x.lineTo(Math.cos(a) * r, Math.sin(a) * r + 4); else x.moveTo(Math.cos(a) * r, Math.sin(a) * r + 4);
    }
    x.closePath();
  }
  function shadeCss(hex, k) {
    var n = parseInt(hex.slice(1), 16), r = Math.round(((n >> 16) & 255) * k), g = Math.round(((n >> 8) & 255) * k), b = Math.round((n & 255) * k);
    return 'rgb(' + r + ',' + g + ',' + b + ')';
  }

  /* a glow (white radial gradient), shared by sprites and rings */
  var glowTex = null;
  function glow() {
    if (glowTex) return glowTex;
    var c = canvas(64, 64), x = c.getContext('2d');
    var gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.3, 'rgba(255,255,255,0.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
    glowTex = new THREE.CanvasTexture(c);
    return glowTex;
  }
  /* the sparkle shown where a tank is about to appear */
  var sparkTex = null;
  function sparkle() {
    if (sparkTex) return sparkTex;
    var c = canvas(128, 128), x = c.getContext('2d');
    x.translate(64, 64);
    var gr = x.createRadialGradient(0, 0, 0, 0, 0, 60);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.2, 'rgba(255,240,200,0.8)'); gr.addColorStop(1, 'rgba(255,200,120,0)');
    x.fillStyle = gr;
    for (var k = 0; k < 2; k++) {
      x.rotate(Math.PI / 4);
      x.beginPath();
      for (var i = 0; i < 8; i++) {
        var a = i * Math.PI / 4, r = i % 2 ? 12 : 62;
        if (i) x.lineTo(Math.cos(a) * r, Math.sin(a) * r); else x.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      x.closePath(); x.fill();
    }
    sparkTex = new THREE.CanvasTexture(c);
    return sparkTex;
  }
  /* shield: a soft hexagon pattern on a bubble */
  var shieldTex = null;
  function shield() {
    if (shieldTex) return shieldTex;
    var c = canvas(128, 128), x = c.getContext('2d');
    x.fillStyle = 'rgba(120,200,255,0.18)'; x.fillRect(0, 0, 128, 128);
    x.strokeStyle = 'rgba(200,240,255,0.95)'; x.lineWidth = 3;
    var r = 16, h = r * Math.sqrt(3);
    for (var row = -1; row < 6; row++) for (var col = -1; col < 6; col++) {
      var cx = col * r * 3 + (row % 2 ? r * 1.5 : 0), cy = row * h / 2;
      x.beginPath();
      for (var i = 0; i < 6; i++) { var a = i * Math.PI / 3; if (i) x.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); else x.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); }
      x.closePath(); x.stroke();
    }
    shieldTex = new THREE.CanvasTexture(c);
    shieldTex.wrapS = shieldTex.wrapT = THREE.RepeatWrapping;
    shieldTex.repeat.set(3, 2);
    return shieldTex;
  }

  return {
    tank: tank, disposeTank: disposeTank, base: base, icon: icon, glow: glow, sparkle: sparkle, shield: shield, blob: blob,
    merge: merge, box: box, cyl: cyl, canvas: canvas, shade: shade, ICON_BG: ICON_BG
  };
})();
