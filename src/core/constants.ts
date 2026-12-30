/**
 * Core deterministic constants and design tokens for SHIP OR ROT: Ponytail x Caveman.
 *
 * Coordinate System Convention:
 *   Logical arena is 1440 x 900 world units, CENTERED at (0, 0).
 *   X in [-720, +720], Y in [-450, +450].
 *   The central Prod Core / Quota Furnace sits at (0, 0).
 *   Screen-to-world: wx = camX + (sx - viewW / 2) / zoom
 *                    wy = camY + (sy - viewH / 2) / zoom
 */

import type { ComboRank, GameSettings } from './types';

export const SAVE_VERSION = 1;
export const REPLAY_VERSION = 1;
export const STATE_VERSION = 1;
export const STORAGE_KEY = 'ship_or_rot_save_v1';

// ---------------------------------------------------------------------------
// Arena & Timing
// ---------------------------------------------------------------------------

export const ARENA_WIDTH = 1440;
export const ARENA_HEIGHT = 900;
export const ARENA_HALF_W = ARENA_WIDTH / 2; // 720
export const ARENA_HALF_H = ARENA_HEIGHT / 2; // 450
export const ARENA_MIN_X = -ARENA_HALF_W;
export const ARENA_MAX_X = ARENA_HALF_W;
export const ARENA_MIN_Y = -ARENA_HALF_H;
export const ARENA_MAX_Y = ARENA_HALF_H;
export const ARENA_WALL_MARGIN = 26;

export const FIXED_HZ = 60;
export const FIXED_DT = 1 / FIXED_HZ;
export const MAX_FRAME_DT = 0.05; // clamp RAF dt <= 50ms
export const INPUT_BUFFER_WINDOW = 0.12; // 120ms swap/dash/alt/ult buffer
export const SPATIAL_CELL_SIZE = 96;

// ---------------------------------------------------------------------------
// Entity & Pool Caps (bounded memory for soak & SwiftShader performance)
// ---------------------------------------------------------------------------

export const MAX_ENEMIES = 120;
export const MAX_PROJECTILES = 360;
export const MAX_PICKUPS = 96;
export const MAX_HAZARDS = 64;
export const MAX_BEAMS = 48;
export const MAX_DECALS = 128;
export const MAX_PARTICLES = 640;
export const MAX_DRONES = 6;
export const MAX_DEBT_ENTRIES = 12;
export const MAX_LEADERBOARD_ENTRIES = 10;

// ---------------------------------------------------------------------------
// Prod Core Constants
// ---------------------------------------------------------------------------

export const CORE_RADIUS = 44;
export const CORE_MAX_HP = 1000;
export const CORE_SOCKET_OFFSET = 108;
export const CORE_SOCKET_POSITIONS: ReadonlyArray<{ x: number; y: number }> = [
  { x: -CORE_SOCKET_OFFSET, y: -CORE_SOCKET_OFFSET * 0.72 },
  { x: CORE_SOCKET_OFFSET, y: -CORE_SOCKET_OFFSET * 0.72 },
  { x: -CORE_SOCKET_OFFSET, y: CORE_SOCKET_OFFSET * 0.72 },
  { x: CORE_SOCKET_OFFSET, y: CORE_SOCKET_OFFSET * 0.72 },
];

// ---------------------------------------------------------------------------
// Hero Base Constants
// ---------------------------------------------------------------------------

export const HERO_SPAWN_OFFSET_X = 185;
export const HERO_DEFAULT_RADIUS = 18;
export const HERO_DASH_DURATION = 0.18;
export const HERO_DASH_SPEED_MULT = 3.2;
export const HERO_SWAP_IFRAMES = 0.35;
export const HERO_SWAP_COOLDOWN = 0.4;
export const HERO_DASH_IFRAMES = 0.25;
export const HERO_BENCH_HP_REGEN_PER_SEC = 3.5;
export const HERO_BENCH_ENERGY_REGEN_PER_SEC = 10;
export const PONYTAIL_STILL_CHARGE_SEC = 0.8;
export const PONYTAIL_MAX_HP = 120;
export const PONYTAIL_SPEED = 270;
export const CAVEMAN_MAX_HP = 165;
export const CAVEMAN_SPEED = 245;
export const MEGACAVE_MAX_HP = 105;
export const MEGACAVE_SPEED = 295;
export const DUO_ULT_MAX_CHARGE = 100;
export const DUO_ULT_DURATION_SEC = 1.65;
export const DUO_ULT_BEAT_SEC = 0.42;
export const DUO_ULT_SLAM_SEC = 0.55;

export const HERO_HITBOX_MIN_DIST_FROM_CORE = CORE_RADIUS + HERO_DEFAULT_RADIUS + 4;

// ---------------------------------------------------------------------------
// Combat, Combo & Progression Constants
// ---------------------------------------------------------------------------

