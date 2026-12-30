/**
 * Pure deterministic simulation loop, AI attract/soak bot, RLE replay encoder/decoder,
 * replay verifier, and opt-in debug jump helper.
 *
 * ZERO DOM, Canvas, Audio, window, document, Math.random(), or Date.now().
 */

import {
  addCavecrewDrone,
  allocEntityId,
  applyDamageToHero,
  applyUpgradeCard,
  clamp,
  clampToArena,
  dist,
  emitBark,
  fireHeroAltSkill,
  fireHeroPrimary,
  installCoreModule,
  keepOutsideCore,
  normalize,
  performHeroDash,
  performTagSwap,
  rebuildEnemyGrid,
  safeNum,
  spawnBoss,
  spawnEnemy,
  spawnPickup,
  triggerDuoUlt,
  updateBoss,
  updateCavecrewDrones,
  updateCombo,
  updateCoreSockets,
  updateDebtLedger,
  updateDuoUlt,
  updateEnemies,
  updateHazards,
  updatePickups,
  updateProjectiles,
} from './combat';
import {
  BASE_XP_TO_NEXT,
  CORE_MAX_HP,
  CORE_RADIUS,
  CORE_SOCKET_POSITIONS,
  DEBT_BASE_CAPACITY,
  DUO_ULT_MAX_CHARGE,
  FIXED_DT,
  HERO_BENCH_ENERGY_REGEN_PER_SEC,
  HERO_BENCH_HP_REGEN_PER_SEC,
  HERO_DASH_SPEED_MULT,
  HERO_HITBOX_MIN_DIST_FROM_CORE,
  HERO_SPAWN_OFFSET_X,
  INPUT_BUFFER_WINDOW,
  LINTED_DURATION_SEC,
  PONYTAIL_STILL_CHARGE_SEC,
  STATE_VERSION,
} from './constants';
import {
  ENDLESS_MUTATORS,
  getBiomeForWave,
  getModeDef,
  getWaveSchedule,
} from './content/biomes';
import { createHeroState, getHeroDef } from './content/heroes';
import { rollDraftCards } from './content/upgrades';
import { computeMetaHash } from './meta';
import { SeededRng, hashGameState } from './rng';
import type {
  BotStyle,
  CoreSocket,
  DebugJumpTarget,
  EndlessMutatorId,
  GameEvent,
  GameState,
  HeroId,
  InputFrame,
  MetaBonuses,
  ReplayData,
  SeedConfig,
} from './types';

export type DebugJumpStringTarget =
  | 'wave_clear'
  | 'draft'
  | 'ult_ready'
  | 'boss_hydra'
  | 'boss_calendar'
  | 'boss_leviathan'
  | 'boss_singularity'
  | 'fake_victory'
  | 'summary_victory'
  | 'summary_gameover'
  | 'grant_commits'
  | 'unlock_megacave'
  | 'linted_cluster';

function createEmptySockets(): [CoreSocket, CoreSocket, CoreSocket, CoreSocket] {
  return [0, 1, 2, 3].map((slot) => ({
    slot: slot as 0 | 1 | 2 | 3,
    kind: null,
    level: 0,
    pos: { ...CORE_SOCKET_POSITIONS[slot] },
    cooldown: 0,
    maxCooldown: 2,
    targetId: null,
    pulseTimer: 0,
    active: false,
  })) as [CoreSocket, CoreSocket, CoreSocket, CoreSocket];
}

