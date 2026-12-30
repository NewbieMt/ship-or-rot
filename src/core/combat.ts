/**
 * Pure deterministic combat engine:
 * - O(n) SpatialHash grid
 * - Bounded entity/projectile/pickup/hazard/beam/decal pools
 * - Damage/crit/armor/shield/vulnerability/execute pipeline
 * - LINTED -> SHATTER chain blasts
 * - Caveman compression (40-65%) & armor break & trim-2 fluff filtering
 * - Ponytail One-Liner charge crit, shortcut: debt ledger, YAGNI decoy, Tree-Shake Snip
 * - Megacave classical rune seals (故/則/不/非)
 * - Tag-Swap & Tag-Assist finishers & Duo Ultimate (SHIP IT! / ZERO-BLOAT)
 * - All 9 enemy AIs + all 4 multi-phase boss choreographies
 * - Core sockets (Blocks) & Cavecrew drones
 *
 * ZERO DOM, Canvas, Audio, Math.random(), or Date.now().
 */

import {
  ARENA_HALF_H,
  ARENA_HALF_W,
  ARENA_WALL_MARGIN,
  BASE_XP_TO_NEXT,
  COMBO_DECAY_SEC,
  COMBO_RANK_MULTIPLIERS,
  COMPRESSION_MAX_RATIO,
  COMPRESSION_MIN_RATIO,
  CORE_RADIUS,
  DEBT_DEFAULT_SEC,
  DUO_ULT_MAX_CHARGE,
  EXECUTE_RUNG6_THRESHOLD,
  HERO_DASH_DURATION,
  HERO_DASH_IFRAMES,
  HERO_DASH_SPEED_MULT,
  HERO_HITBOX_MIN_DIST_FROM_CORE,
  HERO_SWAP_COOLDOWN,
  HERO_SWAP_IFRAMES,
  LINTED_DURATION_SEC,
  MAX_BEAMS,
  MAX_DEBT_ENTRIES,
  MAX_DECALS,
  MAX_DRONES,
  MAX_ENEMIES,
  MAX_HAZARDS,
  MAX_PICKUPS,
  MAX_PROJECTILES,
  PAGER_ALARM_CORE_PCT,
  PAGER_ALARM_HERO_PCT,
  SPATIAL_CELL_SIZE,
  WARM_CACHE_BONUS_SEC,
  XP_SCALE_PER_LEVEL,
  getComboRank,
} from './constants';
import { getBark } from './content/barks';
import { getModeDef, getWaveSchedule } from './content/biomes';
import { BOSS_DEFS, ENEMY_DEFS, HYDRA_HEAD_LABELS } from './content/enemies';
import { DUO_ULT_DEF, HERO_DEFS, MEGACAVE_RUNES } from './content/heroes';
import { CAVECREW_DEFS, CORE_MODULE_DEFS, rollDraftCards } from './content/upgrades';
import type { SeededRng } from './rng';
import type {
  BarkKey,
  BeamStyle,
  BossHead,
  BossKind,
  BossSegment,
  BossState,
  ColorRole,
  CoreModuleKind,
  DecalKind,
  Enemy,
  EnemyKind,
  GameEvent,
  GameState,
  HazardKind,
  HeroId,
  HeroState,
  Pickup,
  PickupKind,
  Projectile,
  ProjectileKind,
  ProjectileOwner,
  SeveritySigil,
  UpgradeCard,
  Vec2,
} from './types';

// ---------------------------------------------------------------------------
// Math & Bounds Utilities
// ---------------------------------------------------------------------------

export function clamp(v: number, lo: number, hi: number): number {
  if (!Number.isFinite(v)) return lo;
  return v < lo ? lo : v > hi ? hi : v;
}

export function safeNum(v: number, fallback = 0): number {
  return Number.isFinite(v) ? v : fallback;
}

export function distSq(a: Vec2, b: Vec2): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return dx * dx + dy * dy;
}

export function dist(a: Vec2, b: Vec2): number {
  return Math.sqrt(distSq(a, b));
}

export function normalize(x: number, y: number): Vec2 {
  const len = Math.sqrt(x * x + y * y);
  if (len <= 1e-6 || !Number.isFinite(len)) return { x: 1, y: 0 };
  return { x: x / len, y: y / len };
}

export function clampToArena(pos: Vec2, radius = 0): Vec2 {
  const pad = Math.max(0, radius) + ARENA_WALL_MARGIN * 0.5;
  pos.x = clamp(pos.x, -ARENA_HALF_W + pad, ARENA_HALF_W - pad);
  pos.y = clamp(pos.y, -ARENA_HALF_H + pad, ARENA_HALF_H - pad);
  return pos;
}

export function keepOutsideCore(pos: Vec2, minRadius: number): void {
  const d = Math.sqrt(pos.x * pos.x + pos.y * pos.y);
  if (d < minRadius) {
    if (d < 0.001) {
      pos.x = minRadius;
      pos.y = 0;
    } else {
      const s = minRadius / d;
      pos.x *= s;
      pos.y *= s;
    }
  }
}

export function allocEntityId(state: GameState): number {
  const id = state.nextEntityId;
  state.nextEntityId = id + 1;
  return id;
}

// ---------------------------------------------------------------------------
// O(n) Spatial Hash Grid
// ---------------------------------------------------------------------------

export class SpatialHash<T extends { id: number; pos: Vec2; radius: number }> {
  private readonly cellSize: number;
  private readonly buckets = new Map<number, T[]>();

  constructor(cellSize = SPATIAL_CELL_SIZE) {
    this.cellSize = cellSize;
  }

  private key(cx: number, cy: number): number {
    // Pack signed integer grid coords into a safe 32-bit key (arena cells are well within +-16).
    return ((cx + 512) << 11) | (cy + 512);
  }

  clear(): void {
    this.buckets.clear();
  }

  insert(item: T): void {
    const r = Math.max(0, item.radius);
    const minX = Math.floor((item.pos.x - r) / this.cellSize);
    const maxX = Math.floor((item.pos.x + r) / this.cellSize);
    const minY = Math.floor((item.pos.y - r) / this.cellSize);
    const maxY = Math.floor((item.pos.y + r) / this.cellSize);
    for (let cy = minY; cy <= maxY; cy++) {
      for (let cx = minX; cx <= maxX; cx++) {
        const k = this.key(cx, cy);
        let list = this.buckets.get(k);
        if (!list) {
          list = [];
          this.buckets.set(k, list);
        }
        list.push(item);
      }
    }
  }

  queryRadius(pos: Vec2, radius: number): T[] {
    const minX = Math.floor((pos.x - radius) / this.cellSize);
    const maxX = Math.floor((pos.x + radius) / this.cellSize);
    const minY = Math.floor((pos.y - radius) / this.cellSize);
    const maxY = Math.floor((pos.y + radius) / this.cellSize);
    const seen = new Set<number>();
    const out: T[] = [];
    for (let cy = minY; cy <= maxY; cy++) {
      for (let cx = minX; cx <= maxX; cx++) {
        const list = this.buckets.get(this.key(cx, cy));
        if (!list) continue;
        for (const item of list) {
          if (seen.has(item.id)) continue;
          seen.add(item.id);
          out.push(item);
        }
      }
    }
    return out;
  }
}

// shortcut: single module-level SpatialHash cache avoids per-tick GC; switch to per-state pool if parallel simulations run concurrently
const enemyGrid = new SpatialHash<Enemy>(SPATIAL_CELL_SIZE);

export function rebuildEnemyGrid(state: GameState): SpatialHash<Enemy> {
  enemyGrid.clear();
  for (const e of state.enemies) {
    enemyGrid.insert(e);
  }
  return enemyGrid;
}

// ---------------------------------------------------------------------------
// Barks, Score, Combo, XP & Quota
// ---------------------------------------------------------------------------

export function emitBark(
  state: GameState,
  key: BarkKey,
  hero: HeroId,
  events: GameEvent[],
  variantIdx = 0,
  force = false,
): void {
  if (!force && state.activeBark && state.activeBark.timer > 0.6 && state.activeBark.key === key) {
    return;
  }
  const text = getBark(key, hero, state.lang, state.voiceMode, variantIdx);
  const maxTimer = 3.2;
  state.activeBark = { key, hero, text, timer: maxTimer, maxTimer, variantIdx };
  events.push({ type: 'BARK', barkKey: key, hero, text });
}

export function addScore(state: GameState, baseAmount: number, quotaFuel = baseAmount): void {
  const mult = COMBO_RANK_MULTIPLIERS[state.comboRank] ?? 1;
  const gained = Math.max(0, Math.round(baseAmount * mult));
  state.score += gained;
  state.quotaBurned = Math.min(state.quotaTarget * 2, state.quotaBurned + Math.max(0, quotaFuel * mult));
  if (state.quotaBurned >= state.quotaTarget && !state.quotaOverload) {
    state.quotaOverload = true;
    state.core.bonfireHeat = 100;
  }
}

export function getComboGraceDuration(state: GameState): number {
  const warmLvl = state.acquiredUpgrades['caveman_warm_cache'] ?? 0;
  const warmExtra = state.warmCacheTimer > 0 ? WARM_CACHE_BONUS_SEC : 0;
  const bustMult = state.mutators.includes('cache_bust') ? 0.6 : 1.0;
  return (COMBO_DECAY_SEC + warmLvl * 2.5 + warmExtra) * bustMult;
}

export function incrementCombo(state: GameState, amount = 1): void {
  state.combo += amount;
  if (state.combo > state.maxCombo) state.maxCombo = state.combo;
  state.comboRank = getComboRank(state.combo);
  state.comboTimer = getComboGraceDuration(state);
}

export function updateCombo(state: GameState, dt: number, events: GameEvent[]): void {
  if (state.warmCacheTimer > 0) {
    state.warmCacheTimer = Math.max(0, state.warmCacheTimer - dt);
  }
  if (state.combo <= 0) return;
  if (state.warmCacheTimer > 0) {
    // Warm Cache holds the combo steady between waves!
    return;
  }
  state.comboTimer -= dt;
  if (state.comboTimer <= 0) {
    state.combo = 0;
    state.comboTimer = 0;
    state.comboRank = 'D';
    state.stats.comboDropped = true;
    emitBark(state, 'combo_drop', state.activeHero, events);
  }
}

export function grantDuoUltCharge(state: GameState, amount: number): void {
  if (state.duoUltPhase !== 0) return;
  const pulseLvl = state.acquiredUpgrades['stat_ultracave_pulse'] ?? 0;
  const metaPct = state.metaBonuses.ultChargeBonusPct;
  const mult = 1 + pulseLvl * 0.25 + metaPct / 100;
  state.duoUltCharge = clamp(state.duoUltCharge + amount * mult, 0, DUO_ULT_MAX_CHARGE);
}

export function grantXp(state: GameState, amount: number, rng: SeededRng, events: GameEvent[]): void {
  const mult = 1 + state.metaBonuses.xpGainPct / 100;
  state.xp += Math.max(0, amount * mult);
  while (state.xp >= state.xpToNext) {
    state.xp -= state.xpToNext;
    state.level += 1;
    state.xpToNext = Math.round(BASE_XP_TO_NEXT * Math.pow(XP_SCALE_PER_LEVEL, state.level - 1));
    const h = state.heroes[state.activeHero];
    events.push({ type: 'LEVEL_UP', level: state.level, pos: { ...h.pos } });
    emitBark(state, 'level_up', state.activeHero, events, state.level);

    // Pause into 3-card Draft during normal play (attract mode auto-picks silently later).
    const cards = rollDraftCards(state, rng, 3);
    state.pendingDraftCards = cards;
    if (state.mode === 'attract') {
      applyUpgradeCard(state, cards[0], rng, events);
      state.pendingDraftCards = [];
    } else if (state.phase === 'playing') {
      state.phase = 'draft';
      events.push({ type: 'DRAFT_OPEN', cards });
      break;
    }
  }
}

// ---------------------------------------------------------------------------
// Bounded Pool Spawners
// ---------------------------------------------------------------------------

export function spawnBeam(
  state: GameState,
  start: Vec2,
  end: Vec2,
  style: BeamStyle,
  colorRole: ColorRole,
  width: number,
  maxLife = 0.16,
  events?: GameEvent[],
): void {
  if (state.beams.length >= MAX_BEAMS) {
    state.beams.shift();
  }
  state.beams.push({
    id: allocEntityId(state),
    start: { x: start.x, y: start.y },
    end: { x: end.x, y: end.y },
    width,
    colorRole,
    life: maxLife,
    maxLife,
    style,
  });
  events?.push({ type: 'BEAM', start: { ...start }, end: { ...end }, style, colorRole, width });
}

export function spawnDecal(
  state: GameState,
  pos: Vec2,
  kind: DecalKind,
  scale = 1,
  angle = 0,
  text?: string,
  maxLife = 8.0,
): void {
  if (state.decals.length >= MAX_DECALS) {
    state.decals.shift();
  }
  state.decals.push({
    id: allocEntityId(state),
    pos: { x: pos.x, y: pos.y },
    angle,
    scale,
    kind,
    text,
    life: maxLife,
    maxLife,
    seed: state.nextEntityId * 2654435761,
  });
}

export interface ProjectileOpts {
  owner: ProjectileOwner;
  heroSource?: HeroId;
  kind: ProjectileKind;
  pos: Vec2;
  vel: Vec2;
  radius: number;
  width?: number;
  damage: number;
  life: number;
  pierce?: number;
  bounceCount?: number;
  colorRole: ColorRole;
  isLinter?: boolean;
  isStdlib?: boolean;
  isCompression?: boolean;
  isRune?: boolean;
  isPayloadOrb?: boolean;
  isFluff?: boolean;
  isNativeDate?: boolean;
  isExitCondition?: boolean;
  homingTargetId?: number | null;
  sigil?: SeveritySigil;
  glyph?: string;
}

export function spawnProjectile(state: GameState, opts: ProjectileOpts): Projectile | null {
  if (state.projectiles.length >= MAX_PROJECTILES) {
    // Prefer dropping oldest enemy fluff bullet instead of blocking player shots.
    if (opts.owner === 'player' || opts.owner === 'core' || opts.owner === 'drone') {
      const evictIdx = state.projectiles.findIndex((p) => p.owner === 'enemy' || p.isFluff);
      if (evictIdx >= 0) {
        state.projectiles.splice(evictIdx, 1);
      } else {
        return null;
      }
    } else {
      return null;
    }
  }
  const angle = Math.atan2(opts.vel.y, opts.vel.x);
  const proj: Projectile = {
    id: allocEntityId(state),
    owner: opts.owner,
    heroSource: opts.heroSource,
    kind: opts.kind,
    pos: { x: opts.pos.x, y: opts.pos.y },
    vel: { x: opts.vel.x, y: opts.vel.y },
    radius: opts.radius,
    width: opts.width ?? opts.radius * 2,
    angle,
    damage: opts.damage,
    life: opts.life,
    maxLife: opts.life,
    pierce: opts.pierce ?? 0,
    piercedIds: [],
    bounceCount: opts.bounceCount ?? 0,
    colorRole: opts.colorRole,
    isLinter: opts.isLinter ?? false,
    isStdlib: opts.isStdlib ?? false,
    isCompression: opts.isCompression ?? false,
    isRune: opts.isRune ?? false,
    isPayloadOrb: opts.isPayloadOrb ?? false,
    isFluff: opts.isFluff ?? false,
    isNativeDate: opts.isNativeDate ?? false,
    isExitCondition: opts.isExitCondition ?? false,
    homingTargetId: opts.homingTargetId ?? null,
    sigil: opts.sigil ?? 'none',
    glyph: opts.glyph,
    animPhase: 0,
    createdAtTick: state.tick,
  };
  state.projectiles.push(proj);
  return proj;
}

