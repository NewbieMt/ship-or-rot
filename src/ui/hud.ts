/**
 * Zero-dependency DOM-diffed HUD Controller for SHIP OR ROT: Ponytail x Caveman.
 *
 * Mounts once inside `root` and updates only changed text, attributes, classes,
 * and inline bar widths. Uses textContent exclusively (zero innerHTML interpolation).
 * Provides all required `data-testid` hooks from TEST_INFRA.md §2.4.
 */

import type {
  BossKind,
  CavecrewKind,
  CoreModuleKind,
  GameMode,
  HeroId,
  HudCallbacks,
  HudSnapshot,
  Lang,
  VoiceMode,
} from '../core/types';

const LADDER_RUNG_META: ReadonlyArray<{ rung: 1 | 2 | 3 | 4 | 5 | 6; en: string; vi: string }> = [
  { rung: 6, en: '<20% EXEC', vi: '<20% CHÉM' },
  { rung: 5, en: 'GOLD 1L', vi: 'VÀNG 1D' },
  { rung: 4, en: 'DEP SHLD', vi: 'KHIÊN DEP' },
  { rung: 3, en: 'STDLIB', vi: 'STDLIB' },
  { rung: 2, en: 'REUSE', vi: 'TÁI DÙNG' },
  { rung: 1, en: 'ERASE', vi: 'XÓA' },
];

const SOCKET_LABELS: Record<CoreModuleKind, string> = {
  test_summary: 'LINT',
  wait_for: 'WAIT',
  json_peek: 'GC',
  first_error: 'CI/CD',
};

const DRONE_LABELS: Record<CavecrewKind, string> = {
  investigator: 'INV',
  builder: 'BLD',
  reviewer: 'REV',
};

const HERO_LABELS: Record<HeroId, string> = {
  ponytail: 'PONYTAIL',
  caveman: 'CAVEMAN',
  megacave: 'MEGACAVE',
};

const BOSS_NAMES: Record<BossKind, { en: string; vi: string }> = {
  bloat_hydra: { en: 'BLOAT HYDRA', vi: 'MÃNG XÀ PHÌNH TO' },
  calendar_335: { en: '335-LINE CALENDAR', vi: 'LỊCH 335 DÒNG' },
  spaghetti_leviathan: { en: 'SPAGHETTI LEVIATHAN', vi: 'THỦY QUÁI SPAGHETTI' },
  infinite_loop_singularity: { en: 'INFINITE-LOOP SINGULARITY', vi: 'KỲ DỊ VÒNG LẶP VÔ HẠN' },
};

const MODE_SHORT: Record<GameMode, string> = {
  standard: '/ponytail full',
  quota_burn: '/quota-burn',
  ponytail_ultra: '/ponytail ultra',
  ultracave_blitz: '/ultracave',
  boss_rush: '/audit',
  endless: '/sprint-404',
  daily: '/daily',
  custom: '/custom',
  attract: '/attract',
};

function fmtNum(n: number): string {
  const safe = Number.isFinite(n) ? Math.floor(n) : 0;
  return safe.toLocaleString('en-US');
}

function pctStr(value: number, max: number): string {
  if (!Number.isFinite(value) || !Number.isFinite(max) || max <= 0) return '0%';
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  return `${pct.toFixed(1)}%`;
}

function makeEl<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  testId?: string,
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (testId) el.setAttribute('data-testid', testId);
  return el;
}

export class HudController {
  private readonly root: HTMLElement;
  private readonly callbacks: HudCallbacks;
  private readonly hudRoot: HTMLDivElement;

  private readonly cache = new Map<string, string>();
  private fakeVictoryOverride = false;
  private lastLang: Lang = 'en';
  private lastVoice: VoiceMode = 'caveman';
  private isMuted = false;
  private toastText = '';
  private toastUpdatesLeft = 0;

  // Ponytail Band refs
  private readonly bandModeEl: HTMLSpanElement;
  private readonly bandQuotaTextEl: HTMLSpanElement;
  private readonly bandQuotaFillEl: HTMLDivElement;
  private readonly bandReuseEl: HTMLSpanElement;
  private readonly bandTestsEl: HTMLSpanElement;
  private readonly bandLinesEl: HTMLSpanElement;
  private readonly bandFpsEl: HTMLSpanElement;
  private readonly bandBackendEl: HTMLSpanElement;
  private readonly btnMuteEl: HTMLButtonElement;
  private readonly btnPauseEl: HTMLButtonElement;

  // Core & Wave top cluster
  private readonly waveEl: HTMLDivElement;
  private readonly waveSubEl: HTMLDivElement;
  private readonly scoreEl: HTMLDivElement;
  private readonly comboRankEl: HTMLSpanElement;
  private readonly comboCountEl: HTMLSpanElement;
  private readonly comboFillEl: HTMLDivElement;
  private readonly cacheBadgeEl: HTMLSpanElement;

  // Boss Bar
  private readonly bossBarEl: HTMLDivElement;
  private readonly bossNameEl: HTMLSpanElement;
  private readonly bossHintEl: HTMLSpanElement;
  private readonly bossHpTextEl: HTMLSpanElement;
  private readonly bossHpFillEl: HTMLDivElement;
  private readonly bossShieldFillEl: HTMLDivElement;
  private readonly bossPhasePips: HTMLSpanElement[] = [];