export function createInitialState(config: SeedConfig): GameState {
  const rng = new SeededRng(config.seed);
  const modeDef = getModeDef(config.mode);
  const bonuses = config.metaBonuses;
  const startHero: HeroId = config.heroStart ?? 'ponytail';
  const megacaveUnlocked = Boolean(config.customModifiers?.megacaveMode || startHero === 'megacave');
  const coreMaxHp = Math.round(CORE_MAX_HP * (1 + Math.max(0, bonuses.coreHpBonusPct) / 100));
  const firstSched = getWaveSchedule(1, config.mode);
  const initialMutators: EndlessMutatorId[] = config.mutators ? [...config.mutators] : [];

  const state: GameState = {
    version: STATE_VERSION,
    tick: 0,
    elapsedSec: 0,
    mode: config.mode,
    phase: 'playing',
    biome: firstSched.biome,
    wave: 1,
    maxWaves: modeDef.targetWaves,
    waveTimer: 0,
    waveEnemiesRemaining: firstSched.enemyCount,
    waveEnemiesSpawned: 0,
    waveEnemiesTotal: firstSched.enemyCount,
    waveClearDelay: 0,
    spawnTimer: 0.35,
    sprintNumber: 404,
    mutators: initialMutators,
    seed: (Number.isFinite(config.seed) ? config.seed : 1) >>> 0 || 1,
    dateKey: config.dateKey,
    rngState: rng.getState(),
    nextEntityId: 1,
    lang: config.lang ?? 'en',
    voiceMode: config.voiceMode ?? 'caveman',

    activeHero: startHero,
    heroes: {
      ponytail: createHeroState('ponytail', bonuses, startHero === 'ponytail', HERO_SPAWN_OFFSET_X, 0),
      caveman: createHeroState('caveman', bonuses, startHero === 'caveman', -HERO_SPAWN_OFFSET_X, 0),
      megacave: createHeroState('megacave', bonuses, startHero === 'megacave', 0, HERO_SPAWN_OFFSET_X * 0.85),
    },
    megacaveUnlocked,
    core: {
      pos: { x: 0, y: 0 },
      radius: CORE_RADIUS,
      hp: coreMaxHp,
      maxHp: coreMaxHp,
      uptimePct: 100,
      sockets: createEmptySockets(),
      hitFlash: 0,
      pulsePhase: 0,
      bonfireHeat: 18,
      shieldTimer: 0,
      shieldHp: 0,
    },
    debt: {
      entries: [],
      pendingDamage: 0,
      resolvedCount: 0,
      noTriggerCount: 0,
      rotDamageTaken: 0,
      capacity: DEBT_BASE_CAPACITY + (bonuses.debtCapacityBonus ?? 0),
    },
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
    quotaTarget: modeDef.quotaTarget,
    quotaOverload: false,
    commitsEarned: 0,
    xp: 0,
    xpToNext: BASE_XP_TO_NEXT,
    level: 1,
    ladderRung: bonuses.startRung === 1 ? 1 : 0,

    ultracaveActive: modeDef.ultraHudDefault,
    ultracaveTimer: 0,
    pixelModeTimer: 0,
    pagerAlarmActive: false,
    pagerAlarmTimer: 0,

    hitstopTimer: 0,
    slowMoTimer: 0,
    screenFlashTimer: 0,
    screenFlashColor: '#FFFFFF',
    swapFlashTimer: 0,
    swapCooldown: 0,

    duoUltTimer: 0,
    duoUltPhase: 0,
    duoUltClusterPos: { x: 0, y: 0 },
    duoUltKilledCount: 0,
    duoUltCharge: 25,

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
      hasEraseSpawn: bonuses.startRung === 1,
      hasReuseBeam: false,
      hasDepShield: false,
      megacaveActive: megacaveUnlocked && startHero === 'megacave',
      debugUsed: false,
    },
    inputBuffer: {
      swapTimer: 0,
      dashTimer: 0,
      altTimer: 0,
      ultTimer: 0,
    },
    metaBonuses: { ...bonuses },
    activeBark: null,
    unlockedAchievementsThisRun: [],
    recentKillTick: -999,
    enemyWaveInitialHp: 0,
    enemyWaveCompressedHp: 0,
  };

  if (bonuses.startSocket) {
    installCoreModule(state, bonuses.startSocket);
  }
  if (bonuses.startDrone) {
    addCavecrewDrone(state, bonuses.startDrone);
  }
  // In attract mode, showcase a turret & drone immediately for rich visual drama!
  if (config.mode === 'attract') {
    installCoreModule(state, 'test_summary');
    addCavecrewDrone(state, 'reviewer');
    state.duoUltCharge = 65;
    state.ladderRung = 2;
    state.flags.hasReuseBeam = true;
    state.flags.hasEraseSpawn = true;
  }

  state.rngState = rng.getState();
  return state;
}

// ---------------------------------------------------------------------------
// Wave & Spawn Orchestration
// ---------------------------------------------------------------------------

function pickWaveSpawnPos(rng: SeededRng): { x: number; y: number } {
  const edge = rng.int(0, 3);
  if (edge === 0) return { x: rng.range(-660, 660), y: -408 };
  if (edge === 1) return { x: rng.range(-660, 660), y: 408 };
  if (edge === 2) return { x: -676, y: rng.range(-396, 396) };
  return { x: 676, y: rng.range(-396, 396) };
}

function beginWave(state: GameState, wave: number, rng: SeededRng, events: GameEvent[]): void {
  const prevBiome = state.biome;
  const sched = getWaveSchedule(wave, state.mode);
  state.wave = wave;
  state.biome = sched.biome;
  state.waveTimer = 0;
  state.waveEnemiesSpawned = 0;
  const surgeMult = state.mutators.includes('o_n2_surge') ? 1.25 : 1.0;
  state.waveEnemiesTotal = Math.round(sched.enemyCount * surgeMult);
  state.waveEnemiesRemaining = state.waveEnemiesTotal;
  state.waveClearDelay = 0;
  state.spawnTimer = 0.25;
  state.enemyWaveInitialHp = 0;
  state.enemyWaveCompressedHp = 0;
  state.stats.waveFiredProjectile = false;

  if (state.mode === 'endless' && wave > 10) {
    state.sprintNumber = 404 + (wave - 11);
    if ((wave - 10) % 3 === 1 && state.mutators.length < 4) {
      const pool = ENDLESS_MUTATORS.filter((m) => !state.mutators.includes(m.id));
      if (pool.length > 0) state.mutators.push(rng.pick(pool).id);
    }
  }

  if (prevBiome !== state.biome) {
    events.push({ type: 'BIOME_CHANGE', from: prevBiome, to: state.biome });
  }
  events.push({
    type: 'WAVE_START',
    wave: state.wave,
    biome: state.biome,
    sprintNumber: state.sprintNumber,
    mutators: [...state.mutators],
  });

  if (sched.boss) {
    spawnBoss(state, sched.boss, rng, events);
  } else if (
    sched.secretBossChance &&
    !state.flags.calendarSpawned &&
    !state.boss &&
    rng.chance(sched.secretBossChance)
  ) {
    spawnBoss(state, 'calendar_335', rng, events);
  }
}

