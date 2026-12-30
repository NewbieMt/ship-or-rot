import { describe, expect, it } from 'vitest';
import {
  ARENA_HALF_H,
  ARENA_HALF_W,
  FIXED_DT,
  MAX_BEAMS,
  MAX_DEBT_ENTRIES,
  MAX_DECALS,
  MAX_DRONES,
  MAX_ENEMIES,
  MAX_HAZARDS,
  MAX_PICKUPS,
  MAX_PROJECTILES,
} from '../../src/core/constants';
import { computeMetaBonuses, computeMetaHash, createDefaultMetaSave } from '../../src/core/meta';
import { hashGameState } from '../../src/core/rng';
import {
  computeBotInput,
  createInitialState,
  encodeReplayRLE,
  step,
  verifyReplay,
} from '../../src/core/simulation';
import type { BotStyle, GameMode, GameState } from '../../src/core/types';

function assertStateHealthy(state: GameState): void {
  expect(Number.isFinite(state.score)).toBe(true);
  expect(Number.isFinite(state.quotaBurned)).toBe(true);
  expect(Number.isFinite(state.core.hp)).toBe(true);
  expect(Number.isFinite(state.core.uptimePct)).toBe(true);
  expect(Number.isFinite(state.duoUltCharge)).toBe(true);

  expect(state.enemies.length).toBeLessThanOrEqual(MAX_ENEMIES);
  expect(state.projectiles.length).toBeLessThanOrEqual(MAX_PROJECTILES);
  expect(state.pickups.length).toBeLessThanOrEqual(MAX_PICKUPS);
  expect(state.hazards.length).toBeLessThanOrEqual(MAX_HAZARDS);
  expect(state.beams.length).toBeLessThanOrEqual(MAX_BEAMS);
  expect(state.decals.length).toBeLessThanOrEqual(MAX_DECALS);
  expect(state.drones.length).toBeLessThanOrEqual(MAX_DRONES);
  expect(state.debt.entries.length).toBeLessThanOrEqual(MAX_DEBT_ENTRIES);

  for (const h of Object.values(state.heroes)) {
    expect(Number.isFinite(h.pos.x)).toBe(true);
    expect(Number.isFinite(h.pos.y)).toBe(true);
    expect(Math.abs(h.pos.x)).toBeLessThanOrEqual(ARENA_HALF_W);
    expect(Math.abs(h.pos.y)).toBeLessThanOrEqual(ARENA_HALF_H);
  }
  for (const e of state.enemies) {
    expect(Number.isFinite(e.pos.x)).toBe(true);
    expect(Number.isFinite(e.pos.y)).toBe(true);
    expect(Number.isFinite(e.hp)).toBe(true);
    expect(Math.abs(e.pos.x)).toBeLessThanOrEqual(ARENA_HALF_W);
    expect(Math.abs(e.pos.y)).toBeLessThanOrEqual(ARENA_HALF_H);
  }
  if (state.boss) {
    expect(Number.isFinite(state.boss.pos.x)).toBe(true);
    expect(Number.isFinite(state.boss.pos.y)).toBe(true);
    expect(Number.isFinite(state.boss.hp)).toBe(true);
  }
}