export function spawnPickup(
  state: GameState,
  kind: PickupKind,
  pos: Vec2,
  value: number,
  options?: { isMimic?: boolean; fakeLabel?: string; life?: number },
): Pickup | null {
  if (state.pickups.length >= MAX_PICKUPS) {
    const oldestXp = state.pickups.findIndex((k) => k.kind === 'xp_rock');
    if (oldestXp >= 0) {
      state.pickups.splice(oldestXp, 1);
    } else {
      return null;
    }
  }
  const p: Pickup = {
    id: allocEntityId(state),
    kind,
    pos: clampToArena({ x: pos.x, y: pos.y }, 14),
    vel: { x: 0, y: 0 },
    radius: kind === 'native_date' || kind === 'exit_orb' ? 18 : 12,
    value,
    life: options?.life ?? 18,
    maxLife: options?.life ?? 18,
    isMimic: options?.isMimic ?? false,
    isNativeDate: kind === 'native_date',
    magnetized: false,
    fakeLabel: options?.fakeLabel,
    bobPhase: (state.nextEntityId % 17) * 0.4,
    triggered: false,
  };
  state.pickups.push(p);
  return p;
}

export function spawnHazard(
  state: GameState,
  opts: {
    kind: HazardKind;
    owner: ProjectileOwner;
    pos: Vec2;
    endPos?: Vec2;
    radius: number;
    innerRadius?: number;
    angle?: number;
    width?: number;
    damage: number;
    life: number;
    warmUpTimer?: number;
    tickInterval?: number;
    colorRole: ColorRole;
    linkedId?: number;
  },
): void {
  if (state.hazards.length >= MAX_HAZARDS) {
    state.hazards.shift();
  }
  state.hazards.push({
    id: allocEntityId(state),
    kind: opts.kind,
    owner: opts.owner,
    pos: { x: opts.pos.x, y: opts.pos.y },
    endPos: opts.endPos ? { ...opts.endPos } : undefined,
    radius: opts.radius,
    innerRadius: opts.innerRadius,
    angle: opts.angle,
    width: opts.width,
    damage: opts.damage,
    life: opts.life,
    maxLife: opts.life,
    warmUpTimer: opts.warmUpTimer ?? 0,
    active: (opts.warmUpTimer ?? 0) <= 0,
    tickInterval: opts.tickInterval ?? 0.35,
    tickAccum: 0,
    colorRole: opts.colorRole,
    linkedId: opts.linkedId,
  });
}

export function spawnEnemy(
  state: GameState,
  kind: EnemyKind,
  pos: Vec2,
  rng: SeededRng,
  events: GameEvent[],
  options?: { splitCount?: number; elite?: boolean; force?: boolean; rootNodeId?: number | null },
): Enemy | null {
  if (state.enemies.length >= MAX_ENEMIES) return null;

  // Rung 1: Does It Need To Exist? -> chance to outright erase spawn!
  if (!options?.force && state.flags.hasEraseSpawn && kind !== 'hallucination_mimic' && rng.chance(0.14)) {
    state.stats.enemiesErased += 1;
    state.stats.linesDeleted += 18;
    addScore(state, 90, 120);
    spawnDecal(state, pos, 'minus', 0.9, 0, '-18');
    events.push({ type: 'ERASE_SPAWN', pos: { ...pos }, enemyKind: kind });
    if (rng.chance(0.35)) emitBark(state, 'erase_spawn', 'ponytail', events);
    return null;
  }

  const def = ENEMY_DEFS[kind];
  const modeDef = getModeDef(state.mode);
  const sched = getWaveSchedule(state.wave, state.mode);
  const eliteMult = options?.elite ? 1.65 : 1;
  const armorMut = state.mutators.includes('fail_closed_review') ? 1.25 : 1;
  const splitScale = options?.splitCount ? Math.max(0.45, 1 - options.splitCount * 0.25) : 1;
  const maxHp = Math.max(
    14,
    Math.round(def.baseHp * sched.hpScale * modeDef.enemyHpMult * eliteMult * splitScale),
  );
  const radius = Math.max(10, Math.round(def.radius * splitScale * (options?.elite ? 1.15 : 1)));

  const enemy: Enemy = {
    id: allocEntityId(state),
    kind,
    pos: clampToArena({ x: pos.x, y: pos.y }, radius),
    vel: { x: 0, y: 0 },
    radius,
    baseRadius: radius,
    hp: maxHp,
    maxHp,
    baseMaxHp: maxHp,
    armor: Math.round(def.armor * armorMut * splitScale),
    maxArmor: Math.round(def.armor * armorMut * splitScale),
    shieldHp: Math.round(def.shieldHp * sched.hpScale * splitScale),
    maxShieldHp: Math.round(def.shieldHp * sched.hpScale * splitScale),
    speed: def.speed * sched.speedScale * modeDef.enemySpeedMult * (options?.splitCount ? 1.12 : 1),
    damage: Math.round(def.damage * (options?.elite ? 1.25 : 1)),
    scale: splitScale * (options?.elite ? 1.15 : 1),
    compressedFactor: 0,
    lintedTimer: 0,
    sigil: 'none',
    sigilTimer: 0,
    revealed: kind !== 'dead_code_phantom',
    stealthPhase: rng.range(0, Math.PI * 2),
    phaseTimer: rng.range(1.2, 2.8),
    attackCooldown: rng.range(0.5, 1.4),
    shootCooldown: rng.range(1.0, 2.4),
    telegraphTimer: 0,
    telegraphMax: 0,
    telegraphAngle: 0,
    telegraphTarget: null,
    telegraphKind: null,
    slowTimer: 0,
    stunTimer: 0,
    vulnerableTimer: 0,
    tauntTimer: 0,
    rootNodeId: options?.rootNodeId ?? null,
    linkedIds: [],
    isPriorityFixFirst: Boolean(options?.elite),
    isDecoy: false,
    attachedTo: 'none',
    splitCount: options?.splitCount ?? 0,
    hitFlash: 0,
    facing: 0,
    animPhase: rng.range(0, Math.PI * 2),
    xpValue: Math.max(4, Math.round(def.xpValue * splitScale)),
    scoreValue: Math.round(def.scoreValue * eliteMult * splitScale),
    elite: Boolean(options?.elite),
    spawnedAtTick: state.tick,
  };

  state.enemies.push(enemy);
  state.enemyWaveInitialHp += maxHp;
  spawnDecal(state, enemy.pos, 'plus', 0.65, 0, '+');

  // Hallucination Mimic also drops a disguised bait pickup!
  if (kind === 'hallucination_mimic') {
    spawnPickup(
      state,
      'warm_cache',
      { x: enemy.pos.x + rng.range(-38, 38), y: enemy.pos.y + rng.range(-38, 38) },
      1,
      { isMimic: true, fakeLabel: '99.9% saved!', life: 14 },
    );
  }

  return enemy;
}

export function spawnBoss(state: GameState, kind: BossKind, rng: SeededRng, events: GameEvent[]): BossState {
  const def = BOSS_DEFS[kind];
  const modeDef = getModeDef(state.mode);
  const scale = state.mode === 'boss_rush' ? 1.0 : Math.max(1.0, 0.85 + state.wave * 0.08);
  const maxHp = Math.round(def.baseHp * scale * modeDef.enemyHpMult);
  const pos: Vec2 = { x: 0, y: -280 };

  const heads: BossHead[] = [];
  const segments: BossSegment[] = [];
  let rootNodeId: number | null = null;

  if (kind === 'bloat_hydra') {
    rootNodeId = allocEntityId(state);
    segments.push({
      id: rootNodeId,
      pos: { x: pos.x, y: pos.y + 38 },
      angle: Math.PI / 2,
      radius: 26,
      isRootNode: true,
      hp: Math.round(maxHp * 0.45),
      maxHp: Math.round(maxHp * 0.45),
      hitFlash: 0,
    });
    for (let i = 0; i < 4; i++) {
      const ang = -Math.PI * 0.8 + (i / 3) * Math.PI * 0.6;
      heads.push({
        id: allocEntityId(state),
        label: HYDRA_HEAD_LABELS[i % HYDRA_HEAD_LABELS.length],
        pos: { x: pos.x + Math.cos(ang) * 78, y: pos.y + Math.sin(ang) * 52 + 24 },
        angle: ang,
        hp: Math.round(maxHp * 0.16),
        maxHp: Math.round(maxHp * 0.16),
        alive: true,
        attackCooldown: 1.5 + i * 0.45,
        hitFlash: 0,
        cauterized: false,
      });
    }
  } else if (kind === 'spaghetti_leviathan') {
    for (let i = 0; i < 7; i++) {
      const segId = allocEntityId(state);
      const isRoot = i === 3;
      if (isRoot) rootNodeId = segId;
      segments.push({
        id: segId,
        pos: { x: pos.x + i * 38 - 114, y: pos.y - Math.sin(i * 0.7) * 32 },
        angle: 0,
        radius: isRoot ? 26 : 20,
        isRootNode: isRoot,
        hp: Math.round(maxHp * (isRoot ? 0.35 : 0.18)),
        maxHp: Math.round(maxHp * (isRoot ? 0.35 : 0.18)),
        hitFlash: 0,
      });
    }
  }

  const boss: BossState = {
    id: allocEntityId(state),
    kind,
    nameKey: def.nameKey,
    pos,
    vel: { x: 0, y: 0 },
    radius: def.radius,
    hp: maxHp,
    maxHp,
    shieldHp: kind === 'infinite_loop_singularity' ? Math.round(maxHp * 0.18) : 0,
    maxShieldHp: kind === 'infinite_loop_singularity' ? Math.round(maxHp * 0.18) : 0,
    phase: 1,
    maxPhases: 3,
    invulnTimer: 0.6,
    phaseTransitionTimer: 0,
    fakeVictoryTriggered: false,
    fakeVictoryTimer: 0,
    rootNodeId,
    heads,
    segments,
    vulnToNativeDate: def.vulnToNativeDate,
    attackTimer: 1.2,
    attackIndex: 0,
    telegraphTimer: 0,
    telegraphMax: 0,
    telegraphAngle: 0,
    telegraphPos: null,
    vortexStrength: kind === 'infinite_loop_singularity' ? 95 : 0,
    loopCount: 0,
    alarmTimer: 0,
    flawCount: kind === 'bloat_hydra' ? 6 : kind === 'calendar_335' ? 10 : 8,
    lintedTimer: 0,
    sigil: 'none',
    compressedFactor: 0,
    hitFlash: 0,
    facing: Math.PI / 2,
    active: true,
    defeated: false,
    animPhase: 0,
  };

  state.boss = boss;
  if (!state.flags.bossesSeen.includes(kind)) {
    state.flags.bossesSeen.push(kind);
  }
  if (kind === 'calendar_335') {
    state.flags.calendarSpawned = true;
    // Guarantee an HTML5 <input type="date"> pickup enters the arena for authentic counterplay!
    spawnPickup(state, 'native_date', { x: rng.range(-220, 220), y: 200 }, 1, { life: 28 });
  }
  if (kind === 'infinite_loop_singularity') {
    state.pagerAlarmActive = true;
    state.flags.pagerAlarmTriggered = true;
    events.push({ type: 'PAGER_ALARM', active: true, intensity: 0.85 });
    emitBark(state, 'pager_alarm', state.activeHero, events);
  }
  events.push({ type: 'BOSS_SPAWN', bossKind: kind, pos: { ...pos }, isSecret: Boolean(def.isSecret) });
  return boss;
}

// ---------------------------------------------------------------------------
// Core Mechanics: LINTED -> SHATTER, Compression, Review Chain, Debt Ledger
// ---------------------------------------------------------------------------

export function applyCompression(
  state: GameState,
  enemy: Enemy,
  requestedRatio: number,
  events: GameEvent[],
): void {
  const ratio = clamp(requestedRatio, COMPRESSION_MIN_RATIO, COMPRESSION_MAX_RATIO);
  if (enemy.compressedFactor >= ratio) return;
  const oldHp = enemy.hp;
  const oldMax = enemy.maxHp;
  const extraDelta = ratio - enemy.compressedFactor;
  enemy.compressedFactor = ratio;
  enemy.scale = Math.max(0.45, 1 - ratio * 0.55);
  enemy.radius = Math.max(10, Math.round(enemy.baseRadius * enemy.scale));
  const shrinkMult = Math.max(0.35, 1 - extraDelta * 0.68);
  enemy.maxHp = Math.max(10, Math.round(oldMax * shrinkMult));
  enemy.hp = Math.max(1, Math.min(enemy.maxHp, Math.round(oldHp * shrinkMult)));
  enemy.armor = Math.max(0, Math.floor(enemy.armor * 0.45));
  state.stats.enemiesCompressed += 1;
  const savedHp = Math.max(0, oldHp - enemy.hp);
  state.enemyWaveCompressedHp += savedHp;
  if (state.enemyWaveInitialHp > 0) {
    state.stats.waveCompressedHpRatio = Math.min(
      1,
      state.enemyWaveCompressedHp / state.enemyWaveInitialHp,
    );
  }
  events.push({ type: 'COMPRESS', pos: { ...enemy.pos }, targetId: enemy.id, ratio });
  spawnDecal(state, enemy.pos, 'crack', 0.85, 0, '63→20');
}

export function triggerShatterChain(
  state: GameState,
  origin: Vec2,
  radius: number,
  baseDmg: number,
  rng: SeededRng,
  events: GameEvent[],
): number {
  const evoBonus = state.acquiredEvolutions.includes('evo_zero_bloat_rail') ? 1.55 : 1.0;
  const evoDmg = state.acquiredEvolutions.includes('evo_zero_bloat_rail') ? 1.4 : 1.0;
  const effRadius = radius * evoBonus;
  const rSq = effRadius * effRadius;
  let chainCount = 0;

  const queue: Vec2[] = [{ x: origin.x, y: origin.y }];
  const triggeredIds = new Set<number>();

  while (queue.length > 0 && chainCount < 16) {
    const center = queue.shift()!;
    for (const target of [...state.enemies]) {
      if (target.hp <= 0 || triggeredIds.has(target.id)) continue;
      if (distSq(center, target.pos) > rSq) continue;
      if (target.lintedTimer > 0) {
        target.lintedTimer = 0;
        triggeredIds.add(target.id);
        chainCount++;
        queue.push({ x: target.pos.x, y: target.pos.y });
      }
      applyDamageToEnemy(
        state,
        target,
        baseDmg * evoDmg,
        {
          owner: 'player',
          heroSource: 'caveman',
          colorRole: 'caveman',
          isCompression: true,
          ignoreArmor: false,
          fromShatter: true,
        },
        rng,
        events,
      );
    }
  }

  state.stats.shattersTriggered += 1;
  events.push({ type: 'SHATTER', pos: { ...origin }, radius: effRadius, chainCount, damage: baseDmg * evoDmg });
  events.push({ type: 'SHAKE', intensity: Math.min(11, 5 + chainCount * 1.1), duration: 0.16 });
  if (chainCount >= 2) {
    emitBark(state, 'shatter', state.activeHero, events, chainCount);
  }
  return chainCount;
}

export function applyReviewChain(
  state: GameState,
  rootEnemy: Enemy,
  rng: SeededRng,
  events: GameEvent[],
): number {
  const linkedPositions: Vec2[] = [];
  let killed = 0;
  for (const e of [...state.enemies]) {
    if (e.id === rootEnemy.id || e.hp <= 0) continue;
    const isLinked =
      e.rootNodeId === rootEnemy.id ||
      rootEnemy.linkedIds.includes(e.id) ||
      distSq(e.pos, rootEnemy.pos) <= 185 * 185;
    if (!isLinked) continue;
    linkedPositions.push({ ...e.pos });
    spawnBeam(state, rootEnemy.pos, e.pos, 'review_link', 'bug', 3, 0.25, events);
    const dead = applyDamageToEnemy(
      state,
      e,
      Math.max(70, rootEnemy.baseMaxHp * 0.85),
      { owner: 'drone', heroSource: 'ponytail', colorRole: 'bug', ignoreArmor: true, fromShatter: true },
      rng,
      events,
    );
    if (dead) killed++;
  }
  if (killed > state.stats.maxReviewChainKills) {
    state.stats.maxReviewChainKills = killed;
  }
  if (linkedPositions.length > 0) {
    events.push({ type: 'REVIEW_CHAIN', rootPos: { ...rootEnemy.pos }, linkedPositions, killedCount: killed });
    if (killed >= 3) emitBark(state, 'review_chain', 'ponytail', events);
  }
  return killed;
}