function updateWaveSpawning(state: GameState, dt: number, rng: SeededRng, events: GameEvent[]): void {
  const modeDef = getModeDef(state.mode);
  const sched = getWaveSchedule(state.wave, state.mode);
  state.waveTimer += dt;

  // On wave 1 tick 1, emit initial start bark & wave start event (and boss if boss_rush).
  if (state.tick === 1) {
    emitBark(state, 'start', state.activeHero, events, 0, true);
    events.push({
      type: 'WAVE_START',
      wave: state.wave,
      biome: state.biome,
      sprintNumber: state.sprintNumber,
      mutators: [...state.mutators],
    });
    if (sched.boss && !state.boss) {
      spawnBoss(state, sched.boss, rng, events);
    }
  }

  const remainingToSpawn = state.waveEnemiesTotal - state.waveEnemiesSpawned;
  if (remainingToSpawn > 0 && state.enemies.length < sched.maxConcurrent) {
    state.spawnTimer -= dt;
    if (state.spawnTimer <= 0) {
      const tempoMult = state.mutators.includes('cavecrew_swarm') ? 1.2 : 1.0;
      state.spawnTimer = sched.spawnIntervalSec / Math.max(0.25, modeDef.spawnRateMult * tempoMult);
      const kind = rng.pick(sched.enemyPool);
      const pos = pickWaveSpawnPos(rng);
      const elite = state.wave >= 2 && rng.chance(0.14);
      spawnEnemy(state, kind, pos, rng, events, { elite });
      state.waveEnemiesSpawned += 1;
    }
  }

  state.waveEnemiesRemaining = Math.max(0, state.waveEnemiesTotal - state.waveEnemiesSpawned) + state.enemies.length;

  const bossAlive = Boolean(state.boss && state.boss.active && !state.boss.defeated);
  if (remainingToSpawn <= 0 && state.enemies.length === 0 && !bossAlive) {
    if (state.waveClearDelay <= 0) {
      state.waveClearDelay = 0.75;
      if (!state.stats.waveFiredProjectile) {
        state.stats.waveClearedNoProjectile = true;
      }
      const bonus = 600 * state.wave;
      state.score += bonus;
      state.commitsEarned += state.wave >= 3 ? 6 : 4;
      events.push({ type: 'WAVE_CLEAR', wave: state.wave, bonusScore: bonus });
      // Slight breather heal + warm cache preservation!
      state.warmCacheTimer = Math.max(state.warmCacheTimer, 4.0);
    } else {
      state.waveClearDelay -= dt;
      if (state.waveClearDelay <= 0) {
        if (!modeDef.endless && state.wave >= state.maxWaves) {
          if (state.quotaOverload) state.stats.quotaOverloadSurvived = true;
          state.phase = 'victory';
          emitBark(state, 'victory', state.activeHero, events, 0, true);
          events.push({ type: 'VICTORY', score: state.score, wave: state.wave, tick: state.tick });
          return;
        }
        state.boss = null;
        beginWave(state, state.wave + 1, rng, events);
      }
    }
  }

  // Time-limited modes (`quota_burn`, `ultracave_blitz`)
  if (modeDef.timeLimitSec && state.elapsedSec >= modeDef.timeLimitSec) {
    if (state.quotaOverload) state.stats.quotaOverloadSurvived = true;
    state.phase = 'victory';
    emitBark(state, 'victory', state.activeHero, events, 0, true);
    events.push({ type: 'VICTORY', score: state.score, wave: state.wave, tick: state.tick });
  }
}

// ---------------------------------------------------------------------------
// Main Simulation Step
// ---------------------------------------------------------------------------

