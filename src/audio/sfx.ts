/**
 * Procedural Web Audio API SFX synthesizer for SHIP OR ROT: Ponytail x Caveman.
 *
 * 100% synthesized in code — zero external audio assets.
 * Features:
 *   - Shared procedural noise buffer bank (white, pink, mechanical key-click, bit-crushed glitch)
 *   - Per-event cooldown throttling and hard voice capping for bullet-heaven spikes
 *   - Combo-rank musical pitch scaling (D -> C -> B -> A -> S -> LGTM)
 *   - Subtle stereo panning mapped from world X coordinate (graceful fallback if unavailable)
 *   - Deterministic ambient tells (3 AM Pager periodic pulse + Hallucination Mimic low-pitch wobble)
 *   - Music-bus ducking helper for Duo Ultimate, fake victory glitches, boss spawns, and fanfares
 */

import { ARENA_HALF_W, PAGER_ALARM_CORE_PCT } from '../core/constants';
import type {
  BeamStyle,
  BossKind,
  ComboRank,
  CoreModuleKind,
  GameEvent,
  GameState,
  HeroId,
  PickupKind,
  SeveritySigil,
  UpgradeRarity,
  Vec2,
} from '../core/types';

export interface AudioBusGraph {
  ctx: AudioContext;
  sfxGain: GainNode;
  pagerGain: GainNode;
  musicDuckGain: GainNode;
  noise: NoiseBank;
}

export interface NoiseBank {
  white: AudioBuffer;
  pink: AudioBuffer;
  keyClick: AudioBuffer;
  glitch: AudioBuffer;
}

export type UiSfxKind = 'click' | 'confirm' | 'back' | 'toggle' | 'error';

const MAX_SFX_VOICES = 28;
const COMPRESS_WINDOW_SEC = 0.38;
const PAGER_MIN_INTERVAL_SEC = 0.62;
const PAGER_MAX_INTERVAL_SEC = 1.65;
const MIMIC_TELL_RANGE = 175;
const MIMIC_TELL_COOLDOWN_SEC = 1.8;

const COMBO_RANK_SEMITONES: Record<ComboRank, number> = {
  D: 0,
  C: 2,
  B: 3,
  A: 5,
  S: 7,
  LGTM: 10,
};

// D minor / D major hybrid pentatonic chord offsets for shattering cascades.
const SHATTER_CHORD_HZ = [587.33, 739.99, 880.0, 1108.73, 1318.51, 1479.98];
const SIX_RUNG_HZ = [293.66, 369.99, 440.0, 493.88, 587.33, 659.25];
const ACHIEVEMENT_HZ = [587.33, 739.99, 880.0, 1174.66, 1318.51];

function semitoneRatio(semitones: number): number {
  return Math.pow(2, semitones / 12);
}

function clampFreq(hz: number, sampleRate: number): number {
  const maxHz = Math.max(100, sampleRate * 0.44);
  if (!Number.isFinite(hz)) return 440;
  return Math.min(maxHz, Math.max(20, hz));
}

function clampUnit(v: number, min = 0, max = 1): number {
  if (!Number.isFinite(v)) return min;
  return Math.min(max, Math.max(min, v));
}

/** Deterministic PRNG for procedural noise buffers (independent of core sim RNG). */
function createAudioPrng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Build shared procedural noise buffers once per AudioContext. */
export function createAudioNoiseBank(ctx: AudioContext): NoiseBank {
  const sr = Math.max(8000, ctx.sampleRate || 44100);
  const rand = createAudioPrng(0x51a72026);

  // 1. White noise (1.0s) — clicks, snares, scissors, sweeps
  const whiteLen = Math.floor(sr * 1.0);
  const white = ctx.createBuffer(1, whiteLen, sr);
  const whiteData = white.getChannelData(0);
  for (let i = 0; i < whiteLen; i++) {
    whiteData[i] = rand() * 2 - 1;
  }

  // 2. Paul Kellet pink-filtered noise (1.2s) — rock thuds, basalt rumble, whooshes
  const pinkLen = Math.floor(sr * 1.2);
  const pink = ctx.createBuffer(1, pinkLen, sr);
  const pinkData = pink.getChannelData(0);
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  let b3 = 0;
  let b4 = 0;
  let b5 = 0;
  let b6 = 0;
  for (let i = 0; i < pinkLen; i++) {
    const w = rand() * 2 - 1;
    b0 = 0.99886 * b0 + w * 0.0555179;
    b1 = 0.99332 * b1 + w * 0.0750759;
    b2 = 0.96900 * b2 + w * 0.1538520;
    b3 = 0.86650 * b3 + w * 0.3104856;
    b4 = 0.55000 * b4 + w * 0.5329522;
    b5 = -0.7616 * b5 - w * 0.0168980;
    const sample = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
    b6 = w * 0.115926;
    pinkData[i] = Math.max(-1, Math.min(1, sample));
  }

  // 3. Tactile Cherry MX-inspired mechanical switch burst (45ms)
  const clickLen = Math.max(64, Math.floor(sr * 0.045));
  const keyClick = ctx.createBuffer(1, clickLen, sr);
  const clickData = keyClick.getChannelData(0);
  for (let i = 0; i < clickLen; i++) {
    const t = i / clickLen;
    const snap = Math.exp(-t * 28);
    const bounce = t > 0.22 ? Math.exp(-(t - 0.22) * 38) * 0.45 : 0;
    clickData[i] = (rand() * 2 - 1) * (snap + bounce);
  }

  // 4. Sample-and-hold bit-crushed glitch noise (0.5s) — fake victory & shatter shards
  const glitchLen = Math.floor(sr * 0.5);
  const glitch = ctx.createBuffer(1, glitchLen, sr);
  const glitchData = glitch.getChannelData(0);
  let held = 0;
  let holdCount = 0;
  for (let i = 0; i < glitchLen; i++) {
    if (holdCount <= 0) {
      held = Math.round((rand() * 2 - 1) * 3) / 3;
      holdCount = 6 + Math.floor(rand() * 22);
    }
    glitchData[i] = held;
    holdCount--;
  }

  return { white, pink, keyClick, glitch };
}

export class SfxSynth {
  private readonly bus: AudioBusGraph;
  private readonly lastPlayed = new Map<string, number>();
  private readonly voiceEndTimes: number[] = [];
  private readonly activeNodes = new Map<AudioScheduledSourceNode, number>();
  private readonly compressTimestamps: number[] = [];
  private readonly rng = createAudioPrng(0xcafebabe);
  private pagerCooldownTimer = 0.25;
  private mimicTellCooldown = 0;
  private currentRank: ComboRank = 'D';
  private currentCombo = 0;
  private disposed = false;

  constructor(bus: AudioBusGraph) {
    this.bus = bus;
  }

  /** Reset transient timers when muting/resuming or switching screens. */
  resetTimers(): void {
    this.pagerCooldownTimer = 0.25;
    this.mimicTellCooldown = 0.2;
  }

  /** Stop and disconnect any currently ringing SFX nodes. */
  stopAll(): void {
    for (const node of this.activeNodes.keys()) {
      try {
        node.stop();
      } catch {
        // Already stopped or never started.
      }
      try {
        node.disconnect();
      } catch {
        // Ignore teardown disconnect errors.
      }
    }
    this.activeNodes.clear();
    this.voiceEndTimes.length = 0;
    this.compressTimestamps.length = 0;
  }

  dispose(): void {
    this.disposed = true;
    this.stopAll();
    this.lastPlayed.clear();
  }

  /** Process all GameEvents emitted during a simulation tick batch. */
  ingestEvents(events: readonly GameEvent[], state: GameState, muted: boolean): void {
    if (this.disposed || muted || events.length === 0) return;
    this.currentRank = state.comboRank;
    this.currentCombo = state.combo;

    for (let i = 0; i < events.length; i++) {
      this.handleEvent(events[i], state);
    }
  }

