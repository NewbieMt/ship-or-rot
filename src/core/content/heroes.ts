/**
 * Playable heroes (Ponytail, Caveman, unlockable Megacave), Megacave runes,
 * and Duo Ultimate metadata. Pure data & state factories — zero DOM/Canvas.
 */

import {
  CAVEMAN_MAX_HP,
  CAVEMAN_SPEED,
  DUO_ULT_BEAT_SEC,
  DUO_ULT_DURATION_SEC,
  DUO_ULT_SLAM_SEC,
  HERO_DEFAULT_RADIUS,
  MEGACAVE_MAX_HP,
  MEGACAVE_SPEED,
  PALETTE,
  PONYTAIL_MAX_HP,
  PONYTAIL_SPEED,
} from '../constants';
import type { ColorRole, HeroDef, HeroId, HeroState, MetaBonuses } from '../types';

export const HERO_ORDER: readonly HeroId[] = ['ponytail', 'caveman', 'megacave'];

export const HERO_DEFS: Record<HeroId, HeroDef> = {
  ponytail: {
    id: 'ponytail',
    nameKey: 'hero.ponytail.name',
    titleKey: 'hero.ponytail.title',
    maxHp: PONYTAIL_MAX_HP,
    speed: PONYTAIL_SPEED,
    radius: HERO_DEFAULT_RADIUS,
    attackRate: 3.1,
    baseDamage: 28,
    critChance: 0.24,
    critMult: 2.35,
    altCooldown: 4.5, // shortcut: debt ledger + Tree-Shake Snip blade
    dashCooldown: 1.05, // YAGNI dash decoy
    primaryColor: PALETTE.ponytailCyan,
    accentColor: PALETTE.ponytailEmerald,
  },
  caveman: {
    id: 'caveman',
    nameKey: 'hero.caveman.name',
    titleKey: 'hero.caveman.title',
    maxHp: CAVEMAN_MAX_HP,
    speed: CAVEMAN_SPEED,
    radius: HERO_DEFAULT_RADIUS + 3,
    attackRate: 2.05,
    baseDamage: 40,
    critChance: 0.14,
    critMult: 1.9,
    altCooldown: 4.0, // trim-2 amber filter cone
    dashCooldown: 1.35, // git push --force charge
    primaryColor: PALETTE.cavemanAmber,
    accentColor: PALETTE.cavemanOchre,
  },
  megacave: {
    id: 'megacave',
    nameKey: 'hero.megacave.name',
    titleKey: 'hero.megacave.title',
    maxHp: MEGACAVE_MAX_HP,
    speed: MEGACAVE_SPEED,
    radius: HERO_DEFAULT_RADIUS - 1,
    attackRate: 4.6,
    baseDamage: 24,
    critChance: 0.32,
    critMult: 2.15,
    altCooldown: 3.2, // Wenyan four-seal burst
    dashCooldown: 0.9, // Ink-step blink
    primaryColor: PALETTE.megacaveJade,
    accentColor: PALETTE.megacaveParchment,
    unlockRequirement: 'clear_standard_or_50k_score',
  },
};

export interface RuneSealDef {
  glyph: string;
  label: string;
  colorRole: ColorRole;
  damageMult: number;
  pierce: number;
  slowSec: number;
  vulnerableSec: number;
}

/**
 * Classical Chinese (文言文) single-character ink seals for Megacave.
 * Cycles故 (cause/crit) → 則 (rule/pierce) → 不 (negate/strip shield) → 非 (void/vuln).
 */
export const MEGACAVE_RUNES: readonly RuneSealDef[] = [
  {
    glyph: '故',
    label: 'cause',
    colorRole: 'megacave',
    damageMult: 1.35,
    pierce: 2,
    slowSec: 0,
    vulnerableSec: 0,
  },
  {
    glyph: '則',
    label: 'rule',
    colorRole: 'gold',
    damageMult: 1.05,
    pierce: 5,
    slowSec: 0,
    vulnerableSec: 0,
  },
  {
    glyph: '不',
    label: 'negate',
    colorRole: 'bug',
    damageMult: 1.25,
    pierce: 2,
    slowSec: 1.8,
    vulnerableSec: 0,
  },
  {
    glyph: '非',
    label: 'void',
    colorRole: 'question',
    damageMult: 1.45,
    pierce: 3,
    slowSec: 0.6,
    vulnerableSec: 2.6,
  },
];

export const DUO_ULT_DEF = {
  label: 'SHIP IT! / ZERO-BLOAT',
  statTag: '397 → 1',
  durationSec: DUO_ULT_DURATION_SEC,
  beatSec: DUO_ULT_BEAT_SEC,
  slamSec: DUO_ULT_SLAM_SEC,
  pullRadius: 460,
  slamRadius: 420,
  baseDamage: 290,
  bossDamage: 420,
  bulletClearRadius: 850,
} as const;

export function getHeroDef(id: HeroId): HeroDef {
  return HERO_DEFS[id];
}

export function createHeroState(
  id: HeroId,
  bonuses: MetaBonuses,
  active: boolean,
  spawnX: number,
  spawnY: number,
): HeroState {
  const def = HERO_DEFS[id];
  const maxHp = Math.round(def.maxHp * (1 + Math.max(0, bonuses.maxHpBonusPct) / 100));
  return {
    id,
    pos: { x: spawnX, y: spawnY },
    vel: { x: 0, y: 0 },
    facing: 0,
    radius: def.radius,
    hp: maxHp,
    maxHp,
    energy: id === 'ponytail' ? 60 : 50,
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
