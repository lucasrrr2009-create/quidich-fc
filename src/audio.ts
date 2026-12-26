import { ActiveSkillMove, ShotType, WeatherType } from './types';

export type AudioCueKey =
  | 'crowd_loop'
  | 'rain_dull'
  | 'lightning_warning'
  | 'lightning_strike'
  | 'broom_whoosh'
  | 'skill_move'
  | 'power_shot'
  | 'finesse_shot'
  | 'pass_throw'
  | 'pass_curve'
  | 'rim_clang'
  | 'goal_chime'
  | 'goal_cheer'
  | 'ui_click';

const AUDIO_CUE_KEYS: AudioCueKey[] = [
  'crowd_loop',
  'rain_dull',
  'lightning_warning',
  'lightning_strike',
  'broom_whoosh',
  'skill_move',
  'power_shot',
  'finesse_shot',
  'pass_throw',
  'pass_curve',
  'rim_clang',
  'goal_chime',
  'goal_cheer',
  'ui_click',
];

export class AudioSystem {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private ambienceGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private masterCompressor: DynamicsCompressorNode | null = null;
  private bgmEl: HTMLAudioElement | null = null;

  // Preloaded raw ArrayBuffers & decoded AudioBuffers from public/audio/*.mp3
  private rawBuffers = new Map<AudioCueKey, ArrayBuffer>();
  private buffers = new Map<AudioCueKey, AudioBuffer>();
  private preloadStarted = false;
  private decodePromises: Promise<void>[] = [];

  // Continuous MP3 loop nodes (smoothly replace synth loops once decoded)
  private crowdMp3Src: AudioBufferSourceNode | null = null;
  private crowdMp3Gain: GainNode | null = null;
  private rainMp3Src: AudioBufferSourceNode | null = null;
  private rainMp3Gain: GainNode | null = null;
  private broomMp3Src: AudioBufferSourceNode | null = null;
  private broomMp3Gain: GainNode | null = null;

  // Continuous synth fallback ambient nodes
  private windGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private flightGain: GainNode | null = null;
  private flightFilter: BiquadFilterNode | null = null;
  private rainGain: GainNode | null = null;
  private rainFilter: BiquadFilterNode | null = null;
  private breathGain: GainNode | null = null;
  private breathPhase = 0;

  // Continuous stadium crowd ambience + goal cheer swell nodes
  private crowdBaseGain: GainNode | null = null;
  private crowdCheerGain: GainNode | null = null;
  private crowdFilter: BiquadFilterNode | null = null;

  // Default stadium crowd filter & gain constants
  private static readonly CROWD_BASE_FREQ = 920;
  private static readonly CROWD_BASE_LEVEL = 0.18;
  private static readonly CROWD_CHEER_PEAK_MULT = 1.65; // capped strictly within 1.5x–1.8x
  private static readonly CROWD_POWER_CHEER_PEAK_MULT = 1.75;

  private noiseBuffer: AudioBuffer | null = null;
  private pinkNoiseBuffer: AudioBuffer | null = null;
  private brownNoiseBuffer: AudioBuffer | null = null;
  private unlocked = false;
  public muted = false;
  public masterVolume = 0.8;
  public ambientVolume = 0.75;
  public sfxVolume = 0.85;
  public flightBreathVolume = 0.7;

  private onTextCommentary?: (zhText: string) => void;

  constructor(onTextCommentary?: (zhText: string) => void) {
    this.onTextCommentary = onTextCommentary;
    this.preloadAll();
  }

  public get loadedBufferCount(): number {
    return this.buffers.size;
  }

  /** Preload all 14 .mp3 cues from public/audio/ with graceful 404/network fallback */
  public preloadAll(): void {
    if (this.preloadStarted) return;
    this.preloadStarted = true;
    for (const key of AUDIO_CUE_KEYS) {
      this.fetchCue(key);
    }
  }

  private async fetchCue(key: AudioCueKey): Promise<void> {
    try {
      const res = await fetch(`public/audio/${key}.mp3`);
      if (!res.ok) return;
      const arr = await res.arrayBuffer();
      if (!arr || arr.byteLength === 0) return;
      this.rawBuffers.set(key, arr);
      if (this.ctx) {
        await this.decodeCue(key, arr);
      }
    } catch {
      // Silently fall back to Web Audio API synthesized sound for this cue
    }
  }

  private async decodeCue(key: AudioCueKey, arr: ArrayBuffer): Promise<void> {
    if (!this.ctx || this.buffers.has(key)) return;
    try {
      const decoded = await this.ctx.decodeAudioData(arr.slice(0));
      this.buffers.set(key, decoded);
      this.attachLoopIfReady(key, decoded);
    } catch {
      // Silently fall back to synthesized sound on decode failure
    }
  }

  private attachLoopIfReady(key: AudioCueKey, buf: AudioBuffer): void {
    if (!this.ctx || !this.ambienceGain || !this.sfxGain) return;
    const ctx = this.ctx;

    if (key === 'crowd_loop' && !this.crowdMp3Src && this.crowdCheerGain) {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const gain = ctx.createGain();
      gain.gain.value = 0.0;
      src.connect(gain).connect(this.crowdCheerGain);
      src.start(0);
      this.crowdMp3Src = src;
      this.crowdMp3Gain = gain;
      // Smoothly start subtle stadium crowd ambience right after unlock
      gain.gain.setTargetAtTime(AudioSystem.CROWD_BASE_LEVEL * 0.45, ctx.currentTime, 0.5);
    } else if (key === 'rain_dull' && !this.rainMp3Src) {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const gain = ctx.createGain();
      gain.gain.value = 0.0;
      src.connect(gain).connect(this.ambienceGain);
      src.start(0);
      this.rainMp3Src = src;
      this.rainMp3Gain = gain;
    } else if (key === 'broom_whoosh' && !this.broomMp3Src) {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      src.playbackRate.value = 0.9;
      const gain = ctx.createGain();
      gain.gain.value = 0.0;
      src.connect(gain).connect(this.sfxGain);
      src.start(0);
      this.broomMp3Src = src;
      this.broomMp3Gain = gain;
    }
  }

  /** Plays a preloaded .mp3 cue buffer if available; returns false to trigger synth fallback */
  private playBufferCue(
    key: AudioCueKey,
    bus: 'sfx' | 'ambience',
    opts?: { gain?: number; playbackRate?: number; delaySec?: number; pan?: number; fadeOutAt?: number; fadeOutDur?: number }
  ): boolean {
    if (!this.ctx || !this.sfxGain || !this.ambienceGain || this.muted) return false;
    const buf = this.buffers.get(key);
    if (!buf) return false;

    const ctx = this.ctx;
    const destBus = bus === 'ambience' ? this.ambienceGain : this.sfxGain;
    const t0 = ctx.currentTime + Math.max(0, opts?.delaySec ?? 0);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    if (opts?.playbackRate !== undefined) {
      src.playbackRate.setValueAtTime(Math.max(0.25, Math.min(3.0, opts.playbackRate)), t0);
    }

    const g = ctx.createGain();
    const peakGain = Math.max(0.001, opts?.gain ?? 0.65);
    g.gain.setValueAtTime(peakGain, t0);
    if (opts?.fadeOutAt !== undefined && opts?.fadeOutDur !== undefined) {
      const tFadeStart = t0 + opts.fadeOutAt;
      g.gain.setValueAtTime(peakGain, tFadeStart);
      g.gain.linearRampToValueAtTime(0.0001, tFadeStart + Math.max(0.05, opts.fadeOutDur));
    }

    const panner = opts?.pan !== undefined ? this.createSafePanner(ctx, opts.pan) : null;
    if (panner) {
      src.connect(g).connect(panner).connect(destBus);
    } else {
      src.connect(g).connect(destBus);
    }

    src.start(t0);
    return true;
  }

