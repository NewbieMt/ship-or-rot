/**
 * Unit tests for platform storage, corrupt recovery, replay validation,
 * custom seed XSS safety, FixedLoop clamping/scaling, and 120ms input buffer.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FIXED_DT, REPLAY_VERSION, SAVE_VERSION, STORAGE_KEY } from '../../src/core/constants';
import type { ReplayData, RunSummary } from '../../src/core/types';
import {
  InputManager,
  consumeActionBuffer,
  createActionBuffer,
  pushActionBuffer,
  quantizeAimCoord,
  quantizeMoveAxis,
} from '../../src/platform/input';
import { FixedLoop } from '../../src/platform/loop';
import {
  CUSTOM_SEED_MAX_LEN,
  REPLAY_MAX_BYTES,
  createDefaultSave,
  exportReplayJson,
  importReplayJson,
  loadSave,
  persistSave,
  validateCustomSeed,
} from '../../src/platform/storage';
import { formatAsciiGainReport } from '../../src/ui/menus';

class MemoryStorage implements Storage {
  private readonly store = new Map<string, string>();
  public throwOnSet = false;

  get length(): number {
    return this.store.size;
  }

  clear(): void {
    this.store.clear();
  }

  getItem(key: string): string | null {
    return this.store.has(key) ? (this.store.get(key) as string) : null;
  }

  key(index: number): string | null {
    return Array.from(this.store.keys())[index] ?? null;
  }

  removeItem(key: string): void {
    this.store.delete(key);
  }

  setItem(key: string, value: string): void {
    if (this.throwOnSet) {
      throw new Error('QuotaExceededError');
    }
    this.store.set(key, value);
  }
}

function makeValidReplay(overrides: Partial<ReplayData> = {}): ReplayData {
  return {
    version: REPLAY_VERSION,
    seed: 20260420,
    mode: 'standard',
    metaHash: 'a1b2c3d4',
    rleInputs: '0:60:f1,60:12:m10f1',
    finalTick: 72,
    finalScore: 1450,
    finalHash: 'deadbeef',
    ...overrides,
  };
}

describe('platform/storage', () => {
  let memStorage: MemoryStorage;

  beforeEach(() => {
    memStorage = new MemoryStorage();
    vi.stubGlobal('localStorage', memStorage);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('returns default save with recovered=false when localStorage is empty', () => {
    const res = loadSave();
    expect(res.recovered).toBe(false);
    expect(res.save.version).toBe(SAVE_VERSION);
    expect(res.save.commits).toBe(0);
    expect(res.save.achievements).toEqual([]);
    expect(res.save.leaderboard).toEqual([]);
    expect(res.save.settings.lang).toBe('en');
    expect(res.save.unlockedModes).toContain('custom');
  });

  it('persists and reloads full MetaSave state cleanly including custom mode', () => {
    const save = createDefaultSave();
    save.commits = 420;
    save.totalCommitsEarned = 700;
    save.labLevels = { core_hp: 2, one_liner_crit: 1 };
    save.achievements = ['stars_351k', 'native_date'];
    save.megacaveUnlocked = true;
    save.settings.lang = 'vi';
    save.settings.voiceMode = 'ultracave';
    save.settings.render.reducedFx = true;
    save.settings.render.colorblindMode = true;
    save.settings.audio.sfxVolume = 0.4;
    save.settings.audio.musicVolume = 0.25;
    save.settings.audio.muted = true;
    save.lastReplay = makeValidReplay({
      heroStart: 'megacave',
      megacaveMode: true,
      mutators: ['o_n2_surge'],
    });
    save.leaderboard = [
      {
        id: 'run-1',
        score: 12345,
        wave: 10,
        mode: 'custom',
        seed: 777,
        victory: true,
        linesDeleted: 397,
        finalHash: '0123abcd',
        playedAtUtc: '2026-12-30T04:10:00Z',
        voiceMode: 'caveman',
        heroEnd: 'ponytail',
      },
    ];

    expect(persistSave(save)).toBe(true);
    const reloaded = loadSave();
    expect(reloaded.recovered).toBe(false);
    expect(reloaded.save.commits).toBe(420);
    expect(reloaded.save.labLevels).toEqual({ core_hp: 2, one_liner_crit: 1 });
    expect(reloaded.save.achievements).toEqual(['stars_351k', 'native_date']);
    expect(reloaded.save.megacaveUnlocked).toBe(true);
    expect(reloaded.save.unlockedModes).toContain('custom');
    expect(reloaded.save.settings.lang).toBe('vi');
    expect(reloaded.save.settings.voiceMode).toBe('ultracave');
    expect(reloaded.save.settings.render.reducedFx).toBe(true);
    expect(reloaded.save.settings.audio.muted).toBe(true);
    expect(reloaded.save.settings.audio.sfxVolume).toBeCloseTo(0.4);
    expect(reloaded.save.lastReplay?.finalHash).toBe('deadbeef');
    expect(reloaded.save.lastReplay?.heroStart).toBe('megacave');
    expect(reloaded.save.lastReplay?.megacaveMode).toBe(true);
    expect(reloaded.save.lastReplay?.mutators).toEqual(['o_n2_surge']);
    expect(reloaded.save.leaderboard).toHaveLength(1);
    expect(reloaded.save.leaderboard[0].mode).toBe('custom');
  });

  it('clamps 1e308 score/commits/lines, caps maxDpr <= 2, and strips control characters', () => {
    const poisoned = {
      version: SAVE_VERSION,
      commits: 1e308,
      totalCommitsEarned: 1e308,
      bestScore: 1e308,
      labLevels: { 'good\x00key': 2 },
      achievements: ['ach\x07\x1f_clean'],
      dailyBest: {
        '2026-12-30\x00': { score: 1e308, hash: 'abcdef01', wave: 1e308, victory: true },
      },
      settings: { render: { maxDpr: 5 } },
      leaderboard: [
        {
          id: 'run\x00id',
          score: 1e308,
          wave: 1e308,
          mode: 'standard',
          seed: 42,
          victory: true,
          linesDeleted: 1e308,
          finalHash: 'abcdef01',
          playedAtUtc: '2026-12-30T00:00:00Z\x1b',
          dateKey: '2026-12-30\n',
          voiceMode: 'caveman',
          heroEnd: 'ponytail',
        },
      ],
      lastReplay: makeValidReplay({
        finalScore: 1e308,
        dateKey: '2026-12-30\x00\x07',
      }),
    };
    memStorage.setItem(STORAGE_KEY, JSON.stringify(poisoned));
    const { save, recovered } = loadSave();
    expect(recovered).toBe(false);
    expect(save.commits).toBe(1_000_000_000_000);
    expect(save.totalCommitsEarned).toBe(1_000_000_000_000);
    expect(save.bestScore).toBe(1_000_000_000_000);
    expect(save.settings.render.maxDpr).toBe(2);
    expect(save.labLevels).toEqual({ goodkey: 2 });
    expect(save.achievements).toEqual(['ach_clean']);
    expect(save.leaderboard[0].id).toBe('runid');
    expect(save.leaderboard[0].score).toBe(1_000_000_000_000);
    expect(save.leaderboard[0].linesDeleted).toBe(1_000_000_000_000);
    expect(save.leaderboard[0].playedAtUtc).toBe('2026-12-30T00:00:00Z');
    expect(save.leaderboard[0].dateKey).toBe('2026-12-30');
    expect(save.dailyBest['2026-12-30']?.score).toBe(1_000_000_000_000);
    expect(save.lastReplay?.finalScore).toBe(1_000_000_000_000);
    expect(save.lastReplay?.dateKey).toBe('2026-12-30');
  });

  it('recovers safely from malformed, truncated, and non-object JSON', () => {
    const samples = ['{bad json', '{"version":1,', 'null', '[]', '42', '"hello"', ''];
    for (const raw of samples) {
      memStorage.setItem(STORAGE_KEY, raw);
      const res = loadSave();
      expect(res.recovered).toBe(true);
      expect(res.save.version).toBe(SAVE_VERSION);
      expect(res.save.commits).toBe(0);
    }
  });

  it('recovers safely from empty object and wrong schema versions', () => {
    memStorage.setItem(STORAGE_KEY, '{}');
    expect(loadSave().recovered).toBe(true);

    memStorage.setItem(STORAGE_KEY, JSON.stringify({ version: 99, commits: -500 }));
    const future = loadSave();
    expect(future.recovered).toBe(true);
    expect(future.save.version).toBe(SAVE_VERSION);
    expect(future.save.commits).toBe(0);

    memStorage.setItem(STORAGE_KEY, JSON.stringify({ version: 0, commits: 15 }));
    const legacy = loadSave();
    expect(legacy.recovered).toBe(true);
    expect(legacy.save.version).toBe(SAVE_VERSION);
  });

  it('sanitizes negative commits, prototype-pollution keys, duplicates, volumes, and leaderboard cap', () => {
    const nasty = JSON.parse(
      `{"version":${SAVE_VERSION},"commits":-999,"labLevels":{"__proto__":{"polluted":true},"constructor":5,"good":3},"achievements":["a","a","b"],"settings":{"lang":"jp","voiceMode":"invalid","audio":{"sfxVolume":99,"musicVolume":-5}},"leaderboard":[]}`,
    );
    for (let i = 0; i < 15; i++) {
      nasty.leaderboard.push({
        id: `r-${i}`,
        score: i * 100,
        wave: 3,
        mode: 'standard',
        seed: i + 1,
        victory: false,
        linesDeleted: 10,
        finalHash: 'abcdef01',
        playedAtUtc: '2026-12-30T00:00:00Z',
        voiceMode: 'caveman',
        heroEnd: 'caveman',
      });
    }
    memStorage.setItem(STORAGE_KEY, JSON.stringify(nasty));

    const { save, recovered } = loadSave();
    expect(recovered).toBe(false);
    expect(save.commits).toBe(0);
    expect(save.labLevels).toEqual({ good: 3 });
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(save.achievements).toEqual(['a', 'b']);
    expect(save.settings.lang).toBe('en');
    expect(save.settings.voiceMode).toBe('caveman');
    expect(save.settings.audio.sfxVolume).toBe(1);
    expect(save.settings.audio.musicVolume).toBe(0);
    expect(save.leaderboard).toHaveLength(10);
    expect(save.leaderboard[0].score).toBe(1400);
  });

  it('returns false without throwing when storage quota fails on persistSave', () => {
    memStorage.throwOnSet = true;
    expect(persistSave(createDefaultSave())).toBe(false);
  });

  it('exports and imports valid replay JSON with strict round-trip parity including heroStart & megacaveMode', () => {
    const replay = makeValidReplay({
      heroStart: 'megacave',
      megacaveMode: true,
      mutators: ['cache_bust'],
    });
    const json = exportReplayJson(replay);
    const parsed = importReplayJson(json);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.replay).toEqual(replay);
    }
  });

  it('rejects malformed, mismatched, HTML-bearing, invalid-mutator, and oversized replay JSON payloads', () => {
    expect(importReplayJson('').ok).toBe(false);
    expect(importReplayJson('{bad').ok).toBe(false);
    expect(importReplayJson('{}').ok).toBe(false);
    expect(importReplayJson(JSON.stringify(makeValidReplay({ version: 42 }))).ok).toBe(false);
    expect(importReplayJson(JSON.stringify(makeValidReplay({ finalHash: 'not-hex!' }))).ok).toBe(false);
    expect(importReplayJson(JSON.stringify(makeValidReplay({ mode: 'fake_mode' as never }))).ok).toBe(false);
    expect(importReplayJson(JSON.stringify(makeValidReplay({ heroStart: 'unknown' as never }))).ok).toBe(false);
    expect(importReplayJson(JSON.stringify(makeValidReplay({ megacaveMode: 'yes' as never }))).ok).toBe(false);
    expect(importReplayJson(JSON.stringify(makeValidReplay({ mutators: ['bogus' as never] }))).ok).toBe(false);
    expect(importReplayJson(JSON.stringify(makeValidReplay({ finalScore: -10 }))).ok).toBe(false);
    expect(importReplayJson(JSON.stringify(makeValidReplay({ rleInputs: '<script>alert(1)</script>' }))).ok).toBe(false);

    const huge = JSON.stringify({ ...makeValidReplay(), pad: 'x'.repeat(REPLAY_MAX_BYTES + 1024) });
    const hugeRes = importReplayJson(huge);
    expect(hugeRes.ok).toBe(false);
    if (!hugeRes.ok) {
      expect(hugeRes.error).toContain('256 KB');
    }
  });

  it('validates custom seeds safely including XSS payloads and length bounds', () => {
    expect(validateCustomSeed('').ok).toBe(false);
    expect(validateCustomSeed('   \t\n  ').ok).toBe(false);
    expect(validateCustomSeed('a'.repeat(CUSTOM_SEED_MAX_LEN + 1)).ok).toBe(false);

    const numeric = validateCustomSeed('2026');
    expect(numeric.ok).toBe(true);
    if (numeric.ok) {
      expect(numeric.numericSeed).toBe(2026);
    }

    const xss = '<img src=x onerror=window.__XSS__=1>"\'&<script>';
    const r1 = validateCustomSeed(xss);
    const r2 = validateCustomSeed(xss);
    expect(r1.ok).toBe(true);
    if (r1.ok && r2.ok) {
      expect(r1.numericSeed).toBe(r2.numericSeed);
      expect(Number.isFinite(r1.numericSeed)).toBe(true);
      expect(r1.numericSeed).toBeGreaterThan(0);
    }
  });
});

describe('platform/loop', () => {
  it('ticks at fixed 60Hz, clamps dt spikes <= 0.05s, guards NaN/backward nowMs, and clamps speedScale to [0.1, 4]', () => {
    let ticks = 0;
    let renders = 0;
    const loop = new FixedLoop(
      FIXED_DT,
      () => {
        ticks += 1;
      },
      () => {
        renders += 1;
      },
    );

    loop.stepFrame(1000);
    expect(ticks).toBe(0);
    expect(renders).toBe(1);

    // NaN / Infinity timestamps must be ignored without corrupting state
    loop.stepFrame(Number.NaN);
    loop.stepFrame(Number.POSITIVE_INFINITY);
    expect(renders).toBe(1);

    // Backward timestamp must produce 0 ticks and resync cleanly
    loop.stepFrame(500);
    expect(ticks).toBe(0);
    expect(renders).toBe(2);

    // 10-second stall must clamp to <= 0.05s (3 ticks at 60Hz)
    loop.stepFrame(11000);
    expect(ticks).toBe(3);

    // speedScale bounds [0.1, 4.0]
    loop.setSpeedScale(-5);
    expect(loop.getSpeedScale()).toBe(0.1);
    loop.setSpeedScale(99);
    expect(loop.getSpeedScale()).toBe(4.0);
    loop.setSpeedScale(Number.NaN);
    expect(loop.getSpeedScale()).toBe(4.0);

    // Slow-mo 0.85x over 50ms => 42.5ms accumulated => 2 ticks
    ticks = 0;
    loop.setSpeedScale(0.85);
    loop.stepFrame(11050);
    expect(ticks).toBe(2);

    // Paused freezes ticks while continuing renders
    ticks = 0;
    const rendersBeforePause = renders;
    loop.setPaused(true);
    loop.stepFrame(11100);
    expect(ticks).toBe(0);
    expect(renders).toBe(rendersBeforePause + 1);
  });

  it('keeps RAF loop alive and exposes getLastError() when onTick throws', () => {
    const rafCallbacks: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      rafCallbacks.push(cb);
      return rafCallbacks.length;
    });
    vi.stubGlobal('cancelAnimationFrame', () => {});
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      let calls = 0;
      const loop = new FixedLoop(
        FIXED_DT,
        () => {
          calls += 1;
          throw new Error('boom');
        },
        () => {},
      );
      loop.start();
      expect(rafCallbacks).toHaveLength(1);
      rafCallbacks[0](0);
      expect(rafCallbacks).toHaveLength(2);
      rafCallbacks[1](20);
      expect(calls).toBe(1);
      expect(loop.getLastError()).toBeInstanceOf(Error);
      expect(rafCallbacks).toHaveLength(3);
      // Error logged once for repeated identical error message
      rafCallbacks[2](40);
      expect(errSpy).toHaveBeenCalledTimes(1);
      loop.stop();
    } finally {
      errSpy.mockRestore();
      vi.unstubAllGlobals();
    }
  });

  it('estimates FPS smoothly from normal 16.67ms frames', () => {
    const loop = new FixedLoop(FIXED_DT, () => {}, () => {});
    let ms = 0;
    for (let i = 0; i < 20; i++) {
      loop.stepFrame(ms);
      ms += 1000 / 60;
    }
    expect(loop.getFps()).toBeGreaterThanOrEqual(55);
    expect(loop.getFps()).toBeLessThanOrEqual(65);
  });
});

describe('platform/input hardening, quantization & 120ms buffer', () => {
  it('buffers swap/dash within 120ms, consumes once, and expires strictly after 120ms', () => {
    const buf = createActionBuffer();
    pushActionBuffer(buf, 'swap', 1.0);
    expect(consumeActionBuffer(buf, 'swap', 1.11)).toBe(true);
    // Single-use consume
    expect(consumeActionBuffer(buf, 'swap', 1.115)).toBe(false);

    pushActionBuffer(buf, 'dash', 2.0);
    expect(consumeActionBuffer(buf, 'dash', 2.13)).toBe(false);
  });

  it('clamps extreme touch 1e308/NaN inputs, keeps autoFire separate from frame.fire, quantizes frames, and guards malformed gamepads', () => {
    const noop = () => {};
    const fakeTarget = {
      addEventListener: noop,
      removeEventListener: noop,
    } as unknown as HTMLElement;
    const fakeCanvas = {
      addEventListener: noop,
      removeEventListener: noop,
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 1280, height: 720 }),
    } as unknown as HTMLCanvasElement;

    vi.stubGlobal('navigator', {
      getGamepads: () => [{ connected: true, axes: undefined, buttons: undefined }],
    });

    try {
      const mgr = new InputManager(fakeTarget, fakeCanvas);
      mgr.setSettings({
        autoFire: true,
        slowMoAssist: false,
        mouseAim: true,
        showTouchControls: 'auto',
        swapKeyAlt: false,
      });

      // Extreme touch aim must never produce Infinity or NaN!
      mgr.setTouchState({
        moveX: 1e308,
        moveY: Number.NaN,
        aimX: 1e308,
        aimY: -1e308,
        aimActive: true,
        fire: false,
      });
      const frame = mgr.sampleFrame(7, { x: 10.7, y: -20.3 }, (x, y) => ({ x, y }));
      expect(Number.isFinite(frame.moveX)).toBe(true);
      expect(Number.isFinite(frame.moveY)).toBe(true);
      expect(Number.isFinite(frame.aimX)).toBe(true);
      expect(Number.isFinite(frame.aimY)).toBe(true);
      expect(frame.moveX).toBe(quantizeMoveAxis(frame.moveX));
      expect(frame.moveY).toBe(quantizeMoveAxis(frame.moveY));
      expect(Number.isInteger(frame.aimX)).toBe(true);
      expect(Number.isInteger(frame.aimY)).toBe(true);
      expect(frame.aimX).toBe(quantizeAimCoord(frame.aimX));
      expect(frame.aimY).toBe(quantizeAimCoord(frame.aimY));
      // Crucial: autoFire ON without manual LMB/touch/RT must leave frame.fire false so simulation auto-aim runs.
      expect(frame.autoFire).toBe(true);
      expect(frame.fire).toBe(false);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('ui/menus ASCII /ponytail-gain report (shared core/meta.ts)', () => {
  it('renders aligned /ponytail-gain bars with real summary metrics in EN and VI without -0', () => {
    const summary: RunSummary = {
      victory: true,
      mode: 'standard',
      seed: 2026,
      finalTick: 5400,
      elapsedSec: 90,
      score: 48200,
      wave: 10,
      sprintNumber: 1,
      maxCombo: 44,
      comboRank: 'S',
      quotaBurned: 45000,
      quotaTarget: 50000,
      commitsEarned: 120,
      enemiesKilled: 180,
      enemiesErased: 12,
      enemiesCompressed: 45,
      bossesKilled: 3,
      linesDeleted: 1248,
      bloatDeletedPct: 88,
      reusePct: 72,
      coreUptimePct: 96,
      debtResolved: 4,
      debtRotTriggered: 1,
      achievementsUnlocked: ['stars_351k'],
      finalHash: 'a1b2c3d4',
      voiceMode: 'caveman',
      heroEnd: 'ponytail',
      playedAtUtc: '2026-12-30T04:15:00Z',
    };
    const enReport = formatAsciiGainReport(summary, 'en');
    expect(enReport).toContain('/ponytail-gain');
    expect(enReport).toContain('Bloat Deleted');
    expect(enReport).toContain('Lines Deleted: 1248');
    expect(enReport).toContain('a1b2c3d4');
    expect(enReport).toContain('█');

    const viReport = formatAsciiGainReport(summary, 'vi');
    expect(viReport).toContain('/ponytail-gain');
    expect(viReport).toContain('Bloat đã xóa');

    const zeroLocReport = formatAsciiGainReport({ ...summary, linesDeleted: 0 }, 'en');
    expect(zeroLocReport).not.toContain('-0');
  });
});
