import { describe, expect, it } from 'vitest';
import {
  ARENA_HALF_H,
  ARENA_HALF_W,
  ARENA_HEIGHT,
  ARENA_MAX_X,
  ARENA_MAX_Y,
  ARENA_MIN_X,
  ARENA_MIN_Y,
  ARENA_WIDTH,
  DEFAULT_SETTINGS,
  FIXED_DT,
  getComboRank,
} from '../../src/core/constants';
import { dailySeed, fnv1aHash, hashGameState, SeededRng } from '../../src/core/rng';
import type { GameState, HeroState } from '../../src/core/types';

function makeMinimalHero(id: 'ponytail' | 'caveman' | 'megacave', active: boolean): HeroState {
  return {
    id,
    pos: { x: active ? -180 : -180, y: 0 },
    vel: { x: 0, y: 0 },
    facing: 0,
    radius: 18,
    hp: 120,
    maxHp: 120,
    energy: 0,
    maxEnergy: 100,
    attackCooldown: 0,
    altCooldown: 0,
    dashCooldown: 0,
    dashTimer: 0,
    dashDir: { x: 1, y: 0 },
    invulnTimer: 0,
    hitFlash: 0,
    recoil: 0,
    stillTimer: 0,
    chargeReady: false,
    glintTimer: 0,
    clubSwingTimer: 0,
    clubSwingDir: 0,
    swingComboIndex: 0,
    runeCycleIndex: 0,
    benchedRegenTimer: 0,
    animPhase: 0,
    active,
    alive: true,
  };
}

