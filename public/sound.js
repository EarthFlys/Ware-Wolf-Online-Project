// ================== ระบบเสียง: สร้างเพลงและเสียงประกอบสดด้วย Web Audio (ไม่ต้องใช้ไฟล์เสียง) ==================
const Sound = (() => {
  const AC = window.AudioContext || window.webkitAudioContext;
  const VOL = 0.8;
  let ctx = null, master, music, sfx, verb, noiseBuf;
  let mode = 'lobby', playing = null, timer = null, step = 0, next = 0, drones = [];
  let muted = localStorage.getItem('ww_mute') === '1';

  const mf = (m) => 440 * 2 ** ((m - 69) / 12); // MIDI note → Hz
  const rnd = (a) => a[Math.floor(Math.random() * a.length)];
  const now = () => ctx.currentTime;

  function init() {
    if (ctx || !AC) return;
    ctx = new AC();
    const comp = ctx.createDynamicsCompressor(); comp.connect(ctx.destination);
    master = ctx.createGain(); master.gain.value = muted ? 0 : VOL; master.connect(comp);
    music = ctx.createGain(); music.gain.value = 0.5; music.connect(master);
    sfx = ctx.createGain(); sfx.gain.value = 0.9; sfx.connect(master);
    const conv = ctx.createConvolver(); conv.buffer = impulse(3);
    verb = ctx.createGain(); verb.gain.value = 0.5; verb.connect(conv); conv.connect(master);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  function impulse(sec) {
    const len = ctx.sampleRate * sec, b = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3; }
    return b;
  }
  function out(node, bus, wet) {
    node.connect(bus);
    if (wet) { const s = ctx.createGain(); s.gain.value = wet; node.connect(s); s.connect(verb); }
  }
  function env(g, t, v, a, d) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(v, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + d);
  }

  // ---------- ตัวสร้างเสียงพื้นฐาน ----------
  function tone({ f, t = now(), d = .5, type = 'sine', v = .2, a = .01, fEnd, lp, bus = music, wet = .25 }) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t);
    if (fEnd) o.frequency.exponentialRampToValueAtTime(fEnd, t + d);
    let n = o;
    if (lp) { const fl = ctx.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = lp; o.connect(fl); n = fl; }
    n.connect(g); env(g, t, v, a, d); out(g, bus, wet);
    o.start(t); o.stop(t + d + .05);
  }
  function noise({ t = now(), d = .3, v = .3, a = .005, type = 'lowpass', f = 1000, fEnd, q = 1, bus = sfx, wet = .2 }) {
    const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
    const fl = ctx.createBiquadFilter(); fl.type = type; fl.Q.value = q; fl.frequency.setValueAtTime(f, t);
    if (fEnd) fl.frequency.exponentialRampToValueAtTime(fEnd, t + d);
    const g = ctx.createGain(); s.connect(fl); fl.connect(g); env(g, t, v, a, d); out(g, bus, wet);
    s.start(t, Math.random()); s.stop(t + d + .05);
  }
  const pluck = (m, t, v = .08, d = .8) => { tone({ f: mf(m), t, d, type: 'triangle', v, wet: .35 }); tone({ f: mf(m + 12), t, d: d * .4, v: v * .3, wet: .3 }); };
  const bell = (m, t, v = .1, bus = music) => [1, 2.76, 5.4].forEach((r, i) => tone({ f: mf(m) * r, t, d: 2.5 / (i + 1), v: v / (i + 1), bus, wet: .6 }));
  const pad = (ms, t, d, v = .03) => ms.forEach((m) => tone({ f: mf(m), t, d, type: 'sawtooth', v, a: d * .3, lp: 700, wet: .5 }));
  const thump = (t, v = .5) => tone({ f: 80, fEnd: 35, t, d: .25, v, wet: .05 });
  const shaker = (t, v = .03) => noise({ t, d: .06, v, type: 'highpass', f: 6000, bus: music, wet: 0 });
  const tick = (t = now(), v = .08) => tone({ f: 1800, t, d: .04, type: 'square', v, bus: sfx, wet: 0 });
  const boom = (t = now(), v = .8) => { tone({ f: 110, fEnd: 28, t, d: 1.6, v, bus: sfx, wet: .3 }); noise({ t, d: 1.2, v: v * .5, f: 400, fEnd: 60 }); };

  // เสียงหมาป่าหอน
  function howl(t = now() + .05, k = 1) {
    const d = 3, g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(.22, t + .35);
    g.gain.setValueAtTime(.22, t + 2.1); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1000 * k; bp.Q.value = .9;
    const vib = ctx.createOscillator(), vg = ctx.createGain(); vib.frequency.value = 5; vg.gain.value = 7; vib.connect(vg);
    [[1, 'sawtooth', 1], [2, 'sine', .4]].forEach(([mul, type, lvl]) => {
      const o = ctx.createOscillator(), f = o.frequency, lg = ctx.createGain(); o.type = type;
      f.setValueAtTime(330 * k * mul, t); f.exponentialRampToValueAtTime(560 * k * mul, t + .6);
      f.linearRampToValueAtTime(590 * k * mul, t + 2); f.exponentialRampToValueAtTime(360 * k * mul, t + d);
      vg.connect(f); lg.gain.value = lvl; o.connect(lg); lg.connect(bp); o.start(t); o.stop(t + d + .1);
    });
    vib.start(t); vib.stop(t + d + .1);
    bp.connect(g); out(g, sfx, .9);
  }
  // เสียงขู่คำราม
  function growl(t = now(), d = 1.4) {
    const o = ctx.createOscillator(); o.type = 'sawtooth';
    o.frequency.setValueAtTime(75, t); o.frequency.linearRampToValueAtTime(55, t + d);
    const am = ctx.createOscillator(), amg = ctx.createGain(), g = ctx.createGain(), e = ctx.createGain();
    am.type = 'square'; am.frequency.value = 24; amg.gain.value = .5; g.gain.value = .5; am.connect(amg); amg.connect(g.gain);
    const fl = ctx.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = 500;
    env(e, t, .4, .15, d); o.connect(fl); fl.connect(g); g.connect(e); out(e, sfx, .3);
    noise({ t, d, v: .12, f: 350, a: .15 });
    o.start(t); am.start(t); o.stop(t + d + .1); am.stop(t + d + .1);
  }
  function birds() {
    for (let i = 0; i < 6; i++) {
      const t = now() + .6 + i * .18 + Math.random() * .1;
      tone({ f: 2600 + Math.random() * 800, fEnd: 3800 + Math.random() * 600, t, d: .09, v: .04, bus: sfx, wet: .3 });
    }
  }

  // ---------- เสียงลมต่อเนื่อง ----------
  function drone(ms, type, v, lp, lfoRate = .08) {
    const t = now(), g = ctx.createGain(), fl = ctx.createBiquadFilter();
    fl.type = 'lowpass'; fl.frequency.value = lp; fl.Q.value = 4;
    const lfo = ctx.createOscillator(), lg = ctx.createGain();
    lfo.frequency.value = lfoRate; lg.gain.value = lp * .6; lfo.connect(lg); lg.connect(fl.frequency); lfo.start();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + 2);
    fl.connect(g); out(g, music, .4);
    const oscs = ms.flatMap((m) => [-7, 7].map((dt) => {
      const o = ctx.createOscillator(); o.type = type; o.frequency.value = mf(m); o.detune.value = dt; o.connect(fl); o.start(); return o;
    }));
    drones.push({ g, nodes: [...oscs, lfo] });
  }
  function stopDrones() {
    const t = now();
    drones.forEach(({ g, nodes }) => {
      g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(Math.max(g.gain.value, .0001), t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 1.2); nodes.forEach((n) => n.stop(t + 1.3));
    });
    drones = [];
  }

  // ---------- เพลงแต่ละช่วงเกม (step = โน้ตตัวเขบ็ต 1 ชั้น) ----------
  const MODES = {
    lobby: { bpm: 80, start() { drone([45, 52], 'triangle', .025, 600); },
      step(i, t) {
        const bar = Math.floor(i / 8) % 4, roots = [57, 53, 55, 52], chords = [[0, 3, 7], [0, 4, 7], [0, 4, 7], [0, 3, 7]];
        const arp = [0, 1, 2, 1, 2, 1, 0, 2];
        pluck(roots[bar] + chords[bar][arp[i % 8]] + (i % 8 === 4 ? 12 : 0), t, .07);
        if (i % 8 === 0) tone({ f: mf(roots[bar] - 24), t, d: 2.6, v: .12, wet: .2 });
      } },
    day: { bpm: 104,
      step(i, t) {
        const bar = Math.floor(i / 8) % 4, roots = [60, 65, 67, 60], ch = [0, 4, 7, 12], mel = [0, 2, 1, 3, 2, 1, 3, 2];
        pluck(roots[bar] + ch[mel[i % 8]], t, .06, .5);
        if (i % 8 === 0) tone({ f: mf(roots[bar] - 24), t, d: 1.8, type: 'triangle', v: .1, wet: .1 });
        if (i % 2 === 1) shaker(t);
      } },
    discussion: { bpm: 112, step(i, t) { MODES.day.step(i, t); if (i % 2 === 0) tick(t, .02); } },
    night: { bpm: 56, start() { drone([38, 45], 'sawtooth', .03, 300, .05); },
      step(i, t) {
        if (i % 16 === 0) pad([50, 53, 57], t, 7, .018);
        if (i % 16 === 8 && Math.random() < .6) bell(rnd([72, 74, 77, 81]), t, .05);
        if (Math.random() < .06) bell(rnd([86, 89, 93]), t, .025);
      } },
    wolves: { bpm: 72, start() { drone([26, 32], 'sawtooth', .05, 220, .15); },
      step(i, t) {
        if (i % 2 === 0) { thump(t, .45); thump(t + .2, .3); }          // หัวใจเต้น
        if (i % 16 === 0) pad([38, 44, 45], t, 6, .03);                 // คอร์ดไม่ประสาน
        if (i % 16 === 12) tone({ f: mf(38), t, d: 1.2, type: 'sawtooth', v: .12, lp: 500, wet: .4 });
        if (i % 32 === 20) howl(t, .9 + Math.random() * .25);
        if (i % 32 === 6 && Math.random() < .7) growl(t);
      } },
    vote: { bpm: 126, start() { drone([33], 'sawtooth', .03, 400, .3); },
      step(i, t) {
        if (i % 4 === 0) tone({ f: 90, fEnd: 45, t, d: .5, v: .35, wet: .15 });            // กลองทิมปานี
        if (i % 4 === 2) noise({ t, d: .12, v: .08, type: 'bandpass', f: 1800, bus: music, wet: .1 });
        const ost = [57, 60, 57, 63, 57, 60, 57, 64];
        tone({ f: mf(ost[i % 8] - 12), t, d: .22, type: 'sawtooth', v: .05, lp: 1200, wet: .1 });
        if (i % 32 === 0) pad([45, 48, 52], t, 8, .02);
      } },
  };

  // ---------- เสียงประกอบ ----------
  const FX = {
    click: () => tick(now(), .05),
    tick: () => tick(now(), .14),
    flip: () => { noise({ d: .5, v: .25, type: 'bandpass', f: 500, fEnd: 4000, q: 2 }); },
    reveal: (team) => team === 'wolf'
      ? (boom(now(), .6), howl(now() + .2))
      : [64, 67, 72, 76].forEach((m, i) => bell(m, now() + i * .12, .08, sfx)),
    howl: () => howl(),
    growl: () => growl(),
    turn: () => { bell(84, now(), .12, sfx); bell(91, now() + .15, .1, sfx); },
    sunrise: () => { [72, 76, 79, 84].forEach((m, i) => bell(m, now() + i * .15, .08, sfx)); birds(); },
    death: () => {
      boom(now(), .9);
      [38, 44, 49, 50].forEach((m) => tone({ f: mf(m), d: 2.5, type: 'sawtooth', v: .07, lp: 900, bus: sfx, wet: .6 }));
      [88, 89].forEach((m, i) => tone({ f: mf(m), t: now() + .05 * i, d: 1.4, type: 'sawtooth', v: .03, lp: 4000, bus: sfx, wet: .7 }));
    },
    eject: () => { noise({ d: 2.2, v: .3, type: 'bandpass', f: 200, fEnd: 3000, q: 1.5, wet: .4 }); boom(now() + .1, .4); },
    gun: () => { noise({ d: .35, v: 1, f: 5000, fEnd: 300, a: .001, wet: .7 }); tone({ f: 150, fEnd: 40, d: .4, v: .8, bus: sfx, wet: .3 }); },
    safe: () => [67, 72, 76].forEach((m, i) => bell(m, now() + i * .1, .07, sfx)),
    win: () => {
      [60, 64, 67, 72, 76, 79, 84].forEach((m, i) => tone({ f: mf(m), t: now() + i * .11, d: 1.6, type: 'triangle', v: .12, bus: sfx, wet: .4 }));
      [48, 55, 60, 64].forEach((m) => tone({ f: mf(m), t: now() + .8, d: 3, type: 'sawtooth', v: .04, lp: 1500, bus: sfx, wet: .5 }));
    },
    wolfWin: () => {
      boom(now(), .8); howl(now() + .3, .85);
      [45, 48, 51].forEach((m) => tone({ f: mf(m), t: now() + .3, d: 4, type: 'sawtooth', v: .06, lp: 600, bus: sfx, wet: .6 }));
    },
  };

  // ---------- ตัวควบคุม ----------
  function apply() {
    if (!ctx || playing === mode) return;
    playing = mode; stopDrones(); clearInterval(timer); timer = null;
    const M = MODES[mode]; if (!M) return;
    if (M.start) M.start();
    step = 0; next = now() + .1;
    timer = setInterval(() => {
      const spb = 60 / M.bpm / 2;
      if (next < now()) next = now() + .05; // กันโน้ตค้างตอนสลับแท็บ
      while (next < now() + .25) { try { M.step(step, next); } catch (e) { /* ignore */ } step++; next += spb; }
    }, 60);
  }
  function unlock() {
    init(); if (!ctx) return;
    if (ctx.state !== 'running') ctx.resume().then(apply); else apply();
  }
  ['pointerdown', 'keydown', 'touchstart'].forEach((ev) => document.addEventListener(ev, unlock, { passive: true }));

  return {
    setMode(m) { mode = m; if (ctx && ctx.state === 'running') apply(); },
    play(name, ...args) {
      if (!ctx || ctx.state !== 'running' || muted || !FX[name]) return;
      try { FX[name](...args); } catch (e) { console.warn(e); }
    },
    toggle() {
      muted = !muted; localStorage.setItem('ww_mute', muted ? '1' : '0');
      if (master) master.gain.setTargetAtTime(muted ? 0 : VOL, now(), .05);
      return muted;
    },
    isMuted: () => muted,
  };
})();