/* VELVET KNIFE — sight.js
 * Tiles, line of sight, static light maps, cone polygons and A* navigation.
 * Everything in the game that "sees" goes through this file.
 */
(function (VK) {
  'use strict';
  var C = VK.Core;

  var T = {
    VOID: 0,
    FLOOR: 1,
    WALL: 2,
    DOOR: 3,
    LOCKED: 4,
    VENT: 5,
    LOW: 6,
    TALL: 7,
    HIDE: 8,
    DARK: 9,
    GLASS: 10,
    EXIT: 11,
    CARPET: 12,
    WINDOW: 13,
    PLANT: 14,
    STATUE: 15
  };

  var CHAR = {
    ' ': T.VOID, '#': T.WALL, '.': T.FLOOR, ',': T.CARPET, '~': T.DARK,
    'v': T.VENT, '*': T.HIDE, '+': T.LOW, 'H': T.TALL, 'G': T.GLASS,
    'd': T.DOOR, 'k': T.LOCKED, 'e': T.EXIT, 'w': T.WINDOW,
    'p': T.PLANT, 's': T.STATUE
  };

  var MovementBlock = {};
  MovementBlock[T.VOID] = true;
  MovementBlock[T.WALL] = true;
  MovementBlock[T.TALL] = true;
  MovementBlock[T.LOW] = true;
  MovementBlock[T.GLASS] = true;
  MovementBlock[T.WINDOW] = true;
  MovementBlock[T.PLANT] = true;
  MovementBlock[T.STATUE] = true;
  MovementBlock[T.DOOR] = true;   // while closed
  MovementBlock[T.LOCKED] = true; // while locked

  var SightBlock = {};
  SightBlock[T.VOID] = true;
  SightBlock[T.WALL] = true;
  SightBlock[T.TALL] = true;
  SightBlock[T.PLANT] = true;
  SightBlock[T.STATUE] = true;

  var LightBlock = {};
  LightBlock[T.VOID] = true;
  LightBlock[T.WALL] = true;
  LightBlock[T.TALL] = true;
  LightBlock[T.LOW] = true;
  LightBlock[T.STATUE] = true;

  function tileAt(level, x, y) {
    var tx = Math.floor(x / level.TS), ty = Math.floor(y / level.TS);
    if (tx < 0 || ty < 0 || tx >= level.cols || ty >= level.rows) return T.VOID;
    return level.tiles[ty * level.cols + tx];
  }

  function doorOpen(level, tx, ty) {
    var idx = ty * level.cols + tx;
    return !!level.open[idx];
  }

  /* Does the tile block a sight ray? opts.crouch means the target is low,
   * so LOW cover (desks, settees) blocks the view. */
  function blocksSight(level, tx, ty, crouch) {
    if (tx < 0 || ty < 0 || tx >= level.cols || ty >= level.rows) return true;
    var t = level.tiles[ty * level.cols + tx];
    if (SightBlock[t]) return true;
    if (t === T.DOOR || t === T.LOCKED) return !doorOpen(level, tx, ty);
    if (t === T.LOW) return !!crouch;
    return false;
  }

  function blocksLight(level, tx, ty) {
    if (tx < 0 || ty < 0 || tx >= level.cols || ty >= level.rows) return true;
    var t = level.tiles[ty * level.cols + tx];
    if (LightBlock[t]) return true;
    if (t === T.DOOR || t === T.LOCKED) return !doorOpen(level, tx, ty);
    return false;
  }

  function blocksMove(level, tx, ty) {
    if (tx < 0 || ty < 0 || tx >= level.cols || ty >= level.rows) return true;
    var t = level.tiles[ty * level.cols + tx];
    if (t === T.DOOR || t === T.LOCKED) return !doorOpen(level, tx, ty);
    return !!MovementBlock[t];
  }

  function segment(level, ax, ay, bx, by, crouch, smoke) {
    var TS = level.TS;
    var dx = bx - ax, dy = by - ay;
    var len = Math.sqrt(dx * dx + dy * dy);
    if (len < 0.001) return true;
    var steps = Math.ceil(len / (TS * 0.34));
    var sx = dx / steps, sy = dy / steps;
    var x = ax, y = ay;
    for (var i = 0; i < steps; i++) {
      x += sx; y += sy;
      if (blocksSight(level, Math.floor(x / TS), Math.floor(y / TS), crouch)) return false;
    }
    if (smoke && smoke.length) {
      for (var s = 0; s < smoke.length; s++) {
        var sm = smoke[s];
        if (sm.radius <= 0) continue;
        // Distance from the smoke centre to the segment.
        var vx = bx - ax, vy = by - ay;
        var wx = sm.x - ax, wy = sm.y - ay;
        var t = C.clamp((wx * vx + wy * vy) / (vx * vx + vy * vy || 1), 0, 1);
        var px = ax + vx * t, py = ay + vy * t;
        if (C.dist(px, py, sm.x, sm.y) < sm.radius) return false;
      }
    }
    return true;
  }

  /* Line of sight where either end may be a body/point. */
  function los(level, ax, ay, bx, by, crouch, smoke) {
    return segment(level, ax, ay, bx, by, crouch, smoke);
  }

  /* Cast one ray and return the hit point (for cones and light polygons). */
  function ray(level, x, y, ang, range, lightMode) {
    var step = 6;
    var dx = Math.cos(ang) * step, dy = Math.sin(ang) * step;
    var px = x, py = y;
    var d = 0;
    while (d < range) {
      px += dx; py += dy; d += step;
      var tx = Math.floor(px / level.TS), ty = Math.floor(py / level.TS);
      if (lightMode ? blocksLight(level, tx, ty) : blocksSight(level, tx, ty, false)) {
        return { x: px - dx, y: py - dy };
      }
    }
    return { x: x + Math.cos(ang) * range, y: y + Math.sin(ang) * range };
  }

  /* Vision cone polygon in world space. */
  function conePolygon(level, x, y, ang, fov, range, rays) {
    var pts = [{ x: x, y: y }];
    rays = rays || 26;
    for (var i = 0; i <= rays; i++) {
      var a = ang - fov / 2 + (fov * i) / rays;
      pts.push(ray(level, x, y, a, range, false));
    }
    return pts;
  }

  /* ------------------------------------------------------------ light map */

  function buildLights(level) {
    var lights = level.lights || [];
    var worldW = level.cols * level.TS, worldH = level.rows * level.TS;

    var dark = document.createElement('canvas');
    dark.width = worldW; dark.height = worldH;
    var dg = dark.getContext('2d');
    dg.fillStyle = 'rgba(5,6,10,0.58)';
    dg.fillRect(0, 0, worldW, worldH);

    var glowCanvas = document.createElement('canvas');
    glowCanvas.width = worldW; glowCanvas.height = worldH;
    var gg = glowCanvas.getContext('2d');

    for (var i = 0; i < lights.length; i++) {
      var L = lights[i];
      var col = C.hexToRgb(L.color || '#ffcf87');
      var inten = L.intensity == null ? 1 : L.intensity;
      var poly = [];
      for (var r = 0; r < 96; r++) poly.push(ray(level, L.x, L.y, (r / 96) * C.TAU, L.r, true));

      // Punch the lamp out of the night, bounded by its shadow polygon.
      dg.save();
      dg.beginPath();
      dg.moveTo(L.x, L.y);
      for (var p = 0; p < poly.length; p++) dg.lineTo(poly[p].x, poly[p].y);
      dg.closePath();
      dg.clip();
      dg.globalCompositeOperation = 'destination-out';
      var cut = dg.createRadialGradient(L.x, L.y, 0, L.x, L.y, L.r);
      cut.addColorStop(0, 'rgba(0,0,0,' + (0.95 * inten) + ')');
      cut.addColorStop(0.35, 'rgba(0,0,0,' + (0.82 * inten) + ')');
      cut.addColorStop(0.68, 'rgba(0,0,0,' + (0.4 * inten) + ')');
      cut.addColorStop(1, 'rgba(0,0,0,0)');
      dg.fillStyle = cut;
      dg.fillRect(L.x - L.r, L.y - L.r, L.r * 2, L.r * 2);
      dg.restore();

      // A thin wash of the lamp's colour, added back after the darkness.
      gg.save();
      gg.beginPath();
      gg.moveTo(L.x, L.y);
      for (var q = 0; q < poly.length; q += 2) gg.lineTo(poly[q].x, poly[q].y);
      gg.closePath();
      gg.clip();
      var wash = gg.createRadialGradient(L.x, L.y, 0, L.x, L.y, L.r * 1.04);
      var k = inten * 0.17;
      wash.addColorStop(0, 'rgba(' + col.r + ',' + col.g + ',' + col.b + ',' + k + ')');
      wash.addColorStop(0.5, 'rgba(' + col.r + ',' + col.g + ',' + col.b + ',' + k * 0.45 + ')');
      wash.addColorStop(1, 'rgba(' + col.r + ',' + col.g + ',' + col.b + ',0)');
      gg.fillStyle = wash;
      gg.fillRect(L.x - L.r, L.y - L.r, L.r * 2, L.r * 2);
      gg.restore();
    }

    (level.fills || []).forEach(function (F) {
      dg.save();
      dg.globalCompositeOperation = 'destination-out';
      var cut = dg.createRadialGradient(F.x, F.y, 0, F.x, F.y, F.r);
      cut.addColorStop(0, 'rgba(0,0,0,' + (0.88 * F.intensity) + ')');
      cut.addColorStop(0.55, 'rgba(0,0,0,' + (0.55 * F.intensity) + ')');
      cut.addColorStop(1, 'rgba(0,0,0,0)');
      dg.fillStyle = cut;
      dg.fillRect(F.x - F.r, F.y - F.r, F.r * 2, F.r * 2);
      dg.restore();
    });

    level.darkMap = dark;
    level.glowMap = glowCanvas;
  }

  /* Light level at a world point, 0..1. Called for the player every frame
   * and for guards when judging exposure — a handful of ray tests. */
  function lightAt(level, x, y) {
    var total = 0;
    var tx = Math.floor(x / level.TS), ty = Math.floor(y / level.TS);
    if (tx < 0 || ty < 0 || tx >= level.cols || ty >= level.rows) return 0;
    var tile = level.tiles[ty * level.cols + tx];
    if (tile === T.DARK || tile === T.VENT || tile === T.HIDE) return 0.045;

    var lights = level.lights;
    for (var i = 0; i < lights.length; i++) {
      var L = lights[i];
      var d = C.dist(x, y, L.x, L.y);
      if (d > L.r) continue;
      var step = level.TS * 0.5;
      var n = Math.ceil(d / step);
      var blocked = false;
      for (var s = 1; s < n; s++) {
        var px = x + (L.x - x) * (s / n);
        var py = y + (L.y - y) * (s / n);
        if (blocksLight(level, Math.floor(px / level.TS), Math.floor(py / level.TS))) { blocked = true; break; }
      }
      if (blocked) continue;
      var fall = 1 - d / L.r;
      total += fall * fall * (L.intensity == null ? 1 : L.intensity);
    }
    return C.clamp01(total * 0.9 + (level.ambient || 0.13) * 0.55);
  }

  /* --------------------------------------------------------------- A* nav */

  function Heap() { this.a = []; }
  Heap.prototype.push = function (node) {
    var a = this.a; a.push(node);
    var i = a.length - 1;
    while (i > 0) {
      var p = (i - 1) >> 1;
      if (a[p].f <= a[i].f) break;
      var t = a[p]; a[p] = a[i]; a[i] = t; i = p;
    }
  };
  Heap.prototype.pop = function () {
    var a = this.a, top = a[0], last = a.pop();
    if (a.length) {
      a[0] = last;
      var i = 0, n = a.length;
      while (true) {
        var l = i * 2 + 1, r = l + 1, m = i;
        if (l < n && a[l].f < a[m].f) m = l;
        if (r < n && a[r].f < a[m].f) m = r;
        if (m === i) break;
        var t = a[m]; a[m] = a[i]; a[i] = t; i = m;
      }
    }
    return top;
  };
  Heap.prototype.size = function () { return this.a.length; };

  function Nav(level) {
    this.level = level;
    this.cols = level.cols;
    this.rows = level.rows;
    this.TS = level.TS;
  }

  Nav.prototype.walkable = function (tx, ty) {
    if (tx < 0 || ty < 0 || tx >= this.cols || ty >= this.rows) return false;
    var t = this.level.tiles[ty * this.cols + tx];
    if (t === T.DOOR) return true; // guards open doors
    if (t === T.LOCKED) return !!this.level.open[ty * this.cols + tx];
    if (t === T.VENT || t === T.HIDE) return false;
    return !MovementBlock[t];
  };

  Nav.prototype.nearest = function (x, y) {
    var tx = C.clamp(Math.floor(x / this.TS), 0, this.cols - 1);
    var ty = C.clamp(Math.floor(y / this.TS), 0, this.rows - 1);
    if (this.walkable(tx, ty)) return { x: tx, y: ty };
    for (var r = 1; r < 8; r++) {
      for (var oy = -r; oy <= r; oy++) {
        for (var ox = -r; ox <= r; ox++) {
          if (Math.abs(ox) !== r && Math.abs(oy) !== r) continue;
          if (this.walkable(tx + ox, ty + oy)) return { x: tx + ox, y: ty + oy };
        }
      }
    }
    return null;
  };

  Nav.prototype.findPath = function (sx, sy, txp, typ) {
    var s = this.nearest(sx, sy);
    var t = this.nearest(txp, typ);
    if (!s || !t) return null;
    if (s.x === t.x && s.y === t.y) return [{ x: txp, y: typ }];

    var cols = this.cols, rows = this.rows;
    var start = s.y * cols + s.x, goal = t.y * cols + t.x;
    var open = new Heap();
    var gScore = new Float32Array(cols * rows).fill(Infinity);
    var came = new Int32Array(cols * rows).fill(-1);
    var closed = new Uint8Array(cols * rows);
    gScore[start] = 0;
    open.push({ i: start, f: 0 });

    var DIRS = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.4142], [1, -1, 1.4142], [-1, 1, 1.4142], [-1, -1, 1.4142]];
    var guard = 0;
    while (open.size() && guard++ < 4000) {
      var cur = open.pop();
      if (cur.i === goal) break;
      if (closed[cur.i]) continue;
      closed[cur.i] = 1;
      var cx = cur.i % cols, cy = (cur.i / cols) | 0;
      for (var d = 0; d < DIRS.length; d++) {
        var nx = cx + DIRS[d][0], ny = cy + DIRS[d][1];
        if (!this.walkable(nx, ny)) continue;
        if (DIRS[d][0] && DIRS[d][1]) {
          if (!this.walkable(cx + DIRS[d][0], cy) || !this.walkable(cx, cy + DIRS[d][1])) continue;
        }
        var ni = ny * cols + nx;
        if (closed[ni]) continue;
        var ng = gScore[cur.i] + DIRS[d][2];
        ng += (this.level.tiles[ni] === T.DOOR ? 0.4 : 0);
        if (ng < gScore[ni]) {
          gScore[ni] = ng;
          came[ni] = cur.i;
          var h = Math.abs(nx - t.x) + Math.abs(ny - t.y);
          open.push({ i: ni, f: ng + h * 1.05 });
        }
      }
    }
    if (came[goal] === -1 && goal !== start) return null;

    var path = [];
    var node = goal;
    var hops = 0;
    while (node !== start && node !== -1 && hops++ < 2000) {
      path.push({ x: (node % cols) * this.TS + this.TS / 2, y: ((node / cols) | 0) * this.TS + this.TS / 2 });
      node = came[node];
    }
    path.reverse();
    if (!path.length) return [{ x: txp, y: typ }];
    // Replace the last waypoint with the precise target.
    path[path.length - 1] = { x: txp, y: typ };
    return this.smooth(sx, sy, path);
  };

  Nav.prototype.smooth = function (sx, sy, path) {
    var out = [];
    var cx = sx, cy = sy;
    var i = 0;
    while (i < path.length) {
      var best = i;
      for (var j = path.length - 1; j > i; j--) {
        if (this.clearLine(cx, cy, path[j].x, path[j].y)) { best = j; break; }
      }
      out.push(path[best]);
      cx = path[best].x; cy = path[best].y;
      i = best + 1;
    }
    return out;
  };

  Nav.prototype.clearLine = function (ax, ay, bx, by) {
    var d = C.dist(ax, ay, bx, by);
    var n = Math.ceil(d / (this.TS * 0.4));
    for (var i = 1; i < n; i++) {
      var x = ax + (bx - ax) * (i / n), y = ay + (by - ay) * (i / n);
      var tx = Math.floor(x / this.TS), ty = Math.floor(y / this.TS);
      if (!this.walkable(tx, ty)) return false;
    }
    return true;
  };

  VK.T = T;
  VK.TileChar = CHAR;
  VK.Sight = {
    T: T,
    blocksSight: blocksSight,
    blocksLight: blocksLight,
    blocksMove: function (level, tx, ty) { return blocksMove(level, tx, ty); },
    los: los,
    tileAt: tileAt,
    ray: ray,
    conePolygon: conePolygon,
    buildLights: buildLights,
    lightAt: lightAt,
    Nav: Nav
  };
})(window.VK = window.VK || {});
