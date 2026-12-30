/**
 * Adaptive 16th-note lookahead step-sequenced Web Audio music engine.
 *
 * Three distinct biome soundscapes (zero external audio files):
 *   - legacy_monolith:     warm terminal synthwave-chiptune in D minor
 *   - node_modules_abyss:  tense bubbling 2-operator FM pulse in F# minor
 *   - ai_slop_singularity: frantic glitchy poly-arpeggio in C phrygian dominant
 *
 * Adaptive stems:
 *   - calm:   Title / attract / low wave pressure (bass + warm arp + sparse hat)
 *   - active: Active waves (adds punchy kick, snare, full hat & driving arp)
 *   - boss:   Multi-phase boss encounter (adds lead melody & sub-bass ostinato)
 *   - urgent: Core HP < 35% or active 3 AM Pager (tempo boost + alarm tick)
 *
 * Dramatic breakdowns:
 *   - Duo Ultimate Phase 1/2: dramatic silence drop -> low basalt rumble pulse
 *   - fakeVictory glitch:     stuttering phrygian glitch-repeat tearing through noise
 */

import type { BiomeId, GameState } from '../core/types';
import type { NoiseBank } from './sfx';

export interface MusicBusGraph {
  ctx: AudioContext;
  musicBus: GainNode;
  musicFilter: BiquadFilterNode;
  musicModeGain: GainNode;
  noise: NoiseBank;
}

type MusicIntensity = 'calm' | 'active' | 'boss' | 'urgent';

interface BiomeTrack {
  bpm: number;
  urgentBpmBoost: number;
  bassMode: 'warm' | 'fm' | 'acid';
  chordRoots: readonly [number, number, number, number]; // MIDI note numbers
  chords: readonly [
    readonly [number, number, number, number],
    readonly [number, number, number, number],
    readonly [number, number, number, number],
    readonly [number, number, number, number],
  ];
  bassPattern: readonly number[]; // 16 steps: -1 = rest, 0 = root, 1 = octave, 2 = 5th/alt
  arpPattern: readonly number[]; // 16 steps: -1 = rest, 0..3 = chord idx, 4..5 = octave+idx
  leadPattern: readonly number[]; // 16 steps: -1 = rest, MIDI offset from root + 24
  kickPattern: readonly number[]; // 16 steps: 0..1 velocity
  snarePattern: readonly number[]; // 16 steps: 0..1 velocity
  hatPattern: readonly number[]; // 16 steps: 0..1 velocity
}

const LOOKAHEAD_SEC = 0.14;
const MAX_MUSIC_VOICES = 26;
const CORE_URGENT_PCT = 35;

