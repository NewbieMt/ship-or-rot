/**
 * Frozen Milestone-0 contracts for SHIP OR ROT: Ponytail x Caveman.
 *
 * Pure TypeScript types ONLY — zero DOM, Canvas, Audio, or runtime imports.
 * All modules (core, render, audio, platform, ui) communicate through these DTOs.
 */

export type Lang = 'en' | 'vi';

export type VoiceMode = 'normal' | 'caveman' | 'ultracave' | 'megacave';

export type HeroId = 'ponytail' | 'caveman' | 'megacave';

export type GameMode =
  | 'standard'
  | 'quota_burn'
  | 'ponytail_ultra'
  | 'ultracave_blitz'
  | 'boss_rush'
  | 'endless'
  | 'daily'
  | 'custom'
  | 'attract';

export type BiomeId = 'legacy_monolith' | 'node_modules_abyss' | 'ai_slop_singularity';

export type EnemyKind =
  | 'token_leech'
  | 'pleasantry_siren'
  | 'dependency_slime'
  | 'boilerplate_golem'
  | 'dead_code_phantom'
  | 'race_condition_wraith'
  | 'hallucination_mimic'
  | 'cache_bust_specter'
  | 'benchmaxxer_turret';

export type BossKind =
  | 'bloat_hydra'
  | 'calendar_335'
  | 'spaghetti_leviathan'
  | 'infinite_loop_singularity';

/**
 * Colorblind-safe severity sigils from caveman-review:
 *   bug (#EF4444 diamond/spike), risk (#F59E0B triangle),
 *   nit (#3B82F6 square), question (#A855F7 ring/star).
 */
export type SeveritySigil = 'bug' | 'risk' | 'nit' | 'question' | 'none';

export type CoreModuleKind = 'test_summary' | 'wait_for' | 'json_peek' | 'first_error';

export type CavecrewKind = 'investigator' | 'builder' | 'reviewer';

export type UiScreen =
  | 'title'
  | 'playing'
  | 'paused'
  | 'draft'
  | 'modes'
  | 'lab'
  | 'achievements'
  | 'leaderboard'
  | 'replay'
  | 'settings'
  | 'summary';

export type BotStyle = 'balanced' | 'ponytail' | 'caveman' | 'idle';

export type ComboRank = 'D' | 'C' | 'B' | 'A' | 'S' | 'LGTM';

export type GamePhase = 'playing' | 'draft' | 'paused' | 'victory' | 'game_over';

export type EndlessMutatorId =
  | 'o_n2_surge'
  | 'cache_bust'
  | 'no_deps_ironman'
  | 'fail_closed_review'
  | 'cavecrew_swarm'
  | 'no_trigger_debt';

export type BarkKey =
  | 'start'
  | 'level_up'
  | 'kill_hydra'
  | 'kill_calendar'
  | 'kill_leviathan'
  | 'kill_singularity'
  | 'low_hp'
  | 'core_low'
  | 'combo_drop'
  | 'victory'
  | 'game_over'
  | 'swap_in'
  | 'ult'
  | 'refuse_bloat'
  | 'take_damage'
  | 'ultra_toggle'
  | 'debt_added'
  | 'debt_resolved'
  | 'debt_rot'
  | 'mimic_bite'
  | 'pager_alarm'
  | 'shatter'
  | 'compress'
  | 'fake_victory'
  | 'review_chain'
  | 'rung_up'
  | 'erase_spawn'
  | 'native_date_kill';

export interface Vec2 {
  x: number;
  y: number;
}

export type ProjectileOwner = 'player' | 'enemy' | 'core' | 'drone' | 'boss';

export type ProjectileKind =
  | 'one_liner'
  | 'gold_liner'
  | 'club_wave'
  | 'rock_shard'
  | 'trim_filter'
  | 'rune_seal'
  | 'review_bolt'
  | 'linter_laser'
  | 'tesla_arc'
  | 'builder_shot'
  | 'fluff_orb'
  | 'hedging_shard'
  | 'getter_brick'
  | 'leap_year_tile'
  | 'mirror_shot'
  | 'token_bullet'
  | 'call_graph_dart'
  | 'exit_bolt'
  | 'native_date_shot';

export type ColorRole =
  | 'ponytail'
  | 'caveman'
  | 'megacave'
  | 'emerald'
  | 'gold'
  | 'bug'
  | 'risk'
  | 'nit'
  | 'question'
  | 'core'
  | 'neutral'
  | 'chalk'
  | 'crimson';