  /** Ambient procedural cues: escalating 3 AM Pager pulse + subtle Mimic pickup tell. */
  updateAmbient(state: GameState, dt: number, muted: boolean): void {
    if (this.disposed || muted || !Number.isFinite(dt) || dt <= 0) return;
    this.currentRank = state.comboRank;
    this.currentCombo = state.combo;

    if (state.phase !== 'playing' || state.mode === 'attract') {
      return;
    }

    // Continuous 3 AM Pager alarm while critical or flagged.
    const corePct = state.core.maxHp > 0 ? (state.core.hp / state.core.maxHp) * 100 : 100;
    const pagerOn = state.pagerAlarmActive || corePct <= PAGER_ALARM_CORE_PCT;
    if (pagerOn && !state.boss?.fakeVictoryTriggered) {
      this.pagerCooldownTimer -= dt;
      if (this.pagerCooldownTimer <= 0) {
        const urgency = clampUnit(1 - corePct / Math.max(1, PAGER_ALARM_CORE_PCT), 0.15, 1);
        this.playPagerTwinBeep(0.38 + urgency * 0.42, urgency);
        this.pagerCooldownTimer =
          PAGER_MAX_INTERVAL_SEC - urgency * (PAGER_MAX_INTERVAL_SEC - PAGER_MIN_INTERVAL_SEC);
      }
    } else {
      this.pagerCooldownTimer = Math.min(this.pagerCooldownTimer, 0.35);
    }

    // Subtle low-pitch detuned whisper tell when hero stands near a Hallucination Mimic pickup.
    if (this.mimicTellCooldown > 0) {
      this.mimicTellCooldown -= dt;
    } else {
      const hero = state.heroes[state.activeHero];
      if (hero && hero.alive) {
        for (let i = 0; i < state.pickups.length; i++) {
          const p = state.pickups[i];
          if (!p.isMimic || p.triggered) continue;
          const dx = p.pos.x - hero.pos.x;
          const dy = p.pos.y - hero.pos.y;
          if (dx * dx + dy * dy <= MIMIC_TELL_RANGE * MIMIC_TELL_RANGE) {
            this.playMimicTell(p.pos);
            this.mimicTellCooldown = MIMIC_TELL_COOLDOWN_SEC;
            break;
          }
        }
      }
    }
  }

  /** Crisp UI interaction clicks for menus/buttons (optional M2 hook). */
  playUi(kind: UiSfxKind = 'click'): void {
    if (this.disposed) return;
    if (!this.canPlay(`ui_${kind}`, 0.038)) return;
    const now = this.bus.ctx.currentTime;

    switch (kind) {
      case 'click':
        this.playKeyClick(now, 3300, 0.12, 0);
        this.playTone(now, 'triangle', 760, 520, 0.035, 0.07, 0, this.bus.sfxGain);
        return;
      case 'confirm':
        this.playKeyClick(now, 3800, 0.14, 0);
        this.playTone(now, 'triangle', 587.33, 587.33, 0.06, 0.11, 0, this.bus.sfxGain);
        this.playTone(now + 0.045, 'sine', 880, 1174.66, 0.11, 0.1, 0, this.bus.sfxGain);
        return;
      case 'back':
        this.playTone(now, 'triangle', 490, 320, 0.075, 0.09, 0, this.bus.sfxGain);
        return;
      case 'toggle':
        this.playKeyClick(now, 2900, 0.11, 0);
        this.playTone(now, 'sine', 660, 990, 0.04, 0.06, 0, this.bus.sfxGain);
        return;
      case 'error':
        this.playTone(now, 'sawtooth', 220, 175, 0.09, 0.11, 0, this.bus.sfxGain, 900);
        this.playTone(now + 0.08, 'sawtooth', 165, 130, 0.12, 0.11, 0, this.bus.sfxGain, 750);
        return;
    }
  }

  private handleEvent(ev: GameEvent, state: GameState): void {
    switch (ev.type) {
      case 'HIT':
        if (ev.crit) {
          this.playGlintCrit(ev.pos, ev.amount);
        } else if (ev.isArmor) {
          this.playArmorClack(ev.pos);
        } else if (ev.isShield) {
          this.playShieldPing(ev.pos);
        } else if (ev.colorRole === 'caveman') {
          this.playRockTap(ev.pos);
        } else {
          this.playHitTick(ev.pos);
        }
        return;
      case 'KILL':
        this.playKill(ev.pos, ev.combo, Boolean(ev.oneLiner), Boolean(ev.compressed), Boolean(ev.bossKind));
        return;
      case 'MARK':
        this.playMark(ev.pos, ev.sigil, ev.linted);
        return;
      case 'SHATTER':
        this.playShatter(ev.pos, ev.chainCount, ev.radius);
        return;
      case 'COMPRESS':
        this.playClubCompression(ev.pos, ev.ratio);
        return;
      case 'SWAP':
        this.playSwap(ev.to, ev.pos, ev.assistTriggered);
        return;
      case 'DASH':
        this.playDash(ev.hero, ev.to, Boolean(ev.yagniDecoy));
        return;
      case 'ALT_SKILL':
        this.playAltSkill(ev.kind, ev.pos);
        return;
      case 'ULT':
        this.playDuoUlt(ev.phase, ev.pos, ev.killedCount);
        return;
      case 'PROJECTILE_CLEAR':
        this.playProjectileSnip(ev.pos, ev.count);
        return;
      case 'CORE_HIT':
        this.playCoreHit(ev.pos, ev.amount, ev.uptimePct);
        return;
      case 'CORE_SOCKET':
        this.playCoreSocket(ev.kind, ev.pos);
        return;
      case 'WAVE_START':
        this.playWaveStart(ev.wave);
        return;
      case 'WAVE_CLEAR':
        this.playWaveClear();
        return;
      case 'BIOME_CHANGE':
        this.playBiomeShift();
        return;
      case 'BOSS_SPAWN':
        this.playBossSpawn(ev.bossKind, ev.isSecret);
        return;
      case 'BOSS_PHASE':
        this.playBossPhase(ev.phase);
        return;
      case 'FAKE_VICTORY':
        if (ev.active) this.playFakeVictoryGlitch();
        return;
      case 'DRAFT_OPEN':
        this.playDraftOpen();
        return;
      case 'DRAFT_PICK':
        this.playDraftPick(ev.rarity);
        return;
      case 'LEVEL_UP':
        this.playLevelUpSixRung();
        return;
      case 'RUNG_UNLOCK':
        this.playRungUnlock(ev.rung);
        return;
      case 'PICKUP':
        this.playPickup(ev.kind, ev.pos, ev.value);
        return;
      case 'MIMIC_BITE':
        this.playMimicBite(ev.pos);
        return;
      case 'DEBT_ADD':
        this.playDebtAdd(ev.pos);
        return;
      case 'DEBT_RESOLVE':
        this.playDebtResolve(ev.pos);
        return;
      case 'DEBT_ROT':
        this.playDebtRot(ev.pos);
        return;
      case 'PAGER_ALARM':
        if (ev.active) {
          this.playPagerTwinBeep(clampUnit(ev.intensity, 0.35, 1), clampUnit(ev.intensity, 0.25, 1));
        }
        return;
      case 'ERASE_SPAWN':
        this.playEraseSpawn(ev.pos);
        return;
      case 'REVIEW_CHAIN':
        this.playReviewChain(ev.rootPos, ev.killedCount);
        return;
      case 'BEAM':
        this.playBeam(ev.style, ev.start);
        return;
      case 'BARK':
        this.playBarkTick(ev.hero, state.voiceMode);
        return;
      case 'ACHIEVEMENT':
        this.playAchievementFanfare();
        return;
      case 'GAME_OVER':
        this.playGameOver();
        return;
      case 'VICTORY':
        this.playVictoryFanfare();
        return;
      case 'SHAKE':
      case 'HITSTOP':
        // Deliberately silent — originating combat/ult events already trigger bespoke SFX.
        return;
      default: {
        const _exhaustive: never = ev;
        void _exhaustive;
      }
    }
  }