const BIOME_TRACKS: Record<BiomeId, BiomeTrack> = {
  // Warm terminal synthwave-chiptune in D minor (Dm9 -> Bbmaj7 -> Gm7 -> A7sus4)
  legacy_monolith: {
    bpm: 114,
    urgentBpmBoost: 18,
    bassMode: 'warm',
    chordRoots: [38, 34, 31, 33],
    chords: [
      [50, 53, 57, 60],
      [46, 50, 53, 57],
      [43, 46, 50, 53],
      [45, 50, 52, 57],
    ],
    bassPattern: [0, -1, 1, 0, -1, 0, 2, -1, 0, -1, 1, -1, 0, 2, 1, -1],
    arpPattern: [0, 1, 2, 3, 2, 1, 4, 2, 0, 2, 3, 1, 5, 3, 2, 1],
    leadPattern: [7, -1, 10, -1, 12, -1, 10, 7, 5, -1, 3, -1, 5, 7, -1, 3],
    kickPattern: [1, 0, 0, 0, 0.9, 0, 0, 0, 1, 0, 0, 0, 0.85, 0, 0.35, 0],
    snarePattern: [0, 0, 0, 0, 0.85, 0, 0, 0, 0, 0, 0, 0, 0.9, 0, 0, 0.25],
    hatPattern: [0.45, 0.2, 0.6, 0.2, 0.4, 0.25, 0.65, 0.2, 0.45, 0.2, 0.6, 0.25, 0.45, 0.25, 0.7, 0.35],
  },

  // Tense bubbling FM/filtered pulse in F# minor (F#m -> Dmaj7 -> Bm7 -> C#7)
  node_modules_abyss: {
    bpm: 122,
    urgentBpmBoost: 20,
    bassMode: 'fm',
    chordRoots: [42, 38, 35, 37],
    chords: [
      [54, 57, 61, 64],
      [50, 54, 57, 61],
      [47, 50, 54, 57],
      [49, 53, 56, 59],
    ],
    bassPattern: [0, 0, -1, 1, 0, -1, 2, 0, -1, 0, 1, -1, 0, -1, 2, 1],
    arpPattern: [0, -1, 2, 4, 1, -1, 3, 2, 0, 5, -1, 2, 3, -1, 1, 4],
    leadPattern: [3, -1, -1, 7, 10, -1, 7, -1, 5, -1, 3, 2, -1, 0, -1, -1],
    kickPattern: [1, 0, 0, 0.3, 0.85, 0, 0, 0, 1, 0, 0.4, 0, 0.85, 0, 0, 0.35],
    snarePattern: [0, 0, 0, 0, 0.8, 0, 0.2, 0, 0, 0, 0, 0.25, 0.85, 0, 0, 0.3],
    hatPattern: [0.35, 0.45, 0.25, 0.65, 0.35, 0.5, 0.2, 0.6, 0.4, 0.45, 0.3, 0.7, 0.4, 0.5, 0.35, 0.65],
  },

  // Frantic glitchy poly-arpeggio in C phrygian dominant (C -> Db -> Bbm -> C)
  ai_slop_singularity: {
    bpm: 134,
    urgentBpmBoost: 22,
    bassMode: 'acid',
    chordRoots: [36, 37, 34, 36],
    chords: [
      [48, 52, 55, 60],
      [49, 53, 56, 61],
      [46, 49, 53, 58],
      [48, 52, 55, 58],
    ],
    bassPattern: [0, 1, 0, 0, 1, 0, 2, 0, 0, 1, 0, 2, 1, 0, 2, 1],
    arpPattern: [0, 1, 2, 0, 3, 4, 2, 1, 5, 0, 3, 2, 4, 1, 5, 3],
    leadPattern: [0, 1, 4, -1, 7, 8, 7, 4, 5, 4, 1, -1, 0, 7, 8, 10],
    kickPattern: [1, 0, 0, 0.4, 1, 0, 0, 0.3, 1, 0, 0.5, 0, 1, 0, 0.45, 0],
    snarePattern: [0, 0, 0, 0, 0.95, 0, 0.3, 0, 0, 0, 0, 0.3, 0.95, 0.25, 0, 0.45],
    hatPattern: [0.5, 0.35, 0.75, 0.35, 0.5, 0.4, 0.8, 0.45, 0.55, 0.4, 0.75, 0.4, 0.55, 0.5, 0.85, 0.6],
  },
};

function midiToHz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function clampFreq(hz: number, sampleRate: number): number {
  const maxHz = Math.max(100, sampleRate * 0.44);
  if (!Number.isFinite(hz)) return 440;
  return Math.min(maxHz, Math.max(20, hz));
}

