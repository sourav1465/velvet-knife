/* VELVET KNIFE — entities.js
 * The player, the people, bodies, thrown things, smoke, particles and the
 * drawing of all of them. Guard behaviour lives in ai.js.
 */
(function (VK) {
  'use strict';
  var C = VK.Core;
  var S = VK.Sight;
  var T = VK.T;
  var Theme = VK.Theme;

  /* ------------------------------------------------------------ movement */

  function solidTile(level, tx, ty, crouch) {
    if (tx < 0 || ty < 0 || tx >= level.cols || ty >= level.rows) return true;
    var i = ty * level.cols + tx;
    var t = level.tiles[i];
    if (t === T.DOOR || t === T.LOCKED) return !level.open[i];
    if (t === T.VENT) return !crouch;
    if (t === T.HIDE || t === T.EXIT) return false;
    return S.blocksMove(level, tx, ty);
  }

  function circleClear(level, x, y, r, crouch) {
    var x0 = Math.floor((x - r) / level.TS), x1 = Math.floor((x + r) / level.TS);
    var y0 = Math.floor((y - r) / level.TS), y1 = Math.floor((y + r) / level.TS);
    for (var ty = y0; ty <= y1; ty++) {
      for (var tx = x0; tx <= x1; tx++) {
        if (!solidTile(level, tx, ty, crouch)) continue;
        var rx = tx * level.TS, ry = ty * level.TS;
        var nx = C.clamp(x, rx, rx + level.TS), ny = C.clamp(y, ry, ry + level.TS);
        if (C.dist2(x, y, nx, ny) < r * r) return false;
      }
    }
    return true;
  }

  /* Push a circle out of any solid tile it overlaps. Without this, a body
   * shoved into a doorway (or any nudge into geometry) leaves the player
   * wedged: every axis is blocked because the current position is already
   * inside the wall. */
  function resolveOverlap(level, e, crouch) {
    for (var pass = 0; pass < 3; pass++) {
      var x0 = Math.floor((e.x - e.radius) / level.TS), x1 = Math.floor((e.x + e.radius) / level.TS);
      var y0 = Math.floor((e.y - e.radius) / level.TS), y1 = Math.floor((e.y + e.radius) / level.TS);
      var fixed = false;
      for (var ty = y0; ty <= y1; ty++) {
        for (var tx = x0; tx <= x1; tx++) {
          if (!solidTile(level, tx, ty, crouch)) continue;
          var rx = tx * level.TS, ry = ty * level.TS;
          var nx = C.clamp(e.x, rx, rx + level.TS), ny = C.clamp(e.y, ry, ry + level.TS);
          var d = Math.hypot(e.x - nx, e.y - ny);
          if (d >= e.radius) continue;
          if (d < 0.001) {
            // Centre inside the tile: push toward the tile's nearest edge.
            var cx = rx + level.TS / 2, cy = ry + level.TS / 2;
            var ex = e.x - cx, ey = e.y - cy;
            if (Math.abs(ex) > Math.abs(ey)) e.x += (ex >= 0 ? 1 : -1) * (level.TS / 2 + e.radius);
            else e.y += (ey >= 0 ? 1 : -1) * (level.TS / 2 + e.radius);
          } else {
            var push = (e.radius - d) + 0.05;
            e.x += (e.x - nx) / d * push;
            e.y += (e.y - ny) / d * push;
          }
          fixed = true;
        }
      }
      if (!fixed) break;
    }
  }

  function slide(level, e, dx, dy, crouch) {
    var moved = false;
    if (dx && circleClear(level, e.x + dx, e.y, e.radius, crouch)) { e.x += dx; moved = true; }
    else {
      // Corner assist: sidestep 2 px along the axis you are already trying to
      // travel. Never nudge backwards: that is what makes a doorway spit the
      // player out the way he came.
      var sy = dy >= 0 ? 2 : -2;
      if (dx && (circleClear(level, e.x + dx, e.y + sy, e.radius, crouch) ||
        circleClear(level, e.x + dx, e.y - sy, e.radius, crouch))) {
        e.y += circleClear(level, e.x + dx, e.y + sy, e.radius, crouch) ? sy : -sy;
        e.x += dx;
        moved = true;
      } else e.vx = 0;
    }
    if (dy && circleClear(level, e.x, e.y + dy, e.radius, crouch)) { e.y += dy; moved = true; }
    else {
      var sx = dx >= 0 ? 2 : -2;
      if (dy && circleClear(level, e.x + sx, e.y + dy, e.radius, crouch)) {
        e.x += sx;
        e.y += dy;
        moved = true;
      } else e.vy = 0;
    }
    resolveOverlap(level, e, crouch);
    return moved;
  }

  /* --------------------------------------------------------------- player */

  function createPlayer(level) {
    return {
      x: level.playerStart.x, y: level.playerStart.y,
      vx: 0, vy: 0, radius: 8.5,
      angle: -Math.PI / 2,
      crouch: false, moving: false,
      speed: 0,
      hidden: false, inVent: false,
      exposure: 0, light: 0, noiseRadius: 0,
      alive: true, hurtT: 0,
      tools: { coins: 2 },
      cooldowns: { dash: 0, coin: 0 },
      dash: {
        active: false, t: 0, dur: 0.16, speed: 400,
        dirx: 0, diry: 0, coil: 0, maxCoil: 0.45, tapped: 0,
        preview: null
      },
      stepT: 0, bob: 0, sway: 0,
      drag: null, deadT: 0,
      bladeT: 0,
      catches: 0, staggerT: 0, locked: false,
      aimAngle: -Math.PI / 2
    };
  }

  function updatePlayer(world, dt) {
    var p = world.player;
    var level = world.level;
    var input = VK.Input;
    if (!p.alive) { p.deadT += dt; return; }

    if (p.staggerT > 0) p.staggerT -= dt;
    for (var c in p.cooldowns) if (p.cooldowns[c] > 0) p.cooldowns[c] -= dt;
    if (p.hurtT > 0) p.hurtT -= dt;
    if (p.bladeT > 0) p.bladeT -= dt;

    if (p.locked) {
      p.vx = p.vy = 0;
      p.moving = false;
      p.crouch = input.crouch() || p.inVent;
      p.exposure = p.hidden ? 0.02 : C.clamp01(p.light * (p.crouch ? 0.55 : 1));
      p.noiseRadius = 0;
      return;
    }

    var axis = input.axis();
    var len = Math.hypot(axis.x, axis.y);

    if (p.dash.active) {
      p.dash.t += dt;
      var k = C.clamp01(p.dash.t / p.dash.dur);
      var step = p.dash.speed * dt * (1 - 0.25 * k);
      slide(level, p, p.dash.dirx * step, p.dash.diry * step, false);
      p.moving = true;
      p.speed = p.dash.speed;
      p.noiseRadius = 0;
      p.exposure = C.clamp01(p.light * 1.12);
      if (p.dash.t >= p.dash.dur) {
        p.dash.active = false;
        p.dash.t = 0;
        p.cooldowns.dash = 0.9;
      }
      var tileD = S.tileAt(level, p.x, p.y);
      p.inVent = tileD === T.VENT;
      p.hidden = tileD === T.HIDE;
      p.bob += dt * 16;
      p.sway = 1;
      return;
    }

    p.crouch = input.crouch() || p.inVent;
    var speed = p.crouch ? 52 : 92;
    if (p.drag) speed *= 0.55;
    var targetVx = axis.x * speed, targetVy = axis.y * speed;
    p.vx = C.damp(p.vx, targetVx, 18, dt);
    p.vy = C.damp(p.vy, targetVy, 18, dt);
    if (Math.abs(p.vx) < 2) p.vx = 0;
    if (Math.abs(p.vy) < 2) p.vy = 0;

    var wasInVent = p.inVent;
    slide(level, p, p.vx * dt, p.vy * dt, p.crouch);
    p.speed = Math.hypot(p.vx, p.vy);
    p.moving = p.speed > 8;

    // Bodies are solid: no standing inside a man.
    for (var gi = 0; gi < world.guards.length; gi++) {
      var gg = world.guards[gi];
      if (gg.dead) continue;
      var sep = C.dist(p.x, p.y, gg.x, gg.y);
      if (sep > 0.001 && sep < 17) {
        var push = (17 - sep);
        p.x += (p.x - gg.x) / sep * push;
        p.y += (p.y - gg.y) / sep * push;
      }
    }

    var tile = S.tileAt(level, p.x, p.y);
    p.inVent = tile === T.VENT;
    p.hidden = tile === T.HIDE;
    if (p.inVent && !wasInVent) VK.Audio.sfx('vent');

    // The noise you make, drawn as a ring, so quiet is a visible choice.
    p.noiseRadius = p.moving ? (p.drag ? 160 : (p.crouch ? 34 : 108)) : 0;
    if (p.moving) {
      var stepLen = p.crouch ? 40 : 32;
      p.stepT += p.speed * dt;
      if (p.stepT > stepLen) {
        p.stepT = 0;
        VK.Audio.sfx(p.crouch ? 'stepCrouch' : 'stepSoft');
        if (p.noiseRadius > 0) world.hearNoise(p.x, p.y, p.noiseRadius, 'step');
      }
      p.bob += dt * (p.crouch ? 6 : 10);
      p.sway = C.damp(p.sway, p.crouch ? 0.35 : 0.8, 6, dt);
    } else {
      p.sway = C.damp(p.sway, 0, 4, dt);
      p.bob = C.damp(p.bob % C.TAU, 0, 3, dt);
    }

    p.light = p.hidden ? 0.02 : S.lightAt(level, p.x, p.y);
    var exposure = p.light;
    if (p.drag) exposure = Math.min(1, exposure + 0.14);
    if (p.crouch) exposure *= 0.55;
    if (p.moving) exposure *= 1.10;
    if (p.inVent) exposure *= 0.5;
    p.exposure = C.clamp01(exposure);

    if (p.drag) {
      var b = p.drag;
      var ang = Math.atan2(p.y - b.y, p.x - b.x);
      b.x = C.damp(b.x, p.x - Math.cos(ang) * 17, 12, dt);
      b.y = C.damp(b.y, p.y - Math.sin(ang) * 17, 12, dt);
      b.angle = p.angle;
    }

    var aim = world.aim;
    if (aim) {
      if (VK.Input.isTouch) {
        if (p.moving) p.aimAngle = Math.atan2(p.vy, p.vx);
      } else {
        p.aimAngle = Math.atan2(aim.y - p.y, aim.x - p.x);
        p.angle = p.aimAngle;
      }
      if (VK.Input.isTouch && p.moving) p.angle = p.aimAngle;
    }
  }

  /* One articulated person, seen from directly above. The head is pushed
     forward, the shoulders sit across the body, the arms swing opposite the
     legs, and a short gaze line leaves the face — so facing reads without the
     cone. Colours come in as a role, not per-entity noise. */
  function drawPerson(ctx, x, y, angle, o) {
    var phase = o.phase || 0;
    var swing = o.moving ? Math.sin(phase) * (o.running ? 3.4 : 2.2) : 0;
    var crouch = o.crouch ? 0.85 : 1;
    var r = 11 * crouch;

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);

    // Legs first, under the coat.
    ctx.fillStyle = '#14161C';
    ctx.beginPath();
    ctx.ellipse(-3 + swing, -3.6, 4.6, 3.1, 0, 0, C.TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(-3 - swing, 3.6, 4.6, 3.1, 0, 0, C.TAU);
    ctx.fill();

    // Coat tails, trailing behind the direction of travel.
    ctx.fillStyle = o.coatDark;
    ctx.beginPath();
    ctx.ellipse(-5, 0, 8.2, 7.4 * crouch, 0, 0, C.TAU);
    ctx.fill();

    // Torso.
    ctx.fillStyle = o.coat;
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 0.86, r * 0.72, 0, 0, C.TAU);
    ctx.fill();

    // The front edge of the shoulders catches the light: a bright arc on the
    // side the person is facing.
    ctx.strokeStyle = o.rim;
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 0.86, r * 0.72, 0, -1.1, 1.1);
    ctx.stroke();

    // Arms, swinging opposite the legs. In a struggle they come up around
    // the throat; in a grab they reach forward.
    ctx.fillStyle = o.coatDark;
    if (o.struggle) {
      ctx.beginPath(); ctx.ellipse(5, -5.4, 3.2, 2.6, -0.7, 0, C.TAU); ctx.fill();
      ctx.beginPath(); ctx.ellipse(5, 5.4, 3.2, 2.6, 0.7, 0, C.TAU); ctx.fill();
    } else if (o.grab) {
      ctx.beginPath(); ctx.ellipse(6 - swing * 0.3, -5.2, 3.4, 2.6, 0, 0, C.TAU); ctx.fill();
      ctx.beginPath(); ctx.ellipse(6 + swing * 0.3, 5.2, 3.4, 2.6, 0, 0, C.TAU); ctx.fill();
    } else {
      ctx.beginPath(); ctx.ellipse(1 - swing * 0.7, -7.6, 3.4, 2.6, 0, 0, C.TAU); ctx.fill();
      ctx.beginPath(); ctx.ellipse(1 + swing * 0.7, 7.6, 3.4, 2.6, 0, 0, C.TAU); ctx.fill();
    }
    ctx.fillStyle = o.skin;
    if (o.struggle) {
      ctx.beginPath(); ctx.arc(7.4, -4.2, 1.7, 0, C.TAU); ctx.fill();
      ctx.beginPath(); ctx.arc(7.4, 4.2, 1.7, 0, C.TAU); ctx.fill();
    } else if (o.grab) {
      ctx.beginPath(); ctx.arc(8.4, -4.6, 1.7, 0, C.TAU); ctx.fill();
      ctx.beginPath(); ctx.arc(8.4, 4.6, 1.7, 0, C.TAU); ctx.fill();
    } else {
      ctx.beginPath(); ctx.arc(3.4 - swing * 0.7, -8.1, 1.7, 0, C.TAU); ctx.fill();
      ctx.beginPath(); ctx.arc(3.4 + swing * 0.7, 8.1, 1.7, 0, C.TAU); ctx.fill();
    }

    // Head, pushed toward the facing direction.
    var hx = crouch < 1 ? 5 : 4.2;
    ctx.fillStyle = o.skin;
    ctx.beginPath();
    ctx.arc(hx, 0, 4.1, 0, C.TAU);
    ctx.fill();
    // Face wedge: the brightest mark on the figure.
    ctx.fillStyle = o.face;
    ctx.beginPath();
    ctx.moveTo(hx + 5.2, 0);
    ctx.lineTo(hx + 1.6, -2.6);
    ctx.lineTo(hx + 1.6, 2.6);
    ctx.closePath();
    ctx.fill();

    if (o.hat === 'fedora') {
      ctx.fillStyle = '#101218';
      ctx.beginPath();
      ctx.ellipse(hx - 0.6, 0, 4.9, 4.4, 0, 0, C.TAU);
      ctx.fill();
      ctx.fillStyle = '#1C1F27';
      ctx.beginPath();
      ctx.arc(hx - 1.2, 0, 3.1, 0, C.TAU);
      ctx.fill();
      ctx.strokeStyle = o.band;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.arc(hx - 1.2, 0, 3.1, -2.4, -0.8);
      ctx.stroke();
    } else if (o.hat === 'cap') {
      ctx.fillStyle = '#12151B';
      ctx.beginPath();
      ctx.arc(hx - 0.8, 0, 4.2, 0, C.TAU);
      ctx.fill();
      // Peak of the cap, over the face.
      ctx.fillStyle = '#0B0D12';
      ctx.beginPath();
      ctx.ellipse(hx + 2.4, 0, 2.6, 4.0, 0, 0, C.TAU);
      ctx.fill();
      ctx.strokeStyle = o.band;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.arc(hx - 0.8, 0, 3.4, 2.2, 4.0);
      ctx.stroke();
    } else {
      // Bare head: hair, not a cap.
      ctx.fillStyle = o.hair || '#241A14';
      ctx.beginPath();
      ctx.arc(hx - 1.3, 0, 3.9, 0, C.TAU);
      ctx.fill();
    }

    // A gaze tick on the floor plane, one pixel, so direction is unambiguous.
    ctx.strokeStyle = o.gaze;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(hx + 5.6, 0);
    ctx.lineTo(hx + 10.5, 0);
    ctx.stroke();

    if (o.scarf) {
      ctx.fillStyle = 'rgba(237,230,214,0.9)';
      ctx.beginPath();
      ctx.moveTo(-2, -2.2);
      ctx.quadraticCurveTo(-8, -1.2 + swing * 0.8, -12, -3.4 + swing);
      ctx.lineTo(-11.4, 0.2 + swing);
      ctx.quadraticCurveTo(-7, 0.8, -2, 1.4);
      ctx.closePath();
      ctx.fill();
    }

    if (o.pocket) {
      ctx.fillStyle = o.pocket;
      ctx.fillRect(1.4, -4.4, 2.6, 2.2);
    }
    if (o.armband) {
      ctx.fillStyle = '#43151D';
      ctx.fillRect(-0.6, 5.6, 4.2, 2.2);
    }
    if (o.lantern) {
      var lx = 2.6, ly = -8.2;
      ctx.fillStyle = 'rgba(255,205,140,0.95)';
      ctx.beginPath();
      ctx.arc(lx, ly, 2.1, 0, C.TAU);
      ctx.fill();
    }
    if (o.baton) {
      ctx.strokeStyle = 'rgba(20,22,28,0.9)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(2, 8);
      ctx.lineTo(7, 10.5);
      ctx.stroke();
    }
    if (o.glint) {
      ctx.strokeStyle = 'rgba(247,240,225,' + (0.55 + Math.sin(o.glint * 40) * 0.35) + ')';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(8, -8.6);
      ctx.lineTo(15, -11.2);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawPlayer(ctx, p, t) {
    if (!p.alive && p.deadT > 2.2) return;
    var r = p.crouch ? 10 : 11;

    // A close, warm rim keeps the player readable on a black floor without
    // lighting him up like a lamp.
    var rim = ctx.createRadialGradient(p.x, p.y, 2, p.x, p.y, 40);
    rim.addColorStop(0, 'rgba(237,230,214,0.14)');
    rim.addColorStop(1, 'rgba(237,230,214,0)');
    ctx.fillStyle = rim;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 40, 0, C.TAU);
    ctx.fill();

    ctx.save();
    ctx.globalAlpha = p.hidden ? 0.5 : 1;
    ctx.strokeStyle = 'rgba(237,230,214,0.30)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(p.x, p.y, r + 3, 0, C.TAU);
    ctx.stroke();
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.beginPath();
    ctx.ellipse(p.x + 2, p.y + 8, r * 1.25, 5, 0, 0, C.TAU);
    ctx.fill();

    if (!p.alive) {
      ctx.translate(p.x, p.y);
      ctx.rotate(p.angle);
      ctx.fillStyle = '#171A21';
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 1.7, 5.5, 0, 0, C.TAU);
      ctx.fill();
      ctx.fillStyle = '#A8977C';
      ctx.beginPath();
      ctx.arc(-r * 1.4, 0, 3.2, 0, C.TAU);
      ctx.fill();
      ctx.restore();
      return;
    }

    drawPerson(ctx, p.x, p.y + (p.moving ? Math.sin(p.bob) * 0.5 : 0), p.angle, {
      coat: '#232833', coatDark: '#171A21', skin: '#B9A88C', face: '#E4D7BE',
      hat: 'fedora', band: 'rgba(214,178,106,0.65)', rim: 'rgba(237,230,214,0.55)',
      gaze: 'rgba(237,230,214,0.22)', scarf: true,
      phase: p.bob, moving: p.moving, running: false, crouch: p.crouch,
      grab: p.locked, glint: p.bladeT > 0 ? p.bladeT : 0
    });

    if (p.hurtT > 0) {
      ctx.globalAlpha = Math.min(0.45, p.hurtT);
      ctx.fillStyle = '#9E2530';
      ctx.beginPath();
      ctx.arc(p.x, p.y, r * 1.3, 0, C.TAU);
      ctx.fill();
    }
    ctx.restore();

    if (p.drag) drawDragTether(ctx, p);
    if (p.hidden) {
      ctx.save();
      ctx.strokeStyle = 'rgba(143,163,131,0.4)';
      ctx.setLineDash([3, 4]);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r * 1.7, 0, C.TAU);
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawDragTether(ctx, p) {
    if (!p.drag) return;
    ctx.save();
    ctx.strokeStyle = 'rgba(183,173,154,0.35)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(p.drag.x, p.drag.y);
    ctx.stroke();
    ctx.restore();
  }

  /* ---------------------------------------------------------------- guards */

  function createGuard(def, index) {
    var g = {
      key: 'g' + index,
      type: def.type,
      name: def.name,
      x: def.path[0].x, y: def.path[0].y,
      radius: 10.5,
      speed: def.speed, baseSpeed: def.speed || 48,
      fov: def.fov, range: def.range,
      wps: def.path, wpi: def.path.length > 1 ? 1 : 0,
      angle: def.facing != null ? def.facing : 0,
      state: 'patrol', stateT: 0, waitT: 0,
      awareness: 0, seenT: 0, lostT: 0,
      lastSeen: null, investigate: null,
      path: null, pathI: 0,
      callT: 0, radioDone: false, stunT: 0,
      hitFlash: 0, anim: Math.random() * 10,
      dead: false, isTarget: def.type === 'target', elite: !!def.elite,
      fleeing: false, alertGlow: 0
    };
    if (def.facing != null) {
      g.angle = def.facing;
    } else if (def.path.length > 1) {
      g.angle = Math.atan2(def.path[1].y - g.y, def.path[1].x - g.x);
    }
    if (!def.speed) g.state = 'static';
    return g;
  }

  /* The cone is the threat, so it is drawn as an edge first and a wash
   * second: a hard 1 px boundary, a near-to-far falloff and a facing tick at
   * the boot. The far end is deliberately faint. */
  function drawCone(ctx, level, g, rgb, edgeAlpha) {
    if (g.dead || g.isTarget) return;
    var fov = g.fov, range = g.range;
    var pts = S.conePolygon(level, g.x, g.y, g.angle, fov, range, 40);
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (var i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.closePath();
    var grad = ctx.createRadialGradient(g.x, g.y, 6, g.x, g.y, range);
    grad.addColorStop(0, 'rgba(' + rgb + ',0.30)');
    grad.addColorStop(0.3, 'rgba(' + rgb + ',0.17)');
    grad.addColorStop(0.7, 'rgba(' + rgb + ',0.07)');
    grad.addColorStop(1, 'rgba(' + rgb + ',0.025)');
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.strokeStyle = 'rgba(' + rgb + ',' + (edgeAlpha == null ? 0.55 : edgeAlpha) + ')';
    ctx.lineWidth = 1.3;
    ctx.stroke();

    // Facing tick: the boot of the cone, so the man's head is unambiguous.
    var a = g.angle, r0 = g.radius + 3;
    ctx.beginPath();
    ctx.moveTo(g.x + Math.cos(a) * (r0 + 7), g.y + Math.sin(a) * (r0 + 7));
    ctx.lineTo(g.x + Math.cos(a + 2.5) * r0, g.y + Math.sin(a + 2.5) * r0);
    ctx.lineTo(g.x + Math.cos(a - 2.5) * r0, g.y + Math.sin(a - 2.5) * r0);
    ctx.closePath();
    ctx.fillStyle = 'rgba(' + rgb + ',0.55)';
    ctx.fill();
    ctx.restore();
  }

  function drawGuard(ctx, g, t, showMarks) {
    if (g.dead) return;
    var r = g.radius;
    var moving = g.state === 'patrol' || g.state === 'alert' || g.state === 'search' ||
      g.state === 'return' || g.state === 'investigate';

    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.beginPath();
    ctx.ellipse(g.x + 2, g.y + 8, r * 1.2, 5, 0, 0, C.TAU);
    ctx.fill();

    // Lantern pool at the guard's left hand.
    var lx = g.x + Math.cos(g.angle + 1.35) * 10;
    var ly = g.y + Math.sin(g.angle + 1.35) * 10;
    var lg = ctx.createRadialGradient(lx, ly, 0, lx, ly, 34);
    lg.addColorStop(0, 'rgba(255,196,120,0.24)');
    lg.addColorStop(1, 'rgba(255,196,120,0)');
    ctx.fillStyle = lg;
    ctx.beginPath();
    ctx.arc(lx, ly, 34, 0, C.TAU);
    ctx.fill();

    var phase = t * 9 + g.anim;
    if (g.isTarget) {
      drawPerson(ctx, g.x, g.y, g.angle, {
        coat: '#4A4232', coatDark: '#332C21', skin: '#C9B79A', face: '#EFE3C9',
        hat: null, hair: '#2A2119', pocket: '#5C1E29',
        rim: 'rgba(214,178,106,0.65)', gaze: 'rgba(237,230,214,0.28)',
        phase: phase, moving: moving && g.speed !== 0, running: false, crouch: false
      });
    } else {
      drawPerson(ctx, g.x, g.y, g.angle, {
        coat: g.type === 'responder' ? '#2A303C' : '#2A2F39',
        coatDark: '#1A1E26', skin: '#A8977C', face: '#D8C9AE',
        hat: 'cap', band: g.type === 'responder' ? 'rgba(158,37,48,0.8)' : 'rgba(127,147,168,0.5)',
        rim: 'rgba(160,178,198,0.5)', gaze: 'rgba(183,173,154,0.20)',
        lantern: true, baton: true, armband: g.type === 'responder', struggle: g.held,
        phase: phase, moving: moving, running: false, crouch: false
      });
    }

    if (g.hitFlash > 0) {
      ctx.globalAlpha = Math.min(0.55, g.hitFlash);
      ctx.fillStyle = '#9E2530';
      ctx.beginPath();
      ctx.arc(g.x, g.y, r * 1.25, 0, C.TAU);
      ctx.fill();
    }
    ctx.restore();

    // Awareness, drawn as a ring that visibly fills and drains.
    if (g.awareness > 0.02 && g.state !== 'alert' && g.state !== 'call') {
      ctx.save();
      ctx.strokeStyle = 'rgba(214,178,106,0.6)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(g.x, g.y, r + 7, -Math.PI / 2, -Math.PI / 2 + C.TAU * C.clamp01(g.awareness));
      ctx.stroke();
      ctx.restore();
    }

    // The call: a hard red ring and a clock, so the player knows what to cut.
    if (g.state === 'call') {
      ctx.save();
      ctx.strokeStyle = 'rgba(198,42,52,0.9)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(g.x, g.y, r + 7, -Math.PI / 2, -Math.PI / 2 + C.TAU);
      ctx.stroke();
      ctx.strokeStyle = '#D6B26A';
      ctx.beginPath();
      ctx.arc(g.x, g.y, r + 10, -Math.PI / 2, -Math.PI / 2 + C.TAU * C.clamp01((g.callT || 0) / 1.3));
      ctx.stroke();
      ctx.restore();
    }

    if (!showMarks) return;
    // State mark: ? for suspicion, ! for a call or the alarm.
    if (g.state === 'call' || g.state === 'alert') {
      drawMark(ctx, g, '!', '#9E2530');
    } else if (g.state === 'investigate' || (g.awareness > 0.28 && g.state !== 'alert')) {
      drawMark(ctx, g, '?', '#D6B26A');
    } else if (g.isTarget && g.fleeing) {
      drawMark(ctx, g, '\u2022', '#9E2530');
    }
  }

  function drawMark(ctx, g, glyph, color) {
    var y = g.y - 26;
    ctx.save();
    ctx.globalAlpha = 0.9;
    ctx.fillStyle = 'rgba(11,12,16,0.72)';
    ctx.beginPath();
    ctx.arc(g.x, y, 7, 0, C.TAU);
    ctx.fill();
    ctx.strokeStyle = C.rgba(color, 0.7);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(g.x, y, 7, 0, C.TAU);
    ctx.stroke();
    ctx.font = Theme.font('mono', 10, 500);
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(glyph, g.x, y + 0.5);
    ctx.restore();
  }

  /* ---------------------------------------------------------------- bodies */

  function createBody(x, y, angle, opts) {
    return {
      x: x, y: y, angle: angle || 0,
      isTarget: !!(opts && opts.isTarget),
      name: (opts && opts.name) || null,
      hidden: false, found: false, drag: false,
      discoveredBy: null, spill: 0
    };
  }

  function drawBody(ctx, b, t) {
    if (b.hidden) return;
    var r = 10;
    ctx.save();
    ctx.globalAlpha = b.found ? 1 : 0.95;
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.ellipse(b.x + 2, b.y + 4, r * 1.6, r * 0.7, b.angle, 0, C.TAU);
    ctx.fill();

    ctx.translate(b.x, b.y);
    ctx.rotate(b.angle);
    ctx.fillStyle = b.isTarget ? '#3A3428' : '#1B1E24';
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 1.55, r * 0.62, 0, 0, C.TAU);
    ctx.fill();
    ctx.fillStyle = b.isTarget ? '#C9B79A' : '#9A8A70';
    ctx.beginPath();
    ctx.arc(-r * 1.45, 0, r * 0.36, 0, C.TAU);
    ctx.fill();
    ctx.fillStyle = '#0F1115';
    ctx.beginPath();
    ctx.ellipse(-r * 1.45, 0, r * 0.5, r * 0.4, 0, 0, C.TAU);
    ctx.fill();
    // A dark stain, not a puddle.
    ctx.fillStyle = 'rgba(67,21,29,0.55)';
    ctx.beginPath();
    ctx.ellipse(-r * 0.4, r * 0.4, r * 0.9, r * 0.32, 0.3, 0, C.TAU);
    ctx.fill();
    ctx.restore();
  }

  /* --------------------------------------------------------------- things */

  function spawnParticles(world, x, y, n, opts) {
    opts = opts || {};
    for (var i = 0; i < n; i++) {
      var a = Math.random() * C.TAU;
      var s = (opts.speed || 40) * (0.3 + Math.random());
      world.particles.push({
        x: x, y: y,
        vx: Math.cos(a) * s, vy: Math.sin(a) * s,
        life: (opts.life || 0.5) * (0.6 + Math.random() * 0.6),
        maxLife: opts.life || 0.5,
        size: (opts.size || 2) * (0.5 + Math.random()),
        color: opts.color || '#D6B26A',
        drag: opts.drag == null ? 3 : opts.drag,
        gravity: opts.gravity || 0
      });
    }
    if (world.particles.length > 240) world.particles.splice(0, world.particles.length - 240);
  }

  function updateParticles(world, dt) {
    var ps = world.particles;
    for (var i = ps.length - 1; i >= 0; i--) {
      var p = ps[i];
      p.life -= dt;
      if (p.life <= 0) { ps.splice(i, 1); continue; }
      p.vx -= p.vx * p.drag * dt;
      p.vy -= p.vy * p.drag * dt;
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
  }

  function drawParticles(ctx, world) {
    var ps = world.particles;
    for (var i = 0; i < ps.length; i++) {
      var p = ps[i];
      var k = p.life / p.maxLife;
      ctx.globalAlpha = Math.max(0, k) * 0.8;
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }
    ctx.globalAlpha = 1;
  }

  function spawnPopup(world, text, x, y, color) {
    world.popups.push({ text: text, x: x, y: y, life: 1.4, max: 1.4, color: color || '#B7AD9A' });
    if (world.popups.length > 12) world.popups.shift();
  }

  function updatePopups(world, dt) {
    for (var i = world.popups.length - 1; i >= 0; i--) {
      var p = world.popups[i];
      p.life -= dt;
      p.y -= 14 * dt;
      if (p.life <= 0) world.popups.splice(i, 1);
    }
  }

  function drawPopups(ctx, world) {
    for (var i = 0; i < world.popups.length; i++) {
      var p = world.popups[i];
      var a = Math.min(1, p.life / p.max * 1.6);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.font = Theme.font('mono', 11, 500);
      ctx.textAlign = 'center';
      ctx.fillStyle = p.color;
      ctx.fillText(p.text, p.x, p.y);
      ctx.restore();
    }
  }

  function createCoin(x, y, tx, ty) {
    var d = C.dist(x, y, tx, ty);
    var speed = 520;
    var t = Math.min(d / speed, 0.55);
    return {
      x: x, y: y, z: 10, t: 0, dur: Math.max(0.18, t),
      tx: tx, ty: ty, sx: x, sy: y
    };
  }

  function updateCoins(world, dt) {
    for (var i = world.coins.length - 1; i >= 0; i--) {
      var c = world.coins[i];
      c.t += dt;
      var k = Math.min(1, c.t / c.dur);
      c.x = C.lerp(c.sx, c.tx, k);
      c.y = C.lerp(c.sy, c.ty, k);
      c.z = Math.sin(k * Math.PI) * 16;
      if (k >= 1) {
        world.coins.splice(i, 1);
        VK.Audio.sfx('glass');
        spawnParticles(world, c.x, c.y, 8, { color: '#E8E0CF', speed: 70, size: 1.6, life: 0.35 });
        world.hearNoise(c.x, c.y, 300, 'glass', true);
      }
    }
  }

  function drawCoins(ctx, world) {
    for (var i = 0; i < world.coins.length; i++) {
      var c = world.coins[i];
      ctx.save();
      ctx.globalAlpha = 0.35;
      ctx.fillStyle = '#000';
      ctx.beginPath();
      ctx.ellipse(c.x, c.y, 3, 1.4, 0, 0, C.TAU);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#D6B26A';
      ctx.beginPath();
      ctx.arc(c.x, c.y - c.z, 2.4, 0, C.TAU);
      ctx.fill();
      ctx.strokeStyle = 'rgba(214,178,106,0.4)';
      ctx.beginPath();
      ctx.arc(c.x, c.y - c.z, 5.5, 0, C.TAU);
      ctx.stroke();
      ctx.restore();
    }
  }

  function createBullet(x, y, angle, fromPlayer) {
    var speed = fromPlayer ? 1200 : 900;
    return {
      x: x + Math.cos(angle) * 10, y: y + Math.sin(angle) * 10,
      vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
      life: 0.6, fromPlayer: !!fromPlayer, angle: angle
    };
  }

  function segmentDistance(px, py, ax, ay, bx, by) {
    var vx = bx - ax, vy = by - ay;
    var len2 = vx * vx + vy * vy;
    var t = len2 ? C.clamp(((px - ax) * vx + (py - ay) * vy) / len2, 0, 1) : 0;
    return C.dist(px, py, ax + vx * t, ay + vy * t);
  }

  function updateBullets(world, dt) {
    var bs = world.bullets;
    for (var i = bs.length - 1; i >= 0; i--) {
      var b = bs[i];
      var px = b.x, py = b.y;
      b.life -= dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;

      // Swept hit test: a round at this speed can cross a body between frames.
      if (b.fromPlayer) {
        var hit = null;
        for (var j = 0; j < world.guards.length; j++) {
          var g = world.guards[j];
          if (g.dead) continue;
          if (segmentDistance(g.x, g.y, px, py, b.x, b.y) < 13) { hit = g; break; }
        }
        if (hit) { world.killGuard(hit, b.angle, 'shot'); bs.splice(i, 1); continue; }
      } else if (world.player.alive && segmentDistance(world.player.x, world.player.y, px, py, b.x, b.y) < 12) {
        world.hurtPlayer(34, b.angle, b.owner);
        bs.splice(i, 1);
        continue;
      }

      if (b.life <= 0 || S.tileAt(world.level, b.x, b.y) === T.WALL || S.blocksMove(world.level, Math.floor(b.x / 32), Math.floor(b.y / 32))) {
        spawnParticles(world, b.x, b.y, 3, { color: '#B7AD9A', speed: 30, size: 1.4, life: 0.25 });
        bs.splice(i, 1);
      }
    }
  }

  function drawBullets(ctx, world) {
    for (var i = 0; i < world.bullets.length; i++) {
      var b = world.bullets[i];
      ctx.save();
      ctx.strokeStyle = b.fromPlayer ? 'rgba(237,230,214,0.85)' : 'rgba(255,170,130,0.8)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(b.x, b.y);
      ctx.lineTo(b.x - Math.cos(b.angle) * 12, b.y - Math.sin(b.angle) * 12);
      ctx.stroke();
      ctx.restore();
    }
  }

  function createSmoke(x, y) {
    return { x: x, y: y, radius: 14, target: 108, life: 8, maxLife: 8, t: 0 };
  }

  function updateSmoke(world, dt) {
    for (var i = world.smokes.length - 1; i >= 0; i--) {
      var s = world.smokes[i];
      s.t += dt;
      s.life -= dt;
      s.radius = C.damp(s.radius, s.life < 1.5 ? 0 : s.target, 3, dt);
      if (s.life <= 0) world.smokes.splice(i, 1);
    }
  }

  function drawSmoke(ctx, world) {
    for (var i = 0; i < world.smokes.length; i++) {
      var s = world.smokes[i];
      var a = C.clamp01(s.life / 1.6) * 0.7;
      for (var k = 0; k < 7; k++) {
        var ang = k / 7 * C.TAU + s.t * 0.4;
        var rad = s.radius * (0.55 + (k % 3) * 0.16);
        var gx = s.x + Math.cos(ang) * s.radius * 0.25;
        var gy = s.y + Math.sin(ang) * s.radius * 0.25;
        var g = ctx.createRadialGradient(gx, gy, 0, gx, gy, rad);
        g.addColorStop(0, 'rgba(120,124,132,' + (a * 0.16) + ')');
        g.addColorStop(1, 'rgba(120,124,132,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(gx, gy, rad, 0, C.TAU);
        ctx.fill();
      }
    }
  }

  VK.Ent = {
    createPlayer: createPlayer,
    updatePlayer: updatePlayer,
    drawPlayer: drawPlayer,
    createGuard: createGuard,
    drawGuard: drawGuard,
    drawCone: drawCone,
    createBody: createBody,
    drawBody: drawBody,
    spawnParticles: spawnParticles,
    updateParticles: updateParticles,
    drawParticles: drawParticles,
    spawnPopup: spawnPopup,
    updatePopups: updatePopups,
    drawPopups: drawPopups,
    createCoin: createCoin,
    updateCoins: updateCoins,
    drawCoins: drawCoins,
    createBullet: createBullet,
    updateBullets: updateBullets,
    drawBullets: drawBullets,
    createSmoke: createSmoke,
    updateSmoke: updateSmoke,
    drawSmoke: drawSmoke,
    circleClear: circleClear,
    slide: slide
  };
})(window.VK = window.VK || {});