  public applyAudioSettings(
    masterPct: number,
    ambientPct: number,
    flightBreathPct: number,
    sfxPct?: number
  ): void {
    this.masterVolume = Math.max(0, Math.min(1, masterPct / 100));
    this.ambientVolume = Math.max(0, Math.min(1, ambientPct / 100));
    this.flightBreathVolume = Math.max(0, Math.min(1, flightBreathPct / 100));
    if (sfxPct !== undefined) {
      this.sfxVolume = Math.max(0, Math.min(1, sfxPct / 100));
    }
    if (this.ctx) {
      const now = this.ctx.currentTime;
      if (this.masterGain) {
        const target = this.muted ? 0 : 0.82 * this.masterVolume;
        this.masterGain.gain.setTargetAtTime(target, now, 0.04);
      }
      if (this.ambienceGain) {
        this.ambienceGain.gain.setTargetAtTime(this.ambientVolume, now, 0.04);
      }
      if (this.sfxGain) {
        this.sfxGain.gain.setTargetAtTime(this.sfxVolume, now, 0.04);
      }
    }
    if (this.bgmEl) {
      this.bgmEl.volume = this.muted ? 0 : 0.24 * this.masterVolume;
    }
  }

  public unlock(): void {
    if (this.unlocked) {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      if (this.bgmEl && this.bgmEl.paused && !this.muted) {
        this.bgmEl.play().catch(() => {});
      }
      return;
    }
    this.unlocked = true;

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    this.ctx = ctx;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    // Master bus routed through a soft-limiting DynamicsCompressorNode to prevent clipping or harsh spikes
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -10;
    compressor.knee.value = 18;
    compressor.ratio.value = 8;
    compressor.attack.value = 0.006;
    compressor.release.value = 0.18;
    compressor.connect(ctx.destination);
    this.masterCompressor = compressor;

    const master = ctx.createGain();
    master.gain.value = this.muted ? 0 : 0.82 * this.masterVolume;
    master.connect(compressor);
    this.masterGain = master;

    // Dedicated Ambience & SFX GainNode groups -> Master -> Soft Limiter
    const ambience = ctx.createGain();
    ambience.gain.value = this.ambientVolume;
    ambience.connect(master);
    this.ambienceGain = ambience;

    const sfx = ctx.createGain();
    sfx.gain.value = this.sfxVolume;
    sfx.connect(master);
    this.sfxGain = sfx;

    // Shared 2-second broadband noise buffer (synth fallback for whooshes, thunder cracks, fireworks)
    const sr = ctx.sampleRate;
    const buf = ctx.createBuffer(1, sr * 2, sr);
    const data = buf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < data.length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.950 * b2 + white * 0.048;
      data[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + white * 0.18) * 1.4));
    }
    this.noiseBuffer = buf;

    // Dedicated 4-second seamless Pink Noise buffer for synth stadium crowd fallback
    this.pinkNoiseBuffer = this.createSeamlessPinkNoiseBuffer(ctx, 4);

    // Dedicated 4-second seamless Brown Noise buffer for synth rainfall fallback
    this.brownNoiseBuffer = this.createSeamlessBrownNoiseBuffer(ctx, 4);

    // 1. Wind loop (altitude + speed modulated -> ambienceGain)
    const windSrc = this.makeNoiseLoop(ctx, this.pinkNoiseBuffer);
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 320;
    windFilter.Q.value = 2.4;
    const windGain = ctx.createGain();
    windGain.gain.value = 0.0;
    windSrc.connect(windFilter).connect(windGain).connect(ambience);
    this.windFilter = windFilter;
    this.windGain = windGain;

    // 2. Broom flight air-cut whoosh synth fallback (-> sfxGain)
    const flightSrc = this.makeNoiseLoop(ctx, buf);
    const flightFilter = ctx.createBiquadFilter();
    flightFilter.type = 'bandpass';
    flightFilter.frequency.value = 650;
    flightFilter.Q.value = 1.4;
    const flightGain = ctx.createGain();
    flightGain.gain.value = 0.0;
    flightSrc.connect(flightFilter).connect(flightGain).connect(sfx);
    this.flightFilter = flightFilter;
    this.flightGain = flightGain;

    // 3. Soft, muffled Rain synth fallback (-> ambienceGain)
    const rainSrc = this.makeNoiseLoop(ctx, this.brownNoiseBuffer);
    const rainSubTrim = ctx.createBiquadFilter();
    rainSubTrim.type = 'highpass';
    rainSubTrim.frequency.value = 85;
    rainSubTrim.Q.value = 0.5;
    const rainFilter = ctx.createBiquadFilter();
    rainFilter.type = 'lowpass';
    rainFilter.frequency.value = 540;
    rainFilter.Q.value = 0.65;
    const rainGain = ctx.createGain();
    rainGain.gain.value = 0.0;
    rainSrc.connect(rainSubTrim).connect(rainFilter).connect(rainGain).connect(ambience);
    this.rainFilter = rainFilter;
    this.rainGain = rainGain;

    // 4. Breathing loop (-> sfxGain)
    const breathSrc = this.makeNoiseLoop(ctx, this.pinkNoiseBuffer);
    const breathFilter = ctx.createBiquadFilter();
    breathFilter.type = 'bandpass';
    breathFilter.frequency.value = 820;
    breathFilter.Q.value = 3.2;
    const breathGain = ctx.createGain();
    breathGain.gain.value = 0.0;
    breathSrc.connect(breathFilter).connect(breathGain).connect(sfx);
    this.breathGain = breathGain;

    // 5. Stadium Crowd Ambience bus (shared crowdCheerGain -> ambienceGain)
    const crowdCheerGain = ctx.createGain();
    crowdCheerGain.gain.value = 1.0;
    crowdCheerGain.connect(ambience);
    this.crowdCheerGain = crowdCheerGain;

    // Synth crowd fallback nodes (automatically muted once crowd_loop.mp3 is decoded)
    const crowdLowSrc = this.makeNoiseLoop(ctx, this.pinkNoiseBuffer, 0);
    const crowdLowFilter = ctx.createBiquadFilter();
    crowdLowFilter.type = 'bandpass';
    crowdLowFilter.frequency.value = 340;
    crowdLowFilter.Q.value = 0.65;
    const crowdLowMix = ctx.createGain();
    crowdLowMix.gain.value = 0.72;

    const crowdMidSrc = this.makeNoiseLoop(ctx, this.pinkNoiseBuffer, 1.85);
    const crowdMidFilter = ctx.createBiquadFilter();
    crowdMidFilter.type = 'bandpass';
    crowdMidFilter.frequency.value = 860;
    crowdMidFilter.Q.value = 0.8;
    const crowdMidMix = ctx.createGain();
    crowdMidMix.gain.value = 0.45;

    const crowdFilter = ctx.createBiquadFilter();
    crowdFilter.type = 'lowpass';
    crowdFilter.frequency.value = AudioSystem.CROWD_BASE_FREQ;
    crowdFilter.Q.value = 0.6;

    const crowdLfoGain = ctx.createGain();
    crowdLfoGain.gain.value = 1.0;

    const lfo1 = ctx.createOscillator();
    lfo1.type = 'sine';
    lfo1.frequency.value = 0.11;
    const lfo1Depth = ctx.createGain();
    lfo1Depth.gain.value = 0.09;
    lfo1.connect(lfo1Depth).connect(crowdLfoGain.gain);
    lfo1.start();

    const lfo2 = ctx.createOscillator();
    lfo2.type = 'sine';
    lfo2.frequency.value = 0.17;
    const lfo2Depth = ctx.createGain();
    lfo2Depth.gain.value = 0.055;
    lfo2.connect(lfo2Depth).connect(crowdLfoGain.gain);
    lfo2.start();

    const crowdBaseGain = ctx.createGain();
    crowdBaseGain.gain.value = 0.0;

    crowdLowSrc.connect(crowdLowFilter).connect(crowdLowMix).connect(crowdFilter);
    crowdMidSrc.connect(crowdMidFilter).connect(crowdMidMix).connect(crowdFilter);
    crowdFilter.connect(crowdLfoGain).connect(crowdBaseGain).connect(crowdCheerGain);

    this.crowdFilter = crowdFilter;
    this.crowdBaseGain = crowdBaseGain;

    // Decode all prefetched public/audio/*.mp3 files now that AudioContext is live
    for (const [key, arr] of this.rawBuffers.entries()) {
      this.decodePromises.push(this.decodeCue(key, arr));
    }

    // 6. BGM looping audio element
    try {
      const bgm = new Audio('assets/audio/bgm_match.mp3');
      bgm.loop = true;
      bgm.volume = this.muted ? 0 : 0.24 * this.masterVolume;
      this.bgmEl = bgm;
      if (!this.muted) {
        bgm.play().catch(() => {});
      }
    } catch {
      // ignore
    }
  }

  private createSeamlessPinkNoiseBuffer(ctx: AudioContext, seconds: number): AudioBuffer {
    const sr = ctx.sampleRate;
    const len = Math.floor(sr * seconds);
    const fadeLen = Math.min(Math.floor(sr * 0.12), Math.floor(len * 0.1));
    const raw = new Float32Array(len + fadeLen);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < raw.length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      const pink = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
      b6 = white * 0.115926;
      raw[i] = Math.max(-1, Math.min(1, pink));
    }
    const buf = ctx.createBuffer(1, len, sr);
    const out = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      if (i < fadeLen) {
        const t = i / fadeLen;
        out[i] = raw[i] * t + raw[len + i] * (1 - t);
      } else {
        out[i] = raw[i];
      }
    }
    return buf;
  }

  private createSeamlessBrownNoiseBuffer(ctx: AudioContext, seconds: number): AudioBuffer {
    const sr = ctx.sampleRate;
    const len = Math.floor(sr * seconds);
    const fadeLen = Math.min(Math.floor(sr * 0.12), Math.floor(len * 0.1));
    const raw = new Float32Array(len + fadeLen);
    let lastOut = 0;
    for (let i = 0; i < raw.length; i++) {
      const white = Math.random() * 2 - 1;
      lastOut = (lastOut + 0.02 * white) / 1.02;
      raw[i] = Math.max(-1, Math.min(1, lastOut * 3.2));
    }
    const buf = ctx.createBuffer(1, len, sr);
    const out = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      if (i < fadeLen) {
        const t = i / fadeLen;
        out[i] = raw[i] * t + raw[len + i] * (1 - t);
      } else {
        out[i] = raw[i];
      }
    }
    return buf;
  }

  private makeNoiseLoop(ctx: AudioContext, buf: AudioBuffer, offsetSec = 0): AudioBufferSourceNode {
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    src.start(0, offsetSec % Math.max(0.1, buf.duration));
    return src;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.82 * this.masterVolume, this.ctx.currentTime, 0.04);
    }
    if (this.bgmEl) {
      this.bgmEl.volume = muted ? 0 : 0.24 * this.masterVolume;
      if (muted) this.bgmEl.pause();
      else if (this.unlocked) this.bgmEl.play().catch(() => {});
    }
  }

  /** Called every frame during active match to modulate continuous ambient & flight audio */
  public updateContinuous(
    dt: number,
    active: boolean,
    speed: number,
    altitude: number,
    turnIntensity: number,
    staminaRatio: number,
    sprinting: boolean,
    weather: WeatherType,
    stormWeight?: number
  ): void {
    if (
      !this.ctx ||
      !this.windGain ||
      !this.windFilter ||
      !this.flightGain ||
      !this.flightFilter ||
      !this.rainGain ||
      !this.rainFilter ||
      !this.breathGain ||
      !this.crowdBaseGain
    ) {
      return;
    }
    const now = this.ctx.currentTime;
    if (!active) {
      this.windGain.gain.setTargetAtTime(0, now, 0.15);
      this.flightGain.gain.setTargetAtTime(0, now, 0.15);
      this.rainGain.gain.setTargetAtTime(0, now, 0.15);
      this.breathGain.gain.setTargetAtTime(0, now, 0.15);
      this.crowdBaseGain.gain.setTargetAtTime(0, now, 0.25);
      if (this.crowdMp3Gain) this.crowdMp3Gain.gain.setTargetAtTime(AudioSystem.CROWD_BASE_LEVEL * 0.32, now, 0.35);
      if (this.rainMp3Gain) this.rainMp3Gain.gain.setTargetAtTime(0, now, 0.25);
      if (this.broomMp3Gain) this.broomMp3Gain.gain.setTargetAtTime(0, now, 0.18);
      return;
    }

    const stormIntensity = stormWeight !== undefined ? Math.max(0, Math.min(1, stormWeight)) : weather === 'storm' ? 1 : 0;
    const fbScale = this.flightBreathVolume;

    // 1. Continuous Stadium Crowd Ambience (prefers crowd_loop.mp3; falls back to synth pink noise)
    const weatherCrowdDip = 1 - stormIntensity * 0.16;
    const crowdTarget = AudioSystem.CROWD_BASE_LEVEL * weatherCrowdDip;
    if (this.crowdMp3Gain) {
      this.crowdMp3Gain.gain.setTargetAtTime(crowdTarget, now, 0.3);
      this.crowdBaseGain.gain.setTargetAtTime(0, now, 0.25);
    } else {
      this.crowdBaseGain.gain.setTargetAtTime(crowdTarget, now, 0.3);
    }

    // 2. Altitude + speed wind (ambienceGain already scales master ambience volume)
    const altNorm = Math.min(1, altitude / 95);
    const spdNorm = Math.min(1, speed / 48);
    this.windFilter.frequency.setTargetAtTime(240 + altNorm * 580 + spdNorm * 280 + stormIntensity * 120, now, 0.08);
    this.windGain.gain.setTargetAtTime(0.032 + altNorm * 0.13 + spdNorm * 0.1 + stormIntensity * 0.04, now, 0.08);

    // 3. Broom flight propulsion & sharp turn air-cut (prefers broom_whoosh.mp3 with playbackRate speed modulation)
    const turnBoost = Math.min(1, turnIntensity) * 0.14;
    if (this.broomMp3Gain && this.broomMp3Src) {
      const targetRate = 0.76 + spdNorm * 0.88 + Math.min(1, turnIntensity) * 0.24 + (sprinting ? 0.12 : 0);
      this.broomMp3Src.playbackRate.setTargetAtTime(targetRate, now, 0.06);
      this.broomMp3Gain.gain.setTargetAtTime((spdNorm * 0.22 + turnBoost) * fbScale, now, 0.06);
      this.flightGain.gain.setTargetAtTime(0, now, 0.12);
    } else {
      this.flightFilter.frequency.setTargetAtTime(480 + spdNorm * 1100 + turnIntensity * 450, now, 0.05);
      this.flightGain.gain.setTargetAtTime((spdNorm * 0.14 + turnBoost) * fbScale, now, 0.05);
    }

    // 4. Soft, warm, muffled stadium rainfall (prefers rain_dull.mp3; falls back to brown noise)
    const rainTarget = 0.14 * stormIntensity;
    if (this.rainMp3Gain) {
      this.rainMp3Gain.gain.setTargetAtTime(rainTarget, now, 0.28);
      this.rainGain.gain.setTargetAtTime(0, now, 0.25);
    } else {
      this.rainFilter.frequency.setTargetAtTime(500 + stormIntensity * 80, now, 0.25);
      this.rainGain.gain.setTargetAtTime(0.105 * stormIntensity, now, 0.25);
    }

    // 5. Breathing sound intensifies with low stamina & sprinting
    const exertion = Math.max(0, (1 - staminaRatio) * 0.9 + (sprinting ? 0.35 : 0));
    if (exertion > 0.25) {
      const rate = 2.4 + exertion * 2.8;
      this.breathPhase += dt * rate;
      const pulse = Math.max(0, Math.sin(this.breathPhase));
      const amp = Math.min(0.18, (exertion - 0.2) * 0.16 * pulse * pulse) * fbScale;
      this.breathGain.gain.setTargetAtTime(amp, now, 0.04);
    } else {
      this.breathGain.gain.setTargetAtTime(0, now, 0.15);
    }
  }

  /** Storm lightning pre-strike electric static warning (prefers lightning_warning.mp3) */
  public playLightningWarning(): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    if (this.playBufferCue('lightning_warning', 'sfx', { gain: 0.42 })) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(180, now);
    osc.frequency.exponentialRampToValueAtTime(880, now + 0.55);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.12, now + 0.15);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.62);
    osc.connect(g).connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.65);
  }

  public playThunder(delaySec = 0, proximity = 0.7): void {
    if (!this.ctx || !this.ambienceGain || !this.noiseBuffer || this.muted || this.ambientVolume <= 0.01) return;
    const prox = Math.max(0.25, Math.min(1.0, proximity));
    if (this.playBufferCue('lightning_strike', 'ambience', { gain: 0.68 * prox, delaySec, playbackRate: 0.92 + prox * 0.14 })) {
      return;
    }
    const ctx = this.ctx;
    const master = this.ambienceGain;
    const vol = 1.0;
    const t0 = ctx.currentTime + Math.max(0, delaySec);

    // 1. Sharp high-voltage electric crack/snap (most prominent on close strikes)
    const crackSrc = ctx.createBufferSource();
    crackSrc.buffer = this.noiseBuffer;
    const crackFilter = ctx.createBiquadFilter();
    crackFilter.type = 'bandpass';
    crackFilter.frequency.setValueAtTime(1650 + prox * 1100, t0);
    crackFilter.frequency.exponentialRampToValueAtTime(280, t0 + 0.24);
    crackFilter.Q.value = 1.2;
    const crackGain = ctx.createGain();
    crackGain.gain.setValueAtTime(0.001, t0);
    crackGain.gain.linearRampToValueAtTime(0.52 * prox * vol, t0 + 0.008);
    crackGain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.28);
    crackSrc.connect(crackFilter).connect(crackGain).connect(master);
    crackSrc.start(t0, Math.random() * 0.4);
    crackSrc.stop(t0 + 0.3);

    // 2. Heavy sub-bass thunderclap boom
    const subOsc = ctx.createOscillator();
    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime(92, t0 + 0.02);
    subOsc.frequency.exponentialRampToValueAtTime(28, t0 + 0.85);
    const subGain = ctx.createGain();
    subGain.gain.setValueAtTime(0.001, t0 + 0.02);
    subGain.gain.linearRampToValueAtTime(0.58 * prox * vol, t0 + 0.06);
    subGain.gain.exponentialRampToValueAtTime(0.001, t0 + 1.15);
    subOsc.connect(subGain).connect(master);
    subOsc.start(t0 + 0.02);
    subOsc.stop(t0 + 1.2);

    // 3. Main rolling thunder body
    const mainSrc = ctx.createBufferSource();
    mainSrc.buffer = this.noiseBuffer;
    mainSrc.loop = true;
    const mainFilter = ctx.createBiquadFilter();
    mainFilter.type = 'lowpass';
    mainFilter.frequency.setValueAtTime(360 + prox * 140, t0);
    mainFilter.frequency.exponentialRampToValueAtTime(58, t0 + 2.5);
    const mainGain = ctx.createGain();
    mainGain.gain.setValueAtTime(0.005, t0);
    mainGain.gain.linearRampToValueAtTime(0.68 * prox * vol, t0 + 0.09);
    mainGain.gain.exponentialRampToValueAtTime(0.001, t0 + 2.7);
    mainSrc.connect(mainFilter).connect(mainGain).connect(master);
    mainSrc.start(t0, Math.random() * 0.6);
    mainSrc.stop(t0 + 2.8);

    // 4. Staggered stadium & valley mountain echo reflections
    const echoes = [
      { dt: 0.42, amp: 0.34, dur: 1.65, freq: 240, pan: -0.45 },
      { dt: 0.92, amp: 0.22, dur: 1.85, freq: 185, pan: 0.5 },
      { dt: 1.48, amp: 0.13, dur: 1.9, freq: 135, pan: -0.25 },
    ];
    for (const ec of echoes) {
      const te = t0 + ec.dt;
      const eSrc = ctx.createBufferSource();
      eSrc.buffer = this.noiseBuffer;
      eSrc.loop = true;
      const eFilter = ctx.createBiquadFilter();
      eFilter.type = 'lowpass';
      eFilter.frequency.setValueAtTime(ec.freq, te);
      eFilter.frequency.exponentialRampToValueAtTime(48, te + ec.dur);
      const eGain = ctx.createGain();
      eGain.gain.setValueAtTime(0.001, te);
      eGain.gain.linearRampToValueAtTime(ec.amp * prox * vol, te + 0.14);
      eGain.gain.exponentialRampToValueAtTime(0.001, te + ec.dur);
      const panner = this.createSafePanner(ctx, ec.pan);
      if (panner) {
        eSrc.connect(eFilter).connect(eGain).connect(panner).connect(master);
      } else {
        eSrc.connect(eFilter).connect(eGain).connect(master);
      }
      eSrc.start(te, Math.random() * 0.8);
      eSrc.stop(te + ec.dur + 0.05);
    }
  }

  public playWhistle(long = false): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const now = this.ctx.currentTime;
    const dur = long ? 0.85 : 0.38;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(2850, now);
    osc.frequency.setValueAtTime(2980, now + dur * 0.45);
    // Pea-whistle trill
    const lfo = this.ctx.createOscillator();
    lfo.frequency.value = 34;
    const lfoGain = this.ctx.createGain();
    lfoGain.gain.value = 110;
    lfo.connect(lfoGain).connect(osc.frequency);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.24, now + 0.03);
    gain.gain.setValueAtTime(0.22, now + dur - 0.06);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    osc.connect(gain).connect(this.sfxGain);
    osc.start(now);
    lfo.start(now);
    osc.stop(now + dur + 0.02);
    lfo.stop(now + dur + 0.02);
  }

  public playGoalCheer(isPowerShot = false): void {
    if (!this.ctx || !this.sfxGain || !this.ambienceGain || !this.noiseBuffer || this.muted) return;
    const ctx = this.ctx;
    const sfxBus = this.sfxGain;
    const now = ctx.currentTime;
    const boomScale = isPowerShot ? 1.15 : 1.0;

    // 1. Trigger goal_chime.mp3 if available, otherwise fall back to synth boom + chime arpeggio
    const playedChimeMp3 = this.playBufferCue('goal_chime', 'sfx', {
      gain: isPowerShot ? 0.72 : 0.62,
    });

    if (!playedChimeMp3) {
      // Warm magical boom & sub-bass impact thump (fallback)
      const subOsc = ctx.createOscillator();
      subOsc.type = 'sine';
      subOsc.frequency.setValueAtTime(isPowerShot ? 142 : 124, now);
      subOsc.frequency.exponentialRampToValueAtTime(34, now + 0.5);
      const subGain = ctx.createGain();
      subGain.gain.setValueAtTime(0.001, now);
      subGain.gain.linearRampToValueAtTime(Math.min(0.55, 0.44 * boomScale), now + 0.016);
      subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.64);
      subOsc.connect(subGain).connect(sfxBus);
      subOsc.start(now);
      subOsc.stop(now + 0.68);

      const bodyOsc = ctx.createOscillator();
      bodyOsc.type = 'triangle';
      bodyOsc.frequency.setValueAtTime(isPowerShot ? 210 : 180, now);
      bodyOsc.frequency.exponentialRampToValueAtTime(50, now + 0.26);
      const bodyGain = ctx.createGain();
      bodyGain.gain.setValueAtTime(0.001, now);
      bodyGain.gain.linearRampToValueAtTime(Math.min(0.38, 0.3 * boomScale), now + 0.012);
      bodyGain.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
      bodyOsc.connect(bodyGain).connect(sfxBus);
      bodyOsc.start(now);
      bodyOsc.stop(now + 0.35);

      const blastSrc = ctx.createBufferSource();
      blastSrc.buffer = this.pinkNoiseBuffer || this.noiseBuffer;
      const blastFilter = ctx.createBiquadFilter();
      blastFilter.type = 'lowpass';
      blastFilter.frequency.setValueAtTime(isPowerShot ? 480 : 390, now);
      blastFilter.frequency.exponentialRampToValueAtTime(75, now + 0.6);
      const blastGain = ctx.createGain();
      blastGain.gain.setValueAtTime(0.001, now);
      blastGain.gain.linearRampToValueAtTime(Math.min(0.42, 0.32 * boomScale), now + 0.025);
      blastGain.gain.exponentialRampToValueAtTime(0.001, now + 0.68);
      blastSrc.connect(blastFilter).connect(blastGain).connect(sfxBus);
      blastSrc.start(now);
      blastSrc.stop(now + 0.72);

      // Magical chime arpeggio
      const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98];
      notes.forEach((freq, i) => {
        const t0 = now + 0.03 + i * 0.058;
        const osc = ctx.createOscillator();
        osc.type = i % 2 === 0 ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(freq, t0);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.001, t0);
        g.gain.linearRampToValueAtTime(0.16, t0 + 0.018);
        g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.72);
        osc.connect(g).connect(sfxBus);
        osc.start(t0);
        osc.stop(t0 + 0.76);
      });
    }

    // 2. Staggered firework launches & aerial sky-pops
    const burstTimes = isPowerShot ? [0.16, 0.48, 0.82, 1.18, 1.54] : [0.18, 0.56, 0.96, 1.38];
    burstTimes.forEach((delay, idx) => {
      const tBurst = now + delay;
      const popOsc = ctx.createOscillator();
      popOsc.type = 'sine';
      popOsc.frequency.setValueAtTime(170 + (idx % 2) * 32, tBurst);
      popOsc.frequency.exponentialRampToValueAtTime(42, tBurst + 0.16);
      const popGain = ctx.createGain();
      popGain.gain.setValueAtTime(0.001, tBurst);
      popGain.gain.linearRampToValueAtTime(0.18 * (idx === 0 ? 1.05 : 0.78), tBurst + 0.008);
      popGain.gain.exponentialRampToValueAtTime(0.001, tBurst + 0.2);
      popOsc.connect(popGain).connect(sfxBus);
      popOsc.start(tBurst);
      popOsc.stop(tBurst + 0.22);
    });

    // 3. Balanced Stadium Crowd Cheer Swell (~3.6s)
    // Prefer goal_cheer.mp3 with peak strictly capped at 1.5x–1.8x of crowd_loop.mp3, smoothly fading back
    const peakMult = isPowerShot
      ? AudioSystem.CROWD_POWER_CHEER_PEAK_MULT
      : AudioSystem.CROWD_CHEER_PEAK_MULT;
    const cheerPeakGain = AudioSystem.CROWD_BASE_LEVEL * peakMult;
    const cheerBuf = this.buffers.get('goal_cheer');

    if (cheerBuf) {
      const cheerSrc = ctx.createBufferSource();
      cheerSrc.buffer = cheerBuf;
      const cheerGain = ctx.createGain();
      const dur = Math.min(3.8, cheerBuf.duration);
      cheerGain.gain.setValueAtTime(0.001, now);
      cheerGain.gain.linearRampToValueAtTime(cheerPeakGain, now + 0.35);
      cheerGain.gain.setValueAtTime(cheerPeakGain * 0.92, now + Math.max(0.6, dur - 1.4));
      cheerGain.gain.linearRampToValueAtTime(0.0001, now + dur);
      cheerSrc.connect(cheerGain).connect(this.ambienceGain);
      cheerSrc.start(now);

      // Gently duck crowd_loop during cheer peak so combined level stays strictly within 1.5x–1.8x
      if (this.crowdCheerGain) {
        const gParam = this.crowdCheerGain.gain;
        gParam.cancelScheduledValues(now);
        gParam.setValueAtTime(gParam.value, now);
        gParam.linearRampToValueAtTime(0.55, now + 0.35);
        gParam.setValueAtTime(0.55, now + Math.max(0.6, dur - 1.4));
        gParam.linearRampToValueAtTime(1.0, now + dur);
      }
    } else if (this.crowdCheerGain && this.crowdFilter) {
      const peakFreq = isPowerShot ? 1750 : 1600;
      const gainParam = this.crowdCheerGain.gain;
      const freqParam = this.crowdFilter.frequency;

      gainParam.cancelScheduledValues(now);
      gainParam.setValueAtTime(Math.max(1.0, gainParam.value), now);
      gainParam.linearRampToValueAtTime(peakMult, now + 0.48);
      gainParam.linearRampToValueAtTime(peakMult * 0.92, now + 1.85);
      gainParam.linearRampToValueAtTime(1.0, now + 3.8);

      freqParam.cancelScheduledValues(now);
      freqParam.setValueAtTime(Math.max(AudioSystem.CROWD_BASE_FREQ, freqParam.value), now);
      freqParam.exponentialRampToValueAtTime(peakFreq, now + 0.52);
      freqParam.exponentialRampToValueAtTime(peakFreq * 0.88, now + 1.9);
      freqParam.exponentialRampToValueAtTime(AudioSystem.CROWD_BASE_FREQ, now + 3.8);
    }
  }

  public playHoopClang(): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    if (this.playBufferCue('rim_clang', 'sfx', { gain: 0.65 })) return;
    const now = this.ctx.currentTime;
    [740, 1185, 1890, 2610].forEach((freq, idx) => {
      if (!this.ctx || !this.sfxGain) return;
      const osc = this.ctx.createOscillator();
      osc.type = idx % 2 === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, now);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.22 / (idx + 1), now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.45 - idx * 0.06);
      osc.connect(g).connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.5);
    });
  }

  public playPowerShotCharge(): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(620, now + 0.48);
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 1200;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.02, now);
    g.gain.linearRampToValueAtTime(0.18, now + 0.42);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.52);
    osc.connect(filter).connect(g).connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.54);
  }

  public playShotRelease(typeOrPower: boolean | ShotType): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    if (typeOrPower === true || typeOrPower === 'power') {
      if (this.playBufferCue('power_shot', 'sfx', { gain: 0.78 })) return;
      this.playPowerShotSonicBoom();
      return;
    }
    if (typeOrPower === 'finesse') {
      if (this.playBufferCue('finesse_shot', 'sfx', { gain: 0.68 })) return;
    } else {
      if (this.playBufferCue('finesse_shot', 'sfx', { gain: 0.52, playbackRate: 1.15 })) return;
    }
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(340, now);
    osc.frequency.exponentialRampToValueAtTime(98, now + 0.16);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.26, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(g).connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.2);
  }

  /** Thunderous sonic-boom + fiery whoosh SFX for Power Shot release (synth fallback) */
  public playPowerShotSonicBoom(): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const ctx = this.ctx;
    const master = this.sfxGain;
    const now = ctx.currentTime;

    // 1. Sub-bass sonic boom punch
    const sub = ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(190, now);
    sub.frequency.exponentialRampToValueAtTime(36, now + 0.42);
    const subG = ctx.createGain();
    subG.gain.setValueAtTime(0.001, now);
    subG.gain.linearRampToValueAtTime(0.68, now + 0.012);
    subG.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
    sub.connect(subG).connect(master);
    sub.start(now);
    sub.stop(now + 0.5);

    // 2. Fiery sawtooth crack
    const crack = ctx.createOscillator();
    crack.type = 'sawtooth';
    crack.frequency.setValueAtTime(420, now);
    crack.frequency.exponentialRampToValueAtTime(64, now + 0.28);
    const crackFilter = ctx.createBiquadFilter();
    crackFilter.type = 'lowpass';
    crackFilter.frequency.setValueAtTime(2400, now);
    crackFilter.frequency.exponentialRampToValueAtTime(280, now + 0.32);
    const crackG = ctx.createGain();
    crackG.gain.setValueAtTime(0.36, now);
    crackG.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
    crack.connect(crackFilter).connect(crackG).connect(master);
    crack.start(now);
    crack.stop(now + 0.36);

    // 3. Supersonic air-tear noise shockwave
    if (this.noiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(2600, now);
      bp.frequency.exponentialRampToValueAtTime(320, now + 0.46);
      bp.Q.value = 1.6;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.01, now);
      ng.gain.linearRampToValueAtTime(0.54, now + 0.015);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
      src.connect(bp).connect(ng).connect(master);
      src.start(now, Math.random() * 0.4);
      src.stop(now + 0.5);
    }
  }

  /** Crisp UI lock confirmation chime when swiping Shoot button into POWER SHOT or FINESSE */
  public playShotLockConfirm(type: 'power' | 'finesse'): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const ctx = this.ctx;
    const master = this.sfxGain;
    const now = ctx.currentTime;
    const freqs = type === 'power' ? [587.33, 880] : [659.25, 1046.5];
    freqs.forEach((f, idx) => {
      const t0 = now + idx * 0.045;
      const osc = ctx.createOscillator();
      osc.type = type === 'power' ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(f, t0);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, t0);
      g.gain.linearRampToValueAtTime(0.18, t0 + 0.01);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.14);
      osc.connect(g).connect(master);
      osc.start(t0);
      osc.stop(t0 + 0.16);
    });
  }

  /** Soft tick when cancelling a swipe-to-shoot gesture */
  public playSwipeCancel(): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(210, now + 0.09);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.12, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    osc.connect(g).connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  /** Crisp Quarterback snap + air-whip SFX for Bullet / Lob / Curved Pass release */
  public playPassRelease(type: 'bullet' | 'lob' | 'curve'): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    if (type === 'curve') {
      if (this.playBufferCue('pass_curve', 'sfx', { gain: 0.65 })) return;
    } else {
      if (this.playBufferCue('pass_throw', 'sfx', { gain: 0.62, playbackRate: type === 'lob' ? 0.88 : 1.06 })) return;
    }
    const ctx = this.ctx;
    const master = this.sfxGain;
    const now = ctx.currentTime;

    // 1. Crisp hand-snap pop
    const snap = ctx.createOscillator();
    snap.type = 'triangle';
    snap.frequency.setValueAtTime(type === 'bullet' ? 520 : type === 'curve' ? 620 : 410, now);
    snap.frequency.exponentialRampToValueAtTime(type === 'lob' ? 190 : 140, now + 0.11);
    const snapG = ctx.createGain();
    snapG.gain.setValueAtTime(0.001, now);
    snapG.gain.linearRampToValueAtTime(0.26, now + 0.008);
    snapG.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    snap.connect(snapG).connect(master);
    snap.start(now);
    snap.stop(now + 0.14);

    // 2. Crisp directional whoosh
    if (this.noiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(type === 'bullet' ? 1450 : type === 'curve' ? 1800 : 920, now);
      bp.frequency.exponentialRampToValueAtTime(type === 'lob' ? 1650 : 540, now + 0.18);
      bp.Q.value = 2.4;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.001, now);
      ng.gain.linearRampToValueAtTime(0.24, now + 0.02);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.21);
      src.connect(bp).connect(ng).connect(master);
      src.start(now, Math.random() * 0.5);
      src.stop(now + 0.22);
    }

    // 3. Cyan-gold shimmer chime for Curved Box Pass
    if (type === 'curve') {
      [784, 1174.66].forEach((f, idx) => {
        const t0 = now + idx * 0.035;
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(f, t0);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.001, t0);
        g.gain.linearRampToValueAtTime(0.14, t0 + 0.01);
        g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.18);
        osc.connect(g).connect(master);
        osc.start(t0);
        osc.stop(t0 + 0.2);
      });
    }
  }

  /** Crisp magnetic catch pop + bright confirmation ping when teammate catches a pass */
  public playPassCatch(): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const ctx = this.ctx;
    const master = this.sfxGain;
    const now = ctx.currentTime;

    // Glove thump
    const thump = ctx.createOscillator();
    thump.type = 'sine';
    thump.frequency.setValueAtTime(240, now);
    thump.frequency.exponentialRampToValueAtTime(78, now + 0.09);
    const thumpG = ctx.createGain();
    thumpG.gain.setValueAtTime(0.001, now);
    thumpG.gain.linearRampToValueAtTime(0.32, now + 0.008);
    thumpG.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    thump.connect(thumpG).connect(master);
    thump.start(now);
    thump.stop(now + 0.12);

    // Bright catch confirmation chime
    const ping = ctx.createOscillator();
    ping.type = 'triangle';
    ping.frequency.setValueAtTime(660, now + 0.015);
    ping.frequency.exponentialRampToValueAtTime(990, now + 0.11);
    const pingG = ctx.createGain();
    pingG.gain.setValueAtTime(0.001, now + 0.015);
    pingG.gain.linearRampToValueAtTime(0.14, now + 0.03);
    pingG.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    ping.connect(pingG).connect(master);
    ping.start(now + 0.015);
    ping.stop(now + 0.16);
  }

  public playBarrierResonance(): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const now = this.ctx.currentTime;
    [330, 495, 660, 990].forEach((freq, i) => {
      if (!this.ctx || !this.sfxGain) return;
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.12, now + 0.55);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.14 / (i + 1), now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.6);
      osc.connect(g).connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.62);
    });
  }

  public playWhoosh(highPitch = false): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(highPitch ? 1400 : 420, now);
    f.frequency.exponentialRampToValueAtTime(highPitch ? 450 : 1200, now + 0.24);
    f.Q.value = 2.0;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.01, now);
    g.gain.linearRampToValueAtTime(0.28, now + 0.06);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    src.connect(f).connect(g).connect(this.sfxGain);
    src.start(now);
    src.stop(now + 0.3);
  }

  /** Creates a StereoPannerNode if supported, returning null on legacy Web Audio implementations */
  private createSafePanner(ctx: AudioContext, initialPan = 0): StereoPannerNode | null {
    if (typeof ctx.createStereoPanner !== 'function') return null;
    try {
      const panner = ctx.createStereoPanner();
      panner.pan.setValueAtTime(Math.max(-1, Math.min(1, initialPan)), ctx.currentTime);
      return panner;
    } catch {
      return null;
    }
  }

  /** Plays skill_move.mp3 (modulated per move) or falls back to synthesized wind-cutting SFX for all 8 Aerial Skill Moves */
  public playSkillMoveSfx(move: ActiveSkillMove, dir = 1): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer || this.muted) return;
    const rateMap: Record<ActiveSkillMove, number> = {
      lane_change: 1.15,
      barrel_roll: 1.0,
      sloth_grip: 0.78,
      rainbow_flick: 1.22,
      elastico: 1.08,
      fake_shot: 0.94,
      heel_to_heel: 1.18,
      roulette: 1.05,
    };
    const panDir = dir >= 0 ? 1 : -1;
    if (this.playBufferCue('skill_move', 'sfx', { gain: 0.65, playbackRate: rateMap[move] ?? 1.0, pan: panDir * 0.25 })) {
      return;
    }
    const ctx = this.ctx;
    const master = this.sfxGain;
    const now = ctx.currentTime;

    // 1. Lane Change & Barrel Roll: crisp lateral air-slice whoosh with stereo sweep
    if (move === 'barrel_roll' || move === 'lane_change') {
      const isLane = move === 'lane_change';
      const panner = this.createSafePanner(ctx, -0.72 * panDir);
      const dest: AudioNode = panner || master;
      if (panner) {
        panner.pan.linearRampToValueAtTime(0.76 * panDir, now + (isLane ? 0.26 : 0.34));
        panner.connect(master);
      }

      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(isLane ? 920 : 680, now);
      bp.frequency.exponentialRampToValueAtTime(isLane ? 3200 : 2650, now + (isLane ? 0.1 : 0.13));
      bp.frequency.exponentialRampToValueAtTime(isLane ? 680 : 540, now + (isLane ? 0.3 : 0.36));
      bp.Q.value = isLane ? 4.0 : 3.4;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.006, now);
      g.gain.linearRampToValueAtTime(isLane ? 0.45 : 0.42, now + 0.04);
      g.gain.exponentialRampToValueAtTime(0.001, now + (isLane ? 0.32 : 0.38));
      src.connect(bp).connect(g).connect(dest);
      src.start(now, Math.random() * 0.4);
      src.stop(now + 0.4);

      const tWhip = now + (isLane ? 0.09 : 0.12);
      const whipSrc = ctx.createBufferSource();
      whipSrc.buffer = this.noiseBuffer;
      const whipFilter = ctx.createBiquadFilter();
      whipFilter.type = 'highpass';
      whipFilter.frequency.setValueAtTime(1900, tWhip);
      whipFilter.frequency.exponentialRampToValueAtTime(3600, tWhip + 0.09);
      const whipGain = ctx.createGain();
      whipGain.gain.setValueAtTime(0.005, tWhip);
      whipGain.gain.linearRampToValueAtTime(0.24, tWhip + 0.025);
      whipGain.gain.exponentialRampToValueAtTime(0.001, tWhip + 0.18);
      whipSrc.connect(whipFilter).connect(whipGain).connect(dest);
      whipSrc.start(tWhip, 0.5 + Math.random() * 0.4);
      whipSrc.stop(tWhip + 0.21);
      return;
    }

    // 2. Sloth Grip Roll (樹懶抱翻轉): sustained inverted wind-rush with low-pass sweep
    if (move === 'sloth_grip') {
      const rushSrc = ctx.createBufferSource();
      rushSrc.buffer = this.noiseBuffer;
      rushSrc.loop = true;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(1550, now);
      lp.frequency.exponentialRampToValueAtTime(390, now + 0.22);
      lp.frequency.linearRampToValueAtTime(480, now + 0.62);
      lp.frequency.exponentialRampToValueAtTime(1320, now + 0.84);
      lp.Q.value = 2.4;
      const rushGain = ctx.createGain();
      rushGain.gain.setValueAtTime(0.006, now);
      rushGain.gain.linearRampToValueAtTime(0.36, now + 0.09);
      rushGain.gain.setValueAtTime(0.3, now + 0.64);
      rushGain.gain.exponentialRampToValueAtTime(0.001, now + 0.86);
      rushSrc.connect(lp).connect(rushGain).connect(master);
      rushSrc.start(now, Math.random() * 0.5);
      rushSrc.stop(now + 0.88);

      const humOsc = ctx.createOscillator();
      humOsc.type = 'sine';
      humOsc.frequency.setValueAtTime(340, now);
      humOsc.frequency.exponentialRampToValueAtTime(195, now + 0.24);
      humOsc.frequency.exponentialRampToValueAtTime(320, now + 0.78);
      const humGain = ctx.createGain();
      humGain.gain.setValueAtTime(0.001, now);
      humGain.gain.linearRampToValueAtTime(0.09, now + 0.08);
      humGain.gain.setValueAtTime(0.075, now + 0.58);
      humGain.gain.exponentialRampToValueAtTime(0.001, now + 0.82);
      humOsc.connect(humGain).connect(master);
      humOsc.start(now);
      humOsc.stop(now + 0.84);
      return;
    }

    // 3. Rainbow Flick (彩虹挑球過頂): airy upward arc chime + low aerodynamic dive whoosh
    if (move === 'rainbow_flick') {
      const flickOsc = ctx.createOscillator();
      flickOsc.type = 'triangle';
      flickOsc.frequency.setValueAtTime(360, now);
      flickOsc.frequency.exponentialRampToValueAtTime(1280, now + 0.24);
      flickOsc.frequency.exponentialRampToValueAtTime(620, now + 0.56);
      const fg = ctx.createGain();
      fg.gain.setValueAtTime(0.001, now);
      fg.gain.linearRampToValueAtTime(0.18, now + 0.04);
      fg.gain.exponentialRampToValueAtTime(0.001, now + 0.58);
      flickOsc.connect(fg).connect(master);
      flickOsc.start(now);
      flickOsc.stop(now + 0.6);

      const rushSrc = ctx.createBufferSource();
      rushSrc.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(520, now);
      bp.frequency.exponentialRampToValueAtTime(2400, now + 0.34);
      bp.frequency.exponentialRampToValueAtTime(900, now + 0.62);
      bp.Q.value = 2.8;
      const rg = ctx.createGain();
      rg.gain.setValueAtTime(0.008, now);
      rg.gain.linearRampToValueAtTime(0.38, now + 0.14);
      rg.gain.exponentialRampToValueAtTime(0.001, now + 0.64);
      rushSrc.connect(bp).connect(rg).connect(master);
      rushSrc.start(now, Math.random() * 0.4);
      rushSrc.stop(now + 0.66);
      return;
    }

    // 4. Elastico (掃帚甩尾假切) & Fake Shot (假射急煞轉向): two-phase feint-then-snap whip
    if (move === 'elastico' || move === 'fake_shot') {
      const isFakeShot = move === 'fake_shot';
      // Phase 1: feint dip / brake windup
      const p1Src = ctx.createBufferSource();
      p1Src.buffer = this.noiseBuffer;
      const f1 = ctx.createBiquadFilter();
      f1.type = 'bandpass';
      f1.frequency.setValueAtTime(isFakeShot ? 1850 : 1450, now);
      f1.frequency.exponentialRampToValueAtTime(320, now + 0.24);
      f1.Q.value = 3.0;
      const g1 = ctx.createGain();
      g1.gain.setValueAtTime(0.008, now);
      g1.gain.linearRampToValueAtTime(0.38, now + 0.04);
      g1.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
      p1Src.connect(f1).connect(g1).connect(master);
      p1Src.start(now, Math.random() * 0.4);
      p1Src.stop(now + 0.28);

      // Phase 2: explosive reverse cut snap
      const tSnap = now + 0.23;
      const snapPanner = this.createSafePanner(ctx, -0.55 * panDir);
      const snapDest: AudioNode = snapPanner || master;
      if (snapPanner) {
        snapPanner.pan.linearRampToValueAtTime(0.75 * panDir, tSnap + 0.22);
        snapPanner.connect(master);
      }
      const p2Src = ctx.createBufferSource();
      p2Src.buffer = this.noiseBuffer;
      const f2 = ctx.createBiquadFilter();
      f2.type = 'bandpass';
      f2.frequency.setValueAtTime(360, tSnap);
      f2.frequency.exponentialRampToValueAtTime(3100, tSnap + 0.14);
      f2.frequency.exponentialRampToValueAtTime(960, tSnap + 0.34);
      f2.Q.value = 3.6;
      const g2 = ctx.createGain();
      g2.gain.setValueAtTime(0.008, tSnap);
      g2.gain.linearRampToValueAtTime(0.46, tSnap + 0.04);
      g2.gain.exponentialRampToValueAtTime(0.001, tSnap + 0.36);
      p2Src.connect(f2).connect(g2).connect(snapDest);
      p2Src.start(tSnap, 0.3);
      p2Src.stop(tSnap + 0.38);
      return;
    }

    // 5. Heel to Heel (拋球直線爆衝): crisp ball tap + jet acceleration whoosh
    if (move === 'heel_to_heel') {
      const tapOsc = ctx.createOscillator();
      tapOsc.type = 'sine';
      tapOsc.frequency.setValueAtTime(520, now);
      tapOsc.frequency.exponentialRampToValueAtTime(190, now + 0.09);
      const tg = ctx.createGain();
      tg.gain.setValueAtTime(0.28, now);
      tg.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
      tapOsc.connect(tg).connect(master);
      tapOsc.start(now);
      tapOsc.stop(now + 0.12);

      const jetSrc = ctx.createBufferSource();
      jetSrc.buffer = this.noiseBuffer;
      const jf = ctx.createBiquadFilter();
      jf.type = 'bandpass';
      jf.frequency.setValueAtTime(420, now + 0.04);
      jf.frequency.exponentialRampToValueAtTime(2950, now + 0.24);
      jf.frequency.exponentialRampToValueAtTime(1250, now + 0.48);
      jf.Q.value = 2.4;
      const jg = ctx.createGain();
      jg.gain.setValueAtTime(0.008, now + 0.04);
      jg.gain.linearRampToValueAtTime(0.46, now + 0.12);
      jg.gain.exponentialRampToValueAtTime(0.001, now + 0.5);
      jetSrc.connect(jf).connect(jg).connect(master);
      jetSrc.start(now + 0.04, 0.2);
      jetSrc.stop(now + 0.52);
      return;
    }

    // 6. Roulette (360° 螺旋迴旋過人): swirling, spiraling stereo LFO-modulated vortex burst
    const spinPanner = this.createSafePanner(ctx, 0);
    const spinDest: AudioNode = spinPanner || master;
    if (spinPanner) {
      const panLfo = ctx.createOscillator();
      panLfo.type = 'sine';
      panLfo.frequency.setValueAtTime(6.5, now);
      panLfo.frequency.exponentialRampToValueAtTime(14.5, now + 0.48);
      const panLfoGain = ctx.createGain();
      panLfoGain.gain.value = 0.86 * panDir;
      panLfo.connect(panLfoGain).connect(spinPanner.pan);
      spinPanner.connect(master);
      panLfo.start(now);
      panLfo.stop(now + 0.58);
    }

    const spinSrc = ctx.createBufferSource();
    spinSrc.buffer = this.noiseBuffer;
    spinSrc.loop = true;
    const spf = ctx.createBiquadFilter();
    spf.type = 'bandpass';
    spf.frequency.setValueAtTime(480, now);
    spf.frequency.exponentialRampToValueAtTime(2650, now + 0.28);
    spf.frequency.exponentialRampToValueAtTime(840, now + 0.56);
    spf.Q.value = 3.8;

    const filterLfo = ctx.createOscillator();
    filterLfo.type = 'sine';
    filterLfo.frequency.setValueAtTime(15, now);
    filterLfo.frequency.exponentialRampToValueAtTime(34, now + 0.48);
    const filterLfoGain = ctx.createGain();
    filterLfoGain.gain.value = 460;
    filterLfo.connect(filterLfoGain).connect(spf.frequency);

    const spg = ctx.createGain();
    spg.gain.setValueAtTime(0.01, now);
    spg.gain.linearRampToValueAtTime(0.45, now + 0.08);
    spg.gain.setValueAtTime(0.4, now + 0.34);
    spg.gain.exponentialRampToValueAtTime(0.001, now + 0.57);
    spinSrc.connect(spf).connect(spg).connect(spinDest);
    spinSrc.start(now, Math.random() * 0.4);
    filterLfo.start(now);
    spinSrc.stop(now + 0.59);
    filterLfo.stop(now + 0.59);

    const boostOsc = ctx.createOscillator();
    boostOsc.type = 'triangle';
    boostOsc.frequency.setValueAtTime(185, now);
    boostOsc.frequency.exponentialRampToValueAtTime(660, now + 0.34);
    boostOsc.frequency.exponentialRampToValueAtTime(420, now + 0.52);
    const bg = ctx.createGain();
    bg.gain.setValueAtTime(0.001, now);
    bg.gain.linearRampToValueAtTime(0.19, now + 0.05);
    bg.gain.exponentialRampToValueAtTime(0.001, now + 0.54);
    boostOsc.connect(bg).connect(spinDest);
    boostOsc.start(now);
    boostOsc.stop(now + 0.56);
  }

  /** Crisp slow-mo emphasis chime when beating a defender or dodging an Iron Thorn */
  public playSkillBeatAccent(): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const ctx = this.ctx;
    const master = this.sfxGain;
    const now = ctx.currentTime;
    [659.25, 987.77, 1318.5].forEach((freq, i) => {
      const t0 = now + i * 0.035;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t0);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, t0);
      g.gain.linearRampToValueAtTime(0.14, t0 + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.28);
      osc.connect(g).connect(master);
      osc.start(t0);
      osc.stop(t0 + 0.3);
    });
  }

  public playImpact(heavy = false): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(heavy ? 130 : 210, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.22);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(heavy ? 0.52 : 0.3, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(g).connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.25);
  }

  public playSpriteCatch(): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    this.playGoalCheer(true);
    const now = this.ctx.currentTime;
    [880, 1108.73, 1318.5, 1760].forEach((f, i) => {
      if (!this.ctx || !this.sfxGain) return;
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, now + i * 0.08);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.18, now + i * 0.08);
      g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.08 + 0.9);
      osc.connect(g).connect(this.sfxGain);
      osc.start(now + i * 0.08);
      osc.stop(now + i * 0.08 + 0.95);
    });
  }

  /** Visual-only Traditional Chinese live text commentary bar (all spoken TTS voicelines removed) */
  public commentate(zhText: string, _enVoiceText?: string, _priority = false): void {
    if (this.onTextCommentary) {
      this.onTextCommentary(zhText);
    }
  }

  /** Dramatic magical whoosh + distant stadium crowd cheer for Loading / Lobby entry */
  public playLoadingIntroSfx(): void {
    if (!this.ctx || !this.sfxGain || !this.ambienceGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;

    // Magical sweeping whoosh
    const whoosh = this.ctx.createBufferSource();
    whoosh.buffer = this.noiseBuffer;
    const wf = this.ctx.createBiquadFilter();
    wf.type = 'bandpass';
    wf.frequency.setValueAtTime(240, now);
    wf.frequency.exponentialRampToValueAtTime(1650, now + 0.45);
    wf.frequency.exponentialRampToValueAtTime(520, now + 1.05);
    wf.Q.value = 2.4;
    const wg = this.ctx.createGain();
    wg.gain.setValueAtTime(0.01, now);
    wg.gain.linearRampToValueAtTime(0.28, now + 0.35);
    wg.gain.exponentialRampToValueAtTime(0.001, now + 1.15);
    whoosh.connect(wf).connect(wg).connect(this.sfxGain);
    whoosh.start(now);
    whoosh.stop(now + 1.2);

    // Distant warm stadium crowd swell
    const crowd = this.ctx.createBufferSource();
    crowd.buffer = this.pinkNoiseBuffer || this.noiseBuffer;
    crowd.loop = true;
    const cf = this.ctx.createBiquadFilter();
    cf.type = 'lowpass';
    cf.frequency.setValueAtTime(880, now);
    cf.Q.value = 0.7;
    const cg = this.ctx.createGain();
    cg.gain.setValueAtTime(0.001, now);
    cg.gain.linearRampToValueAtTime(0.18, now + 0.65);
    cg.gain.exponentialRampToValueAtTime(0.001, now + 2.6);
    crowd.connect(cf).connect(cg).connect(this.ambienceGain);
    crowd.start(now);
    crowd.stop(now + 2.7);

    // Subtle heroic golden chime chord
    [392.0, 493.88, 587.33, 783.99].forEach((freq, i) => {
      if (!this.ctx || !this.sfxGain) return;
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + 0.12 + i * 0.06);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, now + 0.12 + i * 0.06);
      g.gain.linearRampToValueAtTime(0.11, now + 0.16 + i * 0.06);
      g.gain.exponentialRampToValueAtTime(0.001, now + 1.1 + i * 0.06);
      osc.connect(g).connect(this.sfxGain);
      osc.start(now + 0.12 + i * 0.06);
      osc.stop(now + 1.2 + i * 0.06);
    });
  }

  public playUiClick(): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    if (this.playBufferCue('ui_click', 'sfx', { gain: 0.45 })) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, now);
    osc.frequency.exponentialRampToValueAtTime(990, now + 0.06);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.12, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    osc.connect(g).connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.09);
  }
}
