/**
 * Composition root for SHIP OR ROT: Ponytail x Caveman.
 *
 * Wires together:
 *  - Pure deterministic simulation core (src/core/)
 *  - Layered 2.5D Canvas2D + optional WebGL2 Post-FX renderer (src/render/)
 *  - Procedural Web Audio synth & adaptive music (src/audio/)
 *  - Browser input, fixed-timestep loop & versioned storage (src/platform/)
 *  - Zero-dependency DOM HUD & Menu overlays (src/ui/)
 *  - Opt-in `?debug=1` inspection / jump hook (strictly absent in normal runs)
 */

import './ui/styles.css';

import { AudioEngine } from './audio/engine';
import { FIXED_DT, REPLAY_VERSION, STORAGE_KEY } from './core/constants';
import { ACHIEVEMENT_DEFS, getAchievementDef } from './core/content/achievements';
import { t } from './core/content/barks';
import { MODE_DEFS } from './core/content/biomes';
import {
  LAB_NODES,
  buildRunSummary,
  computeMetaBonuses,
  computeMetaHash,
  evaluateAchievements,
  purchaseLabNode,
  recordRunResult,
} from './core/meta';
import { dailySeed, hashGameState } from './core/rng';
import {
  computeBotInput,
  createInitialState,
  debugJumpTo,
  encodeReplayRLE,
  quantizeInputFrame,
  step,
  verifyReplay,
  type DebugJumpStringTarget,
} from './core/simulation';
import { buildHudSnapshot } from './core/snapshot';
import type {
  AchievementDef,
  EndlessMutatorId,
  GameEvent,
  GameMode,
  GameState,
  HeroId,
  HudCallbacks,
  InputFrame,
  LabNodeDef,
  Lang,
  MenuCallbacks,
  MenuContext,
  MetaSave,
  ReplayData,
  RunSummary,
  SeedConfig,
  UiScreen,
  UpgradeCard,
  VoiceMode,
} from './core/types';
import { InputManager, quantizeAimCoord } from './platform/input';
import { FixedLoop } from './platform/loop';
import {
  exportReplayJson,
  importReplayJson,
  loadSave,
  persistSave,
} from './platform/storage';
import { GameRenderer } from './render/renderer';
import { HudController } from './ui/hud';
import { MenuController } from './ui/menus';

const VOICE_ORDER: readonly VoiceMode[] = ['normal', 'caveman', 'ultracave', 'megacave'];
// shortcut: cap in-memory replay to 60,000 frames (~16.7 min @ 60Hz), upgrade trigger: streaming IndexedDB segments.
const MAX_RECORDED_FRAMES = 60_000;
// shortcut: cap localStorage RLE string to 180,000 chars (<256 KiB JSON), upgrade trigger: chunked IndexedDB replay store.
const MAX_PERSISTED_RLE_LEN = 180_000;
const HUD_UPDATE_INTERVAL_SEC = 0.055; // ~18 Hz steady updates + instant transitions
const ATTRACT_MAX_TICKS = 18_000;

interface DebugApi {
  getState: () => {
    screen: string;
    phase: string;
    tick: number;
    wave: number;
    score: number;
    combo: number;
    hero: HeroId;
    hp: number;
    maxHp: number;
    coreHp: number;
    maxCoreHp: number;
    heroPos: { x: number; y: number };
    ultCharge: number;
    enemiesCount: number;
    bossId: string | null;
    bossPhase: number;
    bossHp: number;
    ladderRung: number;
    commits: number;
    lang: string;
    voice: string;
    backend: 'webgl2' | 'canvas2d';
    seed: number;
    mode: string;
    fakeVictory: boolean;
    recoveredFromCorrupt: boolean;
    coreModulesCount: number;
    cavecrewCount: number;
    reducedFx: boolean;
    colorblind: boolean;
    slowMo: boolean;
    autoFire: boolean;
    muted: boolean;
    achievementsUnlocked: number;
    stateHash: string;
  };
  jumpTo: (target: DebugJumpStringTarget) => boolean;
  setSeed: (seed: number) => void;
  getReplayJson: () => string;
}

const VALID_DEBUG_TARGETS = new Set<DebugJumpStringTarget>([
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
]);

function applyRootAttributes(save: MetaSave): void {
  const root = document.documentElement;
  root.lang = save.settings.lang;
  root.dataset.reducedFx = save.settings.render.reducedFx ? 'true' : 'false';
  root.dataset.colorblind = save.settings.render.colorblindMode ? 'true' : 'false';
  root.dataset.touchMode = save.settings.input.showTouchControls;
}

function localizeLabNodes(lang: Lang, voice: VoiceMode): LabNodeDef[] {
  return LAB_NODES.map((n) => ({
    ...n,
    nameKey: t(n.nameKey, lang, voice),
    descKey: t(n.descKey, lang, voice),
  }));
}

