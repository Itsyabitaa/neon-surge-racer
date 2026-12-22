// Web Audio engine: synthesized engine note, effects and a small procedural
// synthwave loop. Everything is generated at runtime — no audio files.

const NOTE = (semitonesFromA4) => 440 * 2 ** (semitonesFromA4 / 12);

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.musicOn = true;
    this.musicTimer = null;
    this.nextNoteTime = 0;
    this.step = 0;
  }

  init() {
    if (this.ctx) {
      if (this.ctx.state === "suspended") this.ctx.resume();
      return;
    }
    const AudioConstructor = window.AudioContext || window.webkitAudioContext;
    if (!AudioConstructor) return;
    const ctx = (this.ctx = new AudioConstructor());

    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.9;
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -14;
    compressor.ratio.value = 4;
    this.master.connect(compressor).connect(ctx.destination);

    this.sfxBus = ctx.createGain();
    this.sfxBus.gain.value = 0.8;
    this.sfxBus.connect(this.master);
    this.musicBus = ctx.createGain();
    this.musicBus.gain.value = 0.32;
    this.musicBus.connect(this.master);

    // Noise buffer shared by all noisy effects.
    const length = ctx.sampleRate;
    this.noise = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;

    // Engine: two detuned saws and a sub square through a lowpass.
    this.engineFilter = ctx.createBiquadFilter();
    this.engineFilter.type = "lowpass";
    this.engineFilter.frequency.value = 600;
    this.engineFilter.Q.value = 3;
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineFilter.connect(this.engineGain).connect(this.sfxBus);
    this.engineOscillators = [
      ["sawtooth", 1, -6],
      ["sawtooth", 1, 7],
      ["square", 0.5, 0],
    ].map(([type, ratio, detune]) => {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.detune.value = detune;
      osc.frequency.value = 60 * ratio;
      osc.connect(this.engineFilter);
      osc.start();
      return { osc, ratio };
    });

    // Wind/road noise that rises with speed.
    const wind = ctx.createBufferSource();
    wind.buffer = this.noise;
    wind.loop = true;
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = "bandpass";
    this.windFilter.frequency.value = 800;
    this.windFilter.Q.value = 0.6;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    wind.connect(this.windFilter).connect(this.windGain).connect(this.sfxBus);
    wind.start();
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master) this.master.gain.setTargetAtTime(muted ? 0 : 0.9, this.ctx.currentTime, 0.05);
  }

  setMusic(on) {
    this.musicOn = on;
    if (this.musicBus) this.musicBus.gain.setTargetAtTime(on ? 0.32 : 0, this.ctx.currentTime, 0.1);
  }

  // speedRatio 0..1, boost bool, active bool
  updateEngine(speedRatio, throttle, boost, active) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    // Fake gearbox: five gears, rpm climbs within each gear.
    const gears = 5;
    const scaled = Math.min(0.999, Math.max(0, speedRatio)) * gears;
    const gear = Math.floor(scaled);
    const rpm = scaled - gear;
    const base = 48 + gear * 9 + rpm * 85 + (boost ? 18 : 0);
    for (const { osc, ratio } of this.engineOscillators) {
      osc.frequency.setTargetAtTime(base * ratio, t, 0.05);
    }
    this.engineFilter.frequency.setTargetAtTime(380 + rpm * 900 + (throttle ? 500 : 0) + (boost ? 800 : 0), t, 0.08);
    this.engineGain.gain.setTargetAtTime(active ? 0.05 + speedRatio * 0.05 + (throttle ? 0.02 : 0) : 0, t, 0.1);
    this.windFilter.frequency.setTargetAtTime(500 + speedRatio * 1600, t, 0.2);
    this.windGain.gain.setTargetAtTime(active ? speedRatio * speedRatio * 0.07 : 0, t, 0.2);
  }

  tone(frequency, duration, type = "sine", volume = 0.1, slideTo = null, when = 0) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + when;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(frequency, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + duration);
    gain.gain.setValueAtTime(volume, t);
    gain.gain.exponentialRampToValueAtTime(0.0008, t + duration);
    osc.connect(gain).connect(this.sfxBus);
    osc.start(t);
    osc.stop(t + duration + 0.02);
  }

  noiseBurst(duration, volume, filterType, frequency, frequencyEnd = null, when = 0, bus = this.sfxBus) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + when;
    const source = this.ctx.createBufferSource();
    source.buffer = this.noise;
    source.playbackRate.value = 0.7 + Math.random() * 0.6;
    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(frequency, t);
    if (frequencyEnd) filter.frequency.exponentialRampToValueAtTime(frequencyEnd, t + duration);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(volume, t);
    gain.gain.exponentialRampToValueAtTime(0.0008, t + duration);
    source.connect(filter).connect(gain).connect(bus);
    source.start(t, Math.random() * 0.5);
    source.stop(t + duration + 0.02);
  }

  sfx(name) {
    if (!this.ctx || this.muted) return;
    switch (name) {
      case "pickup":
        this.tone(660, 0.08, "triangle", 0.09);
        this.tone(990, 0.12, "triangle", 0.08, null, 0.06);
        break;
      case "volt":
        this.tone(1400, 0.12, "square", 0.05, 300);
        break;
      case "seeker":
        this.noiseBurst(0.6, 0.18, "bandpass", 1800, 400);
        this.tone(320, 0.5, "sawtooth", 0.05, 900);
        break;
      case "lock":
        this.tone(1760, 0.05, "square", 0.035);
        break;
      case "pulse":
        this.tone(180, 0.45, "sine", 0.22, 40);
        this.noiseBurst(0.35, 0.2, "lowpass", 2400, 200);
        break;
      case "spike":
        this.tone(520, 0.1, "square", 0.06, 260);
        break;
      case "surge":
        this.noiseBurst(1.1, 0.22, "bandpass", 400, 3000);
        this.tone(220, 0.9, "sawtooth", 0.05, 660);
        break;
      case "shield":
        this.tone(440, 0.3, "sine", 0.1, 880);
        this.tone(660, 0.4, "sine", 0.07, 1320, 0.05);
        break;
      case "patch":
        [523, 659, 784].forEach((f, i) => this.tone(f, 0.16, "triangle", 0.08, null, i * 0.07));
        break;
      case "storm":
        this.tone(90, 0.5, "sawtooth", 0.08, 45);
        break;
      case "lightning":
        this.noiseBurst(0.9, 0.42, "lowpass", 6000, 120);
        this.tone(60, 0.6, "square", 0.14, 30);
        break;
      case "hit":
        this.noiseBurst(0.3, 0.32, "lowpass", 3000, 200);
        this.tone(140, 0.2, "square", 0.12, 50);
        break;
      case "explode":
        this.noiseBurst(1.3, 0.55, "lowpass", 2600, 60);
        this.tone(80, 0.9, "sine", 0.3, 28);
        break;
      case "scrape":
        this.noiseBurst(0.22, 0.12, "highpass", 2400, 900);
        break;
      case "bump":
        this.tone(110, 0.14, "sine", 0.18, 60);
        this.noiseBurst(0.12, 0.12, "lowpass", 900, 200);
        break;
      case "driftTier":
        this.tone(880, 0.08, "triangle", 0.06, 1320);
        break;
      case "miniBoost":
        this.noiseBurst(0.5, 0.18, "bandpass", 700, 2600);
        break;
      case "count":
        this.tone(520, 0.22, "square", 0.08);
        break;
      case "go":
        this.tone(1040, 0.5, "square", 0.09);
        break;
      case "lap":
        [660, 880].forEach((f, i) => this.tone(f, 0.18, "triangle", 0.09, null, i * 0.12));
        break;
      case "finalLap":
        [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.2, "triangle", 0.09, null, i * 0.1));
        break;
      case "overdrive":
        this.tone(110, 1.2, "sawtooth", 0.1, 880);
        this.noiseBurst(1.2, 0.25, "bandpass", 300, 5000);
        break;
      case "combo":
        this.tone(1320, 0.07, "sine", 0.05);
        break;
      case "warning":
        this.tone(1200, 0.09, "square", 0.05);
        this.tone(900, 0.09, "square", 0.05, null, 0.11);
        break;
      case "win":
        [523, 659, 784, 1046, 1318].forEach((f, i) => this.tone(f, 0.35, "triangle", 0.09, null, i * 0.11));
        break;
      case "lose":
        [440, 392, 330].forEach((f, i) => this.tone(f, 0.35, "triangle", 0.08, null, i * 0.16));
        break;
      case "ui":
        this.tone(880, 0.05, "sine", 0.05);
        break;
      default:
        break;
    }
  }

  // ---- Procedural synthwave loop ------------------------------------------
  // A minor: Am – F – C – G, 112 bpm, sixteenth-note grid.
  startMusic() {
    if (!this.ctx || this.musicTimer) return;
    this.step = 0;
    this.nextNoteTime = this.ctx.currentTime + 0.1;
    this.musicTimer = window.setInterval(() => this.scheduleMusic(), 25);
  }

  stopMusic() {
    if (this.musicTimer) window.clearInterval(this.musicTimer);
    this.musicTimer = null;
  }

  scheduleMusic() {
    const secondsPerStep = 60 / 112 / 4;
    // Root offsets from A4 for each bar: A, F, C, G (bass two octaves down).
    const chords = [
      { root: -24, tones: [0, 3, 7, 12] },
      { root: -28, tones: [0, 4, 7, 12] },
      { root: -21, tones: [0, 4, 7, 12] },
      { root: -26, tones: [0, 4, 7, 11] },
    ];
    while (this.nextNoteTime < this.ctx.currentTime + 0.12) {
      const t = this.nextNoteTime;
      const bar = Math.floor(this.step / 16) % chords.length;
      const s = this.step % 16;
      const chord = chords[bar];
      // Kick on beats, snare-ish noise on 2 and 4, hats on off-sixteenths.
      if (s % 4 === 0) this.musicKick(t);
      if (s === 4 || s === 12) this.musicNoise(t, 0.16, 0.12, "bandpass", 1800);
      if (s % 2 === 1) this.musicNoise(t, 0.04, 0.05, "highpass", 7000);
      // Driving eighth-note bass.
      if (s % 2 === 0) this.musicNote(t, NOTE(chord.root + (s % 8 === 6 ? 12 : 0)), secondsPerStep * 1.8, "sawtooth", 0.11, 420);
      // Arpeggio.
      const arpNote = chord.root + 24 + chord.tones[s % 4] + (s >= 8 ? 12 : 0);
      this.musicNote(t, NOTE(arpNote), secondsPerStep * 0.9, "square", 0.035, 2600);
      // Pad on bar start.
      if (s === 0) {
        for (const tone of chord.tones.slice(0, 3)) {
          this.musicNote(t, NOTE(chord.root + 12 + tone), secondsPerStep * 15, "triangle", 0.03, 1400);
        }
      }
      this.nextNoteTime += secondsPerStep;
      this.step += 1;
    }
  }

  musicNote(t, frequency, duration, type, volume, cutoff) {
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.value = frequency;
    filter.type = "lowpass";
    filter.frequency.value = cutoff;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(volume, t + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.connect(filter).connect(gain).connect(this.musicBus);
    osc.start(t);
    osc.stop(t + duration + 0.05);
  }

  musicKick(t) {
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.frequency.setValueAtTime(140, t);
    osc.frequency.exponentialRampToValueAtTime(40, t + 0.18);
    gain.gain.setValueAtTime(0.5, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
    osc.connect(gain).connect(this.musicBus);
    osc.start(t);
    osc.stop(t + 0.26);
  }

  musicNoise(t, duration, volume, type, frequency) {
    this.noiseBurst(duration, volume, type, frequency, null, t - this.ctx.currentTime, this.musicBus);
  }
}
