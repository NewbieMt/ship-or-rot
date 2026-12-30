/**
 * 6-Rung Ladder of Simplicity, 24 distinct upgrade cards, 6 Duo Evolutions,
 * 4 Prod Core defense sockets (Blocks), and 3 Cavecrew drones.
 */

import { PALETTE } from '../constants';
import type { SeededRng } from '../rng';
import type {
  CavecrewDef,
  CavecrewKind,
  CoreModuleDef,
  CoreModuleKind,
  GameState,
  LadderRungDef,
  UpgradeCard,
} from '../types';

export const LADDER_RUNGS: readonly LadderRungDef[] = [
  {
    rung: 1,
    id: 'rung_1',
    nameKey: 'rung.1.name',
    descKey: 'rung.1.desc',
    shortLabel: 'NEED?',
  },
  {
    rung: 2,
    id: 'rung_2',
    nameKey: 'rung.2.name',
    descKey: 'rung.2.desc',
    shortLabel: 'REUSE',
  },
  {
    rung: 3,
    id: 'rung_3',
    nameKey: 'rung.3.name',
    descKey: 'rung.3.desc',
    shortLabel: 'STDLIB',
  },
  {
    rung: 4,
    id: 'rung_4',
    nameKey: 'rung.4.name',
    descKey: 'rung.4.desc',
    shortLabel: 'DEP',
  },
  {
    rung: 5,
    id: 'rung_5',
    nameKey: 'rung.5.name',
    descKey: 'rung.5.desc',
    shortLabel: '1-LINE',
  },
  {
    rung: 6,
    id: 'rung_6',
    nameKey: 'rung.6.name',
    descKey: 'rung.6.desc',
    shortLabel: 'MIN',
  },
];

export const CORE_MODULE_DEFS: Record<CoreModuleKind, CoreModuleDef> = {
  test_summary: {
    kind: 'test_summary',
    nameKey: 'core_mod.test_summary.name',
    descKey: 'core_mod.test_summary.desc',
    baseCooldown: 2.1,
    baseDamage: 48,
    range: 460,
    colorHex: PALETTE.ponytailEmerald,
  },
  wait_for: {
    kind: 'wait_for',
    nameKey: 'core_mod.wait_for.name',
    descKey: 'core_mod.wait_for.desc',
    baseCooldown: 5.2,
    baseDamage: 62,
    range: 340,
    colorHex: PALETTE.sigilQuestion,
  },
  json_peek: {
    kind: 'json_peek',
    nameKey: 'core_mod.json_peek.name',
    descKey: 'core_mod.json_peek.desc',
    baseCooldown: 3.0,
    baseDamage: 30,
    range: 520,
    colorHex: PALETTE.cavemanAmber,
  },
  first_error: {
    kind: 'first_error',
    nameKey: 'core_mod.first_error.name',
    descKey: 'core_mod.first_error.desc',
    baseCooldown: 1.85,
    baseDamage: 56,
    range: 500,
    colorHex: PALETTE.ponytailCyan,
  },
};

export const CAVECREW_DEFS: Record<CavecrewKind, CavecrewDef> = {
  investigator: {
    kind: 'investigator',
    nameKey: 'drone.investigator.name',
    descKey: 'drone.investigator.desc',
    orbitRadius: 72,
    baseCooldown: 2.4,
    colorHex: PALETTE.ponytailCyan,
  },
  builder: {
    kind: 'builder',
    nameKey: 'drone.builder.name',
    descKey: 'drone.builder.desc',
    orbitRadius: 92,
    baseCooldown: 1.5,
    colorHex: PALETTE.ponytailEmerald,
  },
  reviewer: {
    kind: 'reviewer',
    nameKey: 'drone.reviewer.name',
    descKey: 'drone.reviewer.desc',
    orbitRadius: 82,
    baseCooldown: 2.2,
    colorHex: PALETTE.sigilBug,
  },
};

