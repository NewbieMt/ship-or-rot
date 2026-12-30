/**
 * Zero-dependency DOM Menu Controller for SHIP OR ROT: Ponytail x Caveman.
 *
 * Covers all 10 overlay screens (title, modes, draft, lab, achievements,
 * leaderboard, replay, settings, pause, summary) with full EN/VI localization
 * and 4 voice modes (normal / caveman / ultracave / megacave).
 *
 * Security: uses document.createElement + textContent exclusively (zero innerHTML).
 * Implements every `data-testid` specified in TEST_INFRA.md §2 verbatim.
 */

import { MAX_LEADERBOARD_ENTRIES } from '../core/constants';
import { formatAsciiGainReport } from '../core/meta';
import type {
  AchievementDef,
  GameMode,
  LabNodeDef,
  Lang,
  MenuCallbacks,
  MenuContext,
  ModeDef,
  UiScreen,
  UpgradeCard,
  VoiceMode,
} from '../core/types';
import { importReplayJson, validateCustomSeed } from '../platform/storage';

export { formatAsciiGainReport };

type VoiceSample = Record<Lang, Record<VoiceMode, string>>;

const VOICE_TAGLINES: VoiceSample = {
  en: {
    normal: 'Trim redundant abstractions. Defend the Prod Core until tests pass.',
    caveman: 'Cut bloat. Bonk bug. Keep Prod Core green.',
    ultracave: 'NO FLUFF. ONE LINE. PROD LIVE.',
    megacave: '去冗存簡。守核必勝。一擊定音。 (Cut bloat. Guard core. Strike true.)',
  },
  vi: {
    normal: 'Cắt bỏ phần thừa, bảo vệ Lõi Prod và giữ toàn bộ test xanh.',
    caveman: 'Chặt phình. Đập bug. Giữ Lõi xanh.',
    ultracave: 'KHÔNG RƯỜM RÀ. 1 DÒNG. SHIP.',
    megacave: '去冗存簡。守核必勝。一擊定音。 (Bỏ thừa. Giữ lõi. Chém gọn.)',
  },
};

const MODE_LABELS: Record<GameMode, { en: string; vi: string; descEn: string; descVi: string }> = {
  standard: {
    en: 'Standard Run',
    vi: 'Chạy Chuẩn',
    descEn: '/ponytail full · 3 biomes · 10 waves · final audit.',
    descVi: '/ponytail full · 3 vùng · 10 đợt · kiểm toán cuối.',
  },
  quota_burn: {
    en: 'Quota Burn',
    vi: 'Đốt Quota',
    descEn: '5-minute bonfire tribute. Feed the Quota Furnace to 100%.',
    descVi: 'Lửa trại tri ân 5 phút. Đốt lò Quota lên 100%.',
  },
  ponytail_ultra: {
    en: '/ponytail ultra',
    vi: '/ponytail ultra',
    descEn: 'Hard mode. Tighter HP, zero bloat forgiveness.',
    descVi: 'Chế độ khó. Máu mỏng, không tha code thừa.',
  },
  ultracave_blitz: {
    en: '/ultracave Blitz',
    vi: '/ultracave Blitz',
    descEn: '3-minute hyper-fast waves. Caveman rage permanently hot.',
    descVi: '3 phút sóng cực nhanh. Nộ Caveman luôn cháy rực.',
  },
  boss_rush: {
    en: 'Boss Rush (The Audit)',
    vi: 'Đấu Trùm (Kiểm Toán)',
    descEn: 'Back-to-back Hydra, 335-Line Calendar, Leviathan & Singularity.',
    descVi: 'Liên chiến Hydra, Lịch 335 dòng, Leviathan & Kỳ dị.',
  },
  endless: {
    en: '3 AM Pager Endless',
    vi: 'Vô Tận 3 Giờ Sáng',
    descEn: 'SPRINT 404+ mutators until the Core rots.',
    descVi: 'Đột biến SPRINT 404+ cho tới khi Lõi gục.',
  },
  daily: {
    en: 'Daily Seed (UTC)',
    vi: 'Seed Hằng Ngày (UTC)',
    descEn: 'Shared deterministic UTC run seed for leaderboard parity.',
    descVi: 'Seed UTC cố định dùng chung toàn cầu.',
  },
  custom: {
    en: 'Custom Seed',
    vi: 'Seed Tùy Chọn',
    descEn: 'Deterministic user seed hashed safely via FNV-1a.',
    descVi: 'Seed người chơi băm an toàn bằng FNV-1a.',
  },
  attract: {
    en: 'Attract',
    vi: 'Tự Động',
    descEn: 'Live AI attract battle.',
    descVi: 'Trận chiến AI tự động.',
  },
};

const KNOWN_TEXT_HINTS: Array<{ match: RegExp; titleEn: string; titleVi: string; descEn: string; descVi: string }> = [
  {
    match: /351k|stars/i,
    titleEn: '351K Stars',
    titleVi: '351K Sao',
    descEn: 'Score 351,000+ in a single run.',
    descVi: 'Đạt 351,000+ điểm trong một lượt chạy.',
  },
  {
    match: /63.*20|compress/i,
    titleEn: '63 → 20 Compression',
    titleVi: 'Nén 63 → 20',
    descEn: 'Compress an enemy wave by ≥65% (to ≤35% HP) with Caveman club.',
    descVi: 'Nén HP đợt quái giảm ≥65% (còn ≤35% HP) bằng chùy Caveman.',
  },
  {
    match: /date|calendar|335/i,
    titleEn: 'HTML5 <input type="date">',
    titleVi: 'HTML5 <input type="date">',
    descEn: 'Defeat the 335-Line Calendar with a native date input.',
    descVi: 'Hạ Lịch 335 dòng bằng input ngày gốc.',
  },
  {
    match: /hydra/i,
    titleEn: 'Hydra Severed',
    titleVi: 'Chặt Đầu Hydra',
    descEn: 'Cauterize all redundant necks of the Bloat Hydra.',
    descVi: 'Chặt và đốt hết mọi cổ thừa của Mãng Xà Phình To.',
  },
  {
    match: /leviathan/i,
    titleEn: 'Root Cause Found',
    titleVi: 'Tìm Ra Nút Gốc',
    descEn: 'Strike the dependency root node of Spaghetti Leviathan.',
    descVi: 'Đánh trúng nút gốc của Thủy quái Spaghetti.',
  },
  {
    match: /singularity|loop/i,
    titleEn: 'Break While(true)',
    titleVi: 'Phá Vòng Lặp Vô Hạn',
    descEn: 'Expose the fake VICTORY screen and end the Singularity.',
    descVi: 'Lật tẩy màn VICTORY giả và kết liễu Kỳ dị.',
  },
  {
    match: /shortcut|debt/i,
    titleEn: 'shortcut: Paid',
    titleVi: 'shortcut: Đã Trả Nợ',
    descEn: 'Resolve deferred debt entries before they rot.',
    descVi: 'Giải quyết sổ nợ kỹ thuật trước khi mục.',
  },
  {
    match: /pager|3\s*am/i,
    titleEn: '3 AM Survivor',
    titleVi: 'Sống Sót 3 Giờ Sáng',
    descEn: 'Hold the Prod Core through the 3 AM pager alarm.',
    descVi: 'Giữ vững Lõi Prod qua báo động 3 giờ sáng.',
  },
  {
    match: /megacave/i,
    titleEn: 'MEGACAVE Awakened',
    titleVi: 'Thức Tỉnh MEGACAVE',
    descEn: 'Unlock classical ink-brush rune seals (故/則/不/非).',
    descVi: 'Mở khóa ấn ký cổ điển (故/則/不/非).',
  },
  {
    match: /lgtm/i,
    titleEn: 'LGTM! Ship It',
    titleVi: 'LGTM! Ship Ngay',
    descEn: 'Reach combo rank LGTM with zero filler.',
    descVi: 'Đạt hạng combo LGTM không chút rườm rà.',
  },
];

