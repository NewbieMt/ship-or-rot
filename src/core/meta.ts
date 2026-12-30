/**
 * Meta-progression: Commits currency, 10-node Refactor Lab tree,
 * top-10 local leaderboard, daily bests, Megacave unlock, 15 achievements,
 * RunSummary builder, and /ponytail-gain ASCII arcade bar scoreboard.
 *
 * ZERO DOM/localStorage/Math.random()/Date.now()!
 */

import { DEFAULT_SETTINGS, MAX_LEADERBOARD_ENTRIES, SAVE_VERSION } from './constants';
import { ACHIEVEMENT_DEFS, checkAchievementUnlocked, getAchievementDef } from './content/achievements';
import { fnv1aHash, hashGameState } from './rng';
import type {
  GameMode,
  GameState,
  LabNodeDef,
  Lang,
  LeaderboardEntry,
  MetaBonuses,
  MetaSave,
  ReplayData,
  RunSummary,
  VoiceMode,
} from './types';

export const LAB_NODES: readonly LabNodeDef[] = [
  {
    id: 'sharp_eyes',
    nameKey: 'lab.sharp_eyes.name',
    descKey: 'lab.sharp_eyes.desc',
    maxLevel: 4,
    baseCost: 15,
    costStep: 12,
    bonusPerLevelLabel: '+4% crit',
  },
  {
    id: 'iron_hoodie',
    nameKey: 'lab.iron_hoodie.name',
    descKey: 'lab.iron_hoodie.desc',
    maxLevel: 5,
    baseCost: 15,
    costStep: 12,
    bonusPerLevelLabel: '+10% HP',
  },
  {
    id: 'terse_strike',
    nameKey: 'lab.terse_strike.name',
    descKey: 'lab.terse_strike.desc',
    maxLevel: 5,
    baseCost: 20,
    costStep: 14,
    bonusPerLevelLabel: '+8% DMG',
  },
  {
    id: 'core_redundancy',
    nameKey: 'lab.core_redundancy.name',
    descKey: 'lab.core_redundancy.desc',
    maxLevel: 4,
    baseCost: 18,
    costStep: 14,
    bonusPerLevelLabel: '+12% Core HP',
  },
  {
    id: 'fast_git',
    nameKey: 'lab.fast_git.name',
    descKey: 'lab.fast_git.desc',
    maxLevel: 3,
    baseCost: 16,
    costStep: 14,
    bonusPerLevelLabel: '+6% SPD',
  },
  {
    id: 'warm_cache_meta',
    nameKey: 'lab.warm_cache_meta.name',
    descKey: 'lab.warm_cache_meta.desc',
    maxLevel: 4,
    baseCost: 18,
    costStep: 12,
    bonusPerLevelLabel: '+10% XP',
  },
  {
    id: 'debt_budget',
    nameKey: 'lab.debt_budget.name',
    descKey: 'lab.debt_budget.desc',
    maxLevel: 3,
    baseCost: 24,
    costStep: 18,
    requires: 'iron_hoodie',
    bonusPerLevelLabel: '+1 debt slot',
  },
  {
    id: 'start_linter',
    nameKey: 'lab.start_linter.name',
    descKey: 'lab.start_linter.desc',
    maxLevel: 1,
    baseCost: 40,
    costStep: 0,
    requires: 'core_redundancy',
    bonusPerLevelLabel: 'Start: test-summary',
  },
  {
    id: 'start_scout',
    nameKey: 'lab.start_scout.name',
    descKey: 'lab.start_scout.desc',
    maxLevel: 1,
    baseCost: 45,
    costStep: 0,
    requires: 'sharp_eyes',
    bonusPerLevelLabel: 'Start: Investigator',
  },
  {
    id: 'commit_interest',
    nameKey: 'lab.commit_interest.name',
    descKey: 'lab.commit_interest.desc',
    maxLevel: 3,
    baseCost: 30,
    costStep: 20,
    requires: 'terse_strike',
    bonusPerLevelLabel: '+12% Commits',
  },
];

const DEFAULT_UNLOCKED_MODES: GameMode[] = [
  'standard',
  'quota_burn',
  'ponytail_ultra',
  'ultracave_blitz',
  'boss_rush',
  'endless',
  'daily',
  'custom',
];

export function createDefaultMetaSave(): MetaSave {
  return {
    version: SAVE_VERSION,
    commits: 0,
    totalCommitsEarned: 0,
    labLevels: {},
    achievements: [],
    leaderboard: [],
    dailyBest: {},
    unlockedModes: [...DEFAULT_UNLOCKED_MODES],
    megacaveUnlocked: false,
    settings: {
      lang: DEFAULT_SETTINGS.lang,
      voiceMode: DEFAULT_SETTINGS.voiceMode,
      render: { ...DEFAULT_SETTINGS.render },
      audio: { ...DEFAULT_SETTINGS.audio },
      input: { ...DEFAULT_SETTINGS.input },
    },
    lastReplay: null,
    totalRuns: 0,
    totalWins: 0,
    totalKills: 0,
    bestScore: 0,
  };
}

