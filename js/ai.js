/* VELVET KNIFE — ai.js
 * Guard senses and behaviour: patrol, investigation, the interruptible call,
 * the alarm, the chase and the grab. No drawing here.
 *
 * The escalation is the design: suspicion is a ring, a full ring becomes a
 * 1.3 s call that can be cut by a knife or a wall, and only the completed
 * call is the alarm. An alerted man closes and grabs; the first grab is a
 * struggle you break, the second is the end.
 */
(function (VK) {
  'use strict';
  var C = VK.Core;
  var S = VK.Sight;
  var T = VK.T;

  var TURN_RATE = 3.4;
  var SUSPICION = 0.34;
  var DECAY = 0.9;
  var FORGET_AFTER = 0.9;
  var CALL_TIME = 1.3;
  var LOST_AFTER = 3.5;
  var GRAB_RANGE = 24;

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
    // A man does not see behind himself. Only a body-check distance (14 px)
    // registers without the cone, so a strike from behind is actually quiet.
    if (!inCone && d > 14) return 0;
    if (!S.los(level, g.x, g.y, p.x, p.y, p.crouch, world.smokes)) return 0;

    var light = p.exposure;
    if (light < 0.05) {
      if (d > 46) return 0;
      light = 0.3;
    }
    var near = (inCone && d < 45) ? 0.22 : 0;
    var strength = light * (1 - 0.42 * (d / range)) + near;
    if (p.inVent) strength *= 0.55;
    return C.clamp01(strength);
  }

  function canSeeBody(world, g, b) {
    if (b.hidden || b.found) return false;
    var level = world.level;
    var d = C.dist(g.x, g.y, b.x, b.y);
    var bodyLight = S.lightAt(level, b.x, b.y);
    if (d > 90 + 190 * bodyLight) return false;
    var off = Math.abs(C.angleDiff(Math.atan2(b.y - g.y, b.x - g.x), g.angle));
    if (off > g.fov / 2 + 0.14) return false;
    if (!S.los(level, g.x, g.y, b.x, b.y, false, world.smokes)) return false;
    return true;
  }

  function turnToward(g, target, dt) {
    var d = C.angleDiff(target, g.angle);
    var step = TURN_RATE * dt;
    g.angle = C.normAngle(g.angle + C.clamp(d, -step, step));
    return Math.abs(d) < 0.06;
  }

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

  function enterCall(world, g, reason) {
    if (g.state === 'alert' || g.state === 'call') return;
    setState(g, 'call');
    g.awareness = 1;
    g.callT = 0;
    g.path = null;
    if (g.isTarget) {
      g.fleeing = true;
      VK.Audio.sfx('spotted');
      VK.Ent.spawnPopup(world, 'SEEN', g.x, g.y - 34, '#9E2530');
    } else {
      VK.Audio.sfx('spotted');
      VK.Ent.spawnPopup(world, reason === 'body' ? 'BODY — CALLING' : 'CALLING', g.x, g.y - 34, '#9E2530');
    }
  }

  function updateCall(world, g, dt) {
    var p = world.player;
    var see = p.alive ? visibility(world, g) : 0;
    if (see > 0) {
      g.lastSeen = { x: p.x, y: p.y };
      turnToward(g, Math.atan2(p.y - g.y, p.x - g.x), dt);
      g.callT += dt;
    } else {
      g.callT -= dt * 0.7;
    }
    g.awareness = 1;
    if (g.callT >= CALL_TIME) {
      g.radioDone = true;
      world.raiseAlarm(g);
      setState(g, 'alert');
      return;
    }
    if (g.callT <= 0) {
      g.awareness = 0.62;
      g.investigate = g.lastSeen ? { x: g.lastSeen.x, y: g.lastSeen.y } : { x: g.x, y: g.y };
      setState(g, 'investigate');
      g.waitT = 0;
      VK.Ent.spawnPopup(world, 'CALL CUT', g.x, g.y - 30, '#D6B26A');
    }
  }

  function hearNoise(world, x, y, radius, kind) {
    for (var i = 0; i < world.guards.length; i++) {
      var g = world.guards[i];
      if (g.dead || g.isTarget) continue;
      if (g.state === 'alert' || g.state === 'call') continue;
      var d = C.dist(g.x, g.y, x, y);
      if (d > radius) continue;
      var priority = kind === 'glass' ? 1 : 0.55;
      if (g.state === 'investigate' && g.investigate && C.dist(g.investigate.x, g.investigate.y, x, y) < 40) continue;
      g.investigate = { x: x, y: y };
      setState(g, 'investigate');
      g.awareness = Math.max(g.awareness, 0.2 * priority);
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
    world.stats.bodiesFound++;
    VK.Audio.sfx('sting');
    VK.Ent.spawnPopup(world, 'BODY FOUND', b.x, b.y - 24, '#9E2530');
    enterCall(world, g, 'body');
  }

  function updateSenses(world, g, dt) {
    var p = world.player;
    var v = p.alive ? visibility(world, g) : 0;

    if (v > 0) {
      g.lastSeen = { x: p.x, y: p.y };
      g.seenT = 0;
      g.lostT = 0;
      var rate = (0.32 + 0.9 * v) * (g.isTarget ? 1.25 : 1) * (world.hard ? 1.3 : 1);
      g.awareness = Math.min(1, g.awareness + rate * dt);
    } else {
      g.seenT += dt;
      if (g.seenT > FORGET_AFTER) g.awareness = Math.max(0, g.awareness - DECAY * dt);
    }

    if (g.awareness >= 1 && g.state !== 'alert' && g.state !== 'call') {
      enterCall(world, g, 'seen');
    } else if (g.awareness >= SUSPICION && (g.state === 'patrol' || g.state === 'wait' || g.state === 'static' || g.state === 'return')) {
      g.investigate = { x: g.lastSeen ? g.lastSeen.x : p.x, y: g.lastSeen ? g.lastSeen.y : p.y };
      setState(g, 'investigate');
      VK.Audio.sfx('sting');
      VK.Ent.spawnPopup(world, '?', g.x, g.y - 30, '#D6B26A');
    }

    if (g.isTarget) return;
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
    var target = g.lookBase + Math.sin(g.stateT * 1.15) * 0.8;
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
    var arrived = moveTo(world, g, t.x, t.y, dt, g.baseSpeed * 1.3);
    if (arrived) {
      if (g.waitT <= 0) g.waitT = 2.4;
      g.waitT -= dt;
      g.angle = C.normAngle(g.angle + Math.sin(g.waitT * 2.4) * 0.035);
      if (g.waitT <= 0) {
        g.awareness = Math.min(g.awareness, 0.22);
        setState(g, 'return');
      }
    }
    if (g.stateT > 12) setState(g, 'return');
  }

  function updateAlert(world, g, dt) {
    g.stateT += dt;
    var p = world.player;
    if (g.stunT > 0) {
      g.stunT -= dt;
      return;
    }
    if (g.grabCd > 0) g.grabCd -= dt;

    var see = p.alive ? visibility(world, g) : 0;
    if (see > 0) {
      g.lastSeen = { x: p.x, y: p.y };
      g.lostT = 0;
      g.awareness = 1;
    } else {
      g.lostT += dt;
    }

    if (g.isTarget) { flee(world, g, dt); return; }

    if (see > 0 && C.dist(g.x, g.y, p.x, p.y) < GRAB_RANGE && (g.grabCd || 0) <= 0) {
      world.grabPlayer(g);
      g.grabCd = 1.6;
      return;
    }

    if (g.lastSeen) {
      var sp = see > 0 ? 118 : 96;
      moveTo(world, g, g.lastSeen.x, g.lastSeen.y, dt, sp);
    }
    if (g.lostT > LOST_AFTER) {
      g.awareness = 0.6;
      g.investigate = g.lastSeen ? { x: g.lastSeen.x, y: g.lastSeen.y } : { x: g.x, y: g.y };
      setState(g, 'search');
      g.waitT = 5.5;
    }
  }

  function updateSearch(world, g, dt) {
    g.stateT += dt;
    g.waitT -= dt;
    if (!g.searchPoint || C.dist(g.x, g.y, g.searchPoint.x, g.searchPoint.y) < 12) {
      var a = Math.random() * C.TAU;
      var r = 40 + Math.random() * 100;
      g.searchPoint = { x: g.investigate.x + Math.cos(a) * r, y: g.investigate.y + Math.sin(a) * r };
      g.path = null;
    }
    if (g.waitT <= 0) {
      setState(g, 'return');
      g.awareness = 0.3;
      return;
    }
    moveTo(world, g, g.searchPoint.x, g.searchPoint.y, dt, g.baseSpeed * 1.15);
  }

  function updateReturn(world, g, dt) {
    g.stateT += dt;
    var wp = g.wps[0];
    if (!wp || g.wps.length < 2) { setState(g, 'patrol'); return; }
    if (moveTo(world, g, wp.x, wp.y, dt, g.baseSpeed * 1.1)) {
      setState(g, 'patrol');
      g.awareness = 0;
    }
    if (g.stateT > 16) setState(g, 'patrol');
  }

  function flee(world, g, dt) {
    g.fleeing = true;
    var p = world.player;
    var away = Math.atan2(g.y - p.y, g.x - p.x);
    var safe = g.wps[g.wps.length - 1];
    var tx, ty;
    if (C.dist(g.x, g.y, p.x, p.y) < 130) {
      tx = g.x + Math.cos(away) * 70;
      ty = g.y + Math.sin(away) * 70;
    } else {
      tx = safe.x; ty = safe.y;
    }
    moveTo(world, g, tx, ty, dt, 92);
  }

  function update(world, dt) {
    for (var i = 0; i < world.guards.length; i++) {
      var g = world.guards[i];
      if (g.dead) continue;
      g.stateT += dt;
      if (g.hitFlash > 0) g.hitFlash -= dt;

      updateSenses(world, g, dt);

      // A man being struck can still turn his head; that is the strike's risk.
      if (world.strike && world.strike.g === g) continue;

      if (g.state === 'patrol') updatePatrol(world, g, dt);
      else if (g.state === 'wait') updateWait(world, g, dt);
      else if (g.state === 'static') {
        if (g.facing != null) g.angle = g.facing + Math.sin(world.time * 0.7 + i) * 0.42;
      } else if (g.state === 'investigate') updateInvestigate(world, g, dt);
      else if (g.state === 'call') updateCall(world, g, dt);
      else if (g.state === 'alert') updateAlert(world, g, dt);
      else if (g.state === 'search') updateSearch(world, g, dt);
      else if (g.state === 'return') updateReturn(world, g, dt);
    }
  }

  VK.AI = {
    update: update,
    hearNoise: hearNoise,
    visibility: visibility,
    enterCall: enterCall,
    discoverBody: discoverBody
  };
})(window.VK = window.VK || {});