export function step(state: GameState, rawInput: InputFrame, dt: number): GameEvent[] {
  const events: GameEvent[] = [];
  const stepDt = clamp(safeNum(dt, FIXED_DT), 0, 0.05);
  const input = quantizeInputFrame(rawInput);
  const rng = new SeededRng(state.rngState);

  // Decay transient UI/bark/flash timers even during draft/hitstop.
  if (state.activeBark) {
    state.activeBark.timer -= stepDt;
    if (state.activeBark.timer <= 0) state.activeBark = null;
  }
  if (state.screenFlashTimer > 0) state.screenFlashTimer = Math.max(0, state.screenFlashTimer - stepDt);
  if (state.swapFlashTimer > 0) state.swapFlashTimer = Math.max(0, state.swapFlashTimer - stepDt);
  if ((state.swapCooldown ?? 0) > 0) state.swapCooldown = Math.max(0, (state.swapCooldown ?? 0) - stepDt);
  if (state.core.hitFlash > 0) state.core.hitFlash = Math.max(0, state.core.hitFlash - stepDt);
  if (state.pixelModeTimer > 0) state.pixelModeTimer = Math.max(0, state.pixelModeTimer - stepDt);
  if (state.ultracaveTimer > 0) {
    state.ultracaveTimer = Math.max(0, state.ultracaveTimer - stepDt);
    if (state.ultracaveTimer <= 0 && !getModeDef(state.mode).ultraHudDefault) state.ultracaveActive = false;
  }

  // Handle draft pick if paused on draft screen.
  if (state.phase === 'draft') {
    if (
      (input.draftPick === 1 || input.draftPick === 2 || input.draftPick === 3) &&
      state.pendingDraftCards.length > 0
    ) {
      const idx = Math.min(state.pendingDraftCards.length - 1, input.draftPick - 1);
      const picked = state.pendingDraftCards[idx];
      if (picked) {
        applyUpgradeCard(state, picked, rng, events);
        state.pendingDraftCards = [];
        state.draftsCompleted += 1;
        state.phase = 'playing';
      }
      state.rngState = rng.getState();
    }
    return events;
  }

  if (state.phase !== 'playing') {
    state.rngState = rng.getState();
    return events;
  }

  // Brief hitstop freeze for juicy impacts.
  if (state.hitstopTimer > 0) {
    state.hitstopTimer = Math.max(0, state.hitstopTimer - stepDt);
    state.rngState = rng.getState();
    return events;
  }

  state.tick += 1;
  state.elapsedSec += stepDt;
  state.core.pulsePhase += stepDt * 3.2;
  state.core.bonfireHeat = clamp(
    (state.quotaBurned / Math.max(1, state.quotaTarget)) * 100,
    12,
    100,
  );
  if (state.pagerAlarmActive) {
    state.pagerAlarmTimer += stepDt;
    state.stats.pagerSurvivedSec += stepDt;
  }

  // Input buffer timers (120ms forgiving window).
  if (input.swap) state.inputBuffer.swapTimer = INPUT_BUFFER_WINDOW;
  else state.inputBuffer.swapTimer = Math.max(0, state.inputBuffer.swapTimer - stepDt);
  if (input.dash) state.inputBuffer.dashTimer = INPUT_BUFFER_WINDOW;
  else state.inputBuffer.dashTimer = Math.max(0, state.inputBuffer.dashTimer - stepDt);
  if (input.altSkill) state.inputBuffer.altTimer = INPUT_BUFFER_WINDOW;
  else state.inputBuffer.altTimer = Math.max(0, state.inputBuffer.altTimer - stepDt);
  if (input.ult) state.inputBuffer.ultTimer = INPUT_BUFFER_WINDOW;
  else state.inputBuffer.ultTimer = Math.max(0, state.inputBuffer.ultTimer - stepDt);

  // Decay cosmetic beams & decals.
  for (let i = state.beams.length - 1; i >= 0; i--) {
    state.beams[i].life -= stepDt;
    if (state.beams[i].life <= 0) state.beams.splice(i, 1);
  }
  for (let i = state.decals.length - 1; i >= 0; i--) {
    state.decals[i].life -= stepDt;
    if (state.decals[i].life <= 0) state.decals.splice(i, 1);
  }

  // Benched heroes regenerate HP & energy!
  for (const h of Object.values(state.heroes)) {
    h.animPhase += stepDt * 6;
    if (h.hitFlash > 0) h.hitFlash = Math.max(0, h.hitFlash - stepDt);
    if (h.recoil > 0) h.recoil = Math.max(0, h.recoil - stepDt);
    if (h.invulnTimer > 0) h.invulnTimer = Math.max(0, h.invulnTimer - stepDt);
    if (h.glintTimer > 0) h.glintTimer = Math.max(0, h.glintTimer - stepDt);
    if (h.clubSwingTimer > 0) h.clubSwingTimer = Math.max(0, h.clubSwingTimer - stepDt);
    if (h.attackCooldown > 0) h.attackCooldown = Math.max(0, h.attackCooldown - stepDt);
    if (h.altCooldown > 0) h.altCooldown = Math.max(0, h.altCooldown - stepDt);
    if (h.dashCooldown > 0) h.dashCooldown = Math.max(0, h.dashCooldown - stepDt);
    if (!h.active && h.alive) {
      h.hp = Math.min(h.maxHp, h.hp + HERO_BENCH_HP_REGEN_PER_SEC * stepDt);
      h.energy = Math.min(h.maxEnergy, h.energy + HERO_BENCH_ENERGY_REGEN_PER_SEC * stepDt);
    }
  }

  // Duo Ultimate override step
  if (state.duoUltPhase !== 0) {
    updateDuoUlt(state, stepDt, rng, events);
    state.rngState = rng.getState();
    return events;
  }

  // Consume buffered Ult / Swap
  if (state.inputBuffer.ultTimer > 0 && state.duoUltCharge >= DUO_ULT_MAX_CHARGE) {
    if (triggerDuoUlt(state, events)) {
      state.inputBuffer.ultTimer = 0;
      state.rngState = rng.getState();
      return events;
    }
  }
  if (state.inputBuffer.swapTimer > 0 && (state.swapCooldown ?? 0) <= 0) {
    performTagSwap(state, undefined, rng, events);
    state.inputBuffer.swapTimer = 0;
  }

  const hero = state.heroes[state.activeHero];
  const heroDef = getHeroDef(hero.id);
  const moveX = clamp(safeNum(input.moveX, 0), -1, 1);
  const moveY = clamp(safeNum(input.moveY, 0), -1, 1);
  const moving = Math.abs(moveX) + Math.abs(moveY) > 0.08;

  if (state.inputBuffer.dashTimer > 0 && hero.dashCooldown <= 0) {
    performHeroDash(state, hero, { x: moveX, y: moveY }, events);
    state.inputBuffer.dashTimer = 0;
  }

  // Hero Movement
  const speed = heroDef.speed * (1 + state.metaBonuses.moveSpeedPct / 100);
  if (hero.dashTimer > 0) {
    hero.dashTimer = Math.max(0, hero.dashTimer - stepDt);
    hero.vel.x = hero.dashDir.x * speed * HERO_DASH_SPEED_MULT;
    hero.vel.y = hero.dashDir.y * speed * HERO_DASH_SPEED_MULT;
    hero.stillTimer = 0;
  } else if (moving) {
    const n = normalize(moveX, moveY);
    hero.vel.x = n.x * speed;
    hero.vel.y = n.y * speed;
    hero.stillTimer = Math.max(0, hero.stillTimer - stepDt * 3);
    hero.chargeReady = false;
  } else {
    hero.vel.x *= 0.6;
    hero.vel.y *= 0.6;
    // Ponytail standing-still 0.8s charge for 1-line deletion crit!
    if (hero.id === 'ponytail') {
      hero.stillTimer = Math.min(PONYTAIL_STILL_CHARGE_SEC, hero.stillTimer + stepDt);
      if (hero.stillTimer >= PONYTAIL_STILL_CHARGE_SEC && !hero.chargeReady) {
        hero.chargeReady = true;
        hero.glintTimer = 0.25;
      }
    }
  }

  hero.pos.x += hero.vel.x * stepDt;
  hero.pos.y += hero.vel.y * stepDt;
  clampToArena(hero.pos, hero.radius);
  keepOutsideCore(hero.pos, HERO_HITBOX_MIN_DIST_FROM_CORE);

  // Aiming target (fallback to nearest enemy when autoFire active)
  let aimX = safeNum(input.aimX, hero.pos.x + Math.cos(hero.facing) * 140);
  let aimY = safeNum(input.aimY, hero.pos.y + Math.sin(hero.facing) * 140);
  if (input.autoFire && !input.fire && state.enemies.length > 0) {
    let bestD = Infinity;
    for (const e of state.enemies) {
      if (!e.revealed) continue;
      const d = dist(hero.pos, e.pos);
      if (d < bestD) {
        bestD = d;
        aimX = e.pos.x;
        aimY = e.pos.y;
      }
    }
  } else if (input.autoFire && !input.fire && state.boss && state.boss.active) {
    aimX = state.boss.pos.x;
    aimY = state.boss.pos.y;
  }
  const aimWorld = { x: aimX, y: aimY };
  hero.facing = Math.atan2(aimWorld.y - hero.pos.y, aimWorld.x - hero.pos.x);

  // Actions: Alt Skill & Primary Fire
  if (state.inputBuffer.altTimer > 0 && hero.altCooldown <= 0) {
    fireHeroAltSkill(state, hero, aimWorld, rng, events);
    state.inputBuffer.altTimer = 0;
  }
  const wantsFire = input.fire || (input.autoFire && (state.enemies.length > 0 || Boolean(state.boss?.active)));
  if (wantsFire && hero.attackCooldown <= 0) {
    fireHeroPrimary(state, hero, aimWorld, rng, events);
  }

  // Build spatial hash & update simulation systems
  const grid = rebuildEnemyGrid(state);
  updateCoreSockets(state, stepDt, rng, events);
  updateCavecrewDrones(state, stepDt, rng, events);
  updateProjectiles(state, stepDt, grid, rng, events);
  updateHazards(state, stepDt, rng, events);
  updateEnemies(state, stepDt, rng, events);
  updateBoss(state, stepDt, rng, events);
  updatePickups(state, stepDt, rng, events);
  updateDebtLedger(state, stepDt, rng, events);
  updateCombo(state, stepDt, events);
  updateWaveSpawning(state, stepDt, rng, events);

  // Final safety clamp: guarantee zero NaN / Infinity in hero & core state!
  hero.pos.x = safeNum(hero.pos.x, HERO_SPAWN_OFFSET_X);
  hero.pos.y = safeNum(hero.pos.y, 0);
  clampToArena(hero.pos, hero.radius);

  state.rngState = rng.getState();
  return events;
}

