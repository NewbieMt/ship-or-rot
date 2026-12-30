/**
 * Biomes, 10-wave schedule with boss gates, Endless SPRINT 404+ mutators,
 * and all 8 playable game modes + attract mode.
 */

import { PALETTE, QUOTA_DEFAULT_TARGET } from '../constants';
import type { BiomeDef, BiomeId, BossKind, EndlessMutatorId, EnemyKind, GameMode, ModeDef } from '../types';

export const BIOME_ORDER: readonly BiomeId[] = [
  'legacy_monolith',
  'node_modules_abyss',
  'ai_slop_singularity',
];

export const BIOME_DEFS: Record<BiomeId, BiomeDef> = {
  legacy_monolith: {
    id: 'legacy_monolith',
    nameKey: 'biome.legacy_monolith.name',
    startWave: 1,
    endWave: 3,
    boss: 'bloat_hydra',
    enemyPool: ['token_leech', 'pleasantry_siren', 'dependency_slime', 'boilerplate_golem', 'hallucination_mimic'],
    accentHex: PALETTE.biomeMonolithAccent,
    bgHex: PALETTE.biomeMonolithBg,
  },
  node_modules_abyss: {
    id: 'node_modules_abyss',
    nameKey: 'biome.node_modules_abyss.name',
    startWave: 4,
    endWave: 6,
    boss: 'spaghetti_leviathan',
    enemyPool: [
      'token_leech',
      'dependency_slime',
      'boilerplate_golem',
      'dead_code_phantom',
      'race_condition_wraith',
      'hallucination_mimic',
      'benchmaxxer_turret',
    ],
    accentHex: PALETTE.biomeAbyssAccent,
    bgHex: PALETTE.biomeAbyssBg,
  },
  ai_slop_singularity: {
    id: 'ai_slop_singularity',
    nameKey: 'biome.ai_slop_singularity.name',
    startWave: 7,
    endWave: 10,
    boss: 'infinite_loop_singularity',
    enemyPool: [
      'token_leech',
      'pleasantry_siren',
      'dead_code_phantom',
      'race_condition_wraith',
      'hallucination_mimic',
      'cache_bust_specter',
      'benchmaxxer_turret',
    ],
    accentHex: PALETTE.biomeSingularityAccent,
    bgHex: PALETTE.biomeSingularityBg,
  },
};

export interface EndlessMutatorDef {
  id: EndlessMutatorId;
  nameKey: string;
  descKey: string;
}

export const ENDLESS_MUTATORS: readonly EndlessMutatorDef[] = [
  { id: 'o_n2_surge', nameKey: 'mut.o_n2_surge.name', descKey: 'mut.o_n2_surge.desc' },
  { id: 'cache_bust', nameKey: 'mut.cache_bust.name', descKey: 'mut.cache_bust.desc' },
  { id: 'no_deps_ironman', nameKey: 'mut.no_deps_ironman.name', descKey: 'mut.no_deps_ironman.desc' },
  { id: 'fail_closed_review', nameKey: 'mut.fail_closed_review.name', descKey: 'mut.fail_closed_review.desc' },
  { id: 'cavecrew_swarm', nameKey: 'mut.cavecrew_swarm.name', descKey: 'mut.cavecrew_swarm.desc' },
  { id: 'no_trigger_debt', nameKey: 'mut.no_trigger_debt.name', descKey: 'mut.no_trigger_debt.desc' },
];

export interface WaveScheduleEntry {
  wave: number;
  biome: BiomeId;
  enemyCount: number;
  spawnIntervalSec: number;
  maxConcurrent: number;
  enemyPool: readonly EnemyKind[];
  boss?: BossKind;
  secretBossChance?: number;
  hpScale: number;
  speedScale: number;
  quotaPulse: number;
}

