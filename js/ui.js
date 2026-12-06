/* VELVET KNIFE — ui.js
 * Every screen and the HUD, drawn from the art sheet in
 * Docs/00-art-direction.md. Each draw registers its hit regions so the game
 * can drive menus by pointer or keyboard without duplicating layout.
 *
 * v2 flow: the title carries the ledger; a job opens straight from it; the
 * end card is two lines and continues to the next job; death is one key.
 */
(function (VK) {
  'use strict';
  var C = VK.Core;
  var E = VK.Engine;
  var Theme = VK.Theme;
  var Levels = VK.Levels;
  var Save = VK.Save;
  var T = VK.T;

  var c = Theme.c;

  var UI = {
    hits: [],
    hover: -1
  };

  UI.reset = function () {
    UI.hits.length = 0;
  };

  function hit(id, x, y, w, h, opts) {
    var o = { id: id, x: x, y: y, w: w, h: h, disabled: !!(opts && opts.disabled) };
    if (opts && opts.slider) { o.slider = true; o.key = opts.key; }
    if (opts && opts.meta) o.meta = opts.meta;
    UI.hits.push(o);
    return UI.hits.length - 1;
  }

  function stateOf(i, focus) {
    if (UI.hover === i) return 'hover';
    if (focus === i) return 'focus';
    return '';
  }

  function pad(W) { return C.clamp(Math.round(W * 0.07), 24, 96); }

  function button(ctx, x, y, w, label, i, focus, opts) {
    opts = opts || {};
    var h = opts.h || 46;
    var st = stateOf(i, focus);
    var disabled = opts.disabled;
    ctx.save();
    ctx.fillStyle = st === 'hover' && !disabled ? c.slate : (opts.primary && !disabled ? C.rgba(c.gold, 0.08) : 'transparent');
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = disabled ? C.rgba(c.wire, 0.8) : (st ? c.gold : C.rgba(c.brass, 0.5));
    ctx.lineWidth = 1;
    ctx.strokeRect(Math.round(x) + 0.5, Math.round(y) + 0.5, Math.round(w) - 1, h - 1);
    if (st) {
      ctx.fillStyle = c.gold;
      ctx.fillRect(x, y, 2, h);
    }
    ctx.font = Theme.font('ui', opts.size || 12, 600);
    try { ctx.letterSpacing = '1.8px'; } catch (e) { /* fall back */ }
    ctx.fillStyle = disabled ? c.ash : (st ? c.gold : c.ivory);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(label.toUpperCase(), x + 18, y + h / 2 + 0.5);
    ctx.restore();
  }

  function menuRow(ctx, x, y, w, label, meta, i, focus, opts) {
    opts = opts || {};
    var h = opts.h || 52;
    var st = stateOf(i, focus);
    ctx.save();
    if (st === 'hover' && !opts.disabled) ctx.fillStyle = c.slate;
    else if (st) ctx.fillStyle = C.rgba(c.gold, 0.06);
    else ctx.fillStyle = 'transparent';
    ctx.fillRect(x, y, w, h);
    if (st) {
      ctx.fillStyle = opts.disabled ? c.ash : c.gold;
      ctx.fillRect(x, y, 2, h);
    }
    ctx.strokeStyle = C.rgba(c.wire, 0.9);
    ctx.beginPath();
    ctx.moveTo(x, Math.round(y + h) + 0.5);
    ctx.lineTo(x + w, Math.round(y + h) + 0.5);
    ctx.stroke();
    ctx.font = Theme.font('ui', opts.size || 15, 400);
    ctx.fillStyle = opts.disabled ? c.ash : (st ? c.ivory : c.parchment);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x + 20, y + h / 2 + 1);
    if (meta) {
      ctx.font = Theme.font('mono', 11, 500);
      ctx.fillStyle = opts.disabled ? c.ash : (st ? c.gold : c.ash);
      ctx.textAlign = 'right';
      ctx.fillText(meta, x + w - 18, y + h / 2 + 1);
    }
    ctx.restore();
  }

  function wrap(ctx, text, x, y, width, opts) {
    opts = opts || {};
    var lines = E.wrap(text, width, opts.size || 15, { font: Theme.family.ui, weight: opts.weight || 400 });
    var lh = opts.lh || (opts.size || 15) * 1.55;
    for (var i = 0; i < lines.length; i++) {
      Theme.text(ctx, lines[i], x, y + i * lh, opts);
    }
    return y + lines.length * lh;
  }

  function roman(n) {
    return ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'][n] || String(n + 1);
  }

  function drawStillLife(ctx, W, H, t) {
    var x0 = W * 0.42;
    ctx.save();
    // Desk wood, from a high angle.
    var g = ctx.createLinearGradient(x0, 0, W, H);
    g.addColorStop(0, '#1A120D');
    g.addColorStop(0.55, '#241812');
    g.addColorStop(1, '#150E0A');
    ctx.fillStyle = g;
    ctx.fillRect(x0, 0, W - x0, H);
    ctx.globalAlpha = 0.35;
    ctx.strokeStyle = '#3A2A1D';
    ctx.lineWidth = 1;
    for (var i = 0; i < 9; i++) {
      ctx.beginPath();
      var yy = H * 0.08 + i * H * 0.11;
      ctx.moveTo(x0, yy);
      ctx.bezierCurveTo(W * 0.6, yy - 22, W * 0.82, yy + 26, W, yy - 8);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // Lamp pool: the one warm source on the table.
    var lx = W * 0.72, ly = H * 0.38;
    var lg = ctx.createRadialGradient(lx, ly, 10, lx, ly, Math.min(W, H) * 0.46);
    lg.addColorStop(0, 'rgba(255,196,120,0.30)');
    lg.addColorStop(0.42, 'rgba(255,182,100,0.10)');
    lg.addColorStop(1, 'rgba(255,182,100,0)');
    ctx.fillStyle = lg;
    ctx.beginPath();
    ctx.arc(lx, ly, Math.min(W, H) * 0.46, 0, C.TAU);
    ctx.fill();

    // Table lamp: a broad fabric shade seen from above, a brass finial.
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.beginPath();
    ctx.ellipse(lx + 8, ly + 14, 46, 18, 0, 0, C.TAU);
    ctx.fill();
    var shade = ctx.createRadialGradient(lx - 8, ly - 8, 4, lx, ly, 44);
    shade.addColorStop(0, '#FFE2B4');
    shade.addColorStop(0.55, '#D9B27A');
    shade.addColorStop(1, '#7A5A32');
    ctx.fillStyle = shade;
    ctx.beginPath();
    ctx.ellipse(lx, ly, 42, 34, 0, 0, C.TAU);
    ctx.fill();
    ctx.strokeStyle = 'rgba(60,42,22,0.7)';
    ctx.lineWidth = 1;
    for (var f = 0; f < 12; f++) {
      var fa = (f / 12) * C.TAU;
      ctx.beginPath();
      ctx.moveTo(lx + Math.cos(fa) * 13, ly + Math.sin(fa) * 11);
      ctx.lineTo(lx + Math.cos(fa) * 41, ly + Math.sin(fa) * 33);
      ctx.stroke();
    }
    ctx.fillStyle = '#A98442';
    ctx.beginPath();
    ctx.arc(lx, ly, 11, 0, C.TAU);
    ctx.fill();
    ctx.fillStyle = '#2A2119';
    ctx.beginPath();
    ctx.arc(lx, ly, 5, 0, C.TAU);
    ctx.fill();

    // Papers, slightly askew.
    ctx.save();
    ctx.translate(W * 0.52, H * 0.6);
    ctx.rotate(-0.16);
    ctx.fillStyle = '#C9BFA8';
    ctx.fillRect(0, 0, Math.min(180, W * 0.16), Math.min(120, H * 0.16));
    ctx.fillStyle = 'rgba(90,80,64,0.35)';
    for (var p = 0; p < 5; p++) ctx.fillRect(14, 20 + p * 14, Math.min(120, W * 0.1) * (p === 4 ? 0.5 : 1), 1);
    ctx.restore();

    // The knife: blade, ferrule, ebony handle. The title object.
    ctx.save();
    ctx.translate(W * 0.66, H * 0.66);
    ctx.rotate(-0.52);
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillRect(-96, 6, 176, 7);
    var blade = ctx.createLinearGradient(-92, 0, 34, 0);
    blade.addColorStop(0, '#8C97A6');
    blade.addColorStop(0.45, '#DDE3EA');
    blade.addColorStop(0.62, '#9AA5B2');
    blade.addColorStop(1, '#E9E2D0');
    ctx.fillStyle = blade;
    ctx.beginPath();
    ctx.moveTo(-92, -3);
    ctx.quadraticCurveTo(10, -13, 36, 0);
    ctx.quadraticCurveTo(8, 9, -92, 5);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#A98442';
    ctx.fillRect(36, -5, 7, 10);
    ctx.fillStyle = '#15110D';
    ctx.fillRect(43, -4, 42, 8);
    ctx.fillStyle = 'rgba(233,226,208,0.18)';
    ctx.fillRect(44, -3, 40, 1);
    ctx.restore();

    // An ashtray and a cigarette; the smoke above has a source.
    ctx.save();
    ctx.translate(W * 0.8, H * 0.28);
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    ctx.beginPath(); ctx.ellipse(2, 4, 15, 6, 0, 0, C.TAU); ctx.fill();
    ctx.fillStyle = '#3A3D46';
    ctx.beginPath(); ctx.ellipse(0, 0, 13, 5.5, 0, 0, C.TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(214,178,106,0.5)';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.ellipse(0, 0, 10, 4, 0, 0, C.TAU); ctx.stroke();
    ctx.fillStyle = '#D8CDB8';
    ctx.fillRect(2, -3, 14, 2);
    ctx.fillStyle = 'rgba(255,140,90,0.95)';
    ctx.beginPath(); ctx.arc(16, -2, 1.6, 0, C.TAU); ctx.fill();
    ctx.restore();

    // A glass, drained.
    ctx.save();
    ctx.translate(W * 0.58, H * 0.33);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.ellipse(0, 10, 20, 7, 0, 0, C.TAU);
    ctx.fill();
    ctx.strokeStyle = 'rgba(214,178,106,0.4)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(0, 0, 16, 0, C.TAU);
    ctx.stroke();
    ctx.fillStyle = 'rgba(67,21,29,0.55)';
    ctx.beginPath();
    ctx.arc(0, 0, 13, 0, C.TAU);
    ctx.fill();
    ctx.strokeStyle = 'rgba(233,226,208,0.16)';
    ctx.beginPath();
    ctx.arc(-3, -3, 9, 3.2, 5.2);
    ctx.stroke();
    ctx.restore();

    // Cigarette smoke, drifting.
    ctx.globalAlpha = 0.16;
    ctx.strokeStyle = '#CFC6B2';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (var s = 0; s < 60; s++) {
      var yy2 = H * 0.28 - s * 2.6;
      var xx = W * 0.8 + Math.sin(t * 0.5 + s * 0.12) * (8 + s * 0.5);
      if (s === 0) ctx.moveTo(xx, yy2); else ctx.lineTo(xx, yy2);
    }
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.restore();
  }


  /* ---------------------------------------------------------------- title */

  UI.drawTitle = function (ctx, W, H, t, save, focus, hard) {
    var m = pad(W);
    var compact = W < 900 || H < 560;
    ctx.fillStyle = c.ink;
    ctx.fillRect(0, 0, W, H);

    if (!compact && W > 760) {
      drawStillLife(ctx, W, H, t);
      var scrim = ctx.createLinearGradient(0, 0, W * 0.78, 0);
      scrim.addColorStop(0, 'rgba(11,12,16,1)');
      scrim.addColorStop(0.55, 'rgba(11,12,16,0.95)');
      scrim.addColorStop(1, 'rgba(11,12,16,0)');
      ctx.fillStyle = scrim;
      ctx.fillRect(0, 0, W, H);
    } else {
      ctx.fillStyle = '#14100D';
      ctx.fillRect(0, 0, W, H);
      var warm = ctx.createRadialGradient(W * 0.78, H * 0.22, 10, W * 0.78, H * 0.22, H * 0.7);
      warm.addColorStop(0, 'rgba(255,190,110,0.14)');
      warm.addColorStop(1, 'rgba(255,190,110,0)');
      ctx.fillStyle = warm;
      ctx.fillRect(0, 0, W, H);
    }

    var titleSize = compact ? C.clamp(W * 0.055, 28, 46) : C.clamp(Math.min(W * 0.07, H * 0.13), 40, 78);
    var baseY = compact ? H * 0.3 : H * 0.42;

    Theme.label(ctx, 'A quiet profession', m, baseY - titleSize * 1.35, { color: c.brass, spacing: 3 });
    Theme.title(ctx, 'VELVET', m - 2, baseY - titleSize * 0.5, titleSize, { color: c.ivory, spacing: -1 });
    Theme.title(ctx, 'KNIFE', m - 2, baseY + titleSize * 0.42, titleSize, { color: c.ivory, spacing: -1 });
    Theme.rule(ctx, m, baseY + titleSize * 0.66, 64, { color: C.rgba(c.gold, 0.75) });
    if (!compact) {
      Theme.text(ctx, 'Seven houses. One knife.', m, baseY + titleSize * 0.66 + 28, {
        face: 'display', size: 18, italic: true, color: c.parchment
      });
    }

    var next = 0;
    for (var n = 0; n < Levels.count; n++) { if (!save.result(n)) { next = n; break; } }
    Theme.text(ctx, Levels.meta(next).name, m, baseY + titleSize * 0.66 + (compact ? 22 : 54), {
      size: compact ? 11 : 12, color: c.ash
    });

    var bw = Math.min(compact ? 230 : 300, W - m * 2 - 40);
    var bh = compact ? 38 : 44;
    var gap = compact ? 6 : 8;
    var by = compact ? H - m - bh - (save.data.hardUnlocked ? 3 : 2) * (bh + gap) : H * 0.6;
    var bi = hit('title:begin', m, by, bw, bh);
    button(ctx, m, by, bw, 'Begin job ' + roman(next), bi, focus, { primary: true, h: bh, size: compact ? 11 : 12 });
    var si = hit('title:settings', m, by + (bh + gap), bw, bh);
    button(ctx, m, by + (bh + gap), bw, 'Settings', si, focus, { h: bh, size: compact ? 11 : 12 });
    var hi = hit('title:help', m, by + 2 * (bh + gap), bw, bh);
    button(ctx, m, by + 2 * (bh + gap), bw, 'How to play', hi, focus, { h: bh, size: compact ? 11 : 12 });
    if (save.data.hardUnlocked) {
      var di = hit('title:hard', m, by + 3 * (bh + gap), bw, bh);
      button(ctx, m, by + 3 * (bh + gap), bw, hard ? 'Hard: on' : 'Hard: off', di, focus, { h: bh, size: compact ? 11 : 12 });
    }

    // The ledger lives on the title now.
    var lx = compact ? W * 0.53 : W * 0.63;
    var lw = W - m - lx;
    var rowH = compact ? C.clamp((H - m * 2 - 46) / 7, 26, 38) : 44;
    // A quiet plate so the ledger reads over the still life.
    ctx.fillStyle = 'rgba(11,12,16,0.76)';
    ctx.fillRect(lx - 16, m - 8, lw + 26, rowH * 7 + (compact ? 44 : 54));
    ctx.fillStyle = C.rgba(c.brass, 0.35);
    ctx.fillRect(lx - 16, m - 8, 1, rowH * 7 + (compact ? 44 : 54));
    Theme.label(ctx, 'The ledger', lx, m + 8, { color: c.brass, spacing: 2.4, size: compact ? 9 : 11 });
    var ly = m + (compact ? 22 : 30);
    Theme.rule(ctx, lx, ly, lw, { color: C.rgba(c.wire, 0.9) });
    ly += compact ? 4 : 8;

    for (var i = 0; i < Levels.count; i++) {
      var meta = Levels.meta(i);
      var unlocked = save.isUnlocked(i);
      var result = save.result(i);
      var idx = hit('title:job:' + i, lx, ly, lw, rowH, { disabled: !unlocked });
      var hot = stateOf(idx, focus);
      ctx.save();
      if (hot === 'hover' && unlocked) ctx.fillStyle = c.slate;
      else if (hot && unlocked) ctx.fillStyle = C.rgba(c.gold, 0.06);
      ctx.fillRect(lx, ly, lw, rowH);
      if (hot && unlocked) { ctx.fillStyle = c.gold; ctx.fillRect(lx, ly, 2, rowH); }
      ctx.strokeStyle = C.rgba(c.wire, 0.7);
      ctx.beginPath();
      ctx.moveTo(lx, ly + rowH - 0.5);
      ctx.lineTo(lx + lw, ly + rowH - 0.5);
      ctx.stroke();

      ctx.font = Theme.font('mono', compact ? 9 : 10.5, 500);
      ctx.fillStyle = unlocked ? c.ash : C.rgba(c.ash, 0.55);
      ctx.fillText(roman(i), lx + 10, ly + rowH / 2 + 3);

      ctx.font = Theme.font('display', compact ? 12.5 : 16, 700);
      ctx.fillStyle = unlocked ? c.ivory : C.rgba(c.ash, 0.55);
      ctx.fillText(meta.name, lx + (compact ? 30 : 42), ly + rowH / 2 + 4);

      if (result) {
        ctx.textAlign = 'right';
        ctx.font = Theme.font('mono', compact ? 8.5 : 10, 500);
        ctx.fillStyle = Theme.rankColor(result.rank);
        ctx.fillText(result.rank.toUpperCase(), lx + lw - 10, ly + rowH / 2 - 1);
        ctx.fillStyle = c.ash;
        ctx.fillText(C.formatTime(result.time), lx + lw - 10, ly + rowH / 2 + 11);
        ctx.textAlign = 'left';
      } else if (!unlocked) {
        ctx.textAlign = 'right';
        ctx.font = Theme.font('mono', compact ? 8 : 9.5, 500);
        ctx.fillStyle = C.rgba(c.ash, 0.55);
        ctx.fillText('SEALED', lx + lw - 10, ly + rowH / 2 + 3);
        ctx.textAlign = 'left';
      }
      ctx.restore();
      ly += rowH;
    }

    if (!compact) {
      Theme.label(ctx, 'Paris, November 1927', W - m, H - 28, { color: c.ash, align: 'right' });
    }
    E.vignette(0.9);
  };

  /* ----------------------------------------------------------------- pause */

  UI.drawPause = function (ctx, W, H, t, focus) {
    ctx.fillStyle = 'rgba(11,12,16,0.8)';
    ctx.fillRect(0, 0, W, H);
    var pw = Math.min(420, W - 48);
    var ph = Math.min(340, H - 32);
    var px = (W - pw) / 2;
    var py = (H - ph) / 2;
    Theme.panel(ctx, px, py, pw, ph);
    Theme.label(ctx, 'Intermission', px + 32, py + 42, { color: c.brass });
    Theme.title(ctx, 'Held', px + 28, py + 84, 32, { color: c.ivory });
    Theme.rule(ctx, px + 32, py + 100, pw - 64, { color: c.wire });

    var items = [
      ['pause:resume', 'Back to the floor'],
      ['pause:restart', 'Start the job over'],
      ['pause:settings', 'Settings'],
      ['pause:quit', 'Abandon the job']
    ];
    var y = py + 116;
    var rowH = Math.min(44, (ph - 150) / 4);
    for (var i = 0; i < items.length; i++) {
      var idx = hit(items[i][0], px + 32, y, pw - 64, rowH);
      menuRow(ctx, px + 32, y, pw - 64, items[i][1], '', idx, focus, { h: rowH, size: 14 });
      y += rowH;
    }
    Theme.text(ctx, 'Esc returns to the house.', px + 32, py + ph - 22, { size: 11, color: c.ash });
  };

  /* ------------------------------------------------------------------ dead */

  UI.drawDead = function (ctx, W, H, t, world, reason) {
    var a = C.clamp01(t / 0.22);
    ctx.fillStyle = 'rgba(11,12,16,' + (0.84 * a) + ')';
    ctx.fillRect(0, 0, W, H);
    var m = pad(W);
    var y = H * 0.4;

    Theme.label(ctx, 'The job is over', m, y - 64, { color: C.rgba(c.blood, 0.95), spacing: 3, size: 10 });
    Theme.title(ctx, 'CAUGHT', m - 4, y + 10, C.clamp(W * 0.08, 40, 76), { color: c.ivory });
    Theme.rule(ctx, m, y + 24, Math.min(420, W - m * 2), { color: C.rgba(c.blood, 0.55) });
    Theme.text(ctx, reason || 'The house had you.', m, y + 56, { size: 15, color: c.parchment });

    if (world) {
      Theme.text(ctx, 'Time ' + C.formatTime(world.elapsed) + '   ·   Seen ' + world.stats.detections, m, y + 82, {
        face: 'mono', size: 11, color: c.ash
      });
    }

    if (t > 0.2) {
      var pulse = 0.65 + Math.sin(t * 4) * 0.25;
      Theme.label(ctx, VK.Input.isTouch ? 'Tap — try again' : 'R — try again', m, H - m - 20, {
        color: C.rgba(c.gold, pulse), size: 12, spacing: 2.4
      });
    }
    E.vignette(1);
  };

  /* ------------------------------------------------------------------ done */

  UI.drawDone = function (ctx, W, H, t, result, levelIndex) {
    if (!result) return;
    var a = C.clamp01(t / 0.3);
    ctx.fillStyle = 'rgba(11,12,16,' + (0.84 * a) + ')';
    ctx.fillRect(0, 0, W, H);
    var m = pad(W);
    var y = H * 0.36;
    var rankColor = Theme.rankColor(result.rank);

    Theme.label(ctx, result.hard ? 'Closed on hard' : 'Job closed', m, y - 52, { color: c.brass, spacing: 3 });
    Theme.title(ctx, result.rank.toUpperCase(), m - 4, y + 16, C.clamp(W * 0.09, 42, 86), { color: rankColor });
    Theme.text(ctx, C.formatTime(result.time), W - m, y + 12, {
      face: 'mono', size: C.clamp(W * 0.028, 18, 30), color: c.ivory, align: 'right'
    });
    Theme.label(ctx, 'Time', W - m, y + 30, { color: c.ash, align: 'right', size: 9 });
    Theme.rule(ctx, m, y + 40, W - m * 2, { color: C.rgba(c.brass, 0.45) });

    Theme.text(ctx, result.cost, m, y + 74, { size: 16, color: c.parchment });
    if (result.newBest) {
      Theme.label(ctx, 'Best in the ledger', m, y + 96, { color: c.gold, size: 10 });
    }

    if (t > 0.4) {
      var last = levelIndex + 1 >= Levels.count;
      Theme.label(ctx, VK.Input.isTouch ? 'Tap — ' + (last ? 'the ledger' : 'next job') :
        'Enter — ' + (last ? 'the ledger' : 'next job'), m, H - m - 18, {
        color: C.rgba(c.gold, 0.85), size: 11, spacing: 2
      });
    }
    E.vignette(0.9);
  };

  UI.drawSettings = function (ctx, W, H, t, save, focus) {
    var compact = H < 560;
    var m = compact ? 24 : pad(W);
    ctx.fillStyle = c.ink;
    ctx.fillRect(0, 0, W, H);
    Theme.label(ctx, 'Settings', m, m + 10, { color: c.brass, spacing: 3 });
    Theme.title(ctx, 'The house rules', m, m + 60, compact ? 28 : 34, { color: c.ivory });
    Theme.rule(ctx, m, m + 86, Math.min(620, W - m * 2), { color: c.wire });

    var s = save.settings();
    var vols = [['master', 'Master'], ['music', 'Music'], ['sfx', 'Effects']];
    var toggles = [
      ['shake', 'Screen shake'],
      ['reducedMotion', 'Reduced motion'],
      ['contrast', 'High contrast'],
      ['subtitles', 'Sound captions']
    ];

    if (compact) {
      var rowH = 42;
      var colW = (W - m * 2 - 24) / 2;
      var y = m + 122;
      Theme.label(ctx, 'Volume', m, y - 18, { color: c.ash, size: 10 });
      for (var i = 0; i < vols.length; i++) {
        var idx = hit('settings:vol:' + vols[i][0], m, y, colW, rowH, { slider: true, key: vols[i][0] });
        drawSlider(ctx, m, y, colW, vols[i][1], s[vols[i][0]], idx, focus);
        y += rowH;
      }
      var x2 = m + colW + 24;
      var y2 = m + 122;
      Theme.label(ctx, 'Screen', x2, y2 - 18, { color: c.ash, size: 10 });
      for (var j = 0; j < toggles.length; j++) {
        var key = toggles[j][0];
        var ti = hit('settings:toggle:' + key, x2, y2, colW, rowH);
        drawToggle(ctx, x2, y2, colW, toggles[j][1], s[key], ti, focus);
        y2 += rowH;
      }
      var bi2 = hit('settings:back', m, H - m - 36, 120, 36);
      button(ctx, m, H - m - 36, 120, 'Back', bi2, focus, { h: 36 });
      E.vignette(0.7);
      return;
    }

    var y = m + 120;
    var rowW = Math.min(620, W - m * 2);
    Theme.label(ctx, 'Volume', m, y, { color: c.ash, size: 10 });
    y += 20;
    for (var i2 = 0; i2 < vols.length; i2++) {
      var idx2 = hit('settings:vol:' + vols[i2][0], m, y, rowW, 42, { slider: true, key: vols[i2][0] });
      drawSlider(ctx, m, y, rowW, vols[i2][1], s[vols[i2][0]], idx2, focus);
      y += 42;
    }

    y += 26;
    Theme.label(ctx, 'Screen', m, y, { color: c.ash, size: 10 });
    y += 20;
    for (var j2 = 0; j2 < toggles.length; j2++) {
      var key2 = toggles[j2][0];
      var ti2 = hit('settings:toggle:' + key2, m, y, rowW, 42);
      drawToggle(ctx, m, y, rowW, toggles[j2][1], s[key2], ti2, focus);
      y += 42;
    }

    var by = H - m - 46;
    var bi = hit('settings:back', m, by, 140, 46);
    button(ctx, m, by, 140, 'Back', bi, focus);
    Theme.text(ctx, 'Applied as you change it.', W - m, by + 28, { size: 11, color: c.ash, align: 'right' });
    if (W > 1000) {
      var nx = W * 0.64, nw = W - m - nx;
      Theme.rule(ctx, nx, m + 120, nw, { color: c.wire });
      Theme.label(ctx, 'About the sound', nx, m + 146, { color: c.ash, size: 10 });
      wrap(ctx, 'Every voice and note is synthesized when it plays. The score follows the room and tightens when the alarm goes up.', nx, m + 170, nw, { size: 12, color: c.ash, lh: 19 });
      Theme.label(ctx, 'About the house', nx, m + 250, { color: c.ash, size: 10 });
      wrap(ctx, 'Seven plans, hand-set. Every wall, door and lamp is part of the level file, not the renderer.', nx, m + 274, nw, { size: 12, color: c.ash, lh: 19 });
    }
  };

  function drawSlider(ctx, x, y, w, label, value, i, focus) {
    var st = stateOf(i, focus);
    Theme.text(ctx, label, x, y + 20, { size: 14, color: st ? c.ivory : c.parchment });
    var tx = x + 200, tw = Math.min(220, w - 280);
    ctx.save();
    for (var k = 0; k < 10; k++) {
      var filled = value > k / 10 + 0.001;
      ctx.fillStyle = filled ? (st ? c.gold : c.brass) : C.rgba(c.wire, 1);
      ctx.fillRect(tx + k * (tw / 10), y + 16, tw / 10 - 2, 4);
    }
    if (st) {
      ctx.strokeStyle = C.rgba(c.gold, 0.4);
      ctx.strokeRect(tx - 4.5, y + 8.5, tw + 8, 19);
    }
    ctx.font = Theme.font('mono', 11, 500);
    ctx.fillStyle = st ? c.gold : c.ash;
    ctx.textAlign = 'right';
    ctx.fillText(Math.round(value * 100) + '', tx + tw + 34, y + 22);
    ctx.restore();
    ctx.strokeStyle = C.rgba(c.wire, 0.7);
    ctx.beginPath();
    ctx.moveTo(x, y + 42.5);
    ctx.lineTo(x + w, y + 42.5);
    ctx.stroke();
  }

  function drawToggle(ctx, x, y, w, label, value, i, focus) {
    var st = stateOf(i, focus);
    Theme.text(ctx, label, x, y + 20, { size: 14, color: st ? c.ivory : c.parchment });
    ctx.save();
    ctx.strokeStyle = value ? c.gold : C.rgba(c.wire, 1);
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 200.5, y + 10.5, 34, 18);
    if (value) {
      ctx.fillStyle = c.gold;
      ctx.fillRect(x + 203, y + 13, 14, 12);
    }
    ctx.font = Theme.font('mono', 10, 500);
    ctx.fillStyle = value ? c.gold : c.ash;
    ctx.fillText(value ? 'ON' : 'OFF', x + 246, y + 23);
    ctx.restore();
    ctx.strokeStyle = C.rgba(c.wire, 0.7);
    ctx.beginPath();
    ctx.moveTo(x, y + 42.5);
    ctx.lineTo(x + w, y + 42.5);
    ctx.stroke();
  }

  /* ------------------------------------------------------------------ help */


  UI.drawHelp = function (ctx, W, H, t, focus) {
    var compact = H < 560;
    var m = compact ? 24 : pad(W);
    ctx.fillStyle = c.ink;
    ctx.fillRect(0, 0, W, H);
    Theme.label(ctx, 'How to play', m, m + 10, { color: c.brass, spacing: 3 });
    Theme.title(ctx, 'The rules of the floor', m, m + 56, compact ? 26 : C.clamp(W * 0.05, 26, 38), { color: c.ivory });
    Theme.rule(ctx, m, m + 78, Math.min(760, W - m * 2), { color: c.wire });

    var rows = [
      ['Move and crouch', 'W A S D. Hold C: slow, silent, low furniture hides you.', 'Left stick. The eye plate crouches.'],
      ['Dash', 'Hold Shift to coil, release to cross. A red landing ring means seen.', 'Hold DASH, release to cross. Red ring means seen.'],
      ['Strike', 'E or tap a man in reach. The wind-up can be lost if he turns.', 'Tap a man in reach, or the knife plate.'],
      ['The body', 'E to drag. Stand in shadow and hold E to hide it.', 'Drag with the knife plate; hold it in shadow.'],
      ['The coin', 'Q throws toward the cursor: 300 px of noise, one guard lured.', 'The coin plate lures one man off his line.'],
      ['The room', 'E under a marked lamp drops it on a man below. One use.', 'The knife plate under a marked lamp drops it.'],
      ['The call', 'A full ring starts a call. Kill him or break the line in time.', 'A full ring starts a call. Cut it.'],
      ['Being caught', 'First grab: struggle free. Second: R or a tap restarts.', 'First grab: tap free. Second: tap restarts.']
    ];
    if (compact) {
      var colW = (W - m * 2 - 28) / 2;
      var startY = m + 98;
      var rh = 46;
      for (var i = 0; i < rows.length; i++) {
        var col = i < 4 ? 0 : 1;
        var row = i % 4;
        var x = m + col * (colW + 28);
        var y = startY + row * rh;
        Theme.label(ctx, rows[i][0], x, y, { color: c.gold, size: 9, spacing: 1.4 });
        wrap(ctx, VK.Input.isTouch ? rows[i][2] : rows[i][1], x, y + 14, colW, { size: 10.5, color: c.parchment, lh: 12 });
      }
      var bi2 = hit('help:back', m, H - m - 34, 110, 34);
      button(ctx, m, H - m - 34, 110, 'Back', bi2, focus, { h: 34 });
      E.vignette(0.7);
      return;
    }

    var y = m + 108;
    for (var r = 0; r < rows.length; r++) {
      Theme.label(ctx, rows[r][0], m, y, { color: c.gold, size: 10, spacing: 1.8 });
      Theme.text(ctx, rows[r][1], m, y + 18, { size: 12.5, color: c.parchment });
      y += 44;
    }
    var bi = hit('help:back', m, H - m - 40, 140, 40);
    button(ctx, m, H - m - 40, 140, 'Back', bi, focus, { h: 40 });
    E.vignette(0.7);
  };

  /* ------------------------------------------------------------------- HUD */

  UI.drawHUD = function (ctx, world, game) {
    var W = E.W, H = E.H;
    var m = 24;
    var p = world.player;
    var hc = E.highContrast;

    var target = world.target;
    var objective = world.objectiveDone
      ? 'Leave by the door'
      : (target && target.name ? 'Kill ' + target.name : 'Kill the target');

    if (hc) {
      ctx.fillStyle = 'rgba(11,12,16,0.7)';
      ctx.fillRect(m - 10, m - 12, 300, 62);
    }
    Theme.label(ctx, 'Objective', m, m + 2, { color: c.brass, size: 9, spacing: 2 });
    Theme.text(ctx, objective, m, m + 24, { face: 'display', size: 16, color: c.ivory });

    Theme.text(ctx, C.formatTime(world.elapsed), W - m - 24, m + 14, { face: 'mono', size: 13, color: c.parchment, align: 'right' });
    Theme.label(ctx, 'Time', W - m - 24, m + 27, { color: c.ash, size: 8.5, align: 'right' });

    // Exposure: one instrument, named in words as well as a bar.
    var maxAware = 0, calling = null;
    for (var i = 0; i < world.guards.length; i++) {
      var g = world.guards[i];
      if (g.dead) continue;
      maxAware = Math.max(maxAware, g.awareness);
      if (g.state === 'call' && !g.isTarget) calling = g;
    }
    world.callGuard = calling;
    var bx = m, by = H * 0.38, bh = Math.min(132, H * 0.24);
    if (!world.hard) {
      ctx.fillStyle = C.rgba(c.wire, 0.9);
      ctx.fillRect(bx, by, 2, bh);
      var lvl = world.alarm ? 1 : maxAware;
      var col = world.alarm ? c.blood : (calling || maxAware > 0.34 ? c.gold : c.steel);
      ctx.fillStyle = col;
      ctx.fillRect(bx, by + bh * (1 - lvl), 2, bh * lvl);
      for (var k = 1; k < 4; k++) {
        ctx.fillStyle = C.rgba(c.ash, 0.5);
        ctx.fillRect(bx + 5, by + bh * (k / 4), 4, 1);
      }
      Theme.label(ctx, world.alarm ? 'Alarm' : 'Exposure', bx + 12, by - 8, {
        color: world.alarm ? c.blood : c.ash, size: 8.5, spacing: 1.6
      });
      var state = world.alarm ? 'SEEN' : (calling ? 'CALLING' : p.hidden ? 'HIDDEN' : (p.exposure > 0.32 ? 'IN LIGHT' : 'IN SHADOW'));
      Theme.text(ctx, state, bx + 12, by + bh + 14, {
        face: 'mono', size: 9.5, color: world.alarm ? c.blood : (calling ? c.gold : (p.hidden ? c.sage : c.ash))
      });
    }

    if (calling) {
      var pct = C.clamp01(calling.callT / 1.3);
      var cw = 160;
      var cx = W / 2 - cw / 2;
      Theme.label(ctx, 'He is calling — stop him', W / 2, 26, {
        color: C.rgba(c.blood, 0.9), size: 9.5, spacing: 2, align: 'center'
      });
      ctx.fillStyle = C.rgba(c.wire, 0.9);
      ctx.fillRect(cx, 32, cw, 2);
      ctx.fillStyle = c.blood;
      ctx.fillRect(cx, 32, cw * pct, 2);
    }
    if (world.alarm) {
      var pulse = 0.55 + Math.sin(world.alarmT * 4) * 0.25;
      Theme.label(ctx, 'Alarm — the job is worse, not lost', W / 2, H - m - 2, {
        color: C.rgba(c.blood, pulse), size: 9, spacing: 2, align: 'center'
      });
    }

    if (!VK.Input.isTouch) {
      Theme.icon(ctx, 'coin', W - m - 18, H - m - 22, 15, p.tools.coins > 0 ? c.parchment : C.rgba(c.ash, 0.5));
      ctx.font = Theme.font('mono', 10, 500);
      ctx.fillStyle = p.tools.coins > 0 ? c.parchment : C.rgba(c.ash, 0.5);
      ctx.textAlign = 'right';
      ctx.fillText(String(p.tools.coins), W - m, H - m - 10);
      ctx.textAlign = 'left';
    }

    if (world.prompt && !world.catch) {
      var label = world.prompt.text;
      if (VK.Input.isTouch) label = label.replace(/^Hold E — /, 'Hold — ').replace(/^E — /, '');
      var tw = E.measure(label, 12, { font: Theme.family.ui, weight: 500 }) + (VK.Input.isTouch ? 36 : 54);
      var px = (W - tw) / 2;
      var py = VK.Input.isTouch ? 64 : H - 62;
      ctx.fillStyle = 'rgba(11,12,16,0.8)';
      ctx.fillRect(px, py, tw, 32);
      ctx.strokeStyle = C.rgba(c.brass, 0.5);
      ctx.strokeRect(px + 0.5, py + 0.5, tw - 1, 31);
      var blocked = world.prompt.kind === 'blocked';
      if (!VK.Input.isTouch && !blocked) {
        ctx.strokeStyle = c.gold;
        ctx.strokeRect(px + 9.5, py + 7.5, 17, 17);
        ctx.font = Theme.font('mono', 10, 500);
        ctx.fillStyle = c.gold;
        ctx.textAlign = 'center';
        ctx.fillText('E', px + 18, py + 19);
        ctx.textAlign = 'left';
      }
      ctx.font = Theme.font('ui', 12, 500);
      ctx.fillStyle = blocked ? c.parchment : c.ivory;
      ctx.fillText(label, px + (blocked || VK.Input.isTouch ? 18 : 34), py + 21);
    }

    if (world.catch) {
      Theme.label(ctx, VK.Input.isTouch ? 'Tap the action plate' : 'Press E — break free', W / 2, H * 0.62, {
        color: c.ivory, size: 12, spacing: 2, align: 'center'
      });
    }

    if (game && game.tipT > 0 && game.tip) {
      var a2 = Math.min(1, game.tipT / 0.6);
      var ty = VK.Input.isTouch ? 70 : H - m - 4;
      Theme.text(ctx, game.tip, m, ty, {
        size: VK.Input.isTouch ? 11 : 12, color: C.rgba(c.ivory, a2 * 0.9)
      });
    }

    if (Save.setting('subtitles')) drawCaption(ctx, world, H, W);

  };

  var lastCaption = { text: '', until: 0 };

  UI.caption = function (text, seconds) {
    lastCaption.text = text;
    lastCaption.until = performance.now() + (seconds || 2.4) * 1000;
  };

  UI.clearCaption = function () {
    lastCaption.text = '';
    lastCaption.until = 0;
  };

  function drawCaption(ctx, world, H, W) {
    if (performance.now() > lastCaption.until) return;
    Theme.text(ctx, lastCaption.text, W / 2, H - 96, { size: 12, color: C.rgba(c.parchment, 0.9), align: 'center' });
  }

  /* ----------------------------------------------------------------- touch */

  UI.drawIntro = function (ctx, world) {
    var t = world.introT;
    if (t > 1.8) return;
    var a = t < 0.2 ? t / 0.2 : t > 1.1 ? Math.max(0, (1.8 - t) / 0.7) : 1;
    var W = E.W;
    var pw = Math.min(460, W * 0.56);
    var px = (W - pw) / 2;
    var py = 64;
    ctx.save();
    ctx.globalAlpha = a;
    ctx.fillStyle = 'rgba(11,12,16,0.82)';
    ctx.fillRect(px, py, pw, 52);
    ctx.strokeStyle = C.rgba(c.brass, 0.45);
    ctx.strokeRect(px + 0.5, py + 0.5, pw - 1, 51);
    Theme.label(ctx, world.level.place, px + 14, py + 18, { color: c.brass, size: 8, spacing: 1.6 });
    Theme.title(ctx, world.level.name, px + 12, py + 42, Math.min(24, pw * 0.06), { color: c.ivory });
    ctx.restore();
  };

  UI.drawTouch = function (ctx, world) {
    var L = VK.Input.layout(E.W, E.H);
    var input = VK.Input;
    var p = world.player;

    ctx.save();
    ctx.strokeStyle = C.rgba(c.brass, input.stick.active ? 0.5 : 0.34);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(L.stick.x, L.stick.y, L.stick.r * 0.8, 0, C.TAU);
    ctx.stroke();
    ctx.fillStyle = C.rgba(c.brass, 0.3);
    ctx.beginPath();
    ctx.arc(L.stick.x, L.stick.y, 3, 0, C.TAU);
    ctx.fill();
    if (input.stick.active) {
      ctx.fillStyle = C.rgba(c.ivory, 0.18);
      ctx.beginPath();
      ctx.arc(L.stick.x + input.stick.dx, L.stick.y + input.stick.dy, 18, 0, C.TAU);
      ctx.fill();
      ctx.strokeStyle = C.rgba(c.ivory, 0.35);
      ctx.stroke();
    }
    ctx.restore();

    var actionIcon = 'knife';
    if (world.prompt) {
      if (world.prompt.kind === 'exit' || world.prompt.kind === 'door') actionIcon = 'exit';
      else if (world.prompt.kind === 'drag' || world.prompt.kind === 'hide') actionIcon = 'body';
    }

    var plates = [
      { k: 'interact', icon: actionIcon, r: L.interact.r, big: true },
      { k: 'dash', label: 'DASH', r: L.dash.r },
      { k: 'crouch', icon: 'eye', r: L.crouch.r, on: p.crouch },
      { k: 'throw', icon: 'coin', r: L.throw.r, count: p.tools.coins }
    ];
    for (var i = 0; i < plates.length; i++) {
      var b = plates[i];
      var rect = L[b.k];
      var size = rect.r * 2;
      ctx.fillStyle = b.on ? 'rgba(214,178,106,0.16)' : 'rgba(11,12,16,0.55)';
      ctx.fillRect(rect.x - rect.r, rect.y - rect.r, size, size);
      ctx.strokeStyle = C.rgba(b.big ? c.gold : c.brass, b.big ? 0.65 : 0.4);
      ctx.lineWidth = 1;
      ctx.strokeRect(Math.round(rect.x - rect.r) + 0.5, Math.round(rect.y - rect.r) + 0.5, Math.round(size) - 1, Math.round(size) - 1);
      if (b.icon) Theme.icon(ctx, b.icon, rect.x - 8, rect.y - 8, 16, b.on ? c.gold : c.ivory);
      if (b.label) {
        ctx.font = Theme.font('mono', 8.5, 500);
        ctx.fillStyle = c.parchment;
        ctx.textAlign = 'center';
        ctx.fillText(b.label, rect.x, rect.y + 3);
        ctx.textAlign = 'left';
      }
      if (b.count != null) {
        ctx.font = Theme.font('mono', 9.5, 500);
        ctx.fillStyle = c.parchment;
        ctx.textAlign = 'right';
        ctx.fillText(String(b.count), rect.x + rect.r - 4, rect.y + rect.r - 4);
        ctx.textAlign = 'left';
      }
      if (input.buttons[b.k]) {
        ctx.fillStyle = C.rgba(c.gold, 0.12);
        ctx.fillRect(rect.x - rect.r, rect.y - rect.r, size, size);
      }
    }

    // Dash coil: the plate fills as it charges.
    if (p.dash.coil > 0) {
      var d = L.dash;
      ctx.strokeStyle = c.gold;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(d.x, d.y, d.r + 4, -Math.PI / 2, -Math.PI / 2 + C.TAU * (p.dash.coil / p.dash.maxCoil));
      ctx.stroke();
    }

    var pr = L.pause;
    ctx.fillStyle = 'rgba(11,12,16,0.6)';
    ctx.fillRect(pr.x - 14, pr.y - 14, 28, 28);
    ctx.strokeStyle = C.rgba(c.brass, 0.4);
    ctx.strokeRect(pr.x - 13.5, pr.y - 13.5, 27, 27);
    ctx.fillStyle = c.ivory;
    ctx.fillRect(pr.x - 5, pr.y - 6, 3, 12);
    ctx.fillRect(pr.x + 2, pr.y - 6, 3, 12);
  };

  UI.drawTouchHint = function (ctx, H) {
    if (!VK.Input.isTouch) return;
    if (window.innerHeight > window.innerWidth) {
      ctx.save();
      ctx.fillStyle = 'rgba(11,12,16,0.94)';
      ctx.fillRect(0, 0, E.W, E.H);
      Theme.title(ctx, 'Turn the device', E.W / 2, E.H / 2 - 10, 28, { color: c.ivory, align: 'center' });
      Theme.text(ctx, 'Landscape gives you the room.', E.W / 2, E.H / 2 + 24, {
        size: 13, color: c.parchment, align: 'center'
      });
      ctx.restore();
    }
  };

  VK.UI = UI;
})(window.VK = window.VK || {});