export const ALL_UPGRADES: readonly UpgradeCard[] = [
  // --- 6-Rung Ladder Cards (1..6) ---
  {
    id: 'rung_1_need',
    kind: 'rung',
    titleKey: 'upg.rung_1_need.title',
    descKey: 'upg.rung_1_need.desc',
    icon: '①',
    rarity: 'rare',
    heroAffinity: 'ponytail',
    rungLevel: 1,
    maxLevel: 1,
    tag: 'LADDER 1',
    statSummary: '14% erase spawn',
  },
  {
    id: 'rung_2_reuse',
    kind: 'rung',
    titleKey: 'upg.rung_2_reuse.title',
    descKey: 'upg.rung_2_reuse.desc',
    icon: '②',
    rarity: 'rare',
    heroAffinity: 'ponytail',
    rungLevel: 2,
    maxLevel: 1,
    tag: 'LADDER 2',
    statSummary: '+2 ricochet reuse',
  },
  {
    id: 'rung_3_stdlib',
    kind: 'rung',
    titleKey: 'upg.rung_3_stdlib.title',
    descKey: 'upg.rung_3_stdlib.desc',
    icon: '③',
    rarity: 'rare',
    heroAffinity: 'ponytail',
    rungLevel: 3,
    maxLevel: 1,
    tag: 'LADDER 3',
    statSummary: 'Anti-split +18% atk spd',
  },
  {
    id: 'rung_4_dep',
    kind: 'rung',
    titleKey: 'upg.rung_4_dep.title',
    descKey: 'upg.rung_4_dep.desc',
    icon: '④',
    rarity: 'rare',
    heroAffinity: 'core',
    rungLevel: 4,
    maxLevel: 1,
    tag: 'LADDER 4',
    statSummary: 'Dep pickup → Core shield',
  },
  {
    id: 'rung_5_gold',
    kind: 'rung',
    titleKey: 'upg.rung_5_gold.title',
    descKey: 'upg.rung_5_gold.desc',
    icon: '⑤',
    rarity: 'mythic',
    heroAffinity: 'ponytail',
    rungLevel: 5,
    maxLevel: 1,
    tag: 'LADDER 5',
    statSummary: 'Gold 1-Liner armor pierce',
  },
  {
    id: 'rung_6_min',
    kind: 'rung',
    titleKey: 'upg.rung_6_min.title',
    descKey: 'upg.rung_6_min.desc',
    icon: '⑥',
    rarity: 'mythic',
    heroAffinity: 'duo',
    rungLevel: 6,
    maxLevel: 1,
    tag: 'LADDER 6',
    statSummary: 'Execute <20% HP',
  },

  // --- Ponytail Hero Upgrades ---
  {
    id: 'ponytail_sharp_liner',
    kind: 'hero',
    titleKey: 'upg.ponytail_sharp_liner.title',
    descKey: 'upg.ponytail_sharp_liner.desc',
    icon: '━',
    rarity: 'common',
    heroAffinity: 'ponytail',
    maxLevel: 5,
    statSummary: '+22% 1-Liner dmg',
  },
  {
    id: 'ponytail_glasses_glint',
    kind: 'hero',
    titleKey: 'upg.ponytail_glasses_glint.title',
    descKey: 'upg.ponytail_glasses_glint.desc',
    icon: '⚯',
    rarity: 'common',
    heroAffinity: 'ponytail',
    maxLevel: 4,
    statSummary: '+8% crit, +0.25x mult',
  },
  {
    id: 'ponytail_tree_shake',
    kind: 'hero',
    titleKey: 'upg.ponytail_tree_shake.title',
    descKey: 'upg.ponytail_tree_shake.desc',
    icon: '✂',
    rarity: 'rare',
    heroAffinity: 'ponytail',
    maxLevel: 3,
    statSummary: '-20% alt CD, snip +2',
  },
  {
    id: 'ponytail_yagni_decoy',
    kind: 'hero',
    titleKey: 'upg.ponytail_yagni_decoy.title',
    descKey: 'upg.ponytail_yagni_decoy.desc',
    icon: '⊘',
    rarity: 'rare',
    heroAffinity: 'ponytail',
    maxLevel: 3,
    statSummary: 'Bigger TODO decoy blast',
  },

  // --- Caveman Hero Upgrades ---
  {
    id: 'caveman_dense_rock',
    kind: 'hero',
    titleKey: 'upg.caveman_dense_rock.title',
    descKey: 'upg.caveman_dense_rock.desc',
    icon: '🪨',
    rarity: 'common',
    heroAffinity: 'caveman',
    maxLevel: 5,
    statSummary: '+24% Club dmg & cleave',
  },
  {
    id: 'caveman_trim2_lens',
    kind: 'hero',
    titleKey: 'upg.caveman_trim2_lens.title',
    descKey: 'upg.caveman_trim2_lens.desc',
    icon: '⊿',
    rarity: 'rare',
    heroAffinity: 'caveman',
    maxLevel: 3,
    statSummary: 'Wider trim-2 cone',
  },
  {
    id: 'caveman_force_push',
    kind: 'hero',
    titleKey: 'upg.caveman_force_push.title',
    descKey: 'upg.caveman_force_push.desc',
    icon: '⇄',
    rarity: 'common',
    heroAffinity: 'caveman',
    maxLevel: 3,
    statSummary: '+armor break & push',
  },
  {
    id: 'caveman_warm_cache',
    kind: 'stat',
    titleKey: 'upg.caveman_warm_cache.title',
    descKey: 'upg.caveman_warm_cache.desc',
    icon: '♨',
    rarity: 'common',
    heroAffinity: 'duo',
    maxLevel: 4,
    statSummary: '+2.5s combo grace',
  },

  // --- Core Defense Modules (Blocks) ---
  {
    id: 'mod_test_summary',
    kind: 'core_module',
    titleKey: 'upg.mod_test_summary.title',
    descKey: 'upg.mod_test_summary.desc',
    icon: '✓',
    rarity: 'rare',
    heroAffinity: 'core',
    coreModule: 'test_summary',
    maxLevel: 4,
    statSummary: 'Linter laser turret',
  },
  {
    id: 'mod_wait_for',
    kind: 'core_module',
    titleKey: 'upg.mod_wait_for.title',
    descKey: 'upg.mod_wait_for.desc',
    icon: '◎',
    rarity: 'rare',
    heroAffinity: 'core',
    coreModule: 'wait_for',
    maxLevel: 4,
    statSummary: 'Gravity cache bumper',
  },
  {
    id: 'mod_json_peek',
    kind: 'core_module',
    titleKey: 'upg.mod_json_peek.title',
    descKey: 'upg.mod_json_peek.desc',
    icon: '{ }',
    rarity: 'rare',
    heroAffinity: 'core',
    coreModule: 'json_peek',
    maxLevel: 4,
    statSummary: 'Armor peel & GC magnet',
  },
  {
    id: 'mod_first_error',
    kind: 'core_module',
    titleKey: 'upg.mod_first_error.title',
    descKey: 'upg.mod_first_error.desc',
    icon: '⚡',
    rarity: 'rare',
    heroAffinity: 'core',
    coreModule: 'first_error',
    maxLevel: 4,
    statSummary: 'CI/CD Tesla snipe',
  },

  // --- Cavecrew Drones ---
  {
    id: 'drone_investigator',
    kind: 'cavecrew',
    titleKey: 'upg.drone_investigator.title',
    descKey: 'upg.drone_investigator.desc',
    icon: '⌕',
    rarity: 'rare',
    heroAffinity: 'duo',
    cavecrewKind: 'investigator',
    maxLevel: 3,
    statSummary: 'Reveals phantoms & weakpoints',
  },
  {
    id: 'drone_builder',
    kind: 'cavecrew',
    titleKey: 'upg.drone_builder.title',
    descKey: 'upg.drone_builder.desc',
    icon: '⚒',
    rarity: 'rare',
    heroAffinity: 'core',
    cavecrewKind: 'builder',
    maxLevel: 3,
    statSummary: 'Shoots & repairs Core',
  },
  {
    id: 'drone_reviewer',
    kind: 'cavecrew',
    titleKey: 'upg.drone_reviewer.title',
    descKey: 'upg.drone_reviewer.desc',
    icon: '◆',
    rarity: 'rare',
    heroAffinity: 'duo',
    cavecrewKind: 'reviewer',
    maxLevel: 3,
    statSummary: 'Stamps 🔴🟡🔵❓ sigils',
  },

  // --- General / Lore Relics ---
  {
    id: 'relic_native_date',
    kind: 'stat',
    titleKey: 'upg.relic_native_date.title',
    descKey: 'upg.relic_native_date.desc',
    icon: '📅',
    rarity: 'mythic',
    heroAffinity: 'ponytail',
    maxLevel: 1,
    tag: 'NATIVE HTML5',
    statSummary: 'Spawns <input type="date">',
  },
  {
    id: 'stat_coffee_iv',
    kind: 'stat',
    titleKey: 'upg.stat_coffee_iv.title',
    descKey: 'upg.stat_coffee_iv.desc',
    icon: '☕',
    rarity: 'common',
    heroAffinity: 'duo',
    maxLevel: 5,
    statSummary: '+25 HP, heal +35%',
  },
  {
    id: 'stat_shortcut_ledger',
    kind: 'stat',
    titleKey: 'upg.stat_shortcut_ledger.title',
    descKey: 'upg.stat_shortcut_ledger.desc',
    icon: '§',
    rarity: 'common',
    heroAffinity: 'ponytail',
    maxLevel: 3,
    statSummary: '+2 debt slots, +1.5s fuse',
  },
  {
    id: 'stat_ultracave_pulse',
    kind: 'stat',
    titleKey: 'upg.stat_ultracave_pulse.title',
    descKey: 'upg.stat_ultracave_pulse.desc',
    icon: '!',
    rarity: 'rare',
    heroAffinity: 'caveman',
    maxLevel: 3,
    statSummary: '+25% Ult charge gain',
  },
];