export type PickupKind =
  | 'xp_rock'
  | 'hp_coffee'
  | 'warm_cache'
  | 'native_date'
  | 'exit_orb'
  | 'commit_shard'
  | 'dep_relic'
  | 'pixel_mode';

export type HazardKind =
  | 'diff_line'
  | 'coupling_laser'
  | 'fluff_ring'
  | 'wait_for_well'
  | 'todo_decoy'
  | 'shortcut_rune'
  | 'shockwave'
  | 'vortex'
  | 'hedging_ring'
  | 'o_n2_wave'
  | 'pager_sweep'
  | 'club_slam';

export type BeamStyle =
  | 'one_liner'
  | 'gold_liner'
  | 'linter'
  | 'tesla'
  | 'coupling'
  | 'review_link'
  | 'token_stream'
  | 'glint'
  | 'native_date';

export type DecalKind = 'plus' | 'minus' | 'scorch' | 'crack' | 'rune' | 'todo' | 'lgtm';

export type UpgradeKind =
  | 'rung'
  | 'hero'
  | 'evolution'
  | 'core_module'
  | 'cavecrew'
  | 'stat';

export type UpgradeRarity = 'common' | 'rare' | 'duo' | 'mythic';

// ---------------------------------------------------------------------------
// Heroes & Core
// ---------------------------------------------------------------------------

export interface HeroState {
  id: HeroId;
  pos: Vec2;
  vel: Vec2;
  facing: number; // radians
  radius: number;
  hp: number;
  maxHp: number;
  energy: number; // 0..100 (PR Cleanliness / Uptime Rage / Wenyan Focus)
  maxEnergy: number;
  attackCooldown: number;
  altCooldown: number;
  dashCooldown: number;
  dashTimer: number;
  dashDir: Vec2;
  invulnTimer: number;
  hitFlash: number;
  recoil: number;
  stillTimer: number; // Ponytail 0.8s standing charge for 1-line crit
  chargeReady: boolean;
  glintTimer: number; // oval glasses diagonal glint
  clubSwingTimer: number; // Caveman swing arc timer
  clubSwingDir: number;
  swingComboIndex: number;
  runeCycleIndex: number; // Megacave rune seal cycle (故/則/不/非)
  benchedRegenTimer: number;
  animPhase: number;
  active: boolean;
  alive: boolean;
}

export interface DebtEntry {
  id: number;
  amount: number;
  remainingSec: number;
  maxSec: number;
  pos: Vec2;
  resolved: boolean;
  noTrigger: boolean;
}

export interface DebtLedger {
  entries: DebtEntry[];
  pendingDamage: number;
  resolvedCount: number;
  noTriggerCount: number;
  rotDamageTaken: number;
  capacity: number;
}

export interface CoreSocket {
  slot: 0 | 1 | 2 | 3;
  kind: CoreModuleKind | null;
  level: number;
  pos: Vec2;
  cooldown: number;
  maxCooldown: number;
  targetId: number | null;
  pulseTimer: number;
  active: boolean;
}

export interface CoreState {
  pos: Vec2;
  radius: number;
  hp: number;
  maxHp: number;
  uptimePct: number; // 0..100
  sockets: [CoreSocket, CoreSocket, CoreSocket, CoreSocket];
  hitFlash: number;
  pulsePhase: number;
  bonfireHeat: number; // 0..100 Quota Furnace intensity
  shieldTimer: number;
  shieldHp: number;
}

export interface CavecrewDrone {
  id: number;
  kind: CavecrewKind;
  pos: Vec2;
  orbitAngle: number;
  orbitRadius: number;
  cooldown: number;
  level: number;
  targetId: number | null;
  pulseTimer: number;
  lastPingPos: Vec2 | null;
  lastPingTimer: number;
}

// ---------------------------------------------------------------------------
// Enemies & Bosses
// ---------------------------------------------------------------------------

