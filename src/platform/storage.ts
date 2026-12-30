/**
 * Versioned localStorage persistence, safe corrupt-data recovery,
 * custom seed sanitization, and strict replay JSON export/import.
 *
 * Zero DOM assumptions beyond guarded access to `globalThis.localStorage`.
 * Zero raw HTML execution — all validated fields are strictly typed primitives.
 */

import {
  DEFAULT_SETTINGS,
  MAX_LEADERBOARD_ENTRIES,
  REPLAY_VERSION,
  SAVE_VERSION,
  STORAGE_KEY,
} from '../core/constants';
import { fnv1aHash } from '../core/rng';
import type {
  AudioSettings,
  GameMode,
  GameSettings,
  HeroId,
  InputSettings,
  Lang,
  LeaderboardEntry,
  MetaSave,
  RenderSettings,
  ReplayData,
  VoiceMode,
} from '../core/types';

export const REPLAY_MAX_BYTES = 256 * 1024; // 256 KiB hard ceiling
export const CUSTOM_SEED_MAX_LEN = 64;
const MAX_RLE_LEN = 200_000;
const MAX_FINAL_TICK = 10_000_000;
const MAX_SAFE_STAT = 1_000_000_000_000; // 1e12 sane safe integer ceiling
const MAX_ACHIEVEMENTS = 64;
const MAX_DAILY_ENTRIES = 180;

const VALID_MODES = new Set<GameMode>([
  'standard',
  'quota_burn',
  'ponytail_ultra',
  'ultracave_blitz',
  'boss_rush',
  'endless',
  'daily',
  'custom',
  'attract',
]);

const VALID_LANGS = new Set<Lang>(['en', 'vi']);
const VALID_VOICES = new Set<VoiceMode>(['normal', 'caveman', 'ultracave', 'megacave']);
const VALID_HEROES = new Set<HeroId>(['ponytail', 'caveman', 'megacave']);
const VALID_TOUCH_MODES = new Set<InputSettings['showTouchControls']>(['auto', 'on', 'off']);
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const HEX_HASH_RE = /^[0-9a-f]{8}$/i;
const SAFE_RLE_RE = /^[\x20-\x7e]*$/;
const PURE_UINT_RE = /^[0-9]{1,10}$/;
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS_RE = /[\x00-\x1f\x7f]/g;

function sanitizeControlChars(str: string): string {
  return str.replace(CONTROL_CHARS_RE, '');
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function clampFinite(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

function nonNegInt(value: unknown, fallback = 0, max = MAX_SAFE_STAT): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(0, Math.floor(value)));
}

function utf8ByteLength(str: string): number {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(str).byteLength;
  }
  let bytes = 0;
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    if (code <= 0x7f) bytes += 1;
    else if (code <= 0x7ff) bytes += 2;
    else if (code >= 0xd800 && code <= 0xdbff) {
      const next = i + 1 < str.length ? str.charCodeAt(i + 1) : 0;
      if (next >= 0xdc00 && next <= 0xdfff) {
        bytes += 4;
        i += 1;
      } else {
        // Lone high surrogate encodes as 3-byte replacement char in UTF-8.
        bytes += 3;
      }
    } else bytes += 3;
  }
  return bytes;
}

function getStorage(): Storage | null {
  try {
    const s = globalThis.localStorage;
    if (!s || typeof s.getItem !== 'function' || typeof s.setItem !== 'function') {
      return null;
    }
    return s;
  } catch {
    return null;
  }
}

export function cloneDefaultSettings(): GameSettings {
  return {
    lang: DEFAULT_SETTINGS.lang,
    voiceMode: DEFAULT_SETTINGS.voiceMode,
    render: { ...DEFAULT_SETTINGS.render },
    audio: { ...DEFAULT_SETTINGS.audio },
    input: { ...DEFAULT_SETTINGS.input },
  };
}

/**
 * Self-contained default MetaSave matching src/core/types.ts verbatim.
 * Avoids coupling platform storage to mutable meta progression internals.
 */
