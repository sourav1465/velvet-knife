/* VELVET KNIFE — ai.js
 * Guard senses and behaviour: patrol, idle glances, noise investigation,
 * suspicion, radio calls, alarm and search. No drawing here.
 */
(function (VK) {
  'use strict';
  var C = VK.Core;
  var S = VK.Sight;
  var T = VK.T;

  var TURN_RATE = 3.6;
  var SUSPICION = 0.3;
  var ALERT_AT = 1;
  var DECAY = 0.5;
  var FORGET_AFTER = 1.15;
  var SHOT_WINDUP = 0.6;
  var SHOT_COOLDOWN = 1.15;

  /* How strongly a guard can see the player right now, 0..1. */
  function visibility(world, g) {
    var p = world.player;
    if (!p.alive || p.hidden) return 0;

    var level = world.level;
    var d = C.dist(g.x, g.y, p.x, p.y);
    var range = g.range * (world.hard ? 1.1 : 1);
    if (d > range) return 0;

    var toPlayer = Math.atan2(p.y - g.y, p.x - g.x);
    var off = Math.abs(C.angleDiff(toPlayer, g.angle));
    var inCone = off <= g.fov / 2;
    if (!inCone && d > 34) return 0;
    if (!S.los(level, g.x, g.y, p.x, p.y, p.crouch, world.smokes)) return 0;

    var light = p.exposure;
    if (light < 0.045) {
      if (d > 52) return 0;
      light = 0.3;
    }
    var near = d < 60 ? 0.35 : 0;
    var strength = light * (1 - 0.45 * (d / range)) + near;
    if (p.inVent) strength *= 0.55;
    return C.clamp01(strength);
  }

  function canSeeBody(world, g, b) {
    if (b.hidden || b.found) return false;
    var level = world.level;
    var d = C.dist(g.x, g.y, b.x, b.y);
    // A body in lamp light is spotted from across the room; one in shadow
    // has to be walked over.
    var bodyLight = S.lightAt(level, b.x, b.y);
    if (d > 80 + 190 * bodyLight) return false;
    var off = Math.abs(C.angleDiff(Math.atan2(b.y - g.y, b.x - g.x), g.angle));
    if (off > g.fov / 2 + 0.12) return false;
    if (!S.los(level, g.x, g.y, b.x, b.y, false, world.smokes)) return false;
    if (d > 46 && S.blocksSight(level, Math.floor(b.x / 32), Math.floor(b.y / 32), false)) return false;
    return true;
  }

  function turnToward(g, target, dt) {
    var d = C.angleDiff(target, g.angle);
    var step = TURN_RATE * dt;
    g.angle = C.normAngle(g.angle + C.clamp(d, -step, step));
    return Math.abs(d) < 0.05;
  }

  /* Move a guard with the shared circle collision; returns true on arrival. */
  function moveTo(world, g, tx, ty, dt, speed) {
    var d = C.dist(g.x, g.y, tx, ty);
    if (d < 7) return true;

    var node = { x: tx, y: ty };
    if (!navClear(world, g, tx, ty)) {
      if (!g.path || g.pathGoalX !== tx || g.pathGoalY !== ty || g.pathI >= g.path.length) {
        g.path = world.level.nav.findPath(g.x, g.y, tx, ty);
        g.pathGoalX = tx; g.pathGoalY = ty; g.pathI = 0;
      }
      if (g.path && g.pathI < g.path.length) {
        node = g.path[g.pathI];
        if (C.dist(g.x, g.y, node.x, node.y) < 12) {
          g.pathI++;
          if (g.pathI < g.path.length) node = g.path[g.pathI];
        }
      }
    } else {
      g.path = null;
    }

    var ang = Math.atan2(node.y - g.y, node.x - g.x);
    if (g.state !== 'alert') turnToward(g, ang, dt);
    openDoorAhead(world, g, ang);
    var px = g.x, py = g.y;
    VK.Ent.slide(world.level, g, Math.cos(ang) * speed * dt, Math.sin(ang) * speed * dt, false);
    return C.dist(px, py, g.x, g.y) < 0.6 && d < 16;
  }

  /* A guard walking into a closed door pushes it open. It costs him a beat
     and it is not quiet. */
  function openDoorAhead(world, g, ang) {
    var tx = Math.floor((g.x + Math.cos(ang) * 20) / world.level.TS);
    var ty = Math.floor((g.y + Math.sin(ang) * 20) / world.level.TS);
    var idx = ty * world.level.cols + tx;
    if (world.level.tiles[idx] !== T.DOOR || world.level.open[idx]) return;
    world.level.open[idx] = true;
    for (var i = 0; i < world.level.doors.length; i++) {
      var d = world.level.doors[i];
      if (d.tx === tx && d.ty === ty) d.open = true;
    }
    VK.Audio.sfx('door');
    world.hearNoise(tx * world.level.TS + 16, ty * world.level.TS + 16, 160, 'door', false);
  }

  function navClear(world, g, tx, ty) {
    return world.level.nav.clearLine(g.x, g.y, tx, ty);
  }

  function setState(g, state) {
    if (g.state === state) return;
    g.state = state;
    g.stateT = 0;
    g.path = null;
    g.pathI = 0;
  }

  function alertGuard(world, g, reason) {
    if (g.state === 'alert') return;
    setState(g, 'alert');
    world.spotted(g);
    g.awareness = 1;
    g.radioT = 0;
    g.radioDone = false;
    g.fireT = 0.35;
    g.lastSeen = { x: world.player.x, y: world.player.y };
    if (g.isTarget) return;
    VK.Audio.sfx('spotted');
    VK.Ent.spawnPopup(world, reason === 'body' ? 'BODY' : 'SEEN', g.x, g.y - 34, '#9E2530');
  }

  /* He has registered you. A short beat to break the line before the
     alarm goes up: freeze, point, and give the player a chance. */
  function enterSpotted(world, g) {
    if (g.state === 'alert' || g.state === 'spotted') return;
    setState(g, 'spotted');
    g.awareness = 1;
    g.spottedT = 0.9;
    g.path = null;
    g.radioDone = false;
    VK.Audio.sfx('spotted');
    VK.Ent.spawnPopup(world, '!', g.x, g.y - 34, '#9E2530');
  }

  function updateSpotted(world, g, dt) {
    var p = world.player;
    var v = visibility(world, g);
    if (v > 0) {
      g.lastSeen = { x: p.x, y: p.y };
      g.angle = Math.atan2(p.y - g.y, p.x - g.x);
    } else {
      g.spottedT -= dt * 1.6;
      g.awareness = Math.max(0.4, g.awareness - 1.1 * dt);
    }
    g.spottedT -= dt;
    if (g.spottedT <= 0) {
      if (v > 0) alertGuard(world, g, 'seen');
      else {
        setState(g, 'investigate');
        g.investigate = { x: g.lastSeen.x, y: g.lastSeen.y };
        g.awareness = 0.7;
        g.waitT = 0;
        VK.Ent.spawnPopup(world, '?', g.x, g.y - 30, '#D6B26A');
      }
    }
  }

  function hearNoise(world, x, y, radius, kind) {
    for (var i = 0; i < world.guards.length; i++) {
      var g = world.guards[i];
      if (g.dead || g.isTarget) continue;
      if (g.state === 'alert') continue;
      var d = C.dist(g.x, g.y, x, y);
      if (d > radius) continue;
      var priority = kind === 'glass' ? 1 : 0.6;
      if (g.state === 'investigate' && g.investigate && C.dist(g.investigate.x, g.investigate.y, x, y) < 40) continue;
      g.investigate = { x: x, y: y };
      setState(g, 'investigate');
      g.awareness = Math.max(g.awareness, 0.22 * priority);
      g.waitT = 0;
      if (kind === 'glass') {
        VK.Audio.sfx('sting');
        VK.Ent.spawnPopup(world, 'HEARD', g.x, g.y - 30, '#D6B26A');
      }
    }
  }

  function discoverBody(world, g, b) {
    b.found = true;
    b.discoveredBy = g.key;
    VK.Ent.spawnPopup(world, 'BODY FOUND', b.x, b.y - 24, '#9E2530');
    alertGuard(world, g, 'body');
    world.bodySeen(b, g);
  }

  function updateSenses(world, g, dt) {
    var p = world.player;
    var v = p.alive ? visibility(world, g) : 0;

    if (v > 0) {
      g.lastSeen = { x: p.x, y: p.y };
      g.seenT = 0;
      g.lostT = 0;
      var rate = (0.18 + v * 0.85) * (g.isTarget ? 1.5 : 1) * (world.hard ? 1.35 : 1);
      g.awareness = Math.min(1, g.awareness + rate * dt);
    } else {
      g.seenT += dt;
      if (g.seenT > FORGET_AFTER) g.awareness = Math.max(0, g.awareness - DECAY * dt);
    }

    if (g.awareness >= ALERT_AT && g.state !== 'alert' && g.state !== 'spotted') {
      enterSpotted(world, g);
    } else if (g.awareness >= SUSPICION && (g.state === 'patrol' || g.state === 'wait' || g.state === 'static' || g.state === 'return')) {
      g.investigate = { x: g.lastSeen ? g.lastSeen.x : p.x, y: g.lastSeen ? g.lastSeen.y : p.y };
      setState(g, 'investigate');
      VK.Audio.sfx('sting');
      VK.Ent.spawnPopup(world, '?', g.x, g.y - 30, '#D6B26A');
    }

    for (var i = 0; i < world.bodies.length; i++) {
      var b = world.bodies[i];
      if (canSeeBody(world, g, b)) { discoverBody(world, g, b); break; }
    }
  }

  function updatePatrol(world, g, dt) {
    if (g.wps.length < 2) return;
    var wp = g.wps[g.wpi];
    if (moveTo(world, g, wp.x, wp.y, dt, g.baseSpeed)) {
      g.wpi = (g.wpi + 1) % g.wps.length;
      g.waitT = g.wait;
      setState(g, 'wait');
      g.lookBase = g.angle;
    }
  }

  function updateWait(world, g, dt) {
    g.waitT -= dt;
    g.stateT += dt;
    var target = g.lookBase + Math.sin(g.stateT * 0.9) * 0.7;
    turnToward(g, target, dt);
    if (g.waitT <= 0) {
      setState(g, 'patrol');
      g.path = null;
    }
  }

  function updateInvestigate(world, g, dt) {
    g.stateT += dt;
    var t = g.investigate || g.lastSeen;
    if (!t) { setState(g, 'patrol'); return; }
    var arrived = moveTo(world, g, t.x, t.y, dt, g.baseSpeed * 1.35);
    if (arrived) {
      g.stateT = 0;
      if (g.waitT <= 0 && g.state === 'investigate') g.waitT = 3.2;
      g.waitT -= dt;
      g.angle = C.normAngle(g.angle + Math.sin(g.waitT * 2.2) * 0.025);
      if (g.waitT <= 0) {
        g.awareness = Math.min(g.awareness, 0.2);
        setState(g, 'return');
      }
    }
    if (g.stateT > 14) setState(g, 'return');
  }

  function updateAlert(world, g, dt) {
    g.stateT += dt;
    var p = world.player;

    if (!g.radioDone) {
      g.radioT += dt;
      if (g.radioT > 1.3 && !g.isTarget) {
        g.radioDone = true;
        VK.Audio.sfx('radio');
        world.raiseAlarm(g);
      }
    }

    var see = p.alive ? visibility(world, g) : 0;
    if (see > 0) {
      g.lastSeen = { x: p.x, y: p.y };
      g.lostT = 0;
      g.awareness = 1;
    } else {
      g.lostT += dt;
    }

    if (g.isTarget) {
      flee(world, g, dt);
      return;
    }

    if (see > 0.02 && C.dist(g.x, g.y, p.x, p.y) < g.range * 0.92) {
      turnToward(g, Math.atan2(p.y - g.y, p.x - g.x), dt);
      g.fireT -= dt;
      if (g.fireT <= 0) {
        g.fireT = SHOT_COOLDOWN;
        g.muzzle = 0.08;
        world.guardShoot(g);
      }
      g.path = null;
      return;
    }

    if (g.lastSeen) {
      moveTo(world, g, g.lastSeen.x, g.lastSeen.y, dt, 112);
    }
    if (g.lostT > 6.5) {
      g.awareness = 0.55;
      g.investigate = g.lastSeen ? { x: g.lastSeen.x, y: g.lastSeen.y } : { x: g.x, y: g.y };
      setState(g, 'search');
      g.waitT = 7;
    }
  }

  function updateSearch(world, g, dt) {
    g.stateT += dt;
    g.waitT -= dt;
    if (!g.searchPoint || C.dist(g.x, g.y, g.searchPoint.x, g.searchPoint.y) < 12) {
      var a = Math.random() * C.TAU;
      var r = 40 + Math.random() * 120;
      g.searchPoint = { x: g.investigate.x + Math.cos(a) * r, y: g.investigate.y + Math.sin(a) * r };
      g.path = null;
    }
    if (g.waitT <= 0) {
      setState(g, 'return');
      g.awareness = 0.3;
      return;
    }
    moveTo(world, g, g.searchPoint.x, g.searchPoint.y, dt, g.baseSpeed * 1.2);
  }

  function updateReturn(world, g, dt) {
    g.stateT += dt;
    var wp = g.wps[0];
    if (!wp || g.wps.length < 2) { setState(g, 'patrol'); return; }
    if (moveTo(world, g, wp.x, wp.y, dt, g.baseSpeed * 1.1)) {
      setState(g, 'patrol');
      g.awareness = 0;
    }
    if (g.stateT > 20) setState(g, 'patrol');
  }

  function flee(world, g, dt) {
    g.fleeing = true;
    var p = world.player;
    var away = Math.atan2(g.y - p.y, g.x - p.x);
    var safe = g.wps[g.wps.length - 1];
    var tx, ty;
    if (C.dist(g.x, g.y, p.x, p.y) < 140) {
      tx = g.x + Math.cos(away) * 80;
      ty = g.y + Math.sin(away) * 80;
    } else {
      tx = safe.x; ty = safe.y;
    }
    moveTo(world, g, tx, ty, dt, 92);
  }

  function update(world, dt) {
    for (var i = 0; i < world.guards.length; i++) {
      var g = world.guards[i];
      if (g.dead || g.held) continue;
      g.stateT += dt;
      if (g.hitFlash > 0) g.hitFlash -= dt;
      if (g.muzzle > 0) g.muzzle -= dt;

      updateSenses(world, g, dt);

      if (g.state === 'patrol') updatePatrol(world, g, dt);
      else if (g.state === 'wait') updateWait(world, g, dt);
      else if (g.state === 'static') {
        if (g.facing != null) g.angle = g.facing + Math.sin(world.time * 0.5 + i) * 0.5;
      } else if (g.state === 'investigate') updateInvestigate(world, g, dt);
      else if (g.state === 'alert') updateAlert(world, g, dt);
      else if (g.state === 'spotted') updateSpotted(world, g, dt);
      else if (g.state === 'search') updateSearch(world, g, dt);
      else if (g.state === 'return') updateReturn(world, g, dt);
    }
  }

  VK.AI = {
    update: update,
    hearNoise: hearNoise,
    visibility: visibility,
    alertGuard: alertGuard,
    discoverBody: discoverBody
  };
})(window.VK = window.VK || {});