const SELECTABLE_MODES: ReadonlyArray<GameMode> = [
  'standard',
  'quota_burn',
  'ponytail_ultra',
  'ultracave_blitz',
  'boss_rush',
  'endless',
  'daily',
];

function safeHumanize(rawKey: string | undefined, fallback: string): string {
  if (!rawKey || typeof rawKey !== 'string') return fallback;
  const trimmed = rawKey.trim();
  if (!trimmed || trimmed === 'undefined' || trimmed.includes('[object')) return fallback;
  if (trimmed.includes(' ')) return trimmed;
  const parts = trimmed
    .replace(/^(ach|achievement|lab|mode|upgrade|upg|evo|rung|card|boss|ui)\./i, '')
    .replace(/\.(name|desc|title|label)$/i, '')
    .replace(/[._-]+/g, ' ')
    .trim();
  if (!parts) return fallback;
  return parts.replace(/\b\w/g, (c) => c.toUpperCase());
}

function resolveCopy(
  rawKey: string | undefined,
  lang: Lang,
  fallback: string,
  hintId?: string,
  field: 'title' | 'desc' = 'title',
): string {
  if (rawKey && rawKey.includes(' ')) return rawKey;
  const probe = `${hintId ?? ''} ${rawKey ?? ''}`;
  for (const h of KNOWN_TEXT_HINTS) {
    if (h.match.test(probe)) {
      return field === 'title' ? (lang === 'vi' ? h.titleVi : h.titleEn) : lang === 'vi' ? h.descVi : h.descEn;
    }
  }
  return safeHumanize(rawKey, fallback);
}

function fmtNum(n: number): string {
  return (Number.isFinite(n) ? Math.floor(n) : 0).toLocaleString('en-US');
}

function buildCalendarSvg(): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', '28');
  svg.setAttribute('height', '28');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.8');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  const rect = document.createElementNS(ns, 'rect');
  rect.setAttribute('x', '3');
  rect.setAttribute('y', '5');
  rect.setAttribute('width', '18');
  rect.setAttribute('height', '16');
  rect.setAttribute('rx', '2');
  const lineTop = document.createElementNS(ns, 'line');
  lineTop.setAttribute('x1', '3');
  lineTop.setAttribute('y1', '10');
  lineTop.setAttribute('x2', '21');
  lineTop.setAttribute('y2', '10');
  const pinL = document.createElementNS(ns, 'line');
  pinL.setAttribute('x1', '8');
  pinL.setAttribute('y1', '2.5');
  pinL.setAttribute('x2', '8');
  pinL.setAttribute('y2', '6.5');
  const pinR = document.createElementNS(ns, 'line');
  pinR.setAttribute('x1', '16');
  pinR.setAttribute('y1', '2.5');
  pinR.setAttribute('x2', '16');
  pinR.setAttribute('y2', '6.5');
  const dot = document.createElementNS(ns, 'rect');
  dot.setAttribute('x', '7.5');
  dot.setAttribute('y', '13.5');
  dot.setAttribute('width', '3.5');
  dot.setAttribute('height', '3.5');
  dot.setAttribute('fill', 'currentColor');
  dot.setAttribute('stroke', 'none');
  svg.append(rect, lineTop, pinL, pinR, dot);
  return svg;
}

function buildIconNode(icon: string, className: string, fallbackGlyph: string): HTMLDivElement {
  const box = el('div', className);
  if (icon === '📅') {
    box.appendChild(buildCalendarSvg());
  } else {
    box.textContent = icon || fallbackGlyph;
  }
  return box;
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  testId?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (testId) node.setAttribute('data-testid', testId);
  if (text !== undefined) node.textContent = text;
  return node;
}

function mkBtn(
  label: string,
  className: string,
  testId: string,
  onClick: () => void,
): HTMLButtonElement {
  const btn = el('button', className, testId, label);
  btn.type = 'button';
  btn.addEventListener('click', onClick);
  return btn;
}

export class MenuController {
  private readonly root: HTMLElement;
  private readonly callbacks: MenuCallbacks;

  private currentScreen: UiScreen = 'title';
  private selectedMode: GameMode = 'standard';
  private megacaveModeEnabled = false;
  private customSeedDraft = '';
  private seedErrorText = '';
  private replayDraft = '';
  private replayStatusText = '';
  private replayStatusKind: 'idle' | 'valid' | 'invalid' = 'idle';
  private resetArmed = false;
  private lastSettingsLang: Lang = 'en';

  // Retained refs for smooth in-place Settings updates without losing focus
  private settingsVoicePreviewEl: HTMLDivElement | null = null;
  private settingsLangBtns: Partial<Record<Lang, HTMLButtonElement>> = {};
  private settingsVoiceBtns: Partial<Record<VoiceMode, HTMLButtonElement>> = {};
  private settingsSfxPctEl: HTMLSpanElement | null = null;
  private settingsMusicPctEl: HTMLSpanElement | null = null;
  private settingsSfxInput: HTMLInputElement | null = null;
  private settingsMusicInput: HTMLInputElement | null = null;
  private settingsSwitchBtns: Record<string, HTMLButtonElement> = {};

  constructor(root: HTMLElement, callbacks: MenuCallbacks) {
    this.root = root;
    this.callbacks = callbacks;
  }

  setScreen(screen: UiScreen, ctx: MenuContext): void {
    const lang = ctx.settings.lang;
    const voice = ctx.settings.voiceMode;

    // Reflect accessibility & language tokens globally on document root
    if (typeof document !== 'undefined') {
      document.documentElement.lang = lang;
      document.documentElement.setAttribute('data-reduced-fx', ctx.settings.render.reducedFx ? 'true' : 'false');
      document.documentElement.setAttribute('data-colorblind', ctx.settings.render.colorblindMode ? 'true' : 'false');
      document.documentElement.setAttribute('data-touch-mode', ctx.settings.input.showTouchControls);
    }

    // Fast path: update Settings controls in-place when language is unchanged so range sliders keep drag focus
    if (
      screen === 'settings' &&
      this.currentScreen === 'settings' &&
      this.lastSettingsLang === lang &&
      this.root.querySelector('[data-testid="screen-settings"]')
    ) {
      this.patchSettingsInPlace(ctx);
      return;
    }

    this.currentScreen = screen;
    if (screen === 'settings') {
      this.lastSettingsLang = lang;
    } else {
      this.resetArmed = false;
      this.clearSettingsRefs();
    }

    this.root.replaceChildren();

    if (screen === 'playing') {
      this.root.style.pointerEvents = 'none';
      return;
    }

    this.root.style.pointerEvents = 'auto';

    switch (screen) {
      case 'title':
        this.root.appendChild(this.renderTitle(ctx, lang, voice));
        break;
      case 'modes':
        this.root.appendChild(this.renderModes(ctx, lang, voice));
        break;
      case 'draft':
        this.root.appendChild(this.renderDraft(ctx, lang, voice));
        break;
      case 'lab':
        this.root.appendChild(this.renderLab(ctx, lang));
        break;
      case 'achievements':
        this.root.appendChild(this.renderAchievements(ctx, lang));
        break;
      case 'leaderboard':
        this.root.appendChild(this.renderLeaderboard(ctx, lang));
        break;
      case 'replay':
        this.root.appendChild(this.renderReplay(ctx, lang));
        break;
      case 'settings':
        this.root.appendChild(this.renderSettings(ctx, lang, voice));
        break;
      case 'paused':
        this.root.appendChild(this.renderPause(ctx, lang, voice));
        break;
      case 'summary':
        this.root.appendChild(this.renderSummary(ctx, lang, voice));
        break;
    }
  }

