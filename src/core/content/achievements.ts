/**
 * All 15 lore-backed achievements matching DietrichGebert/ponytail & JuliusBrussee/caveman.
 * Pure evaluators — zero DOM/Canvas.
 */

import { STARS_ACHIEVEMENT_SCORE } from '../constants';
import type { AchievementDef, GameState, MetaSave } from '../types';

export const ACHIEVEMENT_DEFS: readonly AchievementDef[] = [
  {
    id: 'code_never_wrote',
    nameKey: 'ach.code_never_wrote.name',
    descKey: 'ach.code_never_wrote.desc',
    icon: '⊘',
    commitReward: 25,
  },
  {
    id: '63_to_20',
    nameKey: 'ach.63_to_20.name',
    descKey: 'ach.63_to_20.desc',
    icon: '🗜',
    commitReward: 20,
  },
  {
    id: 'one_line_works',
    nameKey: 'ach.one_line_works.name',
    descKey: 'ach.one_line_works.desc',
    icon: '━',
    commitReward: 30,
  },
  {
    id: 'zero_dependencies',
    nameKey: 'ach.zero_dependencies.name',
    descKey: 'ach.zero_dependencies.desc',
    icon: '0',
    commitReward: 35,
  },
  {
    id: '3am_survivor',
    nameKey: 'ach.3am_survivor.name',
    descKey: 'ach.3am_survivor.desc',
    icon: '⏰',
    commitReward: 30,
  },
  {
    id: 'not_negligent',
    nameKey: 'ach.not_negligent.name',
    descKey: 'ach.not_negligent.desc',
    icon: '🛡',
    commitReward: 20,
  },
  {
    id: 'clean_ledger',
    nameKey: 'ach.clean_ledger.name',
    descKey: 'ach.clean_ledger.desc',
    icon: '§',
    commitReward: 22,
  },
  {
    id: 'no_me_think',
    nameKey: 'ach.no_me_think.name',
    descKey: 'ach.no_me_think.desc',
    icon: '🪨',
    commitReward: 28,
  },
  {
    id: 'fail_closed_control',
    nameKey: 'ach.fail_closed_control.name',
    descKey: 'ach.fail_closed_control.desc',
    icon: '🔒',
    commitReward: 25,
  },
  {
    id: 'read_every_caller',
    nameKey: 'ach.read_every_caller.name',
    descKey: 'ach.read_every_caller.desc',
    icon: '◈',
    commitReward: 24,
  },
  {
    id: '351k_stars',
    nameKey: 'ach.351k_stars.name',
    descKey: 'ach.351k_stars.desc',
    icon: '★',
    commitReward: 60,
  },
  {
    id: 'no_way_works',
    nameKey: 'ach.no_way_works.name',
    descKey: 'ach.no_way_works.desc',
    icon: '✦',
    commitReward: 32,
  },
  {
    id: 'scott_logic_right',
    nameKey: 'ach.scott_logic_right.name',
    descKey: 'ach.scott_logic_right.desc',
    icon: '?',
    commitReward: 22,
  },
  {
    id: 'html5_input_date',
    nameKey: 'ach.html5_input_date.name',
    descKey: 'ach.html5_input_date.desc',
    icon: '📅',
    commitReward: 40,
    secret: true,
  },
  {
    id: 'quota_incinerated',
    nameKey: 'ach.quota_incinerated.name',
    descKey: 'ach.quota_incinerated.desc',
    icon: '🔥',
    commitReward: 45,
  },
];

const ACH_MAP = new Map<string, AchievementDef>();
for (const def of ACHIEVEMENT_DEFS) ACH_MAP.set(def.id, def);

export function getAchievementDef(id: string): AchievementDef | undefined {
  return ACH_MAP.get(id);
}

export function checkAchievementUnlocked(id: string, state: GameState, save: MetaSave): boolean {
  if (state.unlockedAchievementsThisRun.includes(id)) return true;
  const s = state.stats;
  switch (id) {
    case 'code_never_wrote':
      return s.waveClearedNoProjectile;
    case '63_to_20':
      return s.waveCompressedHpRatio >= 0.65;
    case 'one_line_works':
      // Solely awarded by combat.ts when a charged Ponytail One-Liner kills a boss (line 126 handles run unlocks).
      return false;
    case 'zero_dependencies':
      return state.phase === 'victory' && s.depRelicsPicked === 0;
    case '3am_survivor':
      return s.pagerSurvivedSec >= 60;
    case 'not_negligent':
      return s.boundaryBlocks >= 10;
    case 'clean_ledger':
      return s.debtResolved >= 5 && s.debtRotTriggered === 0;
    case 'no_me_think':
      return (
        state.phase === 'victory' &&
        (state.voiceMode === 'caveman' || state.voiceMode === 'ultracave') &&
        !s.comboDropped
      );
    case 'fail_closed_control':
      return s.mimicsDefeated >= 1 && s.mimicsTouched === 0;
    case 'read_every_caller':
      return s.maxReviewChainKills >= 5;
    case '351k_stars':
      return state.score >= STARS_ACHIEVEMENT_SCORE || save.bestScore >= STARS_ACHIEVEMENT_SCORE;
    case 'no_way_works':
      return s.maxUltKills >= 15;
    case 'scott_logic_right':
      return state.wave >= 2 && s.abilitiesUsedThisStage === 0;
    case 'html5_input_date':
      return s.nativeDateOneShot;
    case 'quota_incinerated':
      return s.quotaOverloadSurvived || (state.quotaOverload && state.phase === 'victory');
    default:
      return false;
  }
}
