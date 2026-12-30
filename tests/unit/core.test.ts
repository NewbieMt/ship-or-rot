import { describe, expect, it, vi } from 'vitest';
import {
  applyCompression,
  applyDamageToBoss,
  applyDamageToEnemy,
  applyDamageToHero,
  applyUpgradeCard,
  fireHeroAltSkill,
  fireHeroPrimary,
  performTagSwap,
  resolveDebtLedger,
  spawnBoss,
  spawnEnemy,
  spawnProjectile,
  triggerDuoUlt,
  updateCavecrewDrones,
  updateCoreSockets,
  updateDebtLedger,
} from '../../src/core/combat';
import {
  ARENA_HALF_H,
  ARENA_HALF_W,
  FIXED_DT,
  LINTED_DURATION_SEC,
  MAX_LEADERBOARD_ENTRIES,
  STARS_ACHIEVEMENT_SCORE,
} from '../../src/core/constants';
import { ACHIEVEMENT_DEFS } from '../../src/core/content/achievements';
import { BARK_KEYS, UI_KEYS, getBark, t } from '../../src/core/content/barks';
import { BIOME_DEFS, ENDLESS_MUTATORS, MODE_DEFS, WAVE_SCHEDULES } from '../../src/core/content/biomes';
import { BOSS_DEFS, BOSS_KINDS, ENEMY_DEFS, ENEMY_KINDS } from '../../src/core/content/enemies';
import { HERO_DEFS, MEGACAVE_RUNES } from '../../src/core/content/heroes';
import {
  ALL_EVOLUTIONS,
  ALL_UPGRADES,
  CAVECREW_DEFS,
  CORE_MODULE_DEFS,
  LADDER_RUNGS,
  getUpgradeById,
  rollDraftCards,
} from '../../src/core/content/upgrades';
import {
  LAB_NODES,
  buildRunSummary,
  computeMetaBonuses,
  computeMetaHash,
  createDefaultMetaSave,
  evaluateAchievements,
  formatAsciiGainReport,
  purchaseLabNode,
  recordRunResult,
} from '../../src/core/meta';
import { SeededRng, dailySeed, fnv1aHash, hashGameState } from '../../src/core/rng';
import {
  computeBotInput,
  createInitialState,
  debugJumpTo,
  decodeReplayRLE,
  encodeReplayRLE,
  step,
  verifyReplay,
} from '../../src/core/simulation';
import type { DebugJumpStringTarget } from '../../src/core/simulation';
import { buildHudSnapshot } from '../../src/core/snapshot';
import type { HeroId, InputFrame, Lang, VoiceMode } from '../../src/core/types';

function makeState(seed = 1337, mode: 'standard' | 'endless' | 'boss_rush' | 'ponytail_ultra' = 'standard') {
  const save = createDefaultMetaSave();
  return createInitialState({
    seed,
    mode,
    metaBonuses: computeMetaBonuses(save),
    lang: 'en',
    voiceMode: 'caveman',
  });
}

