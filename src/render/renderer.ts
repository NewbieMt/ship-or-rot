/**
 * Layered 2.5D Canvas2D + optional WebGL2 Post-FX Quad GameRenderer.
 *
 * Implements the frozen PROJECT.md interface contract:
 *   constructor(canvas: HTMLCanvasElement, settings: RenderSettings)
 *   updateSettings(s: RenderSettings): void
 *   resize(width: number, height: number, dpr?: number): void
 *   ingestEvents(events: readonly GameEvent[], state: GameState): void
 *   render(state: GameState, alpha: number, nowSec: number): RenderStats
 *   getBackend(): 'webgl2' | 'canvas2d'
 *   screenToWorld(sx: number, sy: number): Vec2
 *   dispose(): void
 */

import {
  ARENA_HALF_H,
  ARENA_HALF_W,
  ARENA_HEIGHT,
  ARENA_MIN_X,
  ARENA_MIN_Y,
  ARENA_WIDTH,
  FONT_MONO,
} from '../core/constants';
import type {
  Enemy,
  GameEvent,
  GameState,
  HeroId,
  RenderSettings,
  RenderStats,
  Vec2,
} from '../core/types';
import { FxSystem } from './fx';
import { LightmapPass } from './lighting';
import {
  hexToRgb01,
  hexToRgba,
  resolvePalette,
  type ResolvedPalette,
} from './palette';
import { PostFxPipeline, type PostFxUniforms } from './postfx';
import {
  drawBoss,
  drawCoreSocket,
  drawDebtTethers,
  drawDrone,
  drawEnemy,
  drawHazard,
  drawHero,
  drawPickup,
  drawProdCore,
  drawProjectile,
  drawShadow,
  resetHeroRigMemories,
} from './sprites';
import {
  buildTextureCache,
  disposeTextureCache,
  ensureTextureVariant,
  type GlowKind,
  type TextureCache,
} from './textures';

const HERO_ORDER: readonly HeroId[] = ['ponytail', 'caveman', 'megacave'];

export class GameRenderer {
  private displayCanvas: HTMLCanvasElement;
  private displayCtx: CanvasRenderingContext2D | null = null;
  private sceneCanvas: HTMLCanvasElement;
  private sceneCtx: CanvasRenderingContext2D;
  private postFx: PostFxPipeline | null = null;
  private backend: 'webgl2' | 'canvas2d' = 'canvas2d';

  private settings: RenderSettings;
  private palette: ResolvedPalette;
  private textures: TextureCache;
  private lighting: LightmapPass;
  private fx: FxSystem;

  private viewW = 1280;
  private viewH = 720;
  private dpr = 1;
  private pixelW = 1280;
  private pixelH = 720;

  // Smooth spring-follow camera (unshaken coordinates for exact screenToWorld!)
  private camX = 0;
  private camY = 0;
  private camZoom = 0.85;
  private effectiveZoom = 0.85;
  private shakeX = 0;
  private shakeY = 0;

  private lastNowSec = -1;
  private lastTick = -1;

  // Pre-allocated enemy sort buffer to prevent per-frame allocations
  private enemySortBuf: Enemy[] = [];
  private enemyById = new Map<number, Enemy>();

  // Pre-allocated PostFX uniform struct
  private postFxUniforms: PostFxUniforms = {
    bypass: false,
    time: 0,
    aberration: 0,
    rippleCenterX: 0.5,
    rippleCenterY: 0.5,
    rippleStrength: 0,
    rippleRadius: 0,
    glitch: 0,
    scanlineAlpha: 0.04,
    vignetteColor: [0.03, 0.04, 0.06],
    vignetteStrength: 0.55,
    bloomTint: [1, 0.92, 0.8],
    bloomStrength: 0.24,
    flashColor: [1, 1, 1],
    flashAlpha: 0,
    contrastBoost: 0,
  };

  private lightAddBound: (kind: GlowKind, wx: number, wy: number, rWorld: number, a: number) => void;