// ---------------------------------------------------------------------------
// Attract-Mode & Soak AI Bot
// ---------------------------------------------------------------------------

export function computeBotInput(state: GameState, style: BotStyle = 'balanced'): InputFrame {
  const frame: InputFrame = {
    tick: state.tick,
    moveX: 0,
    moveY: 0,
    aimX: 0,
    aimY: 0,
    fire: false,
    altSkill: false,
    swap: false,
    dash: false,
    ult: false,
    draftPick: 0,
    autoFire: false,
  };

  if (state.phase === 'draft') {
    frame.draftPick = 1;
    return frame;
  }
  if (style === 'idle' || state.phase !== 'playing') {
    return frame;
  }

  const hero = state.heroes[state.activeHero];
  let nearest: { x: number; y: number; d: number } | null = null;
  for (const e of state.enemies) {
    const d = dist(hero.pos, e.pos);
    if (!nearest || d < nearest.d) {
      nearest = { x: e.pos.x, y: e.pos.y, d };
    }
  }
  if (state.boss && state.boss.active) {
    const bd = dist(hero.pos, state.boss.pos);
    if (!nearest || bd < nearest.d * 1.4) {
      nearest = { x: state.boss.pos.x, y: state.boss.pos.y, d: bd };
    }
  }

  // Orbit Core gently & kite threats.
  const orbitAngle = state.elapsedSec * 0.95;
  let desiredX = Math.cos(orbitAngle) * 235;
  let desiredY = Math.sin(orbitAngle) * 195;

  if (nearest && nearest.d < 150) {
    const away = normalize(hero.pos.x - nearest.x, hero.pos.y - nearest.y);
    desiredX = hero.pos.x + away.x * 180;
    desiredY = hero.pos.y + away.y * 180;
    if (nearest.d < 92 && hero.dashCooldown <= 0) frame.dash = true;
  }

  // Grab nearby safe pickup (never touch mimics!).
  for (const k of state.pickups) {
    if (k.isMimic) continue;
    const kd = dist(hero.pos, k.pos);
    if (k.kind === 'native_date' || k.kind === 'exit_orb' || kd < 180) {
      desiredX = k.pos.x;
      desiredY = k.pos.y;
      break;
    }
  }

  const moveVec = normalize(desiredX - hero.pos.x, desiredY - hero.pos.y);
  frame.moveX = Math.round(moveVec.x * 100) / 100;
  frame.moveY = Math.round(moveVec.y * 100) / 100;

  if (nearest) {
    frame.aimX = Math.round(nearest.x);
    frame.aimY = Math.round(nearest.y);
    frame.fire = true;
  }

  // Enemy bullet pressure -> altSkill snip / trim-2!
  const closeBullets = state.projectiles.filter(
    (p) => (p.owner === 'enemy' || p.owner === 'boss') && dist(hero.pos, p.pos) < 175,
  ).length;
  if (closeBullets >= 2 && hero.altCooldown <= 0) {
    frame.altSkill = true;
  }

  // Duo Ult when charged & busy arena.
  if (state.duoUltCharge >= DUO_ULT_MAX_CHARGE && (state.enemies.length >= 4 || Boolean(state.boss?.active))) {
    frame.ult = true;
  }

  // Swap style policy
  if (style === 'balanced' && state.tick > 0 && state.tick % 240 === 0) {
    frame.swap = true;
  } else if (style === 'caveman' && state.activeHero !== 'caveman' && state.heroes.caveman.alive) {
    frame.swap = true;
  } else if (style === 'ponytail' && state.activeHero !== 'ponytail' && state.heroes.ponytail.alive) {
    frame.swap = true;
  } else if (hero.hp < hero.maxHp * 0.35 && state.tick % 60 === 0) {
    frame.swap = true;
  }

  return frame;
}