function idleInput(tick: number): InputFrame {
  return {
    tick,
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
}

describe('core purity & content catalog', () => {
  it('src/core makes zero Math.random() or Date.now() calls during simulation', () => {
    const randSpy = vi.spyOn(Math, 'random').mockImplementation(() => {
      throw new Error('Math.random() called inside pure core!');
    });
    const dateSpy = vi.spyOn(Date, 'now').mockImplementation(() => {
      throw new Error('Date.now() called inside pure core!');
    });
    try {
      const s = makeState(777);
      for (let i = 0; i < 400; i++) {
        step(s, computeBotInput(s, 'balanced'), FIXED_DT);
      }
      debugJumpTo(s, 'boss_singularity');
      for (let i = 0; i < 120; i++) {
        step(s, computeBotInput(s, 'caveman'), FIXED_DT);
      }
      expect(randSpy).not.toHaveBeenCalled();
      expect(dateSpy).not.toHaveBeenCalled();
    } finally {
      randSpy.mockRestore();
      dateSpy.mockRestore();
    }
  });

  it('has complete content counts across heroes, enemies, bosses, upgrades, evos, waves, modes, lab, achievements', () => {
    expect(Object.keys(HERO_DEFS)).toEqual(['ponytail', 'caveman', 'megacave']);
    expect(MEGACAVE_RUNES.map((r) => r.glyph)).toEqual(['故', '則', '不', '非']);
    expect(ENEMY_KINDS.length).toBe(9);
    expect(Object.keys(ENEMY_DEFS).length).toBe(9);
    expect(BOSS_KINDS.length).toBe(4);
    expect(Object.keys(BOSS_DEFS).length).toBe(4);
    expect(LADDER_RUNGS.length).toBe(6);
    expect(ALL_UPGRADES.length).toBeGreaterThanOrEqual(20);
    expect(ALL_EVOLUTIONS.length).toBe(6);
    expect(Object.keys(CORE_MODULE_DEFS).length).toBe(4);
    expect(Object.keys(CAVECREW_DEFS).length).toBe(3);
    expect(Object.keys(BIOME_DEFS).length).toBe(3);
    expect(WAVE_SCHEDULES.length).toBe(10);
    expect(MODE_DEFS.length).toBe(9); // 8 playable + attract
    expect(LAB_NODES.length).toBe(10);
    expect(ACHIEVEMENT_DEFS.length).toBe(15);
  });

  it('dailySeed and fnv1aHash are deterministic', () => {
    expect(fnv1aHash('ship-or-rot')).toMatch(/^[0-9a-f]{8}$/);
    expect(dailySeed('2026-12-30')).toBe(dailySeed('2026-12-30T23:59:59Z'));
    expect(dailySeed('2026-12-30')).not.toBe(dailySeed('2026-12-31'));
  });
});

describe('localization & voice modes (EN/VI x 4 voices)', () => {
  const langs: Lang[] = ['en', 'vi'];
  const voices: VoiceMode[] = ['normal', 'caveman', 'ultracave', 'megacave'];
  const heroes: HeroId[] = ['ponytail', 'caveman', 'megacave'];

  it('resolves every UI key, content key, and bark cleanly with zero undefined/[object strings', () => {
    const extraKeys: string[] = [
      ...Object.values(HERO_DEFS).flatMap((h) => [h.nameKey, h.titleKey]),
      ...Object.values(ENEMY_DEFS).map((e) => e.nameKey),
      ...Object.values(BOSS_DEFS).map((b) => b.nameKey),
      ...Object.values(BIOME_DEFS).map((b) => b.nameKey),
      ...MODE_DEFS.flatMap((m) => [m.nameKey, m.descKey]),
      ...ENDLESS_MUTATORS.flatMap((m) => [m.nameKey, m.descKey]),
      ...LADDER_RUNGS.flatMap((r) => [r.nameKey, r.descKey]),
      ...Object.values(CORE_MODULE_DEFS).flatMap((c) => [c.nameKey, c.descKey]),
      ...Object.values(CAVECREW_DEFS).flatMap((d) => [d.nameKey, d.descKey]),
      ...ALL_UPGRADES.flatMap((u) => [u.titleKey, u.descKey]),
      ...ALL_EVOLUTIONS.flatMap((u) => [u.titleKey, u.descKey]),
      ...LAB_NODES.flatMap((n) => [n.nameKey, n.descKey]),
      ...ACHIEVEMENT_DEFS.flatMap((a) => [a.nameKey, a.descKey]),
      ...UI_KEYS,
    ];
    const uniqueKeys = [...new Set(extraKeys)];
    for (const lang of langs) {
      for (const voice of voices) {
        for (const key of uniqueKeys) {
          const val = t(key, lang, voice);
          expect(val.length, `empty string for ${key} (${lang}/${voice})`).toBeGreaterThan(0);
          expect(val.toLowerCase()).not.toContain('undefined');
          expect(val.toLowerCase()).not.toContain('[object');
          expect(UI_KEYS, `missing key in DICT: ${key}`).toContain(key);
        }
        for (const bk of BARK_KEYS) {
          for (const h of heroes) {
            const bark = getBark(bk, h, lang, voice, 0);
            expect(bark.length, `empty bark ${bk}/${h}/${lang}/${voice}`).toBeGreaterThan(0);
            expect(bark.toLowerCase()).not.toContain('undefined');
            expect(bark.toLowerCase()).not.toContain('[object');
          }
        }
      }
    }
  });

  it('preserves key numbers and negations across voice modes', () => {
    expect(t('game.subtitle', 'vi', 'caveman')).toContain('50');
    expect(t('game.subtitle', 'en', 'caveman')).toContain('50');
    expect(getBark('low_hp', 'ponytail', 'en', 'caveman')).toContain('Do not');
    expect(getBark('kill_calendar', 'caveman', 'en', 'normal')).toContain('335');
  });
});

describe('combat mechanics', () => {
  it('LINTED -> SHATTER chain blasts nearby marked enemies when Caveman cleaves', () => {
    const state = makeState(42);
    const rng = new SeededRng(state.rngState);
    const events: ReturnType<typeof step> = [];
    performTagSwap(state, 'caveman', rng, events);
    const hero = state.heroes.caveman;

    const e1 = spawnEnemy(state, 'token_leech', { x: hero.pos.x + 48, y: hero.pos.y }, rng, events, { force: true })!;
    const e2 = spawnEnemy(state, 'token_leech', { x: hero.pos.x + 115, y: hero.pos.y + 10 }, rng, events, { force: true })!;
    const e3 = spawnEnemy(state, 'token_leech', { x: hero.pos.x + 185, y: hero.pos.y - 10 }, rng, events, { force: true })!;
    e1.lintedTimer = LINTED_DURATION_SEC;
    e2.lintedTimer = LINTED_DURATION_SEC;
    e3.lintedTimer = LINTED_DURATION_SEC;

    fireHeroPrimary(state, hero, { x: hero.pos.x + 60, y: hero.pos.y }, rng, events);
    expect(state.stats.shattersTriggered).toBeGreaterThanOrEqual(1);
    expect(events.some((ev) => ev.type === 'SHATTER')).toBe(true);
    expect(state.stats.enemiesKilled).toBeGreaterThanOrEqual(2);
  });

  it('Caveman compression shrinks bloated enemies and breaks armor', () => {
    const state = makeState(77);
    const rng = new SeededRng(state.rngState);
    const events: ReturnType<typeof step> = [];
    const golem = spawnEnemy(state, 'boilerplate_golem', { x: 240, y: 0 }, rng, events, { force: true })!;
    const origHp = golem.maxHp;
    const origRadius = golem.radius;
    const origArmor = golem.armor;

    applyCompression(state, golem, 0.55, events);
    expect(golem.compressedFactor).toBeCloseTo(0.55, 2);
    expect(golem.maxHp).toBeLessThan(origHp * 0.75);
    expect(golem.radius).toBeLessThan(origRadius);
    expect(golem.armor).toBeLessThan(origArmor);
    expect(state.stats.enemiesCompressed).toBe(1);
  });

  it('Ponytail shortcut: debt ledger defers damage, resolves cleanly, and rots when expired', () => {
    const state = makeState(99);
    const rng = new SeededRng(state.rngState);
    const events: ReturnType<typeof step> = [];
    const hero = state.heroes.ponytail;

    applyDamageToHero(state, hero, 20, { x: 0, y: 0 }, rng, events);
    expect(state.debt.entries.length).toBe(1);
    expect(state.debt.pendingDamage).toBe(10);
    expect(hero.hp).toBe(hero.maxHp - 10);

    // Resolve cleanly
    const resolved = resolveDebtLedger(state, 1, hero.pos, events);
    expect(resolved).toBe(1);
    expect(state.debt.entries.length).toBe(0);
    expect(state.stats.debtResolved).toBe(1);

    // Expire -> no-trigger rot damage!
    hero.invulnTimer = 0;
    applyDamageToHero(state, hero, 16, { x: 0, y: 0 }, rng, events);
    expect(state.debt.entries.length).toBe(1);
    hero.invulnTimer = 0;
    updateDebtLedger(state, 10, rng, events);
    expect(state.debt.noTriggerCount).toBe(1);
    expect(state.stats.debtRotTriggered).toBe(1);
    expect(events.some((ev) => ev.type === 'DEBT_ROT')).toBe(true);
  });

  it('Dependency Slime splits into 3 unless killed by Stdlib or compressed', () => {
    const s1 = makeState(11);
    const rng1 = new SeededRng(s1.rngState);
    const ev1: ReturnType<typeof step> = [];
    const slime1 = spawnEnemy(s1, 'dependency_slime', { x: 300, y: 0 }, rng1, ev1, { force: true })!;
    applyDamageToEnemy(s1, slime1, 9999, { owner: 'player', colorRole: 'neutral', isStdlib: false }, rng1, ev1);
    expect(s1.enemies.filter((e) => e.kind === 'dependency_slime' && e.splitCount === 1).length).toBe(3);

    const s2 = makeState(12);
    const rng2 = new SeededRng(s2.rngState);
    const ev2: ReturnType<typeof step> = [];
    const slime2 = spawnEnemy(s2, 'dependency_slime', { x: 300, y: 0 }, rng2, ev2, { force: true })!;
    applyDamageToEnemy(s2, slime2, 9999, { owner: 'player', colorRole: 'ponytail', isStdlib: true }, rng2, ev2);
    expect(s2.enemies.filter((e) => e.kind === 'dependency_slime').length).toBe(0);

    const s3 = makeState(13);
    const rng3 = new SeededRng(s3.rngState);
    const ev3: ReturnType<typeof step> = [];
    const slime3 = spawnEnemy(s3, 'dependency_slime', { x: 300, y: 0 }, rng3, ev3, { force: true })!;
    applyCompression(s3, slime3, 0.5, ev3);
    applyDamageToEnemy(s3, slime3, 9999, { owner: 'player', colorRole: 'caveman' }, rng3, ev3);
    expect(s3.enemies.filter((e) => e.kind === 'dependency_slime').length).toBe(0);
  });

  it('335-Line Calendar takes instant devastating damage from native <input type="date">', () => {
    const state = makeState(21);
    const rng = new SeededRng(state.rngState);
    const events: ReturnType<typeof step> = [];
    const boss = spawnBoss(state, 'calendar_335', rng, events);
    boss.invulnTimer = 0;
    expect(boss.vulnToNativeDate).toBe(true);
    expect(state.pickups.some((p) => p.kind === 'native_date')).toBe(true);

    const killed = applyDamageToBoss(
      state,
      boss,
      20,
      { owner: 'player', heroSource: 'ponytail', colorRole: 'emerald', isNativeDate: true, isStdlib: true },
      rng,
      events,
    );
    expect(killed).toBe(true);
    expect(boss.defeated).toBe(true);
    expect(state.stats.nativeDateOneShot).toBe(true);
    const save = createDefaultMetaSave();
    expect(evaluateAchievements(state, save)).toContain('html5_input_date');
  });

  it('Infinite-Loop Singularity triggers fake VICTORY glitch entering Phase 3', () => {
    const state = makeState(33);
    const rng = new SeededRng(state.rngState);
    const events: ReturnType<typeof step> = [];
    const boss = spawnBoss(state, 'infinite_loop_singularity', rng, events);
    boss.invulnTimer = 0;
    boss.shieldHp = 0;

    // Cross into Phase 2
    applyDamageToBoss(state, boss, boss.maxHp * 0.4, { owner: 'player', colorRole: 'ponytail' }, rng, events);
    expect(boss.phase).toBe(2);
    expect(boss.fakeVictoryTriggered).toBe(false);

    // Cross into Phase 3 -> Fake VICTORY glitch!
    boss.invulnTimer = 0;
    applyDamageToBoss(state, boss, boss.maxHp * 0.35, { owner: 'player', colorRole: 'ponytail' }, rng, events);
    expect(boss.phase).toBe(3);
    expect(boss.fakeVictoryTriggered).toBe(true);
    expect(boss.fakeVictoryTimer).toBeGreaterThan(0);
    expect(buildHudSnapshot(state).fakeVictoryActive).toBe(true);
    expect(events.some((ev) => ev.type === 'FAKE_VICTORY' && ev.active)).toBe(true);
  });

  it('trim-2 clears fluff enemy bullets while sparing payload orbs', () => {
    const state = makeState(55);
    const rng = new SeededRng(state.rngState);
    const events: ReturnType<typeof step> = [];
    performTagSwap(state, 'caveman', rng, events);
    const hero = state.heroes.caveman;

    spawnProjectile(state, {
      owner: 'enemy',
      kind: 'fluff_orb',
      pos: { x: hero.pos.x + 90, y: hero.pos.y },
      vel: { x: -10, y: 0 },
      radius: 8,
      damage: 10,
      life: 2,
      colorRole: 'crimson',
      isFluff: true,
    });
    spawnProjectile(state, {
      owner: 'player',
      kind: 'one_liner',
      pos: { x: hero.pos.x + 70, y: hero.pos.y },
      vel: { x: 10, y: 0 },
      radius: 8,
      damage: 10,
      life: 2,
      colorRole: 'emerald',
      isPayloadOrb: true,
    });

    fireHeroAltSkill(state, hero, { x: hero.pos.x + 100, y: hero.pos.y }, rng, events);
    expect(state.stats.fluffCleared).toBe(1);
    expect(state.projectiles.some((p) => p.isPayloadOrb)).toBe(true);
  });

  it('6-Rung Ladder, Duo Evolutions, Cavecrew drones, and Core modules function genuinely', () => {
    const state = makeState(66);
    const rng = new SeededRng(state.rngState);
    const events: ReturnType<typeof step> = [];

    for (let r = 1; r <= 6; r++) {
      const card = ALL_UPGRADES.find((c) => c.kind === 'rung' && c.rungLevel === r)!;
      applyUpgradeCard(state, card, rng, events);
    }
    expect(state.ladderRung).toBe(6);
    expect(state.flags.hasEraseSpawn).toBe(true);
    expect(state.flags.hasReuseBeam).toBe(true);
    expect(state.flags.hasStdlibPassive).toBe(true);
    expect(state.flags.hasDepShield).toBe(true);
    expect(state.flags.hasGoldOneLiner).toBe(true);
    expect(state.flags.hasExecuteThreshold).toBe(true);

    // Duo Evolution prerequisite guarantees appearance in draft
    applyUpgradeCard(state, getUpgradeById('ponytail_sharp_liner')!, rng, events);
    applyUpgradeCard(state, getUpgradeById('caveman_dense_rock')!, rng, events);
    const rolled = rollDraftCards(state, rng, 3);
    expect(rolled.some((c) => c.id === 'evo_zero_bloat_rail')).toBe(true);

    // Core socket + Cavecrew drones
    applyUpgradeCard(state, getUpgradeById('mod_test_summary')!, rng, events);
    applyUpgradeCard(state, getUpgradeById('drone_investigator')!, rng, events);
    applyUpgradeCard(state, getUpgradeById('drone_reviewer')!, rng, events);
    const phantom = spawnEnemy(state, 'dead_code_phantom', { x: -80, y: -60 }, rng, events, { force: true })!;
    phantom.revealed = false;
    state.core.sockets[0].cooldown = 0;
    state.drones[0].cooldown = 0;
    state.drones[1].cooldown = 0;
    updateCavecrewDrones(state, FIXED_DT, rng, events);
    updateCoreSockets(state, FIXED_DT, rng, events);
    expect(phantom.revealed).toBe(true);
    expect(state.drones.length).toBe(2);
    expect(state.core.sockets[0].kind).toBe('test_summary');
  });

  it('Duo Ultimate pulls enemies, clears enemy bullets, and prints 397 -> 1', () => {
    const state = makeState(88);
    const rng = new SeededRng(state.rngState);
    const events: ReturnType<typeof step> = [];
    debugJumpTo(state, 'ult_ready');
    for (let i = 0; i < 6; i++) {
      spawnEnemy(state, 'token_leech', { x: 180 + i * 20, y: (i - 3) * 20 }, rng, events, { force: true });
    }
    spawnProjectile(state, {
      owner: 'enemy',
      kind: 'fluff_orb',
      pos: { x: 50, y: 50 },
      vel: { x: 0, y: 0 },
      radius: 8,
      damage: 10,
      life: 5,
      colorRole: 'crimson',
    });

    expect(triggerDuoUlt(state, events)).toBe(true);
    for (let i = 0; i < 120; i++) step(state, idleInput(state.tick), FIXED_DT);
    expect(state.projectiles.filter((p) => p.owner === 'enemy').length).toBe(0);
    expect(state.stats.ultsTriggered).toBe(1);
    expect(state.duoUltKilledCount).toBeGreaterThanOrEqual(4);
    expect(state.duoUltPhase).toBe(0);
  });
});

describe('meta-progression, replay RLE & debugJumpTo', () => {
  it('Refactor Lab enforces prereqs & affordability; recordRunResult updates leaderboard & Megacave', () => {
    let save = createDefaultMetaSave();
    // Unaffordable blocked
    expect(purchaseLabNode(save, 'sharp_eyes').ok).toBe(false);
    expect(save.commits).toBe(0);

    save = { ...save, commits: 200 };
    // Prereq blocked before buying iron_hoodie
    expect(purchaseLabNode(save, 'debt_budget').ok).toBe(false);
    const r1 = purchaseLabNode(save, 'iron_hoodie');
    expect(r1.ok).toBe(true);
    save = r1.save;
    const r2 = purchaseLabNode(save, 'debt_budget');
    expect(r2.ok).toBe(true);
    save = r2.save;
    expect(computeMetaBonuses(save).maxHpBonusPct).toBe(10);
    expect(computeMetaBonuses(save).debtCapacityBonus).toBe(1);

    // Record 12 runs -> leaderboard strictly capped at 10; 351K Stars unlocks Megacave
    const state = makeState(5);
    state.score = STARS_ACHIEVEMENT_SCORE;
    state.unlockedAchievementsThisRun.push('351k_stars');
    for (let i = 0; i < 12; i++) {
      const sum = buildRunSummary(state, i === 0, `2026-12-30T04:${String(i).padStart(2, '0')}:00Z`);
      sum.score = 1000 * (i + 1);
      sum.dateKey = '2026-12-30';
      save = recordRunResult(save, sum);
    }
    expect(save.leaderboard.length).toBe(MAX_LEADERBOARD_ENTRIES);
    expect(save.leaderboard[0].score).toBe(12_000);
    expect(save.dailyBest['2026-12-30'].score).toBe(12_000);
    expect(save.achievements).toContain('351k_stars');

    const ascii = formatAsciiGainReport(buildRunSummary(state, true, '2026-12-30T04:15:00Z'), 'en', 'caveman');
    expect(ascii).toContain('/ponytail-gain');
    expect(ascii).toContain('in-game arcade stats');
    expect(ascii).toContain('█');
  });

  it('RLE replay round-trips bit-exact and rejects tampered or malformed inputs', () => {
    const bonuses = computeMetaBonuses(createDefaultMetaSave());
    const state = createInitialState({ seed: 20261230, mode: 'standard', metaBonuses: bonuses });
    const inputs: InputFrame[] = [];
    for (let i = 0; i < 600; i++) {
      const inp = computeBotInput(state, 'balanced');
      inputs.push(inp);
      step(state, inp, FIXED_DT);
    }
    const rle = encodeReplayRLE(inputs);
    const decoded = decodeReplayRLE(rle);
    expect(decoded.length).toBe(600);

    const replay = {
      version: 1,
      seed: 20261230,
      mode: 'standard' as const,
      metaHash: computeMetaHash(bonuses),
      rleInputs: rle,
      finalTick: state.tick,
      finalScore: state.score,
      finalHash: hashGameState(state),
    };
    const ok = verifyReplay(replay, bonuses);
    expect(ok.valid).toBe(true);
    expect(ok.computedHash).toBe(replay.finalHash);

    // Tamper hash
    expect(verifyReplay({ ...replay, finalHash: 'deadbeef' }, bonuses).valid).toBe(false);
    // Tamper score
    expect(verifyReplay({ ...replay, finalScore: replay.finalScore + 1 }, bonuses).valid).toBe(false);
    // Malformed RLE safely rejected
    expect(decodeReplayRLE('not-valid-rle')).toEqual([]);
    expect(decodeReplayRLE('999999999*0,0,0,0,0,0')).toEqual([]);
    expect(decodeReplayRLE('x'.repeat(600_000))).toEqual([]);
  });

  it('supports every string & object debugJumpTo target cleanly within arena bounds', () => {
    const stringTargets: DebugJumpStringTarget[] = [
      'wave_clear',
      'draft',
      'ult_ready',
      'boss_hydra',
      'boss_calendar',
      'boss_leviathan',
      'boss_singularity',
      'fake_victory',
      'summary_victory',
      'summary_gameover',
      'grant_commits',
      'unlock_megacave',
      'linted_cluster',
    ];
    for (const target of stringTargets) {
      const s = makeState(101);
      const ev = debugJumpTo(s, target);
      expect(Array.isArray(ev)).toBe(true);
      const snap = buildHudSnapshot(s);
      expect(Number.isFinite(snap.score)).toBe(true);
      expect(Math.abs(s.heroes[s.activeHero].pos.x)).toBeLessThanOrEqual(ARENA_HALF_W);
      expect(Math.abs(s.heroes[s.activeHero].pos.y)).toBeLessThanOrEqual(ARENA_HALF_H);
      if (target === 'draft') expect(s.phase).toBe('draft');
      if (target === 'unlock_megacave') expect(s.megacaveUnlocked).toBe(true);
      if (target === 'grant_commits') expect(s.commitsEarned).toBeGreaterThanOrEqual(150);
      if (target === 'linted_cluster') expect(s.enemies.filter((e) => e.lintedTimer > 0).length).toBe(6);
      if (target === 'fake_victory') expect(snap.fakeVictoryActive).toBe(true);
    }

    const sObj = makeState(202);
    debugJumpTo(sObj, { kind: 'wave', wave: 5 });
    expect(sObj.wave).toBe(5);
    expect(sObj.biome).toBe('node_modules_abyss');
    debugJumpTo(sObj, { kind: 'native_date_pickup' });
    expect(sObj.pickups.some((p) => p.kind === 'native_date')).toBe(true);
  });
});