  // -------------------------------------------------------------------------
  // Signature Lore SFX
  // -------------------------------------------------------------------------

  private playBeam(style: BeamStyle, start: Vec2): void {
    const pan = this.panFromPos(start);
    const now = this.bus.ctx.currentTime;
    const rankMul = this.comboPitchMul(0.45);

    switch (style) {
      case 'one_liner': {
        if (!this.canPlay('beam_one_liner', 0.072)) return;
        // Razor sine/saw sweep + crisp Cherry MX key-click
        this.playKeyClick(now, 3450 + this.jitter() * 450, 0.19, pan);
        this.playTone(now, 'sine', 1780 * rankMul, 490 * rankMul, 0.105, 0.14, pan, this.bus.sfxGain);
        this.playTone(now, 'sawtooth', 980 * rankMul, 360 * rankMul, 0.08, 0.065, pan, this.bus.sfxGain, 2800);
        return;
      }
      case 'gold_liner': {
        if (!this.canPlay('beam_gold', 0.095)) return;
        this.playKeyClick(now, 4100 + this.jitter() * 350, 0.22, pan);
        this.playTone(now, 'sawtooth', 2280 * rankMul, 620 * rankMul, 0.15, 0.11, pan, this.bus.sfxGain, 4200);
        this.playTone(now, 'sine', 2637 * rankMul, 1975 * rankMul, 0.2, 0.11, pan, this.bus.sfxGain);
        this.playTone(now + 0.015, 'triangle', 3951 * rankMul, 2637 * rankMul, 0.14, 0.055, pan, this.bus.sfxGain);
        return;
      }
      case 'glint': {
        if (!this.canPlay('beam_glint', 0.11)) return;
        this.playGlintChime(now, pan, 0.17);
        return;
      }
      case 'linter': {
        if (!this.canPlay('beam_linter', 0.11)) return;
        this.playTone(now, 'square', 1120, 740, 0.08, 0.06, pan, this.bus.sfxGain, 2100);
        this.playTone(now, 'sine', 1680, 1280, 0.06, 0.05, pan, this.bus.sfxGain);
        return;
      }
      case 'tesla': {
        if (!this.canPlay('beam_tesla', 0.095)) return;
        this.playNoiseBurst(now, this.bus.noise.glitch, 0.075, 0.11, pan, 'bandpass', 2600, 3.2, 1100);
        this.playTone(now, 'sawtooth', 720, 1480, 0.055, 0.06, pan, this.bus.sfxGain, 3200);
        return;
      }
      case 'coupling': {
        if (!this.canPlay('beam_coupling', 0.14)) return;
        this.playTone(now, 'sawtooth', 165, 110, 0.18, 0.09, pan, this.bus.sfxGain, 680);
        return;
      }
      case 'review_link': {
        if (!this.canPlay('beam_review', 0.09)) return;
        this.playTone(now, 'triangle', 840 * rankMul, 1120 * rankMul, 0.07, 0.065, pan, this.bus.sfxGain);
        return;
      }
      case 'token_stream': {
        if (!this.canPlay('beam_token', 0.12)) return;
        this.playNoiseBurst(now, this.bus.noise.white, 0.06, 0.06, pan, 'bandpass', 1750, 4.0, 950);
        return;
      }
      case 'native_date': {
        if (!this.canPlay('beam_native_date', 0.18)) return;
        // Miraculous HTML5 <input type="date"> golden laser!
        this.playTone(now, 'sawtooth', 523.25, 2093, 0.24, 0.12, pan, this.bus.sfxGain, 4500);
        this.playTone(now + 0.03, 'sine', 1567.98, 2093, 0.26, 0.11, pan, this.bus.sfxGain);
        return;
      }
    }
  }

  private playGlintCrit(pos: Vec2, amount: number): void {
    if (!this.canPlay('crit', 0.065)) return;
    const now = this.bus.ctx.currentTime;
    const intensity = clampUnit(amount / 120, 0.45, 1.0);
    this.playGlintChime(now, this.panFromPos(pos), 0.11 + intensity * 0.07);
  }

  /** Oval-glasses diagonal glint: crystalline high fifth harmonic chime. */
  private playGlintChime(now: number, pan: number, volume: number): void {
    const rankMul = this.comboPitchMul(0.5);
    this.playTone(now, 'sine', 1318.51 * rankMul, 1345 * rankMul, 0.2, volume, pan, this.bus.sfxGain);
    this.playTone(now, 'triangle', 1975.53 * rankMul, 1990 * rankMul, 0.18, volume * 0.72, pan, this.bus.sfxGain);
    this.playTone(now + 0.012, 'sine', 2637.02 * rankMul, 2637.02 * rankMul, 0.12, volume * 0.35, pan, this.bus.sfxGain);
  }

  /** Caveman Club of Compression: punchy boulder thud + rock clack + sub drop scaled by pack count. */
  private playClubCompression(pos: Vec2, ratio: number): void {
    const now = this.bus.ctx.currentTime;
    // Track sliding window of compressed targets to scale sub-bass weight.
    this.compressTimestamps.push(now);
    while (this.compressTimestamps.length > 0 && now - this.compressTimestamps[0] > COMPRESS_WINDOW_SEC) {
      this.compressTimestamps.shift();
    }
    if (!this.canPlay('compress', 0.065)) return;

    const pan = this.panFromPos(pos);
    const packScale = clampUnit(this.compressTimestamps.length / 6, 0, 1);
    const compressAmt = clampUnit(ratio, 0.2, 0.85);
    const weight = 0.7 + packScale * 0.35 + compressAmt * 0.25;

    // Layer 1: Low-pass boulder thud
    this.playTone(now, 'triangle', 165 - packScale * 24, 38, 0.16, 0.28 * weight, pan, this.bus.sfxGain, 430);
    // Layer 2: Filtered rock clack
    this.playNoiseBurst(
      now,
      this.bus.noise.pink,
      0.085,
      0.22 * weight,
      pan,
      'bandpass',
      780 + this.jitter() * 140,
      2.6,
      360,
    );
    this.playTone(now, 'sine', 310 + this.jitter() * 50, 125, 0.055, 0.11, pan, this.bus.sfxGain);
    // Layer 3: Sub drop scaled by compressed enemy count
    this.playTone(now, 'sine', 76 + packScale * 18, 28, 0.22 + packScale * 0.1, 0.18 + packScale * 0.14, pan, this.bus.sfxGain);
  }

  private playProjectileSnip(pos: Vec2, count: number): void {
    if (!this.canPlay('proj_clear', 0.11)) return;
    const now = this.bus.ctx.currentTime;
    const pan = this.panFromPos(pos);
    const snips = Math.min(4, Math.max(1, Math.ceil(count / 3)));
    for (let i = 0; i < snips; i++) {
      const t = now + i * 0.032;
      const baseHz = 2200 + i * 520;
      // Scissors / zipper bandpass tick pair
      this.playNoiseBurst(t, this.bus.noise.white, 0.028, 0.15, pan, 'bandpass', baseHz, 4.5, baseHz * 1.9);
      this.playTone(t, 'square', baseHz * 0.85, baseHz * 0.45, 0.018, 0.045, pan, this.bus.sfxGain, 5200);
    }
  }

