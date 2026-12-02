/*
 * The Tbilisi street circuit: city streets between concrete walls with banners, two stone arch bridges
 * over the river (Mtkvari), a tunnel through a green hill, rows of buildings with windows (old town
 * houses with wooden balconies and pitched roofs on the far bank, the avenue's grand fronts on this
 * side), plane trees, street lamps, and on the skyline the Narikala walls with Kartlis Deda, the TV
 * tower on Mtatsminda, Sameba's golden dome and the Bridge of Peace.
 * Like the mountain track, light is baked into vertex colours (MeshBasicMaterial): cheap on the TV.
 * The buildings carry one shared window texture, multiplied over their colour.
 */
var City = (function () {
  'use strict';

  var lit = World.lit, bake = World.bake, merge = World.mergeGeos, seeded = World.seeded;
  var HAZE = new THREE.Color(0xcdd6df);
  var ROOF_UV = [0.03, 0.45];     // a plain wall texel of the window texture (roofs, balconies)

  function C(h) { return new THREE.Color(h); }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }

  /* ---------- where things are: river band, bridges, tunnel, zebra crossings ---------- */
  function layout(tr) {
    var n = tr.n, L = tr.length, i, k, tmp = {};
    var rivers = tr.sections.filter(function (s) { return s.tag === 'river'; });
    var tun = tr.sections.filter(function (s) { return s.tag === 'tunnel'; })[0] || null;
    var zs = rivers.map(function (s) { return (Track.pointAt(tr, s.d0, 0, tmp).z + Track.pointAt(tr, s.d1, 0, tmp).z) / 2; });
    var zc = zs.length ? zs.reduce(function (a, b) { return a + b; }, 0) / zs.length : -1e5, half = 34;
    var o = { zc: zc, z0: zc - half, z1: zc + half, tun: tun, bridge: new Uint8Array(n), dark: new Float32Array(n), inTun: new Uint8Array(n), crossings: [] };
    for (i = 0; i < n; i++) {
      var d = tr.dist[i];
      for (k = 0; k < rivers.length; k++) if (d >= rivers[k].d0 && d <= rivers[k].d1 && Math.abs(tr.pz[i] - zc) < half + 8) o.bridge[i] = 1;
      if (tun) { var depth = Math.min(d - tun.d0, tun.d1 - d); o.dark[i] = clamp((depth + 4) / 16, 0, 1); o.inTun[i] = depth > -1 ? 1 : 0; }
    }
    o.bridges = rivers.map(function (s) {
      var best = 1e9, bi = 0;
      for (i = 0; i < n; i++) if (tr.dist[i] >= s.d0 && tr.dist[i] <= s.d1 && Math.abs(tr.pz[i] - zc) < best) { best = Math.abs(tr.pz[i] - zc); bi = i; }
      return bi;
    });
    var last = -1e9;
    for (i = 0; i < n; i++) {
      var dd = tr.dist[i];
      if (dd < 90 || dd > L - 80 || dd - last < 260) continue;
      var ok = true;
      for (k = -8; k <= 8; k++) { var j = (i + k + n) % n; if (tr.bend[j] > 1 / 400 || o.bridge[j] || o.dark[j] > 0) ok = false; }
      if (ok) { o.crossings.push(i); last = dd; }
    }
    return o;
  }

  function darkAt(tr, I, along) {
    if (!I.tun) return 0;
    var L = tr.length;
    along = ((along % L) + L) % L;
    return clamp((Math.min(along - I.tun.d0, I.tun.d1 - along) + 4) / 16, 0, 1);
  }

  /* ---------- the road: lanes, kerbs, pavement, zebra crossings, walls ---------- */
  function road(tr, I) {
    var B = new Track.Builder(), n = tr.n, hw = tr.hw, W = tr.wall, y = 0.03, i, k;
    var cols = [
      { a: W + 0.6, b: hw + 0.4, kind: 'walk' },
      { a: hw + 0.4, b: hw, kind: 'kerb' },
      { a: hw, b: hw - 0.35, kind: 'road' },
      { a: hw - 0.35, b: hw - 0.55, kind: 'line' },
      { a: hw - 0.55, b: 3.85, kind: 'road' },
      { a: 3.85, b: 3.65, kind: 'dash' },
      { a: 3.65, b: 0.1, kind: 'road' },
      { a: 0.1, b: -0.1, kind: 'line' }
    ];
    var all = cols.slice();
    for (k = cols.length - 2; k >= 0; k--) all.push({ a: -cols[k].b, b: -cols[k].a, kind: cols[k].kind });
    var zebra = {};
    I.crossings.forEach(function (c) { zebra[c] = 1; zebra[(c + 1) % n] = 1; });
    var red = C(0xd23a30), white = C(0xf1f1ec), line = C(0xe6e6de), kerbC = C(0xc4c0b6);
    for (i = 0; i < n; i++) {
      var j = (i + 1) % n, dk = 1 - 0.62 * I.dark[i];
      var asphalt = Track.shade(0x34373d, dk, 0.06);
      var walk = I.inTun[i] ? Track.shade(0x8c8a84, dk, 0.05) : Track.shade(I.bridge[i] ? 0xb0a690 : 0x9d978b, dk, 0.08);
      var curby = tr.bend[i] > 1 / 140;
      for (k = 0; k < all.length; k++) {
        var col = all[k], color, roadish = col.kind === 'road' || col.kind === 'line' || col.kind === 'dash';
        if (col.kind === 'walk') color = walk;
        else if (col.kind === 'kerb') color = (curby ? ((i >> 1) % 2 ? red : white) : kerbC).clone().multiplyScalar(dk);
        else if (col.kind === 'line') color = line.clone().multiplyScalar(dk);
        else if (col.kind === 'dash') color = (i % 5 < 2) ? line.clone().multiplyScalar(dk) : asphalt;
        else color = asphalt;
        if (i < 2 && roadish) { Track.checker(B, tr, i, col.a, col.b, y + 0.005); continue; }
        if (zebra[i] && roadish) continue;
        B.quad(
          [tr.px[i] + tr.nx[i] * col.b, y, tr.pz[i] + tr.nz[i] * col.b],
          [tr.px[i] + tr.nx[i] * col.a, y, tr.pz[i] + tr.nz[i] * col.a],
          [tr.px[j] + tr.nx[j] * col.a, y, tr.pz[j] + tr.nz[j] * col.a],
          [tr.px[j] + tr.nx[j] * col.b, y, tr.pz[j] + tr.nz[j] * col.b], color);
      }
      if (zebra[i]) {
        // white bars along the road, across its whole width
        for (var m = 0, la = -hw; la < hw - 0.01; m++, la += 0.6) {
          var lb = Math.min(hw, la + 0.6), c = m % 2 ? asphalt : white;
          B.quad([tr.px[i] + tr.nx[i] * la, y, tr.pz[i] + tr.nz[i] * la], [tr.px[i] + tr.nx[i] * lb, y, tr.pz[i] + tr.nz[i] * lb],
            [tr.px[j] + tr.nx[j] * lb, y, tr.pz[j] + tr.nz[j] * lb], [tr.px[j] + tr.nx[j] * la, y, tr.pz[j] + tr.nz[j] * la], c);
        }
      }
    }
    walls(B, tr, I);
    return B.geometry();
  }

  /* concrete walls with banners; stone parapets on the bridges; plain in the tunnel */
  function walls(B, tr, I) {
    var n = tr.n, h = 1.15, off = tr.wall + 0.6, th = 0.6, i, side;
    var banners = [0x1f56b3, 0xf0efe8, 0xe3b22b, 0x1f56b3, 0xc9332c, 0xf0efe8, 0x2a9d5c];
    for (side = -1; side <= 1; side += 2) {
      for (i = 0; i < n; i++) {
        var j = (i + 1) % n, dk = 1 - 0.62 * I.dark[i], face, top;
        if (I.bridge[i]) { face = C(i % 2 ? 0xc9b893 : 0xbcab86); top = C(0xdccca8); }
        else if (I.inTun[i]) { face = C(0xb4ada0); top = C(0x9d978b); }
        else { face = C(banners[((i / 4) | 0) % banners.length]); top = C(0xbab6ad); }
        face.multiplyScalar(0.86 * dk); top.multiplyScalar(dk);
        var back = C(0x8c887f).multiplyScalar(0.75 * dk);
        var o1 = side * off, o2 = side * (off + th);
        var ax = tr.px[i] + tr.nx[i] * o1, az = tr.pz[i] + tr.nz[i] * o1, bx = tr.px[j] + tr.nx[j] * o1, bz = tr.pz[j] + tr.nz[j] * o1;
        var cx = tr.px[i] + tr.nx[i] * o2, cz = tr.pz[i] + tr.nz[i] * o2, dx = tr.px[j] + tr.nx[j] * o2, dz = tr.pz[j] + tr.nz[j] * o2;
        B.quad([ax, 0, az], [bx, 0, bz], [bx, h, bz], [ax, h, az], face);
        B.quad([ax, h, az], [bx, h, bz], [dx, h, dz], [cx, h, cz], top);
        B.quad([cx, -0.2, cz], [dx, -0.2, dz], [dx, h, dz], [cx, h, cz], back);
      }
    }
  }

  /* ---------- ground: the two banks; the river between them ---------- */
  function ground(I) {
    var S = 1500, parts = [], pal = [0x938e84, 0x8b877e, 0x99938a, 0x85827a, 0x8f8a80, 0x7f8a6a];
    function plate(z0, z1) {
      var g = new THREE.PlaneGeometry(S * 2, z1 - z0, 50, Math.max(2, Math.round((z1 - z0) / 60)));
      g.rotateX(-Math.PI / 2);
      g.translate(0, -0.2, (z0 + z1) / 2);
      parts.push(bake(g, function (f, m) {
        var q = f >> 1, c = C(pal[(q * 7 + ((q >> 4) % 5)) % pal.length]);
        var r = Math.sqrt(m.x * m.x + m.z * m.z);
        if (r > 650) c.lerp(HAZE, Math.min(0.55, (r - 650) / 1300));
        return c;
      }));
    }
    if (I.zc > -1e4) { plate(-S, I.z0); plate(I.z1, S); } else plate(-S, S);
    return merge(parts);
  }

  function waterMesh(I) {
    var cv = document.createElement('canvas'); cv.width = cv.height = 128;
    var x = cv.getContext('2d'), rnd = seeded(9);
    x.fillStyle = 'rgb(205,205,205)'; x.fillRect(0, 0, 128, 128);
    for (var k = 0; k < 160; k++) {
      var px = rnd() * 128, py = rnd() * 128, w = 6 + rnd() * 24, h = 1 + rnd() * 1.5;
      x.fillStyle = rnd() < 0.55 ? 'rgba(255,255,255,0.4)' : 'rgba(80,95,105,0.3)';
      x.fillRect(px, py, w, h); x.fillRect(px - 128, py, w, h);
    }
    var tex = new THREE.CanvasTexture(cv);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(80, 3);
    var m = new THREE.Mesh(new THREE.PlaneGeometry(3000, I.z1 - I.z0 + 1), new THREE.MeshBasicMaterial({ color: 0x6a8a84, map: tex }));
    m.rotation.x = -Math.PI / 2;
    m.position.set(0, -4.2, I.zc);
    return m;
  }

  /* stone embankments with a low parapet (open where the bridges meet the bank) */
  function embankments(I, gaps) {
    var parts = [];
    [I.z0, I.z1].forEach(function (z, s) {
      var g = new THREE.PlaneGeometry(3000, 4.6, 30, 1);
      if (s) g.rotateY(Math.PI);            // faces the water
      g.translate(0, -2.3, z);
      parts.push(bake(g, function (f, m, n) { return lit(C((f >> 1) % 2 ? 0x8e8573 : 0x978d7a), n, 0.62, 0.45); }));
      var x0 = -1500, list = gaps.slice().sort(function (a, b) { return a[0] - b[0]; });
      list.concat([[1500, 0]]).forEach(function (gp) {
        var x1 = gp[0] - gp[1];
        if (x1 - x0 > 1) parts.push(World.box(x1 - x0, 0.9, 0.6, (x0 + x1) / 2, 0.25, z + (s ? 0.3 : -0.3), 0xa49b8a));
        x0 = gp[0] + gp[1];
      });
    });
    return merge(parts);
  }

  /* a stone bridge with segmental arches; its top is under the road deck */
  function bridgeGeo(cx, cz, tx, tz, len, width) {
    var sh = new THREE.Shape(), L2 = len / 2, top = -0.06, bot = -6.5;
    sh.moveTo(-L2, bot); sh.lineTo(L2, bot); sh.lineTo(L2, top); sh.lineTo(-L2, top); sh.lineTo(-L2, bot);
    var arches = 4, pier = 3.4, span = (len - 12 - pier * (arches + 1)) / arches, x = -L2 + 6 + pier;
    var spring = -3.4, rise = Math.min(span * 0.3, 2.7), R = (span * span / 4 + rise * rise) / (2 * rise), cy = spring + rise - R;
    var th = Math.asin(Math.min(1, span / 2 / R));
    for (var k = 0; k < arches; k++) {
      var hole = new THREE.Path(), c0 = x + span / 2;
      hole.moveTo(x, bot + 0.4); hole.lineTo(x + span, bot + 0.4); hole.lineTo(x + span, spring);
      for (var j = 1; j < 12; j++) { var ang = th - 2 * th * j / 12; hole.lineTo(c0 + R * Math.sin(ang), cy + R * Math.cos(ang)); }
      hole.lineTo(x, spring); hole.lineTo(x, bot + 0.4);
      sh.holes.push(hole);
      x += span + pier;
    }
    var g = new THREE.ExtrudeGeometry(sh, { depth: width, bevelEnabled: false, curveSegments: 1 });
    g.translate(0, 0, -width / 2);
    g.rotateY(Math.atan2(-tz, tx));
    g.translate(cx, 0, cz);
    return bake(g, function (f, m, n) {
      var base = n.y < -0.5 ? 0x6f6657 : (n.y > 0.5 ? 0xb5a789 : ((f >> 1) % 3 ? 0xb9a784 : 0xae9c7a));
      return lit(C(base), n, 0.62, 0.5);
    });
  }

  /* ---------- the tunnel: a green hill over an arched tube, stone portals ---------- */
  function tunnelGeo(tr, I) {
    var t = I.tun;
    if (!t) return null;
    var B = new Track.Builder(), rnd = seeded(5);
    var i0 = Math.ceil(t.d0 / tr.seg), i1 = Math.floor(t.d1 / tr.seg), Wt = tr.wall + 1.4, k, i;
    var inner = [[Wt, -0.1], [Wt, 4.2]];
    for (k = 1; k < 10; k++) { var ph = k / 10 * Math.PI; inner.push([Wt * Math.cos(ph), 4.2 + 3.9 * Math.sin(ph)]); }
    inner.push([-Wt, 4.2], [-Wt, -0.1]);
    var outer = [[36, -0.4], [29, 4.5], [20, 9.2], [10, 11.8], [0, 12.6], [-10, 12], [-20, 9.6], [-29, 5], [-36, -0.4]];
    function P(ii, lat, y) { ii = (ii + tr.n) % tr.n; return [tr.px[ii] + tr.nx[ii] * lat, y, tr.pz[ii] + tr.nz[ii] * lat]; }
    function bump(ii) { return 1 + 0.14 * Math.sin(ii * 0.37) + 0.08 * Math.sin(ii * 0.11 + 1); }
    var tile = C(0xcfc8b4).multiplyScalar(0.5), ceil = C(0x66696e).multiplyScalar(0.55), lamp = C(0xffe0a6), strip = C(0xfff0cc);
    for (i = i0; i < i1; i++) {
      var j = i + 1, bi = bump(i), bj = bump(j);
      for (k = 0; k < inner.length - 1; k++) {
        var a = inner[k], b = inner[k + 1], wall = k === 0 || k === inner.length - 2;
        B.quad(P(i, a[0], a[1]), P(j, a[0], a[1]), P(j, b[0], b[1]), P(i, b[0], b[1]), wall ? Track.shade(tile.getHex(), 1, 0.05) : ceil);
      }
      // a line of lamps along the crown, light strips along both walls
      if (i % 2 === 0) {
        var la = P(i, 0.5, 8.05), lb = P(i, -0.5, 8.05), lc = P(j, -0.5, 8.05), ld = P(j, 0.5, 8.05);
        var mid = function (a, b) { return [a[0] + (b[0] - a[0]) * 0.6, a[1], a[2] + (b[2] - a[2]) * 0.6]; };
        B.quad(la, lb, mid(lb, lc), mid(la, ld), lamp);
      }
      for (var sd = -1; sd <= 1; sd += 2) B.quad(P(i, sd * (Wt - 0.03), 3.85), P(j, sd * (Wt - 0.03), 3.85), P(j, sd * (Wt - 0.03), 4.0), P(i, sd * (Wt - 0.03), 4.0), strip);
      for (k = 0; k < outer.length - 1; k++) {
        var p = outer[k], q = outer[k + 1];
        var g = C(k === 0 || k === outer.length - 2 ? 0x6f8a45 : ((i + k) % 3 ? 0x5f8a3e : 0x557f37)).multiplyScalar(0.92 + rnd() * 0.16);
        if (k >= 3 && k <= 4) g.lerp(C(0x7a8f4f), 0.4);
        B.quad(P(i, p[0], p[1] * bi), P(i, q[0], q[1] * bi), P(j, q[0], q[1] * bj), P(j, p[0], p[1] * bj), g);
      }
    }
    // in front of the portals the hill slopes down on both sides of the road (a stone wall beside it)
    var edgeL = Wt + 2, hEdge = 0;
    for (k = 0; k < outer.length - 1; k++) if (outer[k][0] >= edgeL && outer[k + 1][0] <= edgeL) hEdge = outer[k][1] + (outer[k + 1][1] - outer[k][1]) * (edgeL - outer[k][0]) / (outer[k + 1][0] - outer[k][0]);
    var wing = outer.filter(function (p) { return p[0] > edgeL; }).concat([[edgeL, hEdge], [edgeL, -0.4]]);
    var WING = 9;
    [[i0, -1], [i1, 1]].forEach(function (end) {
      for (var w = 0; w < WING; w++) {
        var ia = end[0] + end[1] * w, ib = ia + end[1], fa = 1 - w / WING, fb = 1 - (w + 1) / WING, ba = bump(end[0]);
        for (var sd = -1; sd <= 1; sd += 2) {
          for (var m = 0; m < wing.length - 1; m++) {
            var p = wing[m], q = wing[m + 1], wall = m === wing.length - 2;
            var col = wall ? C(0xa39780).multiplyScalar(0.9 + rnd() * 0.1) : C((m + w) % 3 ? 0x5f8a3e : 0x557f37).multiplyScalar(0.92 + rnd() * 0.16);
            B.quad(P(ia, sd * p[0], Math.max(-0.4, p[1] * ba * fa)), P(ia, sd * q[0], Math.max(-0.4, q[1] * ba * fa)),
              P(ib, sd * q[0], Math.max(-0.4, q[1] * ba * fb)), P(ib, sd * p[0], Math.max(-0.4, p[1] * ba * fb)), col);
          }
        }
      }
    });
    // portals: the hill's cross-section minus the arch, stone
    [i0, i1].forEach(function (ii) {
      var bb = bump(ii);
      var contour = outer.map(function (p) { return new THREE.Vector2(p[0], p[1] * bb); });
      var hole = inner.map(function (p) { return new THREE.Vector2(p[0], p[1]); });
      var tris = THREE.ShapeUtils.triangulateShape(contour, [hole]), pts = contour.concat(hole);
      tris.forEach(function (tt) {
        var a = pts[tt[0]], b = pts[tt[1]], c = pts[tt[2]], cy = (a.y + b.y + c.y) / 3, cl = (a.x + b.x + c.x) / 3;
        var nearArch = Math.abs(cl) < Wt + 1.6 && cy < 9.6;
        var col = C(nearArch ? 0xcbbd9f : (Math.abs(cl) > Wt + 2 ? 0x5f8a3e : 0x9c8f7a)).multiplyScalar(0.85 + rnd() * 0.12);
        B.tri(P(ii, a.x, a.y), P(ii, b.x, b.y), P(ii, c.x, c.y), col);
      });
    });
    var geo = B.geometry();
    geo.hillTop = function (lat, ii) {   // height of the hill at a lateral offset (for trees on it)
      var bb = bump(ii);
      for (var m = 0; m < outer.length - 1; m++) {
        var p = outer[m], q = outer[m + 1];
        if ((lat <= p[0] && lat >= q[0])) { var u = (lat - p[0]) / (q[0] - p[0]); return (p[1] + (q[1] - p[1]) * u) * bb; }
      }
      return 0;
    };
    geo.range = [i0, i1];
    return geo;
  }

  /* ---------- buildings ---------- */
  function facadeTexture() {
    var S = 256, cv = document.createElement('canvas'); cv.width = cv.height = S;
    var x = cv.getContext('2d'), rnd = seeded(31);
    x.fillStyle = 'rgb(236,236,236)'; x.fillRect(0, 0, S, S);
    x.fillStyle = 'rgb(204,204,204)'; x.fillRect(0, 118, S, 10); x.fillRect(0, 246, S, 10);   // floor lines
    for (var fy = 0; fy < 2; fy++) {
      for (var bx = 0; bx < 2; bx++) {
        var X = bx * 128 + 30, Y = fy * 128 + 20, w = 68, h = 80, b = 55 + rnd() * 55;
        x.fillStyle = 'rgb(250,250,250)'; x.fillRect(X - 5, Y - 5, w + 10, h + 10);
        var gr = x.createLinearGradient(0, Y, 0, Y + h);
        gr.addColorStop(0, 'rgb(' + ((b + 30) | 0) + ',' + ((b + 44) | 0) + ',' + ((b + 62) | 0) + ')');
        gr.addColorStop(1, 'rgb(' + (b | 0) + ',' + ((b + 8) | 0) + ',' + ((b + 20) | 0) + ')');
        x.fillStyle = gr; x.fillRect(X, Y, w, h);
        x.fillStyle = 'rgb(222,222,222)'; x.fillRect(X + w / 2 - 2, Y, 4, h); x.fillRect(X, Y + 26, w, 3);
        x.fillStyle = 'rgb(165,165,165)'; x.fillRect(X - 8, Y + h + 5, w + 16, 6);
      }
    }
    var tex = new THREE.CanvasTexture(cv);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    return tex;
  }

  /* geometry with position, colour and uv per vertex; a vertex is [x, y, z, colour, u, v] */
  function Geo() { this.p = []; this.c = []; this.u = []; }
  Geo.prototype.v = function (q) { this.p.push(q[0], q[1], q[2]); this.c.push(q[3].r, q[3].g, q[3].b); this.u.push(q[4], q[5]); };
  Geo.prototype.tri = function (a, b, c) { this.v(a); this.v(b); this.v(c); };
  Geo.prototype.quad = function (a, b, c, d) { this.tri(a, b, c); this.tri(a, c, d); };
  Geo.prototype.geometry = function () {
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
    return g;
  };

  function corners(b) {
    var px = -b.az, pz = b.ax, hw = b.w / 2, hd = b.d / 2;
    return [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(function (q) {
      return [b.x + b.ax * q[0] + px * q[1], b.z + b.az * q[0] + pz * q[1]];
    });
  }

  var tmpN = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), DOWN = new THREE.Vector3(0, -1, 0);
  /* b: x, z (centre), ax, az (along the street; the -d/2 side faces the street), w, d, y0, h, col,
     roof (0 flat, 1 pitched), roofCol, plain (no windows), under (draw the bottom) */
  function building(G, b) {
    var cs = corners(b), y0 = b.y0 || 0, top = y0 + b.h, s, ru = ROOF_UV[0], rv = ROOF_UV[1];
    for (s = 0; s < 4; s++) {
      var a = cs[s], c = cs[(s + 1) % 4], ex = c[0] - a[0], ez = c[1] - a[1], len = Math.sqrt(ex * ex + ez * ez);
      tmpN.set(ez / len, 0, -ex / len);
      var col = lit(b.col, tmpN, 0.6, 0.5), low = b.plain ? col : col.clone().multiplyScalar(0.68);
      var u1 = b.plain ? ru : Math.max(1, Math.round(len / 4)) / 2, u0 = b.plain ? ru : 0, v0 = b.plain ? rv : y0 / 7, v1 = b.plain ? rv : top / 7;
      G.quad([c[0], y0, c[1], low, u1, v0], [a[0], y0, a[1], low, u0, v0], [a[0], top, a[1], col, u0, v1], [c[0], top, c[1], col, u1, v1]);
    }
    var rc = b.roofCol || C(0x6a6866);
    if (b.under) {
      var dc = lit(b.col, DOWN, 0.45, 0);
      G.quad([cs[0][0], y0, cs[0][1], dc, ru, rv], [cs[1][0], y0, cs[1][1], dc, ru, rv], [cs[2][0], y0, cs[2][1], dc, ru, rv], [cs[3][0], y0, cs[3][1], dc, ru, rv]);
    }
    if (!b.roof) {
      var fc = lit(rc, UP, 0.6, 0.5);
      G.quad([cs[0][0], top, cs[0][1], fc, ru, rv], [cs[3][0], top, cs[3][1], fc, ru, rv], [cs[2][0], top, cs[2][1], fc, ru, rv], [cs[1][0], top, cs[1][1], fc, ru, rv]);
      return;
    }
    // pitched roof, ridge along the street
    var rh = Math.min(b.w, b.d) * 0.32, r0 = [(cs[0][0] + cs[3][0]) / 2, top + rh, (cs[0][1] + cs[3][1]) / 2], r1 = [(cs[1][0] + cs[2][0]) / 2, top + rh, (cs[1][1] + cs[2][1]) / 2];
    var hd = b.d / 2, sl = Math.sqrt(rh * rh + hd * hd);
    tmpN.set(b.az * hd / sl, rh / sl, -b.ax * hd / sl);    // toward the street, up
    var f1 = lit(rc, tmpN, 0.6, 0.55);
    tmpN.set(-b.az * hd / sl, rh / sl, b.ax * hd / sl);
    var f2 = lit(rc, tmpN, 0.6, 0.55);
    G.quad([cs[1][0], top, cs[1][1], f1, ru, rv], [cs[0][0], top, cs[0][1], f1, ru, rv], [r0[0], r0[1], r0[2], f1, ru, rv], [r1[0], r1[1], r1[2], f1, ru, rv]);
    G.quad([cs[3][0], top, cs[3][1], f2, ru, rv], [cs[2][0], top, cs[2][1], f2, ru, rv], [r1[0], r1[1], r1[2], f2, ru, rv], [r0[0], r0[1], r0[2], f2, ru, rv]);
    tmpN.set(-b.ax, 0, -b.az);
    var g1 = lit(b.col, tmpN, 0.6, 0.5);
    tmpN.set(b.ax, 0, b.az);
    var g2 = lit(b.col, tmpN, 0.6, 0.5);
    G.tri([cs[0][0], top, cs[0][1], g1, ru, rv], [cs[3][0], top, cs[3][1], g1, ru, rv], [r0[0], r0[1], r0[2], g1, ru, rv]);
    G.tri([cs[2][0], top, cs[2][1], g2, ru, rv], [cs[1][0], top, cs[1][1], g2, ru, rv], [r1[0], r1[1], r1[2], g2, ru, rv]);
  }

  /* wooden balconies on the street side of an old house */
  function balconies(G, b, rnd) {
    var floors = Math.floor(b.h / 3.5), bays = Math.max(1, Math.round(b.w / 4)), bw = b.w / bays;
    var wood = [0x6e4528, 0x7b5434, 0x4f6b52, 0xe6e1d6][Math.floor(rnd() * 4)];
    var px = -b.az, pz = b.ax, hd = b.d / 2;
    for (var f = 1; f < floors; f++) {
      for (var k = 0; k < bays; k++) {
        if (rnd() < 0.45) continue;
        var u = -b.w / 2 + bw * (k + 0.5);
        building(G, { x: b.x + b.ax * u - px * (hd + 0.5), z: b.z + b.az * u - pz * (hd + 0.5), ax: b.ax, az: b.az, w: bw * 0.86, d: 1.0,
          y0: f * 3.5 + 0.15, h: 2.5, col: C(wood), plain: true, under: true, roofCol: C(0x5a4a3c) });
      }
    }
  }

  var PAL = {
    avenue: [0xe6d7b8, 0xd9b77e, 0xcfcac0, 0xe3c2b1, 0xd8c39c, 0xeae3d3, 0xc9b49a],
    old: [0xe8c7a0, 0xd99c7a, 0xb9cfd9, 0xe6dcc0, 0xc9d8b8, 0xf0e0c8, 0xd8b0b6, 0xa8c2c9],
    roofs: [0x9c4a32, 0x8a3f2c, 0x5f7d5a, 0x80858a, 0x6d5d50],
    modern: [0x8ea6bd, 0x9fb3c4, 0xbdbdb8, 0xa4b4b4, 0xc8c2b4]
  };
  function pick(a, rnd) { return a[Math.floor(rnd() * a.length) % a.length]; }

  /* what kind of house stands here: old town across the river, the avenue on this side, a few towers */
  function styleFor(x, z, I, rnd, far) {
    var b = {};
    var oldTown = I.zc > -1e4 && z > I.z1 && x < 250;
    if (far && rnd() < 0.18) {
      b.col = C(pick(PAL.modern, rnd)); b.h = (8 + Math.floor(rnd() * 12)) * 3.5 + 0.6;
    } else if (oldTown && rnd() < 0.8) {
      b.col = C(pick(PAL.old, rnd)); b.h = (2 + Math.floor(rnd() * 3)) * 3.5 + 0.6;
      b.roof = rnd() < 0.85 ? 1 : 0; b.roofCol = C(pick(PAL.roofs, rnd)); b.balc = rnd() < 0.7;
    } else {
      b.col = C(pick(PAL.avenue, rnd)); b.h = (3 + Math.floor(rnd() * (far ? 6 : 4))) * 3.5 + 0.6;
      b.roof = rnd() < 0.2 ? 1 : 0; b.roofCol = C(b.roof ? pick(PAL.roofs, rnd) : 0x6a6866);
    }
    b.col.multiplyScalar(0.94 + rnd() * 0.1);
    return b;
  }

  function Placer(tr, I, keepOut) {
    this.tr = tr; this.I = I; this.keepOut = keepOut; this.list = [];
    var xs = [], zs = [];
    for (var i = 0; i < tr.n; i += 2) { xs.push(tr.px[i]); zs.push(tr.pz[i]); }
    this.xs = xs; this.zs = zs;
  }
  /* is the footprint clear of the road, the river, the keep-out circles and the other houses? */
  Placer.prototype.free = function (b, clear) {
    var cs = corners(b), pts = cs.concat([[b.x, b.z]]), I = this.I, k, i;
    for (k = 0; k < 4; k++) pts.push([(cs[k][0] + cs[(k + 1) % 4][0]) / 2, (cs[k][1] + cs[(k + 1) % 4][1]) / 2]);
    var need = clear * clear;
    for (k = 0; k < pts.length; k++) {
      var x = pts[k][0], z = pts[k][1];
      if (I.zc > -1e4 && z > I.z0 - 7 && z < I.z1 + 7) return false;
      for (i = 0; i < this.keepOut.length; i++) {
        var o = this.keepOut[i], ox = x - o[0], oz = z - o[1];
        if (ox * ox + oz * oz < o[2] * o[2]) return false;
      }
      for (i = 0; i < this.xs.length; i++) {
        var dx = x - this.xs[i], dz = z - this.zs[i];
        if (dx * dx + dz * dz < need) return false;
      }
    }
    var r = Math.sqrt(b.w * b.w + b.d * b.d) / 2;
    for (i = 0; i < this.list.length; i++) {
      var q = this.list[i], qx = q.x - b.x, qz = q.z - b.z, rr = (r + q.r) * 0.55;
      if (qx * qx + qz * qz < rr * rr) return false;
    }
    b.r = r;
    return true;
  };

  function placeBuildings(tr, I, keepOut, rnd) {
    var P = new Placer(tr, I, keepOut), L = tr.length, tmp = {}, sg, row;
    // two rows along both sides of the circuit
    for (sg = -1; sg <= 1; sg += 2) {
      for (row = 0; row < 2; row++) {
        var d = rnd() * 10;
        while (d < L) {
          var w = 11 + rnd() * 13, depth = 11 + rnd() * 9;
          Track.pointAt(tr, d + w / 2, 0, tmp);
          var i = tmp.i, off = tr.wall + 4.6 + (row ? 16 + rnd() * 12 : rnd() * 1.5);
          var b = styleFor(tmp.x, tmp.z, I, rnd, row === 1);
          b.x = tmp.x + tr.nx[i] * sg * (off + depth / 2); b.z = tmp.z + tr.nz[i] * sg * (off + depth / 2);
          b.ax = -sg * tr.tx[i]; b.az = -sg * tr.tz[i]; b.w = w; b.d = depth;
          if (P.free(b, tr.wall + 4.2)) P.list.push(b);
          d += w + (rnd() < 0.12 ? 8 + rnd() * 12 : 0.4);
        }
      }
    }
    // the rest of the city, nearer blocks first (they hide the ones behind: cheaper to draw)
    var minx = 1e9, maxx = -1e9, minz = 1e9, maxz = -1e9, k;
    for (k = 0; k < tr.n; k++) { minx = Math.min(minx, tr.px[k]); maxx = Math.max(maxx, tr.px[k]); minz = Math.min(minz, tr.pz[k]); maxz = Math.max(maxz, tr.pz[k]); }
    var cx = (minx + maxx) / 2, cz = (minz + maxz) / 2, cells = [];
    for (var gx = -1000; gx <= 1000; gx += 34) {
      for (var gz = -900; gz <= 1100; gz += 34) {
        var x = cx + gx + (rnd() - 0.5) * 12, z = cz + gz + (rnd() - 0.5) * 12, dist = Math.sqrt(gx * gx + gz * gz);
        if (dist > 800 || rnd() < 0.3) continue;
        cells.push([x, z, dist]);
      }
    }
    cells.sort(function (a, b) { return a[2] - b[2]; });
    cells.forEach(function (c) {
      var ang = rnd() < 0.7 ? 0 : rnd() * Math.PI, b = styleFor(c[0], c[1], I, rnd, true);
      b.x = c[0]; b.z = c[1]; b.ax = Math.cos(ang); b.az = Math.sin(ang); b.w = 14 + rnd() * 16; b.d = 12 + rnd() * 14;
      if (c[2] > 600) b.h *= 1.15;
      if (P.free(b, tr.wall + 12)) P.list.push(b);
    });
    return P.list;
  }

  function buildingsMesh(list, rnd) {
    var G = new Geo();
    list.forEach(function (b) {
      building(G, b);
      if (b.balc) balconies(G, b, rnd);
    });
    var mat = new THREE.MeshBasicMaterial({ vertexColors: true, map: facadeTexture() });
    mat.color.setScalar(1.08);
    return new THREE.Mesh(G.geometry(), mat);
  }

  /* ---------- trees and street lamps ---------- */
  function planeTree() {
    var parts = [], rnd = seeded(41);
    var trunk = new THREE.CylinderGeometry(0.16, 0.24, 3.4, 5); trunk.translate(0, 1.7, 0);
    parts.push(bake(trunk, function (f, m, n) { return lit(C(0x8a7a62), n); }));
    [[2.3, 0, 4.9, 0], [1.6, 0.9, 6.1, -0.5]].forEach(function (b) {
      var crown = new THREE.IcosahedronGeometry(b[0], 0), p = crown.attributes.position;
      for (var i = 0; i < p.count; i++) { var k = 0.88 + rnd() * 0.24; p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * 0.85, p.getZ(i) * k); }
      crown.translate(b[1], b[2], b[3]);
      parts.push(bake(crown, function (f, m, n) { return lit(C(f % 3 ? 0x4f7d35 : 0x5c8a3c), n, 0.5, 0.6); }));
    });
    return merge(parts);
  }

  function lampPost() {
    var parts = [], dark = 0x3a3d42;
    var pole = new THREE.CylinderGeometry(0.08, 0.12, 7.2, 5); pole.translate(0, 3.6, 0);
    parts.push(bake(pole, function (f, m, n) { return lit(C(dark), n); }));
    parts.push(World.box(2.0, 0.12, 0.12, 1.0, 7.1, 0, dark));
    parts.push(World.box(0.7, 0.18, 0.34, 2.0, 7.0, 0, dark));
    var glass = new THREE.BoxGeometry(0.56, 0.06, 0.26); glass.translate(2.0, 6.89, 0);
    parts.push(bake(glass, function () { return C(0xfff3d2); }));
    return merge(parts);
  }

  function instanced(geo, items) {
    var mesh = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true }), Math.max(1, items.length));
    var m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
    items.forEach(function (it, k) {
      q.setFromAxisAngle(UP, it[3] || 0);
      s.set(it[4] || 1, it[5] || it[4] || 1, it[4] || 1);
      p.set(it[0], it[1], it[2]);
      m.compose(p, q, s);
      mesh.setMatrixAt(k, m);
    });
    mesh.count = items.length;
    return mesh;
  }

  function streetItems(tr, I, tun, keepOut, rnd) {
    var trees = [], lamps = [], n = tr.n, W = tr.wall, i, sg, tmp = {};
    function bad(i) { return I.bridge[i] || I.inTun[i] || I.dark[i] > 0; }
    var start = Track.pointAt(tr, 20, -(W + 8), {});
    for (sg = -1; sg <= 1; sg += 2) {
      // lamps every ~30 m (staggered between the sides), the arm over the pavement
      for (var d = (sg > 0 ? 0 : 15); d < tr.length; d += 30) {
        Track.pointAt(tr, d, sg * (W + 1.9), tmp);
        if (I.inTun[tmp.i] || I.dark[tmp.i] > 0) continue;
        var onBridge = I.bridge[tmp.i];
        if (onBridge) Track.pointAt(tr, d, sg * (W + 0.9), tmp);     // on the parapet
        // the arm (local +x) reaches over the road
        lamps.push([tmp.x, onBridge ? 1.15 : -0.2, tmp.z, Math.atan2(tr.nz[tmp.i] * sg, -tr.nx[tmp.i] * sg), 1]);
      }
      for (d = 6; d < tr.length; d += 13) {
        Track.pointAt(tr, d, sg * (W + 3.1), tmp);
        if (bad(tmp.i) || rnd() < 0.2) continue;
        var sx = tmp.x - start.x, sz = tmp.z - start.z;
        if (sg < 0 && sx * sx + sz * sz < 48 * 48) continue;
        trees.push([tmp.x, -0.2, tmp.z, rnd() * 6.3, 0.85 + rnd() * 0.35, 0.8 + rnd() * 0.45]);
      }
    }
    // on the hill over the tunnel
    if (tun) {
      for (i = tun.range[0]; i < tun.range[1]; i += 2) {
        for (var t = 0; t < 2; t++) {
          if (rnd() < 0.35) continue;
          var lat = (rnd() < 0.5 ? 1 : -1) * (15 + rnd() * 17);
          var y = tun.hillTop(lat, i);
          trees.push([tr.px[i] + tr.nx[i] * lat, y - 0.4, tr.pz[i] + tr.nz[i] * lat, rnd() * 6.3, 0.9 + rnd() * 0.5, 0.9 + rnd() * 0.5]);
        }
      }
    }
    // along the river banks
    if (I.zc > -1e4) {
      for (var x = -900; x < 900; x += 15) {
        [I.z0 - 5, I.z1 + 5].forEach(function (z) {
          if (rnd() < 0.25) return;
          for (var k = 0; k < I.bridges.length; k++) if (Math.abs(x - tr.px[I.bridges[k]]) < 18) return;
          for (k = 0; k < keepOut.length; k++) { var o = keepOut[k]; if ((x - o[0]) * (x - o[0]) + (z - o[1]) * (z - o[1]) < o[2] * o[2]) return; }
          trees.push([x + (rnd() - 0.5) * 4, -0.2, z, rnd() * 6.3, 0.9 + rnd() * 0.3, 0.9 + rnd() * 0.4]);
        });
      }
    }
    return { trees: trees, lamps: lamps };
  }

  /* ---------- landmarks ---------- */
  function hillCones(list, colorFn) {
    var parts = [], rnd = seeded(13);
    list.forEach(function (h) {
      var g = new THREE.ConeGeometry(h.r, h.h, 10, 4), p = g.attributes.position;
      for (var i = 0; i < p.count; i++) {
        var y = p.getY(i);
        if (y < h.h / 2 - 1) { p.setX(i, p.getX(i) * (0.85 + rnd() * 0.3)); p.setZ(i, p.getZ(i) * (0.85 + rnd() * 0.3)); p.setY(i, y + (rnd() - 0.5) * h.h * 0.08); }
      }
      g.translate(h.x, h.h / 2 - 1.5, h.z);
      parts.push(bake(g, colorFn));
    });
    return parts;
  }
  function heightOf(hills, x, z) {
    var y = 0;
    hills.forEach(function (h) { var d = Math.sqrt((x - h.x) * (x - h.x) + (z - h.z) * (z - h.z)); y = Math.max(y, h.h * (1 - d / h.r) - 1.5); });
    return y;
  }
  function segBox(a, b, w, h, color) {   // a box from point a to point b (ground plan), height h from a.y
    var dx = b[0] - a[0], dz = b[2] - a[2], len = Math.sqrt(dx * dx + dz * dz);
    var g = new THREE.BoxGeometry(len + w, h, w);
    g.rotateY(-Math.atan2(dz, dx));
    g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + h / 2, (a[2] + b[2]) / 2);
    return bake(g, function (f, m, n) { return lit(C(color), n, 0.6, 0.5); });
  }
  function cyl(r0, r1, h, x, y, z, color, seg, amb) {
    var g = new THREE.CylinderGeometry(r0, r1, h, seg || 8); g.translate(x, y + h / 2, z);
    return bake(g, function (f, m, n) { return lit(C(color), n, amb || 0.6, 0.5); });
  }
  function dome(r, x, y, z, color) {
    var g = new THREE.SphereGeometry(r, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2); g.translate(x, y, z);
    return bake(g, function (f, m, n) { return lit(C(color), n, 0.72, 0.6); });
  }

  /* Narikala: a ridge behind the far bank with fortress walls, towers and Kartlis Deda */
  function narikala(x0, x1, zr) {
    var hills = [], parts, rnd = seeded(17), k;
    for (k = 0; k <= 5; k++) {
      var x = x0 + (x1 - x0) * k / 5;
      hills.push({ x: x, z: zr + Math.sin(k * 1.3) * 25, r: 115 + rnd() * 30, h: 44 + rnd() * 26 });
    }
    parts = hillCones(hills, function (f, m, n) {
      var c = C(m.y > 40 && f % 4 === 0 ? 0x9a8f72 : (f % 3 ? 0x5f8040 : 0x6a8a46));
      return lit(c, n, 0.6, 0.5);
    });
    // the walls follow the real (faceted) surface: cast a ray down onto the hills
    var probe = new THREE.Mesh(merge(parts), new THREE.MeshBasicMaterial()), ray = new THREE.Raycaster(), down = new THREE.Vector3(0, -1, 0);
    function ground(x, z) {
      ray.set(new THREE.Vector3(x, 1000, z), down);
      var hit = ray.intersectObject(probe);
      return hit.length ? hit[0].point.y : heightOf(hills, x, z);
    }
    var pts = [];
    for (var x = x0 + 40; x <= x1 - 40; x += 24) {
      var z = zr + Math.sin((x - x0) / (x1 - x0) * 3.9) * 26;
      pts.push([x, ground(x, z) - 2.5, z]);
    }
    var walls = [];
    for (k = 0; k < pts.length - 1; k++) walls.push(segBox(pts[k], pts[k + 1], 3, 10, 0xb0a084));
    for (k = 0; k < pts.length; k += 3) walls.push(cyl(4.2, 4.8, 16, pts[k][0], pts[k][1], pts[k][2], 0xbaa98a, 8));
    // Kartlis Deda on the crest
    var s = pts[pts.length - 2], sx = s[0] + 14, sz = s[2] - 10, sy = ground(sx, sz) - 1, al = 0xc9ccd0;
    probe.geometry.dispose();
    parts.push(World.box(5, 4, 5, sx, sy + 2, sz, 0x8f877a));
    parts.push(cyl(1.4, 2.4, 19, sx, sy + 4, sz, al, 8, 0.7));
    var head = new THREE.SphereGeometry(1.4, 8, 6); head.translate(sx, sy + 24.3, sz);
    parts.push(bake(head, function (f, m, n) { return lit(C(al), n, 0.7, 0.5); }));
    parts.push(World.box(7.5, 0.9, 0.9, sx, sy + 19.5, sz, al, 0.2));
    var sword = new THREE.BoxGeometry(0.5, 9, 0.5); sword.rotateZ(0.5); sword.translate(sx + 5, sy + 23, sz - 1);
    parts.push(bake(sword, function (f, m, n) { return lit(C(0xe2e4e8), n, 0.75, 0.5); }));
    return { parts: parts.concat(walls), hills: hills };
  }

  /* Sameba on its hill: sandstone cross plan, drum and a golden dome */
  function sameba(x, z) {
    var parts = [], sand = 0xd8c49a, gold = 0xe6b84a, y = 30;
    var hill = new THREE.CylinderGeometry(55, 150, 31, 12, 1); hill.translate(x, 14, z);
    parts.push(bake(hill, function (f, m, n) { return lit(C(f % 2 ? 0x6f8a45 : 0x66803f), n, 0.6, 0.5); }));
    parts.push(World.box(46, 22, 24, x, y + 11, z, sand));
    parts.push(World.box(24, 22, 46, x, y + 11, z, sand));
    parts.push(World.box(28, 10, 28, x, y + 27, z, sand));
    parts.push(cyl(8.5, 8.5, 17, x, y + 32, z, sand, 12));
    parts.push(dome(8.8, x, y + 49, z, gold));
    parts.push(cyl(0.4, 1.8, 8, x, y + 57, z, gold, 8, 0.75));
    parts.push(World.box(0.7, 6, 0.7, x, y + 67, z, gold));
    parts.push(World.box(3.6, 0.7, 0.7, x, y + 68, z, gold));
    [[1, 1], [1, -1], [-1, 1], [-1, -1]].forEach(function (q) {
      var tx = x + q[0] * 15, tz = z + q[1] * 15;
      parts.push(cyl(3.2, 3.2, 9, tx, y + 22, tz, sand, 8));
      parts.push(dome(3.4, tx, y + 31, tz, gold));
    });
    return parts;
  }

  /* Mtatsminda with the TV tower: far away, in the haze */
  function mtatsminda(x, z) {
    var parts = [], h = 210;
    parts = parts.concat(hillCones([{ x: x, z: z, r: 420, h: h }], function (f, m, n) { return lit(C(f % 3 ? 0x5f7342 : 0x6c7a4a), n, 0.62, 0.45).lerp(HAZE, 0.35); }));
    var y0 = h - 6, base = 16, topW = 3.5, H = 160;
    var segs = 6;
    [[1, 1], [1, -1], [-1, 1], [-1, -1]].forEach(function (q) {
      for (var s = 0; s < segs; s++) {
        var t0 = s / segs, t1 = (s + 1) / segs, w0 = base + (topW - base) * t0, w1 = base + (topW - base) * t1;
        var a = new THREE.Vector3(x + q[0] * w0, y0 + H * t0, z + q[1] * w0), b = new THREE.Vector3(x + q[0] * w1, y0 + H * t1, z + q[1] * w1);
        var dir = b.clone().sub(a), len = dir.length();
        var g = new THREE.BoxGeometry(3.4, len, 3.4);
        g.applyMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, dir.normalize())));
        g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
        var col = s % 2 ? 0xd2352c : 0xeeeeea;
        parts.push(bake(g, function (f, m, n) { return lit(C(col), n, 0.7, 0.5).lerp(HAZE, 0.25); }));
      }
    });
    [0.3, 0.55, 0.8].forEach(function (t, k) {
      var w = (base + (topW - base) * t) * 2 + 4;
      var g = new THREE.BoxGeometry(w, 4 + k, w); g.translate(x, y0 + H * t, z);
      parts.push(bake(g, function (f, m, n) { return lit(C(0xd9d9d4), n, 0.7, 0.5).lerp(HAZE, 0.25); }));
    });
    for (var s2 = 0; s2 < 4; s2++) {
      var mast = new THREE.CylinderGeometry(1.2 - s2 * 0.2, 1.4 - s2 * 0.2, 16, 6); mast.translate(x, y0 + H + 8 + s2 * 16, z);
      var mc = s2 % 2 ? 0xeeeeea : 0xd2352c;
      parts.push(bake(mast, function (f, m, n) { return lit(C(mc), n, 0.7, 0.5).lerp(HAZE, 0.25); }));
    }
    return parts;
  }

  /* low hills all round, greener and gentler than the Caucasus */
  function backdrop() {
    var parts = [], rnd = seeded(23);
    for (var k = 0; k < 30; k++) {
      var ang = k / 30 * Math.PI * 2 + rnd() * 0.1, dist = 1150 + rnd() * 300;
      var h = 90 + rnd() * 150, r = h * (2.2 + rnd() * 1.0);
      var g = new THREE.ConeGeometry(r, h, 7, 3), p = g.attributes.position;
      for (var i = 0; i < p.count; i++) {
        var y = p.getY(i);
        if (y < h / 2 - 1) { p.setX(i, p.getX(i) * (0.85 + rnd() * 0.3)); p.setZ(i, p.getZ(i) * (0.85 + rnd() * 0.3)); p.setY(i, y + (rnd() - 0.5) * h * 0.08); }
      }
      g.translate(Math.cos(ang) * dist, h / 2 - 2, Math.sin(ang) * dist);
      parts.push(bake(g, function (f, m, n) {
        var base = m.y < 70 ? (f % 2 ? 0x6b7a48 : 0x74804f) : (f % 2 ? 0x8b8463 : 0x7f7a5c);
        return lit(C(base), n, 0.6, 0.5).lerp(HAZE, 0.4);
      }));
    }
    return parts;
  }

  /* the Bridge of Peace: a footbridge with a wavy glass canopy */
  function peaceBridge(x, z0, z1) {
    var deck = World.box(6, 0.7, z1 - z0, x, -0.1, (z0 + z1) / 2, 0x7d8188);
    var segs = 48, ring = 10, pos = [], idx = [], s, r;
    for (s = 0; s <= segs; s++) {
      var t = s / segs, z = z0 + (z1 - z0) * t;
      var w = 3.3 * (0.9 + 0.2 * Math.sin(t * Math.PI * 5)), h = 3.6 + 1.6 * Math.sin(t * Math.PI * 5 + 1);
      for (r = 0; r <= ring; r++) { var ph = Math.PI * r / ring; pos.push(x + Math.cos(ph) * w, 0.3 + Math.sin(ph) * h, z); }
    }
    for (s = 0; s < segs; s++) for (r = 0; r < ring; r++) {
      var a = s * (ring + 1) + r, b = a + ring + 1;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    var canopy = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0xcfeaf3, transparent: true, opacity: 0.4, side: THREE.DoubleSide, depthWrite: false }));
    canopy.renderOrder = 4;
    return { deck: deck, canopy: canopy };
  }

  /* ---------- all together ---------- */
  function build(scene, tr) {
    var I = layout(tr), g = new THREE.Group(), rnd = seeded(77), parts = [], i;
    var grainRoad = World.grain('road');
    var roadMat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, map: grainRoad });
    roadMat.color.setScalar(1.1);
    var plain = new THREE.MeshBasicMaterial({ vertexColors: true });
    var skyGroup = World.sky();
    g.add(skyGroup);

    var groundMat = new THREE.MeshBasicMaterial({ vertexColors: true, map: grainRoad });
    groundMat.color.setScalar(1.08);
    g.add(new THREE.Mesh(World.planarUv(ground(I), 9), groundMat));
    g.add(new THREE.Mesh(merge(backdrop().concat(mtatsminda(-650, 1250))), new THREE.MeshBasicMaterial({ vertexColors: true, fog: false })));
    g.add(new THREE.Mesh(World.planarUv(road(tr, I), 7), roadMat));

    // river, bridges, the tunnel: stone and grass with the grain texture
    var water = null, keepOut = [];
    var tun = tunnelGeo(tr, I);
    if (tun) {
      parts.push(tun);
      for (i = tun.range[0] - 8; i < tun.range[1] + 8; i += 4) keepOut.push([tr.px[(i + tr.n) % tr.n], tr.pz[(i + tr.n) % tr.n], 40]);
    }
    var bridgeXs = [];
    if (I.zc > -1e4) {
      water = waterMesh(I);
      g.add(water);
      I.bridges.forEach(function (bi) {
        parts.push(bridgeGeo(tr.px[bi], tr.pz[bi], tr.tx[bi], tr.tz[bi], I.z1 - I.z0 + 14, 2 * (tr.wall + 1.6)));
        bridgeXs.push(tr.px[bi]);
      });
      var xm = bridgeXs.length === 2 ? (bridgeXs[0] + bridgeXs[1]) / 2 : 0;
      var pb = peaceBridge(xm, I.z0 - 8, I.z1 + 8);
      g.add(pb.canopy);
      parts.push(pb.deck);
      parts.push(embankments(I, bridgeXs.map(function (x) { return [x, tr.wall + 2]; }).concat([[xm, 3.4]])));
      keepOut.push([xm, I.z0 - 12, 14], [xm, I.z1 + 12, 14]);
    }
    g.add(new THREE.Mesh(World.planarUv(merge(parts), 6), roadMat));

    // landmarks: plain colours
    var lm = [World.startArea(tr)];
    var trMinX = 1e9, trMaxX = -1e9, trMaxZ = -1e9;
    for (i = 0; i < tr.n; i++) { trMinX = Math.min(trMinX, tr.px[i]); trMaxX = Math.max(trMaxX, tr.px[i]); trMaxZ = Math.max(trMaxZ, tr.pz[i]); }
    var nk = narikala(trMinX - 80, trMaxX - 160, trMaxZ + 250);
    lm = lm.concat(nk.parts);
    nk.hills.forEach(function (h) { keepOut.push([h.x, h.z, h.r * 0.75]); });
    var sx = trMaxX + 290, sz = (I.zc > -1e4 ? I.z1 : 0) + 130;
    lm = lm.concat(sameba(sx, sz));
    keepOut.push([sx, sz, 150]);
    var start = Track.pointAt(tr, 20, -(tr.wall + 8), {});
    keepOut.push([start.x, start.z, 48]);
    g.add(new THREE.Mesh(merge(lm), plain));

    var houses = placeBuildings(tr, I, keepOut, rnd);
    g.add(buildingsMesh(houses, rnd));

    var items = streetItems(tr, I, tun, keepOut, rnd);
    g.add(instanced(planeTree(), items.trees));
    g.add(instanced(lampPost(), items.lamps));

    scene.fog = new THREE.Fog(HAZE.getHex(), 320, 1500);
    scene.add(g);
    return {
      group: g, sky: skyGroup, houses: houses.length,
      river: I.zc > -1e4 ? { z0: I.z0, z1: I.z1 } : null,
      lobbyCam: true,
      update: function (dt) { if (water) { water.material.map.offset.x += dt * 0.012; water.material.map.offset.y += dt * 0.003; } },
      dark: function (along) { return darkAt(tr, I, along); }
    };
  }

  return { build: build };
})();