  constructor(canvas: HTMLCanvasElement, settings: RenderSettings) {
    this.displayCanvas = canvas;
    this.settings = { ...settings };
    this.palette = resolvePalette('legacy_monolith', this.settings, false);

    // Attempt WebGL2 post-FX quad first (automatically falls back to Canvas2D on --disable-webgl)
    const pipe = new PostFxPipeline(canvas);
    if (pipe.isAvailable()) {
      this.postFx = pipe;
      this.backend = 'webgl2';
      this.sceneCanvas = document.createElement('canvas');
      const sctx = this.sceneCanvas.getContext('2d', { alpha: false });
      if (!sctx) {
        throw new Error('Could not initialize offscreen Canvas2D scene context');
      }
      this.sceneCtx = sctx;
    } else {
      pipe.dispose();
      this.postFx = null;
      this.backend = 'canvas2d';
      const dctx = canvas.getContext('2d', { alpha: false });
      if (!dctx) {
        throw new Error('Could not initialize Canvas2D context');
      }
      this.displayCtx = dctx;
      this.sceneCanvas = canvas;
      this.sceneCtx = dctx;
    }

    this.textures = buildTextureCache(this.sceneCtx, this.palette);
    this.lighting = new LightmapPass();
    this.fx = new FxSystem();

    this.lightAddBound = (kind: GlowKind, wx: number, wy: number, rWorld: number, a: number) => {
      const sx = (wx - this.camX) * this.effectiveZoom + this.viewW * 0.5 + this.shakeX;
      const sy = (wy - this.camY) * this.effectiveZoom + this.viewH * 0.5 + this.shakeY;
      this.lighting.addGlow(this.textures, kind, sx, sy, rWorld * this.effectiveZoom, a);
    };

    const rect = canvas.getBoundingClientRect();
    this.resize(
      Math.max(320, rect.width || canvas.width || 1280),
      Math.max(200, rect.height || canvas.height || 720),
      typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1,
    );
  }

  getBackend(): 'webgl2' | 'canvas2d' {
    return this.backend;
  }

  updateSettings(s: RenderSettings): void {
    this.settings = { ...s };
    this.resize(this.viewW, this.viewH, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : this.dpr);
  }

  resize(width: number, height: number, dpr = 1): void {
    const safeW = Math.max(160, Math.round(width));
    const safeH = Math.max(120, Math.round(height));
    const maxCap = Math.min(2, Math.max(1, this.settings.maxDpr || 2));
    const safeDpr = Math.min(maxCap, Math.max(1, dpr));
    const pw = Math.round(safeW * safeDpr);
    const ph = Math.round(safeH * safeDpr);

    this.viewW = safeW;
    this.viewH = safeH;
    this.dpr = safeDpr;
    this.pixelW = pw;
    this.pixelH = ph;

    if (this.displayCanvas.width !== pw || this.displayCanvas.height !== ph) {
      this.displayCanvas.width = pw;
      this.displayCanvas.height = ph;
    }
    if (this.sceneCanvas !== this.displayCanvas) {
      if (this.sceneCanvas.width !== pw || this.sceneCanvas.height !== ph) {
        this.sceneCanvas.width = pw;
        this.sceneCanvas.height = ph;
      }
    }
    this.lighting.resize(safeW, safeH);
    this.updateBaseZoom();
  }

  private updateBaseZoom(): void {
    const fitW = this.viewW / (ARENA_WIDTH + 32);
    const fitH = this.viewH / (ARENA_HEIGHT + 36);
    const fit = Math.min(fitW, fitH);
    if (this.viewH > this.viewW * 1.1) {
      // Portrait mobile (e.g., 390x844): zoom in closer so action stays huge & crisp
      this.camZoom = Math.max(fit, Math.min(this.viewW / 660, 0.72));
    } else {
      this.camZoom = Math.max(0.45, Math.min(1.6, fit));
    }
  }

  screenToWorld(sx: number, sy: number): Vec2 {
    const z = this.effectiveZoom || 1;
    return {
      x: this.camX + (sx - this.viewW * 0.5) / z,
      y: this.camY + (sy - this.viewH * 0.5) / z,
    };
  }

  ingestEvents(events: readonly GameEvent[], state: GameState): void {
    this.palette = resolvePalette(state.biome, this.settings, state.flags.megacaveActive);
    ensureTextureVariant(this.textures, this.sceneCtx, this.palette);
    this.fx.ingestEvents(events, state, this.palette, this.settings);
  }