  // 6-Rung Ladder Sidebar
  private readonly ladderEl: HTMLElement;
  private readonly ladderTitleEl: HTMLDivElement;
  private readonly rungEls: Array<{ rung: number; row: HTMLDivElement; label: HTMLSpanElement }> = [];

  // Bottom Hero / Core / Ult / Debt / Rock cluster
  private readonly activeHeroEl: HTMLButtonElement;
  private readonly heroNameEl: HTMLSpanElement;
  private readonly heroRoleEl: HTMLSpanElement;
  private readonly heroHpTextEl: HTMLSpanElement;
  private readonly heroHpFillEl: HTMLDivElement;
  private readonly heroEnergyFillEl: HTMLDivElement;
  private readonly benchedPillEl: HTMLDivElement;
  private readonly benchNameEl: HTMLSpanElement;
  private readonly benchHpEl: HTMLSpanElement;
  private readonly hpReadoutEl: HTMLDivElement;

  private readonly coreHpBoxEl: HTMLDivElement;
  private readonly coreTitleEl: HTMLSpanElement;
  private readonly coreHpTextEl: HTMLSpanElement;
  private readonly coreHpFillEl: HTMLDivElement;
  private readonly coreUptimeEl: HTMLSpanElement;
  private readonly socketEls: HTMLSpanElement[] = [];
  private readonly dronesTextEl: HTMLSpanElement;
  private readonly pagerBadgeEl: HTMLSpanElement;

  private readonly ultBtnEl: HTMLButtonElement;
  private readonly ultLabelEl: HTMLSpanElement;
  private readonly ultPctEl: HTMLSpanElement;
  private readonly ultFillEl: HTMLDivElement;

  private readonly debtBarEl: HTMLDivElement;
  private readonly debtTextEl: HTMLSpanElement;

  private readonly dancingRockEl: HTMLDivElement;
  private readonly rockEyesEl: HTMLSpanElement;

  private readonly barkBoxEl: HTMLDivElement;
  private readonly barkSpeakerEl: HTMLSpanElement;
  private readonly barkTextEl: HTMLSpanElement;

  private readonly toastEl: HTMLDivElement;

  private readonly fakeVictoryEl: HTMLDivElement;
  private readonly fakeVictoryTitleEl: HTMLDivElement;
  private readonly fakeVictorySubEl: HTMLDivElement;

  // Touch Controls
  private readonly touchRootEl: HTMLDivElement;
  private readonly moveStickEl: HTMLDivElement;
  private readonly moveKnobEl: HTMLDivElement;
  private readonly aimStickEl: HTMLDivElement;
  private readonly aimKnobEl: HTMLDivElement;
  private readonly touchListeners: Array<() => void> = [];