export interface Enemy {
  id: number;
  kind: EnemyKind;
  pos: Vec2;
  vel: Vec2;
  radius: number;
  baseRadius: number;
  hp: number;
  maxHp: number;
  baseMaxHp: number;
  armor: number;
  maxArmor: number;
  shieldHp: number;
  maxShieldHp: number;
  speed: number;
  damage: number;
  scale: number;
  compressedFactor: number; // 0 = uncompressed, 0.4..0.65 = Caveman compressed
  lintedTimer: number; // >0 means LINTED mark active (SHATTER-able)
  sigil: SeveritySigil;
  sigilTimer: number;
  revealed: boolean; // Dead-Code Phantom visibility
  stealthPhase: number;
  phaseTimer: number;
  attackCooldown: number;
  shootCooldown: number;
  telegraphTimer: number;
  telegraphMax: number;
  telegraphAngle: number;
  telegraphTarget: Vec2 | null;
  telegraphKind: string | null;
  slowTimer: number;
  stunTimer: number;
  vulnerableTimer: number; // 2x dmg from bug sigil / reviewer
  tauntTimer: number; // nit sigil
  rootNodeId: number | null; // ponytail-review graph root
  linkedIds: number[];
  isPriorityFixFirst: boolean; // ponytail-audit highlight
  isDecoy: boolean;
  attachedTo: 'none' | 'hero' | 'core';
  splitCount: number; // dependency_slime generation
  hitFlash: number;
  facing: number;
  animPhase: number;
  xpValue: number;
  scoreValue: number;
  elite: boolean;
  spawnedAtTick: number;
}

export interface BossHead {
  id: number;
  label: string;
  pos: Vec2;
  angle: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  attackCooldown: number;
  hitFlash: number;
  cauterized: boolean;
}

export interface BossSegment {
  id: number;
  pos: Vec2;
  angle: number;
  radius: number;
  isRootNode: boolean;
  hp: number;
  maxHp: number;
  hitFlash: number;
}

export interface BossState {
  id: number;
  kind: BossKind;
  nameKey: string;
  pos: Vec2;
  vel: Vec2;
  radius: number;
  hp: number;
  maxHp: number;
  shieldHp: number;
  maxShieldHp: number;
  phase: 1 | 2 | 3;
  maxPhases: 3;
  invulnTimer: number;
  phaseTransitionTimer: number;
  fakeVictoryTriggered: boolean;
  fakeVictoryTimer: number;
  rootNodeId: number | null;
  heads: BossHead[];
  segments: BossSegment[];
  vulnToNativeDate: boolean;
  attackTimer: number;
  attackIndex: number;
  telegraphTimer: number;
  telegraphMax: number;
  telegraphAngle: number;
  telegraphPos: Vec2 | null;
  vortexStrength: number;
  loopCount: number;
  alarmTimer: number;
  flawCount: number;
  lintedTimer: number;
  sigil: SeveritySigil;
  compressedFactor: number;
  hitFlash: number;
  facing: number;
  active: boolean;
  defeated: boolean;
  animPhase: number;
}

// ---------------------------------------------------------------------------
// Projectiles, Pickups, Hazards, Beams, Decals
// ---------------------------------------------------------------------------

export interface Projectile {
  id: number;
  owner: ProjectileOwner;
  heroSource?: HeroId;
  kind: ProjectileKind;
  pos: Vec2;
  vel: Vec2;
  radius: number;
  width: number;
  angle: number;
  damage: number;
  life: number;
  maxLife: number;
  pierce: number;
  piercedIds: number[];
  bounceCount: number;
  colorRole: ColorRole;
  isLinter: boolean;
  isStdlib: boolean;
  isCompression: boolean;
  isRune: boolean;
  isPayloadOrb: boolean;
  isFluff: boolean;
  isNativeDate: boolean;
  isExitCondition: boolean;
  homingTargetId: number | null;
  sigil: SeveritySigil;
  glyph?: string; // Megacave rune character e.g. 故 / 則 / 不 / 非
  animPhase: number;
  createdAtTick: number;
}

export interface Pickup {
  id: number;
  kind: PickupKind;
  pos: Vec2;
  vel: Vec2;
  radius: number;
  value: number;
  life: number;
  maxLife: number;
  isMimic: boolean;
  isNativeDate: boolean;
  magnetized: boolean;
  fakeLabel?: string; // e.g. "99.9% saved!"
  bobPhase: number;
  triggered: boolean;
}

export interface HazardZone {
  id: number;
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
  maxLife: number;
  warmUpTimer: number;
  active: boolean;
  tickInterval: number;
  tickAccum: number;
  colorRole: ColorRole;
  linkedId?: number;
}

export interface BeamFx {
  id: number;
  start: Vec2;
  end: Vec2;
  width: number;
  colorRole: ColorRole;
  life: number;
  maxLife: number;
  style: BeamStyle;
}

export interface DecalHint {
  id: number;
  pos: Vec2;
  angle: number;
  scale: number;
  kind: DecalKind;
  text?: string;
  life: number;
  maxLife: number;
  seed: number;
}

