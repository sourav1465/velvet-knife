/* VELVET KNIFE — audio.js
 * Every sound is synthesized at runtime with WebAudio. No audio files.
 * The score is a small generative scheduler that changes colour with the
 * environment and tightens when the alarm goes up.
 */
(function (VK) {
  'use strict';

  var A = {
    ready: false,
    ctx: null,
    master: null,
    musicBus: null,
    sfxBus: null,
    reverb: null,
    noise: null,
    alarm: false,
    env: 'manor',
    scoreOn: false,
    _timer: null,
    _nextNote: 0,
    _step: 0,
    _bpm: 62,
    _beat: 0,
    _lastStep: 0,
    _vol: { master: 0.85, music: 0.5, sfx: 0.8 }
  };

  function now() { return A.ctx ? A.ctx.currentTime : 0; }

  function makeNoiseBuffer(ctx, seconds) {
    var len = Math.floor(ctx.sampleRate * seconds);
    var buf = ctx.createBuffer(1, len, ctx.sampleRate);
    var d = buf.getChannelData(0);
    var seed = 1234567;
    for (var i = 0; i < len; i++) {
      seed = (seed * 16807) % 2147483647;
      d[i] = (seed / 2147483647) * 2 - 1;
    }
    return buf;
  }

  function makeImpulse(ctx, seconds, decay) {
    var rate = ctx.sampleRate, len = Math.floor(rate * seconds);
    var buf = ctx.createBuffer(2, len, rate);
    for (var ch = 0; ch < 2; ch++) {
      var d = buf.getChannelData(ch);
      for (var i = 0; i < len; i++) {
        d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
      }
    }
    return buf;
  }

  A.init = function () {
    if (A.ctx) return true;
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    try {
      var ctx = new AC();
      A.ctx = ctx;
      A.master = ctx.createGain();
      A.master.gain.value = A._vol.master;
      A.master.connect(ctx.destination);

      var comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -18;
      comp.knee.value = 22;
      comp.ratio.value = 3;
      comp.attack.value = 0.004;
      comp.release.value = 0.22;
      comp.connect(A.master);

      A.reverb = ctx.createConvolver();
      A.reverb.buffer = makeImpulse(ctx, 2.2, 2.6);
      var wet = ctx.createGain();
      wet.gain.value = 0.32;
      A.reverb.connect(wet);
      wet.connect(comp);

      A.musicBus = ctx.createGain();
      A.musicBus.gain.value = A._vol.music;
      A.musicBus.connect(comp);
      A.musicBus.connect(A.reverb);

      A.sfxBus = ctx.createGain();
      A.sfxBus.gain.value = A._vol.sfx;
      A.sfxBus.connect(comp);
      var sfxWet = ctx.createGain();
      sfxWet.gain.value = 0.14;
      A.sfxBus.connect(sfxWet);
      sfxWet.connect(A.reverb);

      A.noise = makeNoiseBuffer(ctx, 2);
      A.ready = true;
      return true;
    } catch (e) {
      A.ready = false;
      return false;
    }
  };

  A.resume = function () {
    if (!A.ctx) A.init();
    if (A.ctx && A.ctx.state === 'suspended') A.ctx.resume();
  };

  A.setVolumes = function (v) {
    A._vol.master = v.master;
    A._vol.music = v.music;
    A._vol.sfx = v.sfx;
    if (!A.ctx) return;
    var t = now();
    A.master.gain.setTargetAtTime(v.master, t, 0.05);
    A.musicBus.gain.setTargetAtTime(v.music * 0.9, t, 0.08);
    A.sfxBus.gain.setTargetAtTime(v.sfx, t, 0.05);
  };

  /* ---------------------------------------------------------------- voices */

  function envGain(level, attack, decay, when) {
    var g = A.ctx.createGain();
    var t = when;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, level), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    return g;
  }

  function noiseSrc(when, dur, rate) {
    var s = A.ctx.createBufferSource();
    s.buffer = A.noise;
    s.playbackRate.value = rate || 1;
    s.start(when, Math.random() * 1.5, dur);
    return s;
  }

  function filter(type, freq, q) {
    var f = A.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    if (q != null) f.Q.value = q;
    return f;
  }

  function blip(freq, dur, type, vol, when, glideTo) {
    var t = when || now();
    var o = A.ctx.createOscillator();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, t);
    if (glideTo) o.frequency.exponentialRampToValueAtTime(glideTo, t + dur);
    var g = envGain(vol || 0.12, 0.008, dur, t);
    o.connect(g); g.connect(A.sfxBus);
    o.start(t); o.stop(t + dur + 0.05);
  }

  function noiseHit(dur, freq, type, vol, when, rate) {
    var t = when || now();
    var n = noiseSrc(t, Math.min(dur + 0.02, 1.9), rate || 1);
    var f = filter(type || 'bandpass', freq || 1200, 0.9);
    var g = envGain(vol || 0.15, 0.004, dur, t);
    n.connect(f); f.connect(g); g.connect(A.sfxBus);
    n.stop(t + dur + 0.05);
  }

  var SFX = {
    stepSoft: function () { noiseHit(0.055, 420, 'lowpass', 0.05, 0, 0.8); },
    stepHard: function () { noiseHit(0.07, 700, 'bandpass', 0.11, 0, 1); },
    stepCrouch: function () { noiseHit(0.04, 300, 'lowpass', 0.028, 0, 0.7); },
    takedown: function () {
      var t = now();
      blip(120, 0.28, 'sine', 0.22, t, 52);
      noiseHit(0.16, 900, 'lowpass', 0.1, t + 0.01, 0.8);
      blip(70, 0.4, 'sine', 0.12, t + 0.04, 40);
    },
    garrote: function () {
      var t = now();
      noiseHit(0.22, 1400, 'bandpass', 0.05, t, 0.5);
      blip(90, 0.3, 'sine', 0.05, t + 0.05, 55);
      noiseHit(0.35, 300, 'lowpass', 0.03, t + 0.12, 0.5);
    },
    ready: function () {
      var t = now();
      blip(1760, 0.045, 'sine', 0.022, t);
      blip(2349, 0.07, 'sine', 0.016, t + 0.055);
    },
    knifeDraw: function () {
      var t = now();
      var o = A.ctx.createOscillator(); o.type = 'triangle';
      o.frequency.setValueAtTime(2400, t); o.frequency.exponentialRampToValueAtTime(4200, t + 0.12);
      var g = envGain(0.05, 0.004, 0.13, t);
      o.connect(g); g.connect(A.sfxBus); o.start(t); o.stop(t + 0.2);
      noiseHit(0.09, 3800, 'highpass', 0.03, t, 1.4);
    },
    glass: function () {
      var t = now();
      noiseHit(0.22, 5200, 'highpass', 0.11, t, 1.6);
      for (var i = 0; i < 4; i++) blip(2200 + Math.random() * 2600, 0.12 + Math.random() * 0.1, 'triangle', 0.035, t + i * 0.018);
    },
    door: function () {
      var t = now();
      noiseHit(0.18, 380, 'bandpass', 0.05, t, 0.5);
      blip(140, 0.18, 'sawtooth', 0.03, t, 90);
    },
    locked: function () {
      var t = now();
      blip(180, 0.05, 'square', 0.06, t);
      blip(140, 0.08, 'square', 0.05, t + 0.07);
    },
    key: function () {
      var t = now();
      blip(880, 0.18, 'triangle', 0.08, t);
      blip(1320, 0.24, 'sine', 0.05, t + 0.05);
    },
    pickup: function () {
      var t = now();
      blip(660, 0.1, 'sine', 0.06, t);
      blip(990, 0.16, 'sine', 0.045, t + 0.06);
    },
    click: function () { blip(520, 0.035, 'square', 0.035); noiseHit(0.02, 2000, 'highpass', 0.02, 0, 1.5); },
    hover: function () { blip(760, 0.02, 'sine', 0.015); },
    back: function () { blip(300, 0.06, 'sine', 0.035, 0, 220); },
    sting: function () {
      var t = now();
      blip(1500, 0.18, 'triangle', 0.06, t, 1100);
      blip(2250, 0.12, 'sine', 0.03, t + 0.02);
      noiseHit(0.12, 3000, 'highpass', 0.02, t, 1.3);
    },
    spotted: function () {
      var t = now();
      var o = A.ctx.createOscillator(); o.type = 'sawtooth';
      o.frequency.setValueAtTime(220, t); o.frequency.exponentialRampToValueAtTime(660, t + 0.35);
      var g = envGain(0.06, 0.01, 0.4, t);
      var f = filter('lowpass', 1400);
      o.connect(f); f.connect(g); g.connect(A.sfxBus); o.start(t); o.stop(t + 0.5);
      noiseHit(0.3, 500, 'bandpass', 0.04, t, 0.7);
    },
    radio: function () {
      var t = now();
      noiseHit(0.13, 1600, 'bandpass', 0.05, t, 1.2);
      blip(1200, 0.05, 'square', 0.025, t + 0.14);
      noiseHit(0.1, 1400, 'bandpass', 0.035, t + 0.2, 1);
    },
    shot: function () {
      var t = now();
      noiseHit(0.16, 900, 'lowpass', 0.2, t, 0.9);
      blip(90, 0.22, 'sine', 0.18, t, 46);
      noiseHit(0.3, 600, 'bandpass', 0.05, t + 0.02, 0.6);
    },
    silenced: function () {
      var t = now();
      noiseHit(0.09, 1500, 'lowpass', 0.13, t, 1.1);
      blip(140, 0.12, 'sine', 0.07, t, 70);
    },
    bodyDrop: function () {
      var t = now();
      blip(70, 0.25, 'sine', 0.11, t, 38);
      noiseHit(0.15, 380, 'lowpass', 0.06, t + 0.02, 0.6);
    },
    drag: function () { noiseHit(0.1, 260, 'lowpass', 0.02, 0, 0.6); },
    dash: function () {
      var t = now();
      noiseHit(0.13, 1700, 'bandpass', 0.05, t, 1.1);
      blip(320, 0.1, 'sine', 0.025, t, 170);
    },
    hit: function () {
      var t = now();
      noiseHit(0.07, 620, 'lowpass', 0.11, t, 0.9);
      blip(95, 0.1, 'sine', 0.08, t, 55);
    },
    hide: function () {
      var t = now();
      noiseHit(0.22, 600, 'bandpass', 0.05, t, 0.6);
      blip(80, 0.18, 'sine', 0.05, t + 0.05, 45);
    },
    smoke: function () {
      var t = now();
      var n = noiseSrc(t, 1.1, 0.7);
      var f = filter('bandpass', 900, 0.6);
      var g = A.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.08, t + 0.08);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 1.1);
      n.connect(f); f.connect(g); g.connect(A.sfxBus);
      n.stop(t + 1.2);
    },
    vent: function () {
      var t = now();
      noiseHit(0.2, 300, 'bandpass', 0.05, t, 0.5);
      blip(220, 0.1, 'triangle', 0.025, t + 0.05, 180);
    },
    heartbeat: function (vol) {
      var t = now();
      blip(52, 0.16, 'sine', vol || 0.07, t, 40);
      blip(46, 0.16, 'sine', (vol || 0.07) * 0.7, t + 0.18, 36);
    },
    alarm: function () {
      var t = now();
      // Restrained two-note klaxon: muted brass, not a siren.
      [0, 0.28, 0.56, 0.84].forEach(function (d, i) {
        var f = i % 2 === 0 ? 233 : 311;
        var o = A.ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f;
        var fl = filter('lowpass', 900, 2);
        var g = envGain(0.05, 0.02, 0.2, t + d);
        o.connect(fl); fl.connect(g); g.connect(A.sfxBus); o.start(t + d); o.stop(t + d + 0.3);
      });
    },
    success: function () {
      var t = now();
      [392, 494, 587, 784].forEach(function (f, i) {
        blip(f, 0.9, 'triangle', 0.055, t + i * 0.09);
        blip(f * 2, 0.6, 'sine', 0.02, t + i * 0.09);
      });
    },
    fail: function () {
      var t = now();
      blip(196, 1.1, 'sine', 0.12, t, 92);
      blip(146, 1.4, 'triangle', 0.05, t + 0.08, 70);
      noiseHit(0.5, 400, 'lowpass', 0.05, t, 0.5);
    },
    rank: function (n) {
      var t = now();
      var base = n >= 3 ? [523, 659, 784, 1046] : n === 2 ? [440, 554, 659] : [330, 392, 466];
      base.forEach(function (f, i) { blip(f, 0.7, 'triangle', 0.045, t + i * 0.1); });
    }
  };

  /* Pull the score under a kill, then let it back up. */
  A.duck = function (amount, seconds) {
    if (!A.ready) return;
    var t = now();
    A.musicBus.gain.cancelScheduledValues(t);
    A.musicBus.gain.setTargetAtTime(A._vol.music * 0.9 * A0duck(amount), t, 0.05);
    A.musicBus.gain.setTargetAtTime(A._vol.music * 0.9, t + (seconds || 1), 0.25);
  };

  function A0duck(amount) { return Math.max(0, Math.min(1, amount)); }

  A.sfx = function (name, opts) {
    if (!A.ready) return;
    var fn = SFX[name];
    if (!fn) return;
    try { fn(opts); } catch (e) { /* a missing node must never break the game */ }
  };

  /* --------------------------------------------------------------- the score */

  var SCALES = {
    manor: { root: 146.83, notes: [0, 2, 3, 5, 7, 8, 10], bass: [0, -5, -2], colour: 'felt' },
    club: { root: 130.81, notes: [0, 3, 5, 6, 7, 10], bass: [0, -2, 3], colour: 'jazz' },
    opera: { root: 164.81, notes: [0, 2, 3, 7, 8, 10], bass: [0, -4, -7], colour: 'strings' }
  };

  function midi(root, semis) { return root * Math.pow(2, semis / 12); }

  function pianoVoice(freq, when, dur, vol) {
    var t = when;
    var o1 = A.ctx.createOscillator(); o1.type = 'triangle';
    o1.frequency.value = freq;
    var o2 = A.ctx.createOscillator(); o2.type = 'sine';
    o2.frequency.value = freq * 2.002;
    var f = filter('lowpass', 1700, 0.4);
    var g = A.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o1.connect(f); o2.connect(f); f.connect(g); g.connect(A.musicBus);
    o1.start(t); o2.start(t); o1.stop(t + dur + 0.05); o2.stop(t + dur + 0.05);
  }

  function paddedString(freq, when, dur, vol) {
    var t = when;
    var f = filter('lowpass', 520, 0.7);
    var g = A.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + dur * 0.35);
    g.gain.linearRampToValueAtTime(0.0001, t + dur);
    [0, 3.5, -4].forEach(function (c) {
      var o = A.ctx.createOscillator(); o.type = 'sawtooth';
      o.frequency.value = freq; o.detune.value = c;
      o.connect(f); o.start(t); o.stop(t + dur + 0.1);
    });
    f.connect(g); g.connect(A.musicBus);
  }

  function bassPluck(freq, when, vol) {
    var t = when;
    var o = A.ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = freq;
    var g = A.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.55);
    o.connect(g); g.connect(A.musicBus); o.start(t); o.stop(t + 0.6);
  }

  function brush(when, vol) {
    var t = when;
    var n = noiseSrc(t, 0.16, 1);
    var f = filter('bandpass', 2400, 0.5);
    var g = A.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    n.connect(f); f.connect(g); g.connect(A.musicBus);
    n.stop(t + 0.2);
  }

  function schedule() {
    if (!A.scoreOn || !A.ready) return;
    var t = now();
    var horizon = t + 0.35;
    var sc = SCALES[A.env] || SCALES.manor;
    var stepDur = 60 / A._bpm / 4;

    while (A._nextNote < horizon) {
      var when = A._nextNote;
      var s = A._step;
      var bar = Math.floor(s / 16) % 8;
      var inBar = s % 16;
      var intensity = A.alarm ? 1 : 0;

      if (A.env === 'manor') {
        if (inBar === 0 || inBar === 8) {
          var chord = [0, 7, 12, 16][bar % 4];
          pianoVoice(midi(sc.root, chord), when, 2.4, 0.05);
          pianoVoice(midi(sc.root, chord + 3), when + 0.02, 2.0, 0.028);
          bassPluck(midi(sc.root / 2, sc.bass[bar % 3]), when, 0.06);
        }
        if (inBar === 6 || inBar === 12) {
          var n = sc.notes[Math.floor(Math.random() * sc.notes.length)];
          pianoVoice(midi(sc.root * 2, n + 12), when, 1.6, 0.022);
        }
        if (intensity && (inBar === 4 || inBar === 12)) {
          paddedString(midi(sc.root, sc.notes[0] + 12), when, stepDur * 3.5, 0.03);
        }
      } else if (A.env === 'club') {
        if (inBar === 0 || inBar === 6 || inBar === 10) {
          brush(when, 0.028);
        }
        if (inBar === 0 || inBar === 8) {
          bassPluck(midi(sc.root / 2, sc.bass[bar % 3]), when, 0.07);
          bassPluck(midi(sc.root / 2, sc.bass[bar % 3] + 7), when + 0.32, 0.04);
        }
        if (inBar === 4 || inBar === 14) {
          var n2 = sc.notes[(bar * 3 + inBar) % sc.notes.length];
          pianoVoice(midi(sc.root * 2, n2 + 12), when, 1.1, 0.024);
        }
        if (intensity && inBar % 4 === 0) {
          paddedString(midi(sc.root, 1 + 12), when, stepDur * 4, 0.024);
        }
      } else {
        if (inBar === 0) {
          paddedString(midi(sc.root, 0), when, stepDur * 16, 0.026);
          paddedString(midi(sc.root, 7), when, stepDur * 16, 0.016);
        }
        if (inBar === 4 || inBar === 12) {
          pianoVoice(midi(sc.root * 2, sc.notes[bar % sc.notes.length] + 12), when, 2.2, 0.026);
        }
        if (intensity && inBar === 8) {
          paddedString(midi(sc.root, 1), when, stepDur * 6, 0.02);
        }
      }
      A._step++;
      A._nextNote += stepDur;
      if (A.alarm && A._step % 4 === 0) {
        // A low clock under the alarm: restrained, not a siren.
        if (A._step % 8 === 0) blip(58, 0.2, 'sine', 0.05, when, 42);
      }
    }
  }

  A.startScore = function (env) {
    A.env = env || A.env;
    if (!A.ready) return;
    if (A.scoreOn) return;
    A.scoreOn = true;
    A._nextNote = now() + 0.2;
    A._step = 0;
    if (A._timer) clearInterval(A._timer);
    A._timer = setInterval(schedule, 120);
  };

  A.stopScore = function () {
    A.scoreOn = false;
    if (A._timer) { clearInterval(A._timer); A._timer = null; }
  };

  A.setAlarm = function (on) {
    A.alarm = !!on;
  };

  VK.Audio = A;
})(window.VK = window.VK || {});