export function resolveDebtLedger(
  state: GameState,
  count: number,
  pos: Vec2,
  events: GameEvent[],
): number {
  let resolved = 0;
  for (const entry of state.debt.entries) {
    if (resolved >= count) break;
    if (entry.resolved || entry.noTrigger) continue;
    entry.resolved = true;
    state.debt.resolvedCount += 1;
    state.stats.debtResolved += 1;
    state.debt.pendingDamage = Math.max(0, state.debt.pendingDamage - entry.amount);
    events.push({ type: 'DEBT_RESOLVE', pos: { ...pos }, amount: entry.amount, id: entry.id });
    resolved++;
  }
  state.debt.entries = state.debt.entries.filter((e) => !e.resolved);
  if (resolved > 0) {
    addScore(state, resolved * 180, resolved * 240);
    emitBark(state, 'debt_resolved', 'ponytail', events);
  }
  return resolved;
}

export function updateDebtLedger(
  state: GameState,
  dt: number,
  rng: SeededRng,
  events: GameEvent[],
): void {
  const rotFast = state.mutators.includes('no_trigger_debt') ? 1.45 : 1.0;
  let pending = 0;
  const keep: typeof state.debt.entries = [];

  for (const entry of state.debt.entries) {
    if (entry.resolved) continue;
    entry.remainingSec -= dt * rotFast;
    if (entry.remainingSec <= 0) {
      const targetHero = state.heroes[state.activeHero];
      // Defer rot while non-playing or during Duo Ult so stats match actual HP lost.
      if (state.phase !== 'playing' || state.duoUltPhase !== 0 || !targetHero.alive) {
        entry.remainingSec = 0.01;
        pending += entry.amount;
        keep.push(entry);
        continue;
      }
      entry.noTrigger = true;
      state.debt.noTriggerCount += 1;
      state.stats.debtRotTriggered += 1;
      const rotDmg = Math.max(4, Math.round(entry.amount * 1.15));
      // Bypass invulnTimer so simultaneous expiries deal cumulative honest damage.
      const dealt = applyDamageToHero(state, targetHero, rotDmg, entry.pos, rng, events, true, true);
      state.debt.rotDamageTaken += dealt;
      events.push({ type: 'DEBT_ROT', pos: { ...entry.pos }, amount: dealt, id: entry.id });
      emitBark(state, 'debt_rot', 'ponytail', events);
      continue;
    }
    pending += entry.amount;
    keep.push(entry);
  }

  state.debt.entries = keep;
  state.debt.pendingDamage = pending;
}

// ---------------------------------------------------------------------------
// Damage Pipelines
// ---------------------------------------------------------------------------

export interface DamageOpts {
  owner: ProjectileOwner;
  heroSource?: HeroId;
  colorRole: ColorRole;
  crit?: boolean;
  ignoreArmor?: boolean;
  ignoreInvuln?: boolean;
  isLinter?: boolean;
  isStdlib?: boolean;
  isCompression?: boolean;
  isNativeDate?: boolean;
  isOneLinerCharged?: boolean;
  isExitCondition?: boolean;
  fromShatter?: boolean;
  knockback?: Vec2;
}

function handleEnemyDeath(
  state: GameState,
  enemy: Enemy,
  opts: DamageOpts,
  rng: SeededRng,
  events: GameEvent[],
): void {
  const idx = state.enemies.indexOf(enemy);
  if (idx >= 0) state.enemies.splice(idx, 1);

  state.stats.enemiesKilled += 1;
  state.stats.linesDeleted += Math.round(enemy.baseMaxHp * 0.45);
  state.stats.bloatDeletedPct = Math.min(99, Math.round((state.stats.enemiesKilled / Math.max(1, state.stats.enemiesKilled + state.enemies.length)) * 100));
  state.recentKillTick = state.tick;

  incrementCombo(state, 1);
  grantDuoUltCharge(state, enemy.elite ? 5.5 : 2.6);
  addScore(state, enemy.scoreValue, enemy.scoreValue * 1.5);
  spawnDecal(state, enemy.pos, 'minus', enemy.compressedFactor > 0 ? 0.7 : 1.0, rng.range(-0.3, 0.3), `-${Math.round(enemy.baseMaxHp * 0.35)}`);
  events.push({
    type: 'KILL',
    pos: { ...enemy.pos },
    enemyKind: enemy.kind,
    combo: state.combo,
    score: enemy.scoreValue,
    oneLiner: opts.isOneLinerCharged,
    compressed: enemy.compressedFactor >= COMPRESSION_MIN_RATIO,
  });

  if (enemy.kind === 'hallucination_mimic') {
    state.stats.mimicsDefeated += 1;
  }

  // Review chain reaction on bug-stamped enemies, or any reviewed sigil with evo_review_swarm.
  if (
    !opts.fromShatter &&
    (enemy.sigil === 'bug' ||
      (enemy.sigil !== 'none' && state.acquiredEvolutions.includes('evo_review_swarm')))
  ) {
    applyReviewChain(state, enemy, rng, events);
  }

  // Dependency Slime splits into 3 smaller slimes unless killed by Stdlib or compressed!
  if (
    enemy.kind === 'dependency_slime' &&
    enemy.splitCount === 0 &&
    !opts.isStdlib &&
    !state.flags.hasStdlibPassive &&
    enemy.compressedFactor < COMPRESSION_MIN_RATIO
  ) {
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + rng.range(-0.2, 0.2);
      spawnEnemy(
        state,
        'dependency_slime',
        { x: enemy.pos.x + Math.cos(a) * 26, y: enemy.pos.y + Math.sin(a) * 26 },
        rng,
        events,
        { splitCount: 1, force: true, rootNodeId: enemy.id },
      );
    }
  }

  // Resolve 1 shortcut: debt entry on elite or combo milestone
  if (state.debt.entries.length > 0 && (enemy.elite || opts.isOneLinerCharged || state.combo % 5 === 0)) {
    resolveDebtLedger(state, 1, enemy.pos, events);
  }

  // Drops
  spawnPickup(state, 'xp_rock', enemy.pos, enemy.xpValue);
  if (enemy.compressedFactor >= COMPRESSION_MIN_RATIO && rng.chance(0.28)) {
    spawnPickup(state, 'warm_cache', { x: enemy.pos.x + 12, y: enemy.pos.y }, 1);
  } else if (rng.chance(enemy.elite ? 0.35 : 0.08)) {
    spawnPickup(state, 'hp_coffee', { x: enemy.pos.x - 10, y: enemy.pos.y }, 24);
  }
  if (getModeDef(state.mode).allowDepPickups && !state.mutators.includes('no_deps_ironman') && rng.chance(0.035)) {
    spawnPickup(state, 'dep_relic', { x: enemy.pos.x, y: enemy.pos.y + 12 }, 1);
  }
  if (rng.chance(0.015)) {
    spawnPickup(state, 'pixel_mode', { x: enemy.pos.x, y: enemy.pos.y - 12 }, 1);
  }
}

export function applyDamageToEnemy(
  state: GameState,
  enemy: Enemy,
  rawDmg: number,
  opts: DamageOpts,
  rng: SeededRng,
  events: GameEvent[],
): boolean {
  if (enemy.hp <= 0 || !Number.isFinite(rawDmg) || rawDmg <= 0) return false;

  // Dead-Code Phantom stealth mitigates glancing hits if not revealed.
  if (enemy.kind === 'dead_code_phantom' && !enemy.revealed && !opts.isLinter && !opts.ignoreArmor) {
    rawDmg *= 0.25;
  }

  let dmg = rawDmg * getModeDef(state.mode).playerDamageMult;
  dmg *= 1 + state.metaBonuses.damageBonusPct / 100;

  if (enemy.vulnerableTimer > 0 || enemy.sigil === 'bug') dmg *= 2.0;
  if (enemy.kind === 'dead_code_phantom' && enemy.revealed && opts.crit) dmg *= 1.5;

  // Gold One-Liner (Rung 5) ignores armor.
  const ignoreArmor = Boolean(opts.ignoreArmor || state.flags.hasGoldOneLiner);
  let isArmor = false;
  let isShield = false;

  // Caveman compression peels armor directly.
  if (opts.isCompression && enemy.armor > 0) {
    const pushLvl = state.acquiredUpgrades['caveman_force_push'] ?? 0;
    enemy.armor = Math.max(0, enemy.armor - (8 + pushLvl * 6));
  }

  // Pleasantry Siren / Golem shields absorb damage first (except trim/linter bonus).
  if (enemy.shieldHp > 0) {
    isShield = true;
    const shieldDmg = opts.isLinter ? dmg * 1.4 : dmg;
    const absorbed = Math.min(enemy.shieldHp, shieldDmg);
    enemy.shieldHp -= absorbed;
    dmg = Math.max(0, dmg - absorbed);
  }

  if (dmg > 0 && enemy.armor > 0 && !ignoreArmor) {
    isArmor = true;
    dmg = Math.max(2, dmg - enemy.armor * 0.55);
  }

  // Apply LINTED mark from Ponytail / linter / evo trim-2.
  if (opts.isLinter) {
    enemy.lintedTimer = LINTED_DURATION_SEC;
    events.push({ type: 'MARK', pos: { ...enemy.pos }, targetId: enemy.id, sigil: enemy.sigil, linted: true });
  }

  // Rung 6 execute (<20% HP).
  if (state.flags.hasExecuteThreshold && dmg > 0 && (enemy.hp - dmg) / enemy.maxHp <= EXECUTE_RUNG6_THRESHOLD) {
    dmg = enemy.hp + 1;
  }

  const dealt = Math.max(0, Math.round(safeNum(dmg, 0)));
  enemy.hp -= dealt;
  enemy.hitFlash = 0.12;
  state.stats.damageDealt += dealt;

  if (opts.knockback) {
    const resist = enemy.kind === 'boilerplate_golem' ? 0.25 : 1.0;
    enemy.pos.x += safeNum(opts.knockback.x, 0) * resist;
    enemy.pos.y += safeNum(opts.knockback.y, 0) * resist;
    clampToArena(enemy.pos, enemy.radius);
  }

  events.push({
    type: 'HIT',
    pos: { ...enemy.pos },
    amount: dealt,
    crit: Boolean(opts.crit),
    colorRole: opts.colorRole,
    targetId: enemy.id,
    isArmor,
    isShield,
  });

  if (enemy.hp <= 0) {
    handleEnemyDeath(state, enemy, opts, rng, events);
    return true;
  }
  return false;
}

export function applyDamageToBoss(
  state: GameState,
  boss: BossState,
  rawDmg: number,
  opts: DamageOpts,
  rng: SeededRng,
  events: GameEvent[],
): boolean {
  if (!Number.isFinite(rawDmg) || rawDmg <= 0) return false;
  if (!boss.active || boss.defeated) return false;
  const nativeDateBypass = Boolean(boss.vulnToNativeDate && opts.isNativeDate && opts.ignoreInvuln);
  if (boss.invulnTimer > 0 && !nativeDateBypass) return false;
  if (boss.fakeVictoryTriggered && boss.fakeVictoryTimer > 0) return false;

  let dmg = rawDmg * getModeDef(state.mode).playerDamageMult;
  dmg *= 1 + state.metaBonuses.damageBonusPct / 100;

  // Secret boss joke: 335-Line Calendar takes devastating/instant damage from HTML5 <input type="date">!
  if (boss.vulnToNativeDate && opts.isNativeDate) {
    dmg = Math.max(boss.hp + boss.shieldHp + 100, boss.maxHp);
    state.stats.nativeDateOneShot = true;
    emitBark(state, 'native_date_kill', 'ponytail', events, 0, true);
  }

  if (boss.kind === 'infinite_loop_singularity' && opts.isExitCondition) {
    dmg *= 3.5;
    boss.shieldHp = 0;
  }

  if (boss.sigil === 'bug') dmg *= 1.45;
  if (opts.isLinter) boss.lintedTimer = LINTED_DURATION_SEC;

  if (boss.shieldHp > 0 && !opts.ignoreArmor) {
    const absorbed = Math.min(boss.shieldHp, dmg);
    boss.shieldHp -= absorbed;
    dmg = Math.max(0, dmg - absorbed);
  }

  const dealt = Math.max(1, Math.round(safeNum(dmg, 0)));
  boss.hp = Math.max(0, boss.hp - dealt);
  boss.hitFlash = 0.12;
  state.stats.damageDealt += dealt;
  incrementCombo(state, 0); // Keep combo alive during boss fights
  state.comboTimer = getComboGraceDuration(state);
  grantDuoUltCharge(state, 1.2);

  events.push({
    type: 'HIT',
    pos: { ...boss.pos },
    amount: dealt,
    crit: Boolean(opts.crit || (boss.vulnToNativeDate && opts.isNativeDate)),
    colorRole: opts.isNativeDate ? 'emerald' : opts.colorRole,
    targetId: boss.id,
  });

  // Check phase transitions (sequential ifs so huge burst hits still trigger Phase 3 fake victory).
  const hpRatio = boss.hp / Math.max(1, boss.maxHp);
  if (boss.phase === 1 && hpRatio <= 0.66) {
    boss.phase = 2;
    boss.invulnTimer = 0.65;
    boss.phaseTransitionTimer = 0.65;
    if (boss.kind === 'bloat_hydra') {
      // Phase 2 spawns fresh heads if root neck still intact!
      const rootSeg = boss.segments.find((s) => s.isRootNode);
      if (rootSeg && rootSeg.hp > 0) {
        for (const h of boss.heads) {
          if (!h.alive) {
            h.alive = true;
            h.hp = h.maxHp;
          }
        }
      }
    }
    if (boss.kind === 'infinite_loop_singularity') {
      spawnPickup(state, 'exit_orb', { x: rng.range(-260, 260), y: rng.range(-180, 180) }, 1, { life: 22 });
    }
    events.push({ type: 'BOSS_PHASE', bossKind: boss.kind, phase: 2, pos: { ...boss.pos } });
    events.push({ type: 'SHAKE', intensity: 10, duration: 0.3 });
  }
  if (boss.phase === 2 && hpRatio <= 0.33) {
    boss.phase = 3;
    boss.invulnTimer = 0.7;
    boss.phaseTransitionTimer = 0.7;
    if (boss.kind === 'infinite_loop_singularity' && !boss.fakeVictoryTriggered) {
      boss.fakeVictoryTriggered = true;
      boss.fakeVictoryTimer = 2.4;
      state.flags.fakeVictorySeen = true;
      events.push({ type: 'FAKE_VICTORY', active: true, pos: { ...boss.pos } });
      emitBark(state, 'fake_victory', state.activeHero, events, 0, true);
      spawnPickup(state, 'exit_orb', { x: 0, y: 185 }, 1, { life: 24 });
    }
    events.push({ type: 'BOSS_PHASE', bossKind: boss.kind, phase: 3, pos: { ...boss.pos } });
    events.push({ type: 'SHAKE', intensity: 12, duration: 0.35 });
  }

  if (boss.hp <= 0) {
    boss.defeated = true;
    boss.active = false;
    state.stats.bossesKilled += 1;
    state.stats.linesDeleted += 397;
    if (!state.flags.bossesDefeated.includes(boss.kind)) {
      state.flags.bossesDefeated.push(boss.kind);
    }
    if (opts.isOneLinerCharged && state.activeHero === 'ponytail') {
      if (!state.unlockedAchievementsThisRun.includes('one_line_works')) {
        state.unlockedAchievementsThisRun.push('one_line_works');
      }
    }
    const def = BOSS_DEFS[boss.kind];
    addScore(state, def.scoreValue, def.scoreValue * 1.4);
    state.commitsEarned += def.commitReward;
    events.push({
      type: 'KILL',
      pos: { ...boss.pos },
      bossKind: boss.kind,
      combo: state.combo,
      score: def.scoreValue,
      oneLiner: opts.isOneLinerCharged,
    });
    const barkKey: BarkKey =
      boss.kind === 'bloat_hydra'
        ? 'kill_hydra'
        : boss.kind === 'calendar_335'
          ? 'kill_calendar'
          : boss.kind === 'spaghetti_leviathan'
            ? 'kill_leviathan'
            : 'kill_singularity';
    emitBark(state, barkKey, state.activeHero, events, 0, true);
    if (boss.kind === 'infinite_loop_singularity') {
      state.pagerAlarmActive = false;
      events.push({ type: 'FAKE_VICTORY', active: false, pos: { ...boss.pos } });
      events.push({ type: 'PAGER_ALARM', active: false, intensity: 0 });
    }
    if (boss.kind === 'spaghetti_leviathan') {
      // Remove orphaned coupling lasers immediately once Leviathan falls.
      state.hazards = state.hazards.filter((h) => !(h.owner === 'boss' && h.kind === 'coupling_laser'));
    }
    state.hitstopTimer = Math.max(state.hitstopTimer, 0.14);
    events.push({ type: 'HITSTOP', duration: 0.14 });
    events.push({ type: 'SHAKE', intensity: 16, duration: 0.45 });
    spawnDecal(state, boss.pos, 'lgtm', 2.0, 0, 'LGTM', 12);
    grantXp(state, 120, rng, events);
    return true;
  }
  return false;
}

