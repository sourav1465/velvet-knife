/* VELVET KNIFE — levels.js
 * Seven hand-authored floor plans across three houses. A small builder turns
 * room rectangles into tiles and auto-walls every edge, so a plan reads like
 * architecture and cannot leave a hole in a wall by hand.
 */
(function (VK) {
  'use strict';
  var C = VK.Core;
  var T = VK.T;
  var TS = 32;
  var TSz = TS;

  /* ------------------------------------------------------------- builder */

  function build(spec) {
    var cols = spec.cols, rows = spec.rows;
    var tiles = new Uint8Array(cols * rows);
    var level = {
      id: spec.id, index: spec.index, name: spec.name, env: spec.env,
      place: spec.place, cols: cols, rows: rows, TS: TS,
      palette: VK.Theme.env[spec.env], ambient: spec.ambient,
      tiles: tiles, open: Object.create(null), doors: [], keys: [],
      guards: [], lights: [], notes: spec.notes || [],
      target: spec.target, brief: spec.brief, hint: spec.hint,
      alarmSpawns: [],
      par: spec.par || 180, dark: spec.dark || 0.1,
      rooms: spec.rooms || [],
      traps: (spec.traps || []).map(function (t) { return { x: t.x * TS + 16, y: t.y * TS + 16, r: t.r, used: false }; })
    };

    function set(x, y, t) {
      if (x < 0 || y < 0 || x >= cols || y >= rows) return;
      tiles[y * cols + x] = t;
    }
    function fill(x, y, w, h, t) {
      for (var yy = y; yy < y + h; yy++) for (var xx = x; xx < x + w; xx++) set(xx, yy, t);
    }
    function tileOf(name) {
      var map = { floor: T.FLOOR, carpet: T.CARPET, dark: T.DARK, vent: T.VENT, hide: T.HIDE, low: T.LOW, tall: T.TALL, glass: T.GLASS, window: T.WINDOW, exit: T.EXIT, wall: T.WALL, door: T.DOOR, locked: T.LOCKED, plant: T.PLANT, statue: T.STATUE };
      return map[name] == null ? T.FLOOR : map[name];
    }

    // 1. Carve the floor plan.
    (spec.rooms || []).forEach(function (r) {
      fill(r.x, r.y, r.w, r.h, tileOf(r.tile || 'floor'));
    });

    // 2. Every void tile touching a carved tile becomes wall.
    var walls = new Uint8Array(cols * rows);
    for (var y = 1; y < rows - 1; y++) {
      for (var x = 1; x < cols - 1; x++) {
        var i = y * cols + x;
        if (tiles[i] !== T.VOID) continue;
        var touch = false;
        for (var oy = -1; oy <= 1 && !touch; oy++) {
          for (var ox = -1; ox <= 1; ox++) {
            var nx = x + ox, ny = y + oy;
            if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
            if (tiles[ny * cols + nx] !== T.VOID) { touch = true; break; }
          }
        }
        if (touch) walls[i] = 1;
      }
    }
    for (var yy = 0; yy < rows; yy++) {
      for (var xx = 0; xx < cols; xx++) {
        var idx = yy * cols + xx;
        if (walls[idx]) tiles[idx] = T.WALL;
      }
    }
    // 3. Border.
    for (var bx = 0; bx < cols; bx++) { tiles[bx] = T.WALL; tiles[(rows - 1) * cols + bx] = T.WALL; }
    for (var by = 0; by < rows; by++) { tiles[by * cols] = T.WALL; tiles[by * cols + cols - 1] = T.WALL; }

    // 4. Props (furniture, curtains, vents, windows) overwrite.
    (spec.props || []).forEach(function (p) {
      fill(p.x, p.y, p.w || 1, p.h || 1, tileOf(p.tile));
    });

    // 5. Doors. A vent is a hole to crawl through, not a door: it never
    // joins level.doors, and guards cannot path through it.
    (spec.doors || []).forEach(function (d) {
      if (d.type === 'vent') { set(d.x, d.y, T.VENT); return; }
      var locked = d.type === 'locked';
      set(d.x, d.y, locked ? T.LOCKED : T.DOOR);
      var rec = {
        tx: d.x, ty: d.y, x: d.x * TS + TS / 2, y: d.y * TS + TS / 2,
        locked: locked, id: d.id || null, open: false, alarmSeal: !!d.alarmSeal,
        label: d.label || (locked ? 'Locked door' : 'Door')
      };
      level.doors.push(rec);
      if (!locked) level.open[d.y * cols + d.x] = true; // starts open? no — see below
    });
    // Doors start closed. (build-open pass kept explicit for clarity.)
    level.doors.forEach(function (d) { if (!d.locked) { d.open = false; level.open[d.ty * cols + d.tx] = false; } });

    // 6. Lights (tile coords; radius in pixels).
    level.lights = (spec.lights || []).map(function (l) {
      return {
        x: l.x * TS + (l.ox || 0), y: l.y * TS + (l.oy || 0),
        r: l.r, color: l.color || '#ffcf8a', intensity: l.intensity == null ? 1 : l.intensity,
        flicker: !!l.flicker, kind: l.kind || 'lamp'
      };
    });

    // 6b. A quiet fill per room: the light that bounces off the walls. It is
    // painted without shadows, so a room is readable without every table
    // throwing a spike of darkness across the floor.
    level.fills = (spec.rooms || []).filter(function (r) {
      return r.tile !== 'vent';
    }).map(function (r) {
      return {
        x: (r.x + r.w / 2) * TS,
        y: (r.y + r.h / 2) * TS,
        r: Math.max(r.w, r.h) * TS * 0.7 + 120,
        color: spec.env === 'opera' ? '#A9C4E6' : '#E8D5B0',
        intensity: spec.env === 'opera' ? 0.38 : 0.42
      };
    });

    // 7. Player, target, exit.
    level.playerStart = { x: spec.spawn.x * TS + TS / 2, y: spec.spawn.y * TS + TS / 2 };
    level.exit = { x: spec.exit.x * TS + TS / 2, y: spec.exit.y * TS + TS / 2, radius: 28 };
    set(spec.exit.x, spec.exit.y, T.EXIT);
    level.targetStart = { x: spec.targetSpawn.x * TS + TS / 2, y: spec.targetSpawn.y * TS + TS / 2 };

    // 8. Keys.
    level.keys = (spec.keys || []).map(function (k) {
      return { x: k.x * TS + TS / 2, y: k.y * TS + TS / 2, id: k.id, label: k.label || 'Key', taken: false, picked: false };
    });

    // 9. Guards.
    level.guards = (spec.guards || []).map(function (g, i) {
      var path = g.path.map(function (p) { return { x: (p[0] + 0.5) * TS, y: (p[1] + 0.5) * TS }; });
      return {
        id: 'g' + i, type: g.type || 'guard', name: g.name || null,
        path: path, wait: g.wait == null ? 1.2 : g.wait,
        speed: g.speed || 50, fov: g.fov || 1.15, range: g.range || 320,
        facing: g.facing == null ? null : g.facing,
        elite: !!g.elite
      };
    });

    // 10. Alarm responders.
    level.alarmSpawns = (spec.alarmSpawns || []).map(function (a) {
      return { path: a.path.map(function (p) { return { x: (p[0] + 0.5) * TS, y: (p[1] + 0.5) * TS }; }), type: a.type || 'responder' };
    });

    level.nav = new VK.Sight.Nav(level);
    VK.Sight.buildLights(level);
    level.bounds = { w: cols * TS, h: rows * TS };
    return level;
  }

  /* --------------------------------------------------------------- briefs */

  var LEVELS = [
    {
      id: 'gilded-hour', index: 0, env: 'manor', cols: 26, rows: 18, ambient: 0.10,
      name: 'The Gilded Hour',
      place: 'Marlowe Estate — the great hall, 11:40 pm',
      target: { name: 'Lord Ambrose Vane', title: 'Master of the Marlowe Estate', note: 'Alone in his study. He dismisses the staff at midnight.' },
      brief: 'Lord Vane sold the Vesper family to the men who burned their house. Tonight he works late in his study, above the great hall.',
      hint: 'The hall is watched. The service stair behind the corridor is not.',
      par: 70,
      traps: [{ x: 11, y: 7, r: 90 }],
      spawn: { x: 5, y: 15 }, exit: { x: 4, y: 15 }, targetSpawn: { x: 22, y: 4 },
      rooms: [
        { x: 4, y: 4, w: 14, h: 7, tile: 'floor' },
        { x: 19, y: 3, w: 6, h: 5, tile: 'carpet' },
        { x: 4, y: 12, w: 8, h: 5, tile: 'floor' },
        { x: 13, y: 12, w: 11, h: 3, tile: 'floor' },
        { x: 19, y: 9, w: 5, h: 2, tile: 'floor' }
      ],
      doors: [
        { x: 8, y: 11 }, { x: 12, y: 13 }, { x: 18, y: 4 },
        { x: 15, y: 11 }, { x: 21, y: 11 }, { x: 21, y: 8 }
      ],
      props: [
        { x: 6, y: 5, tile: 'tall' }, { x: 10, y: 5, tile: 'tall' }, { x: 14, y: 5, tile: 'tall' },
        { x: 6, y: 9, tile: 'tall' }, { x: 10, y: 9, tile: 'tall' }, { x: 14, y: 9, tile: 'tall' },
        { x: 8, y: 7, w: 7, h: 1, tile: 'carpet' },
        { x: 17, y: 8, w: 1, h: 2, tile: 'low' },
        { x: 22, y: 3, w: 2, h: 1, tile: 'low' },
        { x: 23, y: 7, tile: 'hide' }, { x: 4, y: 4, tile: 'hide' },
        { x: 13, y: 14, tile: 'hide' }, { x: 19, y: 10, tile: 'hide' },
        { x: 17, y: 10, tile: 'plant' }, { x: 11, y: 16, tile: 'plant' }
      ],
      lights: [
        { x: 11, y: 7, r: 380, color: '#ffcf8a', intensity: 1 },
        { x: 5, y: 8, r: 170, color: '#ffc37a', intensity: 0.6 },
        { x: 7, y: 14, r: 200, color: '#ffcf8a', intensity: 0.8 },
        { x: 17, y: 13, r: 200, color: '#ffcf8a', intensity: 0.65 },
        { x: 21, y: 9.5, r: 150, color: '#9fb8ff', intensity: 0.5 },
        { x: 22, y: 5, r: 230, color: '#ffb96b', intensity: 0.85 }
      ],
      guards: [
        { path: [[6, 7], [15, 7]], wait: 1.5, speed: 46, fov: 1.2, range: 310, name: 'Hall footman' },
        { path: [[15, 13], [22, 13]], wait: 1.2, speed: 50, fov: 1.15, range: 300, name: 'Gallery guard' },
        { path: [[19.5, 6.5]], wait: 2, speed: 0, fov: 1.1, range: 230, facing: -2.0, name: 'Butler' },
        { path: [[22, 4], [22, 6], [21, 5]], type: 'target', wait: 2.2, speed: 18, fov: 0.8, range: 170, name: 'Lord Ambrose Vane' }
      ],
      keys: [],
      alarmSpawns: [{ path: [[13, 13], [13, 9]] }, { path: [[22, 12], [22, 9]] }],
      notes: []
    },

    {
      id: 'service-stair', index: 1, env: 'manor', cols: 26, rows: 18, ambient: 0.09,
      name: 'The Service Stair',
      place: 'Marlowe Estate — the servants\u2019 floor, 12:20 am',
      target: { name: 'Doctor Edmund Rusk', title: 'Family physician, keeper of the ledger', note: 'Sleeps in the east suite, behind the landing watch.' },
      brief: 'Rusk keeps the estate\u2019s second ledger — the one that names the men who paid for the fire. He has taken the east suite for the night.',
      hint: 'The landing is watched. The suite has a front door and a crawl.',
      par: 80,
      traps: [{ x: 10, y: 5, r: 85 }],
      spawn: { x: 5, y: 13 }, exit: { x: 4, y: 13 }, targetSpawn: { x: 23, y: 13 },
      rooms: [
        { x: 4, y: 10, w: 8, h: 5, tile: 'floor' },
        { x: 13, y: 10, w: 7, h: 5, tile: 'floor' },
        { x: 4, y: 3, w: 21, h: 6, tile: 'carpet' },
        { x: 21, y: 10, w: 4, h: 5, tile: 'carpet' }
      ],
      doors: [
        { x: 12, y: 12 }, { x: 7, y: 9 }, { x: 16, y: 9 },
        { x: 20, y: 12 }, { x: 23, y: 9, type: 'vent' }
      ],
      props: [
        { x: 8, y: 5, tile: 'tall' }, { x: 12, y: 5, tile: 'tall' }, { x: 16, y: 5, tile: 'tall' }, { x: 20, y: 5, tile: 'tall' },
        { x: 4, y: 10, w: 2, h: 1, tile: 'low' },
        { x: 9, y: 12, w: 1, h: 2, tile: 'low' },
        { x: 14, y: 13, w: 2, h: 1, tile: 'low' },
        { x: 22, y: 14, w: 2, h: 1, tile: 'low' },
        { x: 24, y: 4, tile: 'hide' }, { x: 4, y: 8, tile: 'hide' },
        { x: 19, y: 10, tile: 'hide' }, { x: 6, y: 3, tile: 'hide' },
        { x: 24, y: 10, tile: 'plant' }, { x: 10, y: 8, tile: 'plant' }
      ],
      lights: [
        { x: 10, y: 4, r: 380, color: '#ffcf8a', intensity: 1 },
        { x: 6, y: 4, r: 170, color: '#ffc37a', intensity: 0.6 },
        { x: 6, y: 13, r: 200, color: '#ffcf8a', intensity: 0.8 },
        { x: 16, y: 12, r: 220, color: '#ffcf8a', intensity: 0.7 },
        { x: 23, y: 12, r: 230, color: '#ffb96b', intensity: 0.85 },
        { x: 22, y: 4, r: 190, color: '#9fb8ff', intensity: 0.5 }
      ],
      guards: [
        { path: [[5, 11], [10, 11]], wait: 1.2, speed: 44, fov: 1.15, range: 290, name: 'Cook' },
        { path: [[14, 11], [18, 11]], wait: 1.3, speed: 50, fov: 1.15, range: 300, name: 'Hall boy' },
        { path: [[6, 6], [18, 6]], wait: 1.4, speed: 48, fov: 1.15, range: 330, name: 'Night watch' },
        { path: [[21.5, 11.5]], wait: 2, speed: 0, fov: 1.1, range: 300, facing: 3.14, name: 'Rusk\u2019s man' },
        { path: [[23, 13], [22, 12], [23, 11]], type: 'target', wait: 2, speed: 18, fov: 0.8, range: 170, name: 'Doctor Edmund Rusk' }
      ],
      keys: [],
      alarmSpawns: [{ path: [[11, 12], [12, 7]] }, { path: [[17, 10], [17, 5]] }],
      notes: []
    },

    {
      id: 'table-for-two', index: 2, env: 'club', cols: 26, rows: 18, ambient: 0.085,
      name: 'Table for Two',
      place: 'The Ivory Club — the main floor, 1:05 am',
      target: { name: 'Silas Crane', title: 'Owner of the Ivory Club', note: 'Holds court in the private office above the stage.' },
      brief: 'Crane launders the Vesper money through the club and keeps the only copy of the transfer ledger in his office. The floor is loud enough to cover a whisper.',
      hint: 'The tables break low sight. Crane\u2019s bodyguard watches the office door.',
      par: 85,
      traps: [{ x: 11, y: 7, r: 85 }],
      spawn: { x: 4, y: 15 }, exit: { x: 3, y: 15 }, targetSpawn: { x: 23, y: 5 },
      rooms: [
        { x: 3, y: 12, w: 6, h: 5, tile: 'floor' },
        { x: 3, y: 4, w: 17, h: 7, tile: 'floor' },
        { x: 21, y: 3, w: 4, h: 4, tile: 'carpet' },
        { x: 21, y: 8, w: 4, h: 4, tile: 'floor' }
      ],
      doors: [
        { x: 6, y: 11 }, { x: 20, y: 5 }, { x: 20, y: 10 }, { x: 22, y: 7 }
      ],
      props: [
        { x: 3, y: 4, w: 2, h: 1, tile: 'low' },
        { x: 5, y: 6, w: 2, h: 1, tile: 'low' }, { x: 9, y: 6, w: 2, h: 1, tile: 'low' },
        { x: 13, y: 6, w: 2, h: 1, tile: 'low' }, { x: 17, y: 6, w: 2, h: 1, tile: 'low' },
        { x: 5, y: 9, w: 2, h: 1, tile: 'low' }, { x: 9, y: 9, w: 2, h: 1, tile: 'low' },
        { x: 13, y: 9, w: 2, h: 1, tile: 'low' }, { x: 17, y: 9, w: 2, h: 1, tile: 'low' },
        { x: 21, y: 8, w: 1, h: 1, tile: 'tall' }, { x: 24, y: 10, w: 1, h: 2, tile: 'tall' },
        { x: 22, y: 3, w: 2, h: 1, tile: 'low' },
        { x: 3, y: 10, tile: 'hide' }, { x: 19, y: 4, tile: 'hide' },
        { x: 23, y: 11, tile: 'hide' }, { x: 8, y: 12, tile: 'hide' },
        { x: 4, y: 12, tile: 'plant' }, { x: 3, y: 7, tile: 'statue' }
      ],
      lights: [
        { x: 11, y: 7, r: 380, color: '#ffb074', intensity: 1 },
        { x: 5, y: 5, r: 180, color: '#ffcf8a', intensity: 0.7 },
        { x: 17, y: 5, r: 190, color: '#ff9c7a', intensity: 0.6 },
        { x: 5, y: 14, r: 180, color: '#ffcf8a', intensity: 0.75 },
        { x: 23, y: 4, r: 220, color: '#ffbe7d', intensity: 0.85 },
        { x: 23, y: 9, r: 170, color: '#9fb8ff', intensity: 0.5 }
      ],
      guards: [
        { path: [[5, 4], [18, 4]], wait: 1.3, speed: 50, fov: 1.15, range: 320, name: 'Floor manager' },
        { path: [[5, 10], [18, 10]], wait: 1.1, speed: 48, fov: 1.1, range: 300, name: 'Barman' },
        { path: [[22.5, 4.5]], wait: 2, speed: 0, fov: 1.15, range: 300, facing: 3.14, name: 'Crane\u2019s bodyguard', elite: true },
        { path: [[22, 9], [23, 10]], wait: 1.4, speed: 42, fov: 1.1, range: 280, name: 'Storeroom hand' },
        { path: [[23, 5], [22, 4], [23, 6]], type: 'target', wait: 2.2, speed: 18, fov: 0.8, range: 170, name: 'Silas Crane' }
      ],
      keys: [],
      alarmSpawns: [{ path: [[6, 13], [6, 7]] }, { path: [[19, 10], [16, 10]] }],
      notes: []
    },

    {
      id: 'backstage', index: 3, env: 'club', cols: 26, rows: 18, ambient: 0.08,
      name: 'Backstage',
      place: 'The Ivory Club — beneath the stage, 1:40 am',
      target: { name: 'Mister Fenn', title: 'Stage manager, keeper of the books', note: 'Locked in the star\u2019s dressing room with two of Crane\u2019s men.' },
      brief: 'Fenn moved Crane\u2019s papers below the stage when the raid was announced. Two men face the dressing-room door. The vent behind them does not.',
      hint: 'Two men face the door. The vent comes up behind them, and the rig will drop on them.',
      par: 85,
      traps: [{ x: 21, y: 9, r: 80 }],
      spawn: { x: 4, y: 15 }, exit: { x: 3, y: 15 }, targetSpawn: { x: 21, y: 4 },
      rooms: [
        { x: 3, y: 13, w: 6, h: 4, tile: 'floor' },
        { x: 10, y: 12, w: 14, h: 4, tile: 'floor' },
        { x: 10, y: 7, w: 5, h: 4, tile: 'floor' },
        { x: 16, y: 7, w: 9, h: 4, tile: 'floor' },
        { x: 18, y: 3, w: 7, h: 3, tile: 'carpet' }
      ],
      doors: [
        { x: 9, y: 14 }, { x: 12, y: 11 }, { x: 15, y: 9 },
        { x: 21, y: 6 }, { x: 24, y: 6, type: 'vent' }
      ],
      props: [
        { x: 10, y: 7, w: 1, h: 1, tile: 'tall' }, { x: 14, y: 7, w: 1, h: 1, tile: 'tall' },
        { x: 11, y: 10, w: 1, h: 1, tile: 'low' },
        { x: 16, y: 7, w: 2, h: 1, tile: 'low' },
        { x: 23, y: 10, w: 1, h: 1, tile: 'low' },
        { x: 11, y: 15, w: 2, h: 1, tile: 'low' }, { x: 22, y: 12, w: 1, h: 1, tile: 'low' },
        { x: 22, y: 3, w: 2, h: 1, tile: 'low' },
        { x: 24, y: 5, tile: 'hide' }, { x: 18, y: 7, tile: 'hide' },
        { x: 24, y: 7, tile: 'hide' }, { x: 8, y: 16, tile: 'hide' },
        { x: 20, y: 12, tile: 'plant' }, { x: 13, y: 12, tile: 'statue' }
      ],
      lights: [
        { x: 20, y: 8, r: 310, color: '#ffcf8a', intensity: 0.95 },
        { x: 16, y: 14, r: 230, color: '#ffcf8a', intensity: 0.7 },
        { x: 12, y: 8, r: 180, color: '#ff8a5e', intensity: 0.6 },
        { x: 21, y: 4, r: 230, color: '#ffbe7d', intensity: 0.85 },
        { x: 5, y: 14, r: 170, color: '#ffcf8a', intensity: 0.6 },
        { x: 21, y: 13, r: 170, color: '#9fb8ff', intensity: 0.45 }
      ],
      guards: [
        { path: [[11, 13], [22, 13]], wait: 1.2, speed: 48, fov: 1.15, range: 310, name: 'Doorman' },
        { path: [[11, 14], [22, 14]], wait: 1.4, speed: 50, fov: 1.15, range: 300, name: 'Bouncer' },
        { path: [[20, 8]], wait: 2, speed: 0, fov: 1.2, range: 310, facing: -1.57, name: 'Fenn\u2019s first man', elite: true },
        { path: [[22, 8]], wait: 2, speed: 0, fov: 1.2, range: 310, facing: -1.57, name: 'Fenn\u2019s second man', elite: true },
        { path: [[21, 4], [19, 4], [22, 5]], type: 'target', wait: 1.8, speed: 18, fov: 0.8, range: 170, name: 'Mister Fenn' }
      ],
      keys: [],
      alarmSpawns: [{ path: [[6, 14], [6, 9]] }, { path: [[16, 13], [16, 9]] }],
      notes: []
    },

    {
      id: 'fifth-balcony', index: 4, env: 'opera', cols: 26, rows: 18, ambient: 0.075,
      name: 'The Fifth Balcony',
      place: 'The Winter Palace — the fifth balcony, 9:15 pm',
      target: { name: 'Countess Ilse Varga', title: 'Patron of the Winter Palace', note: 'Watches the second act from the royal box, one guard at the curtain.' },
      brief: 'The Countess signed the order that emptied the Vesper house before the fire. She never misses the second act.',
      hint: 'The balcony walk is one long cone. Cross it between the pillars, or take the stair.',
      par: 90,
      traps: [{ x: 14, y: 10, r: 85 }],
      spawn: { x: 4, y: 15 }, exit: { x: 3, y: 15 }, targetSpawn: { x: 21, y: 4 },
      rooms: [
        { x: 3, y: 13, w: 7, h: 4, tile: 'carpet' },
        { x: 3, y: 9, w: 20, h: 3, tile: 'carpet' },
        { x: 20, y: 13, w: 4, h: 3, tile: 'floor' },
        { x: 18, y: 3, w: 6, h: 5, tile: 'carpet' }
      ],
      doors: [
        { x: 5, y: 12 }, { x: 21, y: 12 }, { x: 20, y: 8 }
      ],
      props: [
        { x: 6, y: 9, tile: 'tall' }, { x: 10, y: 9, tile: 'tall' },
        { x: 14, y: 9, tile: 'tall' }, { x: 18, y: 9, tile: 'tall' },
        { x: 8, y: 11, tile: 'tall' }, { x: 12, y: 11, tile: 'tall' },
        { x: 16, y: 11, tile: 'tall' }, { x: 20, y: 11, tile: 'tall' },
        { x: 3, y: 13, w: 2, h: 1, tile: 'low' },
        { x: 23, y: 15, w: 1, h: 1, tile: 'low' },
        { x: 19, y: 3, w: 3, h: 1, tile: 'low' },
        { x: 3, y: 10, tile: 'hide' }, { x: 22, y: 13, tile: 'hide' },
        { x: 21, y: 7, tile: 'hide' }, { x: 9, y: 15, tile: 'hide' },
        { x: 6, y: 15, tile: 'plant' }, { x: 19, y: 15, tile: 'statue' }
      ],
      lights: [
        { x: 7, y: 10, r: 300, color: '#ffd9a0', intensity: 0.85 },
        { x: 17, y: 10, r: 300, color: '#ffd9a0', intensity: 0.85 },
        { x: 5, y: 15, r: 190, color: '#a9c4e6', intensity: 0.55 },
        { x: 21, y: 4, r: 250, color: '#ffb46b', intensity: 0.9 },
        { x: 22, y: 15, r: 150, color: '#9fb8ff', intensity: 0.45 }
      ],
      guards: [
        { path: [[4, 14], [8, 14]], wait: 1.3, speed: 44, fov: 1.15, range: 290, name: 'Foyer steward' },
        { path: [[5, 10], [19, 10]], wait: 1.6, speed: 46, fov: 1.05, range: 380, name: 'Balcony usher' },
        { path: [[21.5, 14.5]], wait: 2, speed: 0, fov: 1.15, range: 300, facing: -1.57, name: 'Stair guard' },
        { path: [[19.5, 6.5]], wait: 2, speed: 0, fov: 1.15, range: 300, facing: 1.57, name: 'The Countess\u2019s man', elite: true },
        { path: [[21, 4], [22, 5], [21, 6]], type: 'target', wait: 2.6, speed: 16, fov: 0.8, range: 170, name: 'Countess Ilse Varga' }
      ],
      keys: [],
      alarmSpawns: [{ path: [[6, 13], [6, 10]] }, { path: [[21, 14], [21, 10]] }],
      notes: []
    },

    {
      id: 'dressing-room', index: 5, env: 'opera', cols: 26, rows: 18, ambient: 0.07,
      name: 'The Dressing Room',
      place: 'The Winter Palace — backstage, 10:05 pm',
      target: { name: 'Baron Otto Hess', title: 'The Palace\u2019s paymaster', note: 'Waits in the star\u2019s dressing room with two men at the door.' },
      brief: 'Hess paid the arsonists and kept a receipt. He is in the star\u2019s dressing room, behind two men who never turn their backs.',
      hint: 'Two men face the door. The crawl along the wall comes up behind them.',
      par: 85,
      traps: [{ x: 18, y: 9, r: 80 }],
      spawn: { x: 4, y: 15 }, exit: { x: 3, y: 15 }, targetSpawn: { x: 21, y: 6 },
      rooms: [
        { x: 3, y: 13, w: 6, h: 4, tile: 'floor' },
        { x: 10, y: 11, w: 14, h: 4, tile: 'floor' },
        { x: 13, y: 4, w: 11, h: 6, tile: 'floor' }
      ],
      doors: [
        { x: 9, y: 13 }, { x: 18, y: 10 },
        { x: 22, y: 10, type: 'vent' }, { x: 23, y: 10, type: 'vent' }
      ],
      props: [
        { x: 14, y: 4, w: 2, h: 1, tile: 'low' }, { x: 21, y: 4, w: 2, h: 1, tile: 'low' },
        { x: 13, y: 6, w: 1, h: 1, tile: 'tall' }, { x: 20, y: 8, w: 1, h: 1, tile: 'tall' },
        { x: 11, y: 14, w: 2, h: 1, tile: 'low' }, { x: 21, y: 11, w: 2, h: 1, tile: 'low' },
        { x: 23, y: 9, tile: 'hide' }, { x: 13, y: 8, tile: 'hide' },
        { x: 14, y: 14, tile: 'hide' }, { x: 22, y: 13, tile: 'hide' },
        { x: 4, y: 14, tile: 'plant' }, { x: 23, y: 5, tile: 'statue' }
      ],
      lights: [
        { x: 18, y: 6, r: 320, color: '#ffd9a0', intensity: 0.85 },
        { x: 16, y: 13, r: 240, color: '#c9b48a', intensity: 0.6 },
        { x: 5, y: 14, r: 180, color: '#ffcf8a', intensity: 0.6 },
        { x: 21, y: 13, r: 180, color: '#9fb8ff', intensity: 0.45 }
      ],
      guards: [
        { path: [[11, 12], [22, 12]], wait: 1.2, speed: 50, fov: 1.2, range: 320, name: 'Corridor man' },
        { path: [[22, 13], [11, 13]], wait: 1.4, speed: 48, fov: 1.15, range: 300, name: 'Corridor man' },
        { path: [[16, 9]], wait: 2, speed: 0, fov: 1.2, range: 320, facing: 0.7, name: 'Hess\u2019s first man', elite: true },
        { path: [[20, 9]], wait: 2, speed: 0, fov: 1.2, range: 320, facing: 2.4, name: 'Hess\u2019s second man', elite: true },
        { path: [[21, 6], [19, 6], [22, 7]], type: 'target', wait: 1.8, speed: 16, fov: 0.8, range: 170, name: 'Baron Otto Hess' }
      ],
      keys: [],
      alarmSpawns: [{ path: [[5, 15], [18, 12]] }, { path: [[23, 12], [18, 12]] }],
      notes: []
    },

    {
      id: 'curtain-call', index: 6, env: 'opera', cols: 26, rows: 18, ambient: 0.065,
      name: 'Curtain Call',
      place: 'The Winter Palace — the manager\u2019s floor, 11:50 pm',
      target: { name: 'The Impresario', title: 'Director of the Winter Palace', note: 'Barricaded in the manager\u2019s office with his private guard. He has already called the police.' },
      brief: 'The Impresario is the last name on the ledger and the first to know you are coming. His office sits above the gallery, and the house is awake.',
      hint: 'Two routes into the office, two lamps, five men. Start the alarm and the job gets worse, not lost.',
      par: 95,
      traps: [{ x: 11, y: 9, r: 85 }, { x: 21, y: 4, r: 70 }],
      spawn: { x: 4, y: 15 }, exit: { x: 3, y: 15 }, targetSpawn: { x: 21, y: 3 },
      rooms: [
        { x: 3, y: 12, w: 8, h: 5, tile: 'carpet' },
        { x: 3, y: 8, w: 20, h: 3, tile: 'carpet' },
        { x: 13, y: 4, w: 4, h: 3, tile: 'floor' },
        { x: 18, y: 2, w: 7, h: 5, tile: 'carpet' }
      ],
      doors: [
        { x: 6, y: 11 }, { x: 14, y: 7 }, { x: 20, y: 7 }, { x: 17, y: 5 }
      ],
      props: [
        { x: 7, y: 8, tile: 'tall' }, { x: 11, y: 8, tile: 'tall' },
        { x: 15, y: 8, tile: 'tall' }, { x: 19, y: 8, tile: 'tall' },
        { x: 12, y: 10, w: 3, h: 1, tile: 'low' }, { x: 3, y: 9, w: 1, h: 1, tile: 'low' },
        { x: 8, y: 15, w: 2, h: 1, tile: 'low' }, { x: 10, y: 12, w: 1, h: 1, tile: 'low' },
        { x: 13, y: 4, w: 1, h: 2, tile: 'tall' }, { x: 16, y: 4, w: 1, h: 1, tile: 'tall' },
        { x: 22, y: 2, w: 2, h: 1, tile: 'low' },
        { x: 24, y: 6, tile: 'hide' }, { x: 3, y: 10, tile: 'hide' },
        { x: 10, y: 12, tile: 'hide' }, { x: 15, y: 6, tile: 'hide' },
        { x: 6, y: 16, tile: 'plant' }, { x: 19, y: 4, tile: 'statue' }
      ],
      lights: [
        { x: 11, y: 9, r: 380, color: '#ffd9a0', intensity: 1 },
        { x: 21, y: 9, r: 280, color: '#ffd9a0', intensity: 0.8 },
        { x: 6, y: 14, r: 200, color: '#ffd9a0', intensity: 0.7 },
        { x: 21, y: 3, r: 250, color: '#ffb46b', intensity: 0.85 },
        { x: 14, y: 5, r: 160, color: '#a9c4e6', intensity: 0.5 }
      ],
      guards: [
        { path: [[4, 14], [9, 14]], wait: 1.2, speed: 48, fov: 1.15, range: 300, name: 'Entrance guard' },
        { path: [[5, 9], [19, 9]], wait: 1.4, speed: 50, fov: 1.15, range: 320, name: 'Gallery guard' },
        { path: [[14.5, 5.5]], wait: 2, speed: 0, fov: 1.2, range: 300, facing: 1.57, name: 'Archive guard' },
        { path: [[21.5, 6]], wait: 2, speed: 0, fov: 1.2, range: 320, facing: 1.57, name: 'Office guard', elite: true },
        { path: [[21, 3], [19, 3], [22, 4]], type: 'target', wait: 1.8, speed: 18, fov: 0.85, range: 180, name: 'The Impresario' }
      ],
      keys: [],
      alarmSpawns: [
        { path: [[6, 13], [6, 9]] }, { path: [[22, 10], [22, 7]] }, { path: [[14, 8], [14, 5]] }
      ],
      notes: []
    }
  ];

  LEVELS.forEach(function (spec) { spec.dark = spec.ambient; });


  /* ---------------------------------------------------------- level art */

  function noise(x, y, salt) {
    var h = (x * 374761393 + y * 668265263 + salt * 2147483647) >>> 0;
    h = (h ^ (h >> 13)) * 1274126177 >>> 0;
    return ((h ^ (h >> 16)) >>> 0) / 4294967296;
  }

  function renderStatic(level) {
    var TSz = level.TS, W = level.cols * TSz, H = level.rows * TSz;
    var pal = level.palette;
    var c = document.createElement('canvas');
    c.width = W; c.height = H;
    var g = c.getContext('2d');
    g.fillStyle = '#0D0F15';
    g.fillRect(0, 0, W, H);
    // The unbuilt ground outside the rooms: a quiet grid and grain, so a
    // gap in the plan reads as solid mass rather than as a hole in the page.
    g.strokeStyle = 'rgba(255,255,255,0.028)';
    g.lineWidth = 1;
    for (var vy = 0; vy < H; vy += TSz) {
      g.beginPath(); g.moveTo(0, vy + 0.5); g.lineTo(W, vy + 0.5); g.stroke();
    }
    for (var vx = 0; vx < W; vx += TSz) {
      g.beginPath(); g.moveTo(vx + 0.5, 0); g.lineTo(vx + 0.5, H); g.stroke();
    }
    var vrng = new C.RNG(99);
    g.fillStyle = 'rgba(255,255,255,0.02)';
    for (var vi = 0; vi < 900; vi++) {
      g.fillRect(Math.floor(vrng.next() * W), Math.floor(vrng.next() * H), 2, 1);
    }

    for (var ty = 0; ty < level.rows; ty++) {
      for (var tx = 0; tx < level.cols; tx++) {
        var t = level.tiles[ty * level.cols + tx];
        var x = tx * TSz, y = ty * TSz;
        if (t === T.VOID) continue;

        if (t === T.WALL) { drawWall(g, level, tx, ty, x, y, pal); continue; }

        if (t !== T.LOW) drawFloor(g, level, tx, ty, x, y, pal, t);
        if (t === T.CARPET) drawCarpetEdge(g, level, tx, ty, x, y, pal);
        if (t === T.VENT) drawVent(g, x, y, pal);
        if (t === T.HIDE) drawCurtain(g, level, tx, ty, x, y, pal);
        if (t === T.GLASS) drawGlass(g, x, y, pal, false);
        if (t === T.WINDOW) drawGlass(g, x, y, pal, true);
        if (t === T.LOW) drawLow(g, level, tx, ty, x, y, pal);
        if (t === T.PLANT) drawPlant(g, x, y, pal);
        if (t === T.STATUE) drawStatue(g, x, y, pal);
        if (t === T.TALL) drawTall(g, level, tx, ty, x, y, pal);
        if (t === T.EXIT) drawExitPad(g, x, y, pal);
      }
    }

    // A second, transparent plate of hairlines: drawn after the night falls,
    // so walls keep an edge instead of dissolving into it.
    var ec = document.createElement('canvas');
    ec.width = W; ec.height = H;
    var eg = ec.getContext('2d');
    for (var ey = 0; ey < level.rows; ey++) {
      for (var ex = 0; ex < level.cols; ex++) {
        if (level.tiles[ey * level.cols + ex] !== T.WALL) continue;
        var px = ex * TSz, py = ey * TSz;
        // A cool top-face wash, so a wall reads as a mass in the dark rather
        // than a hole in the floor.
        eg.fillStyle = 'rgba(124,140,166,0.055)';
        eg.fillRect(px, py, TSz, TSz);
        if (level.tiles[(ey - 1) * level.cols + ex] !== T.WALL) {
          eg.fillStyle = 'rgba(160,176,204,0.07)';
          eg.fillRect(px, py, TSz, 5);
        }
        var nUp = level.tiles[(ey - 1) * level.cols + ex];
        var nDown = level.tiles[(ey + 1) * level.cols + ex];
        var nLeft = level.tiles[ey * level.cols + ex - 1];
        var nRight = level.tiles[ey * level.cols + ex + 1];
        eg.strokeStyle = 'rgba(150,170,196,0.30)';
        eg.lineWidth = 1;
        if (nUp !== T.WALL && nUp !== T.VOID) { eg.beginPath(); eg.moveTo(px, py + 0.5); eg.lineTo(px + TSz, py + 0.5); eg.stroke(); }
        if (nLeft !== T.WALL && nLeft !== T.VOID) { eg.beginPath(); eg.moveTo(px + 0.5, py); eg.lineTo(px + 0.5, py + TSz); eg.stroke(); }
        if (nRight !== T.WALL && nRight !== T.VOID) { eg.beginPath(); eg.moveTo(px + TSz - 0.5, py); eg.lineTo(px + TSz - 0.5, py + TSz); eg.stroke(); }
        if (nDown !== T.WALL && nDown !== T.VOID) {
          eg.strokeStyle = 'rgba(192,154,72,0.55)';
          eg.beginPath(); eg.moveTo(px, py + TSz - 2.5); eg.lineTo(px + TSz, py + TSz - 2.5); eg.stroke();
          eg.strokeStyle = 'rgba(237,230,214,0.16)';
          eg.beginPath(); eg.moveTo(px, py + TSz - 5.5); eg.lineTo(px + TSz, py + TSz - 5.5); eg.stroke();
        }
      }
    }
    level.lights.forEach(function (L) { drawFixture(g, L, pal); });

    level.edgeCanvas = ec;
    return c;
  }

  function drawFixture(g, L, pal) {
    var big = L.r >= 260;
    g.save();
    g.translate(L.x, L.y);
    // A warm halo in the paint itself: the lamp's own bloom comes later.
    var halo = g.createRadialGradient(0, 0, 1, 0, 0, big ? 46 : 26);
    halo.addColorStop(0, 'rgba(255,214,150,0.18)');
    halo.addColorStop(1, 'rgba(255,214,150,0)');
    g.fillStyle = halo;
    g.beginPath();
    g.arc(0, 0, big ? 46 : 26, 0, Math.PI * 2);
    g.fill();

    if (big) {
      // Chandelier: brass ring, six candles, a hint of crystal.
      g.strokeStyle = '#8A6A32';
      g.lineWidth = 2;
      g.beginPath(); g.arc(0, 0, 15, 0, Math.PI * 2); g.stroke();
      g.strokeStyle = 'rgba(214,178,106,0.55)';
      g.lineWidth = 1;
      g.beginPath(); g.arc(0, 0, 9, 0, Math.PI * 2); g.stroke();
      for (var i = 0; i < 6; i++) {
        var a = (i / 6) * Math.PI * 2;
        var cx = Math.cos(a) * 15, cy = Math.sin(a) * 15;
        g.fillStyle = '#E9E2D0';
        g.beginPath(); g.arc(cx, cy, 1.8, 0, Math.PI * 2); g.fill();
        g.fillStyle = 'rgba(255,196,120,0.55)';
        g.beginPath(); g.arc(cx, cy, 3.4, 0, Math.PI * 2); g.fill();
        g.strokeStyle = 'rgba(214,178,106,0.18)';
        g.beginPath(); g.moveTo(0, 0); g.lineTo(cx, cy); g.stroke();
      }
      g.fillStyle = '#6B5224';
      g.beginPath(); g.arc(0, 0, 3, 0, Math.PI * 2); g.fill();
    } else {
      // Sconce: a brass dish on the wall.
      g.fillStyle = '#7A5C2A';
      g.beginPath(); g.arc(0, 0, 5, 0, Math.PI * 2); g.fill();
      g.fillStyle = 'rgba(255,206,140,0.75)';
      g.beginPath(); g.arc(0, 0, 2.4, 0, Math.PI * 2); g.fill();
      g.strokeStyle = 'rgba(214,178,106,0.28)';
      g.beginPath(); g.arc(0, 0, 9, 0, Math.PI * 2); g.stroke();
    }
    g.restore();
  }

  function drawFloor(g, level, tx, ty, x, y, pal, t) {
    var env = level.env;
    if (t === T.CARPET) {
      g.fillStyle = noise(tx, ty, 1) > 0.5 ? pal.carpet : pal.carpetAlt;
      g.fillRect(x, y, TSz, TSz);
      g.save();
      g.globalAlpha = 0.13;
      g.strokeStyle = pal.accent;
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(x + 16, y + 7);
      g.lineTo(x + 25, y + 16);
      g.lineTo(x + 16, y + 25);
      g.lineTo(x + 7, y + 16);
      g.closePath();
      g.stroke();
      g.globalAlpha = 0.06;
      g.fillStyle = '#000';
      g.fillRect(x, y + 31, 32, 1);
      g.restore();
      return;
    }
    if (t === T.DARK) {
      g.fillStyle = '#181920';
      g.fillRect(x, y, TSz, TSz);
      g.fillStyle = 'rgba(0,0,0,0.22)';
      g.fillRect(x, y, TSz, TSz);
      return;
    }
    if (t === T.VENT) {
      g.fillStyle = '#191B22';
      g.fillRect(x, y, TSz, TSz);
      return;
    }
    if (t === T.HIDE) {
      g.fillStyle = pal.floor;
      g.fillRect(x, y, TSz, TSz);
      return;
    }

    g.fillStyle = pal.floor;
    g.fillRect(x, y, TSz, TSz);

    if (env === 'manor' || env === 'club') {
      // Long oak boards laid in courses, with a joint every other board.
      var board = 16;
      var offset = (ty % 3) * 9;
      for (var b = 0; b < 2; b++) {
        var by = y + b * board;
        g.fillStyle = (b + tx + ty) % 3 === 0 ? pal.floorAlt : pal.floor;
        g.fillRect(x, by, TSz, board - 1);
        g.fillStyle = 'rgba(0,0,0,0.20)';
        g.fillRect(x, by + board - 1, TSz, 1);
        if (b === 0) {
          g.fillStyle = 'rgba(0,0,0,0.14)';
          g.fillRect(x + ((offset + tx * 11) % 24) + 4, by, 1, board - 1);
        }
        g.fillStyle = 'rgba(255,255,255,0.03)';
        g.fillRect(x, by + 1, TSz, 1);
      }
      if (env === 'club') {
        g.fillStyle = 'rgba(193,148,74,0.08)';
        g.fillRect(x, y + 15, TSz, 1);
      }
    } else {
      // Big stone flags with a hairline joint.
      g.fillStyle = noise(tx, ty, 3) > 0.5 ? pal.floorAlt : pal.floor;
      g.fillRect(x + 1, y + 1, TSz - 2, TSz - 2);
      g.fillStyle = 'rgba(0,0,0,0.28)';
      g.fillRect(x, y, TSz, 1);
      g.fillRect(x, y, 1, TSz);
      g.fillStyle = 'rgba(255,255,255,0.03)';
      g.fillRect(x + 1, y + 1, TSz - 2, 1);
    }

    var n = noise(tx, ty, 5);
    g.globalAlpha = 0.10;
    g.fillStyle = n > 0.5 ? '#000' : pal.trimDim;
    g.fillRect(x + 4 + Math.floor(n * 18), y + 6 + Math.floor((1 - n) * 16), 6, 1);
    g.globalAlpha = 0.055;
    g.strokeStyle = '#000';
    g.beginPath();
    g.moveTo(x + 3 + n * 12, y + 27);
    g.lineTo(x + 12 + n * 10, y + 24);
    g.stroke();
    g.globalAlpha = 1;
  }

  function drawCarpetEdge(g, level, tx, ty, x, y, pal) {
    g.save();
    var l = level.tiles[ty * level.cols + tx - 1];
    var r = level.tiles[ty * level.cols + tx + 1];
    var u = level.tiles[(ty - 1) * level.cols + tx];
    var d = level.tiles[(ty + 1) * level.cols + tx];
    g.fillStyle = pal.trimDim;
    g.globalAlpha = 0.8;
    if (l !== T.CARPET) g.fillRect(x, y, 2, TSz);
    if (r !== T.CARPET) g.fillRect(x + TSz - 2, y, 2, TSz);
    if (u !== T.CARPET) g.fillRect(x, y, TSz, 2);
    if (d !== T.CARPET) g.fillRect(x, y + TSz - 2, TSz, 2);
    g.globalAlpha = 0.35;
    g.fillStyle = pal.accent;
    if (l !== T.CARPET) g.fillRect(x + 3, y, 1, TSz);
    if (r !== T.CARPET) g.fillRect(x + TSz - 4, y, 1, TSz);
    if (u !== T.CARPET) g.fillRect(x, y + 3, TSz, 1);
    if (d !== T.CARPET) g.fillRect(x, y + TSz - 4, TSz, 1);
    g.globalAlpha = 0.16;
    if (l !== T.CARPET) g.fillRect(x + 8, y, 1, TSz);
    if (r !== T.CARPET) g.fillRect(x + TSz - 9, y, 1, TSz);
    if (u !== T.CARPET) g.fillRect(x, y + 8, TSz, 1);
    if (d !== T.CARPET) g.fillRect(x, y + TSz - 9, TSz, 1);
    g.restore();
  }

  function drawWall(g, level, tx, ty, x, y, pal) {
    g.fillStyle = pal.wall;
    g.fillRect(x, y, TSz, TSz);
    var up = level.tiles[(ty - 1) * level.cols + tx];
    var down = level.tiles[(ty + 1) * level.cols + tx];
    if (up !== T.WALL) {
      g.fillStyle = pal.wallTop;
      g.fillRect(x, y, TSz, 5);
      g.fillStyle = pal.trimDim;
      g.fillRect(x, y + 5, TSz, 1);
    }
    if (down !== T.WALL && down !== T.VOID) {
      g.fillStyle = pal.trim;
      g.globalAlpha = 0.55;
      g.fillRect(x, y + TSz - 2, TSz, 1);
      g.globalAlpha = 1;
    }
    if (down !== T.WALL && down !== T.VOID) {
      // A panel moulding on the wall face that looks into a room.
      g.strokeStyle = 'rgba(255,255,255,0.05)';
      g.strokeRect(x + 6.5, y + 9.5, TSz - 13, TSz - 16);
      if (tx % 3 === 0) {
        g.fillStyle = pal.trimDim;
        g.globalAlpha = 0.5;
        g.fillRect(x + 1, y + 6, 1, TSz - 6);
        g.globalAlpha = 1;
      }
    }
    if (noise(tx, ty, 9) > 0.86) {
      g.fillStyle = 'rgba(255,255,255,0.025)';
      g.fillRect(x + 6, y + 10, TSz - 12, 1);
    }
  }

  function drawLow(g, level, tx, ty, x, y, pal) {
    var env = level.env;
    var cols = level.cols;
    if (level.tiles[ty * cols + tx - 1] === T.LOW) return;
    if (level.tiles[(ty - 1) * cols + tx] === T.LOW) return;
    var w = 1, h = 1;
    while (level.tiles[ty * cols + tx + w] === T.LOW) w++;
    while (level.tiles[(ty + h) * cols + tx] === T.LOW) h++;

    for (var fy = 0; fy < h; fy++) {
      for (var fx = 0; fx < w; fx++) {
        drawFloor(g, level, tx + fx, ty + fy, x + fx * TSz, y + fy * TSz, pal, T.FLOOR);
      }
    }

    var n = noise(tx, ty, 11);
    var jx = Math.round((n - 0.5) * 5);
    var jy = Math.round((noise(tx, ty, 12) - 0.5) * 5);
    var bw = w * TSz, bh = h * TSz;
    var rx = x + 3 + jx, ry = y + 4 + jy;
    var rw = bw - 6, rh = bh - 9;
    var cx = rx + rw / 2, cy = ry + rh / 2;
    g.save();
    g.fillStyle = 'rgba(0,0,0,0.4)';
    g.beginPath();
    g.ellipse(cx + 2, cy + 6, rw * 0.52, rh * 0.46, 0, 0, Math.PI * 2);
    g.fill();

    if (w > 2 && h === 1) {
      // A bar counter: dark wood, a brass rail, bottles behind it.
      g.fillStyle = '#2A1A16';
      g.fillRect(rx, ry, rw, rh);
      g.fillStyle = 'rgba(193,148,74,0.35)';
      g.fillRect(rx, ry + 2, rw, 1);
      g.fillRect(rx, ry + rh - 3, rw, 1);
      for (var b = 0; b < Math.floor(rw / 16); b++) {
        g.fillStyle = ['#4B1022', '#6B5224', '#203A2A'][b % 3];
        g.fillRect(rx + 8 + b * 15, ry + 5, 4, 8);
      }
    } else if (env === 'club') {
      // Round table, cream cloth, one candle.
      g.fillStyle = '#C4BAA4';
      g.beginPath();
      g.ellipse(cx, cy, rw * 0.4, rh * 0.42, 0, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = 'rgba(90,21,40,0.12)';
      g.beginPath();
      g.ellipse(cx, cy + 1, rw * 0.4, rh * 0.42, 0, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = 'rgba(193,148,74,0.4)';
      g.lineWidth = 1;
      g.beginPath();
      g.ellipse(cx, cy, rw * 0.4, rh * 0.42, 0, 0, Math.PI * 2);
      g.stroke();
      g.fillStyle = 'rgba(67,21,29,0.5)';
      g.beginPath(); g.arc(cx - 12, cy + 5, 3.2, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.arc(cx + 13, cy - 7, 2.6, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#3A2A1D';
      g.beginPath();
      g.arc(cx + 2, cy - 2, 3.2, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = 'rgba(255,196,120,0.95)';
      g.beginPath();
      g.arc(cx + 2, cy - 3, 1.5, 0, Math.PI * 2);
      g.fill();
    } else {
      // A long oak table with a runner and two chairs.
      g.fillStyle = env === 'opera' ? '#2E3442' : '#4A3625';
      g.fillRect(rx, ry, rw, rh);
      g.fillStyle = 'rgba(0,0,0,0.25)';
      g.fillRect(rx, ry + rh - 2, rw, 2);
      g.fillStyle = env === 'opera' ? 'rgba(201,189,142,0.25)' : 'rgba(87,18,37,0.5)';
      g.fillRect(rx + 3, ry + rh * 0.36, rw - 6, rh * 0.28);
      g.strokeStyle = pal.trimDim;
      g.globalAlpha = 0.65;
      g.strokeRect(rx + 0.5, ry + 0.5, rw - 1, rh - 1);
      g.globalAlpha = 0.5;
      g.fillStyle = '#2A2119';
      g.fillRect(rx - 4, ry + 5, 4, rh - 10);
      g.fillRect(rx + rw, ry + 5, 4, rh - 10);
    }
    g.restore();
  }

  function drawTall(g, level, tx, ty, x, y, pal) {
    var cx = x + TSz / 2, cy = y + TSz / 2;
    var alone = level.tiles[ty * level.cols + tx - 1] !== T.TALL &&
      level.tiles[ty * level.cols + tx + 1] !== T.TALL &&
      level.tiles[(ty - 1) * level.cols + tx] !== T.TALL &&
      level.tiles[(ty + 1) * level.cols + tx] !== T.TALL;
    g.save();
    if (alone) {
      // A column: round base, shaft, capital. Reads as architecture, not a crate.
      g.fillStyle = 'rgba(0,0,0,0.45)';
      g.beginPath(); g.arc(cx + 2, cy + 5, 13, 0, Math.PI * 2); g.fill();
      g.fillStyle = pal.wallTop;
      g.beginPath(); g.arc(cx, cy, 12, 0, Math.PI * 2); g.fill();
      g.fillStyle = pal.wall;
      g.beginPath(); g.arc(cx, cy, 9, 0, Math.PI * 2); g.fill();
      g.strokeStyle = pal.trim;
      g.globalAlpha = 0.5;
      g.beginPath(); g.arc(cx, cy, 10.5, 0, Math.PI * 2); g.stroke();
      g.globalAlpha = 0.25;
      g.fillStyle = pal.accent;
      g.beginPath(); g.arc(cx - 3, cy - 3, 3, 0, Math.PI * 2); g.fill();
    } else {
      g.fillStyle = 'rgba(0,0,0,0.4)';
      g.fillRect(x + 3, y + 5, TSz - 4, TSz - 4);
      g.fillStyle = '#241E2A';
      g.fillRect(x + 2, y + 3, TSz - 4, TSz - 6);
      g.strokeStyle = pal.trimDim;
      g.globalAlpha = 0.55;
      g.strokeRect(x + 4.5, y + 5.5, TSz - 9, TSz - 11);
      g.beginPath(); g.moveTo(x + 16, y + 6); g.lineTo(x + 16, y + TSz - 4); g.stroke();
      g.globalAlpha = 0.3;
      g.fillStyle = pal.trim;
      g.fillRect(x + 6, y + 8, 2, 2);
    }
    g.restore();
  }

  function drawPlant(g, x, y, pal) {
    var cx = x + TSz / 2, cy = y + TSz / 2;
    g.save();
    g.fillStyle = 'rgba(0,0,0,0.4)';
    g.beginPath(); g.ellipse(cx + 2, cy + 7, 11, 5, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#2E2620';
    g.beginPath(); g.arc(cx, cy + 5, 7, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#20281F';
    for (var i = 0; i < 7; i++) {
      var a = (i / 7) * Math.PI * 2 + 0.4;
      var rx = Math.cos(a) * 8, ry = Math.sin(a) * 8 - 2;
      g.beginPath();
      g.ellipse(cx + rx, cy + ry, 6, 3.2, a, 0, Math.PI * 2);
      g.fill();
    }
    g.fillStyle = 'rgba(120,140,110,0.16)';
    g.beginPath(); g.ellipse(cx - 4, cy - 6, 5, 2.4, -0.6, 0, Math.PI * 2); g.fill();
    g.restore();
  }

  function drawStatue(g, x, y, pal) {
    var cx = x + TSz / 2, cy = y + TSz / 2;
    g.save();
    g.fillStyle = 'rgba(0,0,0,0.45)';
    g.beginPath(); g.ellipse(cx + 3, cy + 8, 11, 5, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#3A3D46';
    g.fillRect(cx - 9, cy + 2, 18, 9);
    g.fillStyle = '#8A8778';
    g.fillRect(cx - 7, cy, 14, 3);
    g.fillStyle = '#B7AD9A';
    g.beginPath();
    g.ellipse(cx, cy - 7, 4.5, 10, 0, 0, Math.PI * 2);
    g.fill();
    g.beginPath(); g.arc(cx, cy - 16, 3.2, 0, Math.PI * 2); g.fill();
    g.strokeStyle = 'rgba(237,230,214,0.35)';
    g.lineWidth = 1;
    g.beginPath(); g.arc(cx, cy - 16, 3.2, 3.6, 5.4); g.stroke();
    g.restore();
  }

  function drawVent(g, x, y, pal) {
    g.save();
    g.fillStyle = '#14161C';
    g.fillRect(x + 2, y + 2, TSz - 4, TSz - 4);
    g.strokeStyle = 'rgba(127,147,168,0.35)';
    g.lineWidth = 1;
    for (var i = 0; i < 5; i++) {
      g.beginPath();
      g.moveTo(x + 6, y + 7 + i * 4.5);
      g.lineTo(x + TSz - 6, y + 7 + i * 4.5);
      g.stroke();
    }
    g.restore();
  }

  function drawCurtain(g, level, tx, ty, x, y, pal) {
    g.save();
    g.fillStyle = level.env === 'opera' ? '#2B2544' : '#3A1119';
    g.fillRect(x, y, TSz, TSz);
    for (var i = 0; i < 4; i++) {
      g.fillStyle = i % 2 ? 'rgba(0,0,0,0.28)' : 'rgba(255,255,255,0.045)';
      g.fillRect(x + 3 + i * 7.5, y, 4, TSz);
    }
    g.fillStyle = pal.trim;
    g.globalAlpha = 0.35;
    g.fillRect(x, y + 2, TSz, 1);
    g.restore();
  }

  function drawGlass(g, x, y, pal, isWindow) {
    g.save();
    g.fillStyle = isWindow ? 'rgba(169,196,230,0.16)' : 'rgba(169,196,230,0.08)';
    g.fillRect(x, y, TSz, TSz);
    g.strokeStyle = isWindow ? 'rgba(169,196,230,0.42)' : 'rgba(169,196,230,0.25)';
    g.lineWidth = 1;
    g.strokeRect(x + 1.5, y + 1.5, TSz - 3, TSz - 3);
    g.beginPath();
    g.moveTo(x + TSz / 2, y + 1); g.lineTo(x + TSz / 2, y + TSz - 1);
    g.stroke();
    if (isWindow) {
      g.fillStyle = 'rgba(169,196,230,0.12)';
      g.fillRect(x + 3, y + 3, 8, TSz - 6);
    }
    g.restore();
  }

  function drawExitPad(g, x, y, pal) {
    g.save();
    g.fillStyle = 'rgba(214,178,106,0.10)';
    g.fillRect(x + 2, y + 2, TSz - 4, TSz - 4);
    g.strokeStyle = 'rgba(214,178,106,0.5)';
    g.lineWidth = 1;
    g.strokeRect(x + 4.5, y + 4.5, TSz - 9, TSz - 9);
    g.restore();
  }

  function drawMinimap(g, level, x, y, w, h, opts) {
    opts = opts || {};
    var s = Math.min(w / level.cols, h / level.rows);
    var ox = x + (w - level.cols * s) / 2;
    var oy = y + (h - level.rows * s) / 2;
    var cols = level.cols;
    g.save();
    g.fillStyle = 'rgba(11,12,16,0.55)';
    g.fillRect(x, y, w, h);

    // Floor tints only: a plan is read from its walls, not its rooms.
    for (var ty = 0; ty < level.rows; ty++) {
      for (var tx = 0; tx < cols; tx++) {
        var t = level.tiles[ty * cols + tx];
        if (t === T.CARPET) {
          g.fillStyle = 'rgba(90,25,40,0.35)';
          g.fillRect(ox + tx * s, oy + ty * s, Math.ceil(s), Math.ceil(s));
        } else if (t === T.VENT) {
          g.fillStyle = 'rgba(127,147,168,0.30)';
          g.fillRect(ox + tx * s, oy + ty * s, Math.ceil(s), Math.ceil(s));
        } else if (t === T.EXIT) {
          g.fillStyle = 'rgba(214,178,106,0.5)';
          g.fillRect(ox + tx * s, oy + ty * s, Math.ceil(s), Math.ceil(s));
        }
      }
    }

    // Wall hairlines: the shape of the house.
    g.strokeStyle = 'rgba(237,230,214,0.34)';
    g.lineWidth = 1;
    for (var wy = 0; wy < level.rows; wy++) {
      for (var wx = 0; wx < cols; wx++) {
        if (level.tiles[wy * cols + wx] !== T.WALL) continue;
        var px = ox + wx * s, py = oy + wy * s;
        var up = wy > 0 ? level.tiles[(wy - 1) * cols + wx] : T.WALL;
        var dn = wy < level.rows - 1 ? level.tiles[(wy + 1) * cols + wx] : T.WALL;
        var lf = wx > 0 ? level.tiles[wy * cols + wx - 1] : T.WALL;
        var rt = wx < cols - 1 ? level.tiles[wy * cols + wx + 1] : T.WALL;
        g.beginPath();
        if (up !== T.WALL && up !== T.VOID) { g.moveTo(px, py + 0.5); g.lineTo(px + s, py + 0.5); }
        if (dn !== T.WALL && dn !== T.VOID) { g.moveTo(px, py + s - 0.5); g.lineTo(px + s, py + s - 0.5); }
        if (lf !== T.WALL && lf !== T.VOID) { g.moveTo(px + 0.5, py); g.lineTo(px + 0.5, py + s); }
        if (rt !== T.WALL && rt !== T.VOID) { g.moveTo(px + s - 0.5, py); g.lineTo(px + s - 0.5, py + s); }
        g.stroke();
      }
    }

    // Doors as gold breaks in the wall; a locked one is a double dash.
    g.strokeStyle = 'rgba(214,178,106,0.9)';
    g.lineWidth = Math.max(2, s * 0.6);
    level.doors.forEach(function (d) {
      var px = ox + (d.tx + 0.5) * s, py = oy + (d.ty + 0.5) * s;
      g.beginPath();
      g.moveTo(px - s * 0.5, py);
      g.lineTo(px + s * 0.5, py);
      g.stroke();
    });

    if (opts.player) {
      var ppx = ox + opts.player.x / level.TS * s, ppy = oy + opts.player.y / level.TS * s;
      g.fillStyle = '#EDE6D6';
      g.beginPath(); g.arc(ppx, ppy, Math.max(2, s * 0.55), 0, Math.PI * 2); g.fill();
      g.strokeStyle = 'rgba(237,230,214,0.4)';
      g.beginPath(); g.arc(ppx, ppy, Math.max(4, s * 0.95), 0, Math.PI * 2); g.stroke();
    }
    if (opts.target) {
      var tpx = ox + opts.target.x / level.TS * s, tpy = oy + opts.target.y / level.TS * s;
      g.fillStyle = '#9E2530';
      g.beginPath();
      g.moveTo(tpx, tpy - 3.4); g.lineTo(tpx + 3.4, tpy); g.lineTo(tpx, tpy + 3.4); g.lineTo(tpx - 3.4, tpy);
      g.closePath(); g.fill();
      if (opts.exit) {
        var expx = ox + opts.exit.x / level.TS * s, expy = oy + opts.exit.y / level.TS * s;
        g.strokeStyle = 'rgba(214,178,106,0.4)';
        g.setLineDash([3, 4]);
        g.beginPath(); g.moveTo(tpx, tpy); g.lineTo(expx, expy); g.stroke();
        g.setLineDash([]);
        g.fillStyle = '#D6B26A';
        g.fillRect(expx - 2.5, expy - 2.5, 5, 5);
      }
    }
    g.restore();
  }

  var cache = {};

  var Levels = {
    palette: VK.Theme.env,
    list: LEVELS,
    order: LEVELS.map(function (l) { return l.id; }),
    count: LEVELS.length,
    get: function (i) {
      if (i < 0 || i >= LEVELS.length) return null;
      if (!cache[i]) cache[i] = build(LEVELS[i]);
      return cache[i];
    },
    peek: function (i) { return LEVELS[i] || null; },
    clearCache: function () { cache = {}; },
    renderStatic: renderStatic,
    drawMinimap: drawMinimap,
    clearExcept: function (i) {
      Object.keys(cache).forEach(function (k) { if (Number(k) !== i) delete cache[k]; });
    },
    meta: function (i) { return LEVELS[i] || null; }
  };

  VK.Levels = Levels;
  VK.Levels.TS = TS;
  VK.Levels.build = build;
})(window.VK = window.VK || {});