export function createDefaultSave(): MetaSave {
  return {
    version: SAVE_VERSION,
    commits: 0,
    totalCommitsEarned: 0,
    labLevels: {},
    achievements: [],
    leaderboard: [],
    dailyBest: {},
    unlockedModes: [
      'standard',
      'quota_burn',
      'ponytail_ultra',
      'ultracave_blitz',
      'boss_rush',
      'endless',
      'daily',
      'custom',
    ],
    megacaveUnlocked: false,
    settings: cloneDefaultSettings(),
    lastReplay: null,
    totalRuns: 0,
    totalWins: 0,
    totalKills: 0,
    bestScore: 0,
  };
}

function sanitizeRenderSettings(raw: unknown): RenderSettings {
  const base = DEFAULT_SETTINGS.render;
  if (!isPlainObject(raw)) return { ...base };
  return {
    postFx: typeof raw.postFx === 'boolean' ? raw.postFx : base.postFx,
    reducedFx: typeof raw.reducedFx === 'boolean' ? raw.reducedFx : base.reducedFx,
    colorblindMode: typeof raw.colorblindMode === 'boolean' ? raw.colorblindMode : base.colorblindMode,
    showLineNumbers: typeof raw.showLineNumbers === 'boolean' ? raw.showLineNumbers : base.showLineNumbers,
    showDamageNumbers: typeof raw.showDamageNumbers === 'boolean' ? raw.showDamageNumbers : base.showDamageNumbers,
    megacaveSkin: typeof raw.megacaveSkin === 'boolean' ? raw.megacaveSkin : base.megacaveSkin,
    maxDpr: clampFinite(raw.maxDpr, Math.min(2, base.maxDpr), 1, 2),
  };
}

function sanitizeAudioSettings(raw: unknown): AudioSettings {
  const base = DEFAULT_SETTINGS.audio;
  if (!isPlainObject(raw)) return { ...base };
  return {
    muted: typeof raw.muted === 'boolean' ? raw.muted : base.muted,
    sfxVolume: clampFinite(raw.sfxVolume, base.sfxVolume, 0, 1),
    musicVolume: clampFinite(raw.musicVolume, base.musicVolume, 0, 1),
    pagerAlarmVolume: clampFinite(raw.pagerAlarmVolume, base.pagerAlarmVolume, 0, 1),
  };
}

function sanitizeInputSettings(raw: unknown): InputSettings {
  const base = DEFAULT_SETTINGS.input;
  if (!isPlainObject(raw)) return { ...base };
  const touch = raw.showTouchControls;
  return {
    autoFire: typeof raw.autoFire === 'boolean' ? raw.autoFire : base.autoFire,
    slowMoAssist: typeof raw.slowMoAssist === 'boolean' ? raw.slowMoAssist : base.slowMoAssist,
    mouseAim: typeof raw.mouseAim === 'boolean' ? raw.mouseAim : base.mouseAim,
    showTouchControls:
      typeof touch === 'string' && VALID_TOUCH_MODES.has(touch as InputSettings['showTouchControls'])
        ? (touch as InputSettings['showTouchControls'])
        : base.showTouchControls,
    swapKeyAlt: typeof raw.swapKeyAlt === 'boolean' ? raw.swapKeyAlt : base.swapKeyAlt,
  };
}

function sanitizeSettings(raw: unknown): GameSettings {
  if (!isPlainObject(raw)) return cloneDefaultSettings();
  const lang = typeof raw.lang === 'string' && VALID_LANGS.has(raw.lang as Lang) ? (raw.lang as Lang) : DEFAULT_SETTINGS.lang;
  const voiceMode =
    typeof raw.voiceMode === 'string' && VALID_VOICES.has(raw.voiceMode as VoiceMode)
      ? (raw.voiceMode as VoiceMode)
      : DEFAULT_SETTINGS.voiceMode;
  return {
    lang,
    voiceMode,
    render: sanitizeRenderSettings(raw.render),
    audio: sanitizeAudioSettings(raw.audio),
    input: sanitizeInputSettings(raw.input),
  };
}