export function getLabNodeCost(node: LabNodeDef, currentLevel: number): number {
  return node.baseCost + currentLevel * node.costStep;
}

export function computeMetaBonuses(save: MetaSave): MetaBonuses {
  const lv = (id: string) => Math.max(0, Math.floor(save.labLevels[id] ?? 0));
  return {
    maxHpBonusPct: lv('iron_hoodie') * 10,
    damageBonusPct: lv('terse_strike') * 8,
    coreHpBonusPct: lv('core_redundancy') * 12,
    moveSpeedPct: lv('fast_git') * 6,
    xpGainPct: lv('warm_cache_meta') * 10,
    critChanceBonus: lv('sharp_eyes') * 0.04,
    ultChargeBonusPct: lv('warm_cache_meta') * 5,
    startSocket: lv('start_linter') >= 1 ? 'test_summary' : null,
    startDrone: lv('start_scout') >= 1 ? 'investigator' : null,
    debtCapacityBonus: lv('debt_budget'),
    commitGainPct: lv('commit_interest') * 12,
    startRung: lv('commit_interest') >= 3 ? 1 : 0,
  };
}

export function computeMetaHash(bonuses: MetaBonuses): string {
  return fnv1aHash(
    [
      bonuses.maxHpBonusPct,
      bonuses.damageBonusPct,
      bonuses.coreHpBonusPct,
      bonuses.moveSpeedPct,
      bonuses.xpGainPct,
      Math.round(bonuses.critChanceBonus * 1000),
      bonuses.ultChargeBonusPct,
      bonuses.startSocket ?? '-',
      bonuses.startDrone ?? '-',
      bonuses.debtCapacityBonus,
      bonuses.commitGainPct,
      bonuses.startRung,
    ].join('|'),
  );
}

export function purchaseLabNode(save: MetaSave, nodeId: string): { ok: boolean; save: MetaSave } {
  const node = LAB_NODES.find((n) => n.id === nodeId);
  if (!node) return { ok: false, save };
  const current = Math.max(0, Math.floor(save.labLevels[nodeId] ?? 0));
  if (current >= node.maxLevel) return { ok: false, save };
  if (node.requires && (save.labLevels[node.requires] ?? 0) < 1) {
    return { ok: false, save };
  }
  const cost = getLabNodeCost(node, current);
  if (save.commits < cost) return { ok: false, save };

  const next: MetaSave = {
    ...save,
    commits: save.commits - cost,
    labLevels: { ...save.labLevels, [nodeId]: current + 1 },
  };
  return { ok: true, save: next };
}

export function evaluateAchievements(state: GameState, save: MetaSave): string[] {
  const newlyUnlocked: string[] = [];
  for (const def of ACHIEVEMENT_DEFS) {
    if (save.achievements.includes(def.id)) continue;
    if (checkAchievementUnlocked(def.id, state, save)) {
      newlyUnlocked.push(def.id);
    }
  }
  return newlyUnlocked;
}

export function buildRunSummary(
  state: GameState,
  victory: boolean,
  playedAtUtc: string,
  replay?: ReplayData,
): RunSummary {
  const reusePct = Math.min(
    99,
    Math.round(
      ((state.stats.projectilesReused + state.stats.projectilesSnipped) /
        Math.max(1, state.stats.projectilesFired + state.stats.projectilesSnipped)) *
        100,
    ),
  );
  const baseCommits = Math.max(
    4,
    state.commitsEarned +
      Math.floor(state.score / 2500) +
      (victory ? 25 : 0) +
      state.stats.bossesKilled * 12,
  );
  const boostedCommits = Math.round(baseCommits * (1 + state.metaBonuses.commitGainPct / 100));

  return {
    victory,
    mode: state.mode,
    seed: state.seed,
    dateKey: state.dateKey,
    finalTick: state.tick,
    elapsedSec: Math.round(state.elapsedSec * 10) / 10,
    score: state.score,
    wave: state.wave,
    sprintNumber: state.sprintNumber,
    maxCombo: state.maxCombo,
    comboRank: state.comboRank,
    quotaBurned: Math.round(state.quotaBurned),
    quotaTarget: state.quotaTarget,
    commitsEarned: boostedCommits,
    enemiesKilled: state.stats.enemiesKilled,
    enemiesErased: state.stats.enemiesErased,
    enemiesCompressed: state.stats.enemiesCompressed,
    bossesKilled: state.stats.bossesKilled,
    linesDeleted: state.stats.linesDeleted,
    bloatDeletedPct: Math.min(100, Math.max(0, state.stats.bloatDeletedPct)),
    reusePct,
    coreUptimePct: Math.round(state.core.uptimePct * 10) / 10,
    debtResolved: state.stats.debtResolved,
    debtRotTriggered: state.stats.debtRotTriggered,
    achievementsUnlocked: [...state.unlockedAchievementsThisRun],
    finalHash: hashGameState(state),
    voiceMode: state.voiceMode,
    heroEnd: state.activeHero,
    playedAtUtc,
    replay,
  };
}