function localizeAchievements(lang: Lang, voice: VoiceMode): AchievementDef[] {
  return ACHIEVEMENT_DEFS.map((a) => ({
    ...a,
    nameKey: t(a.nameKey, lang, voice),
    descKey: t(a.descKey, lang, voice),
  }));
}

function localizeDraftCards(cards: readonly UpgradeCard[], lang: Lang, voice: VoiceMode): UpgradeCard[] {
  return cards.map((c) => ({
    ...c,
    titleKey: t(c.titleKey, lang, voice),
    descKey: t(c.descKey, lang, voice),
  }));
}

function shouldShowHud(screen: UiScreen): boolean {
  return screen === 'playing' || screen === 'paused' || screen === 'draft';
}

function isHudTransitionEvent(ev: GameEvent): boolean {
  switch (ev.type) {
    case 'WAVE_START':
    case 'WAVE_CLEAR':
    case 'BIOME_CHANGE':
    case 'SWAP':
    case 'ULT':
    case 'DRAFT_OPEN':
    case 'DRAFT_PICK':
    case 'LEVEL_UP':
    case 'RUNG_UNLOCK':
    case 'BOSS_SPAWN':
    case 'BOSS_PHASE':
    case 'FAKE_VICTORY':
    case 'BARK':
    case 'PAGER_ALARM':
    case 'ACHIEVEMENT':
    case 'VICTORY':
    case 'GAME_OVER':
    case 'CORE_HIT':
    case 'CORE_SOCKET':
    case 'DEBT_ADD':
    case 'DEBT_RESOLVE':
    case 'DEBT_ROT':
      return true;
    default:
      return false;
  }
}