function sanitizeLabLevels(raw: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (!isPlainObject(raw)) return out;
  for (const rawKey of Object.keys(raw)) {
    const key = sanitizeControlChars(rawKey);
    if (FORBIDDEN_KEYS.has(key) || key.length === 0 || key.length > 64) continue;
    const val = raw[rawKey];
    if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
      out[key] = Math.min(20, Math.floor(val));
    }
  }
  return out;
}

function sanitizeAchievements(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const clean = sanitizeControlChars(item);
    if (clean.length === 0 || clean.length > 64) continue;
    if (seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
    if (out.length >= MAX_ACHIEVEMENTS) break;
  }
  return out;
}

function sanitizeLeaderboard(raw: unknown): LeaderboardEntry[] {
  if (!Array.isArray(raw)) return [];
  const entries: LeaderboardEntry[] = [];
  for (const item of raw) {
    if (!isPlainObject(item)) continue;
    if (typeof item.id !== 'string') continue;
    const cleanId = sanitizeControlChars(item.id);
    if (cleanId.length === 0 || cleanId.length > 80) continue;
    if (typeof item.score !== 'number' || !Number.isFinite(item.score) || item.score < 0) continue;
    if (typeof item.wave !== 'number' || !Number.isFinite(item.wave) || item.wave < 0) continue;
    if (typeof item.mode !== 'string' || !VALID_MODES.has(item.mode as GameMode)) continue;
    if (typeof item.seed !== 'number' || !Number.isFinite(item.seed)) continue;
    if (typeof item.victory !== 'boolean') continue;
    if (typeof item.finalHash !== 'string' || !HEX_HASH_RE.test(item.finalHash)) continue;
    if (typeof item.playedAtUtc !== 'string') continue;
    const cleanPlayedAt = sanitizeControlChars(item.playedAtUtc);
    if (cleanPlayedAt.length > 40) continue;
    const voiceMode: VoiceMode =
      typeof item.voiceMode === 'string' && VALID_VOICES.has(item.voiceMode as VoiceMode)
        ? (item.voiceMode as VoiceMode)
        : 'caveman';
    const heroEnd: HeroId =
      typeof item.heroEnd === 'string' && VALID_HEROES.has(item.heroEnd as HeroId)
        ? (item.heroEnd as HeroId)
        : 'ponytail';

    const entry: LeaderboardEntry = {
      id: cleanId,
      score: nonNegInt(item.score, 0),
      wave: nonNegInt(item.wave, 0, MAX_FINAL_TICK),
      mode: item.mode as GameMode,
      seed: (Math.trunc(item.seed) >>> 0),
      victory: item.victory,
      linesDeleted: nonNegInt(item.linesDeleted, 0),
      finalHash: item.finalHash.toLowerCase(),
      playedAtUtc: cleanPlayedAt,
      voiceMode,
      heroEnd,
    };
    if (typeof item.dateKey === 'string') {
      const cleanDateKey = sanitizeControlChars(item.dateKey);
      if (cleanDateKey.length <= 32) {
        entry.dateKey = cleanDateKey;
      }
    }
    entries.push(entry);
  }
  entries.sort((a, b) => b.score - a.score);
  return entries.slice(0, MAX_LEADERBOARD_ENTRIES);
}

function sanitizeDailyBest(raw: unknown): MetaSave['dailyBest'] {
  const out: MetaSave['dailyBest'] = {};
  if (!isPlainObject(raw)) return out;
  let count = 0;
  for (const rawKey of Object.keys(raw)) {
    const key = sanitizeControlChars(rawKey);
    if (FORBIDDEN_KEYS.has(key) || key.length === 0 || key.length > 32) continue;
    const item = raw[rawKey];
    if (!isPlainObject(item)) continue;
    if (typeof item.score !== 'number' || !Number.isFinite(item.score) || item.score < 0) continue;
    if (typeof item.hash !== 'string' || !HEX_HASH_RE.test(item.hash)) continue;
    out[key] = {
      score: nonNegInt(item.score, 0),
      hash: item.hash.toLowerCase(),
      wave: nonNegInt(item.wave, 0, MAX_FINAL_TICK),
      victory: Boolean(item.victory),
    };
    count += 1;
    if (count >= MAX_DAILY_ENTRIES) break;
  }
  return out;
}