// ---------------------------------------------------------------------------
// Content & Progression Definitions
// ---------------------------------------------------------------------------

export interface UpgradeCard {
  id: string;
  kind: UpgradeKind;
  titleKey: string;
  descKey: string;
  icon: string;
  rarity: UpgradeRarity;
  heroAffinity?: HeroId | 'duo' | 'core';
  coreModule?: CoreModuleKind;
  cavecrewKind?: CavecrewKind;
  rungLevel?: number;
  maxLevel: number;
  currentLevel?: number;
  prereqs?: string[];
  tag?: string;
  statSummary?: string;
}

export interface HeroDef {
  id: HeroId;
  nameKey: string;
  titleKey: string;
  maxHp: number;
  speed: number;
  radius: number;
  attackRate: number; // shots/swings per second
  baseDamage: number;
  critChance: number;
  critMult: number;
  altCooldown: number;
  dashCooldown: number;
  primaryColor: string;
  accentColor: string;
  unlockRequirement?: string;
}

export interface EnemyDef {
  kind: EnemyKind;
  nameKey: string;
  biomeAffinity: BiomeId[];
  baseHp: number;
  armor: number;
  shieldHp: number;
  speed: number;
  radius: number;
  damage: number;
  xpValue: number;
  scoreValue: number;
  sigil: SeveritySigil;
  minWave: number;
  weight: number;
}

export interface BossDef {
  kind: BossKind;
  nameKey: string;
  biome: BiomeId;
  baseHp: number;
  radius: number;
  scoreValue: number;
  commitReward: number;
  vulnToNativeDate: boolean;
  isSecret?: boolean;
}

export interface BiomeDef {
  id: BiomeId;
  nameKey: string;
  startWave: number;
  endWave: number;
  boss: BossKind;
  enemyPool: EnemyKind[];
  accentHex: string;
  bgHex: string;
}

export interface ModeDef {
  id: GameMode;
  nameKey: string;
  descKey: string;
  targetWaves: number;
  quotaTarget: number;
  enemyHpMult: number;
  enemySpeedMult: number;
  spawnRateMult: number;
  playerDamageMult: number;
  oneHitHazard: boolean;
  allowDepPickups: boolean;
  ultraHudDefault: boolean;
  unlockedByDefault: boolean;
  bossRushOnly?: boolean;
  endless?: boolean;
  timeLimitSec?: number;
}

export interface CoreModuleDef {
  kind: CoreModuleKind;
  nameKey: string;
  descKey: string;
  baseCooldown: number;
  baseDamage: number;
  range: number;
  colorHex: string;
}

export interface CavecrewDef {
  kind: CavecrewKind;
  nameKey: string;
  descKey: string;
  orbitRadius: number;
  baseCooldown: number;
  colorHex: string;
}

export interface LadderRungDef {
  rung: 1 | 2 | 3 | 4 | 5 | 6;
  id: string;
  nameKey: string;
  descKey: string;
  shortLabel: string;
}

// ---------------------------------------------------------------------------
// Input & Seed Config
// ---------------------------------------------------------------------------

export interface SeedConfig {
  seed: number;
  mode: GameMode;
  dateKey?: string;
  metaBonuses: MetaBonuses;
  heroStart?: HeroId;
  voiceMode?: VoiceMode;
  lang?: Lang;
  mutators?: EndlessMutatorId[];
  customModifiers?: {
    enemySpeedMult?: number;
    enemyHpMult?: number;
    spawnRateMult?: number;
    oneHitMode?: boolean;
    megacaveMode?: boolean;
  };
}

export interface InputFrame {
  tick: number;
  moveX: number; // -1..1
  moveY: number; // -1..1
  aimX: number; // world coord X
  aimY: number; // world coord Y
  fire: boolean;
  altSkill: boolean;
  swap: boolean;
  dash: boolean;
  ult: boolean;
  draftPick: 0 | 1 | 2 | 3;
  autoFire: boolean;
}

export interface TouchInputState {
  moveX: number;
  moveY: number;
  aimX: number;
  aimY: number;
  aimActive: boolean;
  fire: boolean;
  altSkill: boolean;
  swap: boolean;
  dash: boolean;
  ult: boolean;
}

export interface InputBufferState {
  swapTimer: number;
  dashTimer: number;
  altTimer: number;
  ultTimer: number;
}

// ---------------------------------------------------------------------------
// Run Telemetry, Barks & GameState
// ---------------------------------------------------------------------------