export const WAVE_SCHEDULES: readonly WaveScheduleEntry[] = [
  {
    wave: 1,
    biome: 'legacy_monolith',
    enemyCount: 14,
    spawnIntervalSec: 1.05,
    maxConcurrent: 14,
    enemyPool: ['token_leech', 'pleasantry_siren'],
    hpScale: 1.0,
    speedScale: 1.0,
    quotaPulse: 2400,
  },
  {
    wave: 2,
    biome: 'legacy_monolith',
    enemyCount: 20,
    spawnIntervalSec: 0.92,
    maxConcurrent: 18,
    enemyPool: ['token_leech', 'pleasantry_siren', 'dependency_slime', 'boilerplate_golem'],
    hpScale: 1.15,
    speedScale: 1.04,
    quotaPulse: 3200,
  },
  {
    wave: 3,
    biome: 'legacy_monolith',
    enemyCount: 16,
    spawnIntervalSec: 1.1,
    maxConcurrent: 16,
    enemyPool: ['token_leech', 'dependency_slime', 'boilerplate_golem', 'dead_code_phantom', 'hallucination_mimic'],
    boss: 'bloat_hydra',
    hpScale: 1.28,
    speedScale: 1.06,
    quotaPulse: 4800,
  },
  {
    wave: 4,
    biome: 'node_modules_abyss',
    enemyCount: 24,
    spawnIntervalSec: 0.85,
    maxConcurrent: 22,
    enemyPool: ['token_leech', 'dependency_slime', 'dead_code_phantom', 'race_condition_wraith'],
    hpScale: 1.42,
    speedScale: 1.1,
    quotaPulse: 4200,
  },
  {
    wave: 5,
    biome: 'node_modules_abyss',
    enemyCount: 28,
    spawnIntervalSec: 0.78,
    maxConcurrent: 24,
    enemyPool: ['dependency_slime', 'boilerplate_golem', 'race_condition_wraith', 'benchmaxxer_turret', 'hallucination_mimic'],
    hpScale: 1.56,
    speedScale: 1.12,
    quotaPulse: 5000,
  },
  {
    wave: 6,
    biome: 'node_modules_abyss',
    enemyCount: 18,
    spawnIntervalSec: 1.05,
    maxConcurrent: 18,
    enemyPool: ['token_leech', 'dependency_slime', 'dead_code_phantom', 'cache_bust_specter', 'benchmaxxer_turret'],
    boss: 'spaghetti_leviathan',
    hpScale: 1.72,
    speedScale: 1.15,
    quotaPulse: 6200,
  },
  {
    wave: 7,
    biome: 'ai_slop_singularity',
    enemyCount: 30,
    spawnIntervalSec: 0.74,
    maxConcurrent: 26,
    enemyPool: ['token_leech', 'pleasantry_siren', 'cache_bust_specter', 'benchmaxxer_turret', 'race_condition_wraith'],
    hpScale: 1.88,
    speedScale: 1.18,
    quotaPulse: 5800,
  },
  {
    wave: 8,
    biome: 'ai_slop_singularity',
    enemyCount: 26,
    spawnIntervalSec: 0.78,
    maxConcurrent: 24,
    enemyPool: ['pleasantry_siren', 'dead_code_phantom', 'hallucination_mimic', 'cache_bust_specter', 'boilerplate_golem'],
    secretBossChance: 0.35,
    hpScale: 2.02,
    speedScale: 1.2,
    quotaPulse: 6400,
  },
  {
    wave: 9,
    biome: 'ai_slop_singularity',
    enemyCount: 34,
    spawnIntervalSec: 0.68,
    maxConcurrent: 28,
    enemyPool: [
      'token_leech',
      'pleasantry_siren',
      'dependency_slime',
      'boilerplate_golem',
      'dead_code_phantom',
      'race_condition_wraith',
      'cache_bust_specter',
      'benchmaxxer_turret',
    ],
    hpScale: 2.18,
    speedScale: 1.22,
    quotaPulse: 7000,
  },
  {
    wave: 10,
    biome: 'ai_slop_singularity',
    enemyCount: 20,
    spawnIntervalSec: 0.96,
    maxConcurrent: 20,
    enemyPool: ['token_leech', 'race_condition_wraith', 'cache_bust_specter', 'benchmaxxer_turret', 'pleasantry_siren'],
    boss: 'infinite_loop_singularity',
    hpScale: 2.35,
    speedScale: 1.25,
    quotaPulse: 8800,
  },
];

