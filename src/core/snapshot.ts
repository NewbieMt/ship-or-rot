/**
 * Immutable HUD DTO snapshot builder for the zero-framework DOM overlay.
 * Pure projection of GameState — zero DOM/Canvas.
 */

import { DUO_ULT_MAX_CHARGE } from './constants';
import { getComboGraceDuration } from './combat';
import { getHeroDef } from './content/heroes';
import type { GameState, HeroId, HudHeroDto, HudSnapshot } from './types';

export function buildHudSnapshot(state: GameState): HudSnapshot {
  const heroIds: HeroId[] = state.megacaveUnlocked
    ? ['ponytail', 'caveman', 'megacave']
    : ['ponytail', 'caveman'];

  const heroes: HudHeroDto[] = heroIds.map((id) => {
    const h = state.heroes[id];
    const def = getHeroDef(id);
    const altMax = Math.max(0.1, def.altCooldown);
    const dashMax = Math.max(0.1, def.dashCooldown);
    return {
      id,
      hp: Math.round(h.hp),
      maxHp: Math.round(h.maxHp),
      energy: Math.round(h.energy),
      maxEnergy: Math.round(h.maxEnergy),
      active: h.active,
      altReadyPct: Math.round(Math.max(0, Math.min(1, 1 - h.altCooldown / altMax)) * 100),
      dashReadyPct: Math.round(Math.max(0, Math.min(1, 1 - h.dashCooldown / dashMax)) * 100),
      chargeReady: h.chargeReady,
      stillPct: Math.round(Math.max(0, Math.min(1, h.stillTimer / 0.8)) * 100),
    };
  });

  const maxGrace = Math.max(0.1, getComboGraceDuration(state));
  const reusePct = Math.min(
    99,
    Math.round(
      ((state.stats.projectilesReused + state.stats.projectilesSnipped) /
        Math.max(1, state.stats.projectilesFired + state.stats.projectilesSnipped)) *
        100,
    ),
  );
  const testsStatus: 'PASS' | 'WARN' | 'FAIL' =
    state.core.uptimePct >= 60 ? 'PASS' : state.core.uptimePct >= 30 ? 'WARN' : 'FAIL';

  const boss = state.boss
    ? {
        kind: state.boss.kind,
        nameKey: state.boss.nameKey,
        hp: Math.round(state.boss.hp),
        maxHp: Math.round(state.boss.maxHp),
        shieldHp: Math.round(state.boss.shieldHp),
        maxShieldHp: Math.round(state.boss.maxShieldHp),
        phase: state.boss.phase,
        maxPhases: state.boss.maxPhases,
        invulnerable: state.boss.invulnTimer > 0,
        fakeVictoryActive: Boolean(state.boss.fakeVictoryTriggered && state.boss.fakeVictoryTimer > 0),
        vulnToNativeDate: state.boss.vulnToNativeDate,
        flawCount: state.boss.flawCount,
      }
    : null;

  return {
    tick: state.tick,
    elapsedSec: state.elapsedSec,
    phase: state.phase,
    mode: state.mode,
    biome: state.biome,
    wave: state.wave,
    maxWaves: state.maxWaves,
    sprintNumber: state.sprintNumber,
    mutators: [...state.mutators],
    enemiesLeft: state.waveEnemiesRemaining,
    score: state.score,
    quotaBurned: Math.round(state.quotaBurned),
    quotaTarget: state.quotaTarget,
    quotaPct: Math.min(100, Math.round((state.quotaBurned / Math.max(1, state.quotaTarget)) * 100)),
    quotaOverload: state.quotaOverload,
    level: state.level,
    xp: Math.round(state.xp),
    xpToNext: state.xpToNext,
    ladderRung: state.ladderRung,
    combo: state.combo,
    comboRank: state.comboRank,
    comboTimerPct: state.combo > 0 ? Math.round(Math.max(0, Math.min(1, state.comboTimer / maxGrace)) * 100) : 0,
    warmCacheActive: state.warmCacheTimer > 0,
    reusePct,
    testsStatus,
    activeHeroId: state.activeHero,
    heroes,
    duoUltPct: Math.round((state.duoUltCharge / DUO_ULT_MAX_CHARGE) * 100),
    duoUltReady: state.duoUltCharge >= DUO_ULT_MAX_CHARGE && state.duoUltPhase === 0,
    duoUltActive: state.duoUltPhase !== 0,
    coreHp: Math.round(state.core.hp),
    coreMaxHp: Math.round(state.core.maxHp),
    coreUptimePct: Math.round(state.core.uptimePct * 10) / 10,
    sockets: state.core.sockets.map((s) => ({
      slot: s.slot,
      kind: s.kind,
      level: s.level,
      readyPct: s.active
        ? Math.round(Math.max(0, Math.min(1, 1 - s.cooldown / Math.max(0.1, s.maxCooldown))) * 100)
        : 0,
    })),
    drones: state.drones.map((d) => ({ kind: d.kind, level: d.level })),
    debtPending: Math.round(state.debt.pendingDamage),
    debtCount: state.debt.entries.length,
    debtNoTrigger: state.debt.noTriggerCount,
    boss,
    fakeVictoryActive: Boolean(boss?.fakeVictoryActive),
    ultracaveActive: state.ultracaveActive,
    pixelModeActive: state.pixelModeTimer > 0,
    pagerAlarmActive: state.pagerAlarmActive,
    voiceMode: state.voiceMode,
    activeBark: state.activeBark
      ? { hero: state.activeBark.hero, text: state.activeBark.text, key: state.activeBark.key }
      : null,
    draftCards: state.pendingDraftCards.map((c) => ({ ...c })),
    acquiredEvolutionCount: state.acquiredEvolutions.length,
    linesDeleted: state.stats.linesDeleted,
    enemiesKilled: state.stats.enemiesKilled,
    commitsEarned: state.commitsEarned,
    megacaveUnlocked: state.megacaveUnlocked,
    recentAchievementId:
      state.unlockedAchievementsThisRun.length > 0
        ? state.unlockedAchievementsThisRun[state.unlockedAchievementsThisRun.length - 1]
        : null,
  };
}