export function recordRunResult(save: MetaSave, summary: RunSummary): MetaSave {
  const newAch = summary.achievementsUnlocked.filter((id) => !save.achievements.includes(id));
  let achCommitBonus = 0;
  for (const id of newAch) {
    achCommitBonus += getAchievementDef(id)?.commitReward ?? 0;
  }

  const totalCommitsGained = Math.max(0, summary.commitsEarned + achCommitBonus);
  const entry: LeaderboardEntry = {
    id: `${summary.playedAtUtc}-${summary.finalHash}`,
    score: summary.score,
    wave: summary.wave,
    mode: summary.mode,
    seed: summary.seed,
    dateKey: summary.dateKey,
    victory: summary.victory,
    linesDeleted: summary.linesDeleted,
    finalHash: summary.finalHash,
    playedAtUtc: summary.playedAtUtc,
    voiceMode: summary.voiceMode,
    heroEnd: summary.heroEnd,
  };

  const leaderboard = [...save.leaderboard, entry]
    .sort((a, b) => b.score - a.score || b.wave - a.wave)
    .slice(0, MAX_LEADERBOARD_ENTRIES);

  const dailyBest = { ...save.dailyBest };
  if (summary.dateKey) {
    const prev = dailyBest[summary.dateKey];
    if (!prev || summary.score > prev.score) {
      dailyBest[summary.dateKey] = {
        score: summary.score,
        hash: summary.finalHash,
        wave: summary.wave,
        victory: summary.victory,
      };
    }
  }

  const megacaveUnlocked =
    save.megacaveUnlocked ||
    (summary.victory && summary.mode === 'standard') ||
    summary.score >= 50_000;

  return {
    ...save,
    commits: save.commits + totalCommitsGained,
    totalCommitsEarned: save.totalCommitsEarned + totalCommitsGained,
    achievements: [...save.achievements, ...newAch],
    leaderboard,
    dailyBest,
    megacaveUnlocked,
    lastReplay: summary.replay ?? save.lastReplay,
    totalRuns: save.totalRuns + 1,
    totalWins: save.totalWins + (summary.victory ? 1 : 0),
    totalKills: save.totalKills + summary.enemiesKilled,
    bestScore: Math.max(save.bestScore, summary.score),
  };
}

function asciiBar(pct: number, width = 10): string {
  const clamped = Math.max(0, Math.min(100, Math.round(pct)));
  const filled = Math.round((clamped / 100) * width);
  return '█'.repeat(filled) + '·'.repeat(Math.max(0, width - filled));
}

/**
 * Literal /ponytail-gain styled ASCII bar scoreboard.
 * Explicitly framed as in-game arcade stats (honoring Ponytail's honesty rule!).
 */
export function formatAsciiGainReport(
  summary: RunSummary,
  lang: Lang = 'en',
  voice: VoiceMode = 'caveman',
): string {
  const quotaPct = Math.min(100, Math.round((summary.quotaBurned / Math.max(1, summary.quotaTarget)) * 100));
  const bloatLeft = Math.max(0, 100 - summary.bloatDeletedPct);
  const header =
    lang === 'vi'
      ? `SHIP OR ROT · /ponytail-gain (thống kê arcade · ${voice})`
      : `SHIP OR ROT · /ponytail-gain (in-game arcade stats · ${voice})`;
  const lines = [
    header,
    '─────────────────────────────────────────────',
    `${lang === 'vi' ? 'Bloat đã xóa   ' : 'Bloat Deleted  '} ${asciiBar(summary.bloatDeletedPct)}  ${String(summary.bloatDeletedPct).padStart(3)}%`,
    `${lang === 'vi' ? 'Bloat còn lại  ' : 'Bloat Left     '} ${asciiBar(bloatLeft)}  ${String(bloatLeft).padStart(3)}%`,
    `${lang === 'vi' ? 'Quota đã đốt   ' : 'Quota Burned   '} ${asciiBar(quotaPct)}  ${String(quotaPct).padStart(3)}%`,
    `${lang === 'vi' ? 'Tái dùng đạn   ' : 'Shot Reuse     '} ${asciiBar(summary.reusePct)}  ${String(summary.reusePct).padStart(3)}%`,
    `${lang === 'vi' ? 'Uptime Core    ' : 'Core Uptime    '} ${asciiBar(summary.coreUptimePct)}  ${String(Math.round(summary.coreUptimePct)).padStart(3)}%`,
    '─────────────────────────────────────────────',
    `Score: ${summary.score.toLocaleString()}   Rank: ${summary.comboRank}   Commits: +${summary.commitsEarned}`,
    `Kills: ${summary.enemiesKilled}  Erased: ${summary.enemiesErased}  Compressed: ${summary.enemiesCompressed}  Bosses: ${summary.bossesKilled}`,
    `Lines Deleted: ${summary.linesDeleted}   Hash: ${summary.finalHash}`,
  ];
  return lines.join('\n');
}