  dispose(): void {
    this.clearSettingsRefs();
    this.root.replaceChildren();
  }

  private clearSettingsRefs(): void {
    this.settingsVoicePreviewEl = null;
    this.settingsLangBtns = {};
    this.settingsVoiceBtns = {};
    this.settingsSfxPctEl = null;
    this.settingsMusicPctEl = null;
    this.settingsSfxInput = null;
    this.settingsMusicInput = null;
    this.settingsSwitchBtns = {};
  }

  // ---------------------------------------------------------------------------
  // Title Screen (transparent backdrop letting live AI attract shine!)
  // ---------------------------------------------------------------------------
  private renderTitle(ctx: MenuContext, lang: Lang, voice: VoiceMode): HTMLElement {
    const isVi = lang === 'vi';
    const screen = el('section', 'menu-overlay menu-title', 'screen-title');

    const topBar = el('div', 'title-topbar');
    const statusChip = el(
      'span',
      'title-status-chip',
      undefined,
      `${ctx.backend === 'webgl2' ? 'WEBGL2' : 'CANVAS2D'} · COMMITS: ${fmtNum(ctx.save.commits)}` +
        (ctx.save.bestScore > 0 ? ` · BEST: ${fmtNum(ctx.save.bestScore)}` : ''),
    );
    const quickControls = el('div', 'title-quick-row');
    const enChip = mkBtn('EN', `chip-btn ${lang === 'en' ? 'is-active' : ''}`, 'title-lang-en', () =>
      this.callbacks.onUpdateSettings({ lang: 'en' }),
    );
    const viChip = mkBtn('VI', `chip-btn ${lang === 'vi' ? 'is-active' : ''}`, 'title-lang-vi', () =>
      this.callbacks.onUpdateSettings({ lang: 'vi' }),
    );
    const voiceOrder: VoiceMode[] = ['normal', 'caveman', 'ultracave', 'megacave'];
    const nextVoice = voiceOrder[(voiceOrder.indexOf(voice) + 1) % voiceOrder.length];
    const voiceChip = mkBtn(`/${voice}`, 'chip-btn chip-amber', 'title-voice-cycle', () =>
      this.callbacks.onUpdateSettings({ voiceMode: nextVoice }),
    );
    quickControls.append(enChip, viChip, voiceChip);
    topBar.append(statusChip, quickControls);

    const heroBlock = el('div', 'title-hero-block');
    const eyebrow = el('div', 'title-eyebrow', undefined, 'PONYTAIL v5.4 × CAVEMAN v5.1');
    const h1 = el('h1', 'title-heading', undefined, 'SHIP OR ROT');
    const sub = el(
      'p',
      'title-subtitle',
      undefined,
      isVi
        ? 'Không Phình Mã · Phiên Bản Lửa Trại Quota 50 Phút'
        : 'Zero Bloat · 50-Minute Quota Bonfire Edition',
    );
    const voiceLine = el('p', 'title-tagline', undefined, VOICE_TAGLINES[lang][voice]);
    heroBlock.append(eyebrow, h1, sub, voiceLine);

    if (ctx.saveRecovered) {
      const toast = el(
        'div',
        'notice-banner notice-warn',
        undefined,
        isVi
          ? 'Dữ liệu lưu bị lỗi — đã khôi phục hồ sơ sạch.'
          : 'Recovered from corrupt save — fresh ledger initialized.',
      );
      heroBlock.appendChild(toast);
    }

    const actions = el('div', 'title-actions');
    const playBtn = mkBtn(
      isVi ? '▶ CHƠI NGAY (STANDARD)' : '▶ PLAY STANDARD',
      'btn-primary btn-play-hero',
      'btn-play',
      () => this.callbacks.onStartRun('standard'),
    );
    actions.appendChild(playBtn);

    const subGrid = el('div', 'title-secondary-grid');
    subGrid.append(
      mkBtn(isVi ? 'CHẾ ĐỘ & SEED' : 'MODES & SEEDS', 'btn-secondary', 'btn-modes', () =>
        this.callbacks.onOpenScreen('modes'),
      ),
      mkBtn(isVi ? 'PHÒNG REFACTOR' : 'REFACTOR LAB', 'btn-secondary', 'btn-lab', () =>
        this.callbacks.onOpenScreen('lab'),
      ),
      mkBtn(isVi ? 'THÀNH TỰU (15)' : 'ACHIEVEMENTS', 'btn-secondary', 'btn-achievements', () =>
        this.callbacks.onOpenScreen('achievements'),
      ),
      mkBtn(isVi ? 'BẢNG XẾP HẠNG' : 'LEADERBOARD', 'btn-secondary', 'btn-leaderboard', () =>
        this.callbacks.onOpenScreen('leaderboard'),
      ),
      mkBtn(isVi ? 'REPLAY (FNV-1A)' : 'REPLAY VERIFY', 'btn-secondary', 'btn-replay', () =>
        this.callbacks.onOpenScreen('replay'),
      ),
      mkBtn(isVi ? 'CÀI ĐẶT' : 'SETTINGS', 'btn-secondary', 'btn-settings', () =>
        this.callbacks.onOpenScreen('settings'),
      ),
    );
    actions.appendChild(subGrid);

    const legend = el(
      'div',
      'title-legend',
      undefined,
      isVi
        ? '[WASD/Mũi tên] Di chuyển · [LMB] Bắn · [Q/Tab/Space] Đổi · [Shift] Lướt · [F/RMB] Kỹ năng · [E/R/U] Ult · [1/2/3] Chọn thẻ · [P/Esc] Dừng · [M] Tắt âm · [V] Giọng'
        : '[WASD/Arrows] Move · [LMB] Fire · [Q/Tab/Space] Swap · [Shift] Dash · [F/RMB] Alt · [E/R/U] Ult · [1/2/3] Draft · [P/Esc] Pause · [M] Mute · [V] Voice',
    );

    screen.append(topBar, heroBlock, actions, legend);
    return screen;
  }

