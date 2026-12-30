/**
 * Composition root for SHIP OR ROT: Ponytail x Caveman procedural Web Audio engine.
 *
 * Bus topology (AudioContext spy & limiter invariant):
 *   sfx voices   ──► sfxGain   ────────────────────────────────────────────┐
 *   pager voices ──► pagerGain ────────────────────────────────────────────┼──► limiter ──► masterGain ──► ctx.destination
 *   music voices ──► musicBus ──► musicFilter ──► musicModeGain ──► musicDuckGain ──► musicGain ──┘
 *
 * `masterGain` is the ONLY node connected directly to `ctx.destination` so mute
 * deterministically drives effective output gain to exact 0 (cancelScheduledValues +
 * setValueAtTime(0, now) + .value = 0) and unmute restores > 0 immediately.
 *
 * When AudioContext is unavailable (e.g. pure Node unit/soak tests), operates
 * safely as a zero-error silent stub.
 */

import { DEFAULT_SETTINGS } from '../core/constants';
import type { AudioSettings, GameEvent, GameState } from '../core/types';
import { AdaptiveMusicEngine } from './music';
import { createAudioNoiseBank, SfxSynth, type UiSfxKind } from './sfx';

type AudioContextCtor = new () => AudioContext;

const MASTER_GAIN_LEVEL = 0.88;

function clampVolume(value: number | undefined, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(1, Math.max(0, value));
}

function getAudioContextCtor(): AudioContextCtor | null {
  if (typeof globalThis === 'undefined') return null;
  const g = globalThis as unknown as {
    window?: {
      AudioContext?: AudioContextCtor;
      webkitAudioContext?: AudioContextCtor;
    };
    AudioContext?: AudioContextCtor;
    webkitAudioContext?: AudioContextCtor;
  };
  const win = g.window;
  const ctor =
    win?.AudioContext ?? win?.webkitAudioContext ?? g.AudioContext ?? g.webkitAudioContext;
  return typeof ctor === 'function' ? ctor : null;
}

function setParamImmediate(param: AudioParam, value: number, now: number): void {
  try {
    param.cancelScheduledValues(now);
    param.setValueAtTime(value, now);
  } catch {
    // Minimal mock AudioParam fallback.
  }
  try {
    param.value = value;
  } catch {
    // Ignore read-only mocks.
  }
}

export class AudioEngine {
  private settings: AudioSettings;
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private limiter: DynamicsCompressorNode | null = null;
  private sfxGain: GainNode | null = null;
  private pagerGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private musicDuckGain: GainNode | null = null;
  private musicModeGain: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private musicFilter: BiquadFilterNode | null = null;
  private sfx: SfxSynth | null = null;
  private music: AdaptiveMusicEngine | null = null;
  private wasRunning = false;
  private disposed = false;
  private stateChangeHandler: (() => void) | null = null;

  constructor(settings?: Partial<AudioSettings>) {
    this.settings = {
      muted: Boolean(settings?.muted ?? DEFAULT_SETTINGS.audio.muted),
      sfxVolume: clampVolume(settings?.sfxVolume, DEFAULT_SETTINGS.audio.sfxVolume),
      musicVolume: clampVolume(settings?.musicVolume, DEFAULT_SETTINGS.audio.musicVolume),
      pagerAlarmVolume: clampVolume(
        settings?.pagerAlarmVolume,
        DEFAULT_SETTINGS.audio.pagerAlarmVolume,
      ),
    };
  }