// ---------------------------------------------------------------------------
// RLE Replay Encoder / Decoder & Verifier
// ---------------------------------------------------------------------------

// shortcut: 60k frame (~16.7min@60Hz) and 512KB RLE caps bound memory/verify latency; upgrade to chunked streaming replays for multi-hour Endless runs
const MAX_REPLAY_FRAMES = 60_000;
const MAX_RLE_LENGTH = 512_000;
const VALID_METAHASH_RE = /^[0-9a-f]{8}$/i;
const VALID_RLE_COUNT_RE = /^[1-9]\d*$/;
const VALID_RLE_INT_RE = /^-?\d+$/;
const VALID_HERO_IDS = new Set<HeroId>(['ponytail', 'caveman', 'megacave']);

/**
 * Canonical input quantization shared by step() and packInputToken()
 * so live simulation and RLE-decoded replays remain bit-exact.
 */
export function quantizeInputFrame(frame: InputFrame): InputFrame {
  const mx = Math.round(clamp(safeNum(frame.moveX, 0), -1, 1) * 100) / 100;
  const my = Math.round(clamp(safeNum(frame.moveY, 0), -1, 1) * 100) / 100;
  const ax = Math.round(clamp(safeNum(frame.aimX, 0), -2000, 2000));
  const ay = Math.round(clamp(safeNum(frame.aimY, 0), -2000, 2000));
  const draftPick: 0 | 1 | 2 | 3 =
    frame.draftPick === 1 || frame.draftPick === 2 || frame.draftPick === 3
      ? frame.draftPick
      : 0;
  return {
    tick: Math.max(0, Math.floor(safeNum(frame.tick, 0))),
    moveX: mx === 0 ? 0 : mx,
    moveY: my === 0 ? 0 : my,
    aimX: ax === 0 ? 0 : ax,
    aimY: ay === 0 ? 0 : ay,
    fire: Boolean(frame.fire),
    altSkill: Boolean(frame.altSkill),
    swap: Boolean(frame.swap),
    dash: Boolean(frame.dash),
    ult: Boolean(frame.ult),
    draftPick,
    autoFire: Boolean(frame.autoFire),
  };
}

function packInputToken(f: InputFrame): string {
  const qf = quantizeInputFrame(f);
  const mx = Math.round(qf.moveX * 100);
  const my = Math.round(qf.moveY * 100);
  const ax = qf.aimX;
  const ay = qf.aimY;
  const bits =
    (qf.fire ? 1 : 0) |
    (qf.altSkill ? 2 : 0) |
    (qf.swap ? 4 : 0) |
    (qf.dash ? 8 : 0) |
    (qf.ult ? 16 : 0) |
    (qf.autoFire ? 32 : 0);
  return `${mx},${my},${ax},${ay},${bits},${qf.draftPick}`;
}

export function encodeReplayRLE(inputs: readonly InputFrame[]): string {
  if (inputs.length === 0) return '';
  const runs: string[] = [];
  let prev = packInputToken(inputs[0]);
  let count = 1;
  for (let i = 1; i < inputs.length; i++) {
    const tok = packInputToken(inputs[i]);
    if (tok === prev) {
      count++;
    } else {
      runs.push(count > 1 ? `${count}*${prev}` : prev);
      prev = tok;
      count = 1;
    }
  }
  runs.push(count > 1 ? `${count}*${prev}` : prev);
  return runs.join(';');
}

