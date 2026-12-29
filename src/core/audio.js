/**
 * Procedural Web Audio API synthesizer for ArsenalX.
 * Produces original fictional weapon sound effects with zero external asset files.
 */
export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.noiseBuffer = null;
    this.muted = false;
    this.initialized = false;
  }

  unlock() {
    if (!this.initialized) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;

      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.72;
      this.masterGain.connect(this.ctx.destination);

      this.noiseBuffer = this._createNoiseBuffer(1.5);
      this.initialized = true;
    }

    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  _createNoiseBuffer(durationSec) {
    const sampleRate = this.ctx.sampleRate;
    const length = Math.floor(sampleRate * durationSec);
    const buffer = this.ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    if (this.masterGain && this.ctx) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 0.72, now, 0.015);
    }
  }

  toggleMute() {
    this.setMuted(!this.muted);
    return this.muted;
  }

  isMuted() {
    return this.muted;
  }

  _ready() {
    if (!this.initialized || !this.ctx || this.muted) return false;
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return true;
  }

  _playFilteredNoise({
    time = this.ctx.currentTime,
    duration = 0.12,
    filterType = 'bandpass',
    freqStart = 1200,
    freqEnd = 400,
    q = 1.0,
    gainPeak = 0.4,
    attack = 0.002
  }) {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(freqStart, time);
    if (freqEnd !== freqStart) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), time + duration);
    }
    filter.Q.setValueAtTime(q, time);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(gainPeak, time + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);

    src.start(time);
    src.stop(time + duration + 0.02);
  }

  _playTone({
    time = this.ctx.currentTime,
    type = 'triangle',
    freqStart = 180,
    freqEnd = 55,
    duration = 0.1,
    gainPeak = 0.45,
    attack = 0.002
  }) {
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, time);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(25, freqEnd), time + duration);
    }

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(gainPeak, time + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);

    osc.connect(gain);
    gain.connect(this.masterGain);

    osc.start(time);
    osc.stop(time + duration + 0.02);
  }

  playShot() {
    if (!this._ready()) return;
    const t = this.ctx.currentTime;
    const jitter = 0.94 + Math.random() * 0.12;

    // Punchy low-mid body thump (balanced for comfortable repeated firing)
    this._playTone({
      time: t,
      type: 'sine',
      freqStart: 158 * jitter,
      freqEnd: 40,
      duration: 0.14,
      gainPeak: 0.56,
      attack: 0.002
    });

    // Crisp front crack
    this._playFilteredNoise({
      time: t,
      duration: 0.058,
      filterType: 'highpass',
      freqStart: 1850 * jitter,
      freqEnd: 920,
      q: 0.72,
      gainPeak: 0.50,
      attack: 0.001
    });

    // Broad outdoor bark / subtle slap tail
    this._playFilteredNoise({
      time: t + 0.004,
      duration: 0.28,
      filterType: 'bandpass',
      freqStart: 920 * jitter,
      freqEnd: 210,
      q: 0.62,
      gainPeak: 0.44,
      attack: 0.004
    });

    // Crisp subtle metallic cycle snap
    this._playTone({
      time: t + 0.028,
      type: 'square',
      freqStart: 940 * jitter,
      freqEnd: 280,
      duration: 0.032,
      gainPeak: 0.08,
      attack: 0.002
    });
  }

  playEmptyClick() {
    if (!this._ready()) return;
    const t = this.ctx.currentTime;

    this._playTone({
      time: t,
      type: 'triangle',
      freqStart: 1350,
      freqEnd: 460,
      duration: 0.032,
      gainPeak: 0.22,
      attack: 0.001
    });
    this._playFilteredNoise({
      time: t,
      duration: 0.025,
      filterType: 'bandpass',
      freqStart: 3200,
      freqEnd: 1600,
      q: 2.2,
      gainPeak: 0.28,
      attack: 0.001
    });
  }

  playMagOut() {
    if (!this._ready()) return;
    const t = this.ctx.currentTime;

    // Release latch tick
    this._playTone({
      time: t,
      type: 'square',
      freqStart: 640,
      freqEnd: 210,
      duration: 0.04,
      gainPeak: 0.14,
      attack: 0.002
    });

    // Polymer slide scrape
    this._playFilteredNoise({
      time: t + 0.035,
      duration: 0.14,
      filterType: 'bandpass',
      freqStart: 1450,
      freqEnd: 520,
      q: 1.8,
      gainPeak: 0.26,
      attack: 0.01
    });
  }

  playMagIn() {
    if (!this._ready()) return;
    const t = this.ctx.currentTime;

    // Insertion slide
    this._playFilteredNoise({
      time: t,
      duration: 0.11,
      filterType: 'bandpass',
      freqStart: 580,
      freqEnd: 1380,
      q: 1.6,
      gainPeak: 0.22,
      attack: 0.008
    });

    // Firm seat clunk
    this._playTone({
      time: t + 0.085,
      type: 'triangle',
      freqStart: 280,
      freqEnd: 95,
      duration: 0.065,
      gainPeak: 0.36,
      attack: 0.002
    });

    // Lock click
    this._playFilteredNoise({
      time: t + 0.1,
      duration: 0.04,
      filterType: 'highpass',
      freqStart: 2400,
      freqEnd: 1500,
      q: 1.5,
      gainPeak: 0.3,
      attack: 0.001
    });
  }

  playHandleRack() {
    if (!this._ready()) return;
    const t = this.ctx.currentTime;

    // Metallic pull back
    this._playFilteredNoise({
      time: t,
      duration: 0.1,
      filterType: 'bandpass',
      freqStart: 1900,
      freqEnd: 2800,
      q: 2.8,
      gainPeak: 0.24,
      attack: 0.004
    });
    this._playTone({
      time: t + 0.01,
      type: 'sawtooth',
      freqStart: 420,
      freqEnd: 580,
      duration: 0.07,
      gainPeak: 0.07,
      attack: 0.005
    });

    // Crisp snap forward
    this._playFilteredNoise({
      time: t + 0.15,
      duration: 0.08,
      filterType: 'bandpass',
      freqStart: 2600,
      freqEnd: 1100,
      q: 2.1,
      gainPeak: 0.34,
      attack: 0.002
    });
    this._playTone({
      time: t + 0.155,
      type: 'triangle',
      freqStart: 560,
      freqEnd: 130,
      duration: 0.06,
      gainPeak: 0.28,
      attack: 0.002
    });
  }

  playInspectRustle() {
    if (!this._ready()) return;
    const t = this.ctx.currentTime;

    this._playFilteredNoise({
      time: t,
      duration: 0.18,
      filterType: 'bandpass',
      freqStart: 620,
      freqEnd: 920,
      q: 0.9,
      gainPeak: 0.11,
      attack: 0.04
    });
  }

  playMagRelease() {
    if (!this._ready()) return;
    const t = this.ctx.currentTime;
    this._playTone({
      time: t,
      type: 'square',
      freqStart: 780,
      freqEnd: 310,
      duration: 0.028,
      gainPeak: 0.11,
      attack: 0.001
    });
    this._playFilteredNoise({
      time: t,
      duration: 0.025,
      filterType: 'highpass',
      freqStart: 2400,
      freqEnd: 1600,
      q: 2.0,
      gainPeak: 0.12,
      attack: 0.001
    });
  }

  playAdsTransition(entering = true) {
    if (!this._ready()) return;
    const t = this.ctx.currentTime;
    this._playFilteredNoise({
      time: t,
      duration: entering ? 0.085 : 0.07,
      filterType: 'bandpass',
      freqStart: entering ? 420 : 760,
      freqEnd: entering ? 820 : 380,
      q: 1.2,
      gainPeak: entering ? 0.085 : 0.065,
      attack: 0.015
    });
  }

  playViewToggle(isClose) {
    this.playAdsTransition(isClose);
  }

  playDenied() {
    if (!this._ready()) return;
    const t = this.ctx.currentTime;
    this._playTone({
      time: t,
      type: 'sine',
      freqStart: 190,
      freqEnd: 120,
      duration: 0.075,
      gainPeak: 0.14,
      attack: 0.004
    });
  }

  playTargetHit(isBullseye = false) {
    if (!this._ready()) return;
    const t = this.ctx.currentTime;

    // Crisp metallic plate ping
    this._playTone({
      time: t,
      type: 'triangle',
      freqStart: isBullseye ? 1480 : 960,
      freqEnd: isBullseye ? 1120 : 680,
      duration: isBullseye ? 0.22 : 0.14,
      gainPeak: isBullseye ? 0.34 : 0.24,
      attack: 0.002
    });

    if (isBullseye) {
      // Bright harmonic chime for bullseye reward
      this._playTone({
        time: t + 0.015,
        type: 'sine',
        freqStart: 2220,
        freqEnd: 1840,
        duration: 0.26,
        gainPeak: 0.18,
        attack: 0.003
      });
    }

    this._playFilteredNoise({
      time: t,
      duration: 0.055,
      filterType: 'bandpass',
      freqStart: 2600,
      freqEnd: 1400,
      q: 2.0,
      gainPeak: 0.18,
      attack: 0.001
    });
  }

  playSurfaceImpact() {
    if (!this._ready()) return;
    const t = this.ctx.currentTime;

    this._playFilteredNoise({
      time: t,
      duration: 0.06,
      filterType: 'bandpass',
      freqStart: 1250,
      freqEnd: 480,
      q: 1.4,
      gainPeak: 0.14,
      attack: 0.002
    });
  }

  playJump() {
    if (!this._ready()) return;
    const t = this.ctx.currentTime;
    this._playFilteredNoise({
      time: t,
      duration: 0.09,
      filterType: 'lowpass',
      freqStart: 420,
      freqEnd: 180,
      q: 0.8,
      gainPeak: 0.12,
      attack: 0.01
    });
  }

  playLand() {
    if (!this._ready()) return;
    const t = this.ctx.currentTime;
    this._playTone({
      time: t,
      type: 'sine',
      freqStart: 110,
      freqEnd: 42,
      duration: 0.085,
      gainPeak: 0.22,
      attack: 0.002
    });
    this._playFilteredNoise({
      time: t,
      duration: 0.07,
      filterType: 'lowpass',
      freqStart: 560,
      freqEnd: 190,
      q: 0.7,
      gainPeak: 0.14,
      attack: 0.003
    });
  }

  dispose() {
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.initialized = false;
  }
}