  private playMark(pos: Vec2, sigil: SeveritySigil, linted: boolean): void {
    const key = linted ? 'mark_linted' : 'mark_sigil';
    if (!this.canPlay(key, linted ? 0.06 : 0.075)) return;
    const now = this.bus.ctx.currentTime;
    const pan = this.panFromPos(pos);
    const rankMul = this.comboPitchMul(0.4);

    if (linted) {
      // Metallic stamp marking target as LINTED
      this.playTone(now, 'square', 460 * rankMul, 390 * rankMul, 0.065, 0.09, pan, this.bus.sfxGain, 1750);
      this.playTone(now, 'triangle', 742 * rankMul, 680 * rankMul, 0.085, 0.085, pan, this.bus.sfxGain);
      this.playNoiseBurst(now, this.bus.noise.keyClick, 0.022, 0.1, pan, 'bandpass', 2100, 3.0);
      return;
    }

    switch (sigil) {
      case 'bug':
        this.playTone(now, 'sawtooth', 520, 360, 0.06, 0.07, pan, this.bus.sfxGain, 1400);
        return;
      case 'risk':
        this.playTone(now, 'triangle', 620, 560, 0.055, 0.06, pan, this.bus.sfxGain);
        return;
      case 'nit':
        this.playTone(now, 'sine', 960, 880, 0.045, 0.055, pan, this.bus.sfxGain);
        return;
      case 'question':
        this.playTone(now, 'triangle', 540, 860, 0.07, 0.065, pan, this.bus.sfxGain);
        return;
      case 'none':
        return;
    }
  }

  /** SHATTER chain detonation: glass crunch + ascending combo-pitched harmonic cascade! */
  private playShatter(pos: Vec2, chainCount: number, radius: number): void {
    if (!this.canPlay('shatter', 0.08)) return;
    const now = this.bus.ctx.currentTime;
    const pan = this.panFromPos(pos);
    const rankMul = this.comboPitchMul(0.85);
    const notes = Math.min(SHATTER_CHORD_HZ.length, Math.max(3, 2 + Math.ceil(chainCount * 0.7)));
    const scale = clampUnit(radius / 180, 0.7, 1.15);

    // Punch + bit-noise crunch burst
    this.playTone(now, 'triangle', 190, 48, 0.18, 0.22 * scale, pan, this.bus.sfxGain, 640);
    this.playNoiseBurst(now, this.bus.noise.glitch, 0.14, 0.17 * scale, pan, 'bandpass', 1400, 1.9, 4600);
    this.playNoiseBurst(now + 0.015, this.bus.noise.white, 0.09, 0.12, pan, 'highpass', 2800, 1.2);

    // Upward shattering chord cascade
    for (let i = 0; i < notes; i++) {
      const hz = SHATTER_CHORD_HZ[i] * rankMul;
      const t = now + i * 0.036;
      this.playTone(t, 'triangle', hz, hz * 1.02, 0.22, 0.1 - i * 0.009, pan, this.bus.sfxGain);
      this.playTone(t, 'sine', hz * 2, hz * 1.98, 0.14, 0.045, pan, this.bus.sfxGain);
    }

    if (chainCount >= 5) {
      this.duckMusic(0.45, 0.08, 0.28);
    }
  }

  /** Tag-Swap swoosh + hero-specific arrival stinger. */
  private playSwap(to: HeroId, pos: Vec2, assistTriggered: boolean): void {
    if (!this.canPlay('swap', 0.09)) return;
    const now = this.bus.ctx.currentTime;
    const pan = this.panFromPos(pos);

    // Snappy swoosh
    this.playNoiseBurst(now, this.bus.noise.pink, 0.13, 0.18, pan, 'bandpass', 420, 2.1, 2100);

    if (to === 'ponytail') {
      // Cool cyan ping + crisp click
      this.playKeyClick(now + 0.02, 3600, 0.14, pan);
      this.playTone(now + 0.015, 'sine', 880, 1318.51, 0.18, 0.15, pan, this.bus.sfxGain);
      this.playTone(now + 0.04, 'triangle', 1760, 1760, 0.12, 0.055, pan, this.bus.sfxGain);
    } else if (to === 'caveman') {
      // Warm wood/stone knock
      this.playTone(now + 0.015, 'triangle', 220, 96, 0.11, 0.24, pan, this.bus.sfxGain, 680);
      this.playTone(now + 0.02, 'sine', 330, 240, 0.09, 0.14, pan, this.bus.sfxGain);
      this.playNoiseBurst(now + 0.015, this.bus.noise.pink, 0.055, 0.14, pan, 'bandpass', 620, 3.0);
    } else {
      // Megacave jade temple bell (fundamental + inharmonic bell partials)
      const f = 523.25;
      this.playTone(now + 0.015, 'sine', f, f, 0.55, 0.14, pan, this.bus.sfxGain);
      this.playTone(now + 0.015, 'sine', f * 2.0, f * 1.995, 0.38, 0.075, pan, this.bus.sfxGain);
      this.playTone(now + 0.015, 'sine', f * 2.756, f * 2.74, 0.26, 0.048, pan, this.bus.sfxGain);
      this.playTone(now + 0.015, 'triangle', f * 4.07, f * 4.05, 0.16, 0.03, pan, this.bus.sfxGain);
    }

    if (assistTriggered) {
      this.playTone(now + 0.06, 'triangle', 1046.5, 1567.98, 0.12, 0.08, pan, this.bus.sfxGain);
    }
  }

  private playDash(hero: HeroId, pos: Vec2, yagniDecoy: boolean): void {
    if (!this.canPlay('dash', 0.09)) return;
    const now = this.bus.ctx.currentTime;
    const pan = this.panFromPos(pos);

    if (hero === 'ponytail') {
      this.playNoiseBurst(now, this.bus.noise.white, 0.12, 0.13, pan, 'bandpass', 950, 2.2, 2600);
    } else if (hero === 'caveman') {
      this.playNoiseBurst(now, this.bus.noise.pink, 0.15, 0.18, pan, 'bandpass', 320, 1.8, 980);
      this.playTone(now, 'triangle', 130, 58, 0.11, 0.14, pan, this.bus.sfxGain, 380);
    } else {
      this.playNoiseBurst(now, this.bus.noise.white, 0.14, 0.11, pan, 'bandpass', 1200, 3.2, 3100);
      this.playTone(now, 'sine', 660, 990, 0.11, 0.07, pan, this.bus.sfxGain);
    }

    if (yagniDecoy) {
      this.playTone(now + 0.04, 'triangle', 640, 420, 0.08, 0.08, pan, this.bus.sfxGain);
    }
  }

  private playAltSkill(kind: 'debt' | 'trim' | 'rune_burst', pos: Vec2): void {
    if (!this.canPlay('alt_skill', 0.08)) return;
    const now = this.bus.ctx.currentTime;
    const pan = this.panFromPos(pos);

    if (kind === 'trim') {
      // Crisp trim-2 zipper/scissors dual snip
      this.playNoiseBurst(now, this.bus.noise.white, 0.036, 0.18, pan, 'bandpass', 2500, 4.2, 4900);
      this.playNoiseBurst(now + 0.028, this.bus.noise.white, 0.032, 0.15, pan, 'bandpass', 3100, 4.8, 5600);
      this.playTone(now, 'triangle', 1200, 540, 0.045, 0.08, pan, this.bus.sfxGain);
      return;
    }

    if (kind === 'debt') {
      // Ledger stamp + ironic rubber-check twang
      this.playNoiseBurst(now, this.bus.noise.keyClick, 0.035, 0.15, pan, 'bandpass', 1400, 2.0);
      this.playTone(now, 'sawtooth', 392, 293.66, 0.14, 0.09, pan, this.bus.sfxGain, 1100);
      return;
    }

    // Megacave rune burst: classical pentatonic seal pluck
    const runes = [523.25, 587.33, 783.99, 1046.5];
    for (let i = 0; i < runes.length; i++) {
      this.playTone(now + i * 0.025, 'triangle', runes[i], runes[i] * 0.99, 0.22, 0.08, pan, this.bus.sfxGain);
    }
    this.playNoiseBurst(now, this.bus.noise.pink, 0.12, 0.09, pan, 'bandpass', 1500, 2.5, 2900);
  }