function bootstrap(): void {
  const appEl = document.getElementById('app');
  const canvasEl = document.getElementById('game-canvas');
  const uiRootEl = document.getElementById('ui-root');

  if (
    !(appEl instanceof HTMLElement) ||
    !(canvasEl instanceof HTMLCanvasElement) ||
    !(uiRootEl instanceof HTMLElement)
  ) {
    throw new Error('Missing #app, #game-canvas, or #ui-root mount elements in index.html');
  }

  // Separate overlay layers so HUD and Menus never overwrite each other's DOM.
  uiRootEl.replaceChildren();
  const hudLayer = document.createElement('div');
  hudLayer.id = 'hud-root';
  hudLayer.className = 'hud-layer hidden';
  const menuLayer = document.createElement('div');
  menuLayer.id = 'menu-root';
  menuLayer.className = 'menu-layer';
  uiRootEl.append(hudLayer, menuLayer);

  // Load versioned save & apply accessibility DOM attributes immediately.
  const loaded = loadSave();
  let save: MetaSave = loaded.save;
  let saveRecovered = loaded.recovered;
  let persistWarned = false;
  applyRootAttributes(save);

  const safePersistSave = (next: MetaSave): boolean => {
    const ok = persistSave(next);
    if (!ok && !persistWarned) {
      persistWarned = true;
      console.warn('[storage] Unable to persist save (quota or storage blocked).');
    }
    return ok;
  };

  const dailyDateKey = new Date().toISOString().slice(0, 10);
  const dailySeedValue = dailySeed(dailyDateKey);

  // Runtime session state
  let currentScreen: UiScreen = 'title';
  let inRun = false;
  let isAttractMode = true;
  let runFinalized = false;
  let attractSeed = 0x51a7_2026;
  let runCounter = 1;
  let debugSeedOverride: number | null = null;
  let runHeroStart: HeroId = 'ponytail';
  let runCustomModifiers: SeedConfig['customModifiers'] = undefined;
  let runInitialMutators: EndlessMutatorId[] = [];
  let lastRunConfig: {
    mode: GameMode;
    seed?: number;
    dateKey?: string;
    custom?: SeedConfig['customModifiers'];
  } = { mode: 'standard' };

  let recordedInputs: InputFrame[] = [];
  let lastReplay: ReplayData | null = save.lastReplay;
  let cachedReplayRef: ReplayData | null = null;
  let cachedReplayJson = '';
  let lastSummary: RunSummary | null = null;
  let lastHudPushSec = -1;
  let hudDirty = true;
  let lastRenderNowSec = 0;

  // Instantiate core subsystems
  const renderer = new GameRenderer(canvasEl, save.settings.render);
  const audio = new AudioEngine(save.settings.audio);
  const input = new InputManager(appEl, canvasEl);
  input.setSettings(save.settings.input);
  input.attach();

  // Initial attract-mode state so Title sits over a live animated battle.
  let state: GameState = createInitialState({
    mode: 'attract',
    seed: attractSeed,
    metaBonuses: computeMetaBonuses(save),
    lang: save.settings.lang,
    voiceMode: save.settings.voiceMode,
  });

  // Unlock AudioContext on first genuine user gesture.
  const unlockAudio = (): void => {
    if (!audio.isUnlocked()) {
      audio.unlock();
    }
  };
  const onFirstGesture = (): void => {
    unlockAudio();
  };
  window.addEventListener('pointerdown', onFirstGesture, { capture: true, passive: true });
  window.addEventListener('keydown', onFirstGesture, { capture: true, passive: true });

  // Canvas resizing (viewport resize + ResizeObserver).
  const syncCanvasSize = (): void => {
    const rect = appEl.getBoundingClientRect();
    const w = Math.max(160, Math.round(rect.width || window.innerWidth || 1280));
    const h = Math.max(120, Math.round(rect.height || window.innerHeight || 720));
    renderer.resize(w, h, window.devicePixelRatio || 1);
  };
  window.addEventListener('resize', syncCanvasSize);
  let resizeObserver: ResizeObserver | null = null;
  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(syncCanvasSize);
    resizeObserver.observe(appEl);
  }
  syncCanvasSize();

  const buildReplayFromCurrent = (): ReplayData | null => {
    if (isAttractMode || recordedInputs.length === 0) {
      return lastReplay ?? save.lastReplay;
    }
    const replay: ReplayData = {
      version: REPLAY_VERSION,
      seed: state.seed,
      mode: state.mode,
      dateKey: state.dateKey,
      heroStart: runHeroStart,
      metaHash: computeMetaHash(state.metaBonuses),
      rleInputs: encodeReplayRLE(recordedInputs),
      finalTick: state.tick,
      finalScore: state.score,
      finalHash: hashGameState(state),
    };
    if (runCustomModifiers?.megacaveMode) {
      replay.megacaveMode = true;
    }
    if (runInitialMutators.length > 0) {
      replay.mutators = [...runInitialMutators];
    }
    return replay;
  };

  const getCachedReplayJson = (replay: ReplayData | null): string => {
    if (!replay) {
      cachedReplayRef = null;
      cachedReplayJson = '';
      return '';
    }
    if (cachedReplayRef !== replay) {
      cachedReplayRef = replay;
      cachedReplayJson = exportReplayJson(replay);
    }
    return cachedReplayJson;
  };

  const persistCurrentReplaySnapshot = (): void => {
    const replay = buildReplayFromCurrent();
    if (!replay) return;
    lastReplay = replay;
    cachedReplayRef = null;
    if (replay.rleInputs.length <= MAX_PERSISTED_RLE_LEN) {
      save = { ...save, lastReplay: replay };
    } else {
      // Clear stale previous replay so save never mismatches current oversize run.
      save = { ...save, lastReplay: null };
    }
    safePersistSave(save);
  };

  const buildMenuContext = (screen: UiScreen = currentScreen): MenuContext => {
    const lang = save.settings.lang;
    const voice = save.settings.voiceMode;
    const exported = lastReplay ?? save.lastReplay;
    return {
      save,
      settings: save.settings,
      snapshot: inRun ? buildHudSnapshot(state) : null,
      summary: lastSummary,
      draftCards: localizeDraftCards(state.pendingDraftCards, lang, voice),
      labNodes: localizeLabNodes(lang, voice),
      achievements: localizeAchievements(lang, voice),
      modes: MODE_DEFS,
      dailyDateKey,
      dailySeedValue,
      backend: renderer.getBackend(),
      saveRecovered,
      canResume: inRun && !runFinalized,
      // Lazily serialize replay JSON only when the Replay screen is opened.
      lastReplayJson: screen === 'replay' ? getCachedReplayJson(exported) : '',
    };
  };

  const pushHudUpdate = (force: boolean): void => {
    if (!shouldShowHud(currentScreen)) return;
    if (!force && lastRenderNowSec - lastHudPushSec < HUD_UPDATE_INTERVAL_SEC && !hudDirty) return;
    lastHudPushSec = lastRenderNowSec;
    hudDirty = false;
    hud.update(
      buildHudSnapshot(state),
      save.settings.lang,
      save.settings.voiceMode,
      loop.getFps(),
      renderer.getBackend(),
    );
  };

  const setScreen = (screen: UiScreen): void => {
    currentScreen = screen;
    hudLayer.classList.toggle('hidden', !shouldShowHud(screen));
    menus.setScreen(screen, buildMenuContext(screen));
    if (shouldShowHud(screen)) {
      hudDirty = true;
      pushHudUpdate(true);
    }
  };

  const syncNewAchievements = (): void => {
    const unlocked = evaluateAchievements(state, save);
    if (unlocked.length === 0) return;

    const freshForSave: string[] = [];
    let rewardTotal = 0;
    let lastTitle = '';

    for (const id of unlocked) {
      if (!state.unlockedAchievementsThisRun.includes(id)) {
        state.unlockedAchievementsThisRun.push(id);
      }
      if (!save.achievements.includes(id)) {
        freshForSave.push(id);
        const def = getAchievementDef(id);
        rewardTotal += def?.commitReward ?? 0;
        lastTitle = def ? t(def.nameKey, save.settings.lang, save.settings.voiceMode) : id;
      }
    }

    if (freshForSave.length > 0) {
      save = {
        ...save,
        commits: save.commits + rewardTotal,
        totalCommitsEarned: save.totalCommitsEarned + rewardTotal,
        achievements: [...save.achievements, ...freshForSave],
      };
      safePersistSave(save);
      const prefix = save.settings.lang === 'vi' ? '★ MỞ KHÓA' : '★ UNLOCKED';
      hud.showAchievementToast(`${prefix}: ${lastTitle}`);
      hudDirty = true;
    }
  };

  const handleEvents = (events: readonly GameEvent[], emitAudio: boolean): boolean => {
    if (events.length === 0) return false;
    renderer.ingestEvents(events, state);
    if (emitAudio) {
      audio.ingestEvents(events, state);
    }

    let needHud = false;
    for (const ev of events) {
      if (ev.type === 'FAKE_VICTORY') {
        hud.showFakeVictory(ev.active);
        needHud = true;
      }
      if (isHudTransitionEvent(ev)) {
        needHud = true;
      }
    }
    return needHud;
  };

  const deriveRunSeed = (mode: GameMode, explicitSeed?: number): number => {
    if (typeof explicitSeed === 'number' && Number.isFinite(explicitSeed)) {
      return (explicitSeed >>> 0) || 1;
    }
    if (debugSeedOverride !== null) {
      return debugSeedOverride;
    }
    if (mode === 'daily') {
      return dailySeedValue;
    }
    const ts = Date.now() >>> 0;
    const mixed = (ts ^ Math.imul(runCounter++, 0x9e3779b1)) >>> 0;
    return mixed || 1;
  };

  const startAttractMode = (): void => {
    inRun = false;
    isAttractMode = true;
    runFinalized = false;
    hud.showFakeVictory(false);
    attractSeed = ((attractSeed + 0x9e3779b1) >>> 0) || 1;
    state = createInitialState({
      mode: 'attract',
      seed: attractSeed,
      metaBonuses: computeMetaBonuses(save),
      lang: save.settings.lang,
      voiceMode: save.settings.voiceMode,
    });
    loop.setPaused(false);
  };

  const startRun = (
    mode: GameMode,
    options?: { seed?: number; custom?: SeedConfig['customModifiers'] },
  ): void => {
    unlockAudio();
    const effectiveMode: GameMode = mode === 'attract' ? 'standard' : mode;
    const seed = deriveRunSeed(effectiveMode, options?.seed);
    const dateKey = effectiveMode === 'daily' ? dailyDateKey : undefined;
    const useMegacave = Boolean(options?.custom?.megacaveMode && save.megacaveUnlocked);

    lastRunConfig = {
      mode: effectiveMode,
      seed: effectiveMode === 'daily' ? dailySeedValue : options?.seed,
      dateKey,
      custom: options?.custom ? { ...options.custom } : undefined,
    };

    const heroStart: HeroId = useMegacave ? 'megacave' : 'ponytail';
    const effectiveCustom = useMegacave ? { ...options?.custom, megacaveMode: true } : options?.custom;
    runHeroStart = heroStart;
    runCustomModifiers = effectiveCustom ? { ...effectiveCustom } : undefined;

    inRun = true;
    isAttractMode = false;
    runFinalized = false;
    recordedInputs = [];
    lastSummary = null;
    hud.showFakeVictory(false);

    state = createInitialState({
      seed,
      mode: effectiveMode,
      dateKey,
      metaBonuses: computeMetaBonuses(save),
      lang: save.settings.lang,
      voiceMode: save.settings.voiceMode,
      heroStart,
      customModifiers: runCustomModifiers,
    });

    if (useMegacave) {
      state.megacaveUnlocked = true;
      state.flags.megacaveActive = true;
    } else if (save.megacaveUnlocked) {
      state.megacaveUnlocked = true;
    }
    runInitialMutators = [...state.mutators];

    input.setSettings(save.settings.input);
    hud.setMuted(save.settings.audio.muted, save.settings.lang);
    loop.setSpeedScale(save.settings.input.slowMoAssist ? 0.85 : 1.0);
    loop.setPaused(false);
    audio.playUi('confirm');
    setScreen('playing');
  };

  const finalizeRun = (victory: boolean): void => {
    if (runFinalized) return;
    runFinalized = true;
    hud.showFakeVictory(false);
    syncNewAchievements();

    const replay = !isAttractMode && recordedInputs.length > 0 ? buildReplayFromCurrent() : null;
    const summary = buildRunSummary(state, victory, new Date().toISOString(), replay ?? undefined);
    lastSummary = summary;
    if (replay) {
      lastReplay = replay;
      cachedReplayRef = null;
    }

    const isOversize = Boolean(replay && replay.rleInputs.length > MAX_PERSISTED_RLE_LEN);
    const saveReplay = replay && !isOversize ? replay : undefined;
    const summaryForSave: RunSummary = { ...summary, replay: saveReplay };
    save = recordRunResult(save, summaryForSave);
    if (isOversize) {
      // Never retain a stale earlier replay when the finished run exceeded the save cap.
      save = { ...save, lastReplay: null };
    }
    if (state.megacaveUnlocked && !save.megacaveUnlocked) {
      save = { ...save, megacaveUnlocked: true };
    }
    safePersistSave(save);

    inRun = false;
    isAttractMode = false;
    loop.setPaused(true);
    setScreen('summary');
  };

  const handlePickDraft = (index: 1 | 2 | 3): void => {
    if (currentScreen !== 'draft' || state.phase !== 'draft') return;
    unlockAudio();
    const hero = state.heroes[state.activeHero];
    const draftFrame = quantizeInputFrame({
      tick: state.tick,
      moveX: 0,
      moveY: 0,
      aimX: quantizeAimCoord(hero.pos.x),
      aimY: quantizeAimCoord(hero.pos.y),
      fire: false,
      altSkill: false,
      swap: false,
      dash: false,
      ult: false,
      draftPick: index,
      autoFire: save.settings.input.autoFire,
    });
    if (inRun && recordedInputs.length < MAX_RECORDED_FRAMES) {
      recordedInputs.push(draftFrame);
    }
    const events = step(state, draftFrame, FIXED_DT);
    handleEvents(events, true);
    audio.playUi('confirm');
    const nextPhase = state.phase as GameState['phase'];
    if (nextPhase === 'playing') {
      loop.setPaused(false);
      setScreen('playing');
    } else if (nextPhase === 'victory') {
      finalizeRun(true);
    } else if (nextPhase === 'game_over') {
      finalizeRun(false);
    } else {
      setScreen('draft');
    }
  };

  const applySettingsUpdate = (partial: Parameters<MenuCallbacks['onUpdateSettings']>[0]): void => {
    const nextSettings = {
      lang: partial.lang ?? save.settings.lang,
      voiceMode: partial.voiceMode ?? save.settings.voiceMode,
      render: partial.render ? { ...save.settings.render, ...partial.render } : save.settings.render,
      audio: partial.audio ? { ...save.settings.audio, ...partial.audio } : save.settings.audio,
      input: partial.input ? { ...save.settings.input, ...partial.input } : save.settings.input,
    };
    save = { ...save, settings: nextSettings };
    state.lang = nextSettings.lang;
    state.voiceMode = nextSettings.voiceMode;

    applyRootAttributes(save);
    renderer.updateSettings(nextSettings.render);
    audio.setSettings(nextSettings.audio);
    input.setSettings(nextSettings.input);
    hud.setMuted(nextSettings.audio.muted, nextSettings.lang);
    loop.setSpeedScale(nextSettings.input.slowMoAssist ? 0.85 : 1.0);
    safePersistSave(save);

    hudDirty = true;
    if (currentScreen !== 'playing') {
      menus.setScreen(currentScreen, buildMenuContext(currentScreen));
    }
    pushHudUpdate(true);
  };

  const toggleMute = (): void => {
    unlockAudio();
    const nextMuted = !save.settings.audio.muted;
    applySettingsUpdate({ audio: { muted: nextMuted } });
    if (!nextMuted) {
      audio.playUi('toggle');
    }
  };

  const cycleVoiceMode = (): void => {
    unlockAudio();
    const idx = VOICE_ORDER.indexOf(save.settings.voiceMode);
    const nextVoice = VOICE_ORDER[(idx + 1) % VOICE_ORDER.length];
    applySettingsUpdate({ voiceMode: nextVoice });
    audio.playUi('toggle');
  };

  const togglePause = (): void => {
    if (currentScreen === 'playing' && inRun) {
      unlockAudio();
      audio.playUi('click');
      loop.setPaused(true);
      setScreen('paused');
    } else if (currentScreen === 'paused' && inRun) {
      unlockAudio();
      audio.playUi('confirm');
      loop.setPaused(false);
      setScreen('playing');
    } else if (
      currentScreen === 'modes' ||
      currentScreen === 'lab' ||
      currentScreen === 'achievements' ||
      currentScreen === 'leaderboard' ||
      currentScreen === 'replay' ||
      currentScreen === 'settings'
    ) {
      unlockAudio();
      audio.playUi('back');
      setScreen(inRun && !runFinalized ? 'paused' : 'title');
    }
  };

  const returnToTitle = (): void => {
    unlockAudio();
    audio.playUi('back');
    if (inRun && !isAttractMode) {
      syncNewAchievements();
      if (recordedInputs.length > 0) {
        persistCurrentReplaySnapshot();
      }
    }
    startAttractMode();
    setScreen('title');
  };

  // HUD Callbacks
  const hudCallbacks: HudCallbacks = {
    onPause: () => togglePause(),
    onToggleMute: () => toggleMute(),
    onToggleAutoFire: () => {
      unlockAudio();
      applySettingsUpdate({ input: { autoFire: !save.settings.input.autoFire } });
      audio.playUi('toggle');
    },
    onCycleVoice: () => cycleVoiceMode(),
    onToggleLang: () => {
      unlockAudio();
      const nextLang: Lang = save.settings.lang === 'en' ? 'vi' : 'en';
      applySettingsUpdate({ lang: nextLang });
      audio.playUi('toggle');
    },
    onTriggerUlt: () => {
      unlockAudio();
      input.setTouchState({ ult: true });
    },
    onTriggerSwap: () => {
      unlockAudio();
      input.setTouchState({ swap: true });
    },
    onTriggerDash: () => {
      unlockAudio();
      input.setTouchState({ dash: true });
    },
    onTriggerAlt: () => {
      unlockAudio();
      input.setTouchState({ altSkill: true });
    },
    onPickDraft: (idx) => handlePickDraft(idx),
    onTouchInput: (touch) => {
      unlockAudio();
      input.setTouchState(touch);
    },
  };

  // Menu Callbacks
  const menuCallbacks: MenuCallbacks = {
    onStartRun: (mode, options) => startRun(mode, options),
    onOpenScreen: (screen) => {
      unlockAudio();
      audio.playUi(screen === 'title' ? 'back' : 'click');
      if (screen === 'replay' && inRun && !isAttractMode) {
        persistCurrentReplaySnapshot();
      }
      setScreen(screen);
    },
    onResume: () => {
      unlockAudio();
      if (inRun && !runFinalized) {
        audio.playUi('confirm');
        loop.setPaused(false);
        setScreen('playing');
      } else {
        setScreen('title');
      }
    },
    onRestart: () => {
      startRun(lastRunConfig.mode, {
        seed: lastRunConfig.mode === 'daily' ? dailySeedValue : lastRunConfig.seed,
        custom: lastRunConfig.custom,
      });
    },
    onReturnTitle: () => returnToTitle(),
    onPickDraft: (idx) => handlePickDraft(idx),
    onPurchaseLab: (nodeId) => {
      unlockAudio();
      const res = purchaseLabNode(save, nodeId);
      if (res.ok) {
        save = res.save;
        safePersistSave(save);
        audio.playUi('confirm');
      } else {
        audio.playUi('error');
      }
      menus.setScreen('lab', buildMenuContext('lab'));
    },
    onUpdateSettings: (partial) => {
      unlockAudio();
      applySettingsUpdate(partial);
      if (partial.audio?.muted !== true) {
        audio.playUi('toggle');
      }
    },
    onExportReplay: () => {
      unlockAudio();
      const replay = buildReplayFromCurrent();
      if (!replay) return '';
      lastReplay = replay;
      cachedReplayRef = null;
      return getCachedReplayJson(replay);
    },
    onImportReplayVerify: (json) => {
      unlockAudio();
      const parsed = importReplayJson(json);
      if (!parsed.ok) {
        audio.playUi('error');
        return { ok: false, valid: false, message: parsed.error };
      }
      const check = verifyReplay(parsed.replay, computeMetaBonuses(save));
      if (check.valid) {
        audio.playUi('confirm');
        return {
          ok: true,
          valid: true,
          hash: check.computedHash,
          message: `Score ${check.finalScore.toLocaleString('en-US')} · Tick ${check.finalTick}`,
        };
      }
      audio.playUi('error');
      const reason =
        check.computedHash === 'meta_mismatch'
          ? 'Meta bonuses mismatch current Refactor Lab.'
          : check.computedHash === 'bad_rle'
            ? 'Malformed RLE input stream.'
            : check.computedHash === 'bad_hero'
              ? 'Unrecognized starting hero in replay.'
              : `Hash mismatch (expected ${parsed.replay.finalHash}, got ${check.computedHash})`;
      return { ok: true, valid: false, hash: check.computedHash, message: reason };
    },
    onResetSave: () => {
      unlockAudio();
      try {
        localStorage.removeItem(STORAGE_KEY);
      } catch {
        // Ignore restricted storage environments.
      }
      save = loadSave().save;
      saveRecovered = false;
      recordedInputs = [];
      runHeroStart = 'ponytail';
      runCustomModifiers = undefined;
      runInitialMutators = [];
      lastReplay = null;
      cachedReplayRef = null;
      cachedReplayJson = '';
      lastSummary = null;
      applyRootAttributes(save);
      renderer.updateSettings(save.settings.render);
      audio.setSettings(save.settings.audio);
      input.setSettings(save.settings.input);
      hud.setMuted(save.settings.audio.muted, save.settings.lang);
      loop.setSpeedScale(save.settings.input.slowMoAssist ? 0.85 : 1.0);
      safePersistSave(save);
      audio.playUi('back');
      startAttractMode();
      setScreen('title');
    },
  };

  const hud = new HudController(hudLayer, hudCallbacks);
  hud.setMuted(save.settings.audio.muted, save.settings.lang);
  const menus = new MenuController(menuLayer, menuCallbacks);

  // Drain discrete edge hotkeys even while FixedLoop is paused (Pause / Draft / Menus).
  const handleEdgeHotkeys = (): void => {
    if (input.consumeMutePressed()) {
      toggleMute();
    }
    if (input.consumeVoiceCyclePressed()) {
      cycleVoiceMode();
    }
    if (input.consumePausePressed()) {
      togglePause();
    }
    const draftKey = input.consumeDraftKey();
    if (draftKey !== 0 && currentScreen === 'draft' && state.phase === 'draft') {
      handlePickDraft(draftKey);
    }
  };

  // Fixed 60Hz simulation tick.
  const onTick = (dt: number): void => {
    if (!inRun) {
      // Live AI Attract Mode behind Title & non-run menus.
      const botInput = computeBotInput(state, 'balanced');
      const events = step(state, botInput, dt);
      renderer.ingestEvents(events, state);
      audio.updateMusic(state, dt);
      if (state.phase === 'victory' || state.phase === 'game_over' || state.tick >= ATTRACT_MAX_TICKS) {
        startAttractMode();
      }
      return;
    }

    if (currentScreen !== 'playing') {
      audio.updateMusic(state, dt);
      return;
    }

    const activeHero = state.heroes[state.activeHero];
    const frame = quantizeInputFrame(
      input.sampleFrame(state.tick, activeHero.pos, (sx, sy) => renderer.screenToWorld(sx, sy)),
    );
    if (recordedInputs.length < MAX_RECORDED_FRAMES) {
      recordedInputs.push(frame);
    }

    const events = step(state, frame, dt);
    const needHud = handleEvents(events, true);
    audio.updateMusic(state, dt);

    if (needHud || state.tick % 60 === 0) {
      syncNewAchievements();
    }

    if (state.phase === 'draft') {
      loop.setPaused(true);
      setScreen('draft');
      return;
    }
    if (state.phase === 'victory') {
      finalizeRun(true);
      return;
    }
    if (state.phase === 'game_over') {
      finalizeRun(false);
      return;
    }

    if (needHud) {
      hudDirty = true;
      pushHudUpdate(true);
    }
  };

  const onRender = (alpha: number, nowSec: number): void => {
    lastRenderNowSec = nowSec;
    handleEdgeHotkeys();
    renderer.render(state, alpha, nowSec);
    if (shouldShowHud(currentScreen)) {
      pushHudUpdate(false);
    }
  };

  const onBlurPause = (): void => {
    if (currentScreen === 'playing' && inRun) {
      loop.setPaused(true);
      setScreen('paused');
    }
  };

  const loop = new FixedLoop(FIXED_DT, onTick, onRender, onBlurPause);

  // Opt-in ?debug=1 inspection / jump hook (MUST stay undefined in normal runs!)
  const params = new URLSearchParams(window.location.search);
  if (params.get('debug') === '1') {
    const debugApi: DebugApi = {
      getState: () => {
        const hero = state.heroes[state.activeHero];
        return {
          screen: currentScreen,
          phase: state.phase,
          tick: state.tick,
          wave: state.wave,
          score: state.score,
          combo: state.combo,
          hero: state.activeHero,
          hp: Math.max(0, Math.round(hero.hp * 100) / 100),
          maxHp: hero.maxHp,
          coreHp: Math.max(0, Math.round(state.core.hp * 100) / 100),
          maxCoreHp: state.core.maxHp,
          heroPos: { x: hero.pos.x, y: hero.pos.y },
          ultCharge: state.duoUltCharge,
          enemiesCount: state.enemies.length,
          bossId: state.boss ? state.boss.kind : null,
          bossPhase: state.boss ? state.boss.phase : 0,
          bossHp: state.boss ? Math.max(0, Math.round(state.boss.hp)) : 0,
          ladderRung: state.ladderRung,
          commits: save.commits,
          lang: save.settings.lang,
          voice: save.settings.voiceMode,
          backend: renderer.getBackend(),
          seed: state.seed,
          mode: state.mode,
          fakeVictory: Boolean(state.boss?.fakeVictoryTriggered && state.boss.fakeVictoryTimer > 0),
          recoveredFromCorrupt: saveRecovered,
          coreModulesCount: state.core.sockets.filter((s) => s.active && s.kind !== null).length,
          cavecrewCount: state.drones.length,
          reducedFx: save.settings.render.reducedFx,
          colorblind: save.settings.render.colorblindMode,
          slowMo: save.settings.input.slowMoAssist,
          autoFire: save.settings.input.autoFire,
          muted: save.settings.audio.muted,
          achievementsUnlocked: save.achievements.length,
          stateHash: hashGameState(state),
        };
      },
      jumpTo: (target) => {
        if (!VALID_DEBUG_TARGETS.has(target)) return false;

        if (target === 'grant_commits') {
          debugJumpTo(state, target);
          save = {
            ...save,
            commits: save.commits + 150,
            totalCommitsEarned: save.totalCommitsEarned + 150,
          };
          safePersistSave(save);
          if (currentScreen !== 'playing') {
            menus.setScreen(currentScreen, buildMenuContext(currentScreen));
          }
          hudDirty = true;
          pushHudUpdate(true);
          return true;
        }

        if (target === 'unlock_megacave') {
          debugJumpTo(state, target);
          save = { ...save, megacaveUnlocked: true };
          safePersistSave(save);
          if (currentScreen !== 'playing') {
            menus.setScreen(currentScreen, buildMenuContext(currentScreen));
          }
          hudDirty = true;
          pushHudUpdate(true);
          return true;
        }

        if (target === 'summary_victory' || target === 'summary_gameover') {
          const events = debugJumpTo(state, target);
          handleEvents(events, false);
          isAttractMode = false;
          runFinalized = false;
          finalizeRun(target === 'summary_victory');
          return true;
        }

        if (
          target === 'boss_hydra' ||
          target === 'boss_calendar' ||
          target === 'boss_leviathan' ||
          target === 'boss_singularity'
        ) {
          hud.showFakeVictory(false);
        }

        if (!inRun) {
          inRun = true;
          isAttractMode = false;
          runFinalized = false;
        }

        const events = debugJumpTo(state, target);
        handleEvents(events, false);

        if (target === 'draft') {
          loop.setPaused(true);
          setScreen('draft');
          return true;
        }

        if (target === 'fake_victory') {
          hud.showFakeVictory(true);
        }

        loop.setPaused(false);
        setScreen('playing');
        hudDirty = true;
        pushHudUpdate(true);
        return true;
      },
      setSeed: (seed) => {
        if (!Number.isFinite(seed)) return;
        const normalized = (Math.trunc(seed) >>> 0) || 1;
        debugSeedOverride = normalized;
        state = createInitialState({
          seed: normalized,
          mode: inRun ? state.mode : 'attract',
          dateKey: state.dateKey,
          metaBonuses: computeMetaBonuses(save),
          lang: save.settings.lang,
          voiceMode: save.settings.voiceMode,
          heroStart: inRun ? runHeroStart : 'ponytail',
          customModifiers: inRun ? runCustomModifiers : undefined,
        });
        state.megacaveUnlocked = save.megacaveUnlocked;
        if (inRun && runCustomModifiers?.megacaveMode && save.megacaveUnlocked) {
          state.flags.megacaveActive = true;
        }
        if (inRun) {
          runInitialMutators = [...state.mutators];
          recordedInputs = [];
        }
        hudDirty = true;
        pushHudUpdate(true);
      },
      getReplayJson: () => {
        const replay = buildReplayFromCurrent();
        return replay ? getCachedReplayJson(replay) : '';
      },
    };

    (window as unknown as { __SHIP_OR_ROT_DEBUG__?: DebugApi }).__SHIP_OR_ROT_DEBUG__ = debugApi;
  }

  // Mount Title over live AI attract battle and start fixed-timestep loop.
  setScreen('title');
  loop.start();

  // Clean teardown on page unload.
  window.addEventListener('beforeunload', () => {
    window.removeEventListener('pointerdown', onFirstGesture, { capture: true });
    window.removeEventListener('keydown', onFirstGesture, { capture: true });
    window.removeEventListener('resize', syncCanvasSize);
    resizeObserver?.disconnect();
    loop.stop();
    input.detach();
    hud.dispose();
    menus.dispose();
    renderer.dispose();
    audio.dispose();
  });
}

bootstrap();