  render(state: GameState, _alpha: number, nowSec: number): RenderStats {
    const t0 = typeof performance !== 'undefined' ? performance.now() : 0;

    // Detect run reset -> clear stale FX pools & ponytail hair springs
    if (state.tick < this.lastTick || (this.lastTick > 10 && state.tick <= 2)) {
      this.fx.reset();
      resetHeroRigMemories();
      this.camX = 0;
      this.camY = 0;
    }
    this.lastTick = state.tick;

    // Real frame dt for smooth visual animations & particles
    const rawDt = this.lastNowSec < 0 ? 1 / 60 : nowSec - this.lastNowSec;
    this.lastNowSec = nowSec;
    const frameDt = rawDt < 0 ? 0 : rawDt > 0.05 ? 0.05 : rawDt;

    // Update palette & texture variant cache lazily (zero work unless changed!)
    this.palette = resolvePalette(state.biome, this.settings, state.flags.megacaveActive);
    const { backdrop, pattern } = ensureTextureVariant(this.textures, this.sceneCtx, this.palette);
    const pal = this.palette;

    // Step pooled FX & impulse decay (freeze motion cleanly when paused)
    if (state.phase !== 'paused') {
      this.fx.update(frameDt, state);
    }

    // Update smooth spring-follow camera + subtle aim lookahead + shake
    this.updateCamera(state, frameDt, nowSec);

    const ctx = this.sceneCtx;
    const w = this.viewW;
    const h = this.viewH;
    let drawCalls = 0;

    ctx.save();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.imageSmoothingEnabled = state.pixelModeTimer <= 0;

    // 1. Deep void backdrop outside arena
    ctx.fillStyle = pal.voidBg;
    ctx.fillRect(0, 0, w, h);
    drawCalls++;

    // World space transform
    ctx.save();
    ctx.translate(w * 0.5 + this.shakeX, h * 0.5 + this.shakeY);
    ctx.scale(this.effectiveZoom, this.effectiveZoom);
    ctx.translate(-this.camX, -this.camY);

    // 2. Baked radial arena drafting floor backdrop
    ctx.drawImage(backdrop, ARENA_MIN_X, ARENA_MIN_Y, ARENA_WIDTH, ARENA_HEIGHT);
    drawCalls++;

    // 3. Seamless procedural PCB / blueprint tile overlay
    if (pattern) {
      ctx.save();
      ctx.globalAlpha = pal.megacave ? 0.72 : 0.85;
      ctx.fillStyle = pattern;
      ctx.fillRect(ARENA_MIN_X, ARENA_MIN_Y, ARENA_WIDTH, ARENA_HEIGHT);
      ctx.restore();
      drawCalls++;
    }

    // 4. Terminal editor-buffer left gutter with faint scrolling line numbers & header comment
    this.drawTerminalChrome(ctx, state, pal, nowSec);
    drawCalls += 2;

    // 5. Crisp arena boundary frame & alarm edge highlight
    this.drawArenaFrame(ctx, state, pal, nowSec);
    drawCalls++;

    // 6. Persistent floor decals (scorch, craters, +/- diff scraps, runes, // TODO, LGTM)
    this.fx.drawDecals(ctx, state.decals, pal);
    drawCalls++;

    // 7. Floor hazards & warm-up telegraph geometry
    for (let i = 0; i < state.hazards.length; i++) {
      drawHazard(ctx, state.hazards[i], pal, nowSec);
      drawCalls++;
    }

    // 8. Grounded 2.5D contact shadows
    drawShadow(ctx, this.textures, state.core.pos.x, state.core.pos.y, state.core.radius * 1.15, 0.58);
    for (let i = 0; i < state.core.sockets.length; i++) {
      const sk = state.core.sockets[i];
      if (sk.kind && sk.active) drawShadow(ctx, this.textures, sk.pos.x, sk.pos.y, 19, 0.45);
    }
    for (let i = 0; i < state.pickups.length; i++) {
      const p = state.pickups[i];
      drawShadow(ctx, this.textures, p.pos.x, p.pos.y + 4, Math.max(8, p.radius), 0.35);
    }
    for (let i = 0; i < state.enemies.length; i++) {
      const e = state.enemies[i];
      if (e.kind !== 'dead_code_phantom' || e.revealed) {
        drawShadow(ctx, this.textures, e.pos.x, e.pos.y, e.radius * (0.75 + e.scale * 0.25), 0.42);
      }
    }
    if (state.boss && state.boss.active && !state.boss.defeated) {
      drawShadow(ctx, this.textures, state.boss.pos.x, state.boss.pos.y, state.boss.radius * 1.1, 0.55);
    }

    // Index enemies into reusable map for socket targeting (zero alloc)
    this.enemyById.clear();
    this.enemySortBuf.length = 0;
    for (let i = 0; i < state.enemies.length; i++) {
      const e = state.enemies[i];
      this.enemyById.set(e.id, e);
      this.enemySortBuf.push(e);
    }
    this.enemySortBuf.sort((a, b) => a.pos.y - b.pos.y);

    // 9. Prod Core / Quota Furnace & 4 Defense Sockets (Blocks)
    drawProdCore(ctx, state.core, pal, nowSec, state.pagerAlarmActive);
    drawCalls++;
    for (let i = 0; i < state.core.sockets.length; i++) {
      const sk = state.core.sockets[i];
      const tgt = sk.targetId !== null ? this.enemyById.get(sk.targetId)?.pos ?? null : null;
      drawCoreSocket(ctx, sk, pal, nowSec, tgt);
      drawCalls++;
    }

    // 10. Shortcut debt rune tethers
    drawDebtTethers(ctx, state, pal, nowSec);

    // 11. Pickups
    for (let i = 0; i < state.pickups.length; i++) {
      drawPickup(ctx, state.pickups[i], pal, nowSec);
      drawCalls++;
    }

    // 12. Y-sorted Enemies
    for (let i = 0; i < this.enemySortBuf.length; i++) {
      drawEnemy(ctx, this.enemySortBuf[i], pal, nowSec);
      drawCalls++;
    }

    // 13. Boss (articulated multi-part rigs)
    if (state.boss && state.boss.active && !state.boss.defeated) {
      drawBoss(ctx, state.boss, pal, nowSec);
      drawCalls++;
    }

    // 14. Cavecrew Drones + Heroes (show secondary hero dramatically during swap flash / Duo Ult!)
    const activeHero = state.heroes[state.activeHero];
    for (let i = 0; i < state.drones.length; i++) {
      drawDrone(ctx, state.drones[i], activeHero.pos, pal, nowSec);
      drawCalls++;
    }
    if (state.swapFlashTimer > 0 || state.duoUltPhase > 0) {
      for (let i = 0; i < HERO_ORDER.length; i++) {
        const id = HERO_ORDER[i];
        if (id === state.activeHero) continue;
        const hState = state.heroes[id];
        if (state.duoUltPhase > 0 && id !== 'megacave') {
          drawShadow(ctx, this.textures, hState.pos.x, hState.pos.y, hState.radius, 0.45);
          drawHero(ctx, hState, pal, nowSec, 0.92);
          drawCalls++;
        } else if (state.swapFlashTimer > 0 && hState.alive && (id === 'ponytail' || id === 'caveman')) {
          drawHero(ctx, hState, pal, nowSec, Math.min(0.65, state.swapFlashTimer * 2.4));
          drawCalls++;
        }
      }
    }
    drawShadow(ctx, this.textures, activeHero.pos.x, activeHero.pos.y, activeHero.radius, 0.56);
    drawHero(ctx, activeHero, pal, nowSec, 1);
    drawCalls++;

    // 15. Projectiles & Laser/Tesla/Link Beams
    for (let i = 0; i < state.projectiles.length; i++) {
      drawProjectile(ctx, state.projectiles[i], pal);
      drawCalls++;
    }
    this.fx.drawBeams(ctx, state.beams, pal);
    drawCalls++;

    // 16. Smear arcs, shockwave rings, pooled particles
    this.fx.drawSmearsAndRings(ctx);
    this.fx.drawParticles(ctx);
    drawCalls += 2;

    // 17. Duo Ult cinematic monolith slam overlay
    if (state.duoUltPhase > 0) {
      this.fx.drawDuoUltOverlay(ctx, state, pal, nowSec);
      drawCalls++;
    }

    // 18. Floating monospace damage / status popups
    this.fx.drawPopups(ctx);
    drawCalls++;

    ctx.restore(); // end world transform

    // 19. Half-resolution additive lightmap pass
    this.renderLightmap(state, pal, nowSec);
    const lightIntensity = this.settings.reducedFx ? 0.28 : pal.megacave ? 0.46 : 0.54;
    this.lighting.composite(ctx, w, h, lightIntensity);
    drawCalls++;

    // 20. Subtle tactile paper/film grain overlay (super light, skips in reducedFx)
    if (!this.settings.reducedFx && this.textures.grainPattern) {
      ctx.save();
      ctx.globalAlpha = pal.megacave ? 0.42 : 0.24;
      ctx.fillStyle = this.textures.grainPattern;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }

    // Compute dynamic danger / pager / fake-victory factors
    const corePct = state.core.hp / Math.max(1, state.core.maxHp);
    const heroPct = activeHero.hp / Math.max(1, activeHero.maxHp);
    const lowDanger = Math.max(
      corePct < 0.35 ? (0.35 - corePct) / 0.35 : 0,
      heroPct < 0.32 ? (0.32 - heroPct) / 0.32 : 0,
      state.pagerAlarmActive ? 0.72 : 0,
    );
    const fakeVictoryActive = Boolean(state.boss?.fakeVictoryTriggered && (state.boss.fakeVictoryTimer ?? 0) > 0);
    const alarmPulse = this.settings.reducedFx ? 0.45 : Math.sin(nowSec * 9.5) * 0.5 + 0.5;
    const imp = this.fx.impulses;

    // 21. Edge alarms & Canvas2D fallback vignette/flash
    const usePostFx = this.backend === 'webgl2' && this.postFx !== null && !this.postFx.isLost();
    const bypassPostFx = !this.settings.postFx;

    if (!usePostFx || bypassPostFx) {
      // Pure Canvas2D vignette + flash + low-HP / fake-victory edges
      this.drawCanvas2DOverlays(ctx, w, h, pal, lowDanger, alarmPulse, fakeVictoryActive, nowSec);
      if (imp.flashAlpha > 0.01) {
        ctx.save();
        ctx.globalAlpha = imp.flashAlpha;
        ctx.fillStyle = imp.flashHex;
        ctx.fillRect(0, 0, w, h);
        ctx.restore();
      }
      drawCalls++;
    } else if (lowDanger > 0.1 || fakeVictoryActive) {
      // Subtle crisp inner danger frame even in WebGL2 mode
      ctx.save();
      if (lowDanger > 0.1) {
        ctx.strokeStyle = hexToRgba(pal.roles.bug, (0.28 + alarmPulse * 0.36) * lowDanger);
        ctx.lineWidth = 6 + alarmPulse * 4;
        ctx.strokeRect(3, 3, w - 6, h - 6);
      }
      if (fakeVictoryActive) {
        this.drawFakeVictoryBars(ctx, w, h, nowSec);
      }
      ctx.restore();
    }

    ctx.restore();

    // 22. Run lightweight WebGL2 single-pass fullscreen quad if active
    if (usePostFx && this.postFx) {
      const u = this.postFxUniforms;
      u.bypass = bypassPostFx;
      u.time = nowSec;
      u.aberration = this.settings.reducedFx
        ? 0
        : Math.max(imp.aberration, fakeVictoryActive ? 0.85 : state.pagerAlarmActive ? 0.18 * alarmPulse : 0);
      const rSx = (imp.rippleWorldX - this.camX) * this.effectiveZoom + w * 0.5;
      const rSy = (imp.rippleWorldY - this.camY) * this.effectiveZoom + h * 0.5;
      u.rippleCenterX = Math.max(0, Math.min(1, rSx / Math.max(1, w)));
      u.rippleCenterY = Math.max(0, Math.min(1, rSy / Math.max(1, h)));
      u.rippleStrength = this.settings.reducedFx ? 0 : imp.rippleStrength;
      u.rippleRadius = imp.rippleRadius;
      u.glitch = this.settings.reducedFx ? 0 : fakeVictoryActive ? 0.92 : state.boss?.kind === 'infinite_loop_singularity' && state.boss.phase === 3 ? 0.16 * alarmPulse : 0;
      u.scanlineAlpha = this.settings.reducedFx ? 0 : pal.scanlineAlpha;

      if (lowDanger > 0.15) {
        const blend = Math.min(0.85, lowDanger * (0.45 + alarmPulse * 0.4));
        const br = pal.vignetteColor[0] + (0.55 - pal.vignetteColor[0]) * blend;
        const bg = pal.vignetteColor[1] + (0.04 - pal.vignetteColor[1]) * blend;
        const bb = pal.vignetteColor[2] + (0.04 - pal.vignetteColor[2]) * blend;
        u.vignetteColor = [br, bg, bb];
        u.vignetteStrength = Math.min(1.05, pal.vignetteStrength + lowDanger * 0.42);
      } else {
        u.vignetteColor = pal.vignetteColor;
        u.vignetteStrength = pal.vignetteStrength;
      }

      u.bloomTint = pal.bloomTint;
      u.bloomStrength = this.settings.reducedFx ? 0.08 : 0.24;
      u.flashColor = hexToRgb01(imp.flashHex);
      u.flashAlpha = this.settings.reducedFx ? imp.flashAlpha * 0.35 : imp.flashAlpha;
      u.contrastBoost = state.hitstopTimer > 0 && !this.settings.reducedFx ? 0.12 : 0;

      this.postFx.render(this.sceneCanvas, this.pixelW, this.pixelH, u);
      drawCalls++;
    }

    const renderMs = (typeof performance !== 'undefined' ? performance.now() : 0) - t0;

    return {
      backend: this.backend,
      drawCalls,
      particlesActive: this.fx.particlesActiveCount,
      decalsActive: this.fx.decalsActiveCount,
      beamsActive: this.fx.beamsActiveCount,
      renderMs,
      dpr: this.dpr,
      width: this.viewW,
      height: this.viewH,
      cameraX: this.camX,
      cameraY: this.camY,
      cameraZoom: this.effectiveZoom,
    };
  }