describe('deterministic pure-Node soak suite', () => {
  const configs: Array<{ seed: number; mode: GameMode; style: BotStyle; ticks: number }> = [
    { seed: 101, mode: 'standard', style: 'balanced', ticks: 10_000 },
    { seed: 202, mode: 'standard', style: 'ponytail', ticks: 10_000 },
    { seed: 303, mode: 'standard', style: 'caveman', ticks: 10_000 },
    { seed: 404, mode: 'endless', style: 'balanced', ticks: 12_000 },
    { seed: 505, mode: 'quota_burn', style: 'balanced', ticks: 10_000 },
    { seed: 606, mode: 'ultracave_blitz', style: 'caveman', ticks: 10_000 },
    { seed: 707, mode: 'boss_rush', style: 'balanced', ticks: 10_000 },
    { seed: 808, mode: 'daily', style: 'ponytail', ticks: 10_000 },
    { seed: 909, mode: 'custom', style: 'balanced', ticks: 10_000 },
    { seed: 1010, mode: 'attract', style: 'balanced', ticks: 10_000 },
  ];

  it('runs 10 seeds x 10k-12k ticks cleanly with zero NaN, bounded pools, and arena clamping', () => {
    const bonuses = computeMetaBonuses(createDefaultMetaSave());
    let totalTicks = 0;
    const t0 = performance.now();

    for (const cfg of configs) {
      const state = createInitialState({
        seed: cfg.seed,
        mode: cfg.mode,
        metaBonuses: bonuses,
      });
      for (let i = 0; i < cfg.ticks; i++) {
        const input = computeBotInput(state, cfg.style);
        step(state, input, FIXED_DT);
        if (i % 500 === 0) assertStateHealthy(state);
        if (state.phase === 'game_over' || state.phase === 'victory') break;
      }
      assertStateHealthy(state);
      totalTicks += state.tick;
      expect(state.stats.enemiesKilled).toBeGreaterThanOrEqual(0);
      if (cfg.style !== 'idle') {
        expect(state.score).toBeGreaterThan(0);
      }
    }

    const elapsedSec = Math.max(0.001, (performance.now() - t0) / 1000);
    const tps = Math.round(totalTicks / elapsedSec);
    // Log exact soak throughput for handoff report
    console.info(`[SOAK-10SEEDS] totalTicks=${totalTicks} elapsed=${elapsedSec.toFixed(2)}s throughput=${tps} ticks/sec`);
    expect(tps).toBeGreaterThan(500);
  });

  it('idle bot hits GAME_OVER cleanly', () => {
    const bonuses = computeMetaBonuses(createDefaultMetaSave());
    const state = createInitialState({ seed: 4242, mode: 'standard', metaBonuses: bonuses });
    for (let i = 0; i < 15_000; i++) {
      step(state, computeBotInput(state, 'idle'), FIXED_DT);
      if (state.phase === 'game_over') break;
    }
    expect(state.phase).toBe('game_over');
  });

  it('survives a full 36,000-tick (10 simulated min) attract/endless soak & measures throughput', () => {
    const bonuses = computeMetaBonuses(createDefaultMetaSave());
    const state = createInitialState({ seed: 36000, mode: 'attract', metaBonuses: bonuses });
    const t0 = performance.now();
    for (let i = 0; i < 36_000; i++) {
      step(state, computeBotInput(state, 'balanced'), FIXED_DT);
      if (i % 2000 === 0) assertStateHealthy(state);
    }
    assertStateHealthy(state);
    const elapsedSec = Math.max(0.001, (performance.now() - t0) / 1000);
    const tps = Math.round(state.tick / elapsedSec);
    console.info(
      `[SOAK-36K] ticks=${state.tick} wave=${state.wave} kills=${state.stats.enemiesKilled} score=${state.score} elapsed=${elapsedSec.toFixed(2)}s throughput=${tps} ticks/sec`,
    );
    expect(state.tick).toBeGreaterThan(30_000);
    expect(state.wave).toBeGreaterThanOrEqual(2);
    expect(state.stats.enemiesKilled).toBeGreaterThan(10);
  });

  it('guarantees bit-exact determinism and RLE replay verification across identical runs', () => {
    const bonuses = computeMetaBonuses(createDefaultMetaSave());
    const sA = createInitialState({ seed: 987654, mode: 'standard', metaBonuses: bonuses });
    const sB = createInitialState({ seed: 987654, mode: 'standard', metaBonuses: bonuses });
    const recorded = [];
    for (let i = 0; i < 2400; i++) {
      const inp = computeBotInput(sA, 'balanced');
      recorded.push(inp);
      step(sA, inp, FIXED_DT);
      step(sB, inp, FIXED_DT);
    }
    const hashA = hashGameState(sA);
    const hashB = hashGameState(sB);
    expect(hashA).toBe(hashB);

    const rle = encodeReplayRLE(recorded);
    const verified = verifyReplay(
      {
        version: 1,
        seed: 987654,
        mode: 'standard',
        metaHash: computeMetaHash(bonuses),
        rleInputs: rle,
        finalTick: sA.tick,
        finalScore: sA.score,
        finalHash: hashA,
      },
      bonuses,
    );
    expect(verified.valid).toBe(true);
    expect(verified.computedHash).toBe(hashA);
  });
});