function createStepPrng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class AdaptiveMusicEngine {
  private readonly bus: MusicBusGraph;
  private readonly activeNodes = new Map<AudioScheduledSourceNode, number>();
  private readonly voiceEndTimes: number[] = [];
  private readonly rng = createStepPrng(0x2026cafe);
  private nextStepTime = 0;
  private stepIndex = 0;
  private currentBiome: BiomeId = 'legacy_monolith';
  private lastModeGain = -1;
  private lastFilterHz = -1;
  private disposed = false;

  constructor(bus: MusicBusGraph) {
    this.bus = bus;
  }

  /** Advance the 16th-note lookahead scheduler and adapt mix/filter to GameState. */
  update(state: GameState, dt: number, muted: boolean): void {
    if (this.disposed || !Number.isFinite(dt) || dt < 0) return;
    const { ctx } = this.bus;
    const now = ctx.currentTime;

    // Reset phase cleanly when biome changes so phrase feels intentional.
    if (state.biome !== this.currentBiome) {
      this.currentBiome = state.biome;
      this.stepIndex = 0;
    }

    const isPaused = state.phase === 'paused';
    const isDraft = state.phase === 'draft';
    const isTitle = state.mode === 'attract';
    const isEnd = state.phase === 'victory' || state.phase === 'game_over';
    const isDuoUltCut = state.duoUltTimer > 0 && (state.duoUltPhase === 1 || state.duoUltPhase === 2);
    const isFakeVictory = Boolean(state.boss?.fakeVictoryTriggered && state.boss.fakeVictoryTimer > 0);

    // Smoothly attenuate & lowpass-muffle music for pause / draft / title dimming.
    const targetModeGain = isPaused
      ? 0.0
      : isEnd
        ? 0.14
        : isDraft
          ? 0.24
          : isTitle
            ? 0.42
            : 1.0;

    const bossActive = Boolean(state.boss && state.boss.active && !state.boss.defeated);
    const corePct = state.core.maxHp > 0 ? (state.core.hp / state.core.maxHp) * 100 : 100;
    const urgent =
      !isTitle &&
      state.phase === 'playing' &&
      (corePct < CORE_URGENT_PCT || state.pagerAlarmActive);

    const intensity: MusicIntensity = bossActive
      ? 'boss'
      : urgent
        ? 'urgent'
        : isTitle || state.enemies.length < 6
          ? 'calm'
          : 'active';

    const targetFilterHz = isPaused
      ? 340
      : isDraft
        ? 520
        : isTitle
          ? 1450
          : intensity === 'boss' || intensity === 'urgent'
            ? 4600
            : intensity === 'active'
              ? 3200
              : 1850;

    this.applyMixTargets(now, targetModeGain, targetFilterHz);

    if (muted || isPaused || isEnd) {
      // Keep scheduler pointer parked right ahead of now so resume never bursts notes.
      this.nextStepTime = now + 0.05;
      return;
    }

    const track = BIOME_TRACKS[this.currentBiome];
    const effectiveBpm =
      track.bpm + (urgent ? track.urgentBpmBoost : bossActive ? 8 : 0) + (state.ultracaveActive ? 6 : 0);
    const stepDur = 60 / Math.max(60, effectiveBpm) / 4;

    // Resnap safely after tab switches / hitches / headless slow frames.
    if (this.nextStepTime < now - 0.1 || this.nextStepTime > now + 1.0) {
      this.nextStepTime = now + 0.03;
    }

    // Schedule at most 6 steps per frame so pathological clocks never hang.
    let scheduled = 0;
    while (this.nextStepTime < now + LOOKAHEAD_SEC && scheduled < 6) {
      const bar = Math.floor(this.stepIndex / 16) % 4;
      const stepInBar = this.stepIndex % 16;
      // Subtle 16th-note swing on odd steps for warm monolith groove.
      const swingOffset =
        this.currentBiome === 'legacy_monolith' && stepInBar % 2 === 1 ? stepDur * 0.07 : 0;
      const t = this.nextStepTime + swingOffset;

      if (isFakeVictory) {
        this.scheduleGlitchBreakdownStep(t, stepDur, stepInBar);
      } else if (isDuoUltCut) {
        if (state.duoUltPhase === 2 && stepInBar % 4 === 0) {
          this.scheduleSubPulse(t, stepDur * 2.2, track.chordRoots[bar]);
        }
      } else {
        this.scheduleBiomeStep(track, bar, stepInBar, t, stepDur, intensity, urgent && !isTitle);
      }

      this.nextStepTime += stepDur;
      this.stepIndex = (this.stepIndex + 1) % 64;
      scheduled++;
    }
  }

  /** Stop all scheduled/ringing oscillators immediately (zero leaks). */
  stopAll(): void {
    for (const node of this.activeNodes.keys()) {
      try {
        node.stop();
      } catch {
        // Ignore already stopped sources.
      }
      try {
        node.disconnect();
      } catch {
        // Ignore teardown disconnect errors.
      }
    }
    this.activeNodes.clear();
    this.voiceEndTimes.length = 0;
    this.nextStepTime = 0;
  }

  /** Park scheduler pointer slightly ahead of now so resume after suspend never bursts queued notes. */
  park(): void {
    const now = this.bus.ctx.currentTime;
    const safeNow = Number.isFinite(now) ? now : 0;
    this.nextStepTime = safeNow + 0.05;
  }

  dispose(): void {
    this.disposed = true;
    this.stopAll();
  }

  // -------------------------------------------------------------------------
  // Mix & Stem Scheduling
  // -------------------------------------------------------------------------

  private applyMixTargets(now: number, modeGain: number, filterHz: number): void {
    if (Math.abs(modeGain - this.lastModeGain) > 0.01) {
      this.lastModeGain = modeGain;
      const param = this.bus.musicModeGain.gain;
      try {
        param.cancelScheduledValues(now);
        param.setValueAtTime(Math.max(0, param.value), now);
        param.linearRampToValueAtTime(modeGain, now + 0.08);
      } catch {
        param.value = modeGain;
      }
    }

    if (Math.abs(filterHz - this.lastFilterHz) > 25) {
      this.lastFilterHz = filterHz;
      const sr = this.bus.ctx.sampleRate || 44100;
      const safeHz = clampFreq(filterHz, sr);
      const freq = this.bus.musicFilter.frequency;
      try {
        freq.cancelScheduledValues(now);
        freq.setValueAtTime(clampFreq(freq.value, sr), now);
        freq.exponentialRampToValueAtTime(safeHz, now + 0.12);
      } catch {
        freq.value = safeHz;
      }
    }
  }

  private scheduleBiomeStep(
    track: BiomeTrack,
    bar: number,
    step: number,
    t: number,
    stepDur: number,
    intensity: MusicIntensity,
    addUrgencyPulse: boolean,
  ): void {
    const rootMidi = track.chordRoots[bar];
    const chord = track.chords[bar];
    const isCalm = intensity === 'calm';
    const isBoss = intensity === 'boss';

    // Bass stem (always present for groove anchor)
    const bassToken = track.bassPattern[step];
    if (bassToken >= 0) {
      const bassMidi = bassToken === 0 ? rootMidi : bassToken === 1 ? rootMidi + 12 : rootMidi + 7;
      const bassHz = midiToHz(bassMidi);
      const bassVol = isCalm ? 0.13 : isBoss ? 0.2 : 0.17;
      this.playBassNote(track.bassMode, t, stepDur * 1.15, bassHz, bassVol);
    }

    // Extra sub-bass ostinato during boss fights
    if (isBoss && step % 2 === 0) {
      this.scheduleSubPulse(t, stepDur * 1.4, rootMidi - 12);
    }

    // Arpeggio stem (warm in calm, brighter/denser in active/boss/singularity)
    const arpIdx = track.arpPattern[step];
    if (arpIdx >= 0 && (!isCalm || step % 2 === 0)) {
      const chordNote = arpIdx < 4 ? chord[arpIdx] : chord[arpIdx - 4] + 12;
      const glitchOct =
        this.currentBiome === 'ai_slop_singularity' && this.rng() > 0.84 ? 12 : 0;
      const arpHz = midiToHz(chordNote + glitchOct);
      const arpVol = isCalm ? 0.055 : 0.085;
      const wave: OscillatorType =
        this.currentBiome === 'legacy_monolith'
          ? 'triangle'
          : this.currentBiome === 'ai_slop_singularity'
            ? 'square'
            : 'sine';
      this.playSynthNote(t, wave, arpHz, stepDur * 0.85, arpVol, this.currentBiome === 'ai_slop_singularity' ? 2400 : 1900);
    }

    // Expressive Lead melody during Boss & Urgent intensity (or sparse Singularity)
    if (isBoss || intensity === 'urgent') {
      const leadOffset = track.leadPattern[step];
      if (leadOffset >= 0) {
        const leadHz = midiToHz(rootMidi + 24 + leadOffset);
        this.playSynthNote(t, 'sawtooth', leadHz, stepDur * 1.6, isBoss ? 0.082 : 0.062, 2900);
      }
    }

    // Percussion stems
    const kickVel = track.kickPattern[step];
    if (!isCalm && kickVel > 0) {
      this.playKick(t, kickVel * (isBoss ? 0.34 : 0.28));
    } else if (isCalm && step === 0) {
      // Soft heartbeat pulse on downbeat during calm/title
      this.playKick(t, 0.14);
    }

    const snareVel = track.snarePattern[step];
    if (!isCalm && snareVel > 0) {
      this.playSnare(t, snareVel * (addUrgencyPulse ? 0.2 : 0.15), this.currentBiome === 'ai_slop_singularity');
    }

    const hatVel = track.hatPattern[step];
    if (hatVel > 0 && (!isCalm || step % 4 === 2)) {
      this.playHat(t, hatVel * (isCalm ? 0.038 : 0.075));
    }

    // 3 AM urgency offbeat metallic tick
    if (addUrgencyPulse && (step === 3 || step === 11)) {
      this.playSynthNote(t, 'square', midiToHz(rootMidi + 36), stepDur * 0.45, 0.035, 3800);
    }
  }

  /** Frantic glitchy breakdown while the fake VICTORY banner tears open. */
  private scheduleGlitchBreakdownStep(t: number, stepDur: number, step: number): void {
    const glitchMidi = step % 3 === 0 ? 72 : step % 5 === 0 ? 73 : 67;
    if (step % 2 === 0 || this.rng() > 0.4) {
      this.playSynthNote(t, 'square', midiToHz(glitchMidi), stepDur * 0.55, 0.09, 2800);
    }
    if (step % 4 === 0) {
      this.playNoiseDrum(t, this.bus.noise.glitch, stepDur * 0.7, 0.12, 'bandpass', 1100 + step * 160, 2.2);
    }
    if (step === 0 || step === 6) {
      this.playKick(t, 0.26);
    }
  }

  // -------------------------------------------------------------------------
  // Instruments (strictly voice-capped & cleanup-safe)
  // -------------------------------------------------------------------------

  private playBassNote(
    mode: 'warm' | 'fm' | 'acid',
    t0: number,
    dur: number,
    hz: number,
    volume: number,
  ): void {
    const { ctx } = this.bus;
    const start = Math.max(ctx.currentTime, t0);
    const end = start + Math.max(0.04, dur);
    if (!this.reserveVoice(end)) return;

    const sr = ctx.sampleRate || 44100;
    const safeHz = clampFreq(hz, sr);

    const osc = ctx.createOscillator();
    osc.type = mode === 'fm' ? 'sine' : 'sawtooth';
    osc.frequency.setValueAtTime(safeHz, start);

    // Optional 2-operator FM modulator for bubbling node_modules abyss bass!
    let modOsc: OscillatorNode | null = null;
    let modGain: GainNode | null = null;
    if (mode === 'fm') {
      modOsc = ctx.createOscillator();
      modOsc.type = 'triangle';
      modOsc.frequency.setValueAtTime(safeHz * 2.0, start);
      modGain = ctx.createGain();
      modGain.gain.setValueAtTime(safeHz * 2.4, start);
      modGain.gain.exponentialRampToValueAtTime(Math.max(1, safeHz * 0.2), end);
      modOsc.connect(modGain);
      modGain.connect(osc.frequency);
    }

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = mode === 'acid' ? 6.5 : mode === 'fm' ? 3.2 : 1.8;
    const peakCut = mode === 'acid' ? safeHz * 9.5 : mode === 'fm' ? safeHz * 6.5 : safeHz * 4.5;
    filter.frequency.setValueAtTime(clampFreq(peakCut, sr), start);
    filter.frequency.exponentialRampToValueAtTime(clampFreq(safeHz * 1.4, sr), end);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, start);
    env.gain.linearRampToValueAtTime(volume, start + 0.008);
    env.gain.exponentialRampToValueAtTime(0.0001, Math.max(start + 0.02, end - 0.004));
    env.gain.setValueAtTime(0, end);

    osc.connect(filter);
    filter.connect(env);
    env.connect(this.bus.musicBus);

    this.activeNodes.set(osc, end + 0.008);
    if (modOsc) this.activeNodes.set(modOsc, end + 0.008);

    osc.onended = () => {
      this.activeNodes.delete(osc);
      if (modOsc) this.activeNodes.delete(modOsc);
      try {
        osc.disconnect();
        modOsc?.disconnect();
        modGain?.disconnect();
        filter.disconnect();
        env.disconnect();
      } catch {
        // Ignore teardown disconnect errors.
      }
    };

    try {
      modOsc?.start(start);
      osc.start(start);
      modOsc?.stop(end + 0.008);
      osc.stop(end + 0.008);
    } catch {
      try {
        modOsc?.stop();
      } catch {
        // Modulator may not have started.
      }
      this.activeNodes.delete(osc);
      if (modOsc) this.activeNodes.delete(modOsc);
    }
  }

  private scheduleSubPulse(t0: number, dur: number, midi: number): void {
    const { ctx } = this.bus;
    const start = Math.max(ctx.currentTime, t0);
    const end = start + Math.max(0.06, dur);
    if (!this.reserveVoice(end)) return;

    const hz = clampFreq(midiToHz(Math.max(24, midi)), ctx.sampleRate || 44100);
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(hz, start);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, start);
    env.gain.linearRampToValueAtTime(0.16, start + 0.015);
    env.gain.exponentialRampToValueAtTime(0.0001, Math.max(start + 0.03, end - 0.004));
    env.gain.setValueAtTime(0, end);

    osc.connect(env);
    env.connect(this.bus.musicBus);

    this.activeNodes.set(osc, end + 0.008);
    osc.onended = () => {
      this.activeNodes.delete(osc);
      try {
        osc.disconnect();
        env.disconnect();
      } catch {
        // Ignore teardown disconnect errors.
      }
    };

    try {
      osc.start(start);
      osc.stop(end + 0.008);
    } catch {
      this.activeNodes.delete(osc);
    }
  }

  private playSynthNote(
    t0: number,
    type: OscillatorType,
    hz: number,
    dur: number,
    volume: number,
    cutoffHz: number,
  ): void {
    const { ctx } = this.bus;
    const start = Math.max(ctx.currentTime, t0);
    const end = start + Math.max(0.025, dur);
    if (!this.reserveVoice(end)) return;

    const sr = ctx.sampleRate || 44100;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(clampFreq(hz, sr), start);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(clampFreq(cutoffHz, sr), start);
    filter.Q.value = 1.1;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, start);
    env.gain.linearRampToValueAtTime(volume, start + 0.006);
    env.gain.exponentialRampToValueAtTime(0.0001, Math.max(start + 0.015, end - 0.003));
    env.gain.setValueAtTime(0, end);

    osc.connect(filter);
    filter.connect(env);
    env.connect(this.bus.musicBus);

    this.activeNodes.set(osc, end + 0.006);
    osc.onended = () => {
      this.activeNodes.delete(osc);
      try {
        osc.disconnect();
        filter.disconnect();
        env.disconnect();
      } catch {
        // Ignore teardown disconnect errors.
      }
    };

    try {
      osc.start(start);
      osc.stop(end + 0.006);
    } catch {
      this.activeNodes.delete(osc);
    }
  }

  private playKick(t0: number, volume: number): void {
    const { ctx } = this.bus;
    const start = Math.max(ctx.currentTime, t0);
    const end = start + 0.14;
    if (!this.reserveVoice(end)) return;

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(145, start);
    osc.frequency.exponentialRampToValueAtTime(38, start + 0.1);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, start);
    env.gain.linearRampToValueAtTime(volume, start + 0.004);
    env.gain.exponentialRampToValueAtTime(0.0001, end - 0.003);
    env.gain.setValueAtTime(0, end);

    osc.connect(env);
    env.connect(this.bus.musicBus);

    this.activeNodes.set(osc, end + 0.006);
    osc.onended = () => {
      this.activeNodes.delete(osc);
      try {
        osc.disconnect();
        env.disconnect();
      } catch {
        // Ignore teardown disconnect errors.
      }
    };

    try {
      osc.start(start);
      osc.stop(end + 0.006);
    } catch {
      this.activeNodes.delete(osc);
    }
  }

  private playSnare(t0: number, volume: number, crunchy: boolean): void {
    this.playNoiseDrum(
      t0,
      crunchy ? this.bus.noise.glitch : this.bus.noise.white,
      0.095,
      volume,
      'bandpass',
      crunchy ? 1550 : 1850,
      1.2,
    );
    this.playSynthNote(t0, 'triangle', 190, 0.055, volume * 0.45, 700);
  }

  private playHat(t0: number, volume: number): void {
    this.playNoiseDrum(t0, this.bus.noise.white, 0.036, volume, 'highpass', 5800, 0.8);
  }

  private playNoiseDrum(
    t0: number,
    buffer: AudioBuffer,
    dur: number,
    volume: number,
    filterType: BiquadFilterType,
    freqHz: number,
    q: number,
  ): void {
    const { ctx } = this.bus;
    const start = Math.max(ctx.currentTime, t0);
    const end = start + Math.max(0.015, dur);
    if (!this.reserveVoice(end)) return;

    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(clampFreq(freqHz, ctx.sampleRate || 44100), start);
    filter.Q.value = q;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, start);
    env.gain.linearRampToValueAtTime(volume, start + 0.003);
    env.gain.exponentialRampToValueAtTime(0.0001, Math.max(start + 0.01, end - 0.002));
    env.gain.setValueAtTime(0, end);

    src.connect(filter);
    filter.connect(env);
    env.connect(this.bus.musicBus);

    this.activeNodes.set(src, end + 0.005);
    src.onended = () => {
      this.activeNodes.delete(src);
      try {
        src.disconnect();
        filter.disconnect();
        env.disconnect();
      } catch {
        // Ignore teardown disconnect errors.
      }
    };

    try {
      const maxOffset = Math.max(0, buffer.duration - dur - 0.01);
      src.start(start, maxOffset > 0 ? this.rng() * maxOffset : 0, dur + 0.005);
    } catch {
      this.activeNodes.delete(src);
    }
  }

  private reserveVoice(endTime: number): boolean {
    const now = this.bus.ctx.currentTime;
    let write = 0;
    for (let i = 0; i < this.voiceEndTimes.length; i++) {
      if (this.voiceEndTimes[i] > now) {
        this.voiceEndTimes[write++] = this.voiceEndTimes[i];
      }
    }
    this.voiceEndTimes.length = write;

    // Prune stale node references if onended never fires in headless Chromium.
    for (const [node, expiresAt] of this.activeNodes) {
      if (expiresAt + 0.25 <= now) {
        this.activeNodes.delete(node);
        try {
          node.disconnect();
        } catch {
          // Ignore already disconnected nodes.
        }
      }
    }

    if (this.voiceEndTimes.length >= MAX_MUSIC_VOICES) {
      return false;
    }
    this.voiceEndTimes.push(endTime);
    return true;
  }
}
