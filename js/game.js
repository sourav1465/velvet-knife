/* VELVET KNIFE — game.js
 * The shell: state machine, the live world, the verbs, the fixed-step loop and
 * the world render pass. Screens live in ui.js.
 *
 * Version 2's rules: one floor, one target, one way out, 45–90 seconds. Death
 * restarts the same job on one key. The house escalates from a ring to an
 * interruptible call to an alarm; only a second grab kills.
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
  var INTERACT_RANGE = 44;
  var KILL_REACH = 46;
  var DASH_DIST = 72;
  var EXIT_RANGE = 26;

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
    acc: 0,
    last: 0,
    started: false,
    hintT: 0,
    tip: '',
    tipT: 0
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
    this.tip = '';
    this.tipT = 0;
  };

  Game.enterSettings = function (from) {
    this.settingsFrom = from;
    this.enter('settings', from === 'pause');
  };

  Game.startJob = function (index) {
    if (index < 0 || index >= Levels.count) return;
    this.levelIndex = index;
    this.world = createWorld(index, this.hard);
    this.result = null;
    this.enter('play');
    this.hintT = 0;
    if (UI.clearCaption) UI.clearCaption();
    Audio.init();
    Audio.resume();
    Audio.startScore(this.world.level.env);
    Audio.setAlarm(false);
    this.fade = 0.55;
  };

  Game.retry = function () { this.startJob(this.levelIndex); };

  Game.quitToTitle = function () {
    Audio.stopScore();
    Audio.setAlarm(false);
    this.enter('title');
  };

  Game.nextJob = function () {
    var next = this.levelIndex + 1;
    if (next < Levels.count) this.startJob(next);
    else this.quitToTitle();
  };

  Game.showTip = function (text, seconds) {
    this.tip = text;
    this.tipT = seconds || 3.4;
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
      smokes: [],
      keys: [],
      target: null,
      prompt: null,
      killHint: null,
      trapArmed: null,
      strike: null,
      catch: null,
      hideT: 0,
      hideBody: null,
      dashPreview: null,
      objectiveDone: false,
      exitActive: false,
      alarm: false,
      alarmT: 0,
      callGuard: null,
      stats: { kills: 0, detections: 0, bodiesFound: 0, alarms: 0, noises: 0 },
      spottedKeys: {},
      deathAt: 0,
      deathCause: '',
      introT: 0,
      houseSearch: null,
      slowmoT: 0,
      aim: { x: 0, y: 0 },
      camera: new E.Camera(),
      zoom: 1,
      tips: {},
      tipQueue: []
    };
    world.target = world.guards.filter(function (g) { return g.isTarget; })[0] || null;
    world.camera.snap(world.player.x, world.player.y);

    world.hearNoise = function (x, y, radius, kind, fromPlayer) {
      if (fromPlayer && kind !== 'step' && kind !== 'vent') world.stats.noises++;
      AI.hearNoise(world, x, y, radius, kind);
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
      Ent.spawnPopup(world, 'ALARM', world.player.x, world.player.y - 40, '#9E2530');
      E.flash('#9E2530', 0.16, 0.6);
      if (Save.setting('subtitles')) UI.caption('The alarm is up. The house is moving.');

      world.guards.forEach(function (g) {
        if (g.dead) return;
        g.state = 'alert';
        g.awareness = 1;
        g.radioDone = true;
        g.lastSeen = { x: world.player.x, y: world.player.y };
        g.lostT = 0;
        g.callT = 0;
        g.path = null;
        if (g.isTarget) g.fleeing = true;
      });

      (level.alarmSpawns || []).forEach(function (spawn, i) {
        var def = {
          path: spawn.path, type: 'responder', name: 'Responder',
          speed: 84, wait: 0.4, fov: 1.2, range: 330
        };
        var g = Ent.createGuard(def, 100 + i);
        g.state = 'alert';
        g.awareness = 1;
        g.radioDone = true;
        g.lastSeen = { x: world.player.x, y: world.player.y };
        g.grabCd = 0.8;
        world.guards.push(g);
      });
    };

    world.grabPlayer = function (g) {
      var p = world.player;
      if (!p.alive || world.catch || p.staggerT > 0) return;
      p.locked = true;
      p.vx = p.vy = 0;
      g.state = 'alert';
      if (!world.alarm) world.raiseAlarm(g);
      if (p.catches === 0) {
        p.catches = 1;
        world.catch = { t: 0, dur: 0.9, g: g, presses: 0 };
        Audio.sfx('sting');
        E.shake(5, 0.3);
        Ent.spawnPopup(world, 'GRABBED — BREAK FREE', p.x, p.y - 32, '#9E2530');
      } else {
        p.alive = false;
        p.deadT = 0;
        world.deathAt = world.elapsed;
        world.deathCause = g.name || 'The house';
        Audio.sfx('fail');
        Audio.stopScore();
        Ent.spawnParticles(world, p.x, p.y, 14, { color: '#9E2530', speed: 60, size: 2, life: 0.6 });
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
        Audio.sfx('takedown');
        Ent.spawnParticles(world, g.x, g.y, 6, { color: '#43151D', speed: 30, size: 2, life: 0.4 });
      } else if (cause === 'blade' || cause === 'scuffle') {
        Audio.sfx('silenced');
        Ent.spawnParticles(world, g.x, g.y, 8, { color: '#9E2530', speed: 50, size: 2, life: 0.45 });
      } else if (cause === 'trap') {
        Ent.spawnParticles(world, g.x, g.y, 12, { color: '#9E2530', speed: 70, size: 2, life: 0.55 });
      }
      if (g.isTarget) {
        startHouseSearch(world, body);
        Audio.sfx('rank', 2);
        E.flash('#D6B26A', 0.12, 0.7);
      }
    };

    return world;
  }

  /* --------------------------------------------------------- interactions */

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

  function escortNear(world, target) {
    for (var i = 0; i < world.guards.length; i++) {
      var o = world.guards[i];
      if (o === target || o.dead || !o.elite) continue;
      if (C.dist(o.x, o.y, target.x, target.y) < 170) return o;
    }
    return null;
  }

  function canStrike(world, g) {
    var p = world.player;
    var d = C.dist(g.x, g.y, p.x, p.y);
    if (d > KILL_REACH + (g.radius - 10)) return { ok: false, why: 'Out of reach' };
    if (g.state === 'alert' || (g.state !== 'call' && g.awareness >= 0.55)) {
      return { ok: false, why: 'He has seen you' };
    }
    // A knife does not go through a wall or a closed door.
    if (!S.los(world.level, p.x, p.y, g.x, g.y, false, [])) {
      return { ok: false, why: 'No line' };
    }
    if (g.isTarget && escortNear(world, g)) return { ok: false, why: 'His man is watching' };
    var method = behind(g, p.x, p.y) ? 'garrote' : 'blade';
    return {
      ok: true,
      method: method,
      dur: g.elite ? 0.62 : (method === 'blade' ? 0.42 : 0.22)
    };
  }

  function startStrike(world, g, plan) {
    var p = world.player;
    if (world.strike || p.locked) return;
    p.angle = Math.atan2(g.y - p.y, g.x - p.x);
    p.locked = true;
    p.vx = p.vy = 0;
    p.dash.coil = 0;
    world.strike = {
      g: g, t: 0, dur: plan.dur, method: plan.method,
      phase: 'windup', scuffleT: 0, progress: 0
    };
    Audio.sfx(plan.method === 'blade' ? 'knifeDraw' : 'garrote');
  }

  function finishStrike(world, loud) {
    var k = world.strike;
    if (!k) return;
    var g = k.g, p = world.player;
    world.strike = null;
    p.locked = false;
    p.bladeT = 0.45;
    p.angle = Math.atan2(g.y - p.y, g.x - p.x);
    var cause = k.phase === 'scuffle' || k.method === 'blade' ? 'blade' : 'takedown';
    world.killGuard(g, Math.atan2(g.y - p.y, g.x - p.x), cause);
    if (k.phase === 'scuffle') {
      world.hearNoise(g.x, g.y, 240, 'blade', true);
      E.shake(5, 0.3);
    } else if (k.method === 'blade' || g.elite) {
      world.hearNoise(g.x, g.y, g.elite ? 200 : 140, 'blade', true);
    }
    world.slowmoT = 0.16;
    Audio.duck(0.4, 1.0);
    E.shake(3, 0.2);
    E.flash('#D6B26A', 0.08, 0.3);
  }

  function throwOff(world) {
    var k = world.strike;
    if (!k) return;
    var g = k.g, p = world.player;
    world.strike = null;
    p.locked = false;
    p.staggerT = 0.85;
    var a = Math.atan2(p.y - g.y, p.x - g.x);
    p.x += Math.cos(a) * 16;
    p.y += Math.sin(a) * 16;
    g.awareness = 1;
    AI.enterCall(world, g, 'seen');
    Audio.sfx('locked');
    E.shake(6, 0.35);
    Ent.spawnPopup(world, 'THROWN OFF', p.x, p.y - 30, '#9E2530');
  }

  function updateStrike(world, dt) {
    var k = world.strike;
    if (!k) return;
    var p = world.player, g = k.g;
    if (!p.alive || g.dead) { world.strike = null; p.locked = false; return; }
    if (C.dist(g.x, g.y, p.x, p.y) > 64) {
      world.strike = null;
      p.locked = false;
      Ent.spawnPopup(world, 'MISSED', p.x, p.y - 26, '#B7AD9A');
      return;
    }
    if (k.phase === 'windup') {
      k.t += dt;
      var seen = AI.visibility(world, g) > 0;
      var facing = Math.abs(C.angleDiff(Math.atan2(p.y - g.y, p.x - g.x), g.angle)) < 1.15;
      if (g.awareness >= 0.45 && (seen || facing)) {
        k.phase = 'scuffle';
        k.scuffleT = 0;
        k.progress = 0;
        g.held = true;
        Audio.sfx('sting');
        Ent.spawnPopup(world, 'STRUGGLE — PRESS', g.x, g.y - 30, '#9E2530');
        E.shake(4, 0.25);
        return;
      }
      if (k.t >= k.dur) finishStrike(world, false);
      return;
    }

    k.scuffleT += dt;
    if (Input.actionPressed()) {
      k.progress++;
      Audio.sfx('hit');
      E.shake(3, 0.12);
      if (k.progress >= 3) { finishStrike(world, true); return; }
    }
    if (k.scuffleT >= 1.0) throwOff(world);
  }

  function tryTrap(world, x, y) {
    var traps = world.level.traps || [];
    for (var i = 0; i < traps.length; i++) {
      var t = traps[i];
      if (t.used) continue;
      if (C.dist(x, y, t.x, t.y) > 26) continue;
      if (C.dist(world.player.x, world.player.y, t.x, t.y) > 60) {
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
      world.killGuard(victim, Math.random() * C.TAU, 'trap');
      world.hearNoise(t.x, t.y, 520, 'shot', true);
      Audio.sfx('shot');
      world.slowmoT = 0.22;
      E.shake(7, 0.4);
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

  function hideSpot(world, x, y) {
    var level = world.level;
    var tx = Math.floor(x / level.TS), ty = Math.floor(y / level.TS);
    for (var oy = -1; oy <= 1; oy++) {
      for (var ox = -1; ox <= 1; ox++) {
        var t = level.tiles[(ty + oy) * level.cols + tx + ox];
        if (t === T.HIDE) return 'curtain';
        if (t === T.VENT) return 'vent';
        if (t === T.TALL) return 'wardrobe';
      }
    }
    return null;
  }

  function computePrompt(world) {
    var p = world.player;
    world.prompt = null;
    world.killHint = null;
    world.blockedHint = null;
    world.trapArmed = null;
    if (!p.alive) return;

    if (world.catch) {
      world.prompt = { text: 'STRUGGLE — press', kind: 'struggle' };
      return;
    }

    if (world.exitActive && C.dist(p.x, p.y, world.level.exit.x, world.level.exit.y) < EXIT_RANGE + 18) {
      world.prompt = { text: 'E — Leave the house', kind: 'exit' };
      return;
    }

    for (var gi = 0; gi < world.guards.length; gi++) {
      var gg = world.guards[gi];
      if (gg.dead || C.dist(gg.x, gg.y, p.x, p.y) > KILL_REACH + (gg.radius - 10)) continue;
      var plan = canStrike(world, gg);
      if (!plan.ok) { if (!world.blockedHint) world.blockedHint = { g: gg, why: plan.why }; continue; }
      world.killHint = gg;
      break;
    }
    if (world.killHint) {
      world.prompt = { text: 'E — Strike', kind: 'strike' };
      return;
    }
    if (world.blockedHint) {
      world.prompt = { text: world.blockedHint.why, kind: 'blocked' };
      return;
    }

    var traps = world.level.traps || [];
    for (var ti = 0; ti < traps.length; ti++) {
      var tr = traps[ti];
      if (tr.used || C.dist(p.x, p.y, tr.x, tr.y) > 56) continue;
      for (var tj = 0; tj < world.guards.length; tj++) {
        var tg = world.guards[tj];
        if (!tg.dead && C.dist(tg.x, tg.y, tr.x, tr.y) < tr.r) { world.trapArmed = tr; break; }
      }
      if (world.trapArmed) break;
    }
    if (world.trapArmed) {
      world.prompt = { text: 'E — Drop the chandelier', kind: 'trap' };
      return;
    }

    var d = nearestDoor(world, INTERACT_RANGE + 10);
    if (d && C.dist(p.x, p.y, d.x, d.y) < 42) {
      world.prompt = { text: d.open ? 'E — Close the door' : 'E — Open the door', kind: 'door' };
      return;
    }
    var b = nearestBody(world, INTERACT_RANGE + 6);
    if (b) {
      if (p.drag === b) { world.prompt = { text: 'E — Let go', kind: 'drag' }; return; }
      var spot = hideSpot(world, p.x, p.y);
      if (spot) { world.prompt = { text: 'Hold E — Hide the body', kind: 'hide' }; return; }
      world.prompt = { text: 'E — Drag the body', kind: 'drag' };
      return;
    }
    if (d) world.prompt = { text: d.open ? 'E — Close the door' : 'E — Open the door', kind: 'door' };
  }

  function interact(world) {
    var p = world.player;
    if (!p.alive || world.strike) return;

    if (world.catch) { strugglePress(world); return; }

    if (world.exitActive && C.dist(p.x, p.y, world.level.exit.x, world.level.exit.y) < EXIT_RANGE + 18) {
      Game.complete();
      return;
    }

    if (world.killHint) {
      var plan = canStrike(world, world.killHint);
      if (plan.ok) { startStrike(world, world.killHint, plan); return; }
    }
    if (world.blockedHint) {
      Audio.sfx('locked');
      Ent.spawnPopup(world, world.blockedHint.why.toUpperCase(), world.blockedHint.g.x, world.blockedHint.g.y - 30, '#9E2530');
      return;
    }
    if (world.trapArmed) {
      if (tryTrap(world, world.trapArmed.x, world.trapArmed.y)) return;
    }

    var d = nearestDoor(world, INTERACT_RANGE + 10);
    if (d && C.dist(p.x, p.y, d.x, d.y) < 42) {
      d.open = !d.open;
      world.level.open[d.ty * world.level.cols + d.tx] = d.open;
      Audio.sfx('door');
      world.hearNoise(d.x, d.y, 150, 'door', true);
      return;
    }
    var b = nearestBody(world, INTERACT_RANGE + 6);
    if (b) {
      if (p.drag === b) { p.drag = null; return; }
      var spot = hideSpot(world, p.x, p.y);
      if (spot && !world.hideT) return; // the hold does the hiding
      p.drag = b;
      Audio.sfx('drag');
      return;
    }
    if (d) {
      d.open = !d.open;
      world.level.open[d.ty * world.level.cols + d.tx] = d.open;
      Audio.sfx('door');
      world.hearNoise(d.x, d.y, 150, 'door', true);
    }
  }

  function strugglePress(world) {
    if (!world.catch) return;
    world.catch.presses++;
    world.catch.t = Math.min(world.catch.dur, world.catch.t + 0.12);
    Audio.sfx('hit');
    E.shake(2, 0.08);
  }

  function updateCatch(world, dt) {
    var c = world.catch;
    if (!c) return;
    var p = world.player;
    c.t += dt;
    p.x += Math.cos(Math.random() * C.TAU) * 0.4;
    p.y += Math.sin(Math.random() * C.TAU) * 0.4;
    if (c.t >= c.dur) {
      world.catch = null;
      p.locked = false;
      p.staggerT = 0.12;
      c.g.stunT = 1.8;
      var a = Math.atan2(p.y - c.g.y, p.x - c.g.x);
      p.x += Math.cos(a) * 26;
      p.y += Math.sin(a) * 26;
      Audio.sfx('takedown');
      E.flash('#EDE6D6', 0.1, 0.3);
      E.shake(6, 0.3);
      Ent.spawnPopup(world, 'BROKE FREE', p.x, p.y - 30, '#8FA383');
    }
  }

  function useCoin(world, aim) {
    var p = world.player;
    if (p.tools.coins <= 0 || p.cooldowns.coin > 0 || p.locked) return;
    var ang = Math.atan2(aim.y - p.y, aim.x - p.x);
    var d = Math.min(260, Math.max(90, C.dist(p.x, p.y, aim.x, aim.y)));
    // A coin does not fly through a wall: stop it on the first hit.
    var hit = S.ray(world.level, p.x, p.y, ang, d, false);
    var hd = C.dist(p.x, p.y, hit.x, hit.y);
    if (hd < d) d = Math.max(24, hd - 8);
    var tx = p.x + Math.cos(ang) * d;
    var ty = p.y + Math.sin(ang) * d;
    world.coins.push(Ent.createCoin(p.x, p.y, tx, ty));
    p.tools.coins--;
    p.cooldowns.coin = 0.5;
    p.angle = ang;
    Audio.sfx('knifeDraw');
  }

  function startHouseSearch(world, body) {
    world.objectiveDone = true;
    world.exitActive = true;
    var rooms = (world.level.rooms || []).filter(function (r) { return r.tile !== 'vent'; });
    world.houseSearch = {
      t: 0,
      rooms: rooms.map(function (r) { return { x: r.x, y: r.y, w: r.w, h: r.h, lit: 0, on: false }; }),
      next: 0,
      turned: false
    };
    Ent.spawnPopup(world, 'TARGET DOWN — LEAVE', body.x, body.y - 34, '#D6B26A');

    var best = null, bestD = Infinity;
    world.guards.forEach(function (g) {
      if (g.dead || g.isTarget) return;
      var d = C.dist(g.x, g.y, body.x, body.y);
      if (d < bestD) { bestD = d; best = g; }
    });
    if (best && best.state !== 'alert') {
      best.state = 'investigate';
      best.investigate = { x: body.x, y: body.y };
      best.waitT = 0;
      best.path = null;
      best.awareness = Math.max(best.awareness, 0.4);
    }
  }

  function updateHouseSearch(world, dt) {
    var hs = world.houseSearch;
    if (!hs) return;
    hs.t = Math.min(10, hs.t + dt);
    for (var i = 0; i < hs.rooms.length; i++) {
      if (hs.rooms[i].on) hs.rooms[i].lit = C.damp(hs.rooms[i].lit, 1, 2.4, dt);
    }
    if (hs.next < hs.rooms.length && hs.t > 0.5 + hs.next * 0.45) {
      hs.rooms[hs.next].on = true;
      hs.next++;
    }
    if (!hs.turned && hs.t > 2.2) {
      hs.turned = true;
      world.guards.forEach(function (g) {
        if (g.dead || g.isTarget) return;
        if (g.state === 'patrol' || g.state === 'wait' || g.state === 'static' || g.state === 'return') {
          g.state = 'investigate';
          g.investigate = { x: world.player.x, y: world.player.y };
          g.awareness = Math.max(g.awareness, 0.35);
          g.path = null;
          g.waitT = 0;
        }
      });
    }
  }

  /* ------------------------------------------------------------- game loop */

  function loop(now) {
    var dt = (now - Game.last) / 1000;
    Game.last = now;
    if (dt > 0.25) dt = 0.25;
    var scale = Game.world && Game.world.slowmoT > 0 ? 0.35 : 1;
    Game.acc += dt * scale;
    var steps = 0;
    while (Game.acc >= STEP && steps < MAX_STEPS) {
      Input.beginStep();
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
    if (Game.fade > 0) Game.fade = Math.max(0, Game.fade - dt * (Save.setting('reducedMotion') ? 7 : 2.6));
    if (Game.tipT > 0) Game.tipT = Math.max(0, Game.tipT - dt);

    if (!Audio.ready && Input.anyInput) {
      Audio.init();
      Audio.setVolumes(Save.settings());
    }

    switch (Game.state) {
      case 'title':
      case 'settings':
      case 'help':
        updateMenu(dt);
        break;
      case 'play':
        updatePlay(dt);
        break;
      case 'pause':
        updatePause(dt);
        break;
      case 'dead':
        updateDead(dt);
        break;
      case 'done':
        updateDone(dt);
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
    else if (Game.state === 'help') Game.enter('title');
    else if (Game.state === 'pause') Game.state = 'play';
    else if (Game.state === 'dead') Game.retry();
    else if (Game.state === 'done') Game.nextJob();
  }

  function nextUncleared() {
    for (var i = 0; i < Levels.count; i++) {
      if (!Save.result(i)) return i;
    }
    return 0;
  }

  function handleAction(id) {
    var parts = id.split(':');
    switch (parts[0]) {
      case 'title':
        if (parts[1] === 'begin') {
          Game.startJob(nextUncleared());
        } else if (parts[1] === 'job') {
          var i = Number(parts[2]);
          if (Save.isUnlocked(i)) Game.startJob(i);
          else Audio.sfx('locked');
        } else if (parts[1] === 'settings') {
          Game.enterSettings('title');
        } else if (parts[1] === 'help') {
          Game.enter('help');
        } else if (parts[1] === 'hard') {
          Game.hard = !Game.hard;
          Audio.sfx('click');
        }
        break;
      case 'pause':
        if (parts[1] === 'resume') Game.state = 'play';
        else if (parts[1] === 'restart') Game.retry();
        else if (parts[1] === 'settings') Game.enterSettings('pause');
        else if (parts[1] === 'quit') Game.quitToTitle();
        break;
      case 'settings':
        if (parts[1] === 'toggle') {
          Save.setSetting(parts[2], !Save.setting(parts[2]));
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

  function updatePause(dt) {
    updateMenu(dt);
    if (Input.pausePressed()) Game.state = 'play';
  }

  function updateDead(dt) {
    if (Game.stateTime > 0.15 && (Input.retryPressed() || Input.consumeTap())) {
      Game.retry();
    }
  }

  function updateDone(dt) {
    if (Game.stateTime > 0.4 && (Input.confirmPressed() || Input.consumeTap())) {
      Game.nextJob();
    }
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
    world.introT += dt;

    var zoom = C.clamp(Math.max(E.W / 800, E.H / 450), 1.25, 1.9);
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
      // Dash: hold to coil, release to commit. The landing is previewed.
      var axis = Input.axis();
      var alen = Math.hypot(axis.x, axis.y);
      // No stick input? A dash still goes the way you last moved.
      var dx = alen > 0.25 ? axis.x / alen : Math.cos(Input.lastMoveAngle());
      var dy = alen > 0.25 ? axis.y / alen : Math.sin(Input.lastMoveAngle());
      var dash = p.dash;
      var dashTap = Input.pressedNow('ShiftLeft') || Input.pressedNow('ShiftRight') || Input.btnPressed('dash');
      if (dashTap) dash.tapped = 0.16;
      if (dash.tapped > 0) dash.tapped -= dt;
      if (!p.locked && !world.strike && !world.catch && p.cooldowns.dash <= 0 && !dash.active) {
        if (Input.dashHeld()) {
          dash.coil = Math.min(dash.maxCoil, dash.coil + dt);
          dash.dirx = dx;
          dash.diry = dy;
        } else if (dash.coil > 0.02 || dash.tapped > 0) {
          dash.active = true;
          dash.t = 0;
          dash.coil = 0;
          dash.tapped = 0;
          dash.dirx = dx;
          dash.diry = dy;
          dash.speed = 400;
          p.vx = p.vy = 0;
          Audio.sfx('dash');
        } else {
          dash.coil = 0;
        }
      } else if (!Input.dashHeld()) {
        dash.coil = 0;
      }
      if (dash.coil > 0) {
        var px = p.x + dash.dirx * DASH_DIST;
        var py = p.y + dash.diry * DASH_DIST;
        var blocked = dashBlocked(world, p.x, p.y, px, py);
        world.dashPreview = { x: px, y: py, seen: !blocked && pointSeen(world, px, py), blocked: blocked };
      } else {
        world.dashPreview = null;
      }

      Ent.updatePlayer(world, dt);

      if (Input.actionPressed()) interact(world);
      var tap = Input.consumeTap();
      if (tap) handleWorldClick(world, tap.x, tap.y);
      if (world.strike) updateStrike(world, dt);
      if (Input.throwPressed()) useCoin(world, aim);
    } else {
      p.deadT += dt;
      if (p.deadT > 0.55 && Game.state === 'play') {
        Game.deathReason = world.deathCause ? world.deathCause + ' caught you.' : 'The house caught you.';
        Game.enter('dead');
        return;
      }
    }

    updateCatch(world, dt);
    if (p.alive) holdHide(world, dt);
    AI.update(world, dt);
    Ent.updateCoins(world, dt);
    Ent.updateSmoke(world, dt);
    Ent.updateParticles(world, dt);
    Ent.updatePopups(world, dt);
    computePrompt(world);
    updateHouseSearch(world, dt);
    tutorial(world, dt);

    if (world.alarm) world.alarmT += dt;
    if (world.slowmoT > 0) world.slowmoT -= dt;

    var lookX = p.x + Math.cos(p.aimAngle) * 30;
    var lookY = p.y + Math.sin(p.aimAngle) * 30;
    world.camera.follow(lookX, lookY, dt, 7);
    world.camera.zoom = zoom;
    world.camera.clampTo(world.level.bounds.w, world.level.bounds.h, E.W, E.H);

    if (p.alive && world.exitActive && C.dist(p.x, p.y, world.level.exit.x, world.level.exit.y) < EXIT_RANGE - 4) {
      Game.complete();
    }
  }

  function holdHide(world, dt) {
    var p = world.player;
    if (p.drag) { world.hideT = 0; return; }
    var b = nearestBody(world, INTERACT_RANGE + 6);
    var spot = b ? hideSpot(world, p.x, p.y) : null;
    if (b && spot && Input.actionHeld()) {
      world.hideT += dt;
      world.hideBody = b;
      if (world.hideT >= 1.1) {
        b.hidden = true;
        b.hiddenKind = spot;
        world.hideT = 0;
        world.hideBody = null;
        Audio.sfx('hide');
        Ent.spawnPopup(world, 'HIDDEN — ' + spot.toUpperCase(), b.x, b.y - 20, '#8FA383');
      }
    } else {
      world.hideT = 0;
      world.hideBody = null;
    }
  }

  function tutorial(world, dt) {
    if (world.index !== 0 && world.index !== 2) return;
    if (world.index === 0) {
      var touch = Input.isTouch;
      if (!world.tips.crouch && world.elapsed > 2.0) {
        world.tips.crouch = true;
        Game.showTip(touch ? 'The eye plate crouches. Quiet is slow.' : 'Hold C to crouch. Quiet is slow.');
      }
      if (!world.tips.dash && world.elapsed > 5 && world.elapsed < 14) {
        var nearCone = false;
        for (var i = 0; i < world.guards.length; i++) {
          var g = world.guards[i];
          if (!g.dead && C.dist(g.x, g.y, world.player.x, world.player.y) < 330) { nearCone = true; break; }
        }
        if (nearCone) {
          world.tips.dash = true;
          Game.showTip(touch ? 'Hold DASH to aim, release to cross the light.' :
            'Shift — hold to aim a dash, release to cross the light.');
        }
      }
      if (!world.tips.coin && world.elapsed > 14 && world.player.tools.coins > 0) {
        world.tips.coin = true;
        Game.showTip(touch ? 'A coin pulls one man off his line. You have two.' :
          'Q — a coin pulls one man off his line. You have two.');
      }
      if (world.bodies.length && !world.tips.body) {
        world.tips.body = true;
        Game.showTip(touch ? 'Drag the body into shadow, then hold the knife plate.' :
          'E — drag the body into shadow, then hold E to hide it.');
      }
    }
  }

  function handleWorldClick(world, sx, sy) {
    if (world.strike || world.catch || !world.player.alive) return;
    var w = world.camera.screenToWorld(sx, sy, E.W, E.H);
    if (Input.isTouch) {
      var layout = Input.layout(E.W, E.H);
      var names = ['interact', 'dash', 'crouch', 'throw', 'pause'];
      for (var b = 0; b < names.length; b++) {
        var rect = layout[names[b]];
        if (C.dist(sx, sy, rect.x, rect.y) < rect.r + 16) return;
      }
    }
    var g = guardAt(world, w.x, w.y, 20);
    if (g) {
      var plan = canStrike(world, g);
      if (plan.ok) { startStrike(world, g, plan); return; }
      Audio.sfx('locked');
      Ent.spawnPopup(world, plan.why.toUpperCase(), g.x, g.y - 30, '#9E2530');
      return;
    }
    if (tryTrap(world, w.x, w.y)) return;
  }

  /* Is the dash line clear? Sample every 8 px so a wall between the player and
   * the landing ring is what the preview says it is. */
  function dashBlocked(world, ax, ay, bx, by) {
    var steps = Math.max(1, Math.ceil(C.dist(ax, ay, bx, by) / 8));
    for (var i = 1; i <= steps; i++) {
      var x = ax + (bx - ax) * (i / steps);
      var y = ay + (by - ay) * (i / steps);
      if (S.blocksMove(world.level, Math.floor(x / world.level.TS), Math.floor(y / world.level.TS))) return true;
    }
    return false;
  }

  function pointSeen(world, x, y) {
    var p = world.player;
    var light = S.lightAt(world.level, x, y) * (p.crouch ? 0.55 : 1);
    for (var i = 0; i < world.guards.length; i++) {
      var g = world.guards[i];
      if (g.dead || g.isTarget) continue;
      var d = C.dist(g.x, g.y, x, y);
      if (d > g.range) continue;
      if (Math.abs(C.angleDiff(Math.atan2(y - g.y, x - g.x), g.angle)) > g.fov / 2 + 0.05) continue;
      if (!S.los(world.level, g.x, g.y, x, y, p.crouch, world.smokes)) continue;
      if (light > 0.08 || d < 55) return true;
    }
    return false;
  }

  Game.complete = function () {
    var world = this.world;
    if (!world || this.state === 'done') return;
    var rank = rankOf(world);
    var result = {
      rank: rank,
      time: world.elapsed,
      detections: world.stats.detections,
      alarms: world.stats.alarms,
      bodiesFound: world.stats.bodiesFound,
      kills: world.stats.kills,
      takedowns: world.stats.kills,
      noise: world.stats.noises,
      cost: rankCost(world, rank),
      level: this.levelIndex,
      hard: this.hard,
      best: null,
      newBest: false
    };
    var prev = Save.result(this.levelIndex);
    result.best = prev ? prev.rank : null;
    var saved = Save.record(this.levelIndex, result);
    result.newBest = saved.better;
    this.result = result;
    Audio.stopScore();
    Audio.setAlarm(false);
    Audio.sfx('success');
    this.enter('done');
  };

  function rankOf(world) {
    var s = world.stats;
    var targetOnly = s.kills <= 1;
    if (targetOnly && s.bodiesFound === 0 && s.noises === 0 && s.alarms === 0 && s.detections === 0) return 'ghost';
    if (targetOnly && s.bodiesFound === 0 && s.alarms === 0 && s.noises <= 2) return 'silent';
    return 'messy';
  }

  function rankCost(world, rank) {
    if (rank === 'ghost') return 'Nothing cost you the rank.';
    if (world.alarm) return 'The alarm went up.';
    if (world.stats.bodiesFound > 0) return 'They found the body.';
    if (world.stats.kills > 1) return 'You left more than one body.';
    if (world.stats.noises > 2) return 'The house heard you twice over.';
    if (world.stats.noises > 0) return 'The house heard the work.';
    if (world.stats.detections > 0) return 'A guard got a long look at you.';
    return 'You left a trace.';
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
    if (Game.state === 'title') UI.drawTitle(ctx, W, H, Game.stateTime, Save, Game.focus, Game.hard);
    else if (Game.state === 'settings') UI.drawSettings(ctx, W, H, Game.stateTime, Save, Game.focus);
    else if (Game.state === 'help') UI.drawHelp(ctx, W, H, Game.stateTime, Game.focus);

    if (Game.world && Game.state === 'play') {
      UI.drawHUD(ctx, Game.world, Game);
      UI.drawIntro(ctx, Game.world);
      if (Input.isTouch) UI.drawTouch(ctx, Game.world);
    } else if (Game.world && Game.state === 'pause') {
      UI.drawHUD(ctx, Game.world, Game);
      UI.drawPause(ctx, W, H, Game.stateTime, Game.focus);
    } else if (Game.state === 'dead') {
      UI.drawDead(ctx, W, H, Game.stateTime, Game.world, Game.deathReason);
    } else if (Game.state === 'done') {
      UI.drawDone(ctx, W, H, Game.stateTime, Game.result, Game.levelIndex);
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
    drawExit(ctx, world, view);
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
      ctx.drawImage(level.edgeCanvas, vx, vy, vw, vh, vx, vy, vw, vh);
      ctx.globalCompositeOperation = 'source-over';
    }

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

    if (!world.moonGrad) {
      world.moonGrad = ctx.createLinearGradient(0, 0, 0, level.bounds.h);
      world.moonGrad.addColorStop(0, 'rgba(127,147,168,0.10)');
      world.moonGrad.addColorStop(0.5, 'rgba(127,147,168,0.035)');
      world.moonGrad.addColorStop(1, 'rgba(127,147,168,0)');
    }
    ctx.fillStyle = world.moonGrad;
    ctx.fillRect(vx, vy, vw, vh);

    drawTraps(ctx, world);
    drawFootRing(ctx, world);
    drawTether(ctx, world);

    for (var c = 0; c < world.guards.length; c++) {
      var g = world.guards[c];
      if (g.dead || g.isTarget) continue;
      if (!inView(g.x, g.y, view, 460)) continue;
      var hot = g.state === 'alert' || g.state === 'call';
      var wary = g.awareness > 0.3 || g.state === 'investigate';
      var rgb = hot ? '200,44,54' : wary ? '190,70,70' : '170,66,72';
      Ent.drawCone(ctx, level, g, rgb, hot ? 0.62 : wary ? 0.5 : 0.36);
    }

    Ent.drawCoins(ctx, world);
    for (var b = 0; b < world.bodies.length; b++) Ent.drawBody(ctx, world.bodies[b], world.time);
    for (var g2 = 0; g2 < world.guards.length; g2++) {
      if (!world.guards[g2].dead && inView(world.guards[g2].x, world.guards[g2].y, view, 70)) {
        Ent.drawGuard(ctx, world.guards[g2], world.time, true);
      }
    }
    drawStrikeAffordance(ctx, world);
    Ent.drawPlayer(ctx, world.player, world.time);
    drawDashPreview(ctx, world);
    drawCatch(ctx, world);
    Ent.drawParticles(ctx, world);
    Ent.drawPopups(ctx, world);
    drawHideProgress(ctx, world);

    if (!Input.isTouch) drawReticle(ctx, world);
    if (world.target && !world.target.dead) drawObjectivePip(ctx, world, world.target);
    if (world.exitActive) drawObjectivePip(ctx, world, { x: level.exit.x, y: level.exit.y, isExit: true });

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

  function drawFootRing(ctx, world) {
    var p = world.player;
    if (!p.alive) return;
    if (p.noiseRadius > 0) {
      ctx.save();
      ctx.strokeStyle = 'rgba(183,173,154,0.20)';
      ctx.setLineDash([2, 6]);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.noiseRadius, 0, C.TAU);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }
    if (p.hidden) {
      ctx.save();
      ctx.strokeStyle = 'rgba(143,163,131,0.45)';
      ctx.setLineDash([3, 4]);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 17, 0, C.TAU);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }
  }

  function drawDashPreview(ctx, world) {
    var d = world.dashPreview;
    if (!d) return;
    var p = world.player;
    var col = d.blocked ? '183,173,154' : d.seen ? '158,37,48' : '214,178,106';
    ctx.save();
    ctx.strokeStyle = 'rgba(' + col + ',0.55)';
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 4]);
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(d.x, d.y);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeStyle = 'rgba(' + col + ',0.85)';
    ctx.beginPath();
    ctx.arc(d.x, d.y, 9, 0, C.TAU);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(d.x, d.y, 3, 0, C.TAU);
    ctx.fillStyle = 'rgba(' + col + ',0.5)';
    ctx.fill();
    ctx.restore();
  }

  function drawStrikeAffordance(ctx, world) {
    var k = world.strike;
    if (k) {
      var g = k.g;
      var pct = k.phase === 'windup' ? C.clamp01(k.t / k.dur) : k.progress / 3;
      var col = k.phase === 'scuffle' ? '#9E2530' : '#D6B26A';
      ctx.save();
      ctx.strokeStyle = 'rgba(11,12,16,0.7)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(g.x, g.y, 18, -Math.PI / 2, -Math.PI / 2 + C.TAU);
      ctx.stroke();
      ctx.strokeStyle = col;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(g.x, g.y, 18, -Math.PI / 2, -Math.PI / 2 + C.TAU * pct);
      ctx.stroke();
      ctx.font = Theme.font('mono', 8.5, 500);
      ctx.fillStyle = col;
      ctx.textAlign = 'center';
      ctx.fillText(k.phase === 'scuffle' ? 'PRESS' : 'STRIKE', g.x, g.y - 26);
      ctx.restore();
      return;
    }
    var p = world.player;
    for (var i = 0; i < world.guards.length; i++) {
      var gg = world.guards[i];
      if (gg.dead) continue;
      if (C.dist(gg.x, gg.y, p.x, p.y) > KILL_REACH + (gg.radius - 10)) continue;
      var plan = canStrike(world, gg);
      var hot = world.killHint === gg;
      ctx.save();
      ctx.strokeStyle = plan.ok ? 'rgba(214,178,106,' + (hot ? 0.95 : 0.6) + ')' : 'rgba(183,173,154,0.28)';
      ctx.setLineDash(plan.ok ? [] : [3, 3]);
      ctx.lineWidth = hot ? 2 : 1.2;
      ctx.beginPath();
      ctx.arc(gg.x, gg.y, gg.elite ? 19 : 16, 0, C.TAU);
      ctx.stroke();
      ctx.setLineDash([]);
      if (plan.ok && hot) {
        ctx.font = Theme.font('mono', 8.5, 500);
        var label = Input.isTouch ? 'TAP' : 'E';
        var tw = ctx.measureText(label).width;
        ctx.fillStyle = 'rgba(11,12,16,0.82)';
        ctx.fillRect(gg.x - tw / 2 - 4, gg.y - 41, tw + 8, 13);
        ctx.fillStyle = '#D6B26A';
        ctx.textAlign = 'center';
        ctx.fillText(label, gg.x, gg.y - 30);
      }
      ctx.restore();
    }
  }

  function drawTraps(ctx, world) {
    var traps = world.level.traps || [];
    for (var t = 0; t < traps.length; t++) {
      var tr = traps[t];
      if (tr.used) continue;
      var armed = world.trapArmed === tr;
      ctx.save();
      ctx.strokeStyle = armed ? 'rgba(214,178,106,0.95)' : 'rgba(214,178,106,0.3)';
      ctx.setLineDash(armed ? [] : [4, 5]);
      ctx.lineWidth = armed ? 1.6 : 1;
      ctx.beginPath();
      ctx.arc(tr.x, tr.y, tr.r * 0.55, 0, C.TAU);
      ctx.stroke();
      ctx.setLineDash([]);
      if (armed) {
        var vg = null, vd = tr.r;
        for (var j = 0; j < world.guards.length; j++) {
          var gg = world.guards[j];
          if (gg.dead) continue;
          var dd = C.dist(gg.x, gg.y, tr.x, tr.y);
          if (dd < vd) { vd = dd; vg = gg; }
        }
        if (vg) {
          ctx.strokeStyle = 'rgba(214,178,106,0.4)';
          ctx.setLineDash([2, 4]);
          ctx.beginPath(); ctx.moveTo(tr.x, tr.y); ctx.lineTo(vg.x, vg.y); ctx.stroke();
          ctx.setLineDash([]);
        }
      }
      ctx.restore();
    }
  }

  function drawTether(ctx, world) {
    var target = world.target;
    if (!target || target.dead || world.objectiveDone) return;
    var e = null;
    for (var i = 0; i < world.guards.length; i++) {
      var g = world.guards[i];
      if (g.dead || !g.elite) continue;
      if (C.dist(g.x, g.y, target.x, target.y) < 170) { e = g; break; }
    }
    if (!e) return;
    ctx.save();
    ctx.strokeStyle = 'rgba(183,173,154,0.35)';
    ctx.setLineDash([3, 5]);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(e.x, e.y);
    ctx.lineTo(target.x, target.y);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  function drawCatch(ctx, world) {
    var c = world.catch;
    if (!c) return;
    var p = world.player, g = c.g;
    ctx.save();
    ctx.strokeStyle = 'rgba(158,37,48,0.6)';
    ctx.setLineDash([3, 4]);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 22, 0, C.TAU);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeStyle = '#EDE6D6';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(g.x, g.y);
    ctx.stroke();
    ctx.restore();
  }

  function drawHideProgress(ctx, world) {
    if (world.hideT <= 0 || !world.hideBody) return;
    var b = world.hideBody;
    var pct = C.clamp01(world.hideT / 1.1);
    ctx.save();
    ctx.strokeStyle = '#8FA383';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(b.x, b.y, 24, -Math.PI / 2, -Math.PI / 2 + C.TAU * pct);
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
      ctx.beginPath();
      if (hp.ok) { ctx.moveTo(a.x - 4, a.y); ctx.lineTo(a.x + 4, a.y); }
      else { ctx.moveTo(a.x - 4, a.y - 4); ctx.lineTo(a.x + 4, a.y + 4); ctx.moveTo(a.x + 4, a.y - 4); ctx.lineTo(a.x - 4, a.y + 4); }
      ctx.stroke();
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
        ctx.fillStyle = '#A98442';
        ctx.beginPath();
        ctx.arc(x + level.TS / 2, y + level.TS / 2, 1.8, 0, C.TAU);
        ctx.fill();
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

  function drawExit(ctx, world, view) {
    var ex = world.level.exit;
    if (!inView(ex.x, ex.y, view, 70)) return;
    var active = world.exitActive;
    ctx.save();
    var pulse = active ? 0.55 + Math.sin(world.time * 3.2) * 0.22 : 0.14;
    var g = ctx.createRadialGradient(ex.x, ex.y, 2, ex.x, ex.y, 52);
    g.addColorStop(0, 'rgba(214,178,106,' + pulse * 0.8 + ')');
    g.addColorStop(1, 'rgba(214,178,106,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(ex.x, ex.y, 52, 0, C.TAU);
    ctx.fill();
    ctx.strokeStyle = active ? 'rgba(214,178,106,0.9)' : 'rgba(214,178,106,0.22)';
    ctx.lineWidth = active ? 2 : 1;
    ctx.beginPath();
    ctx.arc(ex.x, ex.y, 18, 0, C.TAU);
    ctx.stroke();
    ctx.restore();
  }

  function drawObjectivePip(ctx, world, obj) {
    var p = world.player;
    var d = C.dist(p.x, p.y, obj.x, obj.y);
    if (d < 240) return;
    var a = Math.atan2(obj.y - p.y, obj.x - p.x);
    var r = 66;
    var x = p.x + Math.cos(a) * r, y = p.y + Math.sin(a) * r;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(a);
    ctx.fillStyle = obj.isExit ? 'rgba(214,178,106,0.7)' : 'rgba(158,37,48,0.7)';
    ctx.beginPath();
    ctx.moveTo(7, 0); ctx.lineTo(-5, -5); ctx.lineTo(-5, 5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  /* --------------------------------------------------- transitions & debug */

  Game.go = function (state) { this.enter(state); };

  Game.debug = {
    startJob: function (i, hard) { Game.startJob(i); },
    state: function () { return Game.state; },
    world: function () { return Game.world; },
    complete: function () { Game.complete(); },
    killTarget: function () {
      if (Game.world && Game.world.target) Game.world.killGuard(Game.world.target, 0, 'takedown');
    },
    teleport: function (x, y) { if (Game.world) { Game.world.player.x = x; Game.world.player.y = y; } },
    setAlarm: function () { if (Game.world) Game.world.raiseAlarm(Game.world.guards[0]); },
    stats: function () { return Game.world ? Game.world.stats : null; },
    retry: function () { Game.retry(); },
    levelInfo: function () {
      var L = Game.world && Game.world.level;
      if (!L) return null;
      return { name: L.name, cols: L.cols, rows: L.rows, guards: L.guards.length, doors: L.doors.length, target: L.target.name };
    }
  };

  VK.Game = Game;

  window.addEventListener('DOMContentLoaded', function () {
    Game.boot();
    applySettings();
  });
})(window.VK = window.VK || {});