function sanitizeUnlockedModes(raw: unknown): GameMode[] {
  const defaults: GameMode[] = createDefaultSave().unlockedModes;
  if (!Array.isArray(raw)) return defaults;
  const set = new Set<GameMode>(defaults);
  for (const item of raw) {
    if (typeof item === 'string' && VALID_MODES.has(item as GameMode)) {
      set.add(item as GameMode);
    }
  }
  return Array.from(set);
}

const VALID_MUTATORS = new Set<string>([
  'o_n2_surge',
  'cache_bust',
  'no_deps_ironman',
  'fail_closed_review',
  'cavecrew_swarm',
  'no_trigger_debt',
]);

function validateReplayObject(raw: unknown): { ok: true; replay: ReplayData } | { ok: false; error: string } {
  if (!isPlainObject(raw)) {
    return { ok: false, error: 'Replay payload must be a JSON object.' };
  }
  if (raw.version !== REPLAY_VERSION) {
    return { ok: false, error: `Unsupported replay version (expected ${REPLAY_VERSION}).` };
  }
  if (typeof raw.seed !== 'number' || !Number.isFinite(raw.seed) || !Number.isInteger(raw.seed)) {
    return { ok: false, error: 'Replay seed must be a finite integer.' };
  }
  if (typeof raw.mode !== 'string' || !VALID_MODES.has(raw.mode as GameMode)) {
    return { ok: false, error: 'Replay mode is unrecognized.' };
  }
  if (raw.dateKey !== undefined && (typeof raw.dateKey !== 'string' || raw.dateKey.length > 32)) {
    return { ok: false, error: 'Replay dateKey is invalid.' };
  }
  if (raw.heroStart !== undefined && (typeof raw.heroStart !== 'string' || !VALID_HEROES.has(raw.heroStart as HeroId))) {
    return { ok: false, error: 'Replay heroStart is unrecognized.' };
  }
  if (raw.megacaveMode !== undefined && typeof raw.megacaveMode !== 'boolean') {
    return { ok: false, error: 'Replay megacaveMode must be a boolean.' };
  }
  if (raw.mutators !== undefined) {
    if (!Array.isArray(raw.mutators) || raw.mutators.length > 16) {
      return { ok: false, error: 'Replay mutators must be a valid array.' };
    }
    for (const m of raw.mutators) {
      if (typeof m !== 'string' || !VALID_MUTATORS.has(m)) {
        return { ok: false, error: 'Replay contains an unrecognized mutator.' };
      }
    }
  }
  if (typeof raw.metaHash !== 'string' || !HEX_HASH_RE.test(raw.metaHash)) {
    return { ok: false, error: 'Replay metaHash must be an 8-character hex digest.' };
  }
  if (typeof raw.finalHash !== 'string' || !HEX_HASH_RE.test(raw.finalHash)) {
    return { ok: false, error: 'Replay finalHash must be an 8-character hex digest.' };
  }
  if (typeof raw.rleInputs !== 'string') {
    return { ok: false, error: 'Replay rleInputs must be a string.' };
  }
  if (raw.rleInputs.length > MAX_RLE_LEN) {
    return { ok: false, error: `Replay rleInputs exceeds max length (${MAX_RLE_LEN}).` };
  }
  if (!SAFE_RLE_RE.test(raw.rleInputs) || raw.rleInputs.includes('<') || raw.rleInputs.includes('>')) {
    return { ok: false, error: 'Replay rleInputs contains disallowed characters.' };
  }
  if (
    typeof raw.finalTick !== 'number' ||
    !Number.isFinite(raw.finalTick) ||
    !Number.isInteger(raw.finalTick) ||
    raw.finalTick < 0 ||
    raw.finalTick > MAX_FINAL_TICK
  ) {
    return { ok: false, error: 'Replay finalTick must be a valid non-negative integer.' };
  }
  if (typeof raw.finalScore !== 'number' || !Number.isFinite(raw.finalScore) || raw.finalScore < 0) {
    return { ok: false, error: 'Replay finalScore must be a non-negative finite number.' };
  }

  const replay: ReplayData = {
    version: REPLAY_VERSION,
    seed: raw.seed >>> 0,
    mode: raw.mode as GameMode,
    metaHash: raw.metaHash.toLowerCase(),
    rleInputs: raw.rleInputs,
    finalTick: raw.finalTick,
    finalScore: nonNegInt(raw.finalScore, 0),
    finalHash: raw.finalHash.toLowerCase(),
  };
  if (typeof raw.dateKey === 'string') {
    const cleanDateKey = sanitizeControlChars(raw.dateKey);
    if (cleanDateKey.length > 0) {
      replay.dateKey = cleanDateKey;
    }
  }
  if (typeof raw.heroStart === 'string' && VALID_HEROES.has(raw.heroStart as HeroId)) {
    replay.heroStart = raw.heroStart as HeroId;
  }
  if (typeof raw.megacaveMode === 'boolean') {
    replay.megacaveMode = raw.megacaveMode;
  }
  if (Array.isArray(raw.mutators)) {
    replay.mutators = raw.mutators.filter(
      (m): m is NonNullable<ReplayData['mutators']>[number] => typeof m === 'string' && VALID_MUTATORS.has(m),
    );
  }
  return { ok: true, replay };
}