export function applyDamageToHero(
  state: GameState,
  hero: HeroState,
  rawDmg: number,
  sourcePos: Vec2,
  rng: SeededRng,
  events: GameEvent[],
  bypassDebt = false,
  ignoreInvuln = false,
): number {
  if (!Number.isFinite(rawDmg) || rawDmg <= 0) return 0;
  if (!hero.alive || (!ignoreInvuln && hero.invulnTimer > 0) || state.duoUltPhase !== 0 || state.phase !== 'playing') {
    if (!ignoreInvuln && hero.invulnTimer > 0) {
      state.stats.boundaryBlocks += 1;
    }
    return 0;
  }

  let dmg = Math.max(1, Math.round(rawDmg));
  const isOneHitHazard = Boolean(getModeDef(state.mode).oneHitHazard && !bypassDebt);
  if (isOneHitHazard) {
    dmg = Math.max(1, Math.round(hero.hp));
  }

  // Ponytail shortcut: debt ledger defers up to 50% of incoming damage into visible debt slots!
  // One-hit hazard mode (/ponytail ultra) bypasses debt deferral so one-hit means one-hit.
  if (
    !bypassDebt &&
    !isOneHitHazard &&
    hero.id === 'ponytail' &&
    state.debt.entries.length < state.debt.capacity &&
    dmg >= 8
  ) {
    const deferred = Math.max(1, Math.floor(dmg * 0.5));
    dmg -= deferred;
    const extraSec = (state.acquiredUpgrades['stat_shortcut_ledger'] ?? 0) * 1.5;
    const id = allocEntityId(state);
    state.debt.entries.push({
      id,
      amount: deferred,
      remainingSec: DEBT_DEFAULT_SEC + extraSec,
      maxSec: DEBT_DEFAULT_SEC + extraSec,
      pos: { ...hero.pos },
      resolved: false,
      noTrigger: false,
    });
    state.debt.pendingDamage += deferred;
    events.push({ type: 'DEBT_ADD', pos: { ...hero.pos }, amount: deferred, id });
    emitBark(state, 'debt_added', 'ponytail', events);
  }

  const prevHp = hero.hp;
  hero.hp = Math.max(0, hero.hp - dmg);
  const actualDmg = Math.max(0, prevHp - hero.hp);
  hero.hitFlash = 0.16;
  if (!ignoreInvuln) {
    hero.invulnTimer = 0.52;
  }
  state.stats.damageTaken += actualDmg;
  events.push({ type: 'HIT', pos: { ...hero.pos }, amount: actualDmg, crit: false, colorRole: 'bug', targetId: 0 });
  const sx = safeNum(sourcePos?.x, hero.pos.x);
  const sy = safeNum(sourcePos?.y, hero.pos.y);
  events.push({ type: 'SHAKE', intensity: 7, duration: 0.18, dir: normalize(hero.pos.x - sx, hero.pos.y - sy) });

  const pct = (hero.hp / Math.max(1, hero.maxHp)) * 100;
  if (pct <= PAGER_ALARM_HERO_PCT && hero.hp > 0) {
    if (!state.flags.lowHpWarned) {
      state.flags.lowHpWarned = true;
      emitBark(state, 'low_hp', hero.id, events, 0, true);
    }
    if (!state.pagerAlarmActive) {
      state.pagerAlarmActive = true;
      state.flags.pagerAlarmTriggered = true;
      events.push({ type: 'PAGER_ALARM', active: true, intensity: 0.7 });
    }
  } else if (rng.chance(0.4)) {
    emitBark(state, 'take_damage', hero.id, events);
  }

  if (hero.hp <= 0) {
    hero.alive = false;
    // Auto-swap to surviving partner if available.
    const candidates: HeroId[] = state.megacaveUnlocked
      ? ['ponytail', 'caveman', 'megacave']
      : ['ponytail', 'caveman'];
    const backup = candidates.find((id) => id !== hero.id && state.heroes[id].alive);
    if (backup) {
      performTagSwap(state, backup, rng, events, true);
    } else if (state.mode !== 'attract') {
      state.phase = 'game_over';
      emitBark(state, 'game_over', hero.id, events, 0, true);
      events.push({ type: 'GAME_OVER', score: state.score, wave: state.wave, tick: state.tick });
    } else {
      // Attract mode auto-revives so the title background stays eternally lively.
      hero.alive = true;
      hero.hp = hero.maxHp;
      hero.invulnTimer = 1.2;
    }
  }
  return actualDmg;
}

export function applyDamageToCore(
  state: GameState,
  rawDmg: number,
  rng: SeededRng,
  events: GameEvent[],
): void {
  if (!Number.isFinite(rawDmg) || rawDmg <= 0) return;
  if (state.phase !== 'playing' || state.duoUltPhase !== 0) return;
  let dmg = Math.max(1, Math.round(rawDmg));
  if (state.core.shieldHp > 0) {
    const absorbed = Math.min(state.core.shieldHp, dmg);
    state.core.shieldHp -= absorbed;
    dmg -= absorbed;
    state.stats.boundaryBlocks += 1;
    if (dmg <= 0) {
      events.push({ type: 'CORE_HIT', pos: { x: 0, y: 0 }, amount: 0, uptimePct: state.core.uptimePct });
      return;
    }
  }
  state.core.hp = Math.max(0, state.core.hp - dmg);
  state.core.uptimePct = clamp((state.core.hp / Math.max(1, state.core.maxHp)) * 100, 0, 100);
  state.core.hitFlash = 0.2;
  state.stats.damageTaken += dmg;
  events.push({ type: 'CORE_HIT', pos: { x: 0, y: 0 }, amount: dmg, uptimePct: state.core.uptimePct });
  events.push({ type: 'SHAKE', intensity: 8, duration: 0.2 });

  if (state.core.uptimePct <= PAGER_ALARM_CORE_PCT && !state.flags.coreLowWarned) {
    state.flags.coreLowWarned = true;
    emitBark(state, 'core_low', state.activeHero, events, 0, true);
    state.pagerAlarmActive = true;
    state.flags.pagerAlarmTriggered = true;
    events.push({ type: 'PAGER_ALARM', active: true, intensity: 1.0 });
  }

  if (state.core.hp <= 0) {
    if (state.mode === 'attract') {
      state.core.hp = state.core.maxHp;
      state.core.uptimePct = 100;
      return;
    }
    state.phase = 'game_over';
    emitBark(state, 'game_over', state.activeHero, events, 0, true);
    events.push({ type: 'GAME_OVER', score: state.score, wave: state.wave, tick: state.tick });
  }
}

// ---------------------------------------------------------------------------
// Hero Abilities: Primary, Alt, Dash, Tag-Swap, Duo Ultimate
// ---------------------------------------------------------------------------

export function fireHeroPrimary(
  state: GameState,
  hero: HeroState,
  aimWorld: Vec2,
  rng: SeededRng,
  events: GameEvent[],
): void {
  const def = HERO_DEFS[hero.id];
  const dir = normalize(aimWorld.x - hero.pos.x, aimWorld.y - hero.pos.y);
  hero.facing = Math.atan2(dir.y, dir.x);
  hero.recoil = 0.14;
  state.stats.waveFiredProjectile = true;

  const ultracaveMult = state.ultracaveActive ? 1.85 : 1.0;
  const stdlibAtkBoost = state.flags.hasStdlibPassive ? 1.18 : 1.0;
  hero.attackCooldown = 1 / (def.attackRate * ultracaveMult * stdlibAtkBoost);

  const critChance =
    def.critChance +
    state.metaBonuses.critChanceBonus +
    (state.acquiredUpgrades['ponytail_glasses_glint'] ?? 0) * 0.08;
  const critMult =
    def.critMult + (state.acquiredUpgrades['ponytail_glasses_glint'] ?? 0) * 0.25;

  if (hero.id === 'ponytail') {
    const sharpLvl = state.acquiredUpgrades['ponytail_sharp_liner'] ?? 0;
    const charged = hero.chargeReady;
    const isCrit = charged || rng.chance(critChance);
    const isGold = state.flags.hasGoldOneLiner;
    const baseDmg = def.baseDamage * (1 + sharpLvl * 0.22) * (charged ? 2.45 : 1.0);
    const finalDmg = isCrit ? baseDmg * critMult : baseDmg;

    const range = charged ? 690 : 540;
    const speed = isGold ? 980 : 880;
    const pierce = (isGold ? 6 : 3) + sharpLvl + (state.flags.hasReuseBeam ? 2 : 0);
    const bounce = state.flags.hasReuseBeam ? 2 : 0;

    spawnProjectile(state, {
      owner: 'player',
      heroSource: 'ponytail',
      kind: isGold ? 'gold_liner' : 'one_liner',
      pos: { x: hero.pos.x + dir.x * 20, y: hero.pos.y + dir.y * 20 },
      vel: { x: dir.x * speed, y: dir.y * speed },
      radius: isGold ? 11 : charged ? 9 : 6,
      width: isGold ? 18 : 8,
      damage: finalDmg,
      life: range / speed,
      pierce,
      bounceCount: bounce,
      colorRole: isGold ? 'gold' : 'ponytail',
      isLinter: true,
      isStdlib: state.flags.hasStdlibPassive,
      isExitCondition: charged,
    });

    if (charged) {
      hero.glintTimer = 0.35;
      hero.stillTimer = 0;
      hero.chargeReady = false;
      spawnBeam(
        state,
        hero.pos,
        { x: hero.pos.x + dir.x * range, y: hero.pos.y + dir.y * range },
        isGold ? 'gold_liner' : 'one_liner',
        isGold ? 'gold' : 'ponytail',
        isGold ? 10 : 6,
        0.18,
        events,
      );
      // Immediate charged hit check along ray for snappy "1-LINE" deletion feel!
      const nx = -dir.y;
      const ny = dir.x;
      for (const e of [...state.enemies]) {
        const rx = e.pos.x - hero.pos.x;
        const ry = e.pos.y - hero.pos.y;
        const along = rx * dir.x + ry * dir.y;
        const perp = Math.abs(rx * nx + ry * ny);
        if (along > 0 && along < range && perp <= e.radius + (isGold ? 20 : 12)) {
          applyDamageToEnemy(
            state,
            e,
            finalDmg * 0.55,
            {
              owner: 'player',
              heroSource: 'ponytail',
              colorRole: isGold ? 'gold' : 'ponytail',
              crit: true,
              isLinter: true,
              isStdlib: state.flags.hasStdlibPassive,
              isOneLinerCharged: true,
              ignoreArmor: isGold,
            },
            rng,
            events,
          );
        }
      }
      if (state.boss && state.boss.active) {
        const rx = state.boss.pos.x - hero.pos.x;
        const ry = state.boss.pos.y - hero.pos.y;
        const along = rx * dir.x + ry * dir.y;
        const perp = Math.abs(rx * nx + ry * ny);
        if (along > 0 && along < range && perp <= state.boss.radius + 18) {
          applyDamageToBoss(
            state,
            state.boss,
            finalDmg * 0.75,
            {
              owner: 'player',
              heroSource: 'ponytail',
              colorRole: isGold ? 'gold' : 'ponytail',
              crit: true,
              isLinter: true,
              isStdlib: state.flags.hasStdlibPassive,
              isOneLinerCharged: true,
              ignoreArmor: isGold,
            },
            rng,
            events,
          );
        }
      }
    }
    state.stats.projectilesFired += 1;
    hero.energy = clamp(hero.energy + 3, 0, hero.maxEnergy);
    return;
  }

  if (hero.id === 'caveman') {
    const rockLvl = state.acquiredUpgrades['caveman_dense_rock'] ?? 0;
    const cleaveRange = 132 + rockLvl * 16;
    const isCrit = rng.chance(critChance);
    const dmg = def.baseDamage * (1 + rockLvl * 0.24) * (isCrit ? critMult : 1.0);
    hero.clubSwingTimer = 0.24;
    hero.clubSwingDir = hero.facing;
    hero.swingComboIndex = (hero.swingComboIndex + 1) % 3;

    let hitCount = 0;
    let compressedThisSwing = 0;
    let shatterOrigin: Vec2 | null = null;

    for (const e of [...state.enemies]) {
      const dx = e.pos.x - hero.pos.x;
      const dy = e.pos.y - hero.pos.y;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d > cleaveRange + e.radius) continue;
      const n = normalize(dx, dy);
      const dot = n.x * dir.x + n.y * dir.y;
      if (dot < -0.15 && d > 58) continue; // Wide ~200° cleave

      hitCount++;
      if (e.lintedTimer > 0 && !shatterOrigin) {
        shatterOrigin = { x: e.pos.x, y: e.pos.y };
      }
      applyCompression(state, e, 0.46 + rockLvl * 0.04, events);
      compressedThisSwing++;
      const dead = applyDamageToEnemy(
        state,
        e,
        dmg,
        {
          owner: 'player',
          heroSource: 'caveman',
          colorRole: 'caveman',
          crit: isCrit,
          isCompression: true,
          knockback: { x: n.x * (24 + rockLvl * 4), y: n.y * (24 + rockLvl * 4) },
        },
        rng,
        events,
      );
      if (dead && compressedThisSwing >= 3) {
        spawnPickup(state, 'xp_rock', e.pos, Math.round(e.xpValue * 1.5));
      }
    }

    // Also cleave boss & Hydra heads / Leviathan segments!
    if (state.boss && state.boss.active) {
      const bd = dist(hero.pos, state.boss.pos);
      if (bd <= cleaveRange + state.boss.radius) {
        hitCount++;
        applyDamageToBoss(
          state,
          state.boss,
          dmg,
          { owner: 'player', heroSource: 'caveman', colorRole: 'caveman', crit: isCrit, isCompression: true },
          rng,
          events,
        );
      }
      for (const h of state.boss.heads) {
        if (h.alive && dist(hero.pos, h.pos) <= cleaveRange + 24) {
          h.hp = Math.max(0, h.hp - dmg * 0.9);
          h.hitFlash = 0.14;
          if (h.hp <= 0) {
            h.alive = false;
            state.boss.flawCount = Math.max(0, state.boss.flawCount - 1);
          }
        }
      }
    }

    if (shatterOrigin) {
      triggerShatterChain(state, shatterOrigin, 150 + rockLvl * 20, dmg * 1.15, rng, events);
    }

    if (compressedThisSwing >= 3) {
      emitBark(state, 'compress', 'caveman', events);
    }
    if (hitCount > 0) {
      state.hitstopTimer = Math.max(state.hitstopTimer, 0.035);
      events.push({ type: 'SHAKE', intensity: 4.5, duration: 0.1 });
    }

    // Chunky short-range shock wave so Caveman keeps pressure on ranged turrets too.
    spawnProjectile(state, {
      owner: 'player',
      heroSource: 'caveman',
      kind: 'club_wave',
      pos: { x: hero.pos.x + dir.x * 34, y: hero.pos.y + dir.y * 34 },
      vel: { x: dir.x * 470, y: dir.y * 470 },
      radius: 18 + rockLvl * 2,
      damage: dmg * 0.55,
      life: 0.42,
      pierce: 4,
      colorRole: 'caveman',
      isCompression: true,
    });
    state.stats.projectilesFired += 1;
    hero.energy = clamp(hero.energy + 4, 0, hero.maxEnergy);
    return;
  }

  // Megacave: rapid cycling classical Chinese ink rune seals (故 / 則 / 不 / 非)!
  const rune = MEGACAVE_RUNES[hero.runeCycleIndex % MEGACAVE_RUNES.length];
  hero.runeCycleIndex = (hero.runeCycleIndex + 1) % MEGACAVE_RUNES.length;
  const isCrit = rng.chance(critChance);
  const dmg = def.baseDamage * rune.damageMult * (isCrit ? critMult : 1.0);
  spawnProjectile(state, {
    owner: 'player',
    heroSource: 'megacave',
    kind: 'rune_seal',
    pos: { x: hero.pos.x + dir.x * 18, y: hero.pos.y + dir.y * 18 },
    vel: { x: dir.x * 680, y: dir.y * 680 },
    radius: 12,
    damage: dmg,
    life: 0.72,
    pierce: rune.pierce,
    colorRole: rune.colorRole,
    isRune: true,
    isLinter: rune.glyph === '則',
    isStdlib: true,
    glyph: rune.glyph,
    sigil: rune.glyph === '非' ? 'question' : rune.glyph === '不' ? 'risk' : 'none',
  });
  state.stats.projectilesFired += 1;
  hero.energy = clamp(hero.energy + 4, 0, hero.maxEnergy);
}