  // ---------------------------------------------------------------------------
  // Modes, Daily Seed (UTC), Megacave Toggle & Custom Seed
  // ---------------------------------------------------------------------------
  private renderModes(ctx: MenuContext, lang: Lang, _voice: VoiceMode): HTMLElement {
    const isVi = lang === 'vi';
    const screen = el('section', 'menu-overlay menu-modal', 'screen-modes');
    const panel = el('div', 'menu-panel panel-wide');

    const head = this.buildPanelHeader(
      isVi ? 'CHẾ ĐỘ CHƠI & SEED' : 'MODES & SEEDS',
      'title',
      isVi ? 'QUAY LẠI' : 'BACK',
    );

    const grid = el('div', 'modes-grid');
    const modeBtns: Partial<Record<GameMode, HTMLButtonElement>> = {};
    const updateSelectedStyles = (): void => {
      for (const m of SELECTABLE_MODES) {
        const b = modeBtns[m];
        if (!b) continue;
        b.className = this.selectedMode === m ? 'mode-card is-selected' : 'mode-card';
        b.setAttribute('aria-pressed', this.selectedMode === m ? 'true' : 'false');
      }
    };

    const modeMap = new Map<GameMode, ModeDef>();
    for (const def of ctx.modes) modeMap.set(def.id, def);

    for (const modeId of SELECTABLE_MODES) {
      const def = modeMap.get(modeId);
      const meta = MODE_LABELS[modeId];
      const btn = mkBtn(
        '',
        modeId === 'daily' ? 'mode-card mode-card-wide' : 'mode-card',
        `mode-${modeId}`,
        () => {
          this.selectedMode = modeId;
          updateSelectedStyles();
        },
      );
      const titleRow = el('div', 'mode-title-row');
      titleRow.appendChild(el('span', 'mode-name', undefined, meta[lang]));
      if (modeId === 'daily') {
        titleRow.appendChild(el('span', 'mode-badge', undefined, ctx.dailyDateKey || 'UTC'));
      } else if (def?.bossRushOnly) {
        titleRow.appendChild(el('span', 'mode-badge badge-crimson', undefined, 'AUDIT'));
      } else if (def?.endless) {
        titleRow.appendChild(el('span', 'mode-badge badge-amber', undefined, '404+'));
      }
      const descText =
        modeId === 'daily'
          ? `${isVi ? meta.descVi : meta.descEn} (Seed #${ctx.dailySeedValue >>> 0})`
          : isVi
            ? meta.descVi
            : meta.descEn;
      btn.append(titleRow, el('div', 'mode-desc', undefined, descText));
      modeBtns[modeId] = btn;
      grid.appendChild(btn);
    }
    updateSelectedStyles();

    // Unlockable /megacave form toggle
    const megaWrap = el('div', 'megacave-row', 'mode-megacave');
    const megaInfo = el('div', 'megacave-info');
    megaInfo.append(
      el(
        'div',
        'megacave-title',
        undefined,
        ctx.save.megacaveUnlocked
          ? isVi
            ? '/megacave — Ấn ký 文言 (ĐÃ MỞ KHÓA)'
            : '/megacave — 文言 Rune Form (UNLOCKED)'
          : isVi
            ? '/megacave — Chưa mở khóa (thắng Chế Độ Chuẩn hoặc đạt 50,000+ điểm)'
            : '/megacave — Locked (clear Standard or score 50,000+)',
      ),
      el(
        'div',
        'megacave-desc',
        undefined,
        isVi
          ? 'Ấn ký cổ điển 故 / 則 / 不 / 非 — hồi chiêu cực ngắn.'
          : 'Classical ink-brush seals (故/則/不/非) — crisp low-cooldown combat.',
      ),
    );
    const megaToggle = mkBtn(
      this.megacaveModeEnabled ? (isVi ? 'BẬT' : 'ON') : isVi ? 'TẮT' : 'OFF',
      `switch-btn ${this.megacaveModeEnabled ? 'is-on' : ''}`,
      'toggle-megacave',
      () => {
        if (!ctx.save.megacaveUnlocked) return;
        this.megacaveModeEnabled = !this.megacaveModeEnabled;
        megaToggle.textContent = this.megacaveModeEnabled ? (isVi ? 'BẬT' : 'ON') : isVi ? 'TẮT' : 'OFF';
        megaToggle.className = `switch-btn ${this.megacaveModeEnabled ? 'is-on' : ''}`;
        megaToggle.setAttribute('aria-pressed', this.megacaveModeEnabled ? 'true' : 'false');
      },
    );
    megaToggle.disabled = !ctx.save.megacaveUnlocked;
    megaToggle.setAttribute('aria-pressed', this.megacaveModeEnabled ? 'true' : 'false');
    megaWrap.append(megaInfo, megaToggle);

    // Custom Seed Box
    const seedBox = el('div', 'seed-box');
    const seedLbl = el(
      'label',
      'seed-label',
      undefined,
      isVi ? 'SEED TÙY CHỌN (không bắt buộc, 1–64 ký tự):' : 'CUSTOM SEED (optional, 1–64 chars):',
    );
    const seedInput = el('input', 'terminal-input', 'input-custom-seed') as HTMLInputElement;
    seedInput.type = 'text';
    seedInput.placeholder = 'bonfire-2026';
    seedInput.autocomplete = 'off';
    seedInput.spellcheck = false;
    seedInput.value = this.customSeedDraft;

    const seedPreview = el('div', 'seed-preview');
    const seedError = el('div', 'seed-error', 'seed-error');
    seedError.setAttribute('role', 'alert');

    const syncSeedUi = (showEmptyError: boolean): void => {
      const val = seedInput.value;
      this.customSeedDraft = val;
      if (val.length === 0) {
        this.seedErrorText = showEmptyError
          ? isVi
            ? 'Seed không được để trống.'
            : 'Seed cannot be empty.'
          : '';
        seedPreview.textContent = '';
        seedError.textContent = this.seedErrorText;
        seedError.hidden = !this.seedErrorText;
        return;
      }
      const res = validateCustomSeed(val);
      if (res.ok) {
        this.seedErrorText = '';
        seedError.textContent = '';
        seedError.hidden = true;
        seedPreview.textContent = `${isVi ? 'Mã băm FNV-1a' : 'FNV-1a seed'}: ${res.displayLabel}`;
      } else {
        this.seedErrorText = isVi ? res.messageVi : res.messageEn;
        seedPreview.textContent = '';
        seedError.textContent = this.seedErrorText;
        seedError.hidden = false;
      }
    };

    seedInput.addEventListener('input', () => syncSeedUi(false));
    seedError.textContent = this.seedErrorText;
    seedError.hidden = !this.seedErrorText;
    if (this.customSeedDraft.length > 0) syncSeedUi(false);
    seedBox.append(seedLbl, seedInput, seedPreview, seedError);

    const footer = el('div', 'panel-footer');
    const startBtn = mkBtn(
      isVi ? '▶ BẮT ĐẦU CHẠY' : '▶ LAUNCH RUN',
      'btn-primary',
      'btn-start-mode',
      () => {
        const customMod = this.megacaveModeEnabled && ctx.save.megacaveUnlocked ? { megacaveMode: true } : undefined;
        if (seedInput.value.length > 0) {
          const check = validateCustomSeed(seedInput.value);
          if (!check.ok) {
            this.seedErrorText = isVi ? check.messageVi : check.messageEn;
            seedError.textContent = this.seedErrorText;
            seedError.hidden = false;
            return;
          }
          const launchMode: GameMode = this.selectedMode === 'standard' ? 'custom' : this.selectedMode;
          this.callbacks.onStartRun(launchMode, { seed: check.numericSeed, custom: customMod });
          return;
        }
        const launchSeed = this.selectedMode === 'daily' ? ctx.dailySeedValue : undefined;
        this.callbacks.onStartRun(this.selectedMode, { seed: launchSeed, custom: customMod });
      },
    );
    footer.appendChild(startBtn);

    panel.append(head, grid, megaWrap, seedBox, footer);
    screen.appendChild(panel);
    return screen;
  }