function makeMinimalState(): GameState {
  return {
    version: 1,
    tick: 42,
    elapsedSec: 0.7,
    mode: 'standard',
    phase: 'playing',
    biome: 'legacy_monolith',
    wave: 1,
    maxWaves: 9,
    waveTimer: 0.7,
    waveEnemiesRemaining: 5,
    waveEnemiesSpawned: 1,
    waveEnemiesTotal: 6,
    waveClearDelay: 0,
    spawnTimer: 1,
    sprintNumber: 0,
    mutators: [],
    seed: 123456,
    rngState: 99999,
    nextEntityId: 10,
    lang: 'en',
    voiceMode: 'caveman',
    activeHero: 'ponytail',
    heroes: {
      ponytail: makeMinimalHero('ponytail', true),
      caveman: makeMinimalHero('caveman', false),
      megacave: makeMinimalHero('megacave', false),
    },
    megacaveUnlocked: false,
    core: {
      pos: { x: 0, y: 0 },
      radius: 44,
      hp: 1000,
      maxHp: 1000,
      uptimePct: 100,
      sockets: [
        { slot: 0, kind: null, level: 0, pos: { x: -108, y: -78 }, cooldown: 0, maxCooldown: 1, targetId: null, pulseTimer: 0, active: false },
        { slot: 1, kind: null, level: 0, pos: { x: 108, y: -78 }, cooldown: 0, maxCooldown: 1, targetId: null, pulseTimer: 0, active: false },
        { slot: 2, kind: null, level: 0, pos: { x: -108, y: 78 }, cooldown: 0, maxCooldown: 1, targetId: null, pulseTimer: 0, active: false },
        { slot: 3, kind: null, level: 0, pos: { x: 108, y: 78 }, cooldown: 0, maxCooldown: 1, targetId: null, pulseTimer: 0, active: false },
      ],
      hitFlash: 0,
      pulsePhase: 0,
      bonfireHeat: 0,
      shieldTimer: 0,
      shieldHp: 0,
    },
    debt: { entries: [], pendingDamage: 0, resolvedCount: 0, noTriggerCount: 0, rotDamageTaken: 0, capacity: 4 },
    drones: [],
    enemies: [],
    boss: null,
    projectiles: [],
    pickups: [],
    hazards: [],
    beams: [],
    decals: [],
    combo: 0,
    comboTimer: 0,
    maxCombo: 0,
    comboRank: 'D',
    warmCacheTimer: 0,
    score: 0,
    quotaBurned: 0,
    quotaTarget: 50000,
    quotaOverload: false,
    commitsEarned: 0,
    xp: 0,
    xpToNext: 60,
    level: 1,
    ladderRung: 0,
    ultracaveActive: false,
    ultracaveTimer: 0,
    pixelModeTimer: 0,
    pagerAlarmActive: false,
    pagerAlarmTimer: 0,
    hitstopTimer: 0,
    slowMoTimer: 0,
    screenFlashTimer: 0,
    screenFlashColor: '#FFFFFF',
    swapFlashTimer: 0,
    duoUltTimer: 0,
    duoUltPhase: 0,
    duoUltClusterPos: { x: 0, y: 0 },
    duoUltKilledCount: 0,
    duoUltCharge: 0,
    pendingDraftCards: [],
    acquiredUpgrades: {},
    acquiredEvolutions: [],
    draftsCompleted: 0,
    stats: {
      enemiesKilled: 0,
      enemiesErased: 0,
      enemiesCompressed: 0,
      waveCompressedHpRatio: 0,
      bossesKilled: 0,
      damageDealt: 0,
      damageTaken: 0,
      projectilesFired: 0,
      projectilesReused: 0,
      projectilesSnipped: 0,
      fluffCleared: 0,
      shattersTriggered: 0,
      swapsPerformed: 0,
      ultsTriggered: 0,
      maxUltKills: 0,
      maxReviewChainKills: 0,
      boundaryBlocks: 0,
      debtResolved: 0,
      debtRotTriggered: 0,
      mimicsDefeated: 0,
      mimicsTouched: 0,
      depRelicsPicked: 0,
      nativeDateOneShot: false,
      waveClearedNoProjectile: false,
      waveFiredProjectile: false,
      abilitiesUsedThisStage: 0,
      pagerSurvivedSec: 0,
      comboDropped: false,
      quotaOverloadSurvived: false,
      bloatDeletedPct: 0,
      linesDeleted: 0,
    },
    flags: {
      bossesSeen: [],
      bossesDefeated: [],
      calendarSpawned: false,
      fakeVictorySeen: false,
      lowHpWarned: false,
      coreLowWarned: false,
      pagerAlarmTriggered: false,
      hasStdlibPassive: false,
      hasGoldOneLiner: false,
      hasExecuteThreshold: false,
      hasEraseSpawn: false,
      hasReuseBeam: false,
      hasDepShield: false,
      megacaveActive: false,
      debugUsed: false,
    },
    inputBuffer: { swapTimer: 0, dashTimer: 0, altTimer: 0, ultTimer: 0 },
    metaBonuses: {
      maxHpBonusPct: 0,
      damageBonusPct: 0,
      coreHpBonusPct: 0,
      moveSpeedPct: 0,
      xpGainPct: 0,
      critChanceBonus: 0,
      ultChargeBonusPct: 0,
      startSocket: null,
      startDrone: null,
      debtCapacityBonus: 0,
      commitGainPct: 0,
      startRung: 0,
    },
    activeBark: null,
    unlockedAchievementsThisRun: [],
    recentKillTick: -1,
    enemyWaveInitialHp: 0,
    enemyWaveCompressedHp: 0,
  };
}

