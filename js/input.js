/* VELVET KNIFE — input.js
 * Keyboard, mouse and a thumbstick + action pad for touch. One latched
 * press set, cleared once per rendered frame.
 */
(function (VK) {
  'use strict';

  var Input = {
    keys: Object.create(null),
    pressed: Object.create(null),
    released: Object.create(null),
    mouse: { x: 0, y: 0, down: false, moved: false },
    stick: { active: false, id: null, bx: 0, by: 0, x: 0, y: 0, dx: 0, dy: 0, mag: 0 },
    touch: { active: false, crouch: false },
    buttons: Object.create(null),
    buttonPressed: Object.create(null),
    taps: [],
    isTouch: false,
    anyInput: false,
    _lastMoveAngle: -Math.PI / 2,
    _canvas: null
  };

  var KEYMAP = {
    KeyW: 'up', ArrowUp: 'up',
    KeyS: 'down', ArrowDown: 'down',
    KeyA: 'left', ArrowLeft: 'left',
    KeyD: 'right', ArrowRight: 'right'
  };

  Input.init = function (canvas) {
    this._canvas = canvas;
    this.isTouch = (('ontouchstart' in window) || (navigator.maxTouchPoints > 0)) && matchMedia('(pointer: coarse)').matches;

    window.addEventListener('keydown', function (e) {
      if (e.repeat) { Input.anyInput = true; return; }
      var code = e.code;
      if (code === 'Tab' || code === 'Space' || code.indexOf('Arrow') === 0) e.preventDefault();
      Input.keys[code] = true;
      Input.pressed[code] = true;
      Input.anyInput = true;
    });
    window.addEventListener('keyup', function (e) {
      Input.keys[e.code] = false;
      Input.released[e.code] = true;
    });

    canvas.addEventListener('pointermove', function (e) {
      if (e.pointerType === 'touch') {
        var s = Input.stick;
        if (s.active && e.pointerId === s.id) {
          var dx = e.clientX - s.bx, dy = e.clientY - s.by;
          var len = Math.sqrt(dx * dx + dy * dy);
          var maxLen = 54;
          if (len > maxLen) { dx = dx / len * maxLen; dy = dy / len * maxLen; len = maxLen; }
          s.dx = dx; s.dy = dy; s.mag = Math.min(1, len / maxLen);
          s.x = s.bx + dx; s.y = s.by + dy;
        }
        return;
      }
      Input.mouse.x = e.clientX;
      Input.mouse.y = e.clientY;
      Input.mouse.moved = true;
    });

    canvas.addEventListener('pointerdown', function (e) {
      Input.anyInput = true;
      if (e.pointerType === 'touch') {
        Input.isTouch = true;
        if (Input.handleTouchDown(e)) return;
      }
      if (e.button === 0 || e.pointerType === 'touch') {
        Input.mouse.down = true;
        Input.mouse.x = e.clientX;
        Input.mouse.y = e.clientY;
        Input.taps.push({ x: e.clientX, y: e.clientY });
        if (Input.taps.length > 4) Input.taps.shift();
      }
    });

    window.addEventListener('pointerup', function (e) {
      if (e.pointerType === 'touch') {
        if (Input.stick.active && e.pointerId === Input.stick.id) {
          Input.stick.active = false;
          Input.stick.id = null;
          Input.stick.dx = Input.stick.dy = Input.stick.mag = 0;
        }
        for (var k in Input.buttons) {
          if (Input.buttons[k] && Input._buttonId && Input._buttonId[k] === e.pointerId) {
            Input.buttons[k] = false;
          }
        }
        Input.mouse.down = false;
        return;
      }
      if (e.button === 0) Input.mouse.down = false;
    });

    canvas.addEventListener('pointercancel', function (e) {
      if (e.pointerType === 'touch') {
        Input.stick.active = false;
        Input.stick.dx = Input.stick.dy = Input.stick.mag = 0;
        Input.touch.crouch = false;
        for (var k in Input.buttons) Input.buttons[k] = false;
      }
    });

    canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });

    window.addEventListener('blur', function () {
      for (var k in Input.keys) Input.keys[k] = false;
      Input.mouse.down = false;
      Input.stick.active = false;
      Input.stick.dx = Input.stick.dy = Input.stick.mag = 0;
    });
  };

  /* One thumb owns the left; the right hand gets one large action plate and
   * three small ones. Everything sits inside 844×390. */
  Input.layout = function (W, H) {
    var r = Math.max(26, Math.min(34, Math.min(W, H) * 0.062));
    var ax = W - r - 26;
    var ay = H - r - 26;
    return {
      interact: { x: ax, y: ay, r: r },
      dash: { x: ax - r * 2.2, y: ay, r: r * 0.76 },
      crouch: { x: ax, y: ay - r * 2.2, r: r * 0.76 },
      throw: { x: ax - r * 2.2, y: ay - r * 2.2, r: r * 0.76 },
      pause: { x: W - 26, y: 26, r: 17 },
      stick: { x: 82, y: H - 84, r: Math.min(58, H * 0.15) }
    };
  };

  Input.handleTouchDown = function (e) {
    // The plates and the stick belong to the floor, not to a menu.
    if (!VK.Game || VK.Game.state !== 'play') return false;
    var W = window.innerWidth, H = window.innerHeight;
    var L = Input.layout(W, H);
    var x = e.clientX, y = e.clientY;
    var keys = ['interact', 'dash', 'crouch', 'throw', 'pause'];
    for (var i = 0; i < keys.length; i++) {
      var b = L[keys[i]];
      var dx = x - b.x, dy = y - b.y;
      if (dx * dx + dy * dy <= (b.r + 14) * (b.r + 14)) {
        Input.buttons[keys[i]] = true;
        Input.buttonPressed[keys[i]] = true;
        Input._buttonId = Input._buttonId || {};
        Input._buttonId[keys[i]] = e.pointerId;
        if (keys[i] === 'crouch') Input.touch.crouch = !Input.touch.crouch;
        return true;
      }
    }
    if (x < W * 0.46 && y > H * 0.24) {
      var s = Input.stick;
      s.active = true;
      s.id = e.pointerId;
      s.bx = x; s.by = y; s.x = x; s.y = y;
      s.dx = s.dy = 0; s.mag = 0;
      return true;
    }
    return false;
  };

  Input.axis = function () {
    var x = 0, y = 0;
    if (this.keys.KeyA || this.keys.ArrowLeft) x -= 1;
    if (this.keys.KeyD || this.keys.ArrowRight) x += 1;
    if (this.keys.KeyW || this.keys.ArrowUp) y -= 1;
    if (this.keys.KeyS || this.keys.ArrowDown) y += 1;
    if (this.stick.active) {
      var m = Math.max(0.001, Math.hypot(this.stick.dx, this.stick.dy));
      if (m > 6) {
        x += this.stick.dx / m * Math.min(1, m / 54);
        y += this.stick.dy / m * Math.min(1, m / 54);
      }
    }
    var len = Math.hypot(x, y);
    if (len > 1) { x /= len; y /= len; }
    if (x || y) this._lastMoveAngle = Math.atan2(y, x);
    return { x: x, y: y, len: Math.min(1, len) };
  };

  Input.lastMoveAngle = function () { return this._lastMoveAngle; };

  Input.crouch = function () {
    if (this.keys.ControlLeft || this.keys.ControlRight || this.keys.KeyC) {
      return true;
    }
    return this.touch.crouch;
  };

  Input.running = function () {
    return !!(this.keys.ShiftLeft || this.keys.ShiftRight);
  };

  Input.down = function (code) { return !!this.keys[code]; };
  Input.pressedNow = function (code) { return !!(this._stepPressed && this._stepPressed[code]); };
  Input.btn = function (name) { return !!this.buttons[name]; };
  Input.btnPressed = function (name) { return !!(this._stepButtons && this._stepButtons[name]); };

  Input.actionPressed = function () {
    // Interact / takedown: E, Space, or the touch pad.
    return this.pressedNow('KeyE') || this.pressedNow('Space') || this.btnPressed('interact');
  };

  Input.actionHeld = function () {
    return !!(this.keys.KeyE || this.keys.Space || this.buttons.interact);
  };
  Input.throwPressed = function () { return this.pressedNow('KeyQ') || this.btnPressed('throw'); };
  Input.pausePressed = function () { return this.pressedNow('Escape') || this.pressedNow('KeyP') || this.btnPressed('pause'); };
  Input.crouchPressed = function () { return this.pressedNow('KeyC') || this.pressedNow('ControlLeft') || this.btnPressed('crouch'); };
  Input.dashHeld = function () {
    return !!(this.keys.ShiftLeft || this.keys.ShiftRight || this.buttons.dash);
  };
  Input.retryPressed = function () {
    return this.pressedNow('KeyR') || this.pressedNow('Enter') || this.pressedNow('Space') || this.pressedNow('KeyE');
  };
  Input.confirmPressed = function () {
    return this.pressedNow('Enter') || this.pressedNow('Space') || this.pressedNow('KeyE');
  };

  Input.consumeTap = function () {
    if (!this.taps.length) return null;
    return this.taps.shift();
  };
  Input.peekTap = function () { return this.taps[0] || null; };

  Input.pointer = function (camera, W, H) {
    if (this.isTouch) {
      return { x: 0, y: 0, angle: this._lastMoveAngle };
    }
    if (camera) {
      var w = camera.screenToWorld(this.mouse.x, this.mouse.y, W, H);
      return { x: w.x, y: w.y };
    }
    return { x: this.mouse.x, y: this.mouse.y };
  };

  /* Input events arrive between frames, and sometimes while a frame is still
   * drawing. The step snapshot is taken at the top of the simulation step and
   * the live set is emptied there, so a press that lands mid-frame is always
   * seen by the next step instead of being wiped before anyone reads it. */
  Input.beginStep = function () {
    this._stepPressed = this.pressed;
    this._stepReleased = this.released;
    this._stepButtons = this.buttonPressed;
    this.pressed = Object.create(null);
    this.released = Object.create(null);
    this.buttonPressed = Object.create(null);
  };

  Input.endFrame = function () {
    this.mouse.moved = false;
  };

  VK.Input = Input;
})(window.VK = window.VK || {});