  /** Duo Ultimate (SHIP IT! / ZERO-BLOAT): dramatic dip -> glint ping -> Major-9 delete chord + basalt slam. */
  private playDuoUlt(phase: 1 | 2 | 3, pos: Vec2, killedCount: number): void {
    const now = this.bus.ctx.currentTime;
    const pan = this.panFromPos(pos);

    if (phase === 1) {
      // Brief dramatic sub-silence ducking dip + soaring oval-glasses glint ping
      this.duckMusic(0.05, 0.48, 0.35);
      this.playTone(now, 'sine', 95, 32, 0.18, 0.16, 0, this.bus.sfxGain);
      this.playTone(now + 0.08, 'sine', 1318.51, 2637.02, 0.36, 0.18, pan, this.bus.sfxGain);
      this.playTone(now + 0.1, 'triangle', 1975.53, 3951.07, 0.34, 0.11, pan, this.bus.sfxGain);
      return;
    }

    if (phase === 2) {
      // Massive shattering Major-9 delete chord (Dmaj9: D3 F#3 A3 C#4 E4 A4 D5) + basalt impact rumble
      this.duckMusic(0.08, 0.65, 0.85);
      const chord = [146.83, 185.0, 220.0, 277.18, 329.63, 440.0, 587.33];
      for (let i = 0; i < chord.length; i++) {
        const hz = chord[i];
        this.playTone(now, 'sawtooth', hz, hz * 1.003, 0.95, 0.068, (i - 3) * 0.12, this.bus.sfxGain, 3200);
        this.playTone(now, 'triangle', hz * 0.997, hz, 1.05, 0.055, (3 - i) * 0.1, this.bus.sfxGain);
      }

      // Basalt monolith slam rumble
      this.playTone(now, 'sine', 108, 24, 0.62, 0.38, 0, this.bus.sfxGain);
      this.playNoiseBurst(now, this.bus.noise.pink, 0.55, 0.34, 0, 'lowpass', 720, 1.2, 120);
      this.playNoiseBurst(now, this.bus.noise.glitch, 0.24, 0.16, pan, 'bandpass', 2200, 1.6, 5200);

      // Extra shimmer if the ult erased a big pack
      if (killedCount >= 5) {
        this.playTone(now + 0.06, 'sine', 1174.66, 1760, 0.4, 0.09, pan, this.bus.sfxGain);
      }
      return;
    }

    // Phase 3: crisp emerald green-test resolve
    this.playTone(now, 'triangle', 587.33, 587.33, 0.22, 0.09, 0, this.bus.sfxGain);
    this.playTone(now + 0.07, 'sine', 880, 1174.66, 0.36, 0.1, 0, this.bus.sfxGain);
  }

  /** Escalating retro 3 AM Pager twin-beep chime on dedicated pagerGain bus. */
  private playPagerTwinBeep(volume: number, intensity: number): void {
    if (!this.canPlay('pager_beep', 0.26)) return;
    const now = this.bus.ctx.currentTime;
    const pitchBoost = 1 + clampUnit(intensity, 0, 1) * 0.16;
    const fHigh = 2380 * pitchBoost;
    const fLow = 1910 * pitchBoost;
    const vol = 0.16 * clampUnit(volume, 0.1, 1);

    this.playTone(now, 'square', fHigh, fHigh, 0.068, vol, 0, this.bus.pagerGain, 4200);
    this.playTone(now + 0.095, 'square', fLow, fLow, 0.068, vol * 0.92, 0, this.bus.pagerGain, 4000);
    this.playTone(now + 0.19, 'square', fHigh, fHigh, 0.078, vol, 0, this.bus.pagerGain, 4200);
  }

  /** Fake VICTORY glitch stutter during Infinite-Loop Singularity! */
  private playFakeVictoryGlitch(): void {
    const now = this.bus.ctx.currentTime;
    this.duckMusic(0.06, 1.35, 0.55);

    // Brief hopeful chord ripped apart mid-breath!
    this.playTone(now, 'triangle', 523.25, 523.25, 0.11, 0.13, 0, this.bus.sfxGain);
    this.playTone(now, 'triangle', 659.25, 659.25, 0.11, 0.11, 0, this.bus.sfxGain);

    // Rapid stuttering glitch tear
    const stutters = [659, 622, 1244, 311, 932, 233, 1864, 155];
    for (let i = 0; i < stutters.length; i++) {
      const t = now + 0.12 + i * 0.062;
      this.playTone(t, 'square', stutters[i], stutters[i] * 0.72, 0.048, 0.12, (i % 2 ? 1 : -1) * 0.4, this.bus.sfxGain, 3400);
      this.playNoiseBurst(t, this.bus.noise.glitch, 0.045, 0.13, 0, 'bandpass', 900 + i * 380, 2.5);
    }

    // Escalating pager alarm interruption
    this.playPagerTwinBeep(0.95, 1.0);
  }

  // -------------------------------------------------------------------------
  // Combat, Core, Enemy & Boss SFX
  // -------------------------------------------------------------------------

  private playHitTick(pos: Vec2): void {
    if (!this.canPlay('hit', 0.042)) return;
    const now = this.bus.ctx.currentTime;
    const pan = this.panFromPos(pos);
    const hz = (310 + this.jitter() * 55) * this.comboPitchMul(0.2);
    this.playTone(now, 'triangle', hz, hz * 0.45, 0.042, 0.085, pan, this.bus.sfxGain, 1400);
  }

  private playRockTap(pos: Vec2): void {
    if (!this.canPlay('hit', 0.045)) return;
    const now = this.bus.ctx.currentTime;
    const pan = this.panFromPos(pos);
    this.playTone(now, 'triangle', 195 + this.jitter() * 35, 72, 0.065, 0.14, pan, this.bus.sfxGain, 540);
  }

  private playArmorClack(pos: Vec2): void {
    if (!this.canPlay('armor_hit', 0.055)) return;
    const now = this.bus.ctx.currentTime;
    const pan = this.panFromPos(pos);
    this.playTone(now, 'square', 680 + this.jitter() * 80, 420, 0.045, 0.06, pan, this.bus.sfxGain, 1400);
    this.playNoiseBurst(now, this.bus.noise.keyClick, 0.025, 0.09, pan, 'bandpass', 1800, 3.8);
  }

  private playShieldPing(pos: Vec2): void {
    if (!this.canPlay('shield_hit', 0.055)) return;
    const now = this.bus.ctx.currentTime;
    const pan = this.panFromPos(pos);
    this.playTone(now, 'sine', 1240 + this.jitter() * 140, 880, 0.075, 0.08, pan, this.bus.sfxGain);
  }

  private playKill(pos: Vec2, combo: number, oneLiner: boolean, compressed: boolean, isBoss: boolean): void {
    if (!isBoss && !this.canPlay('kill', 0.05)) return;
    const now = this.bus.ctx.currentTime;
    const pan = this.panFromPos(pos);
    const rankMul = this.comboPitchMul(0.75);

    if (isBoss) {
      this.duckMusic(0.12, 0.55, 0.7);
      this.playTone(now, 'sine', 130, 26, 0.72, 0.34, 0, this.bus.sfxGain);
      this.playNoiseBurst(now, this.bus.noise.pink, 0.65, 0.3, 0, 'lowpass', 900, 1.0, 140);
      const fanfare = [293.66, 369.99, 440, 587.33, 739.99, 880];
      for (let i = 0; i < fanfare.length; i++) {
        this.playTone(now + 0.08 + i * 0.055, 'triangle', fanfare[i], fanfare[i], 0.48, 0.1, 0, this.bus.sfxGain);
      }
      return;
    }

    if (compressed) {
      // Heavy pop crunch for compressed enemy deletion
      this.playTone(now, 'triangle', 220 * rankMul, 58, 0.12, 0.18, pan, this.bus.sfxGain, 700);
      this.playNoiseBurst(now, this.bus.noise.pink, 0.09, 0.14, pan, 'bandpass', 650, 2.0);
    } else {
      this.playTone(now, 'triangle', 380 * rankMul, 180 * rankMul, 0.08, 0.11, pan, this.bus.sfxGain);
    }

    if (oneLiner || combo >= 14) {
      this.playTone(now + 0.015, 'sine', 880 * rankMul, 1318.51 * rankMul, 0.1, 0.07, pan, this.bus.sfxGain);
    }
  }