export interface RunStats {
  enemiesKilled: number;
  enemiesErased: number;
  enemiesCompressed: number;
  waveCompressedHpRatio: number;
  bossesKilled: number;
  damageDealt: number;
  damageTaken: number;
  projectilesFired: number;
  projectilesReused: number;
  projectilesSnipped: number;
  fluffCleared: number;
  shattersTriggered: number;
  swapsPerformed: number;
  ultsTriggered: number;
  maxUltKills: number;
  maxReviewChainKills: number;
  boundaryBlocks: number;
  debtResolved: number;
  debtRotTriggered: number;
  mimicsDefeated: number;
  mimicsTouched: number;
  depRelicsPicked: number;
  nativeDateOneShot: boolean;
  waveClearedNoProjectile: boolean;
  waveFiredProjectile: boolean;
  abilitiesUsedThisStage: number;
  pagerSurvivedSec: number;
  comboDropped: boolean;
  quotaOverloadSurvived: boolean;
  bloatDeletedPct: number;
  linesDeleted: number;
}

export interface RunFlags {
  bossesSeen: BossKind[];
  bossesDefeated: BossKind[];
  calendarSpawned: boolean;
  fakeVictorySeen: boolean;
  lowHpWarned: boolean;
  coreLowWarned: boolean;
  pagerAlarmTriggered: boolean;
  hasStdlibPassive: boolean;
  hasGoldOneLiner: boolean;
  hasExecuteThreshold: boolean;
  hasEraseSpawn: boolean;
  hasReuseBeam: boolean;
  hasDepShield: boolean;
  megacaveActive: boolean;
  debugUsed: boolean;
}

export interface ActiveBark {
  key: BarkKey;
  hero: HeroId;
  text: string;
  timer: number;
  maxTimer: number;
  variantIdx: number;
}

export interface GameState {
  version: number;
  tick: number;
  elapsedSec: number;
  mode: GameMode;
  phase: GamePhase;
  biome: BiomeId;
  wave: number;
  maxWaves: number;
  waveTimer: number;
  waveEnemiesRemaining: number;
  waveEnemiesSpawned: number;
  waveEnemiesTotal: number;
  waveClearDelay: number;
  spawnTimer: number;
  sprintNumber: number; // Endless SPRINT 404+
  mutators: EndlessMutatorId[];
  seed: number;
  dateKey?: string;
  rngState: number;
  nextEntityId: number;
  lang: Lang;
  voiceMode: VoiceMode;

  activeHero: HeroId;
  heroes: Record<HeroId, HeroState>;
  megacaveUnlocked: boolean;
  core: CoreState;
  debt: DebtLedger;
  drones: CavecrewDrone[];

  enemies: Enemy[];
  boss: BossState | null;
  projectiles: Projectile[];
  pickups: Pickup[];
  hazards: HazardZone[];
  beams: BeamFx[];
  decals: DecalHint[];

  combo: number;
  comboTimer: number;
  maxCombo: number;
  comboRank: ComboRank;
  warmCacheTimer: number;

  score: number;
  quotaBurned: number;
  quotaTarget: number;
  quotaOverload: boolean;
  commitsEarned: number;
  xp: number;
  xpToNext: number;
  level: number;
  ladderRung: 0 | 1 | 2 | 3 | 4 | 5 | 6;

  ultracaveActive: boolean;
  ultracaveTimer: number;
  pixelModeTimer: number;
  pagerAlarmActive: boolean;
  pagerAlarmTimer: number;

  hitstopTimer: number;
  slowMoTimer: number;
  screenFlashTimer: number;
  screenFlashColor: string;
  swapFlashTimer: number;
  swapCooldown?: number;

  duoUltTimer: number;
  duoUltPhase: 0 | 1 | 2 | 3; // 0=idle, 1=comic beat/tag, 2=monolith slam, 3=fade
  duoUltClusterPos: Vec2;
  duoUltKilledCount: number;
  duoUltCharge: number; // 0..100 shared synergy gauge

  pendingDraftCards: UpgradeCard[];
  acquiredUpgrades: Record<string, number>;
  acquiredEvolutions: string[];
  draftsCompleted: number;

  stats: RunStats;
  flags: RunFlags;
  inputBuffer: InputBufferState;
  metaBonuses: MetaBonuses;
  activeBark: ActiveBark | null;
  unlockedAchievementsThisRun: string[];
  recentKillTick: number;
  enemyWaveInitialHp: number;
  enemyWaveCompressedHp: number;
}