  // ---------------------------------------------------------------------------
  // 3-Card Upgrade Draft
  // ---------------------------------------------------------------------------
  private renderDraft(ctx: MenuContext, lang: Lang, voice: VoiceMode): HTMLElement {
    const isVi = lang === 'vi';
    const screen = el('section', 'menu-overlay menu-modal', 'screen-draft');
    const panel = el('div', 'menu-panel panel-wide draft-panel');

    const title = isVi
      ? voice === 'ultracave'
        ? 'CHỌN 1 BẢN VÁ'
        : 'LÊN CẤP — CHỌN 1 THẺ'
      : voice === 'ultracave'
        ? 'PICK 1 PATCH'
        : 'LEVEL UP — CHOOSE 1 PATCH';
    const header = el('div', 'draft-header');
    header.append(
      el('h2', 'panel-title', undefined, title),
      el('div', 'draft-key-hint', undefined, isVi ? 'Nhấn [1] / [2] / [3] hoặc nhấp chọn' : 'Press [1] / [2] / [3] or click a card'),
    );

    const grid = el('div', 'draft-grid');
    const cards: UpgradeCard[] = ctx.draftCards.slice(0, 3);
    if (cards.length === 0) {
      grid.appendChild(el('div', 'empty-state', undefined, isVi ? 'Không có thẻ nâng cấp.' : 'No draft cards available.'));
      const closeBtn = mkBtn(isVi ? 'TIẾP TỤC' : 'CONTINUE', 'btn-primary', 'btn-resume', () =>
        this.callbacks.onResume(),
      );
      panel.append(header, grid, closeBtn);
      screen.appendChild(panel);
      return screen;
    }

    cards.forEach((card, i) => {
      const btn = mkBtn('', `draft-card rarity-${card.rarity}`, `draft-card-${i}`, () =>
        this.callbacks.onPickDraft((i + 1) as 1 | 2 | 3),
      );
      const topRow = el('div', 'draft-card-top');
      const keycap = el('span', 'draft-keycap', undefined, `[${i + 1}]`);
      const badge = el(
        'span',
        `draft-badge badge-${card.rarity}`,
        undefined,
        card.rarity === 'duo'
          ? 'DUO EVO'
          : card.kind === 'rung'
            ? `RUNG ${card.rungLevel ?? ''}`.trim()
            : card.kind.replace('_', ' ').toUpperCase(),
      );
      topRow.append(keycap, badge);

      const icon = buildIconNode(card.icon, 'draft-icon', '◆');
      const name = el(
        'div',
        'draft-name',
        undefined,
        resolveCopy(card.titleKey, lang, safeHumanize(card.id, `Patch ${i + 1}`), card.id),
      );
      const desc = el(
        'div',
        'draft-desc',
        undefined,
        resolveCopy(card.descKey, lang, isVi ? 'Tối ưu hóa hệ thống.' : 'Sharpens kit efficiency.', card.id, 'desc'),
      );
      const foot = el('div', 'draft-foot');
      const stat = el('span', 'draft-stat', undefined, card.statSummary ?? card.tag ?? '');
      const lvl = el(
        'span',
        'draft-lvl',
        undefined,
        `Lv ${(card.currentLevel ?? 0)} → ${Math.min(card.maxLevel, (card.currentLevel ?? 0) + 1)}`,
      );
      foot.append(stat, lvl);
      btn.append(topRow, icon, name, desc, foot);
      grid.appendChild(btn);
    });

    panel.append(header, grid);
    screen.appendChild(panel);
    return screen;
  }

  // ---------------------------------------------------------------------------
  // Refactor Lab (10-Node Meta-Progression Tree)
  // ---------------------------------------------------------------------------
  private renderLab(ctx: MenuContext, lang: Lang): HTMLElement {
    const isVi = lang === 'vi';
    const screen = el('section', 'menu-overlay menu-modal', 'screen-lab');
    const panel = el('div', 'menu-panel panel-wide');

    const head = this.buildPanelHeader(
      isVi ? 'PHÒNG REFACTOR (10 NÚT)' : 'REFACTOR LAB',
      'title',
      isVi ? 'QUAY LẠI' : 'BACK',
    );
    const commitsBar = el('div', 'lab-commits-bar');
    commitsBar.appendChild(
      el('span', 'lab-commits-val', 'lab-commits', `${isVi ? 'COMMITS' : 'COMMITS'}: ${fmtNum(Math.max(0, ctx.save.commits))}`),
    );
    commitsBar.appendChild(
      el(
        'span',
        'lab-meta-sub',
        undefined,
        `${isVi ? 'Tổng tích lũy' : 'Total earned'}: ${fmtNum(ctx.save.totalCommitsEarned)}`,
      ),
    );

    const grid = el('div', 'lab-grid');
    for (const node of ctx.labNodes as readonly LabNodeDef[]) {
      const level = Math.max(0, ctx.save.labLevels[node.id] ?? 0);
      const isMax = level >= node.maxLevel;
      const reqMet = !node.requires || (ctx.save.labLevels[node.requires] ?? 0) > 0;
      const cost = node.baseCost + level * node.costStep;
      const canAfford = !isMax && reqMet && ctx.save.commits >= cost;

      const btn = mkBtn(
        '',
        `lab-node ${isMax ? 'is-max' : canAfford ? 'is-affordable' : 'is-locked'}`,
        `lab-node-${node.id}`,
        () => {
          // Strict guard: never attempt purchase when unaffordable/locked/maxed
          if (isMax || !reqMet || ctx.save.commits < cost) return;
          this.callbacks.onPurchaseLab(node.id);
        },
      );
      btn.disabled = !canAfford;

      const top = el('div', 'lab-node-top');
      top.append(
        el('span', 'lab-node-name', undefined, resolveCopy(node.nameKey, lang, safeHumanize(node.id, node.id), node.id)),
        el('span', 'lab-node-lvl', undefined, `${level}/${node.maxLevel}`),
      );
      const desc = el(
        'div',
        'lab-node-desc',
        undefined,
        resolveCopy(node.descKey, lang, node.bonusPerLevelLabel || '', node.id, 'desc'),
      );
      const bonus = el('div', 'lab-node-bonus', undefined, node.bonusPerLevelLabel || '');
      const costText = isMax
        ? 'MAX'
        : !reqMet
          ? `${isVi ? 'CẦN' : 'REQ'}: ${safeHumanize(node.requires, '')}`
          : `${cost} COMMITS`;
      const foot = el('div', `lab-node-cost ${canAfford ? 'can-buy' : ''}`, undefined, costText);

      btn.append(top, desc, bonus, foot);
      grid.appendChild(btn);
    }

    panel.append(head, commitsBar, grid);
    screen.appendChild(panel);
    return screen;
  }

  // ---------------------------------------------------------------------------
  // Achievements (15 Lore Achievements)
  // ---------------------------------------------------------------------------
  private renderAchievements(ctx: MenuContext, lang: Lang): HTMLElement {
    const isVi = lang === 'vi';
    const screen = el('section', 'menu-overlay menu-modal', 'screen-achievements');
    const panel = el('div', 'menu-panel panel-wide');

    const unlockedSet = new Set(ctx.save.achievements);
    const head = this.buildPanelHeader(
      `${isVi ? 'THÀNH TỰU' : 'ACHIEVEMENTS'} (${unlockedSet.size}/${ctx.achievements.length})`,
      'title',
      isVi ? 'QUAY LẠI' : 'BACK',
    );

    const grid = el('div', 'achievements-grid');
    for (const ach of ctx.achievements as readonly AchievementDef[]) {
      const unlocked = unlockedSet.has(ach.id);
      const card = el('div', `ach-card ${unlocked ? 'is-unlocked' : 'is-locked'}`, 'achievement-item');
      card.setAttribute('data-achievement-id', ach.id);

      const icon = unlocked
        ? buildIconNode(ach.icon, 'ach-icon', '★')
        : el('div', 'ach-icon', undefined, ach.secret ? '?' : '○');
      const body = el('div', 'ach-body');
      const title = el(
        'div',
        'ach-title',
        undefined,
        resolveCopy(ach.nameKey, lang, safeHumanize(ach.id, ach.id), ach.id),
      );
      const desc = el(
        'div',
        'ach-desc',
        undefined,
        resolveCopy(ach.descKey, lang, ach.secret && !unlocked ? '???' : safeHumanize(ach.id, ''), ach.id, 'desc'),
      );
      const reward = el(
        'span',
        'ach-reward',
        undefined,
        unlocked ? `✓ +${ach.commitReward} Commits` : `+${ach.commitReward} Commits`,
      );
      body.append(title, desc, reward);
      card.append(icon, body);
      grid.appendChild(card);
    }

    panel.append(head, grid);
    screen.appendChild(panel);
    return screen;
  }