export function fireHeroAltSkill(
  state: GameState,
  hero: HeroState,
  aimWorld: Vec2,
  rng: SeededRng,
  events: GameEvent[],
): void {
  if (hero.altCooldown > 0) return;
  const def = HERO_DEFS[hero.id];
  const snipLvl = state.acquiredUpgrades['ponytail_tree_shake'] ?? 0;
  hero.altCooldown = def.altCooldown * Math.pow(0.82, snipLvl);
  state.stats.abilitiesUsedThisStage += 1;

  const dir = normalize(aimWorld.x - hero.pos.x, aimWorld.y - hero.pos.y);

  if (hero.id === 'ponytail') {
    // Tree-Shake Snip: erase enemy projectiles in front arc + resolve shortcut: debt!
    const snipRadius = 185 + snipLvl * 35;
    let snipped = 0;
    for (let i = state.projectiles.length - 1; i >= 0; i--) {
      const p = state.projectiles[i];
      if (p.owner !== 'enemy' && p.owner !== 'boss') continue;
      if (distSq(hero.pos, p.pos) <= snipRadius * snipRadius) {
        state.projectiles.splice(i, 1);
        snipped++;
        state.stats.projectilesSnipped += 1;
        state.stats.linesDeleted += 12;
      }
    }
    if (snipped > 0) {
      events.push({ type: 'PROJECTILE_CLEAR', pos: { ...hero.pos }, count: snipped, radius: snipRadius });
      addScore(state, snipped * 80, snipped * 120);
      grantDuoUltCharge(state, snipped * 1.4);
    }
    // Plant shortcut_rune hazard
    spawnHazard(state, {
      kind: 'shortcut_rune',
      owner: 'player',
      pos: { x: hero.pos.x + dir.x * 84, y: hero.pos.y + dir.y * 84 },
      radius: 90,
      damage: 45,
      life: 3.4,
      warmUpTimer: 0.1,
      tickInterval: 0.45,
      colorRole: 'emerald',
    });
    resolveDebtLedger(state, 2, hero.pos, events);

    // Evo: Native Platform Purge fires counter-beams at nearby enemies!
    if (state.acquiredEvolutions.includes('evo_native_purge')) {
      for (const e of state.enemies.slice(0, 4)) {
        spawnBeam(state, hero.pos, e.pos, 'one_liner', 'gold', 5, 0.2, events);
        applyDamageToEnemy(
          state,
          e,
          65,
          { owner: 'player', heroSource: 'ponytail', colorRole: 'gold', isLinter: true, isStdlib: true, ignoreArmor: true },
          rng,
          events,
        );
      }
    }
    events.push({ type: 'ALT_SKILL', hero: 'ponytail', pos: { ...hero.pos }, kind: 'debt' });
    return;
  }

  if (hero.id === 'caveman') {
    // trim-2 Amber Filter Cone: deletes fluff bullets while sparing XP/HP payload orbs!
    const lensLvl = state.acquiredUpgrades['caveman_trim2_lens'] ?? 0;
    const coneRange = 250 + lensLvl * 45;
    let cleared = 0;
    for (let i = state.projectiles.length - 1; i >= 0; i--) {
      const p = state.projectiles[i];
      if (p.isPayloadOrb || p.owner === 'player' || p.owner === 'core' || p.owner === 'drone') continue;
      if (distSq(hero.pos, p.pos) > coneRange * coneRange) continue;
      const n = normalize(p.pos.x - hero.pos.x, p.pos.y - hero.pos.y);
      if (n.x * dir.x + n.y * dir.y >= 0.2 || dist(hero.pos, p.pos) < 60) {
        state.projectiles.splice(i, 1);
        cleared++;
        state.stats.fluffCleared += 1;
      }
    }
    // Also strip shields on Pleasantry Sirens inside cone!
    const evoLint = state.acquiredEvolutions.includes('evo_lint_shatter_nova');
    for (const e of [...state.enemies]) {
      if (distSq(hero.pos, e.pos) > coneRange * coneRange) continue;
      const n = normalize(e.pos.x - hero.pos.x, e.pos.y - hero.pos.y);
      if (n.x * dir.x + n.y * dir.y >= 0.2) {
        e.shieldHp = 0;
        if (evoLint) e.lintedTimer = LINTED_DURATION_SEC;
        applyCompression(state, e, 0.5, events);
      }
    }
    spawnHazard(state, {
      kind: 'fluff_ring',
      owner: 'player',
      pos: { x: hero.pos.x + dir.x * 65, y: hero.pos.y + dir.y * 65 },
      radius: coneRange * 0.55,
      damage: 28,
      life: 0.45,
      colorRole: 'caveman',
    });
    if (cleared > 0) {
      events.push({ type: 'PROJECTILE_CLEAR', pos: { ...hero.pos }, count: cleared, radius: coneRange });
      addScore(state, cleared * 75, cleared * 140);
      grantDuoUltCharge(state, cleared * 1.2);
    }
    events.push({ type: 'ALT_SKILL', hero: 'caveman', pos: { ...hero.pos }, kind: 'trim' });
    return;
  }

  // Megacave: Four-Seal Wenyan Lotus Burst (故 / 則 / 不 / 非)
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + hero.facing;
    const rune = MEGACAVE_RUNES[i % MEGACAVE_RUNES.length];
    spawnProjectile(state, {
      owner: 'player',
      heroSource: 'megacave',
      kind: 'rune_seal',
      pos: { x: hero.pos.x + Math.cos(a) * 18, y: hero.pos.y + Math.sin(a) * 18 },
      vel: { x: Math.cos(a) * 580, y: Math.sin(a) * 580 },
      radius: 14,
      damage: 52 * rune.damageMult,
      life: 0.65,
      pierce: 4,
      colorRole: rune.colorRole,
      isRune: true,
      isLinter: true,
      isStdlib: true,
      glyph: rune.glyph,
    });
  }
  events.push({ type: 'ALT_SKILL', hero: 'megacave', pos: { ...hero.pos }, kind: 'rune_burst' });
}

export function performHeroDash(
  state: GameState,
  hero: HeroState,
  moveDir: Vec2,
  events: GameEvent[],
): void {
  if (hero.dashCooldown > 0) return;
  const def = HERO_DEFS[hero.id];
  const d = Math.abs(moveDir.x) + Math.abs(moveDir.y) > 0.05
    ? normalize(moveDir.x, moveDir.y)
    : { x: Math.cos(hero.facing), y: Math.sin(hero.facing) };

  const from = { ...hero.pos };
  hero.dashDir = d;
  hero.dashTimer = HERO_DASH_DURATION;
  hero.dashCooldown = def.dashCooldown;
  hero.invulnTimer = Math.max(hero.invulnTimer, HERO_DASH_IFRAMES);
  hero.stillTimer = 0;
  hero.chargeReady = false;
  if (hero.id === 'ponytail') hero.glintTimer = 0.25;

  // Immediate micro-impulse for crisp dash feel.
  const push = 42;
  hero.pos.x += d.x * push;
  hero.pos.y += d.y * push;
  clampToArena(hero.pos, hero.radius);
  keepOutsideCore(hero.pos, HERO_HITBOX_MIN_DIST_FROM_CORE);

  const yagniDecoy = hero.id === 'ponytail';
  if (yagniDecoy) {
    const decoyLvl = state.acquiredUpgrades['ponytail_yagni_decoy'] ?? 0;
    spawnHazard(state, {
      kind: 'todo_decoy',
      owner: 'player',
      pos: from,
      radius: 82 + decoyLvl * 26,
      damage: 58 + decoyLvl * 24,
      life: 1.0,
      warmUpTimer: 0.45,
      colorRole: 'ponytail',
    });
    spawnDecal(state, from, 'todo', 0.9, 0, '// TODO');
  }

  if (state.acquiredEvolutions.includes('evo_force_push_ledger')) {
    resolveDebtLedger(state, 1, hero.pos, events);
  }

  events.push({ type: 'DASH', hero: hero.id, from, to: { ...hero.pos }, yagniDecoy });
}

export function performTagSwap(
  state: GameState,
  targetId: HeroId | undefined,
  rng: SeededRng,
  events: GameEvent[],
  silentIfDead = false,
): void {
  if (!silentIfDead && (state.swapCooldown ?? 0) > 0) return;

  const fromId = state.activeHero;
  const order: HeroId[] = state.megacaveUnlocked
    ? ['ponytail', 'caveman', 'megacave']
    : ['ponytail', 'caveman'];

  let toId: HeroId;
  if (targetId && state.heroes[targetId].alive && targetId !== fromId) {
    toId = targetId;
  } else {
    const startIdx = order.indexOf(fromId);
    let found: HeroId | null = null;
    for (let step = 1; step < order.length; step++) {
      const cand = order[(startIdx + step) % order.length];
      if (state.heroes[cand].alive) {
        found = cand;
        break;
      }
    }
    if (!found) return;
    toId = found;
  }

  const fromHero = state.heroes[fromId];
  const toHero = state.heroes[toId];
  toHero.pos = { ...fromHero.pos };
  toHero.facing = fromHero.facing;
  toHero.invulnTimer = HERO_SWAP_IFRAMES;
  fromHero.active = false;
  toHero.active = true;
  state.activeHero = toId;
  state.swapFlashTimer = 0.2;
  if (!silentIfDead) {
    state.swapCooldown = HERO_SWAP_COOLDOWN;
  }
  state.stats.swapsPerformed += 1;

  // Tag-Assist Finisher on swap!
  let assistTriggered = false;
  if (toId === 'caveman') {
    assistTriggered = true;
    spawnHazard(state, {
      kind: 'club_slam',
      owner: 'player',
      pos: { ...toHero.pos },
      radius: 135,
      damage: 55,
      life: 0.3,
      colorRole: 'caveman',
    });
    triggerShatterChain(state, toHero.pos, 155, 65, rng, events);
  } else if (toId === 'ponytail') {
    assistTriggered = true;
    toHero.glintTimer = 0.32;
    const dir = { x: Math.cos(toHero.facing), y: Math.sin(toHero.facing) };
    spawnBeam(
      state,
      toHero.pos,
      { x: toHero.pos.x + dir.x * 360, y: toHero.pos.y + dir.y * 360 },
      'one_liner',
      'ponytail',
      7,
      0.18,
      events,
    );
    spawnProjectile(state, {
      owner: 'player',
      heroSource: 'ponytail',
      kind: 'one_liner',
      pos: { ...toHero.pos },
      vel: { x: dir.x * 840, y: dir.y * 840 },
      radius: 9,
      damage: 62,
      life: 0.55,
      pierce: 6,
      colorRole: 'ponytail',
      isLinter: true,
      isStdlib: true,
    });
  } else {
    assistTriggered = true;
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      const rune = MEGACAVE_RUNES[i];
      spawnProjectile(state, {
        owner: 'player',
        heroSource: 'megacave',
        kind: 'rune_seal',
        pos: { ...toHero.pos },
        vel: { x: Math.cos(a) * 520, y: Math.sin(a) * 520 },
        radius: 12,
        damage: 45,
        life: 0.45,
        pierce: 3,
        colorRole: rune.colorRole,
        isRune: true,
        glyph: rune.glyph,
      });
    }
  }

  events.push({ type: 'SWAP', from: fromId, to: toId, pos: { ...toHero.pos }, assistTriggered });
  if (!silentIfDead) {
    emitBark(state, 'swap_in', toId, events, state.stats.swapsPerformed);
  }
}

export function triggerDuoUlt(state: GameState, events: GameEvent[]): boolean {
  if (state.duoUltPhase !== 0 || state.duoUltCharge < DUO_ULT_MAX_CHARGE) return false;
  state.duoUltCharge = 0;
  state.duoUltPhase = 1;
  state.duoUltTimer = DUO_ULT_DEF.durationSec;
  state.duoUltKilledCount = 0;
  const hero = state.heroes[state.activeHero];
  state.duoUltClusterPos = { x: hero.pos.x * 0.4, y: hero.pos.y * 0.4 };
  state.stats.ultsTriggered += 1;
  state.stats.abilitiesUsedThisStage += 1;
  state.screenFlashTimer = 0.25;
  state.screenFlashColor = '#FFFFFF';
  events.push({ type: 'ULT', pos: { ...state.duoUltClusterPos }, phase: 1, killedCount: 0, label: DUO_ULT_DEF.label });
  events.push({ type: 'HITSTOP', duration: 0.08 });
  emitBark(state, 'ult', state.activeHero, events, 0, true);
  return true;
}