  private updateCamera(state: GameState, dt: number, nowSec: number): void {
    const hero = state.heroes[state.activeHero];
    const portrait = this.viewH > this.viewW * 1.1;

    // Gentle aim lookahead clamped tightly
    const aimDx = Math.cos(hero.facing) * 32;
    const aimDy = Math.sin(hero.facing) * 24;

    let targetX: number;
    let targetY: number;
    if (portrait) {
      // Portrait mobile: keep active hero centered nicely with Core context
      targetX = hero.pos.x * 0.72 + aimDx * 0.5;
      targetY = hero.pos.y * 0.65 + aimDy * 0.5;
    } else {
      // Desktop: dramatic framing keeping Prod Core anchored + subtle dynamic follow
      targetX = hero.pos.x * 0.16 + aimDx * 0.35;
      targetY = hero.pos.y * 0.16 + aimDy * 0.35;
    }

    const maxPanX = Math.max(0, ARENA_HALF_W - (this.viewW * 0.45) / Math.max(0.25, this.camZoom));
    const maxPanY = Math.max(0, ARENA_HALF_H - (this.viewH * 0.45) / Math.max(0.25, this.camZoom));
    targetX = Math.max(-maxPanX, Math.min(maxPanX, targetX));
    targetY = Math.max(-maxPanY, Math.min(maxPanY, targetY));

    const lerp = 1 - Math.exp(-7.5 * Math.max(0.001, dt));
    this.camX += (targetX - this.camX) * lerp;
    this.camY += (targetY - this.camY) * lerp;

    const imp = this.fx.impulses;
    const punch = this.settings.reducedFx ? 0 : imp.zoomPunch;
    this.effectiveZoom = this.camZoom * (1 + punch);

    // Directional damped shake (reduced gently in reducedFx)
    if (imp.shakeTimer > 0 && imp.shakeMag > 0.1) {
      const decay = imp.shakeTimer / Math.max(0.05, imp.shakeMaxTimer);
      const amp = imp.shakeMag * decay * (this.settings.reducedFx ? 0.25 : 1);
      const rx = Math.sin(nowSec * 91.7) * 0.75 + Math.cos(nowSec * 53.3) * 0.25;
      const ry = Math.cos(nowSec * 83.1) * 0.75 + Math.sin(nowSec * 61.9) * 0.25;
      this.shakeX = (rx + imp.shakeDirX * 0.65) * amp;
      this.shakeY = (ry + imp.shakeDirY * 0.65) * amp;
    } else {
      this.shakeX = 0;
      this.shakeY = 0;
    }
  }