  // ---------------------------------------------------------------------------
  // Local Top-10 Leaderboard
  // ---------------------------------------------------------------------------
  private renderLeaderboard(ctx: MenuContext, lang: Lang): HTMLElement {
    const isVi = lang === 'vi';
    const screen = el('section', 'menu-overlay menu-modal', 'screen-leaderboard');
    const panel = el('div', 'menu-panel panel-wide');

    const head = this.buildPanelHeader(
      isVi ? 'BẢNG XẾP HẠNG TOP 10' : 'LOCAL TOP 10 LEADERBOARD',
      'title',
      isVi ? 'QUAY LẠI' : 'BACK',
    );

    const rows = ctx.save.leaderboard.slice(0, MAX_LEADERBOARD_ENTRIES);
    if (rows.length === 0) {
      panel.append(
        head,
        el(
          'div',
          'empty-state',
          undefined,
          isVi
            ? 'Chưa có lượt chạy nào. Hãy bấm CHƠI để ghi tên!'
            : 'No runs recorded yet. Ship a run to claim #1!',
        ),
      );
      screen.appendChild(panel);
      return screen;
    }

    const wrap = el('div', 'table-scroll');
    const table = el('table', 'lb-table');
    const thead = el('thead');
    const hrow = el('tr');
    const headers = isVi
      ? ['#', 'CHẾ ĐỘ', 'SEED', 'ĐỢT', 'ĐIỂM', 'KẾT QUẢ', 'VOICE', 'NGÀY']
      : ['#', 'MODE', 'SEED', 'WAVE', 'SCORE', 'RESULT', 'VOICE', 'DATE'];
    for (const h of headers) hrow.appendChild(el('th', undefined, undefined, h));
    thead.appendChild(hrow);

    const tbody = el('tbody');
    rows.forEach((entry, idx) => {
      const tr = el('tr', entry.victory ? 'is-win' : '', 'leaderboard-row');
      tr.append(
        el('td', 'mono-val', undefined, String(idx + 1)),
        el('td', undefined, undefined, MODE_LABELS[entry.mode]?.[lang] ?? entry.mode),
        el('td', 'mono-val', undefined, `#${entry.seed >>> 0}`),
        el('td', 'mono-val', undefined, String(entry.wave)),
        el('td', 'mono-val lb-score', undefined, fmtNum(entry.score)),
        el('td', entry.victory ? 'tag-pass' : 'tag-fail', undefined, entry.victory ? 'WIN' : 'ROT'),
        el('td', undefined, undefined, `/${entry.voiceMode}`),
        el('td', 'mono-val', undefined, (entry.playedAtUtc || '').slice(0, 10)),
      );
      tbody.appendChild(tr);
    });
    table.append(thead, tbody);
    wrap.appendChild(table);

    panel.append(head, wrap);
    screen.appendChild(panel);
    return screen;
  }

  // ---------------------------------------------------------------------------
  // Replay Export / Import / Deterministic FNV-1a Verify
  // ---------------------------------------------------------------------------
  private renderReplay(ctx: MenuContext, lang: Lang): HTMLElement {
    const isVi = lang === 'vi';
    const screen = el('section', 'menu-overlay menu-modal', 'screen-replay');
    const panel = el('div', 'menu-panel panel-wide');

    const head = this.buildPanelHeader(
      isVi ? 'REPLAY & XÁC MINH FNV-1A' : 'REPLAY EXPORT / VERIFY',
      'title',
      isVi ? 'QUAY LẠI' : 'BACK',
    );

    if (!this.replayDraft && ctx.lastReplayJson) {
      this.replayDraft = ctx.lastReplayJson;
    }

    const toolbar = el('div', 'replay-toolbar');
    const textarea = el('textarea', 'replay-textarea', 'replay-textarea') as HTMLTextAreaElement;
    textarea.rows = 9;
    textarea.spellcheck = false;
    textarea.placeholder = isVi ? 'Dán JSON replay RLE tại đây...' : 'Paste RLE replay JSON here...';
    textarea.value = this.replayDraft;
    textarea.addEventListener('input', () => {
      this.replayDraft = textarea.value;
    });

    const status = el(
      'div',
      `replay-status kind-${this.replayStatusKind}`,
      'replay-status',
      this.replayStatusText || (isVi ? 'Chờ dữ liệu replay...' : 'Awaiting replay JSON...'),
    );
    status.setAttribute('role', 'status');

    const setStatus = (kind: 'idle' | 'valid' | 'invalid', msg: string): void => {
      this.replayStatusKind = kind;
      this.replayStatusText = msg;
      status.className = `replay-status kind-${kind}`;
      status.textContent = msg;
    };

    const exportBtn = mkBtn(
      isVi ? 'XUẤT REPLAY' : 'EXPORT REPLAY',
      'btn-secondary',
      'replay-export-btn',
      () => {
        const json = this.callbacks.onExportReplay();
        if (!json || json.trim().length === 0) {
          setStatus('invalid', isVi ? 'INVALID — Chưa có replay nào để xuất.' : 'INVALID — No replay recorded yet.');
          return;
        }
        this.replayDraft = json;
        textarea.value = json;
        setStatus('idle', isVi ? 'Đã xuất JSON replay. Nhấn VERIFY để kiểm tra.' : 'Exported replay JSON. Click VERIFY to check hash.');
      },
    );

    const importBtn = mkBtn(
      isVi ? 'NHẬP & KIỂM TRA JSON' : 'IMPORT JSON',
      'btn-secondary',
      'replay-import-btn',
      () => {
        const parsed = importReplayJson(textarea.value);
        if (!parsed.ok) {
          setStatus('invalid', `INVALID — ${parsed.error}`);
          return;
        }
        setStatus(
          'idle',
          `PARSED — seed #${parsed.replay.seed} · tick ${parsed.replay.finalTick} · hash ${parsed.replay.finalHash}. Click VERIFY.`,
        );
      },
    );

    const verifyBtn = mkBtn(
      isVi ? 'XÁC MINH HASH' : 'VERIFY REPLAY',
      'btn-primary',
      'replay-verify-btn',
      () => {
        const schemaCheck = importReplayJson(textarea.value);
        if (!schemaCheck.ok) {
          setStatus('invalid', `INVALID — ${schemaCheck.error}`);
          return;
        }
        const res = this.callbacks.onImportReplayVerify(textarea.value);
        if (res.ok && res.valid) {
          setStatus('valid', `VALID — ${res.message}${res.hash ? ` [${res.hash}]` : ''}`);
        } else {
          setStatus('invalid', `INVALID — ${res.message}`);
        }
      },
    );

    toolbar.append(exportBtn, importBtn, verifyBtn);
    panel.append(head, toolbar, textarea, status);
    screen.appendChild(panel);
    return screen;
  }

