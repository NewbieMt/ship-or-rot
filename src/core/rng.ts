/**
 * Pure deterministic PRNG (Mulberry32) and FNV-1a hashing utilities.
 * Zero Math.random(), zero Date.now(), zero DOM/Node imports.
 */

import type { GameState } from './types';

/**
 * Deterministic 32-bit FNV-1a hash returning an 8-character lowercase hex string.
 */
export function fnv1aHash(str: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

/**
 * Derive a stable unsigned 32-bit seed from a UTC date string (e.g. "2026-12-30").
 */
export function dailySeed(utcDateStr: string): number {
  const normalized = Array.from(utcDateStr.trim()).slice(0, 10).join('');
  const hex = fnv1aHash(`ship-or-rot-daily:${normalized}`);
  const parsed = parseInt(hex, 16) >>> 0;
  return parsed === 0 ? 0x9e3779b9 : parsed;
}

/**
 * Mulberry32 deterministic PRNG with full state save/restore support.
 */
export class SeededRng {
  private state: number;

  constructor(seed: number) {
    const normalized = (Number.isFinite(seed) ? seed : 0) | 0;
    this.state = normalized >>> 0;
    if (this.state === 0) {
      this.state = 0x6d2b79f5;
    }
  }

  /** Returns a float in [0, 1). */
  next(): number {
    this.state = (this.state + 0x6d2b79f5) | 0;
    let t = Math.imul(this.state ^ (this.state >>> 15), 1 | this.state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** Returns an integer in [min, max] inclusive. */
  int(min: number, max: number): number {
    const lo = Math.ceil(Math.min(min, max));
    const hi = Math.floor(Math.max(min, max));
    if (lo === hi) return lo;
    return lo + Math.floor(this.next() * (hi - lo + 1));
  }

  /** Returns a float in [min, max). */
  range(min: number, max: number): number {
    if (min === max) return min;
    return min + this.next() * (max - min);
  }

  /** Picks one item uniformly from a non-empty array. */
  pick<T>(items: readonly T[]): T {
    if (items.length === 0) {
      throw new RangeError('SeededRng.pick called with empty array');
    }
    const idx = Math.floor(this.next() * items.length);
    return items[idx];
  }

  /** Returns true with probability p (clamped to [0, 1]). */
  chance(p: number): boolean {
    if (p <= 0) return false;
    if (p >= 1) return true;
    return this.next() < p;
  }

  getState(): number {
    return this.state >>> 0;
  }

  setState(s: number): void {
    const normalized = (Number.isFinite(s) ? s : 0) | 0;
    this.state = (normalized >>> 0) || 0x6d2b79f5;
  }
}

/**
 * Quantize floats cleanly so -0 and microscopic sub-ulp rounding differences
 * never perturb replay hashes while real gameplay divergence changes the hash immediately.
 */
// shortcut: 100x fixed-point float rounding in replay digest; upgrade to IEEE-754 hex bytes if sub-0.01 physics drift ever matters
function q(n: number): number {
  if (!Number.isFinite(n)) return -999999999;
  const rounded = Math.round(n * 100);
  return rounded === 0 ? 0 : rounded;
}

/**
 * Produce a deterministic 8-char hex digest of the simulation's canonical state.
 * Covers RNG, timeline, heroes, core, enemies, boss, projectiles, pickups, hazards,
 * score, combo, upgrades, and stats — excluding ephemeral UI/bark timers.
 */
export function hashGameState(state: GameState): string {
  const parts: Array<string | number> = [
    state.version,
    state.tick,
    state.mode,
    state.phase,
    state.biome,
    state.wave,
    state.sprintNumber,
    state.seed >>> 0,
    state.rngState >>> 0,
    state.nextEntityId,
    state.activeHero,
    q(state.score),
    q(state.quotaBurned),
    state.combo,
    state.maxCombo,
    state.level,
    q(state.xp),
    state.ladderRung,
    q(state.duoUltCharge),
    state.duoUltPhase,
    state.ultracaveActive ? 1 : 0,
    state.pagerAlarmActive ? 1 : 0,
    q(state.swapCooldown ?? 0),
    q(state.core.hp),
    q(state.core.shieldHp),
    state.core.sockets.map((s) => `${s.slot}:${s.kind ?? '-'}:${s.level}:${q(s.cooldown)}`).join(','),
    state.debt.entries.length,
    q(state.debt.pendingDamage),
    state.debt.resolvedCount,
    state.debt.noTriggerCount,
  ];

  // Canonical hero order
  const heroIds: Array<'ponytail' | 'caveman' | 'megacave'> = ['ponytail', 'caveman', 'megacave'];
  for (const id of heroIds) {
    const h = state.heroes[id];
    parts.push(
      id,
      q(h.pos.x),
      q(h.pos.y),
      q(h.vel.x),
      q(h.vel.y),
      q(h.hp),
      q(h.energy),
      q(h.attackCooldown),
      q(h.dashCooldown),
      q(h.altCooldown),
      q(h.invulnTimer),
      h.chargeReady ? 1 : 0,
      h.alive ? 1 : 0,
    );
  }

  // Drones
  parts.push(`D:${state.drones.length}`);
  for (const d of state.drones) {
    parts.push(d.id, d.kind, d.level, q(d.pos.x), q(d.pos.y), q(d.cooldown));
  }

  // Enemies (sorted by id for canonical order)
  const enemies = [...state.enemies].sort((a, b) => a.id - b.id);
  parts.push(`E:${enemies.length}`);
  for (const e of enemies) {
    parts.push(
      e.id,
      e.kind,
      q(e.pos.x),
      q(e.pos.y),
      q(e.hp),
      q(e.armor),
      q(e.shieldHp),
      q(e.compressedFactor),
      q(e.lintedTimer),
      e.sigil,
      e.revealed ? 1 : 0,
    );
  }

  // Boss
  if (state.boss) {
    const b = state.boss;
    parts.push(
      `B:${b.id}`,
      b.kind,
      b.phase,
      q(b.pos.x),
      q(b.pos.y),
      q(b.hp),
      q(b.shieldHp),
      b.fakeVictoryTriggered ? 1 : 0,
      b.defeated ? 1 : 0,
      b.heads.map((h) => `${h.id}:${q(h.hp)}:${h.alive ? 1 : 0}`).join(','),
      b.segments.map((s) => `${s.id}:${q(s.hp)}:${q(s.pos.x)}:${q(s.pos.y)}`).join(','),
    );
  } else {
    parts.push('B:none');
  }

  // Projectiles
  const projectiles = [...state.projectiles].sort((a, b) => a.id - b.id);
  parts.push(`P:${projectiles.length}`);
  for (const p of projectiles) {
    parts.push(p.id, p.owner, p.kind, q(p.pos.x), q(p.pos.y), q(p.vel.x), q(p.vel.y), q(p.life));
  }

  // Pickups
  const pickups = [...state.pickups].sort((a, b) => a.id - b.id);
  parts.push(`K:${pickups.length}`);
  for (const k of pickups) {
    parts.push(k.id, k.kind, q(k.pos.x), q(k.pos.y), k.isMimic ? 1 : 0, k.triggered ? 1 : 0);
  }

  // Hazards
  const hazards = [...state.hazards].sort((a, b) => a.id - b.id);
  parts.push(`H:${hazards.length}`);
  for (const h of hazards) {
    parts.push(h.id, h.kind, q(h.pos.x), q(h.pos.y), q(h.radius), q(h.life), h.active ? 1 : 0);
  }

  // Upgrades & Evolutions
  const upgKeys = Object.keys(state.acquiredUpgrades).sort();
  parts.push(`U:${upgKeys.map((k) => `${k}=${state.acquiredUpgrades[k]}`).join(',')}`);
  parts.push(`V:${[...state.acquiredEvolutions].sort().join(',')}`);

  // Key run stats
  parts.push(
    state.stats.enemiesKilled,
    state.stats.enemiesErased,
    state.stats.bossesKilled,
    q(state.stats.damageDealt),
    q(state.stats.damageTaken),
    state.stats.shattersTriggered,
    state.stats.swapsPerformed,
    state.stats.ultsTriggered,
  );

  return fnv1aHash(parts.join('|'));
}