  private playCoreHit(pos: Vec2, amount: number, uptimePct: number): void {
    if (!this.canPlay('core_hit', 0.14)) return;
    const now = this.bus.ctx.currentTime;
    const pan = this.panFromPos(pos);
    const hard = clampUnit(amount / 60, 0.45, 1.0);
    // Server-rack metallic alarm thud
    this.playTone(now, 'sawtooth', 142, 46, 0.22, 0.2 * hard, pan, this.bus.sfxGain, 540);
    this.playNoiseBurst(now, this.bus.noise.pink, 0.14, 0.17 * hard, pan, 'lowpass', 680);
    if (uptimePct < 35) {
      this.playPagerTwinBeep(0.55, clampUnit(1 - uptimePct / 35, 0.3, 1));
    }
  }

  private playCoreSocket(kind: CoreModuleKind, pos: Vec2): void {
    if (!this.canPlay('core_socket', 0.12)) return;
    const now = this.bus.ctx.currentTime;
    const pan = this.panFromPos(pos);

    switch (kind) {
      case 'test_summary':
        this.playTone(now, 'sine', 1200, 620, 0.07, 0.075, pan, this.bus.sfxGain);
        return;
      case 'wait_for':
        this.playTone(now, 'triangle', 180, 420, 0.11, 0.1, pan, this.bus.sfxGain);
        return;
      case 'json_peek':
        this.playTone(now, 'sine', 520, 1040, 0.08, 0.07, pan, this.bus.sfxGain);
        return;
      case 'first_error':
        this.playNoiseBurst(now, this.bus.noise.glitch, 0.06, 0.1, pan, 'bandpass', 2400, 3.0);
        return;
    }
  }

  private playBossSpawn(kind: BossKind, isSecret: boolean): void {
    const now = this.bus.ctx.currentTime;
    this.duckMusic(0.28, 0.65, 0.65);

    if (kind === 'calendar_335' || isSecret) {
      // Quirky ticking clockwork + ominous bass groan for the 335-Line Calendar!
      for (let i = 0; i < 6; i++) {
        this.playKeyClick(now + i * 0.085, 2200 + (i % 2) * 900, 0.16, (i % 2 ? 0.3 : -0.3));
      }
      this.playTone(now, 'sawtooth', 110, 55, 0.65, 0.18, 0, this.bus.sfxGain, 480);
      return;
    }

    // Deep brassy monolith horn chord
    const roots = kind === 'spaghetti_leviathan' ? [92.5, 138.59, 185] : kind === 'infinite_loop_singularity' ? [65.41, 103.83, 164.81] : [73.42, 110, 146.83];
    for (let i = 0; i < roots.length; i++) {
      this.playTone(now, 'sawtooth', roots[i], roots[i] * 0.98, 0.85, 0.11, (i - 1) * 0.2, this.bus.sfxGain, 620);
    }
    this.playNoiseBurst(now, this.bus.noise.pink, 0.65, 0.2, 0, 'lowpass', 320);
  }

  private playBossPhase(phase: 1 | 2 | 3): void {
    const now = this.bus.ctx.currentTime;
    this.playTone(now, 'sawtooth', 160 * phase * 0.5, 480 + phase * 180, 0.28, 0.14, 0, this.bus.sfxGain, 1900);
    this.playNoiseBurst(now + 0.12, this.bus.noise.pink, 0.22, 0.18, 0, 'lowpass', 620);
    this.playPagerTwinBeep(0.55 + phase * 0.14, phase / 3);
  }

  private playEraseSpawn(pos: Vec2): void {
    if (!this.canPlay('erase_spawn', 0.11)) return;
    const now = this.bus.ctx.currentTime;
    const pan = this.panFromPos(pos);
    // Backspace delete flutter
    this.playTone(now, 'square', 640, 480, 0.032, 0.06, pan, this.bus.sfxGain, 1800);
    this.playTone(now + 0.035, 'square', 480, 320, 0.032, 0.05, pan, this.bus.sfxGain, 1600);
  }

  private playReviewChain(pos: Vec2, killedCount: number): void {
    if (!this.canPlay('review_chain', 0.12)) return;
    const now = this.bus.ctx.currentTime;
    const pan = this.panFromPos(pos);
    const steps = Math.min(5, Math.max(2, killedCount));
    for (let i = 0; i < steps; i++) {
      const t = now + i * 0.04;
      const hz = 520 * semitoneRatio(i * 2);
      this.playTone(t, 'square', hz, hz * 0.92, 0.055, 0.075, pan, this.bus.sfxGain, 1900);
    }
  }

  // -------------------------------------------------------------------------
  // Pickups, Mimic, Debt, Progression & Fanfares
  // -------------------------------------------------------------------------

  private playPickup(kind: PickupKind, pos: Vec2, _value: number): void {
    const key = kind === 'xp_rock' ? 'pickup_xp' : 'pickup_other';
    if (!this.canPlay(key, kind === 'xp_rock' ? 0.045 : 0.08)) return;
    const now = this.bus.ctx.currentTime;
    const pan = this.panFromPos(pos);
    const rankMul = this.comboPitchMul(0.4);

    switch (kind) {
      case 'xp_rock':
        this.playTone(now, 'sine', 587.33 * rankMul, 739.99 * rankMul, 0.065, 0.075, pan, this.bus.sfxGain);
        return;
      case 'hp_coffee':
        this.playNoiseBurst(now, this.bus.noise.pink, 0.09, 0.06, pan, 'bandpass', 1900, 1.8);
        this.playTone(now, 'triangle', 440, 554.37, 0.12, 0.11, pan, this.bus.sfxGain);
        this.playTone(now + 0.06, 'sine', 659.25, 880, 0.16, 0.1, pan, this.bus.sfxGain);
        return;
      case 'warm_cache':
        this.playTone(now, 'triangle', 349.23, 349.23, 0.24, 0.09, pan, this.bus.sfxGain);
        this.playTone(now + 0.04, 'triangle', 440, 440, 0.22, 0.08, pan, this.bus.sfxGain);
        this.playTone(now + 0.08, 'sine', 523.25, 523.25, 0.26, 0.09, pan, this.bus.sfxGain);
        return;
      case 'native_date': {
        // Golden HTML5 <input type="date"> sparkle!
        const notes = [523.25, 659.25, 783.99, 987.77, 1046.5];
        for (let i = 0; i < notes.length; i++) {
          this.playTone(now + i * 0.038, 'sine', notes[i], notes[i] * 1.01, 0.24, 0.11, pan, this.bus.sfxGain);
        }
        return;
      }
      case 'exit_orb':
        this.playTone(now, 'sine', 784, 1568, 0.16, 0.11, pan, this.bus.sfxGain);
        return;
      case 'commit_shard':
        this.playTone(now, 'triangle', 783.99, 783.99, 0.08, 0.11, pan, this.bus.sfxGain);
        this.playTone(now + 0.055, 'sine', 1174.66, 1174.66, 0.16, 0.11, pan, this.bus.sfxGain);
        return;
      case 'dep_relic':
        // Subtle heavy cardboard warning thump
        this.playTone(now, 'triangle', 165, 98, 0.14, 0.16, pan, this.bus.sfxGain, 450);
        return;
      case 'pixel_mode': {
        const arp = [440, 554.37, 659.25, 880];
        for (let i = 0; i < arp.length; i++) {
          this.playTone(now + i * 0.04, 'square', arp[i], arp[i], 0.065, 0.075, pan, this.bus.sfxGain, 2600);
        }
        return;
      }
    }
  }

  /** Subtle low-pitch detuned wobble tell hinting a nearby pickup is a Hallucination Mimic. */
  private playMimicTell(pos: Vec2): void {
    const now = this.bus.ctx.currentTime;
    const pan = this.panFromPos(pos);
    this.playTone(now, 'sine', 164.81, 138.59, 0.22, 0.065, pan, this.bus.sfxGain);
    this.playTone(now + 0.03, 'triangle', 155.56, 123.47, 0.2, 0.045, pan, this.bus.sfxGain, 520);
  }

