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

    // 5. Doors.
    (spec.doors || []).forEach(function (d) {
      var locked = d.type === 'locked';
      set(d.x, d.y, locked ? T.LOCKED : (d.type === 'vent' ? T.VENT : T.DOOR));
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
        intensity: spec.env === 'opera' ? 0.62 : 0.6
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
      id: 'gilded-hour', index: 0, env: 'manor', cols: 40, rows: 26, ambient: 0.12,
      name: 'The Gilded Hour',
      place: 'Marlowe Estate — the great hall, 11:40 pm',
      target: { name: 'Lord Ambrose Vane', title: 'Master of the Marlowe Estate', note: 'Alone in his study. He dismisses the staff at midnight.' },
      brief: 'Lord Vane sold the Vesper family to the men who burned their house. Tonight he works late in his study, above the great hall. The household runs on a skeleton staff: one man in the hall, one in the east gallery, a butler in the dining room.',
      hint: 'Crouch through shadow. Wait for the hall guard to turn before crossing the light.',
      par: 210,
      traps: [{ x: 20, y: 11, r: 90 }],
      spawn: { x: 19, y: 21 }, exit: { x: 19, y: 24 }, targetSpawn: { x: 34, y: 4 },
      rooms: [
        { x: 14, y: 17, w: 12, h: 7, tile: 'floor' },
        { x: 7, y: 8, w: 26, h: 8, tile: 'floor' },
        { x: 27, y: 2, w: 11, h: 5, tile: 'carpet' },
        { x: 1, y: 2, w: 7, h: 7, tile: 'carpet' },
        { x: 1, y: 10, w: 5, h: 7, tile: 'floor' },
        { x: 27, y: 17, w: 11, h: 4, tile: 'carpet' },
        { x: 18, y: 16, w: 4, h: 1, tile: 'carpet' }
      ],
      doors: [
        { x: 6, y: 12 }, { x: 3, y: 9 }, { x: 32, y: 7 }, { x: 32, y: 16 }, { x: 26, y: 19 }
      ],
      props: [
        { x: 12, y: 10, tile: 'tall' }, { x: 18, y: 10, tile: 'tall' }, { x: 24, y: 10, tile: 'tall' }, { x: 30, y: 10, tile: 'tall' },
        { x: 12, y: 14, tile: 'tall' }, { x: 18, y: 14, tile: 'tall' }, { x: 24, y: 14, tile: 'tall' }, { x: 30, y: 14, tile: 'tall' },
        { x: 3, y: 4, w: 3, h: 2, tile: 'low' },
        { x: 34, y: 2, w: 2, h: 1, tile: 'low' },
        { x: 1, y: 13, w: 1, h: 4, tile: 'low' },
        { x: 16, y: 22, w: 2, h: 1, tile: 'low' },
        { x: 9, y: 8, w: 3, h: 1, tile: 'low' },
        { x: 8, y: 9, tile: 'hide' }, { x: 31, y: 15, tile: 'hide' }, { x: 36, y: 6, tile: 'hide' },
        { x: 15, y: 11, w: 10, h: 3, tile: 'carpet' },
        { x: 16, y: 18, w: 8, h: 4, tile: 'carpet' },
        { x: 14, y: 18, tile: 'plant' }, { x: 25, y: 18, tile: 'plant' },
        { x: 16, y: 15, tile: 'statue' }, { x: 23, y: 15, tile: 'statue' }
      ],
      lights: [
        { x: 20, y: 11, r: 400, color: '#ffcf8a', intensity: 1 },
        { x: 19, y: 20, r: 250, color: '#ffc37a', intensity: 0.75 },
        { x: 32, y: 4, r: 250, color: '#ffb96b', intensity: 0.85 },
        { x: 4, y: 3, r: 240, color: '#ffc98d', intensity: 0.8 },
        { x: 3, y: 13, r: 200, color: '#a8c4ff', intensity: 0.6 },
        { x: 32, y: 18.5, r: 280, color: '#ffcf8a', intensity: 0.85 },
        { x: 8, y: 10.5, r: 190, color: '#d9b46a', intensity: 0.5 },
        { x: 20, y: 15.5, r: 200, color: '#d9b46a', intensity: 0.45 }
      ],
      guards: [
        { path: [[10, 12], [20.5, 12], [30, 12]], wait: 1.6, speed: 50, fov: 1.2, range: 330, name: 'Hall footman' },
        { path: [[28.5, 18.5], [36, 18.5], [36, 19.5], [28.5, 19.5]], wait: 1.1, speed: 46, fov: 1.1, range: 300, name: 'Gallery guard' },
        { path: [[4.5, 6.5]], wait: 2.4, speed: 0, fov: 1.0, range: 230, facing: 0.2, name: 'Butler' },
        { path: [[34, 4], [31.5, 3.5], [35, 3]], type: 'target', wait: 2.4, speed: 24, fov: 0.9, range: 190, name: 'Lord Ambrose Vane' }
      ],
      keys: [],
      alarmSpawns: [{ path: [[19, 16], [19.5, 12]] }],
      notes: [
        { x: 19, y: 19, text: 'Crouch (C). Shadow and furniture hide you. Light does not.' },
        { x: 20, y: 13, text: 'Stay behind a guard and press E for a silent takedown.' }
      ],
      briefTitle: 'One last favour',
      line: 'The house is quiet. It should stay that way.'
    },

    {
      id: 'service-stair', index: 1, env: 'manor', cols: 40, rows: 26, ambient: 0.09,
      name: 'The Service Stair',
      place: 'Marlowe Estate — the servants\u2019 floor, 12:20 am',
      target: { name: 'Doctor Edmund Rusk', title: 'Family physician, keeper of the ledger', note: 'Sleeps in the east suite. The door is locked from the corridor side.' },
      brief: 'Rusk keeps the estate\u2019s second ledger — the one that names the men who paid for the fire. He has taken the east suite and locked it. The housekeeper\u2019s key card is on her desk in the staff room, and the linen pantry has a vent that reaches the suite.',
      hint: 'The key card is in the staff room. From the pantry, crouch and slip into the vent.',
      par: 260,
      traps: [{ x: 14, y: 5.5, r: 80 }],
      spawn: { x: 4, y: 21 }, exit: { x: 2, y: 22 }, targetSpawn: { x: 33, y: 6 },
      rooms: [
        { x: 2, y: 16, w: 10, h: 7, tile: 'floor' },
        { x: 13, y: 19, w: 19, h: 3, tile: 'floor' },
        { x: 33, y: 16, w: 5, h: 7, tile: 'floor' },
        { x: 6, y: 9, w: 3, h: 7, tile: 'floor' },
        { x: 2, y: 3, w: 26, h: 5, tile: 'carpet' },
        { x: 29, y: 2, w: 9, h: 7, tile: 'carpet' }
      ],
      doors: [
        { x: 12, y: 20 }, { x: 32, y: 20 }, { x: 7, y: 8 },
        { x: 28, y: 5, type: 'locked', id: 'suite', label: 'The east suite' }
      ],
      props: [
        { x: 3, y: 17, w: 3, h: 1, tile: 'low' },
        { x: 10, y: 16, w: 2, h: 1, tile: 'tall' },
        { x: 11, y: 21, tile: 'hide' },
        { x: 33, y: 17, w: 1, h: 2, tile: 'tall' },
        { x: 36, y: 21, w: 1, h: 1, tile: 'tall' },
        { x: 35, y: 21, w: 2, h: 1, tile: 'low' },
        { x: 19, y: 19, w: 2, h: 1, tile: 'low' },
        { x: 20, y: 3, w: 3, h: 1, tile: 'low' },
        { x: 3, y: 3, w: 3, h: 1, tile: 'low' },
        { x: 24, y: 3, w: 2, h: 1, tile: 'tall' },
        { x: 33, y: 2, w: 4, h: 3, tile: 'low' },
        { x: 30, y: 7, w: 2, h: 1, tile: 'tall' },
        { x: 36, y: 2, tile: 'hide' }, { x: 30, y: 6, tile: 'hide' },
        { x: 3, y: 6, tile: 'plant' }, { x: 26, y: 4, tile: 'statue' }
      ],
      lights: [
        { x: 5, y: 18.5, r: 190, color: '#ffcf8a', intensity: 0.7 },
        { x: 16, y: 20, r: 200, color: '#ffcf8a', intensity: 0.75 },
        { x: 28, y: 20, r: 200, color: '#ffcf8a', intensity: 0.7 },
        { x: 35, y: 19, r: 170, color: '#9fb8ff', intensity: 0.5 },
        { x: 7, y: 12, r: 150, color: '#c9b48a', intensity: 0.45 },
        { x: 14, y: 5.5, r: 260, color: '#ffcf8a', intensity: 0.85 },
        { x: 24, y: 5.5, r: 200, color: '#ffc98d', intensity: 0.6 },
        { x: 33, y: 5, r: 240, color: '#ffbe7d', intensity: 0.85 }
      ],
      guards: [
        { path: [[4, 18], [9, 18], [9, 21], [4, 21]], wait: 1.3, speed: 46, fov: 1.15, range: 300, name: 'Cook' },
        { path: [[14, 20], [30, 20], [30, 19], [14, 19]], wait: 0.9, speed: 52, fov: 1.15, range: 310, name: 'Hall boy' },
        { path: [[4, 5], [25, 5]], wait: 1.5, speed: 48, fov: 1.2, range: 320, name: 'Night watch' },
        { path: [[31, 5]], wait: 2, speed: 0, fov: 1.15, range: 300, facing: 3.14, name: 'Rusk\u2019s man' },
        { path: [[33, 6], [31.5, 4], [35, 3.5]], type: 'target', wait: 2, speed: 22, fov: 0.85, range: 180, name: 'Doctor Edmund Rusk' }
      ],
      keys: [{ x: 4, y: 17.5, id: 'suite', label: 'Housekeeper\u2019s key card' }],
      alarmSpawns: [{ path: [[13, 20], [28, 20]] }, { path: [[7, 10], [7, 5]] }],
      notes: [
        { x: 34, y: 18, text: 'A vent. Crouch, then walk into it. Guards cannot follow.' },
        { x: 3, y: 18.5, text: 'The housekeeper\u2019s desk. Her key card opens the east suite.' }
      ],
      briefTitle: 'The second ledger',
      line: 'Up the service stair. Mind the creak of the landing.'
    },

    {
      id: 'table-for-two', index: 2, env: 'club', cols: 40, rows: 26, ambient: 0.085,
      name: 'Table for Two',
      place: 'The Ivory Club — the main floor, 1:05 am',
      target: { name: 'Silas Crane', title: 'Owner of the Ivory Club', note: 'Holds court in the private office above the stage. The office key hangs in the storeroom.' },
      brief: 'Crane launders the Vesper money through the club and keeps the only copy of the transfer ledger in his office. The floor is loud enough to cover a whisper, but the staff know every face. Get the key from the storeroom, reach the office, and leave the way you came.',
      hint: 'The office is locked. The key is in the storeroom, and there is a vent from the storeroom into the office.',
      par: 280,
      traps: [{ x: 14, y: 10, r: 95 }],
      spawn: { x: 15, y: 23 }, exit: { x: 15, y: 23 }, targetSpawn: { x: 34, y: 6 },
      rooms: [
        { x: 3, y: 8, w: 25, h: 13, tile: 'floor' },
        { x: 9, y: 22, w: 13, h: 3, tile: 'carpet' },
        { x: 29, y: 3, w: 9, h: 7, tile: 'carpet' },
        { x: 29, y: 13, w: 9, h: 8, tile: 'floor' }
      ],
      doors: [
        { x: 15, y: 21 }, { x: 28, y: 9, type: 'locked', id: 'office', label: 'Crane\u2019s office' },
        { x: 28, y: 16 }
      ],
      props: [
        { x: 4, y: 8, w: 12, h: 1, tile: 'low' },
        { x: 18, y: 8, w: 8, h: 1, tile: 'low' },
        { x: 5, y: 11, w: 2, h: 2, tile: 'low' },
        { x: 9, y: 11, w: 2, h: 2, tile: 'low' },
        { x: 13, y: 12, w: 2, h: 2, tile: 'low' },
        { x: 17, y: 11, w: 2, h: 2, tile: 'low' },
        { x: 21, y: 12, w: 2, h: 2, tile: 'low' },
        { x: 25, y: 11, w: 2, h: 2, tile: 'low' },
        { x: 5, y: 16, w: 2, h: 2, tile: 'low' },
        { x: 10, y: 17, w: 2, h: 2, tile: 'low' },
        { x: 16, y: 17, w: 2, h: 2, tile: 'low' },
        { x: 21, y: 16, w: 2, h: 2, tile: 'low' },
        { x: 4, y: 19, tile: 'hide' }, { x: 26, y: 19, tile: 'hide' },
        { x: 33, y: 4, w: 2, h: 1, tile: 'low' },
        { x: 36, y: 3, w: 1, h: 2, tile: 'tall' },
        { x: 29, y: 8, w: 1, h: 1, tile: 'hide' },
        { x: 30, y: 14, w: 1, h: 3, tile: 'tall' },
        { x: 34, y: 15, w: 2, h: 1, tile: 'low' },
        { x: 37, y: 18, w: 1, h: 2, tile: 'tall' },
        { x: 25, y: 8, tile: 'plant' }, { x: 4, y: 19, w: 2, h: 1, tile: 'carpet' }
      ],
      lights: [
        { x: 14, y: 10, r: 360, color: '#ffb074', intensity: 1 },
        { x: 8, y: 9, r: 200, color: '#ffcf8a', intensity: 0.8 },
        { x: 22, y: 9, r: 230, color: '#ff9c7a', intensity: 0.7 },
        { x: 15, y: 23, r: 170, color: '#ffcf8a', intensity: 0.65 },
        { x: 33, y: 6, r: 190, color: '#ffbe7d', intensity: 0.85 },
        { x: 33, y: 17, r: 170, color: '#9fb8ff', intensity: 0.5 },
        { x: 6, y: 19, r: 220, color: '#ffcf8a', intensity: 0.55 },
        { x: 20, y: 19, r: 220, color: '#ffcf8a', intensity: 0.5 },
        { x: 25, y: 10, r: 200, color: '#ffb074', intensity: 0.45 }
      ],
      guards: [
        { path: [[6, 13], [10, 17], [20, 17], [25, 13], [20, 9.5], [8, 9.5]], wait: 1.1, speed: 52, fov: 1.15, range: 310, name: 'Floor manager' },
        { path: [[22, 10.5], [14, 9.5], [7, 10.5], [6, 15.5]], wait: 1.6, speed: 46, fov: 1.1, range: 290, name: 'Barman' },
        { path: [[33, 8]], wait: 2, speed: 0, fov: 1.15, range: 300, facing: -1.57, name: 'Crane\u2019s bodyguard', elite: true },
        { path: [[30, 18], [36, 18], [36, 14], [30, 14]], wait: 1, speed: 48, fov: 1.15, range: 300, name: 'Storeroom hand' },
        { path: [[34, 6], [31.5, 5], [34, 4]], type: 'target', wait: 2.2, speed: 22, fov: 0.85, range: 180, name: 'Silas Crane' }
      ],
      keys: [{ x: 36, y: 18, id: 'office', label: 'Office key' }],
      alarmSpawns: [{ path: [[15, 22], [15, 14]] }, { path: [[28, 16], [25, 14]] }],
      notes: [
        { x: 15, y: 22, text: 'The front door. It is also the way out.' },
        { x: 32, y: 17, text: 'Storeroom. The office key hangs by the shelves.' }
      ],
      briefTitle: 'A table for one',
      line: 'Mind the floor. Everyone here knows everyone.'
    },

    {
      id: 'backstage', index: 3, env: 'club', cols: 40, rows: 26, ambient: 0.08,
      name: 'Backstage',
      place: 'The Ivory Club — beneath the stage, 1:40 am',
      target: { name: 'Mister Fenn', title: 'Stage manager, keeper of the books', note: 'Locked in the star\u2019s dressing room with two of Crane\u2019s men.' },
      brief: 'Fenn moved Crane\u2019s papers below the stage when the raid was announced. The dressing room is guarded by two men and locked from the corridor. The prop room has the key. The boiler room is a dead end unless you use the crawl.',
      hint: 'Take the key from the prop room. Two bodyguards face the dressing-room door — smoke them or go through the crawl.',
      par: 300,
      traps: [{ x: 20, y: 11, r: 75 }],
      spawn: { x: 3, y: 21 }, exit: { x: 3, y: 21 }, targetSpawn: { x: 34, y: 6 },
      rooms: [
        { x: 3, y: 19, w: 24, h: 3, tile: 'floor' },
        { x: 28, y: 17, w: 9, h: 7, tile: 'floor' },
        { x: 3, y: 14, w: 7, h: 4, tile: 'floor' },
        { x: 12, y: 13, w: 3, h: 6, tile: 'floor' },
        { x: 12, y: 10, w: 22, h: 3, tile: 'floor' },
        { x: 28, y: 3, w: 9, h: 6, tile: 'carpet' }
      ],
      doors: [
        { x: 6, y: 18 }, { x: 27, y: 20 }, { x: 33, y: 9, type: 'locked', id: 'dressing', label: 'The star\u2019s dressing room' }
      ],
      props: [
        { x: 4, y: 14, w: 2, h: 1, tile: 'tall' },
        { x: 8, y: 15, w: 1, h: 2, tile: 'tall' },
        { x: 22, y: 10, w: 2, h: 1, tile: 'low' },
        { x: 17, y: 12, tile: 'hide' },
        { x: 3, y: 21, tile: 'hide' },
        { x: 28, y: 17, w: 1, h: 2, tile: 'tall' },
        { x: 31, y: 17, w: 2, h: 1, tile: 'low' },
        { x: 30, y: 23, w: 1, h: 1, tile: 'tall' },
        { x: 36, y: 9, w: 1, h: 8, tile: 'vent' },
        { x: 29, y: 3, w: 1, h: 3, tile: 'tall' },
        { x: 33, y: 3, w: 3, h: 1, tile: 'low' },
        { x: 36, y: 6, tile: 'hide' },
        { x: 20, y: 19, w: 2, h: 1, tile: 'low' },
        { x: 10, y: 19, tile: 'plant' }, { x: 30, y: 9, tile: 'statue' }
      ],
      lights: [
        { x: 8, y: 20, r: 210, color: '#ffcf8a', intensity: 0.7 },
        { x: 20, y: 20, r: 220, color: '#ffcf8a', intensity: 0.7 },
        { x: 5, y: 15.5, r: 160, color: '#ff8a5e', intensity: 0.6 },
        { x: 13, y: 16, r: 120, color: '#c9b48a', intensity: 0.35 },
        { x: 20, y: 11, r: 190, color: '#ffcf8a', intensity: 0.55 },
        { x: 32, y: 19, r: 180, color: '#9fb8ff', intensity: 0.5 },
        { x: 33, y: 6, r: 220, color: '#ffbe7d', intensity: 0.8 },
        { x: 18, y: 21, r: 200, color: '#ffcf8a', intensity: 0.5 }
      ],
      guards: [
        { path: [[5, 20], [10, 20], [10, 19.3], [5, 19.3]], wait: 1.2, speed: 46, fov: 1.15, range: 300, name: 'Doorman' },
        { path: [[15, 20], [25, 20], [25, 19.3], [15, 19.3]], wait: 0.9, speed: 54, fov: 1.15, range: 310, name: 'Bouncer' },
        { path: [[14, 11], [26, 11]], wait: 1.4, speed: 50, fov: 1.2, range: 320, name: 'Stage hand' },
        { path: [[30, 18], [35, 18], [35, 21], [30, 21]], wait: 1.3, speed: 44, fov: 1.1, range: 280, name: 'Prop hand' },
        { path: [[31, 8]], wait: 2, speed: 0, fov: 1.2, range: 310, facing: 1.57, name: 'Fenn\u2019s first man', elite: true },
        { path: [[34, 8]], wait: 2, speed: 0, fov: 1.2, range: 310, facing: 1.57, name: 'Fenn\u2019s second man', elite: true },
        { path: [[33, 5], [31, 6], [35, 4]], type: 'target', wait: 2, speed: 20, fov: 0.85, range: 170, name: 'Mister Fenn' }
      ],
      keys: [{ x: 36, y: 22, id: 'dressing', label: 'Dressing room key' }],
      alarmSpawns: [{ path: [[8, 20], [8, 14]] }, { path: [[27, 20], [27, 15]] }],
      notes: [
        { x: 3, y: 20, text: 'The stage door. Your way out, and the only way in.' },
        { x: 34, y: 21, text: 'The prop room. The dressing room key is on the crate.' }
      ],
      briefTitle: 'Below the stage',
      line: 'Two men face the door. Neither expects the smoke.'
    },

    {
      id: 'fifth-balcony', index: 4, env: 'opera', cols: 40, rows: 26, ambient: 0.075,
      name: 'The Fifth Balcony',
      place: 'The Winter Palace — the fifth balcony, 9:15 pm',
      target: { name: 'Countess Ilse Varga', title: 'Patron of the Winter Palace', note: 'Watches the second act from the royal box, one guard at the curtain.' },
      brief: 'The Countess signed the order that emptied the Vesper house before the fire. She never misses the second act. Reach the royal box during the aria \u2014 the orchestra covers a great deal \u2014 and be off the balcony before the interval.',
      hint: 'The royal box is on the fifth balcony. The foyer stair is exposed; the east stair is not.',
      par: 320,
      traps: [{ x: 22, y: 13, r: 80 }],
      spawn: { x: 6, y: 22 }, exit: { x: 6, y: 22 }, targetSpawn: { x: 35, y: 6 },
      rooms: [
        { x: 4, y: 18, w: 16, h: 6, tile: 'carpet' },
        { x: 22, y: 18, w: 16, h: 6, tile: 'carpet' },
        { x: 20, y: 20, w: 2, h: 2, tile: 'carpet' },
        { x: 4, y: 11, w: 5, h: 7, tile: 'floor' },
        { x: 10, y: 11, w: 28, h: 3, tile: 'floor' },
        { x: 36, y: 14, w: 2, h: 4, tile: 'floor' },
        { x: 10, y: 4, w: 6, h: 6, tile: 'carpet' },
        { x: 18, y: 4, w: 6, h: 6, tile: 'carpet' },
        { x: 26, y: 4, w: 6, h: 6, tile: 'carpet' },
        { x: 33, y: 4, w: 5, h: 6, tile: 'carpet' }
      ],
      doors: [
        { x: 9, y: 12 }, { x: 12, y: 10 }, { x: 20, y: 10 }, { x: 28, y: 10 },
        { x: 34, y: 10, type: 'locked', id: 'royal', label: 'The royal box' }
      ],
      props: [
        { x: 5, y: 18, w: 4, h: 1, tile: 'low' },
        { x: 14, y: 18, w: 4, h: 1, tile: 'low' },
        { x: 24, y: 18, w: 4, h: 1, tile: 'low' },
        { x: 33, y: 18, w: 4, h: 1, tile: 'low' },
        { x: 10, y: 11, w: 1, h: 1, tile: 'tall' },
        { x: 22, y: 11, w: 1, h: 1, tile: 'tall' },
        { x: 30, y: 11, w: 1, h: 1, tile: 'tall' },
        { x: 5, y: 15, w: 3, h: 1, tile: 'low' },
        { x: 12, y: 5, w: 2, h: 2, tile: 'low' },
        { x: 20, y: 5, w: 2, h: 2, tile: 'low' },
        { x: 28, y: 5, w: 2, h: 2, tile: 'low' },
        { x: 34, y: 4, w: 3, h: 1, tile: 'low' },
        { x: 33, y: 8, w: 1, h: 1, tile: 'hide' },
        { x: 11, y: 8, tile: 'hide' }, { x: 19, y: 8, tile: 'hide' }, { x: 27, y: 8, tile: 'hide' },
        { x: 11, y: 13, w: 1, h: 1, tile: 'hide' },
        { x: 33, y: 15, tile: 'hide' },
        { x: 5, y: 21, tile: 'plant' }, { x: 36, y: 21, tile: 'plant' },
        { x: 12, y: 12, w: 8, h: 1, tile: 'carpet' }
      ],
      lights: [
        { x: 12, y: 21, r: 260, color: '#a9c4e6', intensity: 0.55 },
        { x: 30, y: 21, r: 260, color: '#a9c4e6', intensity: 0.5 },
        { x: 6.5, y: 14, r: 160, color: '#c9b48a', intensity: 0.4 },
        { x: 16, y: 12, r: 210, color: '#ffd9a0', intensity: 0.55 },
        { x: 26, y: 12, r: 210, color: '#ffd9a0', intensity: 0.55 },
        { x: 12.5, y: 8, r: 170, color: '#ffcf8a', intensity: 0.6 },
        { x: 21, y: 8, r: 170, color: '#ffcf8a', intensity: 0.6 },
        { x: 29, y: 8, r: 170, color: '#ffcf8a', intensity: 0.55 },
        { x: 35, y: 6, r: 230, color: '#ffb46b', intensity: 0.9 },
        { x: 37, y: 16, r: 150, color: '#9fb8ff', intensity: 0.45 },
        { x: 8, y: 22, r: 230, color: '#a9c4e6', intensity: 0.45 },
        { x: 28, y: 22, r: 230, color: '#a9c4e6', intensity: 0.4 },
        { x: 22, y: 13, r: 190, color: '#ffd9a0', intensity: 0.4 }
      ],
      guards: [
        { path: [[6, 20], [18, 20]], wait: 1.4, speed: 44, fov: 1.15, range: 300, name: 'Foyer steward' },
        { path: [[24, 21], [36, 21], [36, 20], [24, 20]], wait: 1, speed: 48, fov: 1.15, range: 300, name: 'Cloakroom girl' },
        { path: [[12, 12], [22, 12], [32, 12]], wait: 1.3, speed: 50, fov: 1.2, range: 330, name: 'Balcony usher' },
        { path: [[31, 5]], wait: 2, speed: 0, fov: 1.15, range: 300, facing: -1.57, name: 'The Countess\u2019s man', elite: true },
        { path: [[35, 6], [34, 8], [36, 8]], type: 'target', wait: 2.6, speed: 18, fov: 0.85, range: 170, name: 'Countess Ilse Varga' }
      ],
      keys: [{ x: 21, y: 7, id: 'royal', label: 'Box key' }],
      alarmSpawns: [{ path: [[6, 19], [6, 12]] }, { path: [[30, 20], [30, 12]] }],
      notes: [
        { x: 6, y: 21, text: 'The foyer. The performance is loud; the stair is not.' },
        { x: 21, y: 5, text: 'The box key. It opens the royal box.' }
      ],
      briefTitle: 'Second act',
      line: 'The aria lasts four minutes. Use them.'
    },

    {
      id: 'dressing-room', index: 5, env: 'opera', cols: 40, rows: 26, ambient: 0.07,
      name: 'The Dressing Room',
      place: 'The Winter Palace — backstage, 10:05 pm',
      target: { name: 'Baron Otto Hess', title: 'The Palace\u2019s paymaster', note: 'Waits in the star\u2019s dressing room with two men at the door. The room has no window.' },
      brief: 'Hess paid the arsonists and kept a receipt. He is in the star\u2019s dressing room, behind two men who never turn their backs. The corridor is patrolled; the crawl beneath it is not. Smoke, or the crawl, or both.',
      hint: 'Two guards face the only door. Drop smoke and move, or take the crawl along the south wall.',
      par: 340,
      traps: [{ x: 10, y: 13, r: 80 }],
      spawn: { x: 5, y: 21 }, exit: { x: 5, y: 21 }, targetSpawn: { x: 33, y: 19 },
      rooms: [
        { x: 4, y: 4, w: 20, h: 6, tile: 'floor' },
        { x: 6, y: 10, w: 16, h: 2, tile: 'floor' },
        { x: 4, y: 12, w: 32, h: 4, tile: 'floor' },
        { x: 4, y: 17, w: 10, h: 6, tile: 'floor' },
        { x: 16, y: 17, w: 9, h: 6, tile: 'floor' },
        { x: 28, y: 17, w: 10, h: 5, tile: 'carpet' },
        { x: 11, y: 23, w: 26, h: 1, tile: 'vent' }
      ],
      doors: [
        { x: 32, y: 16 }, { x: 8, y: 16 }, { x: 20, y: 16 },
        { x: 12, y: 22, type: 'vent' }, { x: 36, y: 22, type: 'vent' }
      ],
      props: [
        { x: 5, y: 4, w: 3, h: 1, tile: 'low' },
        { x: 12, y: 4, w: 2, h: 1, tile: 'tall' },
        { x: 18, y: 4, w: 2, h: 1, tile: 'tall' },
        { x: 21, y: 6, w: 2, h: 2, tile: 'low' },
        { x: 6, y: 12, w: 1, h: 1, tile: 'tall' },
        { x: 14, y: 13, w: 1, h: 1, tile: 'tall' },
        { x: 22, y: 12, w: 1, h: 1, tile: 'tall' },
        { x: 30, y: 13, w: 1, h: 1, tile: 'tall' },
        { x: 5, y: 18, w: 2, h: 1, tile: 'low' },
        { x: 8, y: 20, w: 2, h: 1, tile: 'low' },
        { x: 17, y: 18, w: 2, h: 1, tile: 'low' },
        { x: 21, y: 21, w: 2, h: 1, tile: 'low' },
        { x: 29, y: 18, w: 2, h: 1, tile: 'low' },
        { x: 35, y: 17, w: 1, h: 2, tile: 'tall' },
        { x: 13, y: 20, tile: 'hide' }, { x: 23, y: 18, tile: 'hide' }, { x: 30, y: 21, tile: 'hide' },
        { x: 4, y: 21, tile: 'plant' }, { x: 37, y: 16, tile: 'statue' }
      ],
      lights: [
        { x: 14, y: 7, r: 280, color: '#ffd9a0', intensity: 0.7 },
        { x: 14, y: 15, r: 250, color: '#c9b48a', intensity: 0.5 },
        { x: 8, y: 19, r: 180, color: '#ffcf8a', intensity: 0.55 },
        { x: 20, y: 20, r: 180, color: '#ffcf8a', intensity: 0.5 },
        { x: 32, y: 19, r: 240, color: '#ffb46b', intensity: 0.85 },
        { x: 22, y: 8, r: 200, color: '#a9c4e6', intensity: 0.4 },
        { x: 10, y: 13, r: 200, color: '#ffcf8a', intensity: 0.45 },
        { x: 24, y: 20, r: 200, color: '#ffcf8a', intensity: 0.45 }
      ],
      guards: [
        { path: [[6, 13], [20, 13], [33, 13]], wait: 1.2, speed: 50, fov: 1.2, range: 320, name: 'Corridor man' },
        { path: [[28, 13], [18, 14], [6, 14]], wait: 1.4, speed: 48, fov: 1.15, range: 310, name: 'Corridor man' },
        { path: [[5, 19], [11, 19], [11, 21], [5, 21]], wait: 1.2, speed: 44, fov: 1.15, range: 290, name: 'Prop hand' },
        { path: [[22, 8], [12, 8]], wait: 1.6, speed: 46, fov: 1.2, range: 320, name: 'Stage hand' },
        { path: [[31, 20]], wait: 2, speed: 0, fov: 1.2, range: 320, facing: 1.57, name: 'Hess\u2019s first man', elite: true },
        { path: [[33, 20]], wait: 2, speed: 0, fov: 1.2, range: 320, facing: 1.57, name: 'Hess\u2019s second man', elite: true },
        { path: [[33, 17], [31, 18], [35, 18]], type: 'target', wait: 1.8, speed: 18, fov: 0.9, range: 180, name: 'Baron Otto Hess' }
      ],
      keys: [],
      alarmSpawns: [{ path: [[4, 15], [20, 15]] }, { path: [[36, 15], [28, 15]] }],
      notes: [
        { x: 5, y: 20, text: 'The stage door. Out the way you came.' },
        { x: 12, y: 23, text: 'A crawl. Crouch and follow it past the corridor.' }
      ],
      briefTitle: 'The paymaster',
      line: 'Two men. One door. No windows.'
    },

    {
      id: 'curtain-call', index: 6, env: 'opera', cols: 44, rows: 28, ambient: 0.065,
      name: 'Curtain Call',
      place: 'The Winter Palace — the manager\u2019s floor, 11:50 pm',
      target: { name: 'The Impresario', title: 'Director of the Winter Palace', note: 'Barricaded in the manager\u2019s office with his private guard. He has already called the police.' },
      brief: 'The Impresario is the last name on the ledger and the first to know you are coming. His office sits above the gallery, behind a locked door. The house is awake: four men on the floor, two at his door, and an alarm that brings more. Kill him, take the ledger, and get out through the entrance hall.',
      hint: 'The manager\u2019s key is in the archive. The alarm brings three more men \u2014 do not let it ring.',
      par: 420,
      traps: [{ x: 16, y: 16, r: 85 }, { x: 36, y: 7, r: 70 }],
      spawn: { x: 6, y: 24 }, exit: { x: 6, y: 24 }, targetSpawn: { x: 36, y: 7 },
      rooms: [
        { x: 5, y: 21, w: 14, h: 5, tile: 'carpet' },
        { x: 21, y: 21, w: 16, h: 5, tile: 'carpet' },
        { x: 19, y: 23, w: 2, h: 2, tile: 'carpet' },
        { x: 5, y: 14, w: 4, h: 7, tile: 'floor' },
        { x: 10, y: 15, w: 21, h: 3, tile: 'floor' },
        { x: 32, y: 15, w: 3, h: 2, tile: 'floor' },
        { x: 35, y: 14, w: 4, h: 7, tile: 'floor' },
        { x: 14, y: 12, w: 4, h: 3, tile: 'floor' },
        { x: 12, y: 9, w: 18, h: 3, tile: 'floor' },
        { x: 5, y: 4, w: 7, h: 7, tile: 'floor' },
        { x: 31, y: 4, w: 10, h: 7, tile: 'carpet' },
        { x: 29, y: 5, w: 1, h: 4, tile: 'floor' }
      ],
      doors: [
        { x: 9, y: 16 }, { x: 36, y: 20 },
        { x: 30, y: 6, type: 'locked', id: 'manager', label: 'The manager\u2019s office' }
      ],
      props: [
        { x: 6, y: 21, w: 3, h: 1, tile: 'low' },
        { x: 13, y: 21, w: 3, h: 1, tile: 'low' },
        { x: 23, y: 21, w: 3, h: 1, tile: 'low' },
        { x: 32, y: 21, w: 3, h: 1, tile: 'low' },
        { x: 12, y: 15, w: 1, h: 1, tile: 'tall' },
        { x: 20, y: 15, w: 1, h: 1, tile: 'tall' },
        { x: 28, y: 15, w: 1, h: 1, tile: 'tall' },
        { x: 5, y: 18, w: 2, h: 1, tile: 'low' },
        { x: 14, y: 9, w: 2, h: 1, tile: 'low' },
        { x: 24, y: 9, w: 2, h: 1, tile: 'low' },
        { x: 5, y: 4, w: 2, h: 3, tile: 'tall' },
        { x: 9, y: 4, w: 2, h: 1, tile: 'low' },
        { x: 32, y: 4, w: 3, h: 1, tile: 'low' },
        { x: 38, y: 4, w: 2, h: 2, tile: 'tall' },
        { x: 7, y: 9, tile: 'hide' }, { x: 34, y: 9, tile: 'hide' }, { x: 30, y: 23, tile: 'hide' },
        { x: 37, y: 17, w: 1, h: 2, tile: 'tall' },
        { x: 24, y: 15, tile: 'hide' },
        { x: 16, y: 22, tile: 'plant' }, { x: 40, y: 5, tile: 'plant' },
        { x: 10, y: 5, tile: 'statue' }
      ],
      lights: [
        { x: 12, y: 23, r: 240, color: '#ffd9a0', intensity: 0.7 },
        { x: 29, y: 23, r: 240, color: '#ffd9a0', intensity: 0.7 },
        { x: 7, y: 17, r: 170, color: '#c9b48a', intensity: 0.4 },
        { x: 16, y: 16, r: 220, color: '#ffcf8a', intensity: 0.55 },
        { x: 28, y: 16, r: 220, color: '#ffcf8a', intensity: 0.55 },
        { x: 20, y: 10, r: 230, color: '#ffd9a0', intensity: 0.55 },
        { x: 8, y: 6, r: 190, color: '#a9c4e6', intensity: 0.45 },
        { x: 36, y: 7, r: 260, color: '#ffb46b', intensity: 0.85 },
        { x: 36, y: 17, r: 170, color: '#9fb8ff', intensity: 0.4 },
        { x: 12, y: 22, r: 220, color: '#ffd9a0', intensity: 0.5 },
        { x: 30, y: 22, r: 220, color: '#ffd9a0', intensity: 0.5 },
        { x: 16, y: 10, r: 200, color: '#ffd9a0', intensity: 0.4 }
      ],
      guards: [
        { path: [[7, 20], [17, 20]], wait: 1.2, speed: 46, fov: 1.15, range: 300, name: 'Entrance guard' },
        { path: [[24, 23], [36, 23], [36, 22], [24, 22]], wait: 1, speed: 50, fov: 1.15, range: 310, name: 'Lobby guard' },
        { path: [[12, 16], [24, 16], [30, 16]], wait: 1.3, speed: 50, fov: 1.2, range: 320, name: 'Gallery guard' },
        { path: [[14, 10], [28, 10]], wait: 1.4, speed: 52, fov: 1.2, range: 320, name: 'Upper guard' },
        { path: [[36, 18]], wait: 2, speed: 0, fov: 1.2, range: 320, facing: -1.57, name: 'Stair guard' },
        { path: [[33, 8]], wait: 2, speed: 0, fov: 1.2, range: 320, facing: 1.57, name: 'Office guard', elite: true },
        { path: [[36, 7], [34, 5], [38, 6]], type: 'target', wait: 1.8, speed: 20, fov: 0.9, range: 180, name: 'The Impresario' }
      ],
      keys: [{ x: 8, y: 5, id: 'manager', label: 'Manager\u2019s key' }],
      alarmSpawns: [
        { path: [[10, 22], [10, 16]] }, { path: [[36, 22], [34, 16]] }, { path: [[20, 12], [20, 10]] }
      ],
      notes: [
        { x: 6, y: 23, text: 'The entrance hall. The only clean way out.' },
        { x: 8, y: 6, text: 'The archive. The manager\u2019s key is in the drawer.' }
      ],
      briefTitle: 'Curtain call',
      line: 'He knows you are coming. Be earlier than he thinks.'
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