export const MODE_DEFS: readonly ModeDef[] = [
  {
    id: 'standard',
    nameKey: 'mode.standard.name',
    descKey: 'mode.standard.desc',
    targetWaves: 10,
    quotaTarget: QUOTA_DEFAULT_TARGET,
    enemyHpMult: 1.0,
    enemySpeedMult: 1.0,
    spawnRateMult: 1.0,
    playerDamageMult: 1.0,
    oneHitHazard: false,
    allowDepPickups: true,
    ultraHudDefault: false,
    unlockedByDefault: true,
  },
  {
    id: 'quota_burn',
    nameKey: 'mode.quota_burn.name',
    descKey: 'mode.quota_burn.desc',
    targetWaves: 10,
    quotaTarget: 100_000,
    enemyHpMult: 1.05,
    enemySpeedMult: 1.08,
    spawnRateMult: 1.28,
    playerDamageMult: 1.15,
    oneHitHazard: false,
    allowDepPickups: true,
    ultraHudDefault: false,
    unlockedByDefault: true,
    timeLimitSec: 300,
  },
  {
    id: 'ponytail_ultra',
    nameKey: 'mode.ponytail_ultra.name',
    descKey: 'mode.ponytail_ultra.desc',
    targetWaves: 10,
    quotaTarget: QUOTA_DEFAULT_TARGET,
    enemyHpMult: 1.25,
    enemySpeedMult: 1.16,
    spawnRateMult: 1.15,
    playerDamageMult: 1.45,
    oneHitHazard: true,
    allowDepPickups: false,
    ultraHudDefault: false,
    unlockedByDefault: true,
  },
  {
    id: 'ultracave_blitz',
    nameKey: 'mode.ultracave_blitz.name',
    descKey: 'mode.ultracave_blitz.desc',
    targetWaves: 6,
    quotaTarget: 40_000,
    enemyHpMult: 0.9,
    enemySpeedMult: 1.24,
    spawnRateMult: 1.45,
    playerDamageMult: 1.35,
    oneHitHazard: false,
    allowDepPickups: true,
    ultraHudDefault: true,
    unlockedByDefault: true,
    timeLimitSec: 180,
  },
  {
    id: 'boss_rush',
    nameKey: 'mode.boss_rush.name',
    descKey: 'mode.boss_rush.desc',
    targetWaves: 4,
    quotaTarget: 80_000,
    enemyHpMult: 1.0,
    enemySpeedMult: 1.08,
    spawnRateMult: 0.7,
    playerDamageMult: 1.2,
    oneHitHazard: false,
    allowDepPickups: true,
    ultraHudDefault: false,
    unlockedByDefault: true,
    bossRushOnly: true,
  },
  {
    id: 'endless',
    nameKey: 'mode.endless.name',
    descKey: 'mode.endless.desc',
    targetWaves: 999,
    quotaTarget: QUOTA_DEFAULT_TARGET,
    enemyHpMult: 1.05,
    enemySpeedMult: 1.05,
    spawnRateMult: 1.1,
    playerDamageMult: 1.05,
    oneHitHazard: false,
    allowDepPickups: true,
    ultraHudDefault: false,
    unlockedByDefault: true,
    endless: true,
  },
  {
    id: 'daily',
    nameKey: 'mode.daily.name',
    descKey: 'mode.daily.desc',
    targetWaves: 10,
    quotaTarget: QUOTA_DEFAULT_TARGET,
    enemyHpMult: 1.08,
    enemySpeedMult: 1.05,
    spawnRateMult: 1.08,
    playerDamageMult: 1.05,
    oneHitHazard: false,
    allowDepPickups: true,
    ultraHudDefault: false,
    unlockedByDefault: true,
  },
  {
    id: 'custom',
    nameKey: 'mode.custom.name',
    descKey: 'mode.custom.desc',
    targetWaves: 10,
    quotaTarget: QUOTA_DEFAULT_TARGET,
    enemyHpMult: 1.0,
    enemySpeedMult: 1.0,
    spawnRateMult: 1.0,
    playerDamageMult: 1.0,
    oneHitHazard: false,
    allowDepPickups: true,
    ultraHudDefault: false,
    unlockedByDefault: true,
  },
  {
    id: 'attract',
    nameKey: 'mode.attract.name',
    descKey: 'mode.attract.desc',
    targetWaves: 999,
    quotaTarget: QUOTA_DEFAULT_TARGET,
    enemyHpMult: 0.72,
    enemySpeedMult: 0.95,
    spawnRateMult: 1.22,
    playerDamageMult: 1.25,
    oneHitHazard: false,
    allowDepPickups: true,
    ultraHudDefault: false,
    unlockedByDefault: true,
    endless: true,
  },
];