  private playMimicBite(pos: Vec2): void {
    const now = this.bus.ctx.currentTime;
    const pan = this.panFromPos(pos);
    // Nasty spring snap + laughing descending buzz
    this.playNoiseBurst(now, this.bus.noise.glitch, 0.08, 0.2, pan, 'bandpass', 1800, 2.2);
    this.playTone(now, 'sawtooth', 622.25, 587.33, 0.07, 0.12, pan, this.bus.sfxGain, 2000);
    this.playTone(now + 0.065, 'sawtooth', 415.3, 207.65, 0.18, 0.14, pan, this.bus.sfxGain, 1500);
  }

  private playDebtAdd(pos: Vec2): void {
    if (!this.canPlay('debt_add', 0.1)) return;
    const now = this.bus.ctx.currentTime;
    this.playTone(now, 'triangle', 392, 311.13, 0.1, 0.08, this.panFromPos(pos), this.bus.sfxGain);
  }

  private playDebtResolve(pos: Vec2): void {
    if (!this.canPlay('debt_resolve', 0.1)) return;
    const now = this.bus.ctx.currentTime;
    const pan = this.panFromPos(pos);
    this.playTone(now, 'sine', 523.25, 659.25, 0.09, 0.09, pan, this.bus.sfxGain);
    this.playTone(now + 0.055, 'sine', 783.99, 783.99, 0.14, 0.09, pan, this.bus.sfxGain);
  }

  private playDebtRot(pos: Vec2): void {
    if (!this.canPlay('debt_rot', 0.14)) return;
    const now = this.bus.ctx.currentTime;
    this.playTone(now, 'sawtooth', 175, 110, 0.2, 0.12, this.panFromPos(pos), this.bus.sfxGain, 640);
  }

  private playWaveStart(wave: number): void {
    if (!this.canPlay('wave_start', 0.25)) return;
    const now = this.bus.ctx.currentTime;
    const root = 220 * semitoneRatio((wave - 1) % 5);
    this.playTone(now, 'triangle', root, root, 0.14, 0.11, 0, this.bus.sfxGain);
    this.playTone(now + 0.08, 'sine', root * 1.5, root * 1.5, 0.22, 0.1, 0, this.bus.sfxGain);
    this.playKeyClick(now, 3000, 0.11, 0);
  }

  private playWaveClear(): void {
    if (!this.canPlay('wave_clear', 0.25)) return;
    const now = this.bus.ctx.currentTime;
    this.playTone(now, 'triangle', 440, 440, 0.18, 0.11, 0, this.bus.sfxGain);
    this.playTone(now + 0.09, 'triangle', 659.25, 659.25, 0.28, 0.12, 0, this.bus.sfxGain);
    this.playTone(now + 0.17, 'sine', 880, 880, 0.38, 0.09, 0, this.bus.sfxGain);
  }

  private playBiomeShift(): void {
    if (!this.canPlay('biome_shift', 0.4)) return;
    const now = this.bus.ctx.currentTime;
    this.playNoiseBurst(now, this.bus.noise.pink, 0.55, 0.15, 0, 'bandpass', 260, 1.9, 1850);
  }

  private playDraftOpen(): void {
    if (!this.canPlay('draft_open', 0.18)) return;
    const now = this.bus.ctx.currentTime;
    // 3-card fan swoosh
    for (let i = 0; i < 3; i++) {
      const t = now + i * 0.048;
      this.playNoiseBurst(t, this.bus.noise.white, 0.05, 0.1, (i - 1) * 0.28, 'bandpass', 1800 + i * 420, 2.2);
    }
    this.playTone(now + 0.04, 'triangle', 440, 587.33, 0.18, 0.08, 0, this.bus.sfxGain);
  }

  private playDraftPick(rarity: UpgradeRarity): void {
    if (!this.canPlay('draft_pick', 0.08)) return;
    const now = this.bus.ctx.currentTime;
    this.playKeyClick(now, 3700, 0.16, 0);
    if (rarity === 'mythic' || rarity === 'duo') {
      const notes = [587.33, 739.99, 880, 1174.66];
      for (let i = 0; i < notes.length; i++) {
        this.playTone(now + i * 0.042, 'triangle', notes[i], notes[i], 0.24, 0.1, 0, this.bus.sfxGain);
      }
      return;
    }
    const top = rarity === 'rare' ? 880 : 739.99;
    this.playTone(now, 'triangle', 587.33, 587.33, 0.09, 0.11, 0, this.bus.sfxGain);
    this.playTone(now + 0.05, 'sine', top, top, 0.16, 0.11, 0, this.bus.sfxGain);
  }

  /** Level-up 6-Rung ascending arpeggio. */
  private playLevelUpSixRung(): void {
    if (!this.canPlay('level_up', 0.25)) return;
    const now = this.bus.ctx.currentTime;
    this.duckMusic(0.55, 0.28, 0.3);
    for (let i = 0; i < SIX_RUNG_HZ.length; i++) {
      const t = now + i * 0.052;
      this.playTone(t, 'triangle', SIX_RUNG_HZ[i], SIX_RUNG_HZ[i], 0.22, 0.11, (i - 2.5) * 0.08, this.bus.sfxGain);
      this.playTone(t, 'sine', SIX_RUNG_HZ[i] * 2, SIX_RUNG_HZ[i] * 2, 0.14, 0.04, 0, this.bus.sfxGain);
    }
  }

  private playRungUnlock(rung: number): void {
    if (!this.canPlay('rung_unlock', 0.25)) return;
    const now = this.bus.ctx.currentTime;
    const count = Math.min(SIX_RUNG_HZ.length, Math.max(1, rung));
    for (let i = 0; i < count; i++) {
      this.playTone(now + i * 0.045, 'square', SIX_RUNG_HZ[i], SIX_RUNG_HZ[i], 0.16, 0.055, 0, this.bus.sfxGain, 2600);
    }
    const peak = SIX_RUNG_HZ[count - 1];
    this.playTone(now + count * 0.045, 'sine', peak * 2, peak * 2, 0.35, 0.11, 0, this.bus.sfxGain);
  }

  private playAchievementFanfare(): void {
    if (!this.canPlay('achievement', 0.4)) return;
    const now = this.bus.ctx.currentTime;
    this.duckMusic(0.35, 0.5, 0.45);
    for (let i = 0; i < ACHIEVEMENT_HZ.length; i++) {
      const t = now + i * 0.068;
      this.playTone(t, 'triangle', ACHIEVEMENT_HZ[i], ACHIEVEMENT_HZ[i], 0.32 + i * 0.05, 0.12, 0, this.bus.sfxGain);
      this.playTone(t + 0.015, 'sine', ACHIEVEMENT_HZ[i] * 1.5, ACHIEVEMENT_HZ[i] * 1.5, 0.2, 0.04, 0, this.bus.sfxGain);
    }
  }

  private playBarkTick(hero: HeroId, voice: string): void {
    if (!this.canPlay('bark', 0.3)) return;
    const now = this.bus.ctx.currentTime;
    const base = hero === 'caveman' ? 210 : hero === 'megacave' ? 390 : 540;
    const shift = voice === 'ultracave' ? 0.88 : 1.0;
    this.playTone(now, 'triangle', base * shift, base * shift * 1.08, 0.045, 0.05, 0, this.bus.sfxGain);
  }

  private playVictoryFanfare(): void {
    if (!this.canPlay('victory', 0.5)) return;
    const now = this.bus.ctx.currentTime;
    this.duckMusic(0.1, 1.4, 0.8);
    const seq = [293.66, 369.99, 440, 587.33, 739.99, 880, 1174.66];
    for (let i = 0; i < seq.length; i++) {
      const t = now + i * 0.085;
      this.playTone(t, 'triangle', seq[i], seq[i], 0.55, 0.12, 0, this.bus.sfxGain);
    }
    this.playTone(now + 0.5, 'sine', 659.25, 659.25, 1.0, 0.08, -0.25, this.bus.sfxGain);
    this.playTone(now + 0.5, 'sine', 1108.73, 1108.73, 1.0, 0.06, 0.25, this.bus.sfxGain);
  }