function hydrateSave(raw: Record<string, unknown>): MetaSave {
  const replayCheck = raw.lastReplay ? validateReplayObject(raw.lastReplay) : null;
  const commits = nonNegInt(raw.commits, 0);
  const totalCommitsEarned = Math.max(commits, nonNegInt(raw.totalCommitsEarned, 0));
  return {
    version: SAVE_VERSION,
    commits,
    totalCommitsEarned,
    labLevels: sanitizeLabLevels(raw.labLevels),
    achievements: sanitizeAchievements(raw.achievements),
    leaderboard: sanitizeLeaderboard(raw.leaderboard),
    dailyBest: sanitizeDailyBest(raw.dailyBest),
    unlockedModes: sanitizeUnlockedModes(raw.unlockedModes),
    megacaveUnlocked: Boolean(raw.megacaveUnlocked),
    settings: sanitizeSettings(raw.settings),
    lastReplay: replayCheck && replayCheck.ok ? replayCheck.replay : null,
    totalRuns: nonNegInt(raw.totalRuns, 0),
    totalWins: nonNegInt(raw.totalWins, 0),
    totalKills: nonNegInt(raw.totalKills, 0),
    bestScore: nonNegInt(raw.bestScore, 0),
  };
}

/**
 * Loads the versioned MetaSave from localStorage with strict schema validation
 * and graceful recovery on corrupt, truncated, or mismatched payloads.
 */
export function loadSave(): { save: MetaSave; recovered: boolean } {
  const storage = getStorage();
  if (!storage) {
    return { save: createDefaultSave(), recovered: false };
  }

  let rawText: string | null = null;
  try {
    rawText = storage.getItem(STORAGE_KEY);
  } catch {
    return { save: createDefaultSave(), recovered: true };
  }

  if (rawText === null) {
    return { save: createDefaultSave(), recovered: false };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return { save: createDefaultSave(), recovered: true };
  }

  if (!isPlainObject(parsed)) {
    return { save: createDefaultSave(), recovered: true };
  }

  if (typeof parsed.version !== 'number' || !Number.isInteger(parsed.version)) {
    return { save: createDefaultSave(), recovered: true };
  }

  if (parsed.version !== SAVE_VERSION) {
    // Attempt non-destructive migration for older schema (< SAVE_VERSION) while flagging recovery.
    if (parsed.version > 0 && parsed.version < SAVE_VERSION) {
      return { save: hydrateSave(parsed), recovered: true };
    }
    return { save: createDefaultSave(), recovered: true };
  }

  return { save: hydrateSave(parsed), recovered: false };
}

