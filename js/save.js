/* VELVET KNIFE — save.js
 * One versioned profile in localStorage. A corrupt, foreign or older save is
 * healed to defaults instead of throwing; migrations are explicit.
 */
(function (VK) {
  'use strict';

  var KEY = 'velvetknife.profile';
  var VERSION = 2;

  var DEFAULT_SETTINGS = {
    master: 0.85,
    music: 0.5,
    sfx: 0.8,
    shake: true,
    reducedMotion: false,
    contrast: false,
    subtitles: true,
    hints: true
  };

  function defaults() {
    return {
      version: VERSION,
      created: Date.now(),
      updated: Date.now(),
      // level index (0-based) -> { rank, time, detections, alarms, kills, takedowns, date }
      progress: {},
      unlocked: 1,
      hardUnlocked: false,
      settings: Object.assign({}, DEFAULT_SETTINGS),
      stats: { missions: 0, ghost: 0, silent: 0, messy: 0, kills: 0, time: 0, alarms: 0 },
      flags: { seenIntro: false, seenBrief: {}, seenTips: {} }
    };
  }

  function sanitize(raw) {
    var p = defaults();
    if (!raw || typeof raw !== 'object') return p;

    // v1 -> v2: v1 stored `levels` (array of rank strings) and `best` times.
    if (raw.version === 1 && raw.levels && typeof raw.levels === 'object') {
      Object.keys(raw.levels).forEach(function (k) {
        var rank = raw.levels[k];
        if (typeof rank === 'string') {
          p.progress[k] = { rank: rank, time: (raw.bestTimes && raw.bestTimes[k]) || 0, detections: 0, alarms: 0, kills: 0, takedowns: 0, date: 0 };
        }
      });
      raw.unlocked = Math.max(1, Object.keys(p.progress).length + 1);
      raw.hardUnlocked = !!raw.hardMode;
    }

    if (typeof raw.unlocked === 'number') p.unlocked = VK.Core.clamp(Math.floor(raw.unlocked), 1, 99);
    p.hardUnlocked = !!raw.hardUnlocked || !!raw.hardMode;
    p.created = typeof raw.created === 'number' ? raw.created : p.created;

    if (raw.settings && typeof raw.settings === 'object') {
      Object.keys(DEFAULT_SETTINGS).forEach(function (k) {
        var v = raw.settings[k];
        if (typeof v === 'number' && typeof DEFAULT_SETTINGS[k] === 'number') p.settings[k] = VK.Core.clamp(v, 0, 1);
        else if (typeof v === 'boolean' && typeof DEFAULT_SETTINGS[k] === 'boolean') p.settings[k] = v;
      });
    }

    if (raw.progress && typeof raw.progress === 'object') {
      Object.keys(raw.progress).forEach(function (k) {
        var r = raw.progress[k];
        if (!r || typeof r !== 'object') return;
        var rank = (r.rank === 'ghost' || r.rank === 'silent' || r.rank === 'messy') ? r.rank : 'messy';
        p.progress[k] = {
          rank: rank,
          time: Number(r.time) || 0,
          detections: Number(r.detections) || 0,
          alarms: Number(r.alarms) || 0,
          kills: Number(r.kills) || 0,
          takedowns: Number(r.takedowns) || 0,
          date: Number(r.date) || 0
        };
      });
      // Never trust an unlock count below recorded progress.
      var cleared = Object.keys(p.progress).length;
      if (p.unlocked < cleared + 1) p.unlocked = cleared + 1;
    }

    if (raw.stats && typeof raw.stats === 'object') {
      ['missions', 'ghost', 'silent', 'messy', 'kills', 'time', 'alarms'].forEach(function (k) {
        if (typeof raw.stats[k] === 'number' && isFinite(raw.stats[k])) p.stats[k] = raw.stats[k];
      });
    }
    if (raw.flags && typeof raw.flags === 'object') {
      p.flags.seenIntro = !!raw.flags.seenIntro;
      if (raw.flags.seenBrief && typeof raw.flags.seenBrief === 'object') {
        Object.keys(raw.flags.seenBrief).forEach(function (k) { p.flags.seenBrief[k] = !!raw.flags.seenBrief[k]; });
      }
      if (raw.flags.seenTips && typeof raw.flags.seenTips === 'object') {
        Object.keys(raw.flags.seenTips).forEach(function (k) { p.flags.seenTips[k] = !!raw.flags.seenTips[k]; });
      }
    }
    return p;
  }

  var RANK_VALUE = { messy: 1, silent: 2, ghost: 3 };

  var Save = {
    data: null,
    corrupt: false,
    rankValue: function (rank) { return RANK_VALUE[rank] || 0; },

    load: function () {
      var text = VK.Core.Storage.get(KEY);
      if (!text) { this.data = defaults(); this.persist(); return this.data; }
      var raw = null;
      try { raw = JSON.parse(text); } catch (e) { raw = null; this.corrupt = true; }
      if (!raw || typeof raw !== 'object') this.corrupt = true;
      if (raw && typeof raw.version === 'number' && raw.version > VERSION) this.corrupt = true;
      this.data = sanitize(raw);
      this.persist();
      return this.data;
    },

    persist: function () {
      if (!this.data) return;
      this.data.updated = Date.now();
      VK.Core.Storage.set(KEY, JSON.stringify(this.data));
    },

    reset: function () {
      this.data = defaults();
      this.corrupt = false;
      this.persist();
      return this.data;
    },

    settings: function () { return this.data.settings; },
    setting: function (k) { return this.data.settings[k]; },
    setSetting: function (k, v) {
      this.data.settings[k] = v;
      this.persist();
    },

    isUnlocked: function (index) { return index < this.data.unlocked; },
    result: function (index) { return this.data.progress[index] || null; },
    bestRank: function (index) { var r = this.result(index); return r ? r.rank : null; },
    bestTime: function (index) { var r = this.result(index); return r ? r.time : 0; },

    record: function (index, run) {
      var d = this.data;
      var prev = d.progress[index] || null;
      var better = !prev || RANK_VALUE[run.rank] > RANK_VALUE[prev.rank] ||
        (RANK_VALUE[run.rank] === RANK_VALUE[prev.rank] && run.time < prev.time);
      if (better) {
        d.progress[index] = {
          rank: run.rank,
          time: Math.round(run.time),
          detections: run.detections,
          alarms: run.alarms,
          kills: run.kills,
          takedowns: run.takedowns,
          date: Date.now()
        };
      }
      if (d.unlocked < index + 2) d.unlocked = Math.min(index + 2, VK.Levels.count);

      d.stats.missions++;
      d.stats[run.rank] = (d.stats[run.rank] || 0) + 1;
      d.stats.kills += run.kills;
      d.stats.time += Math.round(run.time);
      d.stats.alarms += run.alarms;

      var allClear = true;
      for (var i = 0; i < VK.Levels.order.length; i++) {
        if (!d.progress[i]) { allClear = false; break; }
      }
      if (allClear) d.hardUnlocked = true;
      this.persist();
      return { better: better, hardUnlocked: d.hardUnlocked, allClear: allClear };
    },

    markFlag: function (group, key) {
      if (!this.data.flags[group]) this.data.flags[group] = {};
      this.data.flags[group][key] = true;
      this.persist();
    },
    flag: function (group, key) {
      var g = this.data.flags[group];
      return !!(g && g[key]);
    }
  };

  VK.Save = Save;
  VK.Save.VERSION = VERSION;
  VK.Save.KEY = KEY;
  VK.Save.defaults = defaults;
})(window.VK = window.VK || {});