export function getModeDef(mode: GameMode): ModeDef {
  return MODE_DEFS.find((m) => m.id === mode) ?? MODE_DEFS[0];
}

export function getBiomeDef(biome: BiomeId): BiomeDef {
  return BIOME_DEFS[biome];
}

export function getBiomeForWave(wave: number): BiomeId {
  const safeWave = Number.isFinite(wave) ? Math.max(1, Math.floor(wave)) : 1;
  if (safeWave <= 3) return 'legacy_monolith';
  if (safeWave <= 6) return 'node_modules_abyss';
  return 'ai_slop_singularity';
}

const BOSS_RUSH_SEQUENCE: readonly BossKind[] = [
  'bloat_hydra',
  'calendar_335',
  'spaghetti_leviathan',
  'infinite_loop_singularity',
];

export function getWaveSchedule(wave: number, mode: GameMode): WaveScheduleEntry {
  const safeWave = Number.isFinite(wave) ? Math.max(1, Math.floor(wave)) : 1;
  if (mode === 'boss_rush') {
    const idx = Math.max(0, Math.min(BOSS_RUSH_SEQUENCE.length - 1, safeWave - 1));
    const boss = BOSS_RUSH_SEQUENCE[idx];
    const biome: BiomeId =
      boss === 'spaghetti_leviathan'
        ? 'node_modules_abyss'
        : boss === 'infinite_loop_singularity'
          ? 'ai_slop_singularity'
          : 'legacy_monolith';
    return {
      wave: safeWave,
      biome,
      enemyCount: 6 + idx * 2,
      spawnIntervalSec: 2.3,
      maxConcurrent: 6,
      enemyPool: BIOME_DEFS[biome].enemyPool,
      boss,
      hpScale: 1.0 + idx * 0.2,
      speedScale: 1.0 + idx * 0.06,
      quotaPulse: 8000,
    };
  }

  if (safeWave <= WAVE_SCHEDULES.length) {
    return WAVE_SCHEDULES[Math.max(0, safeWave - 1)];
  }

  // Endless SPRINT 404+ waves scale smoothly beyond wave 10.
  const extra = safeWave - WAVE_SCHEDULES.length;
  const cycleBiome = BIOME_ORDER[(extra - 1) % BIOME_ORDER.length];
  const boss: BossKind | undefined =
    extra % 3 === 0
      ? cycleBiome === 'legacy_monolith'
        ? 'bloat_hydra'
        : cycleBiome === 'node_modules_abyss'
          ? 'spaghetti_leviathan'
          : 'infinite_loop_singularity'
      : extra % 5 === 0
        ? 'calendar_335'
        : undefined;

  return {
    wave,
    biome: cycleBiome,
    enemyCount: Math.min(80, 32 + extra * 4),
    spawnIntervalSec: Math.max(0.36, 0.68 - extra * 0.025),
    maxConcurrent: Math.min(60, 28 + extra * 2),
    enemyPool: BIOME_DEFS[cycleBiome].enemyPool,
    boss,
    hpScale: 2.35 + extra * 0.28,
    speedScale: Math.min(1.85, 1.25 + extra * 0.03),
    quotaPulse: 7500 + extra * 800,
  };
}
