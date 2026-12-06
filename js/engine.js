/* VELVET KNIFE — engine.js
 * Canvas sizing, camera, screen effects and drawing helpers. Nothing here
 * knows a rule of the game.
 */
(function (VK) {
  'use strict';
  var C = VK.Core;

  var Engine = {
    canvas: null,
    ctx: null,
    W: 0, H: 0, dpr: 1,
    reducedMotion: false,
    highContrast: false,
    time: 0,
    shakeT: 0, shakeAmp: 0, shakeX: 0, shakeY: 0,
    flashA: 0, flashColor: '#c8323f',
    _grain: null,
    _vignette: null,
    _vgW: 0, _vgH: 0
  };

  Engine.init = function (canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.resize();
    window.addEventListener('resize', function () { Engine.resize(); }, { passive: true });
    window.addEventListener('orientationchange', function () {
      setTimeout(function () { Engine.resize(); }, 120);
    });
    return this;
  };

  Engine.resize = function () {
    if (!this.canvas) return;
    var w = Math.max(320, window.innerWidth);
    var h = Math.max(240, window.innerHeight);
    var dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    this.W = w; this.H = h; this.dpr = dpr;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.canvas.style.width = w + 'px';
    this.canvas.style.height = h + 'px';
    this._vignette = null;
    document.documentElement.style.setProperty('--vh', h * 0.01 + 'px');
  };

  Engine.begin = function () {
    var ctx = this.ctx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    return ctx;
  };

  Engine.shake = function (amp, dur) {
    if (this.reducedMotion) return;
    this.shakeAmp = Math.max(this.shakeAmp, amp);
    this.shakeT = Math.max(this.shakeT, dur || 0.3);
  };

  Engine.flash = function (color, alpha, dur) {
    this.flashColor = color;
    this.flashA = Math.max(this.flashA, alpha);
    this.flashDur = dur || 0.4;
    this.flashT = 0;
  };

  Engine.update = function (dt) {
    this.time += dt;
    if (this.shakeT > 0) {
      this.shakeT -= dt;
      var k = Math.max(0, this.shakeT) * 12;
      this.shakeX = (Math.random() * 2 - 1) * this.shakeAmp * k;
      this.shakeY = (Math.random() * 2 - 1) * this.shakeAmp * k;
      if (this.shakeT <= 0) { this.shakeX = 0; this.shakeY = 0; this.shakeAmp = 0; }
    } else {
      this.shakeX = 0; this.shakeY = 0;
    }
    if (this.flashA > 0) {
      this.flashT = (this.flashT || 0) + dt;
      var d = this.flashDur || 0.4;
      if (this.flashT >= d) { this.flashA = 0; }
      else { this.flashA *= Math.max(0, 1 - dt / (d * 0.5)); }
    }
  };

  Engine.setReducedMotion = function (on) {
    this.reducedMotion = !!on;
  };
  Engine.setHighContrast = function (on) {
    this.highContrast = !!on;
  };

  /* -------------------------------------------------------------- camera */

  function Camera() {
    this.x = 0; this.y = 0;
    this.tx = 0; this.ty = 0;
    this.zoom = 1;
    this.look = 0;
  }
  Camera.prototype.snap = function (x, y) {
    this.x = this.tx = x; this.y = this.ty = y;
  };
  Camera.prototype.follow = function (x, y, dt, lambda) {
    var k = lambda || 6;
    this.tx = x; this.ty = y;
    this.x = C.damp(this.x, x, k, dt);
    this.y = C.damp(this.y, y, k, dt);
  };
  Camera.prototype.clampTo = function (worldW, worldH, viewW, viewH) {
    var halfW = viewW / (2 * this.zoom), halfH = viewH / (2 * this.zoom);
    if (worldW <= viewW / this.zoom) this.x = worldW / 2;
    else this.x = C.clamp(this.x, halfW, worldW - halfW);
    if (worldH <= viewH / this.zoom) this.y = worldH / 2;
    else this.y = C.clamp(this.y, halfH, worldH - halfH);
  };
  Camera.prototype.view = function (viewW, viewH) {
    return {
      x: this.x - viewW / (2 * this.zoom),
      y: this.y - viewH / (2 * this.zoom),
      w: viewW / this.zoom,
      h: viewH / this.zoom
    };
  };
  Camera.prototype.apply = function (ctx, viewW, viewH, zoomOverride) {
    var z = zoomOverride || this.zoom;
    ctx.setTransform(Engine.dpr * z, 0, 0, Engine.dpr * z,
      Engine.dpr * (viewW / 2 - this.x * z + Engine.shakeX),
      Engine.dpr * (viewH / 2 - this.y * z + Engine.shakeY));
  };
  Camera.prototype.screenToWorld = function (sx, sy, viewW, viewH) {
    return {
      x: (sx - viewW / 2) / this.zoom + this.x,
      y: (sy - viewH / 2) / this.zoom + this.y
    };
  };

  Engine.Camera = Camera;

  /* ------------------------------------------------------------- drawing */

  Engine.measure = function (str, size, opts) {
    var ctx = this.ctx;
    opts = opts || {};
    ctx.save();
    ctx.font = (opts.weight || 400) + ' ' + size + 'px ' + (opts.font || '"Georgia","Times New Roman",serif');
    var w = ctx.measureText(str).width;
    ctx.restore();
    return w;
  };

  Engine.wrap = function (str, maxWidth, size, opts) {
    var ctx = this.ctx;
    opts = opts || {};
    ctx.save();
    ctx.font = (opts.weight || 400) + ' ' + size + 'px ' + (opts.font || '"Georgia","Times New Roman",serif');
    var words = String(str).split(' ');
    var lines = [], line = '';
    for (var i = 0; i < words.length; i++) {
      var test = line ? line + ' ' + words[i] : words[i];
      if (ctx.measureText(test).width > maxWidth && line) {
        lines.push(line);
        line = words[i];
      } else line = test;
    }
    if (line) lines.push(line);
    ctx.restore();
    return lines;
  };

  /* Gold hairline frame used on panels and the HUD. */
  Engine.vignette = function (strength) {
    var ctx = this.ctx;
    if (!this._vignette || this._vgW !== this.W || this._vgH !== this.H) {
      var cx = this.W / 2, cy = this.H / 2;
      var g = ctx.createRadialGradient(cx, cy, Math.min(cx, cy) * 0.35, cx, cy, Math.max(cx, cy) * 1.15);
      g.addColorStop(0, 'rgba(0,0,0,0)');
      g.addColorStop(0.62, 'rgba(0,0,0,0.18)');
      g.addColorStop(1, 'rgba(0,0,0,0.82)');
      this._vignette = g;
      this._vgW = this.W; this._vgH = this.H;
    }
    ctx.save();
    ctx.globalAlpha = strength == null ? 1 : strength;
    ctx.fillStyle = this._vignette;
    ctx.fillRect(0, 0, this.W, this.H);
    ctx.restore();
  };

  Engine.grain = function (alpha) {
    if (this.reducedMotion) return;
    var ctx = this.ctx;
    if (!this._grain) {
      var size = 160;
      var c = document.createElement('canvas');
      c.width = c.height = size;
      var g2 = c.getContext('2d');
      var img = g2.createImageData(size, size);
      var rng = new C.RNG(7);
      for (var i = 0; i < img.data.length; i += 4) {
        var v = Math.floor(rng.next() * 255);
        img.data[i] = v; img.data[i + 1] = v; img.data[i + 2] = v;
        img.data[i + 3] = 255;
      }
      g2.putImageData(img, 0, 0);
      this._grain = ctx.createPattern(c, 'repeat');
    }
    ctx.save();
    ctx.globalAlpha = alpha == null ? 0.045 : alpha;
    ctx.globalCompositeOperation = 'overlay';
    var ox = Math.floor(Math.random() * 160), oy = Math.floor(Math.random() * 160);
    ctx.translate(-ox, -oy);
    ctx.fillStyle = this._grain;
    ctx.fillRect(0, 0, this.W + 160, this.H + 160);
    ctx.restore();
  };

  Engine.flashDraw = function () {
    if (this.flashA <= 0) return;
    var ctx = this.ctx;
    ctx.save();
    ctx.globalAlpha = Math.min(0.85, this.flashA);
    ctx.fillStyle = this.flashColor;
    ctx.fillRect(0, 0, this.W, this.H);
    ctx.restore();
  };

  VK.Engine = Engine;
})(window.VK = window.VK || {});
