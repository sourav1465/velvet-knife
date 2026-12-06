/* VELVET KNIFE — theme.js
 * The single source of palette, type, spacing and the few primitives every
 * screen draws with. Docs/00-art-direction.md is the contract this implements.
 */
(function (VK) {
  'use strict';

  var C = VK.Core;
  var E = VK.Engine;

  var colors = {
    ink: '#0B0C10',
    coal: '#12141A',
    slate: '#1B1E26',
    wire: '#2A2E38',
    ivory: '#EDE6D6',
    parchment: '#B7AD9A',
    ash: '#7C7768',
    brass: '#A98442',
    gold: '#D6B26A',
    blood: '#9E2530',
    wine: '#43151D',
    steel: '#7F93A8',
    sage: '#8FA383'
  };

  /* The environment is a value ladder, not a colour scheme: shadow < wall <
   * floor, with the lamp light climbing on top. Floors stay close to the art
   * sheet so a lit pool reads as light rather than as paint. */
  var env = {
    manor: {
      floor: '#3E2F22', floorAlt: '#46362A', carpet: '#4A1820', carpetAlt: '#531B24',
      wall: '#12141A', wallTop: '#20242E', trim: '#C09A48', trimDim: '#7A6230',
      accent: '#E6DCC6', glow: '#FFCF8A', dust: '#C9A227'
    },
    club: {
      floor: '#3B232C', floorAlt: '#452A34', carpet: '#4E1523', carpetAlt: '#5A1829',
      wall: '#121016', wallTop: '#221A21', trim: '#C49B52', trimDim: '#77592B',
      accent: '#F0DCB4', glow: '#FFB074', dust: '#C9873A'
    },
    opera: {
      floor: '#333B4B', floorAlt: '#3C4557', carpet: '#2E2748', carpetAlt: '#373052',
      wall: '#0F141E', wallTop: '#1E2532', trim: '#CEC197', trimDim: '#7E7454',
      accent: '#DFE6EF', glow: '#A9C4E6', dust: '#B9C8DD'
    }
  };

  var S = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32, xxxl: 48, huge: 64, giant: 96 };

  var FAMILY = {
    display: '"Playfair Display","Bodoni MT",Georgia,"Times New Roman",serif',
    ui: '"IBM Plex Sans","Helvetica Neue",Arial,sans-serif',
    mono: '"IBM Plex Mono","SFMono-Regular",Menlo,Consolas,monospace'
  };

  var Theme = {
    c: colors,
    env: env,
    S: S,
    family: FAMILY,

    font: function (face, size, weight) {
      if (face === 'display') return (weight || 700) + ' ' + size + 'px ' + FAMILY.display;
      if (face === 'mono') return (weight || 500) + ' ' + size + 'px ' + FAMILY.mono;
      return (weight || 400) + ' ' + size + 'px ' + FAMILY.ui;
    },

    /* Panel: flat coal, one brass hairline, no shadow. */
    panel: function (ctx, x, y, w, h, opts) {
      opts = opts || {};
      ctx.save();
      ctx.fillStyle = opts.fill || colors.coal;
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = opts.stroke || C.rgba(colors.brass, opts.strokeAlpha == null ? 0.38 : opts.strokeAlpha);
      ctx.lineWidth = 1;
      ctx.strokeRect(Math.round(x) + 0.5, Math.round(y) + 0.5, Math.round(w) - 1, Math.round(h) - 1);
      if (opts.rule) {
        ctx.strokeStyle = C.rgba(colors.wire, 1);
        ctx.beginPath();
        ctx.moveTo(x + 1, Math.round(y + opts.rule) + 0.5);
        ctx.lineTo(x + w - 1, Math.round(y + opts.rule) + 0.5);
        ctx.stroke();
      }
      ctx.restore();
    },

    rule: function (ctx, x, y, w, opts) {
      opts = opts || {};
      ctx.save();
      ctx.strokeStyle = opts.color || C.rgba(colors.wire, 1);
      ctx.lineWidth = opts.width || 1;
      ctx.beginPath();
      ctx.moveTo(Math.round(x) + 0.5, Math.round(y) + 0.5);
      ctx.lineTo(Math.round(x + w) + 0.5, Math.round(y) + 0.5);
      ctx.stroke();
      ctx.restore();
    },

    label: function (ctx, text, x, y, opts) {
      opts = opts || {};
      ctx.save();
      ctx.font = Theme.font('ui', opts.size || 11, 500);
      try { ctx.letterSpacing = (opts.spacing == null ? 1.7 : opts.spacing) + 'px'; } catch (e) { /* fall back */ }
      ctx.fillStyle = opts.color || colors.ash;
      ctx.textAlign = opts.align || 'left';
      ctx.textBaseline = 'alphabetic';
      if (opts.alpha != null) ctx.globalAlpha = opts.alpha;
      ctx.fillText(String(text).toUpperCase(), x, y);
      ctx.restore();
    },

    text: function (ctx, text, x, y, opts) {
      opts = opts || {};
      ctx.save();
      ctx.font = Theme.font(opts.face || 'ui', opts.size || 15, opts.weight || 400);
      if (opts.italic) ctx.font = 'italic ' + Theme.font(opts.face || 'display', opts.size || 15, 400);
      if (opts.spacing) { try { ctx.letterSpacing = opts.spacing + 'px'; } catch (e) { /* fall back */ } }
      ctx.fillStyle = opts.color || colors.parchment;
      ctx.textAlign = opts.align || 'left';
      ctx.textBaseline = opts.baseline || 'alphabetic';
      if (opts.alpha != null) ctx.globalAlpha = opts.alpha;
      ctx.fillText(String(text), x, y);
      ctx.restore();
    },

    title: function (ctx, text, x, y, size, opts) {
      opts = opts || {};
      ctx.save();
      ctx.font = Theme.font('display', size, opts.weight || 700);
      try { ctx.letterSpacing = (opts.spacing || 0) + 'px'; } catch (e) { /* fall back */ }
      ctx.fillStyle = opts.color || colors.ivory;
      ctx.textAlign = opts.align || 'left';
      ctx.textBaseline = opts.baseline || 'alphabetic';
      if (opts.alpha != null) ctx.globalAlpha = opts.alpha;
      ctx.fillText(String(text), x, y);
      ctx.restore();
    },

    rankColor: function (rank) {
      return rank === 'ghost' ? colors.gold : rank === 'silent' ? colors.sage : colors.parchment;
    },

    /* 16px icon set, 1.5px strokes. The fixed list from the art sheet. */
    icon: function (ctx, name, x, y, size, color) {
      var s = size / 16;
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(s, s);
      ctx.strokeStyle = color || colors.parchment;
      ctx.fillStyle = color || colors.parchment;
      ctx.lineWidth = 1.5;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      switch (name) {
        case 'knife':
          ctx.moveTo(3, 13); ctx.lineTo(11, 5); ctx.lineTo(13, 3); ctx.lineTo(12.6, 6.4); ctx.lineTo(5, 14); ctx.closePath();
          ctx.stroke();
          ctx.beginPath(); ctx.moveTo(3, 13); ctx.lineTo(5.5, 13); ctx.moveTo(3, 13); ctx.lineTo(3, 10.5);
          ctx.stroke();
          break;
        case 'coin':
          ctx.arc(8, 8, 5, 0, Math.PI * 2); ctx.stroke();
          ctx.beginPath(); ctx.arc(8, 8, 1.6, 0, Math.PI * 2); ctx.stroke();
          break;
        case 'smoke':
          ctx.arc(6, 9, 3.2, 0, Math.PI * 2); ctx.stroke();
          ctx.beginPath(); ctx.arc(10.5, 7, 3.4, 0, Math.PI * 2); ctx.stroke();
          ctx.beginPath(); ctx.arc(8.5, 11.5, 2.6, 0, Math.PI * 2); ctx.stroke();
          break;
        case 'pistol':
          ctx.moveTo(2.5, 6); ctx.lineTo(13.5, 6); ctx.lineTo(13.5, 8.5); ctx.lineTo(8, 8.5);
          ctx.lineTo(6.5, 13.5); ctx.lineTo(4.5, 13.5); ctx.lineTo(5.5, 8.5); ctx.lineTo(2.5, 8.5); ctx.closePath();
          ctx.stroke();
          break;
        case 'key':
          ctx.arc(5, 5.5, 2.6, 0, Math.PI * 2); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(6.9, 7.4); ctx.lineTo(12.5, 13); ctx.moveTo(10.2, 10.7); ctx.lineTo(11.7, 9.2);
          ctx.stroke();
          break;
        case 'door':
          ctx.rect(3.5, 2.5, 9, 11); ctx.stroke();
          ctx.beginPath(); ctx.arc(10, 8, 0.9, 0, Math.PI * 2); ctx.fill();
          break;
        case 'vent':
          ctx.rect(2.5, 4.5, 11, 7); ctx.stroke();
          for (var i = 0; i < 4; i++) { ctx.beginPath(); ctx.moveTo(4.5, 6.5 + i * 1.4); ctx.lineTo(11.5, 6.5 + i * 1.4); ctx.stroke(); }
          break;
        case 'eye':
          ctx.moveTo(2, 8); ctx.quadraticCurveTo(8, 2.5, 14, 8); ctx.quadraticCurveTo(8, 13.5, 2, 8); ctx.stroke();
          ctx.beginPath(); ctx.arc(8, 8, 2, 0, Math.PI * 2); ctx.stroke();
          break;
        case 'body':
          ctx.moveTo(3.5, 12.5); ctx.quadraticCurveTo(8, 4.5, 12.5, 12.5); ctx.stroke();
          ctx.beginPath(); ctx.arc(8, 6, 1.7, 0, Math.PI * 2); ctx.stroke();
          break;
        case 'exit':
          ctx.rect(3, 2.5, 6.5, 11); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(9.5, 8); ctx.lineTo(14, 8); ctx.moveTo(12, 6); ctx.lineTo(14, 8); ctx.lineTo(12, 10);
          ctx.stroke();
          break;
        case 'sound':
          ctx.moveTo(3, 6); ctx.lineTo(6, 6); ctx.lineTo(9.5, 3); ctx.lineTo(9.5, 13); ctx.lineTo(6, 10); ctx.lineTo(3, 10); ctx.closePath();
          ctx.stroke();
          ctx.beginPath(); ctx.arc(9.5, 8, 3.4, -0.9, 0.9); ctx.stroke();
          break;
        default:
          ctx.arc(8, 8, 4, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.restore();
    }
  };

  /* The canvas draws type itself, so the faces must be resident before the
     first frame. A rejected font load still resolves; the fallback is a
     deliberate part of each stack. */
  Theme.loadFonts = function () {
    if (!document.fonts || !document.fonts.load) return Promise.resolve();
    return Promise.all([
      document.fonts.load('700 64px "Playfair Display"'),
      document.fonts.load('italic 400 20px "Playfair Display"'),
      document.fonts.load('400 15px "IBM Plex Sans"'),
      document.fonts.load('500 11px "IBM Plex Sans"'),
      document.fonts.load('600 12px "IBM Plex Sans"'),
      document.fonts.load('500 12px "IBM Plex Mono"')
    ]).catch(function () { return null; });
  };

  VK.Theme = Theme;
})(window.VK = window.VK || {});