describe('SeededRng (Mulberry32)', () => {
  it('produces identical sequences for identical seeds and diverges for different seeds', () => {
    const a = new SeededRng(42);
    const b = new SeededRng(42);
    const c = new SeededRng(43);

    const seqA = Array.from({ length: 50 }, () => a.next());
    const seqB = Array.from({ length: 50 }, () => b.next());
    const seqC = Array.from({ length: 50 }, () => c.next());

    expect(seqA).toEqual(seqB);
    expect(seqA).not.toEqual(seqC);
  });

  it('handles zero, negative, and non-finite seeds without NaN or stuck output', () => {
    for (const seed of [0, -1, -99999, Number.NaN, Number.POSITIVE_INFINITY]) {
      const rng = new SeededRng(seed);
      const samples = Array.from({ length: 10 }, () => rng.next());
      for (const s of samples) {
        expect(Number.isFinite(s)).toBe(true);
        expect(s).toBeGreaterThanOrEqual(0);
        expect(s).toBeLessThan(1);
      }
      expect(new Set(samples).size).toBeGreaterThan(1);
    }
  });

  it('enforces [0, 1) for next(), inclusive [min, max] for int(), and [min, max) for range()', () => {
    const rng = new SeededRng(1337);
    for (let i = 0; i < 500; i++) {
      const u = rng.next();
      expect(u).toBeGreaterThanOrEqual(0);
      expect(u).toBeLessThan(1);

      const n = rng.int(-5, 7);
      expect(Number.isInteger(n)).toBe(true);
      expect(n).toBeGreaterThanOrEqual(-5);
      expect(n).toBeLessThanOrEqual(7);

      const r = rng.range(10, 25);
      expect(r).toBeGreaterThanOrEqual(10);
      expect(r).toBeLessThan(25);
    }
    expect(rng.int(9, 9)).toBe(9);
    expect(rng.range(3.5, 3.5)).toBe(3.5);
  });

  it('supports pick(), chance(), and throws RangeError on empty pick()', () => {
    const rng = new SeededRng(2026);
    const items = ['ponytail', 'caveman', 'megacave'] as const;
    const seen = new Set<string>();
    for (let i = 0; i < 100; i++) {
      seen.add(rng.pick(items));
    }
    expect(seen.size).toBe(3);
    expect(() => rng.pick([])).toThrow(RangeError);

    expect(rng.chance(0)).toBe(false);
    expect(rng.chance(-0.5)).toBe(false);
    expect(rng.chance(1)).toBe(true);
    expect(rng.chance(1.5)).toBe(true);
  });

  it('saves and restores internal state bit-exactly', () => {
    const rng = new SeededRng(777);
    for (let i = 0; i < 20; i++) rng.next();
    const saved = rng.getState();
    const expected = Array.from({ length: 25 }, () => rng.next());

    // Advance further, then restore
    for (let i = 0; i < 100; i++) rng.next();
    rng.setState(saved);
    const replayed = Array.from({ length: 25 }, () => rng.next());

    expect(replayed).toEqual(expected);
  });
});

describe('Hashing & dailySeed', () => {
  it('fnv1aHash returns lowercase 8-char hex matching known test vectors', () => {
    expect(fnv1aHash('')).toBe('811c9dc5');
    expect(fnv1aHash('a')).toBe('e40c292c');
    expect(fnv1aHash('foobar')).toBe('bf9cf968');
    expect(fnv1aHash('SHIP OR ROT')).toMatch(/^[0-9a-f]{8}$/);
  });

  it('dailySeed is stable per UTC date string and varies across days', () => {
    const d1 = dailySeed('2026-12-30');
    const d1Iso = dailySeed('2026-12-30T04:01:51Z');
    const d2 = dailySeed('2026-12-31');

    expect(d1).toBe(d1Iso);
    expect(d1).not.toBe(d2);
    expect(d1).toBeGreaterThan(0);
    expect(Number.isInteger(d1)).toBe(true);
  });

  it('hashGameState is deterministic, ignores -0 and ephemeral barks, and detects state changes', () => {
    const a = makeMinimalState();
    const b = makeMinimalState();
    expect(hashGameState(a)).toBe(hashGameState(b));

    b.heroes.ponytail.vel.x = -0;
    b.activeBark = { key: 'start', hero: 'ponytail', text: 'Show me what broke.', timer: 2, maxTimer: 3, variantIdx: 0 };
    expect(hashGameState(a)).toBe(hashGameState(b));

    b.score = 100;
    expect(hashGameState(a)).not.toBe(hashGameState(b));
  });
});

describe('Core constants invariants', () => {
  it('defines centered 1440x900 arena bounds and 60Hz fixed timestep', () => {
    expect(ARENA_WIDTH).toBe(1440);
    expect(ARENA_HEIGHT).toBe(900);
    expect(ARENA_MAX_X - ARENA_MIN_X).toBe(ARENA_WIDTH);
    expect(ARENA_MAX_Y - ARENA_MIN_Y).toBe(ARENA_HEIGHT);
    expect(ARENA_MAX_X).toBe(ARENA_HALF_W);
    expect(ARENA_MAX_Y).toBe(ARENA_HALF_H);
    expect(FIXED_DT).toBeCloseTo(1 / 60, 10);
    expect(DEFAULT_SETTINGS.render.maxDpr).toBeLessThanOrEqual(2);
  });

  it('maps combo counts monotonically to ranks D -> C -> B -> A -> S -> LGTM', () => {
    expect(getComboRank(0)).toBe('D');
    expect(getComboRank(6)).toBe('C');
    expect(getComboRank(14)).toBe('B');
    expect(getComboRank(24)).toBe('A');
    expect(getComboRank(38)).toBe('S');
    expect(getComboRank(60)).toBe('LGTM');
    expect(getComboRank(999)).toBe('LGTM');
  });
});
