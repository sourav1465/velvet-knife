/* VELVET KNIFE — game.js
 * The shell: state machine, the live world, interactions, the fixed-step loop
 * and the world render pass. Screens live in ui.js.
 */
(function (VK) {
  'use strict';
  var C = VK.Core;
  var E = VK.Engine;
  var Ent = VK.Ent;
  var AI = VK.AI;
  var S = VK.Sight;
  var T = VK.T;
  var Levels = VK.Levels;
  var Audio = VK.Audio;
  var Input = VK.Input;
  var UI = VK.UI;
  var Save = VK.Save;
  var Theme = VK.Theme;

  var STEP = 1 / 60;
  var MAX_STEPS = 4;
  var INTERACT_RANGE = 46;


  var Game = {
    state: 'title',
    stateTime: 0,
    world: null,
    levelIndex: 0,
    hard: false,
    focus: 0,
    settingsFrom: 'title',
    result: null,
    deathReason: '',
    fade: 1,
    fadeDir: -1,
    fadeNext: null,
    acc: 0,
    last: 0,
    started: false,
    hintT: 0
  };

  /* ------------------------------------------------------------ lifecycle */

  Game.boot = function () {
    Save.load();
    E.init(document.getElementById('game'));
    Input.init(E.canvas);
    Audio.setVolumes(Save.settings());

    Theme.loadFonts().then(function () {
      Game.started = true;
      Game.fade = 1;
    });
    Game.last = performance.now();
    requestAnimationFrame(loop);
  };

  Game.enter = function (state, keepWorld) {
    this.state = state;
    this.stateTime = 0;
    this.focus = 0;
    UI.reset();
    if (!keepWorld && state !== 'play' && state !== 'pause' && state !== 'dead' && state !== 'done') {
      this.world = null;
    }
  };

  Game.enterSettings = function (from) {
    this.settingsFrom = from;
    this.enter('settings', from === 'pause');
  };

  Game.startLevel = function (index, hard) {
    this.levelIndex = index;
    this.hard = !!hard;
    this.world = createWorld(index, this.hard);
    this.enter('play');
    this.hintT = 0;
    if (UI.clearCaption) UI.clearCaption();
    Audio.init();
    Audio.resume();
    Audio.startScore(this.world.level.env);
    Audio.setAlarm(false);
    this.fade = 1;
  };

  Game.retry = function () {
    this.startLevel(this.levelIndex, this.hard);
  };

  Game.quitToSelect = function () {
    Audio.stopScore();
    Audio.setAlarm(false);
    this.enter('select');
  };

  /* -------------------------------------------------------------- the world */

  function createWorld(index, hard) {
    Levels.clearExcept(index);
    var level = Levels.get(index);
    if (!level.staticCanvas) level.staticCanvas = Levels.renderStatic(level);

    var world = {
      level: level,
      index: index,
      hard: !!hard,
      time: 0,
      elapsed: 0,
      player: Ent.createPlayer(level),
      guards: level.guards.map(function (def, i) { return Ent.createGuard(def, i); }),
      bodies: [],
      particles: [],
      popups: [],
      coins: [],
      bullets: [],
      smokes: [],
      keys: level.keys.map(function (k) { return { x: k.x, y: k.y, id: k.id, label: k.label, taken: false }; }),
      keyIds: {},
      target: null,
      promptGuard: null,
      lastPromptKind: null,
      kill: null,
      watchT: 0,
      houseSearch: null,
      slowmoT: 0,
      pendingPopup: null,
      lightsUp: 0,
      objectiveDone: false,
      exitActive: false,
      alarm: false,
      alarmT: 0,
      spottedKeys: {},
      stats: { kills: 0, takedowns: 0, detections: 0, bodiesFound: 0, alarms: 0, shots: 0, noises: 0 },
      lastDamageFrom: null,
      introT: 0,
      prompt: null,
      aim: { x: 0, y: 0 },
      camera: new E.Camera(),
      zoom: 1,
      result: null
    };
    world.target = world.guards.filter(function (g) { return g.isTarget; })[0] || null;
    world.camera.snap(world.player.x, world.player.y);

    world.hearNoise = function (x, y, radius, kind, fromPlayer) {
      if (kind !== 'step' && fromPlayer) world.stats.noises++;
      AI.hearNoise(world, x, y, radius, kind);
      if (!Save.setting('subtitles')) return;
      if (kind === 'glass') UI.caption('Glass breaks.');
      else if (kind === 'shot') UI.caption('A shot, muffled by the walls.');
      else if (kind === 'blade') UI.caption('A short, wet sound.');
    };
    world.spotted = function (g) {
      if (world.spottedKeys[g.key]) return;
      world.spottedKeys[g.key] = true;
      world.stats.detections++;
    };
    world.raiseAlarm = function (byGuard) {
      if (world.alarm) return;
      world.alarm = true;
      world.stats.alarms++;
      Audio.setAlarm(true);
      Audio.sfx('alarm');
      if (Save.setting('subtitles')) UI.caption('The alarm is up. The house is moving.');
      Ent.spawnPopup(world, 'ALARM', world.player.x, world.player.y - 40, '#9E2530');
      E.flash('#9E2530', 0.14, 0.6);

      world.guards.forEach(function (g) {
        if (g.dead || g.isTarget) return;
        g.state = 'alert';
        g.awareness = 1;
        g.radioDone = true;
        g.lastSeen = { x: world.player.x, y: world.player.y };
        g.lostT = 0;
        g.fireT = 0.7 + Math.random() * 0.4;
      });

      level.alarmSpawns.forEach(function (spawn, i) {
        var def = {
          path: spawn.path, type: 'responder', name: 'Responder',
          speed: 58, wait: 0.4, fov: 1.2, range: 330
        };
        var g = Ent.createGuard(def, 100 + i);
        g.state = 'alert';
        g.awareness = 1;
        g.radioDone = true;
        g.lastSeen = { x: world.player.x, y: world.player.y };
        world.guards.push(g);
      });
    };

    world.guardShoot = function (g) {
      var a = Math.atan2(world.player.y - g.y, world.player.x - g.x);
      a += (Math.random() - 0.5) * 0.06;
      world.bullets.push(Ent.createBullet(g.x, g.y, a, false));
      Audio.sfx('shot');
      E.flash('#FFB074', 0.05, 0.2);
    };

    world.hurtPlayer = function (dmg, angle, from) {
      var p = world.player;
      if (!p.alive) return;
      p.hp -= dmg;
      p.hurtT = 0.5;
      world.lastDamageFrom = from || null;
      E.shake(7, 0.28);
      E.flash('#9E2530', 0.22, 0.35);
      Ent.spawnParticles(world, p.x, p.y, 10, { color: '#9E2530', speed: 70, size: 1.8, life: 0.5 });
      if (p.hp <= 0) {
        p.alive = false;
        p.deadT = 0;
        Audio.sfx('fail');
        Audio.stopScore();
        world.deathAt = world.elapsed;
      }
    };

    world.killGuard = function (g, angle, cause) {
      if (g.dead) return;
      g.dead = true;
      g.state = 'dead';
      var body = Ent.createBody(g.x, g.y, angle, { isTarget: g.isTarget, name: g.name });
      world.bodies.push(body);
      world.stats.kills++;
      if (cause === 'takedown') {
        world.stats.takedowns++;
        Audio.sfx('takedown');
        Ent.spawnParticles(world, g.x, g.y, 6, { color: '#43151D', speed: 30, size: 2, life: 0.4 });
      } else if (cause === 'blade') {
        Audio.sfx('silenced');
        Ent.spawnParticles(world, g.x, g.y, 8, { color: '#9E2530', speed: 50, size: 2, life: 0.45 });
      } else if (cause === 'trap') {
        Ent.spawnParticles(world, g.x, g.y, 10, { color: '#9E2530', speed: 60, size: 2, life: 0.5 });
      } else {
        Audio.sfx('silenced');
        world.hearNoise(g.x, g.y, 300, 'shot', true);
        Ent.spawnParticles(world, g.x, g.y, 8, { color: '#9E2530', speed: 60, size: 2, life: 0.45 });
      }
      if (g.isTarget) {
        startHouseSearch(world, g);
        Audio.sfx('rank', 2);
        E.flash('#D6B26A', 0.12, 0.7);
      }
    };

    world.bodySeen = function (b, g) {
      world.stats.bodiesFound++;
      Ent.spawnParticles(world, b.x, b.y, 5, { color: '#9E2530', speed: 20, size: 1.5, life: 0.5 });
      if (world.alarm) return;
      world.raiseAlarm(g);
    };

    return world;
  }

  /* --------------------------------------------------------- interactions */

  var KILL_REACH = 46;

  function behind(g, x, y) {
    var to = Math.atan2(y - g.y, x - g.x);
    return Math.abs(C.angleDiff(to, g.angle)) >= 1.35;
  }

  function guardAt(world, x, y, radius) {
    var best = null, bestD = radius;
    for (var i = 0; i < world.guards.length; i++) {
      var g = world.guards[i];
      if (g.dead) continue;
      var d = C.dist(g.x, g.y, x, y);
      if (d < bestD) { bestD = d; best = g; }
    }
    return best;
  }

  /* What a click on this guard would do, if anything. */
  function canStrike(world, g) {
    var p = world.player;
    var d = C.dist(g.x, g.y, p.x, p.y);
    if (d > KILL_REACH + (g.radius - 10)) return { ok: false, why: 'Out of reach' };
    if (g.awareness >= 0.55 || g.state === 'alert' || g.state === 'spotted') {
      return { ok: false, why: 'He has seen you' };
    }
    if (g.isTarget) {
      for (var i = 0; i < world.guards.length; i++) {
        var o = world.guards[i];
        if (o === g || o.dead || !o.elite) continue;
        if (C.dist(o.x, o.y, g.x, g.y) < 240) return { ok: false, why: 'Kill his escort first' };
      }
    }
    var method = behind(g, p.x, p.y) ? 'garrote' : 'blade';
    return {
      ok: true,
      method: method,
      dur: g.elite ? 0.45 : (method === 'blade' ? 0.26 : 0.2)
    };
  }

  function startStrike(world, g, plan) {
    var p = world.player;
    p.angle = Math.atan2(g.y - p.y, g.x - p.x);
    p.locked = true;
    p.vx = p.vy = 0;
    world.kill = {
      g: g, t: 0, dur: plan.dur, method: plan.method,
      sx: p.x, sy: p.y,
      tx: g.x - Math.cos(p.angle) * 9,
      ty: g.y - Math.sin(p.angle) * 9
    };
    g.held = true;
    VK.Audio.sfx(plan.method === 'blade' ? 'knifeDraw' : 'garrote');
  }

  function finishStrike(world) {
    var k = world.kill;
    if (!k) return;
    var g = k.g, p = world.player;
    g.held = false;
    world.kill = null;
    p.locked = false;
    p.bladeT = 0.45;

    world.stats.takedowns++;
    world.killGuard(g, Math.atan2(g.y - p.y, g.x - p.x), k.method === 'garrote' ? 'takedown' : 'blade');
    if (k.method === 'blade' || g.elite) {
      world.hearNoise(g.x, g.y, g.elite ? 210 : 150, 'blade', true);
    }
    if (g.elite) VK.Audio.sfx('bodyDrop');
    world.slowmoT = 0.16;
    VK.Audio.duck(0.4, 1.0);
    E.shake(3, 0.2);
    E.flash('#D6B26A', 0.08, 0.3);
  }

  function updateStrike(world, dt) {
    var k = world.kill;
    if (!k) return;
    var p = world.player, g = k.g;
    if (!p.alive || g.dead) {
      g.held = false;
      world.kill = null;
      p.locked = false;
      return;
    }
    k.t += dt;
    var f = C.clamp01(k.t / k.dur);
    var ease = f * (2 - f);
    // A short lunge into the guard, then hold.
    p.x = C.lerp(k.sx, k.tx, ease);
    p.y = C.lerp(k.sy, k.ty, ease);
    p.exposure = 0.2;
    if (k.t >= k.dur) finishStrike(world);
  }

  /* Left click (or a tap) in the world: a guard, a trap, or nothing. */
  function handleWorldClick(world, sx, sy) {
    if (world.kill || !world.player.alive) return;
    var w = world.camera.screenToWorld(sx, sy, E.W, E.H);
    if (VK.Input.isTouch) {
      var layout = VK.Input.layout(E.W, E.H);
      var names = ['interact', 'crouch', 'throw', 'smoke', 'pistol', 'pause'];
      for (var b = 0; b < names.length; b++) {
        var rect = layout[names[b]];
        if (C.dist(sx, sy, rect.x, rect.y) < rect.r + 14) return;
      }
    }
    var g = guardAt(world, w.x, w.y, 18);
    if (g) {
      var plan = canStrike(world, g);
      if (plan.ok) { startStrike(world, g, plan); return; }
      VK.Audio.sfx('locked');
      Ent.spawnPopup(world, plan.why.toUpperCase(), g.x, g.y - 30, '#9E2530');
      return;
    }
    tryTrap(world, w.x, w.y);
  }

  function startHouseSearch(world, body) {
    world.objectiveDone = true;
    world.exitActive = true;
    var rooms = (world.level.rooms || []).filter(function (r) { return r.tile !== 'vent'; });
    world.houseSearch = {
      t: 0,
      rooms: rooms.map(function (r) { return { x: r.x, y: r.y, w: r.w, h: r.h, lit: 0, on: false }; }),
      next: 0,
      turned: false,
      doors: 0
    };
    world.pendingPopup = { text: 'TARGET DOWN — LEAVE', x: body.x, y: body.y - 34, color: '#D6B26A', t: 0.7 };

    var best = null, bestD = Infinity;
    world.guards.forEach(function (g) {
      if (g.dead || g.isTarget) return;
      var d = C.dist(g.x, g.y, body.x, body.y);
      if (d < bestD) { bestD = d; best = g; }
    });
    if (best) {
      best.state = 'search';
      best.awareness = Math.max(best.awareness, 0.5);
      best.investigate = { x: body.x, y: body.y };
      best.searchPoint = null;
      best.waitT = 10;
      best.path = null;
    }
  }

  function updateHouseSearch(world, dt) {
    var hs = world.houseSearch;
    if (!hs) return;
    hs.t = Math.min(12, hs.t + dt);
    for (var i = 0; i < hs.rooms.length; i++) {
      if (hs.rooms[i].on) hs.rooms[i].lit = C.damp(hs.rooms[i].lit, 1, 2.4, dt);
    }
    if (hs.next < hs.rooms.length && hs.t > 0.6 + hs.next * 0.5) {
      hs.rooms[hs.next].on = true;
      hs.next++;
    }
    if (!hs.turned && hs.t > 2.2) {
      hs.turned = true;
      world.guards.forEach(function (g) {
        if (g.dead || g.isTarget) return;
        if (C.dist(g.x, g.y, world.player.x, world.player.y) > 900) return;
        if (g.state === 'patrol' || g.state === 'wait' || g.state === 'static' || g.state === 'return') {
          g.state = 'search';
          g.awareness = Math.max(g.awareness, 0.45);
          g.investigate = { x: world.player.x, y: world.player.y };
          g.searchPoint = null;
          g.waitT = 9;
          g.path = null;
        }
      });
    }
    if (hs.doors < 2 && ((hs.doors === 0 && hs.t > 3.1) || (hs.doors === 1 && hs.t > 5.3))) {
      for (var j = 0; j < world.level.doors.length; j++) {
        var d = world.level.doors[j];
        if (!d.open || d.locked) continue;
        if (C.dist(d.x, d.y, world.player.x, world.player.y) < 170) continue;
        d.open = false;
        world.level.open[d.ty * world.level.cols + d.tx] = false;
        hs.doors++;
        VK.Audio.sfx('door');
        break;
      }
    }
  }

  /* A chandelier or lamp over a guard's head is a one-use kill. */
  function tryTrap(world, x, y) {
    var traps = world.level.traps || [];
    for (var i = 0; i < traps.length; i++) {
      var t = traps[i];
      if (t.used) continue;
      if (C.dist(x, y, t.x, t.y) > 24) continue;
      if (C.dist(world.player.x, world.player.y, t.x, t.y) > 130) {
        Ent.spawnPopup(world, 'TOO FAR', t.x, t.y - 20, '#B7AD9A');
        return true;
      }
      var victim = null, bestD = t.r;
      for (var j = 0; j < world.guards.length; j++) {
        var g = world.guards[j];
        if (g.dead) continue;
        var d = C.dist(g.x, g.y, t.x, t.y);
        if (d < bestD) { bestD = d; victim = g; }
      }
      if (!victim) {
        Ent.spawnPopup(world, 'NO ONE BENEATH', t.x, t.y - 20, '#B7AD9A');
        return true;
      }
      t.used = true;
      world.stats.takedowns++;
      world.killGuard(victim, Math.random() * C.TAU, 'trap');
      world.hearNoise(t.x, t.y, 520, 'shot', true);
      VK.Audio.sfx('shot');
      world.slowmoT = 0.22;
      E.shake(6, 0.35);
      Ent.spawnParticles(world, t.x, t.y, 18, { color: '#D6B26A', speed: 90, size: 2, life: 0.6 });
      return true;
    }
    return false;
  }

  function nearestBody(world, range) {
    var best = null, bestD = range;
    for (var i = 0; i < world.bodies.length; i++) {
      var b = world.bodies[i];
      if (b.hidden) continue;
      var d = C.dist(b.x, b.y, world.player.x, world.player.y);
      if (d < bestD) { bestD = d; best = b; }
    }
    return best;
  }

  function nearestDoor(world, range) {
    var p = world.player, best = null, bestD = range;
    for (var i = 0; i < world.level.doors.length; i++) {
      var d = world.level.doors[i];
      var dd = C.dist(d.x, d.y, p.x, p.y);
      if (dd < bestD) { bestD = dd; best = d; }
    }
    return best;
  }

  function nearestKey(world, range) {
    var p = world.player, best = null, bestD = range;
    for (var i = 0; i < world.keys.length; i++) {
      var k = world.keys[i];
      if (k.taken) continue;
      var d = C.dist(k.x, k.y, p.x, p.y);
      if (d < bestD) { bestD = d; best = k; }
    }
    return best;
  }

  /* Real hiding places: a curtain recess, a wardrobe, a vent, or a room dark
     enough to swallow a shape. */
  function hideSpot(world, x, y) {
    var level = world.level;
    var tx = Math.floor(x / level.TS), ty = Math.floor(y / level.TS);
    for (var oy = -1; oy <= 1; oy++) {
      for (var ox = -1; ox <= 1; ox++) {
        var t = level.tiles[(ty + oy) * level.cols + tx + ox];
        if (t === T.HIDE) return 'curtain';
        if (t === T.VENT) return 'vent';
        if (t === T.TALL) return 'wardrobe';
        if (t === T.DARK && ox === 0 && oy === 0) return 'dark';
      }
    }
    return null;
  }

  function computePrompt(world) {
    var p = world.player;
    world.prompt = null;
    if (!p.alive) return;

    if (world.exitActive && C.dist(p.x, p.y, world.level.exit.x, world.level.exit.y) < 44) {
      world.prompt = { text: 'E — Leave the house', kind: 'exit' };
      return;
    }
    p.blade = false;
    world.killHint = null;
    for (var gi = 0; gi < world.guards.length; gi++) {
      var gg = world.guards[gi];
      if (gg.dead || C.dist(gg.x, gg.y, p.x, p.y) > KILL_REACH + (gg.radius - 10)) continue;
      if (!canStrike(world, gg).ok) continue;
      p.blade = true;
      world.killHint = gg;
      break;
    }

    world.trapArmed = null;
    var traps = world.level.traps || [];
    for (var ti = 0; ti < traps.length; ti++) {
      var tr = traps[ti];
      if (tr.used || C.dist(p.x, p.y, tr.x, tr.y) > 130) continue;
      for (var tj = 0; tj < world.guards.length; tj++) {
        var tg = world.guards[tj];
        if (!tg.dead && C.dist(tg.x, tg.y, tr.x, tr.y) < tr.r) { world.trapArmed = tr; break; }
      }
      if (world.trapArmed) break;
    }
    if (world.trapArmed) {
      world.prompt = { text: 'Click — Drop the chandelier', kind: 'click' };
      return;
    }
    var b = nearestBody(world, INTERACT_RANGE + 4);
    if (b) {
      var spot = hideSpot(world, b.x, b.y);
      if (spot) world.prompt = { text: 'E — Hide in the ' + spot, kind: 'hide', spot: spot };
      else world.prompt = { text: p.drag ? 'E — Let go' : 'E — Drag the body', kind: 'drag' };
      return;
    }
    var k = nearestKey(world, INTERACT_RANGE + 4);
    if (k) { world.prompt = { text: 'E — Take ' + k.label.toLowerCase(), kind: 'key' }; return; }
    var d = nearestDoor(world, INTERACT_RANGE + 8);
    if (d) {
      if (d.locked && !world.keyIds[d.id]) world.prompt = { text: 'E — Locked', kind: 'locked' };
      else world.prompt = { text: d.open ? 'E — Close the door' : 'E — Open the door', kind: 'door' };
    }
  }

  function interact(world) {
    var p = world.player;
    if (!p.alive) return;

    // On a phone the knife plate is the kill: no cursor to place on a man.
    if (VK.Input.isTouch && world.killHint) {
      var plan = canStrike(world, world.killHint);
      if (plan.ok) { startStrike(world, world.killHint, plan); return; }
    }

    if (world.exitActive && C.dist(p.x, p.y, world.level.exit.x, world.level.exit.y) < 44) {
      Game.complete();
      return;
    }
    var b = nearestBody(world, INTERACT_RANGE + 4);
    if (b) {
      if (p.drag === b) { p.drag = null; return; }
      var spot = hideSpot(world, b.x, b.y);
      if (spot) {
        b.hidden = true;
        b.hiddenKind = spot;
        p.drag = null;
        Audio.sfx('hide');
        Ent.spawnPopup(world, 'HIDDEN — ' + spot.toUpperCase(), b.x, b.y - 20, '#8FA383');
        return;
      }
      p.drag = b;
      Audio.sfx('drag');
      return;
    }
    var k = nearestKey(world, INTERACT_RANGE + 4);
    if (k) {
      k.taken = true;
      world.keyIds[k.id] = true;
      Audio.sfx('key');
      Ent.spawnPopup(world, 'KEY TAKEN', k.x, k.y - 18, '#D6B26A');
      Ent.spawnParticles(world, k.x, k.y, 8, { color: '#D6B26A', speed: 30, size: 1.6, life: 0.5 });
      return;
    }
    var d = nearestDoor(world, INTERACT_RANGE + 8);
    if (d) {
      if (d.locked && !world.keyIds[d.id]) {
        Audio.sfx('locked');
        Ent.spawnPopup(world, 'LOCKED', d.x, d.y - 14, '#9E2530');
        return;
      }
      d.locked = false;
      d.open = !d.open;
      world.level.open[d.ty * world.level.cols + d.tx] = d.open;
      Audio.sfx('door');
      world.hearNoise(d.x, d.y, 150, 'door', true);
    }
  }

  function useCoin(world, aim) {
    var p = world.player;
    if (p.tools.coins <= 0 || p.cooldowns.coin > 0) return;
    var ang = Math.atan2(aim.y - p.y, aim.x - p.x);
    var d = Math.min(420, C.dist(p.x, p.y, aim.x, aim.y));
    var tx = p.x + Math.cos(ang) * Math.max(120, d);
    var ty = p.y + Math.sin(ang) * Math.max(120, d);
    world.coins.push(Ent.createCoin(p.x, p.y, tx, ty));
    p.tools.coins--;
    p.cooldowns.coin = 0.4;
    Audio.sfx('knifeDraw');
  }

  function useSmoke(world) {
    var p = world.player;
    if (p.tools.smoke <= 0 || p.cooldowns.smoke > 0) return;
    world.smokes.push(Ent.createSmoke(p.x, p.y + 4));
    p.tools.smoke--;
    p.cooldowns.smoke = 1.2;
    Audio.sfx('smoke');
    world.hearNoise(p.x, p.y, 120, 'smoke', true);
  }

  function usePistol(world, aim) {
    var p = world.player;
    if (p.tools.rounds <= 0 || p.cooldowns.pistol > 0) return;
    var ang = Math.atan2(aim.y - p.y, aim.x - p.x);
    world.bullets.push(Ent.createBullet(p.x, p.y, ang, true));
    p.tools.rounds--;
    p.cooldowns.pistol = 0.6;
    p.angle = ang;
    world.stats.shots++;
    Audio.sfx('silenced');
    E.shake(2.5, 0.12);
    world.hearNoise(p.x, p.y, 300, 'shot', true);
  }

  /* ------------------------------------------------------------- game loop */

  function loop(now) {
    var dt = (now - Game.last) / 1000;
    Game.last = now;
    if (dt > 0.25) dt = 0.25;
    var scale = Game.world && Game.world.slowmoT > 0 ? 0.32 : 1;
    Game.acc += dt * scale;
    var steps = 0;
    while (Game.acc >= STEP && steps < MAX_STEPS) {
      update(STEP);
      Game.acc -= STEP;
      steps++;
      if (steps === MAX_STEPS) Game.acc = 0;
    }
    render(dt);
    Input.endFrame();
    requestAnimationFrame(loop);
  }

  function update(dt) {
    Game.stateTime += dt;
    E.update(dt);
    if (Game.fade > 0) Game.fade = Math.max(0, Game.fade - dt * (Save.setting('reducedMotion') ? 6 : 1.6));

    if (!Audio.ready && Input.anyInput) {
      Audio.init();
      Audio.setVolumes(Save.settings());
    }

    switch (Game.state) {
      case 'title':
      case 'select':
      case 'brief':
      case 'dead':
      case 'done':
      case 'settings':
      case 'help':
        updateMenu(dt);
        break;
      case 'play':
        updatePlay(dt);
        break;
      case 'pause':
        updatePause();
        break;
    }
  }

  function actionable() {
    var out = [];
    for (var i = 0; i < VK.UI.hits.length; i++) if (!VK.UI.hits[i].disabled) out.push(VK.UI.hits[i]);
    return out;
  }

  function moveFocus(dir) {
    var list = actionable();
    if (!list.length) return;
    var idx = list.indexOf(VK.UI.hits[Game.focus]) === -1 ? 0 : list.indexOf(VK.UI.hits[Game.focus]);
    idx = (idx + dir + list.length) % list.length;
    for (var i = 0; i < VK.UI.hits.length; i++) if (VK.UI.hits[i] === list[idx]) { Game.focus = i; break; }
    Audio.sfx('hover');
  }

  function activate(hit, clickX) {
    if (!hit || hit.disabled) return;
    if (hit.slider) {
      var ratio = C.clamp01((clickX - hit.x) / hit.w);
      Save.setSetting(hit.key, Math.round(ratio * 10) / 10);
      Audio.setVolumes(Save.settings());
      Audio.sfx('click');
      return;
    }
    Audio.sfx('click');
    handleAction(hit.id);
  }

  function updateMenu(dt) {
    var hits = VK.UI.hits;
    if (Input.pressedNow('ArrowDown') || Input.pressedNow('KeyS')) moveFocus(1);
    if (Input.pressedNow('ArrowUp') || Input.pressedNow('KeyW')) moveFocus(-1);
    if (Input.pressedNow('Enter') || Input.pressedNow('NumpadEnter') || Input.pressedNow('Space')) {
      var focused = hits[Game.focus];
      if (focused) activate(focused, focused.x + focused.w / 2);
    }
    if (Input.pressedNow('Escape') || Input.pressedNow('Backspace')) goBack();

    var click = Input.consumeTap();
    if (click) {
      for (var i = 0; i < hits.length; i++) {
        var h = hits[i];
        if (click.x >= h.x && click.x <= h.x + h.w && click.y >= h.y && click.y <= h.y + h.h) {
          Game.focus = i;
          activate(h, click.x);
          break;
        }
      }
    }

    if (Game.state === 'settings' && (Input.pressedNow('ArrowLeft') || Input.pressedNow('ArrowRight'))) {
      var f = hits[Game.focus];
      if (f && f.slider) {
        var step = Input.pressedNow('ArrowLeft') ? -0.1 : 0.1;
        Save.setSetting(f.key, C.clamp01(Math.round((Save.setting(f.key) + step) * 10) / 10));
        Audio.setVolumes(Save.settings());
      }
    }
    UI.hover = hoverHit();
  }

  function hoverHit() {
    if (Input.isTouch) return -1;
    var m = Input.mouse;
    for (var i = 0; i < VK.UI.hits.length; i++) {
      var h = VK.UI.hits[i];
      if (m.x >= h.x && m.x <= h.x + h.w && m.y >= h.y && m.y <= h.y + h.h) return i;
    }
    return -1;
  }

  function goBack() {
    Audio.sfx('back');
    if (Game.state === 'settings') Game.enter(Game.settingsFrom);
    else if (Game.state === 'select') Game.enter('title');
    else if (Game.state === 'brief') Game.enter('select');
    else if (Game.state === 'help') Game.enter('title');
    else if (Game.state === 'pause') Game.state = 'play';
    else if (Game.state === 'dead') Game.enter('brief');
    else if (Game.state === 'done') Game.enter('select');
  }

  function handleAction(id) {
    var parts = id.split(':');
    switch (parts[0]) {
      case 'title':
        if (parts[1] === 'begin') Game.enter('select');
        else if (parts[1] === 'settings') Game.enterSettings('title');
        else if (parts[1] === 'help') Game.enter('help');
        break;
      case 'select':
        if (parts[1] === 'level') {
          var i = Number(parts[2]);
          if (Save.isUnlocked(i)) {
            Game.levelIndex = i;
            Game.enter('brief');
          } else Audio.sfx('locked');
        } else if (parts[1] === 'begin') {
          Game.enter('brief');
        } else if (parts[1] === 'back') {
          Game.enter('title');
        } else if (parts[1] === 'hard') {
          Game.hard = !Game.hard;
        }
        break;
      case 'brief':
        if (parts[1] === 'begin') Game.startLevel(Game.levelIndex, Game.hard);
        else if (parts[1] === 'back') Game.enter('select');
        break;
      case 'pause':
        if (parts[1] === 'resume') Game.state = 'play';
        else if (parts[1] === 'restart') Game.retry();
        else if (parts[1] === 'settings') Game.enterSettings('pause');
        else if (parts[1] === 'quit') Game.quitToSelect();
        break;
      case 'dead':
        if (parts[1] === 'retry') Game.retry();
        else if (parts[1] === 'brief') Game.enter('brief');
        else if (parts[1] === 'select') Game.quitToSelect();
        break;
      case 'done':
        if (parts[1] === 'next') {
          var next = Game.levelIndex + 1;
          if (next < Levels.count) { Game.levelIndex = next; Game.enter('brief'); }
          else Game.enter('select');
        } else if (parts[1] === 'again') Game.enter('brief');
        else if (parts[1] === 'select') Game.enter('select');
        break;
      case 'settings':
        if (parts[1] === 'toggle') {
          var key = parts[2];
          Save.setSetting(key, !Save.setting(key));
          applySettings();
        } else if (parts[1] === 'back') {
          Game.enter(Game.settingsFrom);
        } else if (parts[1] === 'reset') {
          Save.reset();
          applySettings();
          Audio.setVolumes(Save.settings());
        }
        break;
      case 'help':
        if (parts[1] === 'back') Game.enter('title');
        break;
    }
  }

  function applySettings() {
    var s = Save.settings();
    E.setReducedMotion(s.reducedMotion);
    E.setHighContrast(s.contrast);
    Audio.setVolumes(s);
    if (!s.shake) E.shakeT = 0;
  }

  function updatePause() {
    updateMenu(0);
    if (Input.pausePressed()) Game.state = 'play';
  }

  function updatePlay(dt) {
    var world = Game.world;
    if (!world) return;
    world.time += dt;

    if (Input.pausePressed()) {
      Game.state = 'pause';
      Game.stateTime = 0;
      Game.focus = 0;
      Audio.sfx('back');
      return;
    }

    var p = world.player;
    if (p.alive) {
      world.elapsed += dt;
      Game.hintT += dt;
    }

    var zoom = C.clamp(Math.max(E.W / 900, E.H / 520), 0.9, 1.6);
    world.zoom = zoom;
    var aim = { x: 0, y: 0 };
    if (!Input.isTouch) {
      var w = world.camera.screenToWorld(Input.mouse.x, Input.mouse.y, E.W, E.H);
      aim.x = w.x; aim.y = w.y;
    } else {
      var a = p.aimAngle;
      aim.x = p.x + Math.cos(a) * 180;
      aim.y = p.y + Math.sin(a) * 180;
    }
    world.aim = aim;

    if (p.alive) {
      Ent.updatePlayer(world, dt);
      if (p.crouch && !p.moving && !world.kill && !world.hard) world.watchT += dt;
      else world.watchT = 0;
      world.watching = world.watchT > 0.9;

      if (Input.actionPressed()) interact(world);

      var tap = Input.consumeTap();
      if (tap) handleWorldClick(world, tap.x, tap.y);
      if (world.kill) updateStrike(world, dt);
      if (Input.throwPressed()) useCoin(world, aim);
      if (Input.smokePressed()) useSmoke(world);
      if (Input.pistolPressed()) usePistol(world, aim);
    } else {
      p.deadT += dt;
      if (p.deadT > 1.6 && Game.state === 'play') {
        Game.deathReason = deathLine(world);
        Game.enter('dead');
        return;
      }
    }

    AI.update(world, dt);
    Ent.updateCoins(world, dt);
    Ent.updateSmoke(world, dt);
    Ent.updateBullets(world, dt);
    Ent.updateParticles(world, dt);
    Ent.updatePopups(world, dt);
    computePrompt(world);

    if (world.alarm) world.alarmT += dt;
    world.introT += dt;
    if (world.slowmoT > 0) world.slowmoT -= dt;
    if (world.pendingPopup) {
      world.pendingPopup.t -= dt;
      if (world.pendingPopup.t <= 0) {
        Ent.spawnPopup(world, world.pendingPopup.text, world.pendingPopup.x, world.pendingPopup.y, world.pendingPopup.color);
        world.pendingPopup = null;
      }
    }
    updateHouseSearch(world, dt);

    var lookX = p.x + Math.cos(p.aimAngle) * 34;
    var lookY = p.y + Math.sin(p.aimAngle) * 34;
    world.camera.follow(lookX, lookY, dt, 6.5);
    world.camera.zoom = zoom;
    world.camera.clampTo(world.level.bounds.w, world.level.bounds.h, E.W, E.H);

    if (world.player.alive && world.objectiveDone && C.dist(p.x, p.y, world.level.exit.x, world.level.exit.y) < 22) {
      Game.complete();
    }
  }

  function deathLine(world) {
    var name = typeof world.lastDamageFrom === 'string' ? world.lastDamageFrom :
      (world.lastDamageFrom && world.lastDamageFrom.name);
    if (name) return name + ' put a round through your coat.';
    return 'The house got a good look at you.';
  }

  Game.complete = function () {
    var world = this.world;
    if (!world || this.state === 'done') return;
    var rank = rankOf(world);
    var result = {
      rank: rank,
      time: world.elapsed,
      kills: world.stats.kills,
      takedowns: world.stats.takedowns,
      detections: world.stats.detections,
      alarms: world.stats.alarms,
      bodiesFound: world.stats.bodiesFound,
      shots: world.stats.shots,
      noise: world.stats.noises,
      level: this.levelIndex,
      hard: this.hard,
      best: null,
      newBest: false,
      unlockedHard: false
    };
    var prev = Save.result(this.levelIndex);
    result.best = prev ? prev.rank : null;
    var saved = Save.record(this.levelIndex, result);
    result.newBest = saved.better;
    result.unlockedHard = saved.hardUnlocked;
    this.result = result;
    Audio.stopScore();
    Audio.setAlarm(false);
    Audio.sfx('success');
    this.enter('done');
  };

  function rankOf(world) {
    var s = world.stats;
    var targetOnly = s.kills <= 1;
    if (targetOnly && s.bodiesFound === 0 && s.noises === 0 && s.alarms === 0) return 'ghost';
    if (targetOnly && s.bodiesFound === 0 && s.alarms === 0 && s.noises <= 2) return 'silent';
    return 'messy';
  }

  /* --------------------------------------------------------------- render */

  function render(dt) {
    var ctx = E.begin();
    var W = E.W, H = E.H;
    if (!Game.started) {
      ctx.fillStyle = Theme.c.ink;
      ctx.fillRect(0, 0, W, H);
      return;
    }

    ctx.fillStyle = Theme.c.ink;
    ctx.fillRect(0, 0, W, H);
    UI.reset();

    if (Game.world && (Game.state === 'play' || Game.state === 'pause' || Game.state === 'dead' || Game.state === 'done')) {
      drawWorld(ctx, Game.world, dt);
    }
    if (Game.state === 'title') {
      UI.drawTitle(ctx, W, H, Game.stateTime, Save, Game.focus);
    } else if (Game.state === 'select') {
      UI.drawSelect(ctx, W, H, Game.stateTime, Save, Game.levelIndex, Game.hard, Game.focus);
    } else if (Game.state === 'brief') {
      UI.drawBrief(ctx, W, H, Game.stateTime, Levels.get(Game.levelIndex), Save, Game.hard, Game.focus);
    } else if (Game.state === 'settings') {
      UI.drawSettings(ctx, W, H, Game.stateTime, Save, Game.focus);
    } else if (Game.state === 'help') {
      UI.drawHelp(ctx, W, H, Game.stateTime, Game.focus);
    }

    if (Game.world && Game.state === 'play') {
      if (Game.world.introT > 2.4) UI.drawHUD(ctx, Game.world, Game);
      UI.drawIntro(ctx, Game.world);
      if (Input.isTouch) UI.drawTouch(ctx, Game.world);
    } else if (Game.world && Game.state === 'pause') {
      UI.drawHUD(ctx, Game.world, Game);
      UI.drawPause(ctx, W, H, Game.stateTime, Game.focus);
    } else if (Game.state === 'dead') {
      UI.drawDead(ctx, W, H, Game.stateTime, Game.world, Game.deathReason, Game.focus);
    } else if (Game.state === 'done') {
      UI.drawDone(ctx, W, H, Game.stateTime, Game.result, Game.focus, Game.levelIndex);
    }

    if (Game.fade > 0) {
      ctx.fillStyle = 'rgba(11,12,16,' + Math.min(1, Game.fade) + ')';
      ctx.fillRect(0, 0, W, H);
    }
    E.grain(0.04);
    if (E.flashA > 0) E.flashDraw();
    if (Input.isTouch && Game.state === 'play') UI.drawTouchHint(ctx, H);
  }

  function drawWorld(ctx, world, dt) {
    var level = world.level;
    var cam = world.camera;
    ctx.save();
    cam.apply(ctx, E.W, E.H);

    var view = cam.view(E.W, E.H);
    var vx = C.clamp(Math.floor(view.x) - 48, 0, level.bounds.w);
    var vy = C.clamp(Math.floor(view.y) - 48, 0, level.bounds.h);
    var vw = C.clamp(Math.ceil(view.w) + 96, 0, level.bounds.w - vx);
    var vh = C.clamp(Math.ceil(view.h) + 96, 0, level.bounds.h - vy);
    world.view = { x: vx, y: vy, w: vw, h: vh };

    ctx.drawImage(level.staticCanvas, vx, vy, vw, vh, vx, vy, vw, vh);
    drawDoors(ctx, world, view);
    drawKeys(ctx, world, view);
    drawExit(ctx, world, view);
    // Night first, then the lamps cut into it, then the colour of the light.
    if (level.darkMap) {
      ctx.drawImage(level.darkMap, vx, vy, vw, vh, vx, vy, vw, vh);
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.7;
      if (level.glowMap) ctx.drawImage(level.glowMap, vx, vy, vw, vh, vx, vy, vw, vh);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
    }
    if (level.edgeCanvas) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 1;
      ctx.drawImage(level.edgeCanvas, vx, vy, vw, vh, vx, vy, vw, vh);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
    }

    // Room by room, the house brings its lights up after the target falls.
    if (world.houseSearch) {
      for (var hr = 0; hr < world.houseSearch.rooms.length; hr++) {
        var room = world.houseSearch.rooms[hr];
        if (room.lit < 0.02) continue;
        var rcx = (room.x + room.w / 2) * level.TS;
        var rcy = (room.y + room.h / 2) * level.TS;
        var rr = Math.max(room.w, room.h) * level.TS * 0.62;
        var rg = ctx.createRadialGradient(rcx, rcy, 0, rcx, rcy, rr);
        rg.addColorStop(0, 'rgba(255,236,200,' + (0.10 * room.lit) + ')');
        rg.addColorStop(1, 'rgba(255,236,200,0)');
        ctx.fillStyle = rg;
        ctx.beginPath();
        ctx.arc(rcx, rcy, rr, 0, C.TAU);
        ctx.fill();
      }
    }

    // Cold light from above, the counterweight to every warm lamp.
    if (!world.moonGrad) {
      world.moonGrad = ctx.createLinearGradient(0, 0, 0, level.bounds.h);
      world.moonGrad.addColorStop(0, 'rgba(127,147,168,0.10)');
      world.moonGrad.addColorStop(0.5, 'rgba(127,147,168,0.035)');
      world.moonGrad.addColorStop(1, 'rgba(127,147,168,0)');
    }
    ctx.fillStyle = world.moonGrad;
    ctx.fillRect(vx, vy, vw, vh);

    for (var c = 0; c < world.guards.length; c++) {
      var g = world.guards[c];
      if (g.dead || g.isTarget) continue;
      if (!inView(g.x, g.y, view, 420)) continue;
      var boost = E.highContrast ? 1.6 : 1;
      var col = (g.state === 'alert' || g.state === 'spotted') ? 'rgba(198,42,52,' + (0.17 * boost) + ')' :
        (g.state === 'investigate' || g.awareness > 0.28) ? 'rgba(188,58,62,' + (0.115 * boost) + ')' :
          'rgba(168,56,62,' + (0.065 * boost) + ')';
      Ent.drawCone(ctx, level, g, col);
    }

    Ent.drawCoins(ctx, world);
    Ent.drawSmoke(ctx, world);
    for (var b = 0; b < world.bodies.length; b++) Ent.drawBody(ctx, world.bodies[b], world.time);
    for (var g2 = 0; g2 < world.guards.length; g2++) {
      if (!world.guards[g2].dead && inView(world.guards[g2].x, world.guards[g2].y, view, 60)) {
        Ent.drawGuard(ctx, world.guards[g2], world.time, !world.hard);
      }
    }
    drawKillAffordances(ctx, world);
    Ent.drawPlayer(ctx, world.player, world.time);
    Ent.drawBullets(ctx, world);
    Ent.drawParticles(ctx, world);
    Ent.drawPopups(ctx, world);

    if (world.watching) drawWatch(ctx, world);
    if (world.kill) drawKillArc(ctx, world);
    if (!Input.isTouch) drawReticle(ctx, world);
    if (!world.hard && world.target && !world.target.dead) drawObjectivePip(ctx, world, world.target);
    if (!world.hard && world.exitActive) drawObjectivePip(ctx, world, { x: level.exit.x, y: level.exit.y, isExit: true });

    ctx.restore();

    E.vignette(E.highContrast ? 0.45 : 0.8);
    if (world.alarm) {
      var pulse = 0.06 + Math.sin(world.alarmT * 3.4) * 0.02;
      ctx.fillStyle = 'rgba(158,37,48,' + pulse + ')';
      ctx.fillRect(0, 0, E.W, E.H);
    }
    if (Save.setting('reducedMotion')) E.grain(0);
    else if (Math.floor(world.time * 30) % 2 === 0) E.grain(0.04);
  }

  function inView(x, y, view, margin) {
    return x >= view.x - margin && x <= view.x + view.w + margin &&
      y >= view.y - margin && y <= view.y + view.h + margin;
  }

  function drawKillAffordances(ctx, world) {
    var p = world.player;
    var pulse = 0.55 + 0.22 * Math.sin(world.time * 4.5);
    for (var i = 0; i < world.guards.length; i++) {
      var g = world.guards[i];
      if (g.dead) continue;
      if (C.dist(g.x, g.y, p.x, p.y) > KILL_REACH + (g.radius - 10)) continue;
      var plan = canStrike(world, g);
      var hot = world.killHint === g;
      ctx.save();
      if (plan.ok) {
        ctx.strokeStyle = 'rgba(214,178,106,' + (hot ? 0.95 : pulse) + ')';
        ctx.setLineDash([]);
      } else {
        ctx.strokeStyle = 'rgba(183,173,154,0.28)';
        ctx.setLineDash([3, 3]);
      }
      ctx.lineWidth = hot ? 2 : 1.4;
      ctx.beginPath();
      ctx.arc(g.x, g.y, g.elite ? 19 : 16, 0, C.TAU);
      ctx.stroke();
      ctx.setLineDash([]);
      if (plan.ok) {
        ctx.fillStyle = 'rgba(214,178,106,' + (hot ? 1 : 0.75) + ')';
        ctx.beginPath();
        ctx.moveTo(g.x, g.y - 25);
        ctx.lineTo(g.x + 3, g.y - 22);
        ctx.lineTo(g.x, g.y - 19);
        ctx.lineTo(g.x - 3, g.y - 22);
        ctx.closePath();
        ctx.fill();
        if (hot) {
          var label = VK.Input.isTouch ? 'TAP' : 'CLICK';
          ctx.font = Theme.font('mono', 8.5, 500);
          var tw = ctx.measureText(label).width;
          ctx.fillStyle = 'rgba(11,12,16,0.82)';
          ctx.fillRect(g.x - tw / 2 - 4, g.y - 41, tw + 8, 13);
          ctx.fillStyle = '#D6B26A';
          ctx.textAlign = 'center';
          ctx.fillText(label, g.x, g.y - 30);
        }
      } else {
        ctx.strokeStyle = 'rgba(183,173,154,0.35)';
        ctx.beginPath();
        ctx.moveTo(g.x - 4, g.y - 30); ctx.lineTo(g.x + 4, g.y - 22);
        ctx.stroke();
      }
      ctx.restore();
    }

    var traps = world.level.traps || [];
    for (var t = 0; t < traps.length; t++) {
      var tr = traps[t];
      if (tr.used) continue;
      var armed = world.trapArmed === tr;
      ctx.save();
      ctx.strokeStyle = armed ? 'rgba(214,178,106,0.9)' : 'rgba(214,178,106,0.25)';
      ctx.lineWidth = armed ? 1.8 : 1;
      ctx.beginPath();
      ctx.arc(tr.x, tr.y, 10, 0, C.TAU);
      ctx.stroke();
      if (armed) {
        var vg = null, vd = tr.r;
        for (var j = 0; j < world.guards.length; j++) {
          var gg = world.guards[j];
          if (gg.dead) continue;
          var dd = C.dist(gg.x, gg.y, tr.x, tr.y);
          if (dd < vd) { vd = dd; vg = gg; }
        }
        if (vg) {
          ctx.strokeStyle = 'rgba(214,178,106,0.35)';
          ctx.setLineDash([2, 4]);
          ctx.beginPath(); ctx.moveTo(tr.x, tr.y + 10); ctx.lineTo(vg.x, vg.y - 16); ctx.stroke();
          ctx.setLineDash([]);
          ctx.font = Theme.font('mono', 8.5, 500);
          ctx.fillStyle = '#D6B26A';
          ctx.textAlign = 'center';
          ctx.fillText(VK.Input.isTouch ? 'TAP' : 'CLICK', tr.x, tr.y - 15);
        }
      }
      ctx.restore();
    }
  }

  function drawWatch(ctx, world) {
    var p = world.player, nearest = null, bestD = 520;
    for (var i = 0; i < world.guards.length; i++) {
      var g = world.guards[i];
      if (g.dead) continue;
      var d = C.dist(g.x, g.y, p.x, p.y);
      if (d < bestD) { bestD = d; nearest = g; }
    }
    if (!nearest) return;
    var wp = nearest.wps[nearest.wpi] || (nearest.investigate || nearest.lastSeen);
    if (!wp) return;
    ctx.save();
    ctx.strokeStyle = 'rgba(214,178,106,0.22)';
    ctx.setLineDash([4, 6]);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(nearest.x, nearest.y);
    ctx.lineTo(wp.x, wp.y);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeStyle = 'rgba(214,178,106,0.5)';
    ctx.beginPath();
    ctx.moveTo(wp.x, wp.y - 5);
    ctx.lineTo(wp.x + 5, wp.y);
    ctx.lineTo(wp.x, wp.y + 5);
    ctx.lineTo(wp.x - 5, wp.y);
    ctx.closePath();
    ctx.stroke();
    ctx.restore();
  }

  function drawKillArc(ctx, world) {
    var k = world.kill;
    var pct = C.clamp01(k.t / k.dur);
    ctx.save();
    ctx.strokeStyle = 'rgba(11,12,16,0.7)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(k.g.x, k.g.y, 18, -Math.PI / 2, -Math.PI / 2 + C.TAU);
    ctx.stroke();
    ctx.strokeStyle = '#D6B26A';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(k.g.x, k.g.y, 18, -Math.PI / 2, -Math.PI / 2 + C.TAU * pct);
    ctx.stroke();
    ctx.restore();
  }

  function drawReticle(ctx, world) {
    var a = world.aim;
    var hover = guardAt(world, a.x, a.y, 18);
    ctx.save();
    if (hover) {
      var hp = canStrike(world, hover);
      ctx.strokeStyle = hp.ok ? 'rgba(214,178,106,0.95)' : 'rgba(183,173,154,0.4)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(a.x, a.y, 8, 0, C.TAU);
      ctx.stroke();
      if (hp.ok) {
        ctx.beginPath();
        ctx.moveTo(a.x - 4, a.y - 4); ctx.lineTo(a.x + 4, a.y + 4);
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.moveTo(a.x - 4, a.y - 4); ctx.lineTo(a.x + 4, a.y + 4);
        ctx.moveTo(a.x + 4, a.y - 4); ctx.lineTo(a.x - 4, a.y + 4);
        ctx.stroke();
      }
      ctx.restore();
      return;
    }
    ctx.strokeStyle = 'rgba(237,230,214,0.4)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(a.x, a.y, 5, 0, C.TAU);
    ctx.moveTo(a.x - 9, a.y); ctx.lineTo(a.x - 6, a.y);
    ctx.moveTo(a.x + 6, a.y); ctx.lineTo(a.x + 9, a.y);
    ctx.moveTo(a.x, a.y - 9); ctx.lineTo(a.x, a.y - 6);
    ctx.moveTo(a.x, a.y + 6); ctx.lineTo(a.x, a.y + 9);
    ctx.stroke();
    ctx.restore();
  }

  function drawDoors(ctx, world, view) {
    var level = world.level;
    for (var i = 0; i < level.doors.length; i++) {
      var d = level.doors[i];
      if (!inView(d.x, d.y, view, 40)) continue;
      var x = d.tx * level.TS, y = d.ty * level.TS;
      var horiz = level.tiles[d.ty * level.cols + d.tx - 1] !== T.WALL && level.tiles[d.ty * level.cols + d.tx + 1] !== T.WALL;
      ctx.save();
      ctx.fillStyle = '#0E1015';
      ctx.fillRect(x, y, level.TS, level.TS);
      ctx.strokeStyle = 'rgba(169,132,66,0.45)';
      ctx.lineWidth = 1;
      if (!d.open) {
        ctx.fillStyle = '#2A2119';
        if (horiz) ctx.fillRect(x + 1, y + 3, level.TS - 2, level.TS - 6);
        else ctx.fillRect(x + 3, y + 1, level.TS - 6, level.TS - 2);
        ctx.strokeRect(x + (horiz ? 1.5 : 3.5), y + (horiz ? 3.5 : 1.5), level.TS - (horiz ? 3 : 7), level.TS - (horiz ? 7 : 3));
        ctx.fillStyle = d.locked ? '#D6B26A' : '#A98442';
        ctx.beginPath();
        ctx.arc(x + level.TS / 2, y + level.TS / 2, 1.8, 0, C.TAU);
        ctx.fill();
        if (d.locked) {
          ctx.strokeStyle = 'rgba(214,178,106,0.6)';
          ctx.beginPath();
          ctx.arc(x + level.TS / 2, y + level.TS / 2 - 1, 4, Math.PI, 0);
          ctx.stroke();
        }
      } else {
        ctx.fillStyle = 'rgba(0,0,0,0.5)';
        if (horiz) ctx.fillRect(x + 2, y + level.TS / 2 - 2, level.TS - 4, 4);
        else ctx.fillRect(x + level.TS / 2 - 2, y + 2, 4, level.TS - 4);
        ctx.strokeStyle = 'rgba(169,132,66,0.3)';
        ctx.strokeRect(x + 0.5, y + 0.5, level.TS - 1, level.TS - 1);
      }
      ctx.restore();
    }
  }

  function drawKeys(ctx, world, view) {
    for (var i = 0; i < world.keys.length; i++) {
      var k = world.keys[i];
      if (k.taken || !inView(k.x, k.y, view, 30)) continue;
      var bob = Math.sin(world.time * 2.4 + i) * 2;
      ctx.save();
      ctx.translate(k.x, k.y + bob);
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.beginPath();
      ctx.ellipse(0, 8, 8, 3, 0, 0, C.TAU);
      ctx.fill();
      ctx.fillStyle = '#D6B26A';
      ctx.fillRect(-5, -3.5, 10, 7);
      ctx.strokeStyle = 'rgba(11,12,16,0.55)';
      ctx.lineWidth = 1;
      ctx.strokeRect(-5.5, -4, 11, 8);
      ctx.fillStyle = 'rgba(11,12,16,0.5)';
      ctx.fillRect(-1, -2, 2, 4);
      ctx.strokeStyle = 'rgba(214,178,106,0.5)';
      ctx.beginPath();
      ctx.arc(0, 0, 11 + Math.sin(world.time * 3) * 1.5, 0, C.TAU);
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawExit(ctx, world, view) {
    var ex = world.level.exit;
    if (!inView(ex.x, ex.y, view, 60)) return;
    var active = world.exitActive;
    ctx.save();
    var pulse = active ? 0.5 + Math.sin(world.time * 3.2) * 0.2 : 0.12;
    var g = ctx.createRadialGradient(ex.x, ex.y, 2, ex.x, ex.y, 46);
    g.addColorStop(0, 'rgba(214,178,106,' + pulse * 0.75 + ')');
    g.addColorStop(1, 'rgba(214,178,106,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(ex.x, ex.y, 46, 0, C.TAU);
    ctx.fill();
    ctx.strokeStyle = active ? 'rgba(214,178,106,0.8)' : 'rgba(214,178,106,0.2)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(ex.x, ex.y, 16, 0, C.TAU);
    ctx.stroke();
    ctx.restore();
  }

  function drawObjectivePip(ctx, world, obj) {
    var p = world.player;
    var d = C.dist(p.x, p.y, obj.x, obj.y);
    if (d < 260) return;
    var a = Math.atan2(obj.y - p.y, obj.x - p.x);
    var r = 68;
    var x = p.x + Math.cos(a) * r, y = p.y + Math.sin(a) * r;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(a);
    ctx.fillStyle = obj.isExit ? 'rgba(214,178,106,0.55)' : 'rgba(158,37,48,0.55)';
    ctx.beginPath();
    ctx.moveTo(6, 0); ctx.lineTo(-4, -4); ctx.lineTo(-4, 4);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  /* --------------------------------------------------- transitions & debug */

  Game.go = function (state) { this.enter(state); };

  Game.debug = {
    startLevel: function (i, hard) { Game.startLevel(i, hard); },
    state: function () { return Game.state; },
    world: function () { return Game.world; },
    complete: function () { Game.complete(); },
    killTarget: function () {
      if (Game.world && Game.world.target) Game.world.killGuard(Game.world.target, 0, 'takedown');
    },
    teleport: function (x, y) { if (Game.world) { Game.world.player.x = x; Game.world.player.y = y; } },
    setAlarm: function () { if (Game.world) Game.world.raiseAlarm(Game.world.guards[0]); },
    hurt: function () { if (Game.world) Game.world.hurtPlayer(120, 0, Game.world.guards[0]); },
    stats: function () { return Game.world ? Game.world.stats : null; },
    levelInfo: function () {
      var L = Game.world && Game.world.level;
      if (!L) return null;
      return { name: L.name, cols: L.cols, rows: L.rows, guards: L.guards.length, doors: L.doors.length };
    }
  };

  VK.Game = Game;

  window.addEventListener('DOMContentLoaded', function () {
    Game.boot();
    applySettings();
  });
})(window.VK = window.VK || {});