  /** Lazily construct and resume Web Audio on the first (or retried) user gesture. */
  unlock(): void {
    if (this.disposed) return;

    if (!this.ctx) {
      const Ctor = getAudioContextCtor();
      if (!Ctor) return; // Headless / Node silent stub mode.
      try {
        const ctx = new Ctor();
        this.initGraph(ctx);
      } catch {
        this.teardownNodes();
        return;
      }
    }

    const ctx = this.ctx;
    if (!ctx || ctx.state === 'closed') return;

    this.applyMasterGain();
    this.applyBusVolumes();

    if (ctx.state === 'running') {
      this.onContextRunning();
      return;
    }

    if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
      this.music?.park();
      try {
        const maybePromise = ctx.resume();
        if (maybePromise && typeof maybePromise.then === 'function') {
          void maybePromise.then(
            () => {
              if (!this.disposed && this.ctx && this.ctx.state === 'running') {
                this.onContextRunning();
              }
            },
            () => {
              // Headless or restricted sandboxes may reject resume().
              // Keep isUnlocked() false so subsequent gestures retry cleanly.
              this.wasRunning = false;
              this.music?.park();
            },
          );
        }
      } catch {
        // Ignore synchronous resume errors in restricted sandboxes.
        this.wasRunning = false;
      }
    }
  }

  /** Update mute state and independent bus volumes immediately. */
  setSettings(s: Partial<AudioSettings>): void {
    if (this.disposed) return;
    const prevMuted = this.settings.muted;

    this.settings = {
      muted: s.muted !== undefined ? Boolean(s.muted) : this.settings.muted,
      sfxVolume:
        s.sfxVolume !== undefined
          ? clampVolume(s.sfxVolume, this.settings.sfxVolume)
          : this.settings.sfxVolume,
      musicVolume:
        s.musicVolume !== undefined
          ? clampVolume(s.musicVolume, this.settings.musicVolume)
          : this.settings.musicVolume,
      pagerAlarmVolume:
        s.pagerAlarmVolume !== undefined
          ? clampVolume(s.pagerAlarmVolume, this.settings.pagerAlarmVolume)
          : this.settings.pagerAlarmVolume,
    };

    if (this.settings.muted && !prevMuted) {
      this.sfx?.stopAll();
      this.music?.stopAll();
      this.sfx?.resetTimers();
    }

    this.applyMasterGain();
    this.applyBusVolumes();
  }

  /** Trigger procedural SFX for simulation events emitted this tick batch. */
  ingestEvents(events: readonly GameEvent[], state: GameState): void {
    if (this.disposed || !this.sfx || !this.ctx || this.ctx.state !== 'running') return;
    this.sfx.ingestEvents(events, state, this.settings.muted);
  }

  /** Drive lookahead adaptive music scheduler and ambient pager/mimic cues. */
  updateMusic(state: GameState, dt: number): void {
    if (this.disposed || !this.ctx) return;
    if (this.ctx.state !== 'running') {
      // Park scheduler cleanly while suspended so zero zombie bursts fire on unlock.
      this.music?.park();
      return;
    }
    this.music?.update(state, dt, this.settings.muted);
    this.sfx?.updateAmbient(state, dt, this.settings.muted);
  }

  /** Optional UI click feedback helper for menu/button interactions. */
  playUi(kind: UiSfxKind = 'click'): void {
    if (this.disposed || this.settings.muted || !this.sfx || !this.ctx || this.ctx.state !== 'running') return;
    this.sfx.playUi(kind);
  }

  isUnlocked(): boolean {
    if (this.disposed || !this.ctx || this.ctx.state === 'closed') return false;
    return this.ctx.state === 'running';
  }

  isMuted(): boolean {
    return this.settings.muted;
  }

  /** Idempotently stop all voices, disconnect buses, and close the AudioContext. */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.wasRunning = false;

    const ctx = this.ctx;
    this.teardownNodes();

    if (ctx) {
      if (this.stateChangeHandler && typeof ctx.removeEventListener === 'function') {
        try {
          ctx.removeEventListener('statechange', this.stateChangeHandler);
        } catch {
          // Ignore teardown listener removal errors.
        }
      }
      this.stateChangeHandler = null;

      if (ctx.state !== 'closed' && typeof ctx.close === 'function') {
        try {
          const maybePromise = ctx.close();
          if (maybePromise && typeof maybePromise.catch === 'function') {
            void maybePromise.catch(() => {
              // Ignore close errors in headless contexts.
            });
          }
        } catch {
          // Ignore synchronous close errors.
        }
      }
    }
  }

  // -------------------------------------------------------------------------
  // Internal Audio Graph Wiring
  // -------------------------------------------------------------------------

  private initGraph(ctx: AudioContext): void {
    this.ctx = ctx;

    // Master Gain connects directly to ctx.destination so mute cleanly zeroes output.
    const masterGain = ctx.createGain();
    masterGain.connect(ctx.destination);
    this.masterGain = masterGain;

    // Soft limiter sits strictly BEFORE masterGain to prevent bullet-heaven clipping.
    let busTarget: AudioNode = masterGain;
    if (typeof ctx.createDynamicsCompressor === 'function') {
      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -10;
      limiter.knee.value = 18;
      limiter.ratio.value = 8;
      limiter.attack.value = 0.004;
      limiter.release.value = 0.18;
      limiter.connect(masterGain);
      this.limiter = limiter;
      busTarget = limiter;
    }

    // SFX & dedicated 3 AM Pager buses
    const sfxGain = ctx.createGain();
    sfxGain.connect(busTarget);
    this.sfxGain = sfxGain;

    const pagerGain = ctx.createGain();
    pagerGain.connect(busTarget);
    this.pagerGain = pagerGain;

    // Adaptive music bus chain: musicBus -> musicFilter -> musicModeGain -> musicDuckGain -> musicGain -> busTarget
    const musicGain = ctx.createGain();
    musicGain.connect(busTarget);
    this.musicGain = musicGain;

    const musicDuckGain = ctx.createGain();
    musicDuckGain.gain.value = 1;
    musicDuckGain.connect(musicGain);
    this.musicDuckGain = musicDuckGain;

    const musicModeGain = ctx.createGain();
    musicModeGain.gain.value = 1;
    musicModeGain.connect(musicDuckGain);
    this.musicModeGain = musicModeGain;

    const musicFilter = ctx.createBiquadFilter();
    musicFilter.type = 'lowpass';
    musicFilter.frequency.value = 2400;
    musicFilter.Q.value = 0.8;
    musicFilter.connect(musicModeGain);
    this.musicFilter = musicFilter;

    const musicBus = ctx.createGain();
    musicBus.gain.value = 1;
    musicBus.connect(musicFilter);
    this.musicBus = musicBus;

    const noise = createAudioNoiseBank(ctx);
    this.sfx = new SfxSynth({ ctx, sfxGain, pagerGain, musicDuckGain, noise });
    this.music = new AdaptiveMusicEngine({ ctx, musicBus, musicFilter, musicModeGain, noise });

    if (typeof ctx.addEventListener === 'function') {
      this.stateChangeHandler = () => {
        if (this.disposed || !this.ctx) return;
        if (this.ctx.state === 'running') {
          this.onContextRunning();
        } else {
          this.wasRunning = false;
          this.music?.park();
        }
      };
      try {
        ctx.addEventListener('statechange', this.stateChangeHandler);
      } catch {
        // Ignore mock contexts without event support.
      }
    }

    this.applyMasterGain();
    this.applyBusVolumes();
  }

  private onContextRunning(): void {
    this.applyMasterGain();
    this.applyBusVolumes();
    if (!this.wasRunning) {
      this.wasRunning = true;
      this.music?.park();
      this.sfx?.resetTimers();
    }
  }

  private applyMasterGain(): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const target = this.settings.muted ? 0 : MASTER_GAIN_LEVEL;
    setParamImmediate(this.masterGain.gain, target, now);
  }

  private applyBusVolumes(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (this.sfxGain) {
      setParamImmediate(this.sfxGain.gain, this.settings.sfxVolume, now);
    }
    if (this.musicGain) {
      setParamImmediate(this.musicGain.gain, this.settings.musicVolume, now);
    }
    if (this.pagerGain) {
      setParamImmediate(this.pagerGain.gain, this.settings.pagerAlarmVolume, now);
    }
  }

  private teardownNodes(): void {
    this.sfx?.dispose();
    this.music?.dispose();
    this.sfx = null;
    this.music = null;

    const nodes: Array<AudioNode | null> = [
      this.musicBus,
      this.musicFilter,
      this.musicModeGain,
      this.musicDuckGain,
      this.musicGain,
      this.pagerGain,
      this.sfxGain,
      this.limiter,
      this.masterGain,
    ];
    for (const node of nodes) {
      if (!node) continue;
      try {
        node.disconnect();
      } catch {
        // Ignore teardown disconnect errors.
      }
    }

    this.musicBus = null;
    this.musicFilter = null;
    this.musicModeGain = null;
    this.musicDuckGain = null;
    this.musicGain = null;
    this.pagerGain = null;
    this.sfxGain = null;
    this.limiter = null;
    this.masterGain = null;
    this.ctx = null;
  }
}