export const ALL_EVOLUTIONS: readonly UpgradeCard[] = [
  {
    id: 'evo_zero_bloat_rail',
    kind: 'evolution',
    titleKey: 'evo.evo_zero_bloat_rail.title',
    descKey: 'evo.evo_zero_bloat_rail.desc',
    icon: '═',
    rarity: 'duo',
    heroAffinity: 'duo',
    maxLevel: 1,
    prereqs: ['ponytail_sharp_liner', 'caveman_dense_rock'],
    tag: 'DUO EVO',
    statSummary: 'LINTED shatter +55% radius',
  },
  {
    id: 'evo_lint_shatter_nova',
    kind: 'evolution',
    titleKey: 'evo.evo_lint_shatter_nova.title',
    descKey: 'evo.evo_lint_shatter_nova.desc',
    icon: '✦',
    rarity: 'duo',
    heroAffinity: 'duo',
    maxLevel: 1,
    prereqs: ['ponytail_glasses_glint', 'caveman_trim2_lens'],
    tag: 'DUO EVO',
    statSummary: 'trim-2 marks enemies LINTED',
  },
  {
    id: 'evo_ci_bonfire',
    kind: 'evolution',
    titleKey: 'evo.evo_ci_bonfire.title',
    descKey: 'evo.evo_ci_bonfire.desc',
    icon: '🔥',
    rarity: 'duo',
    heroAffinity: 'core',
    maxLevel: 1,
    prereqs: ['mod_test_summary', 'mod_first_error'],
    tag: 'DUO EVO',
    statSummary: 'Core turrets fire 2x on pass',
  },
  {
    id: 'evo_review_swarm',
    kind: 'evolution',
    titleKey: 'evo.evo_review_swarm.title',
    descKey: 'evo.evo_review_swarm.desc',
    icon: '◈',
    rarity: 'duo',
    heroAffinity: 'duo',
    maxLevel: 1,
    prereqs: ['drone_investigator', 'drone_reviewer'],
    tag: 'DUO EVO',
    statSummary: 'Reviewer stamps chain callers',
  },
  {
    id: 'evo_native_purge',
    kind: 'evolution',
    titleKey: 'evo.evo_native_purge.title',
    descKey: 'evo.evo_native_purge.desc',
    icon: '◈',
    rarity: 'duo',
    heroAffinity: 'ponytail',
    maxLevel: 1,
    prereqs: ['rung_3_stdlib', 'ponytail_tree_shake'],
    tag: 'DUO EVO',
    statSummary: 'Snip fires native counter-beam',
  },
  {
    id: 'evo_force_push_ledger',
    kind: 'evolution',
    titleKey: 'evo.evo_force_push_ledger.title',
    descKey: 'evo.evo_force_push_ledger.desc',
    icon: '⚡',
    rarity: 'duo',
    heroAffinity: 'duo',
    maxLevel: 1,
    prereqs: ['caveman_force_push', 'stat_shortcut_ledger'],
    tag: 'DUO EVO',
    statSummary: 'Dash resolves debt & slams',
  },
];

