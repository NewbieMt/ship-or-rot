import { describe, expect, it, vi } from 'vitest';
import {
  applyCompression,
  applyDamageToBoss,
  applyDamageToCore,
  applyDamageToEnemy,
  applyDamageToHero,
  applyUpgradeCard,
  fireHeroAltSkill,
  fireHeroPrimary,
  performTagSwap,
  resolveDebtLedger,
  spawnBoss,
  spawnEnemy,
  spawnHazard,
  spawnPickup,
  spawnProjectile,
  triggerDuoUlt,
  updateCavecrewDrones,
  updateCoreSockets,
  updateDebtLedger,
  updateHazards,
  updatePickups,
} from '../../src/core/combat';
import {
  ARENA_HALF_H,
  ARENA_HALF_W,
  FIXED_DT,
  HERO_SWAP_COOLDOWN,
  LINTED_DURATION_SEC,
  MAX_LEADERBOARD_ENTRIES,
  MAX_PROJECTILES,
  STARS_ACHIEVEMENT_SCORE,
} from '../../src/core/constants';
import { ACHIEVEMENT_DEFS } from '../../src/core/content/achievements';
import { BARK_KEYS, UI_KEYS, getBark, t } from '../../src/core/content/barks';
import {
  BIOME_DEFS,
  ENDLESS_MUTATORS,
  MODE_DEFS,
  WAVE_SCHEDULES,
  getBiomeForWave,
  getWaveSchedule,
} from '../../src/core/content/biomes';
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
import type { BarkKey, HeroId, InputFrame, Lang, VoiceMode } from '../../src/core/types';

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