export function decodeReplayRLE(rle: string): InputFrame[] {
  if (typeof rle !== 'string' || rle.length === 0 || rle.trim() === '' || rle.length > MAX_RLE_LENGTH) {
    return [];
  }
  const out: InputFrame[] = [];
  const parts = rle.split(';');
  let tick = 0;

  for (const raw of parts) {
    if (!raw) return [];
    let count = 1;
    let payload = raw;
    const starIdx = raw.indexOf('*');
    if (starIdx !== -1) {
      const countStr = raw.slice(0, starIdx);
      if (!VALID_RLE_COUNT_RE.test(countStr)) return [];
      const parsedCount = Number(countStr);
      if (!Number.isInteger(parsedCount) || parsedCount <= 0 || parsedCount > MAX_REPLAY_FRAMES) {
        return [];
      }
      count = parsedCount;
      payload = raw.slice(starIdx + 1);
    }
    const fields = payload.split(',');
    if (fields.length !== 6) return [];
    for (const fld of fields) {
      if (!VALID_RLE_INT_RE.test(fld)) return [];
    }
    const mx = Number(fields[0]);
    const my = Number(fields[1]);
    const ax = Number(fields[2]);
    const ay = Number(fields[3]);
    const bits = Number(fields[4]);
    const draft = Number(fields[5]);
    if (
      !Number.isInteger(mx) ||
      mx < -100 ||
      mx > 100 ||
      !Number.isInteger(my) ||
      my < -100 ||
      my > 100 ||
      !Number.isInteger(ax) ||
      ax < -2000 ||
      ax > 2000 ||
      !Number.isInteger(ay) ||
      ay < -2000 ||
      ay > 2000 ||
      !Number.isInteger(bits) ||
      bits < 0 ||
      bits > 63 ||
      !Number.isInteger(draft) ||
      draft < 0 ||
      draft > 3
    ) {
      return [];
    }
    if (out.length + count > MAX_REPLAY_FRAMES) return [];
    for (let k = 0; k < count; k++) {
      out.push({
        tick: tick++,
        moveX: mx / 100,
        moveY: my / 100,
        aimX: ax,
        aimY: ay,
        fire: Boolean(bits & 1),
        altSkill: Boolean(bits & 2),
        swap: Boolean(bits & 4),
        dash: Boolean(bits & 8),
        ult: Boolean(bits & 16),
        autoFire: Boolean(bits & 32),
        draftPick: draft as 0 | 1 | 2 | 3,
      });
    }
  }
  return out;
}

export function verifyReplay(
  replay: ReplayData,
  metaBonuses: MetaBonuses,
): { valid: boolean; computedHash: string; finalScore: number; finalTick: number } {
  if (!replay || typeof replay.rleInputs !== 'string' || !Number.isFinite(replay.seed)) {
    return { valid: false, computedHash: '00000000', finalScore: 0, finalTick: 0 };
  }
  const expectedMetaHash = computeMetaHash(metaBonuses);
  if (
    typeof replay.metaHash !== 'string' ||
    !VALID_METAHASH_RE.test(replay.metaHash) ||
    replay.metaHash.toLowerCase() !== expectedMetaHash.toLowerCase()
  ) {
    return { valid: false, computedHash: 'meta_mismatch', finalScore: 0, finalTick: 0 };
  }
  if (replay.heroStart !== undefined && !VALID_HERO_IDS.has(replay.heroStart)) {
    return { valid: false, computedHash: 'bad_hero', finalScore: 0, finalTick: 0 };
  }
  const frames = decodeReplayRLE(replay.rleInputs);
  if (frames.length === 0 && replay.finalTick > 0) {
    return { valid: false, computedHash: 'bad_rle', finalScore: 0, finalTick: 0 };
  }
  const state = createInitialState({
    seed: replay.seed,
    mode: replay.mode,
    dateKey: replay.dateKey,
    heroStart: replay.heroStart,
    mutators: Array.isArray(replay.mutators) ? replay.mutators : undefined,
    customModifiers: replay.megacaveMode ? { megacaveMode: true } : undefined,
    metaBonuses,
  });
  for (const f of frames) {
    step(state, f, FIXED_DT);
  }
  const computedHash = hashGameState(state);
  const valid =
    computedHash === replay.finalHash &&
    state.score === replay.finalScore &&
    state.tick === replay.finalTick;
  return { valid, computedHash, finalScore: state.score, finalTick: state.tick };
}

// ---------------------------------------------------------------------------
// Opt-in Debug Jump Helper (?debug=1 & unit tests ONLY)
// ---------------------------------------------------------------------------