const UPGRADE_MAP = new Map<string, UpgradeCard>();
for (const card of ALL_UPGRADES) UPGRADE_MAP.set(card.id, card);
for (const evo of ALL_EVOLUTIONS) UPGRADE_MAP.set(evo.id, evo);

export function getUpgradeById(id: string): UpgradeCard | undefined {
  return UPGRADE_MAP.get(id);
}

/**
 * Deterministically roll up to `count` eligible upgrade cards.
 * - Guarantees unlocked Duo Evolutions appear with high priority once prereqs are met.
 * - Offers the next sequential 6-Rung Ladder step early so players climb smoothly.
 * - Respects `maxLevel`.
 */
export function rollDraftCards(state: GameState, rng: SeededRng, count = 3): UpgradeCard[] {
  const eligibleEvos: UpgradeCard[] = [];
  for (const evo of ALL_EVOLUTIONS) {
    if (state.acquiredEvolutions.includes(evo.id)) continue;
    const reqsMet = (evo.prereqs ?? []).every((id) => (state.acquiredUpgrades[id] ?? 0) >= 1);
    if (reqsMet) eligibleEvos.push(evo);
  }

  const nextRung = state.ladderRung + 1;
  const nextRungCard =
    nextRung >= 1 && nextRung <= 6
      ? ALL_UPGRADES.find((c) => c.kind === 'rung' && c.rungLevel === nextRung)
      : undefined;

  const pool: UpgradeCard[] = [];
  for (const card of ALL_UPGRADES) {
    if (card.kind === 'rung') continue;
    const lvl = state.acquiredUpgrades[card.id] ?? 0;
    if (lvl >= card.maxLevel) continue;
    pool.push(card);
  }

  const picks: UpgradeCard[] = [];
  const pickedIds = new Set<string>();

  const pushCard = (card: UpgradeCard) => {
    if (pickedIds.has(card.id)) return;
    pickedIds.add(card.id);
    const currentLevel = state.acquiredUpgrades[card.id] ?? 0;
    picks.push({ ...card, currentLevel });
  };

  if (eligibleEvos.length > 0 && picks.length < count) {
    pushCard(rng.pick(eligibleEvos));
  }

  if (nextRungCard && picks.length < count && (state.draftsCompleted % 2 === 0 || rng.chance(0.55))) {
    pushCard(nextRungCard);
  }

  // Weighted random draw from remaining pool (rare/mythic slightly lower weight early).
  let guard = 0;
  while (picks.length < count && pool.length > 0 && guard < 60) {
    guard++;
    const idx = rng.int(0, pool.length - 1);
    const candidate = pool[idx];
    if (pickedIds.has(candidate.id)) continue;
    if (candidate.rarity === 'mythic' && state.wave < 2 && rng.chance(0.5)) continue;
    pushCard(candidate);
  }

  // Fallback if everything maxed: offer Coffee IV clones so draft is never empty.
  const fallback = ALL_UPGRADES.find((c) => c.id === 'stat_coffee_iv')!;
  if (picks.length < count) {
    picks.push({ ...fallback, currentLevel: state.acquiredUpgrades[fallback.id] ?? 0 });
  }
  let extraIdx = 0;
  while (picks.length < count) {
    const extra = ALL_UPGRADES[extraIdx % ALL_UPGRADES.length];
    extraIdx++;
    if (!pickedIds.has(extra.id) || extraIdx > ALL_UPGRADES.length) {
      pickedIds.add(extra.id);
      picks.push({ ...extra, currentLevel: state.acquiredUpgrades[extra.id] ?? 0 });
    }
  }

  return picks;
}