  constructor(root: HTMLElement, callbacks: HudCallbacks) {
    this.root = root;
    this.callbacks = callbacks;

    this.hudRoot = makeEl('div', 'hud-root', 'hud-root');

    // ---------------- Top Ponytail Band ----------------
    const band = makeEl('header', 'ponytail-band', 'ponytail-band');
    const bandLeft = makeEl('div', 'band-group');
    this.bandModeEl = makeEl('span', 'band-chip band-mode');
    const quotaWrap = makeEl('div', 'band-quota');
    this.bandQuotaTextEl = makeEl('span', 'band-mono');
    const quotaTrack = makeEl('div', 'band-quota-track');
    this.bandQuotaFillEl = makeEl('div', 'band-quota-fill');
    quotaTrack.appendChild(this.bandQuotaFillEl);
    quotaWrap.append(this.bandQuotaTextEl, quotaTrack);
    this.bandReuseEl = makeEl('span', 'band-chip band-reuse');
    this.bandTestsEl = makeEl('span', 'band-chip band-tests is-pass');
    this.bandLinesEl = makeEl('span', 'band-chip band-lines');
    bandLeft.append(this.bandModeEl, quotaWrap, this.bandReuseEl, this.bandTestsEl, this.bandLinesEl);

    const bandRight = makeEl('div', 'band-group band-right');
    this.bandFpsEl = makeEl('span', 'band-chip band-mono band-fps', 'hud-fps');
    this.bandBackendEl = makeEl('span', 'band-chip band-backend', 'hud-backend');
    this.btnMuteEl = makeEl('button', 'band-btn', 'btn-mute');
    this.btnMuteEl.type = 'button';
    this.btnMuteEl.setAttribute('aria-label', 'Toggle mute');
    this.btnMuteEl.textContent = 'SFX ON';
    this.btnMuteEl.addEventListener('click', () => this.callbacks.onToggleMute());

    this.btnPauseEl = makeEl('button', 'band-btn', 'btn-pause');
    this.btnPauseEl.type = 'button';
    this.btnPauseEl.setAttribute('aria-label', 'Pause game');
    this.btnPauseEl.textContent = 'PAUSE';
    this.btnPauseEl.addEventListener('click', () => this.callbacks.onPause());

    bandRight.append(this.bandFpsEl, this.bandBackendEl, this.btnMuteEl, this.btnPauseEl);
    band.append(bandLeft, bandRight);

    // ---------------- Sub-Top Row: Wave / Score / Combo ----------------
    const topMeta = makeEl('div', 'hud-top-meta');

    const waveCard = makeEl('div', 'hud-mini-panel');
    this.waveEl = makeEl('div', 'hud-wave-title', 'hud-wave');
    this.waveSubEl = makeEl('div', 'hud-wave-sub');
    waveCard.append(this.waveEl, this.waveSubEl);

    const scoreCard = makeEl('div', 'hud-mini-panel hud-score-panel');
    this.scoreEl = makeEl('div', 'hud-score-num', 'hud-score');
    scoreCard.appendChild(this.scoreEl);

    const comboCard = makeEl('div', 'hud-mini-panel hud-combo-panel', 'hud-combo');
    const comboTop = makeEl('div', 'hud-combo-top');
    this.comboRankEl = makeEl('span', 'combo-rank');
    this.comboCountEl = makeEl('span', 'combo-count');
    this.cacheBadgeEl = makeEl('span', 'cache-badge');
    comboTop.append(this.comboRankEl, this.comboCountEl, this.cacheBadgeEl);
    const comboTrack = makeEl('div', 'meter-track meter-thin');
    this.comboFillEl = makeEl('div', 'meter-fill meter-amber');
    comboTrack.appendChild(this.comboFillEl);
    comboCard.append(comboTop, comboTrack);

    topMeta.append(waveCard, scoreCard, comboCard);

    // ---------------- Multi-Phase Boss Bar ----------------
    this.bossBarEl = makeEl('div', 'hud-boss-bar hidden', 'hud-boss-bar');
    const bossHead = makeEl('div', 'boss-head');
    this.bossNameEl = makeEl('span', 'boss-name');
    this.bossHintEl = makeEl('span', 'boss-hint');
    const bossRight = makeEl('div', 'boss-right');
    const pipsWrap = makeEl('div', 'boss-pips');
    for (let i = 1; i <= 3; i++) {
      const pip = makeEl('span', 'boss-pip');
      pip.textContent = i === 1 ? 'I' : i === 2 ? 'II' : 'III';
      pipsWrap.appendChild(pip);
      this.bossPhasePips.push(pip);
    }
    this.bossHpTextEl = makeEl('span', 'boss-hp-text');
    bossRight.append(pipsWrap, this.bossHpTextEl);
    bossHead.append(this.bossNameEl, this.bossHintEl, bossRight);

    const bossTrack = makeEl('div', 'boss-track');
    this.bossHpFillEl = makeEl('div', 'boss-hp-fill');
    this.bossShieldFillEl = makeEl('div', 'boss-shield-fill');
    bossTrack.append(this.bossHpFillEl, this.bossShieldFillEl);
    this.bossBarEl.append(bossHead, bossTrack);

    // ---------------- Left 6-Rung Ladder Sidebar ----------------
    this.ladderEl = makeEl('aside', 'hud-ladder', 'hud-ladder');
    this.ladderTitleEl = makeEl('div', 'ladder-title');
    this.ladderTitleEl.textContent = '6-RUNG';
    this.ladderEl.appendChild(this.ladderTitleEl);
    for (const def of LADDER_RUNG_META) {
      const row = makeEl('div', 'ladder-rung');
      const idx = makeEl('span', 'ladder-num');
      idx.textContent = `R${def.rung}`;
      const label = makeEl('span', 'ladder-lbl');
      label.textContent = def.en;
      row.append(idx, label);
      this.ladderEl.appendChild(row);
      this.rungEls.push({ rung: def.rung, row, label });
    }

    // ---------------- Bark Speech Bubble ----------------
    this.barkBoxEl = makeEl('div', 'hud-bark hidden', 'hud-bark');
    this.barkSpeakerEl = makeEl('span', 'bark-speaker');
    this.barkTextEl = makeEl('span', 'bark-text');
    this.barkBoxEl.append(this.barkSpeakerEl, this.barkTextEl);

    // ---------------- Bottom Action & Status Dock ----------------
    const bottomDock = makeEl('div', 'hud-bottom-dock');

    // Hero + Swap Card + Dancing Rock
    const heroCluster = makeEl('div', 'hud-hero-cluster');

    this.dancingRockEl = makeEl('div', 'hud-dancing-rock', 'hud-dancing-rock');
    this.dancingRockEl.setAttribute('aria-hidden', 'true');
    const rockBody = makeEl('div', 'rock-body');
    const rockBand = makeEl('div', 'rock-headband');
    this.rockEyesEl = makeEl('span', 'rock-eyes');
    this.rockEyesEl.textContent = '• ‿ •';
    rockBody.append(rockBand, this.rockEyesEl);
    const rockShadow = makeEl('div', 'rock-shadow');
    this.dancingRockEl.append(rockBody, rockShadow);

    this.activeHeroEl = makeEl('button', 'hud-hero-card', 'hud-active-hero');
    this.activeHeroEl.type = 'button';
    this.activeHeroEl.setAttribute('aria-label', 'Swap hero');
    this.activeHeroEl.addEventListener('click', () => this.callbacks.onTriggerSwap());

    const heroHeader = makeEl('div', 'hero-header');
    this.heroNameEl = makeEl('span', 'hero-name');
    this.heroRoleEl = makeEl('span', 'hero-role');
    heroHeader.append(this.heroNameEl, this.heroRoleEl);

    const hpLine = makeEl('div', 'hero-hp-line');
    this.hpReadoutEl = makeEl('div', 'hero-hp-readout', 'hud-hp');
    this.heroHpTextEl = makeEl('span', 'mono-val');
    this.hpReadoutEl.appendChild(this.heroHpTextEl);
    hpLine.appendChild(this.hpReadoutEl);

    const hpTrack = makeEl('div', 'meter-track');
    this.heroHpFillEl = makeEl('div', 'meter-fill meter-emerald');
    hpTrack.appendChild(this.heroHpFillEl);

    const energyTrack = makeEl('div', 'meter-track meter-thin');
    this.heroEnergyFillEl = makeEl('div', 'meter-fill meter-cyan');
    energyTrack.appendChild(this.heroEnergyFillEl);

    this.benchedPillEl = makeEl('div', 'hero-benched-pill');
    this.benchNameEl = makeEl('span', 'bench-name');
    this.benchHpEl = makeEl('span', 'bench-hp');
    this.benchedPillEl.append(this.benchNameEl, this.benchHpEl);

    this.activeHeroEl.append(heroHeader, hpLine, hpTrack, energyTrack, this.benchedPillEl);
    heroCluster.append(this.dancingRockEl, this.activeHeroEl);

    // Center: Core HP + Sockets + Drones + Debt Bar
    const coreCluster = makeEl('div', 'hud-core-cluster');
    this.coreHpBoxEl = makeEl('div', 'hud-core-card', 'hud-core-hp');
    const coreHeader = makeEl('div', 'core-header');
    this.coreTitleEl = makeEl('span', 'core-title');
    this.coreTitleEl.textContent = 'PROD CORE';
    this.pagerBadgeEl = makeEl('span', 'pager-badge hidden');
    this.pagerBadgeEl.textContent = '3 AM PAGER';
    this.coreUptimeEl = makeEl('span', 'core-uptime');
    coreHeader.append(this.coreTitleEl, this.pagerBadgeEl, this.coreUptimeEl);

    this.coreHpTextEl = makeEl('span', 'core-hp-text mono-val');
    const coreTrack = makeEl('div', 'meter-track');
    this.coreHpFillEl = makeEl('div', 'meter-fill meter-cyan');
    coreTrack.appendChild(this.coreHpFillEl);

    const socketsRow = makeEl('div', 'core-sockets-row');
    for (let i = 0; i < 4; i++) {
      const pip = makeEl('span', 'socket-pip');
      pip.textContent = `S${i + 1}`;
      socketsRow.appendChild(pip);
      this.socketEls.push(pip);
    }
    this.dronesTextEl = makeEl('span', 'drones-tag');
    socketsRow.appendChild(this.dronesTextEl);
    this.coreHpBoxEl.append(coreHeader, this.coreHpTextEl, coreTrack, socketsRow);

    this.debtBarEl = makeEl('div', 'hud-debt-bar hidden', 'hud-debt-bar');
    this.debtTextEl = makeEl('span', 'debt-text');
    this.debtBarEl.appendChild(this.debtTextEl);

    coreCluster.append(this.coreHpBoxEl, this.debtBarEl);

    // Right: Duo Ult Charge Button
    this.ultBtnEl = makeEl('button', 'hud-ult-card', 'hud-ult-charge');
    this.ultBtnEl.type = 'button';
    this.ultBtnEl.setAttribute('aria-label', 'Trigger Duo Ultimate');
    this.ultBtnEl.addEventListener('click', () => this.callbacks.onTriggerUlt());

    const ultHead = makeEl('div', 'ult-head');
    this.ultLabelEl = makeEl('span', 'ult-label');
    this.ultLabelEl.textContent = 'SHIP IT!';
    this.ultPctEl = makeEl('span', 'ult-pct mono-val');
    ultHead.append(this.ultLabelEl, this.ultPctEl);

    const ultTrack = makeEl('div', 'meter-track meter-ult');
    this.ultFillEl = makeEl('div', 'meter-fill meter-gold');
    ultTrack.appendChild(this.ultFillEl);

    const ultKey = makeEl('div', 'ult-sub');
    ultKey.textContent = 'ZERO-BLOAT [E/R/U]';
    this.ultBtnEl.append(ultHead, ultTrack, ultKey);

    bottomDock.append(heroCluster, coreCluster, this.ultBtnEl);

    // ---------------- Achievement Unlock Toast ----------------
    this.toastEl = makeEl('div', 'hud-toast hidden', 'hud-toast');
    this.toastEl.setAttribute('role', 'status');
    this.toastEl.setAttribute('aria-live', 'polite');

    // ---------------- Fake Victory Glitch Overlay ----------------
    this.fakeVictoryEl = makeEl('div', 'hud-fake-victory hidden', 'hud-fake-victory');
    this.fakeVictoryTitleEl = makeEl('div', 'fake-victory-title');
    this.fakeVictoryTitleEl.textContent = 'VICTORY!';
    this.fakeVictorySubEl = makeEl('div', 'fake-victory-sub');
    this.fakeVictorySubEl.textContent = 'WAIT... while(true) { /* LOOP DETECTED */ }';
    this.fakeVictoryEl.append(this.fakeVictoryTitleEl, this.fakeVictorySubEl);

    // ---------------- Mobile Twin-Stick Touch Controls ----------------
    this.touchRootEl = makeEl('div', 'touch-controls', 'touch-controls');

    const moveStick = this.buildVirtualStick('touch-move', 'MOVE', (nx, ny) => {
      this.callbacks.onTouchInput({ moveX: nx, moveY: ny });
    });
    this.moveStickEl = moveStick.stick;
    this.moveKnobEl = moveStick.knob;

    const actionCluster = makeEl('div', 'touch-actions');
    const mkTouchBtn = (id: string, label: string, onTap: () => void, cls = ''): HTMLButtonElement => {
      const btn = makeEl('button', `touch-btn ${cls}`.trim(), id);
      btn.type = 'button';
      btn.textContent = label;
      const handler = (e: PointerEvent): void => {
        e.preventDefault();
        e.stopPropagation();
        onTap();
      };
      btn.addEventListener('pointerdown', handler);
      this.touchListeners.push(() => btn.removeEventListener('pointerdown', handler));
      return btn;
    };

    const btnSwap = mkTouchBtn('touch-swap', 'SWAP', () => this.callbacks.onTouchInput({ swap: true }));
    const btnDash = mkTouchBtn('touch-dash', 'DASH', () => this.callbacks.onTouchInput({ dash: true }));
    const btnAlt = mkTouchBtn('touch-alt', 'ALT', () => this.callbacks.onTouchInput({ altSkill: true }));
    const btnUlt = mkTouchBtn('touch-ult', 'ULT', () => this.callbacks.onTouchInput({ ult: true }), 'touch-btn-ult');
    actionCluster.append(btnSwap, btnDash, btnAlt, btnUlt);

    const aimStick = this.buildVirtualStick('touch-aim', 'AIM', (nx, ny, active) => {
      this.callbacks.onTouchInput({
        aimX: nx,
        aimY: ny,
        aimActive: active,
        fire: active,
      });
    });
    this.aimStickEl = aimStick.stick;
    this.aimKnobEl = aimStick.knob;

    this.touchRootEl.append(this.moveStickEl, actionCluster, this.aimStickEl);

    this.hudRoot.append(
      band,
      topMeta,
      this.bossBarEl,
      this.toastEl,
      this.ladderEl,
      this.barkBoxEl,
      bottomDock,
      this.fakeVictoryEl,
      this.touchRootEl,
    );
    this.root.appendChild(this.hudRoot);
  }

