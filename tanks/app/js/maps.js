/*
 * Battle maps. The field is 26 x 26 cells (a tank takes 2 x 2). Only the top half is drawn here,
 * in tiles of 2 x 2 cells; the bottom half is the top turned by 180°, so both players get the same
 * map. The bases, the brick ring around them and the spawn points are placed by build(), so a map
 * drawing can never block them.
 *
 *   tile chars:  .  empty      #  brick      @  steel      ~  water      %  trees      -  ice
 *                t / b / l / r   brick in the top / bottom / left / right half of the tile
 *                T / B / L / R   steel the same way
 * Rows 0-5 are full tile rows; row 6 is the middle line (one cell row, mirrored into the next), so it
 * must read the same both ways.
 */
var Maps = (function () {
  'use strict';

  var N = 26;
  var C = { EMPTY: 0, BRICK: 1, STEEL: 2, WATER: 3, TREES: 4, ICE: 5, BASE0: 6, BASE1: 7 };

  var DEFS = {
    classic: [
      '.#.#.#.#.#.#.',
      '.#.#.#.#.#.#.',
      '.#.#.#@#.#.#.',
      '.#.#.....#.#.',
      '.....#.#.....',
      '@.##.....##.@',
      '..#.#.%.#.#..'
    ],
    river: [
      '..#.......#..',
      '..#..#.#..#..',
      '@...b...b...@',
      '..##..%..##..',
      '%%...#.#...%%',
      '%%.##...##.%%',
      '~~~~.~~~.~~~~'
    ],
    ice: [
      '....#...#....',
      '.@..#...#..@.',
      '.@.---.---.@.',
      '...-#-.-#-...',
      '##.---.---.##',
      '......@......',
      '.#.--#.#--.#.'
    ],
    maze: [
      '.#.#.....#.#.',
      '.#.###.###.#.',
      '.#.........#.',
      '.####%#%####.',
      '.....%.%.....',
      '@#.##.@.##.#@',
      '...#.%.%.#...'
    ]
  };
  var ORDER = ['classic', 'river', 'ice', 'maze'];

  // [top-left, top-right, bottom-left, bottom-right]
  function tile(ch) {
    var E = C.EMPTY, Br = C.BRICK, S = C.STEEL;
    switch (ch) {
      case '#': return [Br, Br, Br, Br];
      case '@': return [S, S, S, S];
      case '~': return [C.WATER, C.WATER, C.WATER, C.WATER];
      case '%': return [C.TREES, C.TREES, C.TREES, C.TREES];
      case '-': return [C.ICE, C.ICE, C.ICE, C.ICE];
      case 't': return [Br, Br, E, E];
      case 'b': return [E, E, Br, Br];
      case 'l': return [Br, E, Br, E];
      case 'r': return [E, Br, E, Br];
      case 'T': return [S, S, E, E];
      case 'B': return [E, E, S, S];
      case 'L': return [S, E, S, E];
      case 'R': return [E, S, E, S];
      default: return [E, E, E, E];
    }
  }

  function build(name) {
    var rows = DEFS[name] || DEFS.classic;
    var g = new Uint8Array(N * N), x, y, k;
    for (var tr = 0; tr < 7; tr++) {
      for (var tc = 0; tc < 13; tc++) {
        var v = tile(rows[tr].charAt(tc));
        g[(tr * 2) * N + tc * 2] = v[0];
        g[(tr * 2) * N + tc * 2 + 1] = v[1];
        if (tr < 6) {
          g[(tr * 2 + 1) * N + tc * 2] = v[2];
          g[(tr * 2 + 1) * N + tc * 2 + 1] = v[3];
        }
      }
    }
    // bottom half = top half turned by 180°
    for (y = 0; y < 13; y++) for (x = 0; x < N; x++) g[(N - 1 - y) * N + (N - 1 - x)] = g[y * N + x];

    function fill(x0, y0, x1, y1, v) { for (var yy = y0; yy <= y1; yy++) for (var xx = x0; xx <= x1; xx++) g[yy * N + xx] = v; }

    // team 0 plays from the bottom, team 1 from the top
    var bases = [{ x: 12, y: 24 }, { x: 12, y: 0 }];
    // two brick walls around each base: the inner ring and an outer one
    var ring0 = [[11, 23], [12, 23], [13, 23], [14, 23], [11, 24], [11, 25], [14, 24], [14, 25],
      [10, 22], [11, 22], [12, 22], [13, 22], [14, 22], [15, 22], [10, 23], [10, 24], [10, 25], [15, 23], [15, 24], [15, 25]];
    var rings = [ring0, ring0.map(function (c) { return [N - 1 - c[0], N - 1 - c[1]]; })];
    fill(9, 21, 16, 25, C.EMPTY);
    fill(9, 0, 16, 4, C.EMPTY);
    for (k = 0; k < 2; k++) {
      rings[k].forEach(function (c) { g[c[1] * N + c[0]] = C.BRICK; });
      fill(bases[k].x, bases[k].y, bases[k].x + 1, bases[k].y + 1, k ? C.BASE1 : C.BASE0);
    }
    var spawns = [{ x: 8, y: 24, dir: 0 }, { x: 16, y: 0, dir: 2 }];
    var raid = [{ x: 0, y: 12, dir: 1 }, { x: 24, y: 12, dir: 3 }];
    spawns.concat(raid).forEach(function (s) { fill(s.x, s.y, s.x + 1, s.y + 1, C.EMPTY); });

    return { name: name, n: N, g: g, bases: bases, rings: rings, spawns: spawns, raid: raid };
  }

  return { N: N, C: C, build: build, names: function () { return ORDER.slice(); } };
})();
if (typeof module !== 'undefined') module.exports = Maps;