// ---------------------------------------------------------------------------
// GameEvent Discriminated Union (consumed by Render FX & Audio Engine)
// ---------------------------------------------------------------------------

export type GameEvent =
  | { type: 'HIT'; pos: Vec2; amount: number; crit: boolean; colorRole: ColorRole; targetId: number; isArmor?: boolean; isShield?: boolean }
  | { type: 'KILL'; pos: Vec2; enemyKind?: EnemyKind; bossKind?: BossKind; combo: number; score: number; oneLiner?: boolean; compressed?: boolean }
  | { type: 'MARK'; pos: Vec2; targetId: number; sigil: SeveritySigil; linted: boolean }
  | { type: 'SHATTER'; pos: Vec2; radius: number; chainCount: number; damage: number }
  | { type: 'COMPRESS'; pos: Vec2; targetId: number; ratio: number }
  | { type: 'SWAP'; from: HeroId; to: HeroId; pos: Vec2; assistTriggered: boolean }
  | { type: 'DASH'; hero: HeroId; from: Vec2; to: Vec2; yagniDecoy?: boolean }
  | { type: 'ALT_SKILL'; hero: HeroId; pos: Vec2; kind: 'debt' | 'trim' | 'rune_burst' }
  | { type: 'ULT'; pos: Vec2; phase: 1 | 2 | 3; killedCount: number; label: string }
  | { type: 'PROJECTILE_CLEAR'; pos: Vec2; count: number; radius: number }
  | { type: 'CORE_HIT'; pos: Vec2; amount: number; uptimePct: number }
  | { type: 'CORE_SOCKET'; slot: number; kind: CoreModuleKind; pos: Vec2; targetPos?: Vec2 }
  | { type: 'WAVE_START'; wave: number; biome: BiomeId; sprintNumber: number; mutators: EndlessMutatorId[] }
  | { type: 'WAVE_CLEAR'; wave: number; bonusScore: number }
  | { type: 'BIOME_CHANGE'; from: BiomeId; to: BiomeId }
  | { type: 'BOSS_SPAWN'; bossKind: BossKind; pos: Vec2; isSecret: boolean }
  | { type: 'BOSS_PHASE'; bossKind: BossKind; phase: 1 | 2 | 3; pos: Vec2 }
  | { type: 'FAKE_VICTORY'; active: boolean; pos: Vec2 }
  | { type: 'DRAFT_OPEN'; cards: UpgradeCard[] }
  | { type: 'DRAFT_PICK'; cardId: string; kind: UpgradeKind; rarity: UpgradeRarity }
  | { type: 'LEVEL_UP'; level: number; pos: Vec2 }
  | { type: 'RUNG_UNLOCK'; rung: number; pos: Vec2 }
  | { type: 'PICKUP'; pos: Vec2; kind: PickupKind; value: number }
  | { type: 'MIMIC_BITE'; pos: Vec2; damage: number }
  | { type: 'DEBT_ADD'; pos: Vec2; amount: number; id: number }
  | { type: 'DEBT_RESOLVE'; pos: Vec2; amount: number; id: number }
  | { type: 'DEBT_ROT'; pos: Vec2; amount: number; id: number }
  | { type: 'PAGER_ALARM'; active: boolean; intensity: number }
  | { type: 'ERASE_SPAWN'; pos: Vec2; enemyKind: EnemyKind }
  | { type: 'REVIEW_CHAIN'; rootPos: Vec2; linkedPositions: Vec2[]; killedCount: number }
  | { type: 'BEAM'; start: Vec2; end: Vec2; style: BeamStyle; colorRole: ColorRole; width: number }
  | { type: 'BARK'; barkKey: BarkKey; hero: HeroId; text: string }
  | { type: 'SHAKE'; intensity: number; duration: number; dir?: Vec2 }
  | { type: 'HITSTOP'; duration: number }
  | { type: 'ACHIEVEMENT'; achievementId: string }
  | { type: 'GAME_OVER'; score: number; wave: number; tick: number }
  | { type: 'VICTORY'; score: number; wave: number; tick: number };

// ---------------------------------------------------------------------------
// HUD Snapshot DTO
// ---------------------------------------------------------------------------

export interface HudHeroDto {
  id: HeroId;
  hp: number;
  maxHp: number;
  energy: number;
  maxEnergy: number;
  active: boolean;
  altReadyPct: number;
  dashReadyPct: number;
  chargeReady: boolean;
  stillPct: number;
}