describe('M3 core regressions & adversarial invariants', () => {
  it('enforces swap cooldown against spam while preserving 120ms input buffer and death auto-swap', () => {
    const state = makeState(301);
    const rng = new SeededRng(state.rngState);
    const events: ReturnType<typeof step> = [];
    for (let i = 0; i < 600; i++) {
      step(state, { ...idleInput(state.tick), swap: true }, FIXED_DT);
    }
    expect(state.stats.swapsPerformed).toBeGreaterThanOrEqual(20);
    expect(state.stats.swapsPerformed).toBeLessThanOrEqual(Math.ceil(10 / HERO_SWAP_COOLDOWN) + 1);

    // 120ms buffer: tap swap once while swapCooldown has 0.08s remaining -> fires once cooldown expires
    const bufState = makeState(302);
    bufState.swapCooldown = 0.08;
    step(bufState, { ...idleInput(0), swap: true }, FIXED_DT);
    expect(bufState.stats.swapsPerformed).toBe(0);
    for (let i = 0; i < 8; i++) {
      step(bufState, idleInput(bufState.tick), FIXED_DT);
    }
    expect(bufState.stats.swapsPerformed).toBe(1);

    // Death auto-swap bypasses active swapCooldown
    bufState.swapCooldown = HERO_SWAP_COOLDOWN;
    const active = bufState.heroes[bufState.activeHero];
    applyDamageToHero(bufState, active, active.hp + 50, { x: 0, y: 0 }, rng, events, true, true);
    expect(active.alive).toBe(false);
    expect(bufState.activeHero).not.toBe(active.id);
    expect(bufState.stats.swapsPerformed).toBe(2);
  });

  it('ponytail_ultra one-hit hazard kills Ponytail in one hit without deferring to debt ledger', () => {
    const state = makeState(303, 'ponytail_ultra');
    const rng = new SeededRng(state.rngState);
    const events: ReturnType<typeof step> = [];
    const pony = state.heroes.ponytail;
    applyDamageToHero(state, pony, 10, { x: 0, y: 0 }, rng, events, false);
    expect(pony.hp).toBe(0);
    expect(pony.alive).toBe(false);
    expect(state.debt.entries.length).toBe(0);
    expect(state.debt.pendingDamage).toBe(0);
  });

  it('simultaneous debt expiries apply cumulative honest damage and defer during Duo Ult', () => {
    const state = makeState(304);
    const rng = new SeededRng(state.rngState);
    const events: ReturnType<typeof step> = [];
    const totalStartHp = state.heroes.ponytail.hp + state.heroes.caveman.hp;

    for (let i = 0; i < 12; i++) {
      state.debt.entries.push({
        id: 100 + i,
        amount: 10,
        remainingSec: 0.01,
        maxSec: 6.5,
        pos: { x: 0, y: 0 },
        resolved: false,
        noTrigger: false,
      });
    }

    // While Duo Ult is active, expiry is deferred with zero false rot damage
    state.duoUltPhase = 1;
    updateDebtLedger(state, FIXED_DT, rng, events);
    expect(state.debt.entries.length).toBe(12);
    expect(state.debt.rotDamageTaken).toBe(0);
    expect(state.debt.noTriggerCount).toBe(0);

    // Once Ult finishes, all 12 expire on one tick dealing 12 * 12 = 144 total real damage (120 Ponytail + 24 Caveman)
    state.duoUltPhase = 0;
    updateDebtLedger(state, FIXED_DT, rng, events);
    const totalEndHp = state.heroes.ponytail.hp + state.heroes.caveman.hp;
    expect(state.debt.entries.length).toBe(0);
    expect(state.debt.noTriggerCount).toBe(12);
    expect(state.debt.rotDamageTaken).toBe(144);
    expect(totalStartHp - totalEndHp).toBe(144);
  });

  it('recordRunResult deduplicates/validates achievements and guards NaN/negative commits & clamped lab levels', () => {
    const state = makeState(305);
    const baseSave = createDefaultMetaSave();
    const sum = buildRunSummary(state, false, '2026-12-30T04:30:00Z');
    sum.commitsEarned = 100;
    sum.achievementsUnlocked = ['351k_stars', '351k_stars', '351k_stars', 'unknown_fake_id'];

    const after = recordRunResult(baseSave, sum);
    expect(after.achievements).toEqual(['351k_stars']);
    expect(after.commits).toBe(160); // 100 base + 60 single reward

    // NaN/Infinity/negative commits blocked in purchaseLabNode and recordRunResult
    expect(purchaseLabNode({ ...baseSave, commits: Number.NaN }, 'sharp_eyes').ok).toBe(false);
    expect(purchaseLabNode({ ...baseSave, commits: -50 }, 'sharp_eyes').ok).toBe(false);
    expect(purchaseLabNode({ ...baseSave, commits: Number.POSITIVE_INFINITY }, 'sharp_eyes').ok).toBe(false);
    const nanAfter = recordRunResult(
      { ...baseSave, commits: Number.NaN, bestScore: Number.NaN },
      { ...sum, commitsEarned: Number.NaN, score: Number.NaN, achievementsUnlocked: [] },
    );
    expect(nanAfter.commits).toBe(0);
    expect(nanAfter.bestScore).toBe(0);
    expect(Number.isFinite(nanAfter.totalCommitsEarned)).toBe(true);

    // computeMetaBonuses clamps labLevels to [0, maxLevel] and ignores non-finite values
    const bonuses = computeMetaBonuses({
      ...baseSave,
      labLevels: {
        iron_hoodie: 999999,
        terse_strike: Number.NaN,
        fast_git: Number.POSITIVE_INFINITY,
        sharp_eyes: -4,
      },
    });
    expect(bonuses.maxHpBonusPct).toBe(50); // maxLevel 5 * 10
    expect(bonuses.damageBonusPct).toBe(0);
    expect(bonuses.moveSpeedPct).toBe(0);
    expect(bonuses.critChanceBonus).toBe(0);
  });

  it('rejects fractional draftPick safely and handles __proto__/NaN in barks and waves', () => {
    const state = makeState(306);
    debugJumpTo(state, 'draft');
    for (const bad of [1.5, -1, 4, Number.NaN, 0]) {
      expect(() => step(state, { ...idleInput(state.tick), draftPick: bad as 0 | 1 | 2 | 3 }, FIXED_DT)).not.toThrow();
      expect(state.phase).toBe('draft');
    }
    step(state, { ...idleInput(state.tick), draftPick: 2 }, FIXED_DT);
    expect(state.phase).toBe('playing');

    expect(() => t('__proto__', 'en', 'caveman')).not.toThrow();
    expect(() => t('constructor', 'vi', 'normal')).not.toThrow();
    expect(() => getBark('__proto__' as BarkKey, 'ponytail', 'en', 'caveman', 0)).not.toThrow();
    expect(getBark('start', 'ponytail', 'en', 'caveman', Number.NaN).length).toBeGreaterThan(0);
    expect(getBark('level_up', 'ponytail', 'vi', 'megacave')).not.toContain('第三階');
    expect(getBark('low_hp', 'caveman', 'en', 'megacave')).not.toContain('十二');

    expect(getWaveSchedule(Number.NaN, 'standard').wave).toBe(1);
    expect(getWaveSchedule(Number.NaN, 'boss_rush').boss).toBe('bloat_hydra');
    expect(getBiomeForWave(Number.NaN)).toBe('legacy_monolith');
  });

  it('sanitizes non-finite and negative damage across enemy, boss, hero, and core pipelines', () => {
    const state = makeState(307);
    const rng = new SeededRng(state.rngState);
    const events: ReturnType<typeof step> = [];
    const enemy = spawnEnemy(state, 'token_leech', { x: 240, y: 0 }, rng, events, { force: true })!;
    const boss = spawnBoss(state, 'bloat_hydra', rng, events);
    boss.invulnTimer = 0;

    const eHp = enemy.hp;
    const bHp = boss.hp;
    const hHp = state.heroes.ponytail.hp;
    const cHp = state.core.hp;

    for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, -50, 0]) {
      expect(applyDamageToEnemy(state, enemy, bad, { owner: 'player', colorRole: 'ponytail' }, rng, events)).toBe(false);
      expect(applyDamageToBoss(state, boss, bad, { owner: 'player', colorRole: 'ponytail' }, rng, events)).toBe(false);
      expect(applyDamageToHero(state, state.heroes.ponytail, bad, { x: Number.NaN, y: Number.POSITIVE_INFINITY }, rng, events)).toBe(0);
      applyDamageToCore(state, bad, rng, events);
    }

    expect(enemy.hp).toBe(eHp);
    expect(boss.hp).toBe(bHp);
    expect(state.heroes.ponytail.hp).toBe(hHp);
    expect(state.core.hp).toBe(cHp);
    expect(Number.isFinite(state.stats.damageDealt)).toBe(true);
    expect(Number.isFinite(state.stats.damageTaken)).toBe(true);
  });

  it('native_date defeats calendar_335 even during spawn invuln, behind mobs, and at MAX_PROJECTILES', () => {
    const state = makeState(308);
    const rng = new SeededRng(state.rngState);
    const events: ReturnType<typeof step> = [];
    const boss = spawnBoss(state, 'calendar_335', rng, events);
    boss.invulnTimer = 0.6;
    state.pickups = [];

    // Fill projectile cap and place 10 enemies between hero and boss
    for (let i = 0; i < MAX_PROJECTILES; i++) {
      spawnProjectile(state, {
        owner: 'player',
        kind: 'one_liner',
        pos: { x: -600, y: -300 },
        vel: { x: 0, y: 0 },
        radius: 4,
        damage: 1,
        life: 5,
        colorRole: 'ponytail',
      });
    }
    expect(state.projectiles.length).toBe(MAX_PROJECTILES);
    for (let i = 0; i < 10; i++) {
      spawnEnemy(state, 'boilerplate_golem', { x: 100, y: -i * 15 }, rng, events, { force: true });
    }

    const hero = state.heroes[state.activeHero];
    spawnPickup(state, 'native_date', { x: hero.pos.x, y: hero.pos.y }, 1, { life: 10 });
    updatePickups(state, FIXED_DT, rng, events);

    expect(boss.defeated).toBe(true);
    expect(state.stats.nativeDateOneShot).toBe(true);
  });

  it('exit_orb falls back to direct damage on Singularity when MAX_PROJECTILES is full', () => {
    const state = makeState(309);
    const rng = new SeededRng(state.rngState);
    const events: ReturnType<typeof step> = [];
    const boss = spawnBoss(state, 'infinite_loop_singularity', rng, events);
    boss.invulnTimer = 0;
    const beforeHp = boss.hp;

    for (let i = 0; i < MAX_PROJECTILES; i++) {
      spawnProjectile(state, {
        owner: 'player',
        kind: 'one_liner',
        pos: { x: -600, y: -300 },
        vel: { x: 0, y: 0 },
        radius: 4,
        damage: 1,
        life: 5,
        colorRole: 'ponytail',
      });
    }
    const hero = state.heroes[state.activeHero];
    spawnPickup(state, 'exit_orb', { x: hero.pos.x, y: hero.pos.y }, 1, { life: 10 });
    updatePickups(state, FIXED_DT, rng, events);
    expect(boss.hp).toBeLessThan(beforeHp);
  });

  it('quantizes unquantized live inputs for bit-exact replay parity, rejects empty metaHash, supports Megacave replays, and tightens RLE decode', () => {
    const bonuses = computeMetaBonuses(createDefaultMetaSave());
    const state = createInitialState({ seed: 40404, mode: 'standard', metaBonuses: bonuses });
    const inputs: InputFrame[] = [];
    for (let i = 0; i < 180; i++) {
      const f: InputFrame = {
        tick: i,
        moveX: Math.SQRT1_2 * (i % 2 === 0 ? 1 : -1),
        moveY: -Math.SQRT1_2,
        aimX: 123.4567 + i * 0.37,
        aimY: -78.9123 - i * 0.19,
        fire: i % 3 === 0,
        altSkill: false,
        swap: false,
        dash: i === 60,
        ult: false,
        draftPick: 0,
        autoFire: true,
      };
      inputs.push(f);
      step(state, f, FIXED_DT);
    }

    const replay = {
      version: 1,
      seed: 40404,
      mode: 'standard' as const,
      metaHash: computeMetaHash(bonuses),
      rleInputs: encodeReplayRLE(inputs),
      finalTick: state.tick,
      finalScore: state.score,
      finalHash: hashGameState(state),
    };
    expect(verifyReplay(replay, bonuses).valid).toBe(true);
    expect(verifyReplay({ ...replay, metaHash: '' }, bonuses).valid).toBe(false);
    expect(verifyReplay({ ...replay, metaHash: undefined as unknown as string }, bonuses).valid).toBe(false);
    expect(verifyReplay({ ...replay, metaHash: 'invalid' }, bonuses).valid).toBe(false);

    // Megacave + mutators replay round-trip
    const megaState = createInitialState({
      seed: 50505,
      mode: 'custom',
      heroStart: 'megacave',
      customModifiers: { megacaveMode: true },
      mutators: ['o_n2_surge'],
      metaBonuses: bonuses,
    });
    const megaInputs: InputFrame[] = [];
    for (let i = 0; i < 120; i++) {
      const inp = computeBotInput(megaState, 'balanced');
      megaInputs.push(inp);
      step(megaState, inp, FIXED_DT);
    }
    const megaReplay = {
      version: 1,
      seed: 50505,
      mode: 'custom' as const,
      heroStart: 'megacave' as const,
      megacaveMode: true,
      mutators: ['o_n2_surge'] as const,
      metaHash: computeMetaHash(bonuses),
      rleInputs: encodeReplayRLE(megaInputs),
      finalTick: megaState.tick,
      finalScore: megaState.score,
      finalHash: hashGameState(megaState),
    };
    expect(verifyReplay({ ...megaReplay, mutators: [...megaReplay.mutators] }, bonuses).valid).toBe(true);

    // Strict RLE decode rejects lenient junk
    for (const badRle of [
      ',,,,,',
      '0x10*0,0,0,0,0,0',
      ' 1*0,0,0,0,0,0',
      '1*0,0,1e308,-1e308,0,0',
      '1*0,0,0,0,0,0;;0,0,0,0,0,0',
    ]) {
      expect(decodeReplayRLE(badRle), `should reject ${badRle}`).toEqual([]);
    }
  });

  it('one_line_works requires charged Ponytail kill and evo_review_swarm chains non-bug reviewed enemies', () => {
    const state = makeState(310);
    const rng = new SeededRng(state.rngState);
    const events: ReturnType<typeof step> = [];
    const boss = spawnBoss(state, 'bloat_hydra', rng, events);
    boss.invulnTimer = 0;
    state.heroes.ponytail.chargeReady = true;

    applyDamageToBoss(state, boss, 99999, { owner: 'player', heroSource: 'caveman', colorRole: 'caveman' }, rng, events);
    expect(evaluateAchievements(state, createDefaultMetaSave())).not.toContain('one_line_works');

    const boss2 = spawnBoss(state, 'calendar_335', rng, events);
    boss2.invulnTimer = 0;
    applyDamageToBoss(
      state,
      boss2,
      99999,
      { owner: 'player', heroSource: 'ponytail', colorRole: 'ponytail', isOneLinerCharged: true },
      rng,
      events,
    );
    expect(evaluateAchievements(state, createDefaultMetaSave())).toContain('one_line_works');

    // evo_review_swarm triggers chain on non-bug ('risk') sigil
    const chainState = makeState(311);
    const chainRng = new SeededRng(chainState.rngState);
    const chainEvents: ReturnType<typeof step> = [];
    chainState.acquiredEvolutions.push('evo_review_swarm');
    const root = spawnEnemy(chainState, 'token_leech', { x: 260, y: 0 }, chainRng, chainEvents, { force: true })!;
    spawnEnemy(chainState, 'token_leech', { x: 290, y: 0 }, chainRng, chainEvents, { force: true });
    root.sigil = 'risk';
    applyDamageToEnemy(chainState, root, 9999, { owner: 'player', colorRole: 'ponytail' }, chainRng, chainEvents);
    expect(chainEvents.some((ev) => ev.type === 'REVIEW_CHAIN')).toBe(true);
  });

  it('fixes evo_ci_bonfire copy drift, duplicate Coffee IV fallback, dailySeed surrogates, o_n2_wave cap, Leviathan lasers, and Singularity burst fake victory', () => {
    expect(getUpgradeById('evo_ci_bonfire')?.statSummary).toContain('1.4x');

    const maxedState = makeState(312);
    for (const u of ALL_UPGRADES) maxedState.acquiredUpgrades[u.id] = u.maxLevel;
    for (const evo of ALL_EVOLUTIONS) maxedState.acquiredEvolutions.push(evo.id);
    const draft = rollDraftCards(maxedState, new SeededRng(1), 3);
    expect(new Set(draft.map((c) => c.id)).size).toBe(draft.length);

    expect(dailySeed('123456789🔥')).not.toBe(dailySeed('123456789💩'));

    const hzState = makeState(313);
    const hzRng = new SeededRng(hzState.rngState);
    const hzEvents: ReturnType<typeof step> = [];
    spawnHazard(hzState, {
      kind: 'o_n2_wave',
      owner: 'enemy',
      pos: { x: 0, y: 0 },
      radius: 40,
      damage: 5,
      life: 15,
      tickInterval: 0.25,
      colorRole: 'crimson',
    });
    for (let i = 0; i < 600; i++) updateHazards(hzState, FIXED_DT, hzRng, hzEvents);
    expect(hzState.hazards[0]?.radius ?? 0).toBeLessThanOrEqual(480);

    // Leviathan defeat clears coupling_laser hazards immediately
    const levBoss = spawnBoss(hzState, 'spaghetti_leviathan', hzRng, hzEvents);
    levBoss.invulnTimer = 0;
    spawnHazard(hzState, {
      kind: 'coupling_laser',
      owner: 'boss',
      pos: { x: 0, y: -150 },
      endPos: { x: 100, y: 100 },
      radius: 20,
      width: 12,
      damage: 15,
      life: 5,
      colorRole: 'question',
    });
    applyDamageToBoss(hzState, levBoss, 99999, { owner: 'player', colorRole: 'ponytail' }, hzRng, hzEvents);
    expect(hzState.hazards.some((h) => h.kind === 'coupling_laser')).toBe(false);

    // Singularity 85% burst hit triggers Phase 3 fake victory directly without skipping
    const singState = makeState(314);
    const singRng = new SeededRng(singState.rngState);
    const singEvents: ReturnType<typeof step> = [];
    const sing = spawnBoss(singState, 'infinite_loop_singularity', singRng, singEvents);
    sing.invulnTimer = 0;
    sing.shieldHp = 0;
    applyDamageToBoss(singState, sing, sing.maxHp * 0.85, { owner: 'player', colorRole: 'ponytail' }, singRng, singEvents);
    expect(sing.phase).toBe(3);
    expect(sing.fakeVictoryTriggered).toBe(true);
    expect(singEvents.some((ev) => ev.type === 'FAKE_VICTORY' && ev.active)).toBe(true);
  });
});