  private drawTerminalChrome(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    pal: ResolvedPalette,
    nowSec: number,
  ): void {
    // Left code editor gutter with scrolling monospace line numbers & diff bar ticks
    if (this.settings.showLineNumbers) {
      const gutterW = 54;
      ctx.fillStyle = pal.gutterBg;
      ctx.fillRect(ARENA_MIN_X, ARENA_MIN_Y, gutterW, ARENA_HEIGHT);

      ctx.strokeStyle = pal.gutterBorder;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(ARENA_MIN_X + gutterW, ARENA_MIN_Y);
      ctx.lineTo(ARENA_MIN_X + gutterW, ARENA_MIN_Y + ARENA_HEIGHT);
      ctx.stroke();

      const lineH = 28;
      const scrollPx = (nowSec * 14) % lineH;
      const baseLine = Math.floor((nowSec * 14) / lineH);

      ctx.save();
      ctx.beginPath();
      ctx.rect(ARENA_MIN_X, ARENA_MIN_Y, gutterW, ARENA_HEIGHT);
      ctx.clip();

      ctx.font = `11px ${FONT_MONO}`;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';

      const rows = Math.ceil(ARENA_HEIGHT / lineH) + 2;
      for (let i = 0; i < rows; i++) {
        const y = ARENA_MIN_Y + i * lineH - scrollPx + 14;
        const ln = ((baseLine + i) % 999) + 1;
        const lnStr = ln < 10 ? `00${ln}` : ln < 100 ? `0${ln}` : String(ln);
        const mod = ln % 17;
        if (mod === 3 || mod === 11) {
          ctx.fillStyle = pal.diffPlus;
          ctx.fillRect(ARENA_MIN_X + gutterW - 4, y - 9, 3, 18);
        } else if (mod === 7) {
          ctx.fillStyle = pal.diffMinus;
          ctx.fillRect(ARENA_MIN_X + gutterW - 4, y - 9, 3, 18);
        }
        ctx.fillStyle = mod === 0 ? pal.gutterAccent : pal.gutterText;
        ctx.fillText(lnStr, ARENA_MIN_X + gutterW - 9, y);
      }
      ctx.restore();
    }

    // Subtle top terminal editor buffer comment line
    const biomeLabel =
      pal.megacave
        ? '// megacave.wenyan — 不贅・速斷・守核'
        : state.biome === 'node_modules_abyss'
          ? '// node_modules_abyss.ts — depth: 99,412 pkgs'
          : state.biome === 'ai_slop_singularity'
            ? '// singularity.ts — while (true) { ship(); }'
            : '// legacy_monolith.ts — PROD CORE [1440×900]';
    ctx.font = `12px ${FONT_MONO}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillStyle = pal.headerText;
    ctx.fillText(biomeLabel, ARENA_MIN_X + 68, ARENA_MIN_Y + 12);

    ctx.textAlign = 'right';
    ctx.fillText(`SEED:${state.seed >>> 0}  W:${state.wave}`, ARENA_HALF_W - 20, ARENA_MIN_Y + 12);
  }

  private drawArenaFrame(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    pal: ResolvedPalette,
    nowSec: number,
  ): void {
    const alarm = state.pagerAlarmActive;
    const pulse = this.settings.reducedFx ? 0.45 : Math.sin(nowSec * 9) * 0.5 + 0.5;
    const glowCol = alarm ? pal.roles.bug : pal.wallGlow;

    // Outer recessed bezel
    ctx.strokeStyle = pal.wallOuter;
    ctx.lineWidth = 10;
    ctx.strokeRect(ARENA_MIN_X - 4, ARENA_MIN_Y - 4, ARENA_WIDTH + 8, ARENA_HEIGHT + 8);

    // Inner metallic / parchment rim
    ctx.strokeStyle = pal.wallInner;
    ctx.lineWidth = 4;
    ctx.strokeRect(ARENA_MIN_X, ARENA_MIN_Y, ARENA_WIDTH, ARENA_HEIGHT);

    // Crisp luminous accent hairline
    ctx.strokeStyle = hexToRgba(glowCol, alarm ? 0.55 + pulse * 0.4 : 0.42);
    ctx.lineWidth = 1.6;
    ctx.strokeRect(ARENA_MIN_X + 3, ARENA_MIN_Y + 3, ARENA_WIDTH - 6, ARENA_HEIGHT - 6);

    // Corner L-brackets
    ctx.strokeStyle = alarm ? pal.roles.bug : pal.wallCorner;
    ctx.lineWidth = 3;
    const cl = 32;
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        const cx = sx * ARENA_HALF_W;
        const cy = sy * ARENA_HALF_H;
        ctx.beginPath();
        ctx.moveTo(cx - sx * cl, cy);
        ctx.lineTo(cx, cy);
        ctx.lineTo(cx, cy - sy * cl);
        ctx.stroke();
      }
    }
  }

  private renderLightmap(state: GameState, pal: ResolvedPalette, nowSec: number): void {
    const lm = this.lighting;
    lm.begin(pal);

    // Prod Core glowing hearth
    const corePct = state.core.hp / Math.max(1, state.core.maxHp);
    const coreGlowKind: GlowKind =
      corePct <= 0.3 || state.pagerAlarmActive
        ? 'danger'
        : pal.megacave
          ? 'jade'
          : corePct <= 0.58
            ? 'amber'
            : 'core';
    const corePulse = 1 + Math.sin(nowSec * (coreGlowKind === 'danger' ? 10 : 3)) * 0.08;
    lm.addGlow(
      this.textures,
      coreGlowKind,
      (0 - this.camX) * this.effectiveZoom + this.viewW * 0.5 + this.shakeX,
      (0 - this.camY) * this.effectiveZoom + this.viewH * 0.5 + this.shakeY,
      (165 + state.core.bonfireHeat * 0.8) * corePulse * this.effectiveZoom,
      coreGlowKind === 'danger' ? 0.72 : 0.62,
    );

    // Active hero aura
    const hero = state.heroes[state.activeHero];
    const hKind: GlowKind = hero.id === 'caveman' ? 'amber' : hero.id === 'megacave' ? 'jade' : 'cyan';
    this.lightAddBound(hKind, hero.pos.x, hero.pos.y, hero.chargeReady ? 128 : 95, hero.chargeReady ? 0.65 : 0.44);

    // Active defense sockets soft accent pools
    for (let i = 0; i < state.core.sockets.length; i++) {
      const sk = state.core.sockets[i];
      if (!sk.kind || !sk.active) continue;
      const gKind: GlowKind =
        sk.kind === 'test_summary' ? 'emerald' : sk.kind === 'wait_for' ? 'blue' : sk.kind === 'json_peek' ? 'gold' : 'violet';
      this.lightAddBound(gKind, sk.pos.x, sk.pos.y, 58, 0.34);
    }

    // Active boss aura
    if (state.boss && state.boss.active && !state.boss.defeated) {
      const bKind: GlowKind =
        state.boss.kind === 'infinite_loop_singularity'
          ? 'magenta'
          : state.boss.kind === 'spaghetti_leviathan'
            ? 'emerald'
            : state.boss.kind === 'calendar_335'
              ? 'gold'
              : 'amber';
      this.lightAddBound(bKind, state.boss.pos.x, state.boss.pos.y, state.boss.radius * 2.8, 0.52);
    }

    // High-value pickups (<input type="date">, warm_cache, commit_shard)
    for (let i = 0; i < state.pickups.length; i++) {
      const p = state.pickups[i];
      if (p.kind === 'native_date') {
        this.lightAddBound('gold', p.pos.x, p.pos.y, 72, 0.68);
      } else if (p.kind === 'warm_cache') {
        this.lightAddBound('amber', p.pos.x, p.pos.y, 44, 0.38);
      } else if (p.kind === 'hp_coffee') {
        this.lightAddBound('emerald', p.pos.x, p.pos.y, 38, 0.32);
      }
    }

    // FX beams & expanding rings
    this.fx.stampLights(this.lightAddBound);
  }

  private drawCanvas2DOverlays(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    pal: ResolvedPalette,
    lowDanger: number,
    alarmPulse: number,
    fakeVictoryActive: boolean,
    nowSec: number,
  ): void {
    // Baked soft corner vignette mask
    ctx.save();
    ctx.globalAlpha = pal.vignetteStrength * 0.85;
    ctx.drawImage(this.textures.vignetteMask, 0, 0, w, h);
    ctx.restore();

    if (lowDanger > 0.1) {
      ctx.save();
      ctx.strokeStyle = hexToRgba(pal.roles.bug, (0.28 + alarmPulse * 0.4) * lowDanger);
      ctx.lineWidth = 10 + alarmPulse * 8;
      ctx.strokeRect(0, 0, w, h);
      ctx.restore();
    }

    if (fakeVictoryActive) {
      this.drawFakeVictoryBars(ctx, w, h, nowSec);
    }
  }

  private drawFakeVictoryBars(ctx: CanvasRenderingContext2D, w: number, h: number, nowSec: number): void {
    // Crisp magenta/cyan glitch tear stripes for fake-victory moment
    for (let i = 0; i < 6; i++) {
      const y = ((Math.sin(nowSec * 19 + i * 3.1) * 0.5 + 0.5) * h) | 0;
      const bh = 3 + ((i * 5) % 9);
      ctx.fillStyle = i % 2 === 0 ? 'rgba(244, 114, 182, 0.24)' : 'rgba(103, 232, 249, 0.22)';
      ctx.fillRect(0, y, w, bh);
    }
  }

  dispose(): void {
    if (this.postFx) {
      this.postFx.dispose();
      this.postFx = null;
    }
    this.lighting.dispose();
    disposeTextureCache(this.textures);
    if (this.sceneCanvas !== this.displayCanvas) {
      this.sceneCanvas.width = 1;
      this.sceneCanvas.height = 1;
    }
    this.enemyById.clear();
    this.enemySortBuf.length = 0;
    this.displayCtx = null;
  }
}