export function updateDuoUlt(
  state: GameState,
  dt: number,
  rng: SeededRng,
  events: GameEvent[],
): void {
  if (state.duoUltPhase === 0) return;
  state.duoUltTimer -= dt;
  const elapsed = DUO_ULT_DEF.durationSec - state.duoUltTimer;

  if (state.duoUltPhase === 1) {
    // Pull nearby enemies into cluster point with red diff-lines!
    for (const e of state.enemies) {
      if (dist(e.pos, state.duoUltClusterPos) <= DUO_ULT_DEF.pullRadius) {
        e.pos.x += (state.duoUltClusterPos.x - e.pos.x) * Math.min(1, dt * 7);
        e.pos.y += (state.duoUltClusterPos.y - e.pos.y) * Math.min(1, dt * 7);
      }
    }
    if (elapsed >= DUO_ULT_DEF.beatSec) {
      state.duoUltPhase = 2;
      // LGTM Monolith Slam + 397 -> 1 bullet wipe!
      let clearedBullets = 0;
      for (let i = state.projectiles.length - 1; i >= 0; i--) {
        const p = state.projectiles[i];
        if (p.owner === 'enemy' || p.owner === 'boss') {
          state.projectiles.splice(i, 1);
          clearedBullets++;
        }
      }
      if (clearedBullets > 0) {
        events.push({
          type: 'PROJECTILE_CLEAR',
          pos: { ...state.duoUltClusterPos },
          count: clearedBullets,
          radius: DUO_ULT_DEF.bulletClearRadius,
        });
      }

      spawnHazard(state, {
        kind: 'diff_line',
        owner: 'player',
        pos: { x: -ARENA_HALF_W, y: state.duoUltClusterPos.y },
        endPos: { x: ARENA_HALF_W, y: state.duoUltClusterPos.y },
        radius: 65,
        damage: 0,
        life: 0.7,
        colorRole: 'crimson',
      });
      spawnDecal(state, state.duoUltClusterPos, 'lgtm', 2.2, 0, DUO_ULT_DEF.statTag, 4.5);
      spawnBeam(
        state,
        { x: -ARENA_HALF_W, y: state.duoUltClusterPos.y },
        { x: ARENA_HALF_W, y: state.duoUltClusterPos.y },
        'gold_liner',
        'gold',
        18,
        0.45,
        events,
      );

      let kills = 0;
      for (const e of [...state.enemies]) {
        if (dist(e.pos, state.duoUltClusterPos) <= DUO_ULT_DEF.slamRadius) {
          const dead = applyDamageToEnemy(
            state,
            e,
            DUO_ULT_DEF.baseDamage,
            { owner: 'player', heroSource: state.activeHero, colorRole: 'gold', crit: true, ignoreArmor: true, isStdlib: true, isLinter: true },
            rng,
            events,
          );
          if (dead) kills++;
        }
      }
      if (state.boss && state.boss.active) {
        applyDamageToBoss(
          state,
          state.boss,
          DUO_ULT_DEF.bossDamage,
          { owner: 'player', heroSource: state.activeHero, colorRole: 'gold', crit: true, ignoreArmor: true, isStdlib: true, isLinter: true, isExitCondition: true },
          rng,
          events,
        );
      }

      state.duoUltKilledCount = kills;
      if (kills > state.stats.maxUltKills) state.stats.maxUltKills = kills;
      state.screenFlashTimer = 0.28;
      state.screenFlashColor = '#67E8F9';
      events.push({ type: 'SHAKE', intensity: 16, duration: 0.38 });
      events.push({ type: 'ULT', pos: { ...state.duoUltClusterPos }, phase: 2, killedCount: kills, label: DUO_ULT_DEF.statTag });
    }
    return;
  }

  if (state.duoUltPhase === 2 && elapsed >= DUO_ULT_DEF.beatSec + DUO_ULT_DEF.slamSec) {
    state.duoUltPhase = 3;
    events.push({ type: 'ULT', pos: { ...state.duoUltClusterPos }, phase: 3, killedCount: state.duoUltKilledCount, label: DUO_ULT_DEF.label });
  }

  if (state.duoUltTimer <= 0) {
    state.duoUltPhase = 0;
    state.duoUltTimer = 0;
  }
}

// ---------------------------------------------------------------------------
// Core Sockets (Blocks) & Cavecrew Drones
// ---------------------------------------------------------------------------

function findNearestEnemy(state: GameState, pos: Vec2, maxRange: number, includeStealth = false): Enemy | null {
  let best: Enemy | null = null;
  let bestDistSq = maxRange * maxRange;
  for (const e of state.enemies) {
    if (e.hp <= 0) continue;
    if (!includeStealth && !e.revealed) continue;
    const d2 = distSq(pos, e.pos);
    if (d2 < bestDistSq) {
      bestDistSq = d2;
      best = e;
    }
  }
  return best;
}

export function updateCoreSockets(
  state: GameState,
  dt: number,
  rng: SeededRng,
  events: GameEvent[],
): void {
  const ciMult = state.acquiredEvolutions.includes('evo_ci_bonfire') ? 1.4 : 1.0;

  for (const sock of state.core.sockets) {
    if (!sock.active || !sock.kind) continue;
    if (sock.pulseTimer > 0) sock.pulseTimer = Math.max(0, sock.pulseTimer - dt);
    sock.cooldown -= dt * ciMult;
    if (sock.cooldown > 0) continue;

    const def = CORE_MODULE_DEFS[sock.kind];
    sock.maxCooldown = Math.max(0.55, def.baseCooldown * Math.pow(0.86, sock.level - 1));

    if (sock.kind === 'json_peek') {
      // Magnetize pickups & peel armor!
      let affected = false;
      for (const k of state.pickups) {
        if (!k.isMimic && dist(sock.pos, k.pos) <= def.range) {
          k.magnetized = true;
          affected = true;
        }
      }
      const target = findNearestEnemy(state, sock.pos, def.range);
      if (target) {
        affected = true;
        target.armor = 0;
        target.shieldHp = Math.max(0, target.shieldHp - 35 * sock.level);
        applyDamageToEnemy(
          state,
          target,
          def.baseDamage * sock.level,
          { owner: 'core', colorRole: 'caveman', ignoreArmor: true },
          rng,
          events,
        );
        spawnBeam(state, sock.pos, target.pos, 'linter', 'caveman', 3.5, 0.2, events);
      }
      if (affected) {
        sock.cooldown = sock.maxCooldown;
        sock.pulseTimer = 0.25;
        events.push({ type: 'CORE_SOCKET', slot: sock.slot, kind: sock.kind, pos: { ...sock.pos }, targetPos: target ? { ...target.pos } : undefined });
      }
      continue;
    }

    const target = findNearestEnemy(state, sock.pos, def.range);
    const hitBoss = !target && state.boss && state.boss.active && dist(sock.pos, state.boss.pos) <= def.range + state.boss.radius;
    if (!target && !hitBoss) {
      sock.cooldown = 0.2;
      continue;
    }

    const targetPos = target ? target.pos : state.boss!.pos;
    sock.targetId = target ? target.id : state.boss!.id;
    sock.cooldown = sock.maxCooldown;
    sock.pulseTimer = 0.28;
    const dmg = def.baseDamage * (1 + (sock.level - 1) * 0.45);

    if (sock.kind === 'test_summary') {
      spawnBeam(state, sock.pos, targetPos, 'linter', 'emerald', 4.5, 0.2, events);
      if (target) {
        applyDamageToEnemy(state, target, dmg, { owner: 'core', colorRole: 'emerald', isLinter: true, isStdlib: true }, rng, events);
      } else if (state.boss) {
        applyDamageToBoss(state, state.boss, dmg, { owner: 'core', colorRole: 'emerald', isLinter: true, isStdlib: true }, rng, events);
      }
    } else if (sock.kind === 'wait_for') {
      spawnHazard(state, {
        kind: 'wait_for_well',
        owner: 'core',
        pos: { ...targetPos },
        radius: 105 + sock.level * 12,
        damage: dmg * 0.5,
        life: 1.8,
        tickInterval: 0.45,
        colorRole: 'question',
      });
    } else if (sock.kind === 'first_error') {
      // Snipe closest enemy projectile too!
      const pIdx = state.projectiles.findIndex(
        (p) => (p.owner === 'enemy' || p.owner === 'boss') && dist(p.pos, state.core.pos) <= def.range,
      );
      if (pIdx >= 0) {
        const bp = state.projectiles[pIdx];
        spawnBeam(state, sock.pos, bp.pos, 'tesla', 'ponytail', 2.5, 0.14, events);
        state.projectiles.splice(pIdx, 1);
      }
      spawnBeam(state, sock.pos, targetPos, 'tesla', 'ponytail', 4, 0.18, events);
      if (target) {
        applyDamageToEnemy(state, target, dmg, { owner: 'core', colorRole: 'ponytail', crit: true, ignoreArmor: true }, rng, events);
      } else if (state.boss) {
        applyDamageToBoss(state, state.boss, dmg, { owner: 'core', colorRole: 'ponytail', crit: true, ignoreArmor: true }, rng, events);
      }
    }

    events.push({ type: 'CORE_SOCKET', slot: sock.slot, kind: sock.kind, pos: { ...sock.pos }, targetPos: { ...targetPos } });
  }
}

const SIGIL_CYCLE: readonly SeveritySigil[] = ['bug', 'risk', 'nit', 'question'];