export interface HudBossDto {
  kind: BossKind;
  nameKey: string;
  hp: number;
  maxHp: number;
  shieldHp: number;
  maxShieldHp: number;
  phase: 1 | 2 | 3;
  maxPhases: 3;
  invulnerable: boolean;
  fakeVictoryActive: boolean;
  vulnToNativeDate: boolean;
  flawCount: number;
}

export interface HudSnapshot {
  tick: number;
  elapsedSec: number;
  phase: GamePhase;
  mode: GameMode;
  biome: BiomeId;
  wave: number;
  maxWaves: number;
  sprintNumber: number;
  mutators: EndlessMutatorId[];
  enemiesLeft: number;
  score: number;
  quotaBurned: number;
  quotaTarget: number;
  quotaPct: number;
  quotaOverload: boolean;
  level: number;
  xp: number;
  xpToNext: number;
  ladderRung: 0 | 1 | 2 | 3 | 4 | 5 | 6;
  combo: number;
  comboRank: ComboRank;
  comboTimerPct: number;
  warmCacheActive: boolean;
  reusePct: number;
  testsStatus: 'PASS' | 'WARN' | 'FAIL';
  activeHeroId: HeroId;
  heroes: HudHeroDto[];
  duoUltPct: number;
  duoUltReady: boolean;
  duoUltActive: boolean;
  coreHp: number;
  coreMaxHp: number;
  coreUptimePct: number;
  sockets: Array<{ slot: number; kind: CoreModuleKind | null; level: number; readyPct: number }>;
  drones: Array<{ kind: CavecrewKind; level: number }>;
  debtPending: number;
  debtCount: number;
  debtNoTrigger: number;
  boss: HudBossDto | null;
  fakeVictoryActive: boolean;
  ultracaveActive: boolean;
  pixelModeActive: boolean;
  pagerAlarmActive: boolean;
  voiceMode: VoiceMode;
  activeBark: { hero: HeroId; text: string; key: BarkKey } | null;
  draftCards: UpgradeCard[];
  acquiredEvolutionCount: number;
  linesDeleted: number;
  enemiesKilled: number;
  commitsEarned: number;
  megacaveUnlocked: boolean;
  recentAchievementId: string | null;
}

// ---------------------------------------------------------------------------
// Settings, Meta-Progression, Achievements, Replay & Debug
// ---------------------------------------------------------------------------

export interface RenderSettings {
  postFx: boolean;
  reducedFx: boolean;
  colorblindMode: boolean;
  showLineNumbers: boolean;
  showDamageNumbers: boolean;
  megacaveSkin: boolean;
  maxDpr: number;
}

export interface AudioSettings {
  muted: boolean;
  sfxVolume: number; // 0..1
  musicVolume: number; // 0..1
  pagerAlarmVolume: number; // 0..1
}

export interface InputSettings {
  autoFire: boolean;
  slowMoAssist: boolean;
  mouseAim: boolean;
  showTouchControls: 'auto' | 'on' | 'off';
  swapKeyAlt: boolean;
}

export interface GameSettings {
  lang: Lang;
  voiceMode: VoiceMode;
  render: RenderSettings;
  audio: AudioSettings;
  input: InputSettings;
}

export interface MetaBonuses {
  maxHpBonusPct: number;
  damageBonusPct: number;
  coreHpBonusPct: number;
  moveSpeedPct: number;
  xpGainPct: number;
  critChanceBonus: number;
  ultChargeBonusPct: number;
  startSocket: CoreModuleKind | null;
  startDrone: CavecrewKind | null;
  debtCapacityBonus: number;
  commitGainPct: number;
  startRung: 0 | 1;
}

export interface LabNodeDef {
  id: string;
  nameKey: string;
  descKey: string;
  maxLevel: number;
  baseCost: number;
  costStep: number;
  requires?: string;
  bonusPerLevelLabel: string;
}

export interface AchievementDef {
  id: string;
  nameKey: string;
  descKey: string;
  icon: string;
  commitReward: number;
  secret?: boolean;
}

export interface LeaderboardEntry {
  id: string;
  score: number;
  wave: number;
  mode: GameMode;
  seed: number;
  dateKey?: string;
  victory: boolean;
  linesDeleted: number;
  finalHash: string;
  playedAtUtc: string;
  voiceMode: VoiceMode;
  heroEnd: HeroId;
}

