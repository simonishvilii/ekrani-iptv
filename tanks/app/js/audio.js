/*
 * Sound, all synthesised with Web Audio (no sound files): shots, hits on brick and steel, explosions,
 * bonuses, the engines of the players' tanks, alarms and short original fanfares.
 */
var Sfx = (function () {
  'use strict';

  var ctx = null, master = null, noise = null, engines = [];

  function init() {
    if (ctx) return true;
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    try { ctx = new AC(); } catch (e) { return false; }
    master = ctx.createGain();
    master.gain.value = 0.55;
    var comp = ctx.createDynamicsCompressor();
    master.connect(comp); comp.connect(ctx.destination);
    var len = ctx.sampleRate, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    noise = buf;
    return true;
  }
  function resume() { if (ctx && ctx.state === 'suspended') ctx.resume(); }

  function tone(type, f0, f1, dur, vol, when) {
    if (!ctx) return;
    var t = ctx.currentTime + (when || 0), o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t);
    if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.03);
  }
  function burst(type, f0, f1, dur, vol, when, q) {
    if (!ctx) return;
    var t = ctx.currentTime + (when || 0), s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noise; f.type = type; f.frequency.setValueAtTime(f0, t);
    if (f1 && f1 !== f0) f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    if (q) f.Q.value = q;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(master); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.03);
  }
  function melody(notes, step, type, vol) {
    // notes: semitones from A4 (null = rest)
    for (var i = 0; i < notes.length; i++) {
      if (notes[i] === null) continue;
      var f = 440 * Math.pow(2, notes[i] / 12);
      tone(type || 'square', f, f, step * 0.95, vol || 0.12, i * step);
      tone('triangle', f / 2, f / 2, step * 0.95, (vol || 0.12) * 0.8, i * step);
    }
  }

  /* the engine of a player's tank: a low rumble that rises when it moves */
  function Engine() {
    this.o = ctx.createOscillator(); this.o.type = 'sawtooth'; this.o.frequency.value = 42;
    this.o2 = ctx.createOscillator(); this.o2.type = 'square'; this.o2.frequency.value = 21;
    this.f = ctx.createBiquadFilter(); this.f.type = 'lowpass'; this.f.frequency.value = 180; this.f.Q.value = 3;
    this.g = ctx.createGain(); this.g.gain.value = 0;
    var g2 = ctx.createGain(); g2.gain.value = 0.5;
    this.o.connect(this.f); this.o2.connect(g2); g2.connect(this.f); this.f.connect(this.g); this.g.connect(master);
    this.o.start(); this.o2.start();
  }
  Engine.prototype.set = function (on, moving, vol) {
    var t = ctx.currentTime;
    this.o.frequency.setTargetAtTime(moving ? 58 : 40, t, 0.12);
    this.o2.frequency.setTargetAtTime(moving ? 29 : 20, t, 0.12);
    this.f.frequency.setTargetAtTime(moving ? 320 : 170, t, 0.12);
    this.g.gain.setTargetAtTime(on ? (moving ? 0.11 : 0.05) * vol : 0, t, 0.1);
  };
  function engine(i) {
    if (!ctx) return null;
    while (engines.length <= i) engines.push(new Engine());
    return engines[i];
  }
  function silence() { if (ctx) engines.forEach(function (e) { e.g.gain.setTargetAtTime(0, ctx.currentTime, 0.05); }); }

  return {
    init: init, resume: resume, engine: engine, silence: silence,
    state: function () { return ctx ? ctx.state : 'none'; },
    shot: function (fast) { tone('square', fast ? 1300 : 1000, 180, 0.09, 0.07); burst('bandpass', 2500, 600, 0.08, 0.12, 0, 1.5); },
    brick: function () { burst('lowpass', 1400, 300, 0.14, 0.32); tone('triangle', 160, 70, 0.1, 0.12); },
    steel: function () { tone('square', 1900, 1500, 0.07, 0.05); tone('sine', 2700, 2600, 0.16, 0.06); burst('highpass', 4000, 4000, 0.05, 0.08); },
    wall: function () { burst('lowpass', 700, 200, 0.1, 0.18); },
    armor: function () { tone('square', 620, 300, 0.09, 0.08); tone('sine', 1500, 1400, 0.12, 0.07); burst('bandpass', 1800, 900, 0.1, 0.15, 0, 3); },
    boom: function (big) {
      burst('lowpass', big ? 1200 : 1600, 60, big ? 1.1 : 0.55, big ? 0.9 : 0.6);
      tone('sine', big ? 110 : 140, 30, big ? 0.7 : 0.35, big ? 0.6 : 0.4);
    },
    cancel: function () { tone('sine', 2400, 3200, 0.12, 0.09); tone('sine', 3600, 4200, 0.1, 0.05, 0.03); burst('highpass', 5000, 5000, 0.06, 0.08); },
    deflect: function () { tone('sine', 1800, 900, 0.18, 0.08); },
    power: function () { melody([7, 11, 14, 19], 0.06, 'square', 0.06); },
    pick: function () { melody([3, 7, 10, 15, 19], 0.055, 'square', 0.08); },
    life: function () { melody([10, 14, 17, 22, null, 22], 0.08, 'square', 0.08); },
    star: function () { melody([5, 9, 12, 17, 21], 0.05, 'triangle', 0.14); },
    freeze: function () { melody([24, 19, 15, 12, 7], 0.06, 'sine', 0.12); },
    fort: function () { for (var i = 0; i < 4; i++) { tone('square', 900 + i * 120, 700 + i * 120, 0.06, 0.05, i * 0.08); burst('highpass', 3000, 3000, 0.04, 0.06, i * 0.08); } },
    alarm: function () { tone('square', 880, 880, 0.16, 0.07); tone('square', 660, 660, 0.16, 0.07, 0.18); tone('square', 880, 880, 0.16, 0.07, 0.36); },
    baseDown: function () { burst('lowpass', 900, 40, 2, 0.9); melody([0, -2, -5, -9, -12], 0.16, 'sawtooth', 0.07); },
    spawn: function () { tone('sine', 500, 1500, 0.25, 0.05); },
    beep: function (hi) { tone('square', hi ? 880 : 440, hi ? 880 : 440, hi ? 0.4 : 0.15, 0.1); },
    start: function () { melody([0, 0, 3, 5, null, 3, 5, 7, 10, null, 12, 12], 0.1, 'square', 0.07); },
    win: function () { melody([0, 4, 7, 12, null, 7, 12, null, 16, 16, 16], 0.11, 'square', 0.08); },
    lose: function () { melody([7, 6, 5, 4, null, 0, -5], 0.16, 'triangle', 0.13); }
  };
})();