export const COMBO_DECAY_SEC = 4.2;
export const WARM_CACHE_BONUS_SEC = 6.0;
export const LINTED_DURATION_SEC = 5.0;
export const COMPRESSION_MIN_RATIO = 0.4;
export const COMPRESSION_MAX_RATIO = 0.65;
export const EXECUTE_RUNG6_THRESHOLD = 0.2;
export const PAGER_ALARM_CORE_PCT = 30;
export const PAGER_ALARM_HERO_PCT = 25;
export const DEFAULT_MAX_WAVES = 9; // 3 waves per biome x 3 biomes
export const QUOTA_DEFAULT_TARGET = 50_000;
export const STARS_ACHIEVEMENT_SCORE = 351_000;
export const BASE_XP_TO_NEXT = 60;
export const XP_SCALE_PER_LEVEL = 1.28;
export const DEBT_DEFAULT_SEC = 6.5;
export const DEBT_BASE_CAPACITY = 4;

export const COMBO_RANK_THRESHOLDS: ReadonlyArray<{ rank: ComboRank; minCombo: number }> = [
  { rank: 'LGTM', minCombo: 60 },
  { rank: 'S', minCombo: 38 },
  { rank: 'A', minCombo: 24 },
  { rank: 'B', minCombo: 14 },
  { rank: 'C', minCombo: 6 },
  { rank: 'D', minCombo: 0 },
];

export const COMBO_RANK_MULTIPLIERS: Record<ComboRank, number> = {
  D: 1.0,
  C: 1.15,
  B: 1.35,
  A: 1.6,
  S: 2.0,
  LGTM: 2.5,
};

// ---------------------------------------------------------------------------
// Palette & Visual Identity Tokens (shared by renderer & UI reference)
// ---------------------------------------------------------------------------

export const PALETTE = {
  // Arena void / terminal buffer
  voidBg: '#0d0f12',
  terminalBg: '#111111',
  gridLine: '#1b222c',
  gutterBg: '#0a0c0f',
  gutterText: '#4b5563',

  // Ponytail
  ponytailChalk: '#F3F4F6',
  ponytailCyan: '#67E8F9',
  ponytailEmerald: '#34D399',
  ponytailGlint: '#FFFFFF',
  ponytailHoodie: '#1F2937',

  // Caveman
  cavemanAmber: '#F0A63C',
  cavemanTerracotta: '#B45309',
  cavemanOchre: '#F59E0B',
  cavemanBasalt: '#292524',
  cavemanBone: '#FEF3C7',

  // Megacave
  megacaveJade: '#10B981',
  megacaveParchment: '#FEF3C7',
  megacaveInk: '#18181B',

  // Severity sigils (colorblind-coded shapes)
  sigilBug: '#EF4444', // diamond / spike
  sigilRisk: '#F59E0B', // triangle
  sigilNit: '#3B82F6', // square
  sigilQuestion: '#A855F7', // ring / star

  // Biomes
  biomeMonolithBg: '#101216',
  biomeMonolithAccent: '#F0A63C',
  biomeAbyssBg: '#081517',
  biomeAbyssAccent: '#10B981',
  biomeSingularityBg: '#180d1e',
  biomeSingularityAccent: '#F472B6',

  // Core / alerts
  coreGlow: '#67E8F9',
  coreWarn: '#F59E0B',
  coreCrit: '#EF4444',
  diffPlus: '#34D399',
  diffMinus: '#F87171',
} as const;

// ---------------------------------------------------------------------------
// Local Vietnamese-Safe Font Stacks (ZERO external CDN)
// ---------------------------------------------------------------------------

export const FONT_SANS = "'Liberation Sans', 'DejaVu Sans', system-ui, -apple-system, sans-serif";
export const FONT_MONO = "'Liberation Mono', 'DejaVu Sans Mono', ui-monospace, monospace";

// ---------------------------------------------------------------------------
// Default Settings
// ---------------------------------------------------------------------------

export const DEFAULT_SETTINGS: GameSettings = {
  lang: 'en',
  voiceMode: 'caveman',
  render: {
    postFx: true,
    reducedFx: false,
    colorblindMode: false,
    showLineNumbers: true,
    showDamageNumbers: true,
    megacaveSkin: false,
    maxDpr: 2,
  },
  audio: {
    muted: false,
    sfxVolume: 0.72,
    musicVolume: 0.45,
    pagerAlarmVolume: 0.55,
  },
  input: {
    autoFire: true,
    slowMoAssist: false,
    mouseAim: true,
    showTouchControls: 'auto',
    swapKeyAlt: true,
  },
};

// ---------------------------------------------------------------------------
// Helper lookup
// ---------------------------------------------------------------------------

export function getComboRank(combo: number): ComboRank {
  for (const entry of COMBO_RANK_THRESHOLDS) {
    if (combo >= entry.minCombo) {
      return entry.rank;
    }
  }
  return 'D';
}