/**
 * Persists a sanitized MetaSave snapshot to localStorage.
 * Never throws (returns false on storage quota / security errors).
 */
export function persistSave(save: MetaSave): boolean {
  const storage = getStorage();
  if (!storage) return false;
  try {
    const clean = hydrateSave(save as unknown as Record<string, unknown>);
    storage.setItem(STORAGE_KEY, JSON.stringify(clean));
    return true;
  } catch {
    return false;
  }
}

/**
 * Serializes a ReplayData record into clean formatted JSON for sharing / verification.
 */
export function exportReplayJson(replay: ReplayData): string {
  const check = validateReplayObject(replay);
  const payload = check.ok ? check.replay : replay;
  return JSON.stringify(payload, null, 2);
}

/**
 * Strictly parses and validates imported replay JSON (<= 256 KiB).
 * Never executes scripts/HTML and always returns a clear error message on failure.
 */
export function importReplayJson(
  json: string,
): { ok: true; replay: ReplayData } | { ok: false; error: string } {
  if (typeof json !== 'string') {
    return { ok: false, error: 'Replay input must be a string.' };
  }
  const trimmed = json.trim();
  if (trimmed.length === 0) {
    return { ok: false, error: 'Replay JSON is empty.' };
  }
  const byteLen = utf8ByteLength(trimmed);
  if (byteLen > REPLAY_MAX_BYTES) {
    return { ok: false, error: `Replay exceeds 256 KB limit (${byteLen} bytes).` };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return { ok: false, error: 'Replay contains malformed or truncated JSON.' };
  }

  return validateReplayObject(parsed);
}

export type CustomSeedValidation =
  | { ok: true; numericSeed: number; displayLabel: string }
  | { ok: false; code: 'empty' | 'too_long'; messageEn: string; messageVi: string };

/**
 * Validates and deterministically hashes a custom seed string.
 * Rejects empty/whitespace-only and oversized (> 64 chars) seeds cleanly.
 * Arbitrary symbols or HTML-like strings are hashed safely as plain text (never executed).
 */
export function validateCustomSeed(raw: string): CustomSeedValidation {
  if (typeof raw !== 'string') {
    return {
      ok: false,
      code: 'empty',
      messageEn: 'Enter a seed string (1–64 chars).',
      messageVi: 'Nhập seed hợp lệ (1–64 ký tự).',
    };
  }
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return {
      ok: false,
      code: 'empty',
      messageEn: 'Seed cannot be empty or whitespace only.',
      messageVi: 'Seed không được để trống.',
    };
  }
  if (trimmed.length > CUSTOM_SEED_MAX_LEN) {
    return {
      ok: false,
      code: 'too_long',
      messageEn: `Seed too long (max ${CUSTOM_SEED_MAX_LEN} chars).`,
      messageVi: `Seed quá dài (tối đa ${CUSTOM_SEED_MAX_LEN} ký tự).`,
    };
  }

  let numericSeed: number;
  if (PURE_UINT_RE.test(trimmed)) {
    const parsed = Number.parseInt(trimmed, 10) >>> 0;
    numericSeed = parsed === 0 ? 0x9e3779b9 : parsed;
  } else {
    const hex = fnv1aHash(`ship-or-rot-custom:${trimmed}`);
    const parsed = Number.parseInt(hex, 16) >>> 0;
    numericSeed = parsed === 0 ? 0x9e3779b9 : parsed;
  }

  return {
    ok: true,
    numericSeed,
    displayLabel: `#${numericSeed}`,
  };
}