export function debugJumpTo(
  state: GameState,
  target: DebugJumpTarget | DebugJumpStringTarget,
): GameEvent[] {
  const events: GameEvent[] = [];
  const rng = new SeededRng(state.rngState);
  state.flags.debugUsed = true;

  if (typeof target === 'string') {
    switch (target) {
      case 'wave_clear':
        state.enemies = [];
        state.boss = null;
        state.waveEnemiesSpawned = state.waveEnemiesTotal;
        state.waveEnemiesRemaining = 0;
        state.waveClearDelay = 0.01;
        break;
      case 'draft': {
        const cards = rollDraftCards(state, rng, 3);
        state.pendingDraftCards = cards;
        state.phase = 'draft';
        events.push({ type: 'DRAFT_OPEN', cards });
        break;
      }
      case 'ult_ready':
        state.duoUltCharge = DUO_ULT_MAX_CHARGE;
        state.duoUltPhase = 0;
        state.phase = 'playing';
        break;
      case 'boss_hydra':
        state.enemies = [];
        state.phase = 'playing';
        state.biome = 'legacy_monolith';
        spawnBoss(state, 'bloat_hydra', rng, events);
        break;
      case 'boss_calendar':
        state.enemies = [];
        state.phase = 'playing';
        state.biome = 'legacy_monolith';
        spawnBoss(state, 'calendar_335', rng, events);
        break;
      case 'boss_leviathan':
        state.enemies = [];
        state.phase = 'playing';
        state.biome = 'node_modules_abyss';
        spawnBoss(state, 'spaghetti_leviathan', rng, events);
        break;
      case 'boss_singularity':
        state.enemies = [];
        state.phase = 'playing';
        state.biome = 'ai_slop_singularity';
        spawnBoss(state, 'infinite_loop_singularity', rng, events);
        break;
      case 'fake_victory': {
        if (!state.boss || state.boss.kind !== 'infinite_loop_singularity') {
          spawnBoss(state, 'infinite_loop_singularity', rng, events);
        }
        if (state.boss) {
          state.boss.phase = 3;
          state.boss.fakeVictoryTriggered = true;
          state.boss.fakeVictoryTimer = 3.0;
          state.flags.fakeVictorySeen = true;
          events.push({ type: 'FAKE_VICTORY', active: true, pos: { ...state.boss.pos } });
        }
        break;
      }
      case 'summary_victory':
        state.phase = 'victory';
        state.score = Math.max(state.score, 52_400);
        state.quotaBurned = state.quotaTarget;
        state.quotaOverload = true;
        state.stats.enemiesKilled = Math.max(state.stats.enemiesKilled, 48);
        state.stats.linesDeleted = Math.max(state.stats.linesDeleted, 1420);
        events.push({ type: 'VICTORY', score: state.score, wave: state.wave, tick: state.tick });
        break;
      case 'summary_gameover':
        state.phase = 'game_over';
        events.push({ type: 'GAME_OVER', score: state.score, wave: state.wave, tick: state.tick });
        break;
      case 'grant_commits':
        state.commitsEarned += 150;
        break;
      case 'unlock_megacave':
        state.megacaveUnlocked = true;
        state.heroes.megacave.alive = true;
        state.heroes.megacave.hp = state.heroes.megacave.maxHp;
        break;
      case 'linted_cluster': {
        state.phase = 'playing';
        const hero = state.heroes[state.activeHero];
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          const enemy = spawnEnemy(
            state,
            'token_leech',
            { x: hero.pos.x + Math.cos(a) * 68, y: hero.pos.y + Math.sin(a) * 68 },
            rng,
            events,
            { force: true },
          );
          if (enemy) enemy.lintedTimer = LINTED_DURATION_SEC;
        }
        break;
      }
    }
    state.rngState = rng.getState();
    return events;
  }

  switch (target.kind) {
    case 'wave':
      state.enemies = [];
      state.boss = null;
      state.phase = 'playing';
      beginWave(state, Math.max(1, target.wave), rng, events);
      break;
    case 'biome':
      state.biome = target.biome;
      state.wave =
        target.biome === 'legacy_monolith' ? 1 : target.biome === 'node_modules_abyss' ? 4 : 7;
      state.phase = 'playing';
      break;
    case 'boss':
      state.enemies = [];
      state.phase = 'playing';
      state.biome =
        target.boss === 'spaghetti_leviathan'
          ? 'node_modules_abyss'
          : target.boss === 'infinite_loop_singularity'
            ? 'ai_slop_singularity'
            : 'legacy_monolith';
      spawnBoss(state, target.boss, rng, events);
      break;
    case 'draft':
      return debugJumpTo(state, 'draft');
    case 'ult_ready':
      return debugJumpTo(state, 'ult_ready');
    case 'fake_victory':
      return debugJumpTo(state, 'fake_victory');
    case 'pager_alarm':
      state.pagerAlarmActive = true;
      state.flags.pagerAlarmTriggered = true;
      events.push({ type: 'PAGER_ALARM', active: true, intensity: 1.0 });
      break;
    case 'victory':
      return debugJumpTo(state, 'summary_victory');
    case 'game_over':
      return debugJumpTo(state, 'summary_gameover');
    case 'core_low':
      state.core.hp = Math.round(state.core.maxHp * 0.22);
      state.core.uptimePct = 22;
      state.pagerAlarmActive = true;
      break;
    case 'hero_low': {
      const hero = state.heroes[state.activeHero];
      hero.hp = Math.max(1, Math.round(hero.maxHp * 0.15));
      state.pagerAlarmActive = true;
      break;
    }
    case 'native_date_pickup': {
      const hero = state.heroes[state.activeHero];
      spawnPickup(state, 'native_date', { x: hero.pos.x + 28, y: hero.pos.y }, 1, { life: 28 });
      break;
    }
  }

  state.rngState = rng.getState();
  return events;
}