  private buildVirtualStick(
    testId: string,
    label: string,
    onChange: (nx: number, ny: number, active: boolean) => void,
  ): { stick: HTMLDivElement; knob: HTMLDivElement } {
    const stick = makeEl('div', 'touch-stick', testId);
    const lbl = makeEl('span', 'touch-stick-label');
    lbl.textContent = label;
    const knob = makeEl('div', 'touch-stick-knob');
    stick.append(lbl, knob);

    let activePointerId: number | null = null;
    const maxRadius = 38;

    const updateStick = (e: PointerEvent): void => {
      const rect = stick.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      let dx = e.clientX - cx;
      let dy = e.clientY - cy;
      const dist = Math.hypot(dx, dy);
      if (dist > maxRadius) {
        const s = maxRadius / dist;
        dx *= s;
        dy *= s;
      }
      knob.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`;
      onChange(dx / maxRadius, dy / maxRadius, true);
    };

    const onDown = (e: PointerEvent): void => {
      if (activePointerId !== null) return;
      e.preventDefault();
      e.stopPropagation();
      activePointerId = e.pointerId;
      try {
        stick.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if capture is unsupported in synthetic events.
      }
      updateStick(e);
    };

    const onMove = (e: PointerEvent): void => {
      if (e.pointerId !== activePointerId) return;
      e.preventDefault();
      updateStick(e);
    };

    const onEnd = (e: PointerEvent): void => {
      if (e.pointerId !== activePointerId) return;
      activePointerId = null;
      knob.style.transform = 'translate(0px, 0px)';
      onChange(0, 0, false);
    };

    stick.addEventListener('pointerdown', onDown);
    stick.addEventListener('pointermove', onMove);
    stick.addEventListener('pointerup', onEnd);
    stick.addEventListener('pointercancel', onEnd);
    this.touchListeners.push(() => {
      stick.removeEventListener('pointerdown', onDown);
      stick.removeEventListener('pointermove', onMove);
      stick.removeEventListener('pointerup', onEnd);
      stick.removeEventListener('pointercancel', onEnd);
    });

    return { stick, knob };
  }

  /**
   * Optional helper so the composition root can toggle mute button text cleanly.
   */
  setMuted(muted: boolean, lang: Lang = this.lastLang): void {
    this.isMuted = muted;
    this.lastLang = lang;
    const isVi = lang === 'vi';
    const label = muted ? (isVi ? 'TẮT ÂM' : 'MUTED') : isVi ? 'BẬT ÂM' : 'SFX ON';
    this.setText('muteBtn', this.btnMuteEl, label);
    this.setClass('muteBtnCls', this.btnMuteEl, muted ? 'band-btn is-muted' : 'band-btn');
  }

  /**
   * Displays a transient non-blocking toast (e.g., mid-run achievement unlock).
   * Decremented on HUD update ticks so zero setTimeout timers are created.
   */
  showAchievementToast(message: string, durationUpdates = 48): void {
    this.toastText = message;
    this.toastUpdatesLeft = Math.max(12, Math.floor(durationUpdates));
    this.setText('toastTxt', this.toastEl, this.toastText);
    this.setClass('toastCls', this.toastEl, 'hud-toast is-active');
  }

  showFakeVictory(active: boolean): void {
    this.fakeVictoryOverride = Boolean(active);
    this.applyFakeVictory(this.fakeVictoryOverride);
  }

  private applyFakeVictory(visible: boolean): void {
    this.setClass(
      'fakeVic',
      this.fakeVictoryEl,
      visible ? 'hud-fake-victory is-active' : 'hud-fake-victory hidden',
    );
  }

  update(snap: HudSnapshot, lang: Lang, voice: VoiceMode, fps: number, backend: string): void {
    const langChanged = this.lastLang !== lang;
    this.lastLang = lang;
    this.lastVoice = voice;
    const isVi = lang === 'vi';

    // Ponytail Band
    const modeLabel = `${MODE_SHORT[snap.mode] ?? snap.mode} · /${voice}`;
    this.setText('bandMode', this.bandModeEl, modeLabel);

    const quotaPct = Math.max(0, Math.min(100, Number.isFinite(snap.quotaPct) ? snap.quotaPct : 0));
    const quotaPrefix = snap.quotaOverload ? (isVi ? 'QUÁ TẢI ' : 'OVERLOAD ') : 'QUOTA ';
    this.setText(
      'bandQuotaText',
      this.bandQuotaTextEl,
      `${quotaPrefix}${Math.round(quotaPct)}% (${fmtNum(snap.quotaBurned)}/${fmtNum(snap.quotaTarget)})`,
    );
    this.setWidth('bandQuotaW', this.bandQuotaFillEl, `${quotaPct.toFixed(1)}%`);
    this.setClass(
      'bandQuotaCls',
      this.bandQuotaFillEl,
      snap.quotaOverload ? 'band-quota-fill is-overload' : 'band-quota-fill',
    );

    this.setText('bandReuse', this.bandReuseEl, `${isVi ? 'TÁI' : 'REUSE'} ${Math.round(snap.reusePct)}%`);
    const testsBadge =
      snap.testsStatus === 'PASS'
        ? isVi
          ? '✓ XANH'
          : '✓ PASS'
        : snap.testsStatus === 'WARN'
          ? isVi
            ? '⚠ CẢNH'
            : '⚠ WARN'
          : isVi
            ? '✗ LỖI'
            : '✗ FAIL';
    this.setText('bandTests', this.bandTestsEl, testsBadge);
    this.setClass(
      'bandTestsCls',
      this.bandTestsEl,
      `band-chip band-tests is-${snap.testsStatus.toLowerCase()}`,
    );
    const locDeleted = Math.max(0, Math.floor(Number.isFinite(snap.linesDeleted) ? snap.linesDeleted : 0));
    this.setText('bandLines', this.bandLinesEl, locDeleted > 0 ? `-${fmtNum(locDeleted)} LOC` : '0 LOC');

    const safeFps = Number.isFinite(fps) ? Math.max(0, Math.round(fps)) : 0;
    this.setText('fps', this.bandFpsEl, `${safeFps} FPS`);

    const normBackend = backend === 'webgl2' ? 'webgl2' : 'canvas2d';
    this.setAttr('backendAttr', this.bandBackendEl, 'data-backend', normBackend);
    this.setText('backendTxt', this.bandBackendEl, normBackend === 'webgl2' ? 'WGL2' : 'C2D');
    this.setText('pauseLbl', this.btnPauseEl, isVi ? 'TẠM DỪNG' : 'PAUSE');
    if (langChanged || this.cache.get('muteBtn') === undefined) {
      this.setMuted(this.isMuted, lang);
    }

    // Wave / Score / Combo
    const waveText =
      snap.mode === 'endless'
        ? `SPRINT ${snap.sprintNumber || snap.wave}`
        : `${isVi ? 'ĐỢT' : 'WAVE'} ${snap.wave}/${snap.maxWaves}`;
    this.setText('wave', this.waveEl, waveText);
    this.setText(
      'waveSub',
      this.waveSubEl,
      `${isVi ? 'CÒN' : 'LEFT'} ${snap.enemiesLeft} · LV ${snap.level}`,
    );
    this.setText('score', this.scoreEl, fmtNum(snap.score));

    this.setText('comboRank', this.comboRankEl, snap.comboRank);
    this.setClass('comboRankCls', this.comboRankEl, `combo-rank rank-${snap.comboRank.toLowerCase()}`);
    this.setText('comboCount', this.comboCountEl, `${snap.combo}x`);
    // snapshot.comboTimerPct is already normalized to 0..100 integer percentage.
    const comboPct = Math.max(0, Math.min(100, Number.isFinite(snap.comboTimerPct) ? snap.comboTimerPct : 0));
    this.setWidth('comboW', this.comboFillEl, `${comboPct.toFixed(1)}%`);
    this.setText('cacheBadge', this.cacheBadgeEl, snap.warmCacheActive ? 'CACHE+' : '');

    // Boss Multi-Phase Bar
    if (snap.boss) {
      const b = snap.boss;
      this.setClass('bossCls', this.bossBarEl, b.invulnerable ? 'hud-boss-bar is-invuln' : 'hud-boss-bar');
      this.setAttr('bossId', this.bossBarEl, 'data-boss-id', b.kind);
      const bName = BOSS_NAMES[b.kind]?.[lang] ?? b.nameKey;
      this.setText('bossName', this.bossNameEl, bName);

      let hint = '';
      if (b.vulnToNativeDate) {
        hint = isVi ? 'MẸO: DÙNG <input type="date">' : 'HINT: USE <input type="date">';
      } else if (b.kind === 'spaghetti_leviathan') {
        hint = isVi ? 'ĐÁNH NÚT GỐC' : 'STRIKE ROOT NODE';
      } else if (b.invulnerable) {
        hint = isVi ? 'BẤT TỬ — CHUYỂN PHA' : 'PHASE SHIFT';
      }
      this.setText('bossHint', this.bossHintEl, hint);
      this.setText('bossHpText', this.bossHpTextEl, `${fmtNum(b.hp)} / ${fmtNum(b.maxHp)}`);
      this.setWidth('bossHpW', this.bossHpFillEl, pctStr(b.hp, b.maxHp));
      this.setWidth('bossShW', this.bossShieldFillEl, b.maxShieldHp > 0 ? pctStr(b.shieldHp, b.maxShieldHp) : '0%');
      for (let i = 0; i < 3; i++) {
        const active = b.phase >= i + 1;
        this.setClass(`bossPip${i}`, this.bossPhasePips[i], active ? 'boss-pip is-active' : 'boss-pip');
      }
    } else {
      this.setClass('bossCls', this.bossBarEl, 'hud-boss-bar hidden');
      this.setAttr('bossId', this.bossBarEl, 'data-boss-id', '');
    }

    // Achievement Toast Auto-Decay (no timers)
    if (this.toastUpdatesLeft > 0) {
      this.toastUpdatesLeft -= 1;
      if (this.toastUpdatesLeft <= 0) {
        this.setClass('toastCls', this.toastEl, 'hud-toast hidden');
      }
    }

    // 6-Rung Ladder Sidebar
    this.setText('ladderTitle', this.ladderTitleEl, isVi ? 'THANG 6' : '6-RUNG');
    for (let i = 0; i < this.rungEls.length; i++) {
      const entry = this.rungEls[i];
      const meta = LADDER_RUNG_META[i];
      const lit = snap.ladderRung >= entry.rung;
      this.setClass(`rungCls${entry.rung}`, entry.row, lit ? 'ladder-rung is-lit' : 'ladder-rung');
      this.setText(`rungLbl${entry.rung}`, entry.label, isVi ? meta.vi : meta.en);
    }

    // Active Hero & Benched Hero
    const activeHero = snap.heroes.find((h) => h.id === snap.activeHeroId) ?? snap.heroes[0];
    const benchedHero = snap.heroes.find((h) => h.id !== snap.activeHeroId);
    if (activeHero) {
      this.setAttr('heroAttr', this.activeHeroEl, 'data-hero', activeHero.id);
      this.setClass('heroCardCls', this.activeHeroEl, `hud-hero-card hero-${activeHero.id}`);
      this.setText('heroName', this.heroNameEl, HERO_LABELS[activeHero.id] ?? activeHero.id.toUpperCase());
      const roleHint =
        activeHero.id === 'ponytail'
          ? activeHero.chargeReady
            ? isVi
              ? 'CHÍ MẠNG 1D!'
              : '1-LINE CRIT!'
            : isVi
              ? '[Q] ĐỔI'
              : '[Q] SWAP'
          : activeHero.id === 'caveman'
            ? isVi
              ? 'NÉN'
              : 'COMPRESS'
            : isVi
              ? 'ẤN KÝ'
              : 'RUNE SEAL';
      this.setText('heroRole', this.heroRoleEl, roleHint);
      this.setText(
        'heroHpTxt',
        this.heroHpTextEl,
        `HP ${Math.max(0, Math.ceil(activeHero.hp))}/${Math.ceil(activeHero.maxHp)}`,
      );
      this.setWidth('heroHpW', this.heroHpFillEl, pctStr(activeHero.hp, activeHero.maxHp));
      this.setWidth('heroEnW', this.heroEnergyFillEl, pctStr(activeHero.energy, activeHero.maxEnergy));
    }

    if (benchedHero) {
      const benchLabel = isVi ? 'DỰ BỊ' : 'BENCH';
      // Trailing space guarantees readable separation in both flex layout and concatenated textContent.
      this.setText('benchName', this.benchNameEl, `${benchLabel}: ${HERO_LABELS[benchedHero.id]} `);
      this.setText(
        'benchHp',
        this.benchHpEl,
        `${Math.max(0, Math.ceil(benchedHero.hp))}/${Math.ceil(benchedHero.maxHp)}`,
      );
    }

    // Dancing Rock energy cadence scales with combo & Ultracave
    const rockMode =
      snap.ultracaveActive || snap.comboRank === 'LGTM' || snap.comboRank === 'S'
        ? 'hud-dancing-rock is-hyped'
        : snap.combo >= 6
          ? 'hud-dancing-rock is-grooving'
          : 'hud-dancing-rock';
    this.setClass('rockCls', this.dancingRockEl, rockMode);
    this.setText(
      'rockEyes',
      this.rockEyesEl,
      snap.ultracaveActive ? 'Ò Д Ó' : snap.comboRank === 'LGTM' ? '★ ‿ ★' : '• ‿ •',
    );

    // Prod Core HP + Sockets + Drones + Pager
    this.setText('coreTitle', this.coreTitleEl, isVi ? 'LÕI PROD' : 'PROD CORE');
    this.setText('pagerTxt', this.pagerBadgeEl, isVi ? 'BÁO ĐỘNG 3H' : '3 AM PAGER');
    this.setText(
      'coreHpTxt',
      this.coreHpTextEl,
      `${Math.max(0, Math.ceil(snap.coreHp))} / ${Math.ceil(snap.coreMaxHp)}`,
    );
    this.setWidth('coreHpW', this.coreHpFillEl, pctStr(snap.coreHp, snap.coreMaxHp));
    this.setText('coreUp', this.coreUptimeEl, `${snap.coreUptimePct.toFixed(1)}% UP`);
    this.setClass(
      'coreCardCls',
      this.coreHpBoxEl,
      snap.pagerAlarmActive ? 'hud-core-card is-pager' : 'hud-core-card',
    );
    this.setClass(
      'pagerCls',
      this.pagerBadgeEl,
      snap.pagerAlarmActive ? 'pager-badge is-active' : 'pager-badge hidden',
    );

    for (let i = 0; i < 4; i++) {
      const sock = snap.sockets[i];
      if (sock && sock.kind) {
        this.setText(`sock${i}`, this.socketEls[i], `${SOCKET_LABELS[sock.kind]}·${sock.level}`);
        this.setClass(`sockCls${i}`, this.socketEls[i], 'socket-pip is-filled');
      } else {
        this.setText(`sock${i}`, this.socketEls[i], `S${i + 1}`);
        this.setClass(`sockCls${i}`, this.socketEls[i], 'socket-pip');
      }
    }
    const droneSummary =
      snap.drones.length > 0
        ? snap.drones.map((d) => `${DRONE_LABELS[d.kind]}${d.level}`).join(' ')
        : isVi
          ? '0 drone'
          : '0 crew';
    this.setText('drones', this.dronesTextEl, droneSummary);

    // Shortcut Debt Bar
    if (snap.debtCount > 0 || snap.debtPending > 0) {
      this.setClass('debtCls', this.debtBarEl, 'hud-debt-bar');
      this.setText(
        'debtTxt',
        this.debtTextEl,
        `shortcut: ${snap.debtCount} · ${Math.ceil(snap.debtPending)} DMG` +
          (snap.debtNoTrigger > 0 ? ` · ${snap.debtNoTrigger} ${isVi ? 'CHƯA KÍCH!' : 'NO-TRIG!'}` : ''),
      );
    } else {
      this.setClass('debtCls', this.debtBarEl, 'hud-debt-bar hidden');
    }

    // Duo Ult Gauge
    const ultPct = Math.max(0, Math.min(100, Number.isFinite(snap.duoUltPct) ? snap.duoUltPct : 0));
    this.setText('ultPct', this.ultPctEl, snap.duoUltReady ? (isVi ? 'SẴN SÀNG' : 'READY!') : `${Math.floor(ultPct)}%`);
    this.setWidth('ultW', this.ultFillEl, `${ultPct.toFixed(1)}%`);
    this.setClass(
      'ultCls',
      this.ultBtnEl,
      snap.duoUltActive
        ? 'hud-ult-card is-firing'
        : snap.duoUltReady
          ? 'hud-ult-card is-ready'
          : 'hud-ult-card',
    );

    // Live Bark Bubble
    if (snap.activeBark && snap.activeBark.text) {
      this.setClass('barkCls', this.barkBoxEl, `hud-bark hero-${snap.activeBark.hero}`);
      this.setText('barkSpeaker', this.barkSpeakerEl, HERO_LABELS[snap.activeBark.hero]);
      this.setText('barkTxt', this.barkTextEl, snap.activeBark.text);
    } else {
      this.setClass('barkCls', this.barkBoxEl, 'hud-bark hidden');
    }

    // Fake Victory Glitch Overlay (Boss 3 Singularity)
    const showFake = this.fakeVictoryOverride || snap.fakeVictoryActive;
    this.setText('fakeTitle', this.fakeVictoryTitleEl, isVi ? 'CHIẾN THẮNG!' : 'VICTORY!');
    this.setText(
      'fakeSub',
      this.fakeVictorySubEl,
      isVi
        ? 'KHOAN ĐÃ... while(true) { /* PHÁT HIỆN VÒNG LẶP */ }'
        : 'WAIT... while(true) { /* LOOP DETECTED */ }',
    );
    this.applyFakeVictory(showFake);
  }

  dispose(): void {
    for (const off of this.touchListeners) off();
    this.touchListeners.length = 0;
    this.hudRoot.remove();
    this.cache.clear();
  }

  private setText(key: string, el: HTMLElement, value: string): void {
    if (this.cache.get(key) === value) return;
    this.cache.set(key, value);
    el.textContent = value;
  }

  private setClass(key: string, el: HTMLElement, cls: string): void {
    if (this.cache.get(key) === cls) return;
    this.cache.set(key, cls);
    el.className = cls;
  }

  private setWidth(key: string, el: HTMLElement, width: string): void {
    if (this.cache.get(key) === width) return;
    this.cache.set(key, width);
    el.style.width = width;
  }

  private setAttr(key: string, el: HTMLElement, name: string, val: string): void {
    if (this.cache.get(key) === val) return;
    this.cache.set(key, val);
    if (val === '') el.removeAttribute(name);
    else el.setAttribute(name, val);
  }
}
