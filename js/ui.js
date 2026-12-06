/* VELVET KNIFE — ui.js
 * Every screen and the HUD, drawn from the art sheet in
 * Docs/00-art-direction.md. Each draw registers its hit regions so the game
 * can drive menus by pointer or keyboard without duplicating layout.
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
  var S = Theme.S;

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
    var h = 46;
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
    ctx.font = Theme.font('ui', 12, 600);
    try { ctx.letterSpacing = '1.8px'; } catch (e) { /* fall back */ }
    ctx.fillStyle = disabled ? c.ash : (st ? c.gold : c.ivory);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(label.toUpperCase(), x + 20, y + h / 2 + 0.5);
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

  /* ------------------------------------------------------------ title art */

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

  UI.drawTitle = function (ctx, W, H, t, save, focus) {
    var m = pad(W);
    ctx.fillStyle = c.ink;
    ctx.fillRect(0, 0, W, H);

    if (W > 720) {
      drawStillLife(ctx, W, H, t);
      var scrim = ctx.createLinearGradient(0, 0, W * 0.72, 0);
      scrim.addColorStop(0, 'rgba(11,12,16,1)');
      scrim.addColorStop(0.55, 'rgba(11,12,16,0.94)');
      scrim.addColorStop(1, 'rgba(11,12,16,0)');
      ctx.fillStyle = scrim;
      ctx.fillRect(0, 0, W, H);
    } else {
      ctx.fillStyle = '#14100D';
      ctx.fillRect(0, 0, W, H);
      var warm = ctx.createRadialGradient(W * 0.78, H * 0.24, 10, W * 0.78, H * 0.24, H * 0.5);
      warm.addColorStop(0, 'rgba(255,190,110,0.16)');
      warm.addColorStop(1, 'rgba(255,190,110,0)');
      ctx.fillStyle = warm;
      ctx.fillRect(0, 0, W, H);
    }

    var compact = H < 600;
    var titleSize = compact ? C.clamp(W * 0.062, 26, 48) : C.clamp(Math.min(W * 0.08, H * 0.14), 40, 88);
    var baseY = compact ? H * 0.36 : H * 0.5;

    Theme.label(ctx, 'A quiet profession', m, baseY - titleSize * 1.5, { color: c.brass, spacing: 3 });
    Theme.title(ctx, 'VELVET', m - 2, baseY - titleSize * 0.58, titleSize, { color: c.ivory, spacing: -1 });
    Theme.title(ctx, 'KNIFE', m - 2, baseY + titleSize * 0.38, titleSize, { color: c.ivory, spacing: -1 });
    Theme.rule(ctx, m, baseY + titleSize * 0.68, 72, { color: C.rgba(c.gold, 0.75) });
    if (!compact) {
      Theme.text(ctx, 'Seven houses. One knife.', m, baseY + titleSize * 0.68 + 30, {
        face: 'display', size: 18, italic: true, color: c.parchment
      });
    }

    var menuW = Math.min(330, W - m * 2);
    var items = [
      { id: 'title:begin', label: 'Begin the first job' },
      { id: 'title:settings', label: 'Settings' },
      { id: 'title:help', label: 'How to play' }
    ];
    var rowH = compact ? 42 : 46;
    var gap = compact ? 46 : 54;
    var menuY = H - 40 - (items.length - 1) * gap - rowH;
    for (var i = 0; i < items.length; i++) {
      var idx = hit(items[i].id, m, menuY + i * gap, menuW, rowH);
      menuRow(ctx, m, menuY + i * gap, menuW, items[i].label, '', idx, focus, { h: rowH, size: 14 });
    }

    var cleared = Object.keys(save.data.progress).length;
    if (!compact) {
      Theme.label(ctx, 'The ledger', W - m, 44, { color: c.ash, align: 'right' });
      Theme.text(ctx, cleared + ' of ' + Levels.count + ' jobs closed', W - m, 62, {
        face: 'mono', size: 11, color: c.parchment, align: 'right'
      });
      Theme.label(ctx, 'Paris, November 1927', W - m, H - 32, { color: c.ash, align: 'right' });
    }
    E.vignette(0.9);
  };

  /* ---------------------------------------------------------------- select */

  UI.drawSelect = function (ctx, W, H, t, save, selected, hard, focus) {
    var m = pad(W);
    ctx.fillStyle = c.ink;
    ctx.fillRect(0, 0, W, H);

    // A single hairline down the right third: the layout is a ledger page.
    var wide = W > 1000;
    var listW = wide ? Math.min(560, W * 0.52) : W - m * 2;

    Theme.label(ctx, 'The ledger', m, m + 10, { color: c.brass, spacing: 3 });
    Theme.title(ctx, 'Seven houses', m, m + 58, 34, { color: c.ivory });
    Theme.rule(ctx, m, m + 84, listW, { color: c.wire });

    var rowH = 44;
    var y = m + 96;
    if (H < 660) rowH = 40;
    var lastEnv = null;

    for (var i = 0; i < Levels.count; i++) {
      var meta = Levels.meta(i);
      var unlocked = save.isUnlocked(i);
      var result = save.result(i);
      if (meta.env !== lastEnv) {
        if (lastEnv !== null) y += 10;
        Theme.label(ctx, envName(meta.env), m, y + 8, { color: c.ash, size: 9.5, spacing: 2.2 });
        y += 20;
        lastEnv = meta.env;
      }
      var idx = hit('select:level:' + i, m, y, listW, rowH - 4);
      var st = (i === selected ? 'sel' : '') + (stateOf(idx, focus) ? ' on' : '');
      var hot = i === selected || stateOf(idx, focus);
      ctx.save();
      if (hot) ctx.fillStyle = i === selected ? C.rgba(c.gold, 0.06) : c.slate;
      else ctx.fillStyle = 'transparent';
      ctx.fillRect(m, y, listW, rowH - 4);
      if (i === selected) {
        ctx.fillStyle = c.gold;
        ctx.fillRect(m, y, 2, rowH - 4);
      }
      ctx.strokeStyle = C.rgba(c.wire, 0.85);
      ctx.beginPath();
      ctx.moveTo(m, y + rowH - 4.5);
      ctx.lineTo(m + listW, y + rowH - 4.5);
      ctx.stroke();

      ctx.font = Theme.font('mono', 11, 500);
      ctx.fillStyle = i === selected ? c.gold : c.ash;
      ctx.fillText(roman(i), m + 18, y + rowH / 2 + 1);

      ctx.font = Theme.font('display', H < 660 ? 17 : 19, 700);
      ctx.fillStyle = !unlocked ? c.ash : (i === selected ? c.ivory : c.parchment);
      ctx.fillText(meta.name, m + 58, y + rowH / 2 - 2);

      ctx.font = Theme.font('ui', 10.5, 400);
      ctx.fillStyle = !unlocked ? C.rgba(c.ash, 0.7) : c.ash;
      ctx.fillText(unlocked ? meta.place : 'Sealed until the previous job is closed', m + 58, y + rowH / 2 + 14);

      if (result) {
        ctx.font = Theme.font('mono', 10, 500);
        ctx.fillStyle = Theme.rankColor(result.rank);
        ctx.textAlign = 'right';
        ctx.fillText(result.rank.toUpperCase(), m + listW - 18, y + rowH / 2 + 12);
        ctx.fillStyle = c.ash;
        ctx.fillText(C.formatTime(result.time), m + listW - 18, y + rowH / 2 - 4);
        ctx.textAlign = 'left';
      } else if (!unlocked) {
        Theme.icon(ctx, 'key', m + listW - 32, y + rowH / 2 - 10, 14, c.ash);
      }
      ctx.restore();
      y += rowH;
    }

    // Detail plate on the wide layout only.
    if (wide) {
      var dx = W * 0.62;
      var dw = W - m - dx;
      var meta2 = Levels.meta(selected);
      Theme.panel(ctx, dx, m + 30, dw, Math.min(420, H - m * 2 - 100));
      Theme.label(ctx, 'Selected', dx + 24, m + 62, { color: c.ash });
      Theme.title(ctx, meta2.name, dx + 24, m + 108, 26, { color: c.ivory });
      Theme.text(ctx, meta2.place, dx + 24, m + 132, { size: 12, color: c.ash });
      Theme.rule(ctx, dx + 24, m + 150, dw - 48, { color: c.wire });
      Theme.label(ctx, 'Target', dx + 24, m + 178, { color: c.brass, size: 10 });
      Theme.text(ctx, meta2.target.name, dx + 24, m + 202, { face: 'display', size: 17, color: c.ivory });
      wrap(ctx, meta2.target.note, dx + 24, m + 226, dw - 48, { size: 12.5, color: c.parchment, lh: 19 });
      Theme.rule(ctx, dx + 24, m + 276, dw - 48, { color: c.wire });
      Theme.label(ctx, 'Approach', dx + 24, m + 300, { color: c.ash, size: 10 });
      wrap(ctx, meta2.hint, dx + 24, m + 322, dw - 48, { size: 12, color: c.ash, lh: 18 });
      Theme.rule(ctx, dx + 24, m + 372, dw - 48, { color: c.wire });
      var r = save.result(selected);
      Theme.label(ctx, 'Best', dx + 24, m + 396, { color: c.ash, size: 10 });
      Theme.text(ctx, r ? (r.rank.toUpperCase() + '  ·  ' + C.formatTime(r.time)) : 'No record', dx + 70, m + 396, {
        face: 'mono', size: 11, color: r ? Theme.rankColor(r.rank) : c.ash
      });
    }

    // Actions.
    var bw = Math.min(220, (W - m * 2 - 24) / 2);
    var by = H - m - 46;
    var startsUnlocked = save.isUnlocked(selected);
    var bi = hit('select:begin', m, by, bw, 46, { disabled: !startsUnlocked });
    button(ctx, m, by, bw, 'Open the brief', bi, focus, { primary: true, disabled: !startsUnlocked });

    var hi = hit('select:hard', m + bw + 12, by, Math.min(150, bw), 46, {
      disabled: !save.data.hardUnlocked
    });
    button(ctx, m + bw + 12, by, Math.min(150, bw), hard ? 'Hard: on' : 'Hard: off', hi, focus, { disabled: !save.data.hardUnlocked });

    var backI = hit('select:back', W - m - 110, by, 110, 46);
    button(ctx, W - m - 110, by, 110, 'Back', backI, focus);

    if (!startsUnlocked) {
      Theme.text(ctx, 'Finish ' + Levels.meta(Math.max(0, selected - 1)).name + ' first.', m, by - 18, { size: 12, color: c.blood });
    }

    E.vignette(0.7);
  };

  function envName(env) {
    return env === 'manor' ? 'I. The Marlowe Estate' : env === 'club' ? 'II. The Ivory Club' : 'III. The Winter Palace';
  }

  /* ----------------------------------------------------------------- brief */

  UI.drawBrief = function (ctx, W, H, t, level, save, hard, focus) {
    if (!level) return;
    var meta = level;
    var m = pad(W);
    var pal = Theme.env[level.env];
    ctx.fillStyle = c.ink;
    ctx.fillRect(0, 0, W, H);

    var wash = ctx.createLinearGradient(0, 0, W, H);
    wash.addColorStop(0, C.rgba(pal.carpet, 0.22));
    wash.addColorStop(0.7, 'rgba(11,12,16,0)');
    ctx.fillStyle = wash;
    ctx.fillRect(0, 0, W, H);

    var narrow = W < 980;
    var textW = narrow ? W - m * 2 : Math.min(620, W * 0.52);

    Theme.label(ctx, meta.place, m, m + 6, { color: c.brass, size: 10.5, spacing: 2.4 });
    Theme.title(ctx, meta.name, m, m + 58, C.clamp(W * 0.045, 30, 46), { color: c.ivory });
    Theme.rule(ctx, m, m + 84, textW, { color: C.rgba(c.brass, 0.45) });

    var y = m + 118;
    y = wrap(ctx, meta.brief, m, y, textW, { size: 15, color: c.parchment, lh: 23 });

    y += 18;
    Theme.rule(ctx, m, y, textW, { color: c.wire });
    y += 30;
    Theme.label(ctx, 'The target', m, y, { color: c.ash, size: 10 });
    Theme.text(ctx, meta.target.name, m, y + 30, { face: 'display', size: 24, color: c.ivory });
    Theme.text(ctx, meta.target.title, m, y + 50, { size: 12.5, color: c.ash });
    y = wrap(ctx, meta.target.note, m, y + 74, textW, { size: 13, color: c.parchment, lh: 20 });

    y += 16;
    Theme.rule(ctx, m, y, textW, { color: c.wire });
    Theme.label(ctx, 'The house', m, y + 24, { color: c.ash, size: 10 });
    Theme.text(ctx, level.guards.length + ' on the floor  ·  ' + level.doors.length + ' doors  ·  a clean run ' + C.formatTime(level.par), m, y + 44, {
      face: 'mono', size: 11, color: c.parchment
    });

    if (meta.hint) {
      Theme.text(ctx, meta.hint, m, y + 74, { size: 13, color: C.rgba(c.gold, 0.85), italic: true });
    }
    Theme.label(ctx, 'Ghost: the target alone · no body found · no noise', m, y + 104, { color: c.ash, size: 9.5, spacing: 1.6 });

    if (!narrow) {
      var mx = W * 0.62, mw = W - m - mx;
      Theme.panel(ctx, mx, m + 30, mw, Math.min(360, H - m * 2 - 120));
      Theme.label(ctx, 'The plan', mx + 20, m + 58, { color: c.ash });
      Levels.drawMinimap(ctx, level, mx + 20, m + 76, mw - 40, Math.min(230, H * 0.36), {
        player: { x: level.playerStart.x, y: level.playerStart.y },
        target: { x: level.targetStart.x, y: level.targetStart.y },
        exit: { x: level.exit.x, y: level.exit.y }
      });
      Theme.rule(ctx, mx + 20, m + 330, mw - 40, { color: c.wire });
      Theme.label(ctx, 'Carrying', mx + 20, m + 356, { color: c.ash, size: 10 });
      var gx = mx + 20;
      var gear = [['knife', 'Blade'], ['coin', 'Coins 3'], ['smoke', 'Smoke 2'], ['pistol', 'Rounds 2']];
      for (var i = 0; i < gear.length; i++) {
        Theme.icon(ctx, gear[i][0], gx + i * 74, m + 372, 15, c.parchment);
        Theme.text(ctx, gear[i][1], gx + i * 74 + 20, m + 384, { size: 11, color: c.parchment });
      }
    }

    var by = H - m - 46;
    var bi = hit('brief:begin', m, by, 220, 46);
    button(ctx, m, by, 220, hard ? 'Enter on hard' : 'Begin the job', bi, focus, { primary: true });
    var backI = hit('brief:back', m + 232, by, 110, 46);
    button(ctx, m + 232, by, 110, 'Back', backI, focus);
    E.vignette(0.75);
  };

  /* ----------------------------------------------------------------- pause */

  UI.drawPause = function (ctx, W, H, t, focus) {
    ctx.fillStyle = 'rgba(11,12,16,0.78)';
    ctx.fillRect(0, 0, W, H);
    var pw = Math.min(420, W - 48);
    var px = (W - pw) / 2;
    var py = (H - 356) / 2;
    Theme.panel(ctx, px, py, pw, 356);
    Theme.label(ctx, 'Intermission', px + 32, py + 46, { color: c.brass });
    Theme.title(ctx, 'Held', px + 32, py + 94, 34, { color: c.ivory });
    Theme.rule(ctx, px + 32, py + 112, pw - 64, { color: c.wire });

    var items = [
      ['pause:resume', 'Back to the floor'],
      ['pause:restart', 'Start the job over'],
      ['pause:settings', 'Settings'],
      ['pause:quit', 'Abandon the job']
    ];
    var y = py + 132;
    for (var i = 0; i < items.length; i++) {
      var idx = hit(items[i][0], px + 32, y, pw - 64, 44);
      menuRow(ctx, px + 32, y, pw - 64, items[i][1], '', idx, focus, { h: 44, size: 14 });
      y += 44;
    }
    Theme.text(ctx, 'Esc returns to the house.', px + 32, py + 330, { size: 11, color: c.ash });
  };

  /* ------------------------------------------------------------------ dead */

  UI.drawDead = function (ctx, W, H, t, world, reason, focus) {
    ctx.fillStyle = 'rgba(11,12,16,0.82)';
    ctx.fillRect(0, 0, W, H);
    var m = pad(W);
    var y = H * 0.36;

    Theme.label(ctx, 'The job is over', m, y - 54, { color: c.blood, spacing: 3 });
    Theme.title(ctx, 'End of the line', m, y, C.clamp(W * 0.07, 34, 64), { color: c.ivory });
    Theme.rule(ctx, m, y + 22, Math.min(420, W - m * 2), { color: C.rgba(c.blood, 0.5) });
    Theme.text(ctx, reason, m, y + 58, { size: 15, color: c.parchment });

    if (world) {
      var line = 'Time ' + C.formatTime(world.elapsed) + '   ·   Seen ' + world.stats.detections +
        '   ·   Bodies found ' + world.stats.bodiesFound;
      Theme.text(ctx, line, m, y + 86, { face: 'mono', size: 11, color: c.ash });
    }

    var by = H - m - 46;
    var bi = hit('dead:retry', m, by, 180, 46);
    button(ctx, m, by, 180, 'Try again', bi, focus, { primary: true });
    var b2 = hit('dead:brief', m + 192, by, 140, 46);
    button(ctx, m + 192, by, 140, 'The brief', b2, focus);
    var b3 = hit('dead:select', W - m - 180, by, 180, 46);
    button(ctx, W - m - 180, by, 180, 'The ledger', b3, focus);
    E.vignette(1);
  };

  /* ------------------------------------------------------------------ done */

  var RANK_LINES = {
    ghost: 'No one saw you. No one was found.',
    silent: 'They found the body. Not the hand.',
    messy: 'The house will remember tonight.'
  };

  UI.drawDone = function (ctx, W, H, t, result, focus, levelIndex) {
    if (!result) return;
    var m = pad(W);
    ctx.fillStyle = 'rgba(11,12,16,0.86)';
    ctx.fillRect(0, 0, W, H);

    var y = H * 0.3;
    Theme.label(ctx, result.hard ? 'Closed on hard' : 'Job closed', m, y - 56, { color: c.brass, spacing: 3 });
    var rankColor = Theme.rankColor(result.rank);
    Theme.title(ctx, result.rank.toUpperCase(), m - 4, y + 24, C.clamp(W * 0.11, 46, 104), { color: rankColor });
    Theme.rule(ctx, m, y + 42, Math.min(460, W - m * 2), { color: C.rgba(c.brass, 0.5) });
    Theme.text(ctx, RANK_LINES[result.rank], m, y + 78, { size: 15, color: c.parchment });
    var doneMeta = Levels.meta(levelIndex);
    Theme.text(ctx, doneMeta.name + '  ·  ' + doneMeta.place.split(' — ')[0], m, y + 104, { size: 12, color: c.ash });
    if (result.newBest) Theme.label(ctx, 'Best in the ledger', m, y + 128, { color: c.gold, size: 10 });

    var stats = [
      ['Time', C.formatTime(result.time)],
      ['Seen', String(result.detections)],
      ['Alarms', String(result.alarms)],
      ['Bodies found', String(result.bodiesFound)],
      ['Kills', String(result.kills)],
      ['Noise', String(result.noise || 0)],
      ['Rounds fired', String(result.shots)]
    ];
    var sx = W > 900 ? W * 0.62 : m;
    var sy = W > 900 ? y - 30 : y + 150;
    if (W > 900) { ctx.fillStyle = C.rgba(c.wire, 1); ctx.fillRect(sx - 26, sy - 8, 1, 210); }
    for (var i = 0; i < stats.length; i++) {
      Theme.label(ctx, stats[i][0], sx, sy + 12 + i * 34, { color: c.ash, size: 10 });
      Theme.text(ctx, stats[i][1], sx + 190, sy + 12 + i * 34, {
        face: 'mono', size: 12, color: c.ivory, align: 'right'
      });
    }

    var by = H - m - 46;
    var hasNext = levelIndex + 1 < Levels.count;
    var bi = hit('done:next', m, by, 230, 46);
    button(ctx, m, by, 230, hasNext ? 'Next job' : 'Close the ledger', bi, focus, { primary: true });
    var b2 = hit('done:again', m + 242, by, 150, 46);
    button(ctx, m + 242, by, 150, 'Run it again', b2, focus);
    var b3 = hit('done:select', W - m - 160, by, 160, 46);
    button(ctx, W - m - 160, by, 160, 'The ledger', b3, focus);

    if (result.unlockedHard) {
      Theme.text(ctx, 'Hard mode is open in the ledger.', m, by - 18, { size: 12, color: c.gold });
    }
    E.vignette(0.9);
  };

  /* -------------------------------------------------------------- settings */

  UI.drawSettings = function (ctx, W, H, t, save, focus) {
    var m = pad(W);
    ctx.fillStyle = c.ink;
    ctx.fillRect(0, 0, W, H);
    Theme.label(ctx, 'Settings', m, m + 10, { color: c.brass, spacing: 3 });
    Theme.title(ctx, 'The house rules', m, m + 60, 34, { color: c.ivory });
    Theme.rule(ctx, m, m + 86, Math.min(620, W - m * 2), { color: c.wire });

    var s = save.settings();
    var y = m + 120;
    var rowW = Math.min(620, W - m * 2);

    Theme.label(ctx, 'Volume', m, y, { color: c.ash, size: 10 });
    y += 20;
    var vols = [['master', 'Master'], ['music', 'Music'], ['sfx', 'Effects']];
    for (var i = 0; i < vols.length; i++) {
      var idx = hit('settings:vol:' + vols[i][0], m, y, rowW, 42, { slider: true, key: vols[i][0] });
      drawSlider(ctx, m, y, rowW, vols[i][1], s[vols[i][0]], idx, focus);
      y += 42;
    }

    y += 26;
    Theme.label(ctx, 'Screen', m, y, { color: c.ash, size: 10 });
    y += 20;
    var toggles = [
      ['shake', 'Screen shake'],
      ['reducedMotion', 'Reduced motion'],
      ['contrast', 'High contrast'],
      ['subtitles', 'Sound captions']
    ];
    for (var j = 0; j < toggles.length; j++) {
      var key = toggles[j][0];
      var ti = hit('settings:toggle:' + key, m, y, rowW, 42);
      drawToggle(ctx, m, y, rowW, toggles[j][1], s[key], ti, focus);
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
    var m = pad(W);
    ctx.fillStyle = c.ink;
    ctx.fillRect(0, 0, W, H);
    Theme.label(ctx, 'How to play', m, m + 10, { color: c.brass, spacing: 3 });
    Theme.title(ctx, 'The method', m, m + 60, 34, { color: c.ivory });
    Theme.rule(ctx, m, m + 86, Math.min(640, W - m * 2), { color: c.wire });

    var y = m + 112;
    Theme.text(ctx, 'Reach the target, kill them without being seen, and leave the way you came.', m, y, {
      size: 14, color: c.parchment
    });
    y += 30;

    var rows = [
      ['W A S D', 'Move'],
      ['Mouse', 'Aim'],
      ['Shift', 'Run — loud'],
      ['Click', 'Kill a guard in reach and unaware'],
      ['C or Ctrl', 'Crouch — silent, harder to see'],
      ['E', 'Doors · keys · bodies · leave'],
      ['Crouch, still', 'Watch — their next post is marked'],
      ['Click a lamp', 'Drop it on a guard beneath'],
      ['Q', 'Throw a coin'],
      ['X', 'Drop smoke'],
      ['Z', 'Fire the pistol — two rounds, loud'],
      ['Esc', 'Pause']
    ];
    for (var i = 0; i < rows.length; i++) {
      Theme.text(ctx, rows[i][0], m, y + 14, { face: 'mono', size: 10.5, color: c.gold });
      Theme.text(ctx, rows[i][1], m + 150, y + 14, { size: 12.5, color: c.parchment });
      Theme.rule(ctx, m, y + 24, Math.min(640, W - m * 2), { color: C.rgba(c.wire, 0.5) });
      y += 32;
    }

    y += 14;
    Theme.label(ctx, 'Ranks', m, y, { color: c.ash, size: 10 });
    var ranks = [
      ['Ghost', 'Target only, no body found, no noise.'],
      ['Silent', 'Target only, no body found, at most two sounds.'],
      ['Messy', 'You finished the job. The house knows.']
    ];
    for (var r = 0; r < ranks.length; r++) {
      Theme.text(ctx, ranks[r][0], m, y + 24 + r * 22, { size: 12, color: Theme.rankColor(ranks[r][0].toLowerCase()) });
      Theme.text(ctx, ranks[r][1], m + 90, y + 24 + r * 22, { size: 12, color: c.parchment });
    }

    var bi = hit('help:back', W - m - 110, m + 24, 110, 40);
    button(ctx, W - m - 110, m + 24, 110, 'Back', bi, focus);
  };

  /* ------------------------------------------------------------------- HUD */

  UI.drawHUD = function (ctx, world, game) {
    var W = E.W, H = E.H;
    var m = 24;
    var p = world.player;
    var hc = VK.Engine.highContrast;
    if (hc) {
      ctx.save();
      ctx.fillStyle = 'rgba(11,12,16,0.72)';
      ctx.fillRect(m - 12, m - 14, 330, 80);
      ctx.fillStyle = 'rgba(11,12,16,0.72)';
      ctx.fillRect(m - 12, H * 0.4 - 26, 120, Math.min(150, H * 0.22) + 56);
      ctx.restore();
    }
    var target = world.target;
    var objective = world.objectiveDone
      ? 'Leave the house'
      : (target && target.name ? 'Kill ' + target.name : 'Kill the target');

    Theme.label(ctx, 'Objective', m, m + 4, { color: c.brass, size: 9.5, spacing: 2.2 });
    Theme.text(ctx, objective, m, m + 26, { face: 'display', size: 17, color: c.ivory });
    Theme.text(ctx, world.objectiveDone ? 'The way you came in.' : 'Then leave the way you came.', m, m + 44, {
      size: 11.5, color: c.ash
    });

    // Detection, a single vertical instrument on the left edge.
    var maxAware = 0;
    for (var i = 0; i < world.guards.length; i++) {
      var g = world.guards[i];
      if (!g.dead) maxAware = Math.max(maxAware, g.awareness);
    }
    var bx = m, by = H * 0.4, bh = Math.min(150, H * 0.22);
    if (!world.hard) {
      ctx.save();
      ctx.fillStyle = C.rgba(c.wire, 0.9);
      ctx.fillRect(bx, by, 2, bh);
      var lvl = world.alarm ? 1 : maxAware;
      var col = world.alarm ? c.blood : (maxAware > 0.3 ? c.gold : c.steel);
      ctx.fillStyle = col;
      ctx.fillRect(bx, by + bh * (1 - lvl), 2, bh * lvl);
      for (var k = 1; k < 4; k++) {
        ctx.fillStyle = C.rgba(c.ash, 0.5);
        ctx.fillRect(bx + 5, by + bh * (k / 4), 4, 1);
      }
      ctx.restore();
      Theme.label(ctx, world.alarm ? 'Alarm' : 'Exposure', bx + 12, by - 10, {
        color: world.alarm ? c.blood : c.ash, size: 9, spacing: 1.8
      });
      Theme.text(ctx, world.alarm ? 'SEEN' : (p.hidden ? 'HIDDEN' : (p.exposure > 0.35 ? 'IN LIGHT' : 'IN SHADOW')), bx + 12, by + bh + 16, {
        face: 'mono', size: 9.5, color: world.alarm ? c.blood : (p.hidden ? c.sage : c.ash)
      });
    } else {
      Theme.label(ctx, 'Hard', bx, by, { color: c.blood, size: 9.5, spacing: 2.2 });
      Theme.text(ctx, 'No meter. Watch them.', bx, by + 18, { size: 11, color: c.ash });
    }

    var timeX = VK.Input.isTouch ? W - 72 : W - m;
    Theme.text(ctx, C.formatTime(world.elapsed), timeX, m + 16, { face: 'mono', size: 12, color: c.parchment, align: 'right' });
    Theme.label(ctx, 'Time', timeX, m + 30, { color: c.ash, size: 9, align: 'right' });

    if (!VK.Input.isTouch) drawGear(ctx, world, W, H, m);

    if (world.prompt) {
      var label = world.prompt.text;
      if (VK.Input.isTouch) label = label.replace(/^Click — /, 'Tap — ').replace(/^E — /, '');
      var tw = E.measure(label, 12, { font: Theme.family.ui, weight: 500 }) + 54;
      var px = (W - tw) / 2;
      var py = H - (VK.Input.isTouch ? 190 : 72);
      ctx.save();
      ctx.fillStyle = 'rgba(11,12,16,0.78)';
      ctx.fillRect(px, py, tw, 34);
      ctx.strokeStyle = C.rgba(c.brass, 0.45);
      ctx.strokeRect(px + 0.5, py + 0.5, tw - 1, 33);
      if (!VK.Input.isTouch) {
        ctx.strokeStyle = c.gold;
        if (world.prompt.kind === 'click') {
          ctx.strokeRect(px + 12.5, py + 7.5, 11, 17);
          ctx.beginPath();
          ctx.moveTo(px + 18, py + 8); ctx.lineTo(px + 18, py + 14);
          ctx.stroke();
        } else {
          ctx.strokeRect(px + 9.5, py + 8.5, 17, 17);
          ctx.font = Theme.font('mono', 10, 500);
          ctx.fillStyle = c.gold;
          ctx.textAlign = 'center';
          ctx.fillText('E', px + 18, py + 20);
        }
      }
      ctx.font = Theme.font('ui', 12, 500);
      ctx.fillStyle = c.ivory;
      ctx.textAlign = 'left';
      ctx.fillText(label, px + 34, py + 22);
      ctx.restore();
    }

    if (world.alarm) {
      var pulse = 0.6 + Math.sin(world.alarmT * 4) * 0.25;
      Theme.label(ctx, 'Alarm — they are looking for you', W / 2, 30, {
        color: C.rgba(c.blood, pulse), size: 10, spacing: 2.4, align: 'center'
      });
    }

    if (Save.setting('subtitles')) {
      drawCaption(ctx, world, H, W);
    }

    if (game.hintT < 9 && !VK.Input.isTouch && world.level.index === 0) {
      var a = C.clamp01((9 - game.hintT) / 3);
      Theme.text(ctx, 'Crouch to stay quiet. Stay out of the lamp light.', m, H - 40, {
        size: 11, color: C.rgba(c.parchment, a * 0.8)
      });
    }
  };

  function drawGear(ctx, world, W, H, m) {
    var p = world.player;
    var items = [
      { icon: 'knife', count: null, left: 1 },
      { icon: 'coin', count: p.tools.coins, left: p.tools.coins },
      { icon: 'smoke', count: p.tools.smoke, left: p.tools.smoke },
      { icon: 'pistol', count: p.tools.rounds, left: p.tools.rounds }
    ];
    var x = W - m - 4 * 46 + 8;
    var y = H - m - 20;
    if (VK.Input.isTouch) { x = m + 4; y = H - m - 64; }
    for (var i = 0; i < items.length; i++) {
      var dim = items[i].left <= 0;
      Theme.icon(ctx, items[i].icon, x + i * 46, y, 16, dim ? C.rgba(c.ash, 0.5) : c.parchment);
      if (items[i].count != null) {
        ctx.font = Theme.font('mono', 9.5, 500);
        ctx.fillStyle = dim ? C.rgba(c.ash, 0.5) : c.ash;
        ctx.fillText(String(items[i].count), x + i * 46 + 20, y + 14);
      }
    }
  }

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
    Theme.text(ctx, lastCaption.text, W / 2, H - 108, { size: 12, color: C.rgba(c.parchment, 0.9), align: 'center' });
  }

  /* ----------------------------------------------------------------- touch */

  /* A two-beat title card when the job opens, letterboxed and gone. */
  UI.drawIntro = function (ctx, world) {
    var t = world.introT;
    if (t > 3.6) return;
    var a = t < 0.5 ? t / 0.5 : t > 2.9 ? Math.max(0, (3.6 - t) / 0.7) : 1;
    var W = E.W, H = E.H;
    var bar = Math.round(H * 0.09 * a);
    ctx.save();
    ctx.fillStyle = 'rgba(8,9,13,' + (0.92 * a) + ')';
    ctx.fillRect(0, 0, W, bar);
    ctx.fillRect(0, H - bar, W, bar);
    ctx.globalAlpha = a;
    ctx.fillStyle = 'rgba(11,12,16,0.55)';
    ctx.fillRect(0, H * 0.34, W, 120);
    Theme.label(ctx, world.level.place, 34, H * 0.34 + 28, { color: c.brass, size: 10, spacing: 2.6 });
    Theme.title(ctx, world.level.name, 32, H * 0.34 + 70, C.clamp(W * 0.04, 24, 42), { color: c.ivory });
    Theme.rule(ctx, 34, H * 0.34 + 84, Math.min(320, W * 0.3), { color: C.rgba(c.gold, 0.55) });
    Theme.text(ctx, world.hard ? 'Hard. No assists.' : 'Take him quietly.', 34, H * 0.34 + 106, {
      size: 12, color: c.parchment
    });
    ctx.restore();
  };

  UI.drawTouch = function (ctx, world) {
    var L = VK.Input.layout(E.W, E.H);
    var input = VK.Input;

    // Stick.
    ctx.save();
    ctx.strokeStyle = C.rgba(c.brass, input.stick.active ? 0.4 : 0.2);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(L.stick.x, L.stick.y, L.stick.r * 0.8, 0, C.TAU);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(L.stick.x, L.stick.y, 3, 0, C.TAU);
    ctx.fillStyle = C.rgba(c.brass, 0.3);
    ctx.fill();
    if (input.stick.active) {
      ctx.fillStyle = C.rgba(c.ivory, 0.18);
      ctx.beginPath();
      ctx.arc(L.stick.x + input.stick.dx, L.stick.y + input.stick.dy, 18, 0, C.TAU);
      ctx.fill();
      ctx.strokeStyle = C.rgba(c.ivory, 0.35);
      ctx.stroke();
    }
    Theme.label(ctx, 'Move', L.stick.x, L.stick.y + L.stick.r * 0.8 + 14, { color: c.ash, size: 8, align: 'center' });
    ctx.restore();

    var buttons = [
      { k: 'interact', icon: 'knife', big: true, label: '' },
      { k: 'crouch', icon: 'eye', label: 'Sneak' },
      { k: 'throw', icon: 'coin', label: '' },
      { k: 'smoke', icon: 'smoke', label: '' },
      { k: 'pistol', icon: 'pistol', label: '' }
    ];
    var p = world.player;
    for (var i = 0; i < buttons.length; i++) {
      var b = buttons[i];
      var r = L[b.k];
      var size = r.r * 2;
      ctx.save();
      ctx.fillStyle = 'rgba(11,12,16,0.55)';
      ctx.fillRect(r.x - r.r, r.y - r.r, size, size);
      ctx.strokeStyle = C.rgba(c.brass, b.k === 'interact' ? 0.55 : 0.35);
      ctx.lineWidth = 1;
      ctx.strokeRect(Math.round(r.x - r.r) + 0.5, Math.round(r.y - r.r) + 0.5, Math.round(size) - 1, Math.round(size) - 1);
      Theme.icon(ctx, b.icon, r.x - 8, r.y - 8, 16, c.ivory);
      ctx.restore();
      if (input.buttons[b.k]) {
        ctx.fillStyle = C.rgba(c.gold, 0.12);
        ctx.fillRect(r.x - r.r, r.y - r.r, size, size);
      }
    }
    // Counts on the touch pads.
    ctx.font = Theme.font('mono', 9.5, 500);
    ctx.fillStyle = c.parchment;
    ctx.fillText(String(p.tools.coins), L.throw.x + 12, L.throw.y + 20);
    ctx.fillText(String(p.tools.smoke), L.smoke.x + 12, L.smoke.y + 20);
    ctx.fillText(String(p.tools.rounds), L.pistol.x + 12, L.pistol.y + 20);

    // Pause plate.
    var pr = L.pause;
    ctx.save();
    ctx.fillStyle = 'rgba(11,12,16,0.6)';
    ctx.fillRect(pr.x - 16, pr.y - 16, 32, 32);
    ctx.strokeStyle = C.rgba(c.brass, 0.4);
    ctx.strokeRect(pr.x - 15.5, pr.y - 15.5, 31, 31);
    ctx.fillStyle = c.ivory;
    ctx.fillRect(pr.x - 5, pr.y - 7, 3, 14);
    ctx.fillRect(pr.x + 2, pr.y - 7, 3, 14);
    ctx.restore();
  };

  UI.drawTouchHint = function (ctx, H) {
    if (!VK.Input.isTouch) return;
    if (window.innerHeight > window.innerWidth) {
      ctx.save();
      ctx.fillStyle = 'rgba(11,12,16,0.92)';
      ctx.fillRect(0, 0, E.W, E.H);
      Theme.title(ctx, 'Turn the device', E.W / 2, E.H / 2 - 10, 30, { color: c.ivory, align: 'center' });
      Theme.text(ctx, 'Landscape gives you the whole room.', E.W / 2, E.H / 2 + 26, {
        size: 13, color: c.parchment, align: 'center'
      });
      ctx.restore();
    }
  };

  VK.UI = UI;
})(window.VK = window.VK || {});