export interface RunSummary {
  victory: boolean;
  mode: GameMode;
  seed: number;
  dateKey?: string;
  finalTick: number;
  elapsedSec: number;
  score: number;
  wave: number;
  sprintNumber: number;
  maxCombo: number;
  comboRank: ComboRank;
  quotaBurned: number;
  quotaTarget: number;
  commitsEarned: number;
  enemiesKilled: number;
  enemiesErased: number;
  enemiesCompressed: number;
  bossesKilled: number;
  linesDeleted: number;
  bloatDeletedPct: number;
  reusePct: number;
  coreUptimePct: number;
  debtResolved: number;
  debtRotTriggered: number;
  achievementsUnlocked: string[];
  finalHash: string;
  voiceMode: VoiceMode;
  heroEnd: HeroId;
  playedAtUtc: string;
  replay?: ReplayData;
}

export interface ReplayData {
  version: number;
  seed: number;
  mode: GameMode;
  dateKey?: string;
  heroStart?: HeroId;
  megacaveMode?: boolean;
  mutators?: EndlessMutatorId[];
  metaHash: string;
  rleInputs: string;
  finalTick: number;
  finalScore: number;
  finalHash: string;
}

export interface MetaSave {
  version: number;
  commits: number;
  totalCommitsEarned: number;
  labLevels: Record<string, number>;
  achievements: string[];
  leaderboard: LeaderboardEntry[];
  dailyBest: Record<string, { score: number; hash: string; wave: number; victory: boolean }>;
  unlockedModes: GameMode[];
  megacaveUnlocked: boolean;
  settings: GameSettings;
  lastReplay: ReplayData | null;
  totalRuns: number;
  totalWins: number;
  totalKills: number;
  bestScore: number;
}

export type DebugJumpTarget =
  | { kind: 'wave'; wave: number }
  | { kind: 'biome'; biome: BiomeId }
  | { kind: 'boss'; boss: BossKind }
  | { kind: 'draft' }
  | { kind: 'ult_ready' }
  | { kind: 'fake_victory' }
  | { kind: 'pager_alarm' }
  | { kind: 'victory' }
  | { kind: 'game_over' }
  | { kind: 'core_low' }
  | { kind: 'hero_low' }
  | { kind: 'native_date_pickup' };

export interface RenderStats {
  backend: 'webgl2' | 'canvas2d';
  drawCalls: number;
  particlesActive: number;
  decalsActive: number;
  beamsActive: number;
  renderMs: number;
  dpr: number;
  width: number;
  height: number;
  cameraX: number;
  cameraY: number;
  cameraZoom: number;
}

// ---------------------------------------------------------------------------
// UI Callbacks & Context DTOs
// ---------------------------------------------------------------------------

export interface HudCallbacks {
  onPause: () => void;
  onToggleMute: () => void;
  onToggleAutoFire: () => void;
  onCycleVoice: () => void;
  onToggleLang: () => void;
  onTriggerUlt: () => void;
  onTriggerSwap: () => void;
  onTriggerDash: () => void;
  onTriggerAlt: () => void;
  onPickDraft: (index: 1 | 2 | 3) => void;
  onTouchInput: (state: Partial<TouchInputState>) => void;
}

export interface MenuCallbacks {
  onStartRun: (mode: GameMode, options?: { seed?: number; custom?: SeedConfig['customModifiers'] }) => void;
  onOpenScreen: (screen: UiScreen) => void;
  onResume: () => void;
  onRestart: () => void;
  onReturnTitle: () => void;
  onPickDraft: (index: 1 | 2 | 3) => void;
  onPurchaseLab: (nodeId: string) => void;
  onUpdateSettings: (partial: {
    lang?: Lang;
    voiceMode?: VoiceMode;
    render?: Partial<RenderSettings>;
    audio?: Partial<AudioSettings>;
    input?: Partial<InputSettings>;
  }) => void;
  onExportReplay: () => string;
  onImportReplayVerify: (json: string) => { ok: boolean; valid?: boolean; message: string; hash?: string };
  onResetSave: () => void;
}

export interface MenuContext {
  save: MetaSave;
  settings: GameSettings;
  snapshot: HudSnapshot | null;
  summary: RunSummary | null;
  draftCards: UpgradeCard[];
  labNodes: readonly LabNodeDef[];
  achievements: readonly AchievementDef[];
  modes: readonly ModeDef[];
  dailyDateKey: string;
  dailySeedValue: number;
  backend: 'webgl2' | 'canvas2d';
  saveRecovered: boolean;
  canResume: boolean;
  lastReplayJson: string;
}