  // ---------------------------------------------------------------------------
  // Settings (EN/VI, 4 Voice Modes, Accessibility & Audio Sliders)
  // ---------------------------------------------------------------------------
  private renderSettings(ctx: MenuContext, lang: Lang, voice: VoiceMode): HTMLElement {
    const isVi = lang === 'vi';
    const screen = el('section', 'menu-overlay menu-modal', 'screen-settings');
    const panel = el('div', 'menu-panel panel-wide');

    const head = this.buildPanelHeader(
      isVi ? 'CÀI ĐẶT & TRỢ NĂNG' : 'SETTINGS & ACCESSIBILITY',
      ctx.canResume ? 'paused' : 'title',
      isVi ? 'QUAY LẠI' : 'BACK',
    );

    const grid = el('div', 'settings-grid');

    // Language row
    const langGroup = el('div', 'settings-group');
    langGroup.appendChild(el('div', 'settings-label', undefined, isVi ? 'Ngôn ngữ (Language)' : 'Language'));
    const langRow = el('div', 'pill-row');
    const enBtn = mkBtn('English (EN)', `pill-btn ${lang === 'en' ? 'is-active' : ''}`, 'lang-en', () =>
      this.callbacks.onUpdateSettings({ lang: 'en' }),
    );
    const viBtn = mkBtn('Tiếng Việt (VI)', `pill-btn ${lang === 'vi' ? 'is-active' : ''}`, 'lang-vi', () =>
      this.callbacks.onUpdateSettings({ lang: 'vi' }),
    );
    this.settingsLangBtns = { en: enBtn, vi: viBtn };
    langRow.append(enBtn, viBtn);
    langGroup.appendChild(langRow);

    // Voice mode row
    const voiceGroup = el('div', 'settings-group');
    voiceGroup.appendChild(el('div', 'settings-label', undefined, isVi ? 'Giọng điệu (Voice Mode)' : 'Voice Mode'));
    const voiceRow = el('div', 'pill-row');
    this.settingsVoiceBtns = {};
    for (const v of ['normal', 'caveman', 'ultracave', 'megacave'] as VoiceMode[]) {
      const btn = mkBtn(
        `/${v}`,
        `pill-btn ${voice === v ? 'is-active' : ''}`,
        `voice-${v}`,
        () => this.callbacks.onUpdateSettings({ voiceMode: v }),
      );
      btn.setAttribute('aria-pressed', voice === v ? 'true' : 'false');
      this.settingsVoiceBtns[v] = btn;
      voiceRow.appendChild(btn);
    }
    this.settingsVoicePreviewEl = el('div', 'voice-preview', undefined, VOICE_TAGLINES[lang][voice]);
    voiceGroup.append(voiceRow, this.settingsVoicePreviewEl);

    // Toggles
    const togglesGroup = el('div', 'settings-group settings-toggles');
    const mkToggle = (
      id: string,
      label: string,
      checked: boolean,
      onToggle: (next: boolean) => void,
    ): HTMLDivElement => {
      const row = el('div', 'toggle-row');
      row.appendChild(el('span', 'toggle-label', undefined, label));
      const btn = mkBtn(
        checked ? 'ON' : 'OFF',
        `switch-btn ${checked ? 'is-on' : ''}`,
        id,
        () => {
          const cur = btn.getAttribute('aria-checked') === 'true';
          onToggle(!cur);
        },
      );
      btn.setAttribute('role', 'switch');
      btn.setAttribute('aria-checked', checked ? 'true' : 'false');
      this.settingsSwitchBtns[id] = btn;
      row.appendChild(btn);
      return row;
    };

    togglesGroup.append(
      mkToggle('toggle-reduced-fx', isVi ? 'Giảm hiệu ứng (Reduced FX)' : 'Reduced FX', ctx.settings.render.reducedFx, (next) =>
        this.callbacks.onUpdateSettings({ render: { reducedFx: next } }),
      ),
      mkToggle('toggle-colorblind', isVi ? 'Màu tương phản cao (Colorblind)' : 'Colorblind High-Contrast', ctx.settings.render.colorblindMode, (next) =>
        this.callbacks.onUpdateSettings({ render: { colorblindMode: next } }),
      ),
      mkToggle('toggle-slow-mo', isVi ? 'Làm chậm 0.85× (Slow-Mo)' : 'Slow-Mo Assist (0.85×)', ctx.settings.input.slowMoAssist, (next) =>
        this.callbacks.onUpdateSettings({ input: { slowMoAssist: next } }),
      ),
      mkToggle('toggle-auto-fire', isVi ? 'Tự động bắn (Auto-Fire)' : 'Auto-Fire', ctx.settings.input.autoFire, (next) =>
        this.callbacks.onUpdateSettings({ input: { autoFire: next } }),
      ),
      mkToggle('toggle-mute', isVi ? 'Tắt toàn bộ âm (Mute)' : 'Master Mute', ctx.settings.audio.muted, (next) =>
        this.callbacks.onUpdateSettings({ audio: { muted: next } }),
      ),
    );

    // Sliders
    const audioGroup = el('div', 'settings-group');
    const mkSlider = (
      id: string,
      label: string,
      value01: number,
      onChange: (v: number) => void,
    ): { row: HTMLDivElement; input: HTMLInputElement; pct: HTMLSpanElement } => {
      const row = el('div', 'slider-row');
      const headRow = el('div', 'slider-head');
      headRow.appendChild(el('span', 'toggle-label', undefined, label));
      const pct = el('span', 'mono-val', undefined, `${Math.round(value01 * 100)}%`);
      headRow.appendChild(pct);
      const input = el('input', 'terminal-slider', id) as HTMLInputElement;
      input.type = 'range';
      input.min = '0';
      input.max = '100';
      input.step = '1';
      input.value = String(Math.round(value01 * 100));
      input.addEventListener('input', () => {
        const val = Math.max(0, Math.min(100, Number(input.value) || 0));
        pct.textContent = `${val}%`;
        onChange(val / 100);
      });
      row.append(headRow, input);
      return { row, input, pct };
    };

    const sfx = mkSlider('slider-sfx', isVi ? 'Âm lượng SFX' : 'SFX Volume', ctx.settings.audio.sfxVolume, (v) =>
      this.callbacks.onUpdateSettings({ audio: { sfxVolume: v } }),
    );
    const music = mkSlider('slider-music', isVi ? 'Âm lượng Nhạc' : 'Music Volume', ctx.settings.audio.musicVolume, (v) =>
      this.callbacks.onUpdateSettings({ audio: { musicVolume: v } }),
    );
    this.settingsSfxInput = sfx.input;
    this.settingsSfxPctEl = sfx.pct;
    this.settingsMusicInput = music.input;
    this.settingsMusicPctEl = music.pct;
    audioGroup.append(sfx.row, music.row);

    // Double-click safe reset save (never uses blocking window.confirm)
    const dangerRow = el('div', 'danger-row');
    const resetBtn = mkBtn(
      isVi ? 'ĐẶT LẠI DỮ LIỆU LƯU' : 'RESET SAVE DATA',
      'btn-danger',
      'btn-reset-save',
      () => {
        if (!this.resetArmed) {
          this.resetArmed = true;
          resetBtn.textContent = isVi ? 'NHẤN LẠI ĐỂ XÁC NHẬN' : 'CLICK AGAIN TO CONFIRM';
          return;
        }
        this.resetArmed = false;
        this.callbacks.onResetSave();
      },
    );
    dangerRow.appendChild(resetBtn);

    grid.append(langGroup, voiceGroup, togglesGroup, audioGroup);
    panel.append(head, grid, dangerRow);
    screen.appendChild(panel);
    return screen;
  }

  private patchSettingsInPlace(ctx: MenuContext): void {
    const lang = ctx.settings.lang;
    const voice = ctx.settings.voiceMode;

    if (this.settingsLangBtns.en && this.settingsLangBtns.vi) {
      this.settingsLangBtns.en.className = `pill-btn ${lang === 'en' ? 'is-active' : ''}`;
      this.settingsLangBtns.en.setAttribute('aria-pressed', lang === 'en' ? 'true' : 'false');
      this.settingsLangBtns.vi.className = `pill-btn ${lang === 'vi' ? 'is-active' : ''}`;
      this.settingsLangBtns.vi.setAttribute('aria-pressed', lang === 'vi' ? 'true' : 'false');
    }

    for (const v of ['normal', 'caveman', 'ultracave', 'megacave'] as VoiceMode[]) {
      const btn = this.settingsVoiceBtns[v];
      if (!btn) continue;
      btn.className = `pill-btn ${voice === v ? 'is-active' : ''}`;
      btn.setAttribute('aria-pressed', voice === v ? 'true' : 'false');
    }

    if (this.settingsVoicePreviewEl) {
      this.settingsVoicePreviewEl.textContent = VOICE_TAGLINES[lang][voice];
    }

    const switches: Array<[string, boolean]> = [
      ['toggle-reduced-fx', ctx.settings.render.reducedFx],
      ['toggle-colorblind', ctx.settings.render.colorblindMode],
      ['toggle-slow-mo', ctx.settings.input.slowMoAssist],
      ['toggle-auto-fire', ctx.settings.input.autoFire],
      ['toggle-mute', ctx.settings.audio.muted],
    ];
    for (const [id, checked] of switches) {
      const b = this.settingsSwitchBtns[id];
      if (!b) continue;
      b.textContent = checked ? 'ON' : 'OFF';
      b.className = `switch-btn ${checked ? 'is-on' : ''}`;
      b.setAttribute('aria-checked', checked ? 'true' : 'false');
    }

    if (this.settingsSfxInput && document.activeElement !== this.settingsSfxInput) {
      const v = Math.round(ctx.settings.audio.sfxVolume * 100);
      this.settingsSfxInput.value = String(v);
      if (this.settingsSfxPctEl) this.settingsSfxPctEl.textContent = `${v}%`;
    }
    if (this.settingsMusicInput && document.activeElement !== this.settingsMusicInput) {
      const v = Math.round(ctx.settings.audio.musicVolume * 100);
      this.settingsMusicInput.value = String(v);
      if (this.settingsMusicPctEl) this.settingsMusicPctEl.textContent = `${v}%`;
    }
  }