  private playGameOver(): void {
    if (!this.canPlay('game_over', 0.5)) return;
    const now = this.bus.ctx.currentTime;
    this.duckMusic(0.08, 1.2, 0.6);
    const notes = [220, 174.61, 146.83, 110];
    for (let i = 0; i < notes.length; i++) {
      const t = now + i * 0.16;
      this.playTone(t, 'sawtooth', notes[i], notes[i] * 0.84, 0.28, 0.12, 0, this.bus.sfxGain, 980 - i * 160);
    }
  }

  // -------------------------------------------------------------------------
  // Low-level Web Audio Primitives (voice-capped & leak-free)
  // -------------------------------------------------------------------------

  private canPlay(key: string, cooldownSec: number): boolean {
    const now = this.bus.ctx.currentTime;
    const prev = this.lastPlayed.get(key);
    if (prev !== undefined && now - prev < cooldownSec && now >= prev) {
      return false;
    }
    this.lastPlayed.set(key, now);
    return true;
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

    // Prune stale node references if onended never fires (e.g. headless Chromium without /dev/snd).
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

    if (this.voiceEndTimes.length >= MAX_SFX_VOICES) {
      return false;
    }
    this.voiceEndTimes.push(endTime);
    return true;
  }

  private panFromPos(pos: Vec2): number {
    if (!Number.isFinite(pos.x) || ARENA_HALF_W <= 0) return 0;
    return clampUnit(pos.x / ARENA_HALF_W, -1, 1) * 0.6;
  }

  private comboPitchMul(strength = 1): number {
    const baseSemis = COMBO_RANK_SEMITONES[this.currentRank];
    const microSemis = Math.min(3, (this.currentCombo % 12) * 0.18);
    return semitoneRatio((baseSemis + microSemis) * strength);
  }

  private jitter(): number {
    return this.rng() * 2 - 1;
  }

  private duckMusic(depth: number, holdSec: number, recoverSec: number): void {
    const gain = this.bus.musicDuckGain.gain;
    const now = this.bus.ctx.currentTime;
    const safeDepth = clampUnit(depth, 0.02, 1);
    try {
      gain.cancelScheduledValues(now);
      gain.setValueAtTime(Math.max(0.02, gain.value || 1), now);
      gain.linearRampToValueAtTime(safeDepth, now + 0.025);
      gain.setValueAtTime(safeDepth, now + Math.max(0.04, holdSec));
      gain.linearRampToValueAtTime(1, now + Math.max(0.05, holdSec) + Math.max(0.08, recoverSec));
    } catch {
      // Fallback for minimal mock AudioParam implementations.
      gain.value = safeDepth;
    }
  }

  private connectOutput(src: AudioNode, dest: GainNode, pan: number): AudioNode {
    const { ctx } = this.bus;
    if (Math.abs(pan) > 0.04 && typeof ctx.createStereoPanner === 'function') {
      const panner = ctx.createStereoPanner();
      panner.pan.value = clampUnit(pan, -0.75, 0.75);
      src.connect(panner);
      panner.connect(dest);
      return panner;
    }
    src.connect(dest);
    return src;
  }

  private playKeyClick(now: number, centerHz: number, volume: number, pan: number): void {
    // Crisp high mechanical switch transient + bottom-out woody thock
    this.playNoiseBurst(now, this.bus.noise.keyClick, 0.026, volume, pan, 'bandpass', centerHz, 3.8);
    this.playTone(now, 'sine', 240, 110, 0.014, volume * 0.35, pan, this.bus.sfxGain);
  }

  private playTone(
    startTime: number,
    type: OscillatorType,
    startHz: number,
    endHz: number,
    durationSec: number,
    volume: number,
    pan: number,
    dest: GainNode,
    lowpassHz?: number,
  ): void {
    const { ctx } = this.bus;
    const t0 = Math.max(ctx.currentTime, startTime);
    const dur = Math.max(0.012, Math.min(2.5, durationSec));
    const t1 = t0 + dur;
    if (!this.reserveVoice(t1)) return;

    const sr = ctx.sampleRate || 44100;
    const f0 = clampFreq(startHz, sr);
    const f1 = clampFreq(endHz, sr);
    const peak = Math.max(0.0002, Math.min(0.85, volume));

    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, t0);
    if (Math.abs(f1 - f0) > 1) {
      osc.frequency.exponentialRampToValueAtTime(f1, t1);
    }

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t0);
    env.gain.linearRampToValueAtTime(peak, t0 + Math.min(0.006, dur * 0.2));
    env.gain.exponentialRampToValueAtTime(0.0001, Math.max(t0 + 0.01, t1 - 0.002));
    env.gain.setValueAtTime(0, t1);

    let chainEnd: AudioNode = env;
    let filter: BiquadFilterNode | null = null;
    if (lowpassHz !== undefined) {
      filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(clampFreq(lowpassHz, sr), t0);
      filter.Q.value = 1.2;
      osc.connect(filter);
      filter.connect(env);
    } else {
      osc.connect(env);
    }

    const outNode = this.connectOutput(chainEnd, dest, pan);
    this.activeNodes.set(osc, t1 + 0.005);
    osc.onended = () => {
      this.activeNodes.delete(osc);
      try {
        osc.disconnect();
        filter?.disconnect();
        env.disconnect();
        if (outNode !== env) outNode.disconnect();
      } catch {
        // Ignore teardown disconnect errors.
      }
    };

    try {
      osc.start(t0);
      osc.stop(t1 + 0.005);
    } catch {
      this.activeNodes.delete(osc);
    }
  }

  private playNoiseBurst(
    startTime: number,
    buffer: AudioBuffer,
    durationSec: number,
    volume: number,
    pan: number,
    filterType: BiquadFilterType,
    freqStartHz: number,
    q = 1.5,
    freqEndHz?: number,
  ): void {
    const { ctx } = this.bus;
    const t0 = Math.max(ctx.currentTime, startTime);
    const dur = Math.max(0.012, Math.min(1.5, durationSec));
    const t1 = t0 + dur;
    if (!this.reserveVoice(t1)) return;

    const sr = ctx.sampleRate || 44100;
    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    const f0 = clampFreq(freqStartHz, sr);
    filter.frequency.setValueAtTime(f0, t0);
    filter.Q.value = Math.max(0.5, Math.min(12, q));
    if (freqEndHz !== undefined) {
      filter.frequency.exponentialRampToValueAtTime(clampFreq(freqEndHz, sr), t1);
    }

    const env = ctx.createGain();
    const peak = Math.max(0.0002, Math.min(0.85, volume));
    env.gain.setValueAtTime(0.0001, t0);
    env.gain.linearRampToValueAtTime(peak, t0 + Math.min(0.005, dur * 0.25));
    env.gain.exponentialRampToValueAtTime(0.0001, Math.max(t0 + 0.01, t1 - 0.002));
    env.gain.setValueAtTime(0, t1);

    src.connect(filter);
    filter.connect(env);
    const outNode = this.connectOutput(env, this.bus.sfxGain, pan);

    const maxOffset = Math.max(0, buffer.duration - dur - 0.02);
    const offset = maxOffset > 0 ? this.rng() * maxOffset : 0;

    this.activeNodes.set(src, t1 + 0.008);
    src.onended = () => {
      this.activeNodes.delete(src);
      try {
        src.disconnect();
        filter.disconnect();
        env.disconnect();
        if (outNode !== env) outNode.disconnect();
      } catch {
        // Ignore teardown disconnect errors.
      }
    };

    try {
      src.start(t0, offset, dur + 0.008);
    } catch {
      this.activeNodes.delete(src);
    }
  }
}