export function updateCavecrewDrones(
  state: GameState,
  dt: number,
  rng: SeededRng,
  events: GameEvent[],
): void {
  const hero = state.heroes[state.activeHero];
  for (let i = 0; i < state.drones.length; i++) {
    const d = state.drones[i];
    d.orbitAngle += dt * (1.7 + i * 0.15);
    d.pos.x = hero.pos.x + Math.cos(d.orbitAngle) * d.orbitRadius;
    d.pos.y = hero.pos.y + Math.sin(d.orbitAngle) * d.orbitRadius;
    if (d.pulseTimer > 0) d.pulseTimer = Math.max(0, d.pulseTimer - dt);
    if (d.lastPingTimer > 0) d.lastPingTimer = Math.max(0, d.lastPingTimer - dt);
    d.cooldown -= dt;
    if (d.cooldown > 0) continue;

    const def = CAVECREW_DEFS[d.kind];
    d.cooldown = Math.max(0.5, def.baseCooldown * Math.pow(0.84, d.level - 1));

    if (d.kind === 'investigator') {
      const hidden = state.enemies.find((e) => !e.revealed) ?? findNearestEnemy(state, d.pos, 420, true);
      if (hidden) {
        hidden.revealed = true;
        hidden.isPriorityFixFirst = true;
        hidden.vulnerableTimer = Math.max(hidden.vulnerableTimer, 4.0);
        d.lastPingPos = { ...hidden.pos };
        d.lastPingTimer = 1.0;
        d.pulseTimer = 0.25;
        spawnBeam(state, d.pos, hidden.pos, 'glint', 'ponytail', 2.5, 0.2, events);
      }
    } else if (d.kind === 'builder') {
      const target = findNearestEnemy(state, d.pos, 380);
      if (target) {
        const dir = normalize(target.pos.x - d.pos.x, target.pos.y - d.pos.y);
        spawnProjectile(state, {
          owner: 'drone',
          kind: 'builder_shot',
          pos: { ...d.pos },
          vel: { x: dir.x * 620, y: dir.y * 620 },
          radius: 6,
          damage: 24 + d.level * 12,
          life: 0.75,
          colorRole: 'emerald',
          isStdlib: true,
        });
        d.pulseTimer = 0.2;
      }
      if (state.core.hp < state.core.maxHp) {
        state.core.hp = Math.min(state.core.maxHp, state.core.hp + 4 * d.level);
        state.core.uptimePct = (state.core.hp / state.core.maxHp) * 100;
      }
    } else {
      // Reviewer drone stamps 🔴 / 🟡 / 🔵 / ❓ sigils!
      const target = findNearestEnemy(state, d.pos, 400);
      if (target) {
        const sigil = SIGIL_CYCLE[(state.tick + d.id) % SIGIL_CYCLE.length];
        target.sigil = sigil;
        target.sigilTimer = 5.0;
        if (sigil === 'bug') target.vulnerableTimer = Math.max(target.vulnerableTimer, 4.0);
        if (sigil === 'risk') target.slowTimer = Math.max(target.slowTimer, 3.5);
        if (sigil === 'nit') target.tauntTimer = Math.max(target.tauntTimer, 3.0);
        if (sigil === 'question') target.stunTimer = Math.max(target.stunTimer, 1.3);
        d.pulseTimer = 0.28;
        events.push({ type: 'MARK', pos: { ...target.pos }, targetId: target.id, sigil, linted: false });
        spawnBeam(state, d.pos, target.pos, 'review_link', sigil === 'none' ? 'neutral' : sigil, 2.5, 0.18, events);
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Updates: Projectiles, Pickups, Hazards, Enemies, Bosses
// ---------------------------------------------------------------------------

export function updateProjectiles(
  state: GameState,
  dt: number,
  grid: SpatialHash<Enemy>,
  rng: SeededRng,
  events: GameEvent[],
): void {
  const hero = state.heroes[state.activeHero];

  for (let i = state.projectiles.length - 1; i >= 0; i--) {
    const p = state.projectiles[i];
    p.life -= dt;
    p.animPhase += dt * 10;

    if (p.life <= 0) {
      state.projectiles.splice(i, 1);
      continue;
    }

    // Singularity gently curves enemy/player projectiles slightly inward.
    if (state.boss && state.boss.active && state.boss.kind === 'infinite_loop_singularity' && p.owner === 'enemy') {
      const n = normalize(state.boss.pos.x - p.pos.x, state.boss.pos.y - p.pos.y);
      p.vel.x += n.x * 24 * dt;
      p.vel.y += n.y * 24 * dt;
    }

    p.pos.x += p.vel.x * dt;
    p.pos.y += p.vel.y * dt;

    // Arena boundary bounce (Rung 2 reuse!) or cull.
    const outX = p.pos.x < -ARENA_HALF_W || p.pos.x > ARENA_HALF_W;
    const outY = p.pos.y < -ARENA_HALF_H || p.pos.y > ARENA_HALF_H;
    if (outX || outY) {
      if (p.bounceCount > 0) {
        if (outX) p.vel.x *= -1;
        if (outY) p.vel.y *= -1;
        p.pos = clampToArena(p.pos, p.radius);
        p.angle = Math.atan2(p.vel.y, p.vel.x);
        p.bounceCount -= 1;
        state.stats.projectilesReused += 1;
      } else {
        state.projectiles.splice(i, 1);
        continue;
      }
    }

    // Player / Core / Drone shots hit Enemies & Boss!
    if (p.owner === 'player' || p.owner === 'core' || p.owner === 'drone') {
      let consumed = false;
      const nearby = grid.queryRadius(p.pos, p.radius + 44);
      for (const e of nearby) {
        if (e.hp <= 0 || p.piercedIds.includes(e.id)) continue;
        const hitR = p.radius + e.radius;
        if (distSq(p.pos, e.pos) > hitR * hitR) continue;
        p.piercedIds.push(e.id);
        applyDamageToEnemy(
          state,
          e,
          p.damage,
          {
            owner: p.owner,
            heroSource: p.heroSource,
            colorRole: p.colorRole,
            isLinter: p.isLinter,
            isStdlib: p.isStdlib,
            isCompression: p.isCompression,
            isNativeDate: p.isNativeDate,
            isExitCondition: p.isExitCondition,
            ignoreArmor: p.kind === 'gold_liner',
          },
          rng,
          events,
        );
        if (p.pierce > 0) {
          p.pierce -= 1;
          state.stats.projectilesReused += 1;
        } else {
          consumed = true;
          break;
        }
      }

      if (!consumed && state.boss && state.boss.active) {
        const b = state.boss;
        // Check Hydra heads first!
        for (const h of b.heads) {
          if (!h.alive || p.piercedIds.includes(h.id)) continue;
          if (distSq(p.pos, h.pos) <= (p.radius + 22) * (p.radius + 22)) {
            p.piercedIds.push(h.id);
            h.hp = Math.max(0, h.hp - p.damage);
            h.hitFlash = 0.12;
            if (h.hp <= 0) {
              h.alive = false;
              h.cauterized = p.isLinter || p.isStdlib;
              b.flawCount = Math.max(0, b.flawCount - 1);
            }
            if (p.pierce > 0) p.pierce -= 1;
            else consumed = true;
            break;
          }
        }
        // Check Boss root segments (Hydra neck / Leviathan root node)!
        for (const seg of b.segments) {
          if (p.piercedIds.includes(seg.id)) continue;
          if (distSq(p.pos, seg.pos) <= (p.radius + seg.radius) * (p.radius + seg.radius)) {
            p.piercedIds.push(seg.id);
            const mult = seg.isRootNode ? 1.65 : 0.85;
            seg.hp = Math.max(0, seg.hp - p.damage * mult);
            seg.hitFlash = 0.12;
            applyDamageToBoss(
              state,
              b,
              p.damage * mult,
              { owner: p.owner, heroSource: p.heroSource, colorRole: p.colorRole, isLinter: p.isLinter, isStdlib: p.isStdlib, isNativeDate: p.isNativeDate, isExitCondition: p.isExitCondition },
              rng,
              events,
            );
            if (seg.isRootNode && seg.hp <= 0 && b.kind === 'bloat_hydra') {
              // Cutting Hydra's root neck vanishes ALL remaining heads!
              for (const h of b.heads) h.alive = false;
            }
            if (p.pierce > 0) p.pierce -= 1;
            else consumed = true;
            break;
          }
        }
        if (!consumed && distSq(p.pos, b.pos) <= (p.radius + b.radius) * (p.radius + b.radius)) {
          p.piercedIds.push(b.id);
          applyDamageToBoss(
            state,
            b,
            p.damage,
            {
              owner: p.owner,
              heroSource: p.heroSource,
              colorRole: p.colorRole,
              isLinter: p.isLinter,
              isStdlib: p.isStdlib,
              isCompression: p.isCompression,
              isNativeDate: p.isNativeDate,
              isExitCondition: p.isExitCondition,
            },
            rng,
            events,
          );
          if (p.pierce > 0) p.pierce -= 1;
          else consumed = true;
        }
      }

      if (consumed) state.projectiles.splice(i, 1);
      continue;
    }

    // Enemy / Boss shots hit Hero or Core!
    if (distSq(p.pos, hero.pos) <= (p.radius + hero.radius) * (p.radius + hero.radius)) {
      applyDamageToHero(state, hero, p.damage, p.pos, rng, events);
      state.projectiles.splice(i, 1);
      continue;
    }
    if (distSq(p.pos, state.core.pos) <= (p.radius + CORE_RADIUS) * (p.radius + CORE_RADIUS)) {
      applyDamageToCore(state, p.damage * 0.75, rng, events);
      state.projectiles.splice(i, 1);
    }
  }
}

export function updatePickups(
  state: GameState,
  dt: number,
  rng: SeededRng,
  events: GameEvent[],
): void {
  const hero = state.heroes[state.activeHero];
  const magnetDist = 115;

  for (let i = state.pickups.length - 1; i >= 0; i--) {
    const k = state.pickups[i];
    k.life -= dt;
    k.bobPhase += dt * 4.2;
    if (k.life <= 0) {
      state.pickups.splice(i, 1);
      continue;
    }

    const d = dist(k.pos, hero.pos);
    if (!k.isMimic && (k.magnetized || d <= magnetDist)) {
      const n = normalize(hero.pos.x - k.pos.x, hero.pos.y - k.pos.y);
      const speed = k.magnetized ? 360 : 250;
      k.pos.x += n.x * speed * dt;
      k.pos.y += n.y * speed * dt;
    }

    if (d <= hero.radius + k.radius + 6) {
      state.pickups.splice(i, 1);
      if (k.isMimic) {
        state.stats.mimicsTouched += 1;
        applyDamageToHero(state, hero, 18, k.pos, rng, events, true);
        events.push({ type: 'MIMIC_BITE', pos: { ...k.pos }, damage: 18 });
        emitBark(state, 'mimic_bite', hero.id, events, 0, true);
        continue;
      }
      events.push({ type: 'PICKUP', pos: { ...k.pos }, kind: k.kind, value: k.value });
      if (k.kind === 'xp_rock') {
        grantXp(state, k.value, rng, events);
        addScore(state, 35, 60);
      } else if (k.kind === 'hp_coffee') {
        hero.hp = Math.min(hero.maxHp, hero.hp + k.value);
        state.core.hp = Math.min(state.core.maxHp, state.core.hp + 15);
        state.core.uptimePct = (state.core.hp / state.core.maxHp) * 100;
      } else if (k.kind === 'warm_cache') {
        state.warmCacheTimer = Math.max(state.warmCacheTimer, WARM_CACHE_BONUS_SEC);
        state.comboTimer = getComboGraceDuration(state);
      } else if (k.kind === 'dep_relic') {
        if (!getModeDef(state.mode).allowDepPickups || state.mutators.includes('no_deps_ironman')) {
          emitBark(state, 'refuse_bloat', 'ponytail', events);
          addScore(state, 200, 300);
        } else {
          state.stats.depRelicsPicked += 1;
          if (state.flags.hasDepShield) {
            state.core.shieldHp = Math.min(280, state.core.shieldHp + 80);
          } else {
            grantDuoUltCharge(state, 18);
          }
        }
      } else if (k.kind === 'pixel_mode') {
        state.pixelModeTimer = 8.0;
        for (const e of state.enemies) {
          applyCompression(state, e, 0.45, events);
        }
      } else if (k.kind === 'native_date') {
        // Fires native <input type="date"> directly at Calendar boss (or nearest enemy) so cap/mobs/spawn-invuln never drop it!
        const nearest = findNearestEnemy(state, hero.pos, 700);
        const targetBoss = state.boss && state.boss.active && !state.boss.defeated ? state.boss : null;
        const targetPos = targetBoss ? targetBoss.pos : nearest?.pos ?? { x: hero.pos.x + 120, y: hero.pos.y };
        const dir = normalize(targetPos.x - hero.pos.x, targetPos.y - hero.pos.y);
        spawnBeam(state, hero.pos, targetPos, 'native_date', 'emerald', 10, 0.35, events);
        if (targetBoss && targetBoss.kind === 'calendar_335') {
          applyDamageToBoss(
            state,
            targetBoss,
            240,
            {
              owner: 'player',
              heroSource: 'ponytail',
              colorRole: 'emerald',
              isStdlib: true,
              isNativeDate: true,
              ignoreArmor: true,
              ignoreInvuln: true,
            },
            rng,
            events,
          );
        } else {
          const shot = spawnProjectile(state, {
            owner: 'player',
            heroSource: 'ponytail',
            kind: 'native_date_shot',
            pos: { ...hero.pos },
            vel: { x: dir.x * 1100, y: dir.y * 1100 },
            radius: 18,
            damage: 240,
            life: 1.2,
            pierce: 16,
            colorRole: 'emerald',
            isStdlib: true,
            isNativeDate: true,
          });
          if (!shot) {
            if (targetBoss) {
              applyDamageToBoss(
                state,
                targetBoss,
                240,
                { owner: 'player', heroSource: 'ponytail', colorRole: 'emerald', isStdlib: true, isNativeDate: true },
                rng,
                events,
              );
            } else if (nearest) {
              applyDamageToEnemy(
                state,
                nearest,
                240,
                { owner: 'player', heroSource: 'ponytail', colorRole: 'emerald', isStdlib: true, isNativeDate: true },
                rng,
                events,
              );
            }
          }
        }
      } else if (k.kind === 'exit_orb') {
        const targetBoss = state.boss && state.boss.active && !state.boss.defeated ? state.boss : null;
        const target = targetBoss ? targetBoss.pos : { x: 0, y: 0 };
        const dir = normalize(target.x - hero.pos.x, target.y - hero.pos.y);
        spawnBeam(state, hero.pos, target, 'gold_liner', 'gold', 8, 0.3, events);
        const shot = spawnProjectile(state, {
          owner: 'player',
          heroSource: hero.id,
          kind: 'exit_bolt',
          pos: { ...hero.pos },
          vel: { x: dir.x * 980, y: dir.y * 980 },
          radius: 14,
          damage: 260,
          life: 1.2,
          pierce: 16,
          colorRole: 'gold',
          isExitCondition: true,
          isStdlib: true,
        });
        if (!shot && targetBoss) {
          applyDamageToBoss(
            state,
            targetBoss,
            260,
            { owner: 'player', heroSource: hero.id, colorRole: 'gold', isExitCondition: true, isStdlib: true },
            rng,
            events,
          );
        }
      } else if (k.kind === 'commit_shard') {
        state.commitsEarned += k.value;
      }
    }
  }
}

export function updateHazards(
  state: GameState,
  dt: number,
  rng: SeededRng,
  events: GameEvent[],
): void {
  const hero = state.heroes[state.activeHero];

  for (let i = state.hazards.length - 1; i >= 0; i--) {
    const h = state.hazards[i];
    h.life -= dt;
    if (h.warmUpTimer > 0) {
      h.warmUpTimer -= dt;
      if (h.warmUpTimer <= 0) {
        h.active = true;
        if (h.kind === 'todo_decoy') {
          // Detonate decoy!
          for (const e of [...state.enemies]) {
            if (dist(e.pos, h.pos) <= h.radius) {
              applyDamageToEnemy(
                state,
                e,
                h.damage,
                { owner: 'player', heroSource: 'ponytail', colorRole: 'ponytail', isLinter: true },
                rng,
                events,
              );
            }
          }
          events.push({ type: 'SHATTER', pos: { ...h.pos }, radius: h.radius, chainCount: 0, damage: h.damage });
          state.hazards.splice(i, 1);
          continue;
        }
      }
    }
    if (h.life <= 0) {
      state.hazards.splice(i, 1);
      continue;
    }
    if (!h.active) continue;

    h.tickAccum += dt;
    if (h.kind === 'wait_for_well' || h.kind === 'vortex') {
      const pull = h.kind === 'wait_for_well' ? 140 : 88;
      if (h.owner === 'core' || h.owner === 'player') {
        for (const e of state.enemies) {
          if (dist(e.pos, h.pos) <= h.radius * 1.45) {
            const n = normalize(h.pos.x - e.pos.x, h.pos.y - e.pos.y);
            e.pos.x += n.x * pull * dt;
            e.pos.y += n.y * pull * dt;
          }
        }
      } else if (dist(hero.pos, h.pos) <= h.radius * 2.2) {
        const n = normalize(h.pos.x - hero.pos.x, h.pos.y - hero.pos.y);
        hero.pos.x += n.x * pull * dt;
        hero.pos.y += n.y * pull * dt;
        clampToArena(hero.pos, hero.radius);
      }
    }

    if (h.tickAccum < h.tickInterval) continue;
    h.tickAccum = 0;

    if (h.owner === 'player' || h.owner === 'core') {
      if (h.damage <= 0) continue;
      for (const e of [...state.enemies]) {
        if (dist(e.pos, h.pos) <= h.radius + e.radius) {
          applyDamageToEnemy(
            state,
            e,
            h.damage,
            { owner: h.owner, colorRole: h.colorRole, isLinter: h.kind === 'shortcut_rune' },
            rng,
            events,
          );
        }
      }
    } else if (h.owner === 'enemy' || h.owner === 'boss') {
      if (h.kind === 'o_n2_wave' || h.kind === 'hedging_ring') {
        // shortcut: fixed 480px ring ceiling keeps wave visuals inside arena bounds; raise if arena dimensions grow
        h.radius = Math.min(480, h.radius + 28);
        const inner = Math.max(0, h.radius - 26);
        const hd = dist(hero.pos, h.pos);
        if (hd <= h.radius && hd >= inner) {
          applyDamageToHero(state, hero, h.damage, h.pos, rng, events);
        }
      } else if (h.kind === 'coupling_laser' && h.endPos) {
        if (state.boss && state.boss.kind === 'spaghetti_leviathan' && state.boss.defeated) {
          state.hazards.splice(i, 1);
          continue;
        }
        const seg = normalize(h.endPos.x - h.pos.x, h.endPos.y - h.pos.y);
        const len = dist(h.pos, h.endPos);
        const rx = hero.pos.x - h.pos.x;
        const ry = hero.pos.y - h.pos.y;
        const along = rx * seg.x + ry * seg.y;
        const perp = Math.abs(rx * -seg.y + ry * seg.x);
        if (along >= 0 && along <= len && perp <= (h.width ?? 10) + hero.radius * 0.6) {
          applyDamageToHero(state, hero, h.damage, h.pos, rng, events);
        }
      } else if (dist(hero.pos, h.pos) <= h.radius) {
        applyDamageToHero(state, hero, h.damage, h.pos, rng, events);
      }
    }
  }
}

export function updateEnemies(
  state: GameState,
  dt: number,
  rng: SeededRng,
  events: GameEvent[],
): void {
  const hero = state.heroes[state.activeHero];

  for (const e of [...state.enemies]) {
    if (e.hp <= 0) continue;
    e.animPhase += dt * 4.5;
    if (e.hitFlash > 0) e.hitFlash = Math.max(0, e.hitFlash - dt);
    if (e.lintedTimer > 0) e.lintedTimer = Math.max(0, e.lintedTimer - dt);
    if (e.slowTimer > 0) e.slowTimer = Math.max(0, e.slowTimer - dt);
    if (e.stunTimer > 0) e.stunTimer = Math.max(0, e.stunTimer - dt);
    if (e.vulnerableTimer > 0) e.vulnerableTimer = Math.max(0, e.vulnerableTimer - dt);
    if (e.tauntTimer > 0) e.tauntTimer = Math.max(0, e.tauntTimer - dt);
    if (e.sigilTimer > 0) {
      e.sigilTimer -= dt;
      if (e.sigilTimer <= 0) e.sigil = 'none';
    }
    if (e.attackCooldown > 0) e.attackCooldown = Math.max(0, e.attackCooldown - dt);
    if (e.shootCooldown > 0) e.shootCooldown = Math.max(0, e.shootCooldown - dt);

    if (e.stunTimer > 0) continue;

    // Dead-Code Phantom stealth toggling (revealed by proximity or Investigator!)
    if (e.kind === 'dead_code_phantom') {
      e.stealthPhase += dt * 1.4;
      const nearHero = dist(e.pos, hero.pos) < 120;
      if (!nearHero && !e.isPriorityFixFirst) {
        e.revealed = Math.sin(e.stealthPhase) > 0.1;
      } else {
        e.revealed = true;
      }
    }

    // Target selection: leeches & golems pressure Core; others duel Hero.
    const wantsCore =
      e.tauntTimer <= 0 &&
      (e.kind === 'boilerplate_golem' || (e.kind === 'token_leech' && distSq(e.pos, state.core.pos) < distSq(e.pos, hero.pos)));
    const targetPos = wantsCore ? state.core.pos : hero.pos;
    const dTarget = dist(e.pos, targetPos);
    const dir = normalize(targetPos.x - e.pos.x, targetPos.y - e.pos.y);
    e.facing = Math.atan2(dir.y, dir.x);

    const speedMult = e.slowTimer > 0 ? 0.55 : 1.0;

    if (e.kind === 'benchmaxxer_turret') {
      // Keeps mid-range and fires spiral/mirrored fluff shots.
      if (dTarget > 270) {
        e.pos.x += dir.x * e.speed * speedMult * dt;
        e.pos.y += dir.y * e.speed * speedMult * dt;
      }
      if (e.shootCooldown <= 0) {
        e.shootCooldown = 2.1;
        for (let k = -1; k <= 1; k++) {
          const a = e.facing + k * 0.24;
          spawnProjectile(state, {
            owner: 'enemy',
            kind: 'mirror_shot',
            pos: { ...e.pos },
            vel: { x: Math.cos(a) * 235, y: Math.sin(a) * 235 },
            radius: 7,
            damage: e.damage,
            life: 2.8,
            colorRole: 'risk',
            isFluff: true,
          });
        }
      }
    } else if (e.kind === 'pleasantry_siren') {
      if (dTarget > 190) {
        e.pos.x += dir.x * e.speed * speedMult * dt;
        e.pos.y += dir.y * e.speed * speedMult * dt;
      }
      if (e.shootCooldown <= 0) {
        e.shootCooldown = 2.6;
        // Shields nearby enemies with polite filler + launches hedging shard.
        for (const ally of state.enemies) {
          if (ally.id !== e.id && dist(e.pos, ally.pos) <= 165) {
            ally.shieldHp = Math.min(ally.maxHp * 0.4, ally.shieldHp + 18);
          }
        }
        spawnProjectile(state, {
          owner: 'enemy',
          kind: 'hedging_shard',
          pos: { ...e.pos },
          vel: { x: dir.x * 200, y: dir.y * 200 },
          radius: 8,
          damage: e.damage,
          life: 3.1,
          colorRole: 'nit',
          isFluff: true,
        });
      }
    } else if (e.kind === 'race_condition_wraith') {
      e.phaseTimer -= dt;
      if (e.phaseTimer <= 0) {
        e.phaseTimer = rng.range(1.6, 2.6);
        const perp = rng.chance(0.5) ? 1 : -1;
        e.pos.x += -dir.y * perp * 68;
        e.pos.y += dir.x * perp * 68;
        clampToArena(e.pos, e.radius);
        // Twin-flicker burst!
        for (const spread of [-0.14, 0.14]) {
          const a = e.facing + spread;
          spawnProjectile(state, {
            owner: 'enemy',
            kind: 'token_bullet',
            pos: { ...e.pos },
            vel: { x: Math.cos(a) * 280, y: Math.sin(a) * 280 },
            radius: 6,
            damage: e.damage,
            life: 2.2,
            colorRole: 'question',
            isFluff: true,
          });
        }
      } else {
        e.pos.x += dir.x * e.speed * speedMult * dt;
        e.pos.y += dir.y * e.speed * speedMult * dt;
      }
    } else {
      e.pos.x += dir.x * e.speed * speedMult * dt;
      e.pos.y += dir.y * e.speed * speedMult * dt;
      if (e.kind === 'boilerplate_golem' && e.shootCooldown <= 0 && dTarget < 340) {
        e.shootCooldown = 3.2;
        spawnProjectile(state, {
          owner: 'enemy',
          kind: 'getter_brick',
          pos: { ...e.pos },
          vel: { x: dir.x * 195, y: dir.y * 195 },
          radius: 10,
          damage: e.damage,
          life: 2.8,
          colorRole: 'neutral',
          isFluff: true,
        });
      }
    }

    clampToArena(e.pos, e.radius);

    // Contact attacks!
    if (e.attackCooldown <= 0) {
      if (dist(e.pos, hero.pos) <= e.radius + hero.radius + 4) {
        e.attackCooldown = 0.85;
        if (e.kind === 'cache_bust_specter') {
          state.warmCacheTimer = 0;
          state.combo = Math.floor(state.combo * 0.4);
          state.comboRank = getComboRank(state.combo);
        }
        applyDamageToHero(state, hero, e.damage, e.pos, rng, events);
      } else if (dist(e.pos, state.core.pos) <= e.radius + CORE_RADIUS + 4) {
        e.attackCooldown = 1.0;
        applyDamageToCore(state, e.damage, rng, events);
      }
    }
  }
}

export function updateBoss(
  state: GameState,
  dt: number,
  rng: SeededRng,
  events: GameEvent[],
): void {
  const b = state.boss;
  if (!b || !b.active || b.defeated) return;

  b.animPhase += dt * 3.0;
  if (b.hitFlash > 0) b.hitFlash = Math.max(0, b.hitFlash - dt);
  if (b.invulnTimer > 0) b.invulnTimer = Math.max(0, b.invulnTimer - dt);
  if (b.phaseTransitionTimer > 0) b.phaseTransitionTimer = Math.max(0, b.phaseTransitionTimer - dt);
  if (b.lintedTimer > 0) b.lintedTimer = Math.max(0, b.lintedTimer - dt);

  if (b.fakeVictoryTriggered && b.fakeVictoryTimer > 0) {
    b.fakeVictoryTimer -= dt;
    if (b.fakeVictoryTimer <= 0) {
      b.fakeVictoryTimer = 0;
      events.push({ type: 'FAKE_VICTORY', active: false, pos: { ...b.pos } });
    }
    return;
  }

  const hero = state.heroes[state.activeHero];
  // Drift smoothly along an orbital figure-8 so fights stay kinetic.
  const targetX = Math.sin(b.animPhase * 0.42) * 260;
  const targetY = -165 + Math.cos(b.animPhase * 0.65) * 95;
  b.pos.x += (targetX - b.pos.x) * Math.min(1, dt * 1.15);
  b.pos.y += (targetY - b.pos.y) * Math.min(1, dt * 1.15);
  clampToArena(b.pos, b.radius + 20);
  keepOutsideCore(b.pos, CORE_RADIUS + b.radius + 40);
  b.facing = Math.atan2(hero.pos.y - b.pos.y, hero.pos.x - b.pos.x);

  // Update Hydra heads or Leviathan coiling segments!
  if (b.kind === 'bloat_hydra') {
    const aliveHeads = b.heads.filter((h) => h.alive);
    for (let i = 0; i < b.heads.length; i++) {
      const h = b.heads[i];
      if (h.hitFlash > 0) h.hitFlash = Math.max(0, h.hitFlash - dt);
      const ang = -Math.PI * 0.78 + (i / Math.max(1, b.heads.length - 1)) * Math.PI * 0.56 + Math.sin(b.animPhase + i) * 0.14;
      h.pos.x = b.pos.x + Math.cos(ang) * 86;
      h.pos.y = b.pos.y + Math.sin(ang) * 58 + 38;
      if (!h.alive) continue;
      h.attackCooldown -= dt;
      if (h.attackCooldown <= 0) {
        h.attackCooldown = Math.max(1.2, 2.7 - b.phase * 0.45);
        const dir = normalize(hero.pos.x - h.pos.x, hero.pos.y - h.pos.y);
        spawnProjectile(state, {
          owner: 'boss',
          kind: 'fluff_orb',
          pos: { ...h.pos },
          vel: { x: dir.x * 235, y: dir.y * 235 },
          radius: 9,
          damage: 14,
          life: 3.0,
          colorRole: 'crimson',
          isFluff: true,
        });
      }
    }
    if (b.segments[0]) {
      b.segments[0].pos.x = b.pos.x;
      b.segments[0].pos.y = b.pos.y + 42;
      if (b.segments[0].hitFlash > 0) b.segments[0].hitFlash = Math.max(0, b.segments[0].hitFlash - dt);
    }
    b.flawCount = aliveHeads.length;
  } else if (b.kind === 'spaghetti_leviathan') {
    for (let i = 0; i < b.segments.length; i++) {
      const seg = b.segments[i];
      if (seg.hitFlash > 0) seg.hitFlash = Math.max(0, seg.hitFlash - dt);
      const tx = i === 0 ? b.pos.x : b.segments[i - 1].pos.x;
      const ty = i === 0 ? b.pos.y : b.segments[i - 1].pos.y;
      const d = dist(seg.pos, { x: tx, y: ty });
      if (d > 38) {
        const n = normalize(tx - seg.pos.x, ty - seg.pos.y);
        seg.pos.x = tx - n.x * 38;
        seg.pos.y = ty - n.y * 38;
      }
    }
  }

  // Singularity vortex pull!
  if (b.kind === 'infinite_loop_singularity') {
    const pull = 36 + b.phase * 18;
    const n = normalize(b.pos.x - hero.pos.x, b.pos.y - hero.pos.y);
    hero.pos.x += n.x * pull * dt;
    hero.pos.y += n.y * pull * dt;
    clampToArena(hero.pos, hero.radius);
    keepOutsideCore(hero.pos, HERO_HITBOX_MIN_DIST_FROM_CORE);
  }

  b.attackTimer -= dt;
  if (b.attackTimer > 0) return;
  b.attackIndex += 1;
  b.loopCount += 1;

  if (b.kind === 'bloat_hydra') {
    b.attackTimer = Math.max(1.15, 2.3 - b.phase * 0.3);
    const dir = normalize(hero.pos.x - b.pos.x, hero.pos.y - b.pos.y);
    for (let k = -b.phase; k <= b.phase; k++) {
      const a = Math.atan2(dir.y, dir.x) + k * 0.2;
      spawnProjectile(state, {
        owner: 'boss',
        kind: 'fluff_orb',
        pos: { ...b.pos },
        vel: { x: Math.cos(a) * 260, y: Math.sin(a) * 260 },
        radius: 9,
        damage: 14,
        life: 3.1,
        colorRole: 'bug',
        isFluff: true,
      });
    }
  } else if (b.kind === 'calendar_335') {
    b.attackTimer = Math.max(1.0, 2.0 - b.phase * 0.28);
    // Throw leap-year calendar grid tiles!
    const count = 4 + b.phase * 2;
    for (let k = 0; k < count; k++) {
      const a = b.facing + (k / count) * Math.PI * 2 + b.attackIndex * 0.3;
      spawnProjectile(state, {
        owner: 'boss',
        kind: 'leap_year_tile',
        pos: { ...b.pos },
        vel: { x: Math.cos(a) * 245, y: Math.sin(a) * 245 },
        radius: 12,
        damage: 15,
        life: 3.2,
        colorRole: 'caveman',
        isFluff: true,
      });
    }
    if (b.attackIndex % 3 === 0) {
      // Spawn another <input type="date"> pickup so the native joke is always discoverable.
      spawnPickup(state, 'native_date', { x: rng.range(-300, 300), y: rng.range(-120, 260) }, 1, { life: 20 });
    }
  } else if (b.kind === 'spaghetti_leviathan') {
    b.attackTimer = Math.max(1.1, 2.1 - b.phase * 0.25);
    if (b.attackIndex % 2 === 0) {
      // Crossing coupling_laser!
      const end = clampToArena({ x: hero.pos.x + rng.range(-80, 80), y: hero.pos.y + rng.range(-80, 80) }, 12);
      spawnHazard(state, {
        kind: 'coupling_laser',
        owner: 'boss',
        pos: { ...b.pos },
        endPos: end,
        radius: 20,
        width: 12,
        damage: 15,
        life: 1.5,
        warmUpTimer: 0.45,
        tickInterval: 0.35,
        colorRole: 'question',
      });
      spawnBeam(state, b.pos, end, 'coupling', 'question', 8, 0.35, events);
    } else {
      for (let k = -2; k <= 2; k++) {
        const a = b.facing + k * 0.28;
        spawnProjectile(state, {
          owner: 'boss',
          kind: 'call_graph_dart',
          pos: { ...b.pos },
          vel: { x: Math.cos(a) * 265, y: Math.sin(a) * 265 },
          radius: 8,
          damage: 13,
          life: 2.9,
          colorRole: 'emerald',
          isFluff: true,
        });
      }
    }
  } else {
    // infinite_loop_singularity
    b.attackTimer = Math.max(0.85, 1.8 - b.phase * 0.25);
    const ringCount = 6 + b.phase * 2;
    for (let k = 0; k < ringCount; k++) {
      const a = (k / ringCount) * Math.PI * 2 + b.loopCount * 0.37;
      spawnProjectile(state, {
        owner: 'boss',
        kind: 'token_bullet',
        pos: { ...b.pos },
        vel: { x: Math.cos(a) * (215 + b.phase * 25), y: Math.sin(a) * (215 + b.phase * 25) },
        radius: 8,
        damage: 15,
        life: 3.4,
        colorRole: k % 2 === 0 ? 'crimson' : 'question',
        isFluff: true,
      });
    }
    if (b.attackIndex % 3 === 0) {
      spawnHazard(state, {
        kind: 'o_n2_wave',
        owner: 'boss',
        pos: { ...b.pos },
        radius: 65,
        damage: 14,
        life: 1.9,
        tickInterval: 0.28,
        colorRole: 'crimson',
      });
    }
  }
}

// ---------------------------------------------------------------------------
// Upgrade Card Application
// ---------------------------------------------------------------------------

export function installCoreModule(state: GameState, kind: CoreModuleKind): void {
  const existing = state.core.sockets.find((s) => s.kind === kind);
  if (existing) {
    existing.level += 1;
    existing.active = true;
    return;
  }
  const empty = state.core.sockets.find((s) => !s.active || s.kind === null);
  if (empty) {
    empty.kind = kind;
    empty.level = 1;
    empty.active = true;
    empty.cooldown = 0.4;
    empty.maxCooldown = CORE_MODULE_DEFS[kind].baseCooldown;
  } else {
    state.core.sockets[0].level += 1;
  }
}

export function addCavecrewDrone(state: GameState, kind: 'investigator' | 'builder' | 'reviewer'): void {
  const existing = state.drones.find((d) => d.kind === kind);
  if (existing) {
    existing.level += 1;
    return;
  }
  if (state.drones.length >= MAX_DRONES) return;
  const def = CAVECREW_DEFS[kind];
  const hero = state.heroes[state.activeHero];
  state.drones.push({
    id: allocEntityId(state),
    kind,
    pos: { x: hero.pos.x + def.orbitRadius, y: hero.pos.y },
    orbitAngle: state.drones.length * ((Math.PI * 2) / 3),
    orbitRadius: def.orbitRadius,
    cooldown: 0.5,
    level: 1,
    targetId: null,
    pulseTimer: 0,
    lastPingPos: null,
    lastPingTimer: 0,
  });
}

export function applyUpgradeCard(
  state: GameState,
  card: UpgradeCard,
  rng: SeededRng,
  events: GameEvent[],
): void {
  state.acquiredUpgrades[card.id] = (state.acquiredUpgrades[card.id] ?? 0) + 1;
  if (card.kind === 'evolution' && !state.acquiredEvolutions.includes(card.id)) {
    state.acquiredEvolutions.push(card.id);
  }
  if (card.kind === 'rung' && card.rungLevel) {
    const rung = clamp(card.rungLevel, 1, 6) as 1 | 2 | 3 | 4 | 5 | 6;
    if (rung > state.ladderRung) state.ladderRung = rung;
    if (rung === 1) state.flags.hasEraseSpawn = true;
    if (rung === 2) state.flags.hasReuseBeam = true;
    if (rung === 3) state.flags.hasStdlibPassive = true;
    if (rung === 4) state.flags.hasDepShield = true;
    if (rung === 5) state.flags.hasGoldOneLiner = true;
    if (rung === 6) state.flags.hasExecuteThreshold = true;
    const h = state.heroes[state.activeHero];
    events.push({ type: 'RUNG_UNLOCK', rung, pos: { ...h.pos } });
    emitBark(state, 'rung_up', state.activeHero, events, rung);
  }
  if (card.coreModule) {
    installCoreModule(state, card.coreModule);
  }
  if (card.cavecrewKind) {
    addCavecrewDrone(state, card.cavecrewKind);
  }
  if (card.id === 'stat_coffee_iv') {
    for (const h of Object.values(state.heroes)) {
      h.maxHp += 25;
      h.hp = Math.min(h.maxHp, Math.round(h.hp + h.maxHp * 0.35));
    }
  } else if (card.id === 'stat_shortcut_ledger') {
    state.debt.capacity = Math.min(MAX_DEBT_ENTRIES, state.debt.capacity + 2);
  } else if (card.id === 'relic_native_date') {
    const h = state.heroes[state.activeHero];
    spawnPickup(state, 'native_date', { x: h.pos.x + rng.range(-60, 60), y: h.pos.y + rng.range(-60, 60) }, 1, { life: 28 });
  }
  events.push({ type: 'DRAFT_PICK', cardId: card.id, kind: card.kind, rarity: card.rarity });
}