  // ---------------------------------------------------------------------------
  // Pause Overlay
  // ---------------------------------------------------------------------------
  private renderPause(ctx: MenuContext, lang: Lang, voice: VoiceMode): HTMLElement {
    const isVi = lang === 'vi';
    const screen = el('section', 'menu-overlay menu-modal', 'screen-pause');
    const panel = el('div', 'menu-panel panel-narrow');

    const title = isVi
      ? voice === 'ultracave'
        ? 'DỪNG'
        : 'TẠM DỪNG'
      : voice === 'ultracave'
        ? 'PAUSE'
        : 'PAUSED';
    panel.appendChild(el('h2', 'panel-title', undefined, title));

    if (ctx.snapshot) {
      const s = ctx.snapshot;
      const stats = el(
        'div',
        'pause-stats mono-val',
        undefined,
        `${isVi ? 'Đợt' : 'Wave'} ${s.wave}/${s.maxWaves} · ${isVi ? 'Điểm' : 'Score'} ${fmtNum(s.score)} · ${s.activeHeroId.toUpperCase()}`,
      );
      panel.appendChild(stats);
    }

    const actions = el('div', 'stack-actions');
    actions.append(
      mkBtn(isVi ? '▶ TIẾP TỤC' : '▶ RESUME', 'btn-primary', 'btn-resume', () => this.callbacks.onResume()),
      mkBtn(isVi ? '↻ CHƠI LẠI' : '↻ RESTART', 'btn-secondary', 'btn-restart', () => this.callbacks.onRestart()),
      mkBtn(isVi ? '⚙ CÀI ĐẶT' : '⚙ SETTINGS', 'btn-secondary', 'btn-settings', () =>
        this.callbacks.onOpenScreen('settings'),
      ),
      mkBtn(isVi ? '⌂ VỀ MÀN HÌNH CHÍNH' : '⌂ QUIT TO TITLE', 'btn-secondary', 'btn-quit-title', () =>
        this.callbacks.onReturnTitle(),
      ),
    );
    panel.appendChild(actions);
    screen.appendChild(panel);
    return screen;
  }

  // ---------------------------------------------------------------------------
  // Summary Screen w/ Literal /ponytail-gain ASCII Bar Scoreboard
  // ---------------------------------------------------------------------------
  private renderSummary(ctx: MenuContext, lang: Lang, voice: VoiceMode): HTMLElement {
    const isVi = lang === 'vi';
    const screen = el('section', 'menu-overlay menu-modal', 'screen-summary');
    const panel = el('div', 'menu-panel panel-wide summary-panel');

    const summary = ctx.summary;
    const victory = Boolean(summary?.victory);
    const header = el(
      'h2',
      `summary-title ${victory ? 'is-victory' : 'is-gameover'}`,
      undefined,
      victory
        ? isVi
          ? 'SHIP THÀNH CÔNG! — PROD XANH'
          : 'SHIPPED! — ALL TESTS PASS'
        : isVi
          ? '3 GIỜ SÁNG — PROD ĐÃ MỤC'
          : '3 AM PAGER — PROD ROTTED',
    );
    panel.appendChild(header);

    const kpiRow = el('div', 'summary-kpis');
    const scoreBox = el('div', 'kpi-box');
    scoreBox.append(
      el('div', 'kpi-lbl', undefined, isVi ? 'ĐIỂM SỐ' : 'SCORE'),
      el('div', 'kpi-val mono-val', 'summary-score', fmtNum(summary?.score ?? 0)),
    );
    const commitsBox = el('div', 'kpi-box');
    commitsBox.append(
      el('div', 'kpi-lbl', undefined, isVi ? 'COMMITS NHẬN' : 'COMMITS'),
      el('div', 'kpi-val mono-val kpi-amber', 'summary-commits', `+${fmtNum(summary?.commitsEarned ?? 0)}`),
    );
    const waveBox = el('div', 'kpi-box');
    waveBox.append(
      el('div', 'kpi-lbl', undefined, isVi ? 'ĐỢT / HẠNG' : 'WAVE / RANK'),
      el('div', 'kpi-val mono-val', undefined, `W${summary?.wave ?? 0} · ${summary?.comboRank ?? 'D'}`),
    );
    kpiRow.append(scoreBox, commitsBox, waveBox);
    panel.appendChild(kpiRow);

    if (summary) {
      const pre = el(
        'pre',
        'ascii-gain-pre',
        'summary-ascii-gain',
        formatAsciiGainReport(summary, lang, voice),
      );
      panel.appendChild(pre);

      if (summary.achievementsUnlocked.length > 0) {
        const achById = new Map<string, AchievementDef>();
        for (const def of ctx.achievements) achById.set(def.id, def);
        const achRow = el('div', 'summary-achs');
        for (const id of summary.achievementsUnlocked) {
          const def = achById.get(id);
          const label = def
            ? resolveCopy(def.nameKey, lang, safeHumanize(id, id), id, 'title')
            : resolveCopy(undefined, lang, safeHumanize(id, id), id, 'title');
          achRow.appendChild(el('span', 'ach-chip', undefined, `★ ${label}`));
        }
        panel.appendChild(achRow);
      }
    } else {
      panel.appendChild(el('pre', 'ascii-gain-pre', 'summary-ascii-gain', '/ponytail-gain  ──  NO RUN DATA'));
    }

    const actions = el('div', 'summary-actions');
    actions.append(
      mkBtn(isVi ? 'PHÒNG REFACTOR' : 'REFACTOR LAB', 'btn-primary', 'summary-btn-lab', () =>
        this.callbacks.onOpenScreen('lab'),
      ),
      mkBtn(isVi ? '↻ CHƠI LẠI' : '↻ PLAY AGAIN', 'btn-secondary', 'btn-restart', () => this.callbacks.onRestart()),
      mkBtn(isVi ? '⌂ MÀN HÌNH CHÍNH' : '⌂ TITLE', 'btn-secondary', 'btn-quit-title', () =>
        this.callbacks.onReturnTitle(),
      ),
    );
    panel.appendChild(actions);
    screen.appendChild(panel);
    return screen;
  }

  private buildPanelHeader(title: string, backTarget: UiScreen, backLabel: string): HTMLDivElement {
    const head = el('div', 'panel-header');
    head.appendChild(el('h2', 'panel-title', undefined, title));
    head.appendChild(
      mkBtn(`← ${backLabel}`, 'btn-back-pill', 'btn-back', () => this.callbacks.onOpenScreen(backTarget)),
    );
    return head;
  }
}
