/**
 * Zero-GC ring-buffer pooled visual effects engine:
 *   - 640 particles (sparks, basalt rocks, cyan shards, ink strokes, +/- diff scraps, runes)
 *   - 16 weapon slash smear arcs
 *   - 24 expanding shockwave rings
 *   - 48 ephemeral beams / chain lightning arcs
 *   - 128 persistent fading floor decals (scorch, craters, +/-, runes, // TODO, LGTM)
 *   - 64 floating monospace damage/status popups
 *   - Duo Ultimate cinematic renderer (diff-lines + LGTM monolith drop + "397 -> 1")
 *   - Camera/Post-FX impulse accumulators (shake, zoom punch, aberration, ripple, flash)
 */

import {
  FONT_MONO,
  FONT_SANS,
  MAX_BEAMS,
  MAX_DECALS,
  MAX_PARTICLES,
} from '../core/constants';
import type {
  BeamFx,
  BeamStyle,
  ColorRole,
  DecalHint,
  DecalKind,
  GameEvent,
  GameState,
  RenderSettings,
} from '../core/types';
import { getRoleColor, getRoleCore, hexToRgba, type ResolvedPalette } from './palette';

export type ParticleKind =
  | 'spark'
  | 'rock'
  | 'shard'
  | 'ink'
  | 'diff_plus'
  | 'diff_minus'
  | 'steam'
  | 'dot'
  | 'rune';

interface Particle {
  active: boolean;
  kind: ParticleKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  rot: number;
  vrot: number;
  life: number;
  maxLife: number;
  drag: number;
  gravity: number;
  color: string;
  coreColor: string;
  glyph: string;
}

interface SmearArc {
  active: boolean;
  x: number;
  y: number;
  angle: number;
  sweep: number;
  radius: number;
  thickness: number;
  color: string;
  coreColor: string;
  dir: number;
  life: number;
  maxLife: number;
}

interface ShockRing {
  active: boolean;
  x: number;
  y: number;
  startR: number;
  endR: number;
  thickness: number;
  color: string;
  dashed: boolean;
  life: number;
  maxLife: number;
}

interface EphemeralBeam {
  active: boolean;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  width: number;
  style: BeamStyle;
  colorRole: ColorRole;
  life: number;
  maxLife: number;
  seed: number;
}

interface DecalSlot {
  active: boolean;
  x: number;
  y: number;
  angle: number;
  scale: number;
  kind: DecalKind;
  text: string;
  life: number;
  maxLife: number;
  seed: number;
}

interface FloatingText {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  text: string;
  color: string;
  outline: string;
  size: number;
  bold: boolean;
  life: number;
  maxLife: number;
  scalePop: number;
  hasPill: boolean;
}

function isFiniteNum(v: number): boolean {
  return typeof v === 'number' && Number.isFinite(v);
}

interface BatchBucket {
  indices: number[];
  active: boolean;
}

export interface FxImpulses {
  shakeMag: number;
  shakeTimer: number;
  shakeMaxTimer: number;
  shakeDirX: number;
  shakeDirY: number;
  zoomPunch: number;
  aberration: number;
  rippleWorldX: number;
  rippleWorldY: number;
  rippleStrength: number;
  rippleRadius: number;
  flashHex: string;
  flashAlpha: number;
}

const RUNE_GLYPHS = ['故', '則', '不', '非'];

export class FxSystem {
  private particles: Particle[] = [];
  private particleCursor = 0;

  // Reusable zero-GC particle batching buckets keyed by (kind/color/alphaBand)
  private sparkBatches = new Map<string, BatchBucket>();
  private polyBatches = new Map<string, BatchBucket>();
  private circleBatches = new Map<string, BatchBucket>();
  private diffPlusIndices: number[] = [];
  private diffMinusIndices: number[] = [];
  private runeIndices: number[] = [];

  private smears: SmearArc[] = [];
  private smearCursor = 0;

  private rings: ShockRing[] = [];
  private ringCursor = 0;

  private beams: EphemeralBeam[] = [];
  private beamCursor = 0;

  private decals: DecalSlot[] = [];
  private decalCursor = 0;

  private popups: FloatingText[] = [];
  private popupCursor = 0;

  private prngState = 0x1337beef;
  private lastUltPhase = 0;
  private ultLabel = '397 → 1';

  readonly impulses: FxImpulses = {
    shakeMag: 0,
    shakeTimer: 0,
    shakeMaxTimer: 0.001,
    shakeDirX: 0,
    shakeDirY: 0,
    zoomPunch: 0,
    aberration: 0,
    rippleWorldX: 0,
    rippleWorldY: 0,
    rippleStrength: 0,
    rippleRadius: 0,
    flashHex: '#FFFFFF',
    flashAlpha: 0,
  };

  particlesActiveCount = 0;
  decalsActiveCount = 0;
  beamsActiveCount = 0;

  constructor() {
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({
        active: false,
        kind: 'spark',
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        size: 3,
        rot: 0,
        vrot: 0,
        life: 0,
        maxLife: 0.4,
        drag: 3,
        gravity: 0,
        color: '#FFFFFF',
        coreColor: '#FFFFFF',
        glyph: '',
      });
    }
    for (let i = 0; i < 16; i++) {
      this.smears.push({
        active: false,
        x: 0,
        y: 0,
        angle: 0,
        sweep: 1.8,
        radius: 64,
        thickness: 14,
        color: '#F0A63C',
        coreColor: '#FEF3C7',
        dir: 1,
        life: 0,
        maxLife: 0.22,
      });
    }
    for (let i = 0; i < 24; i++) {
      this.rings.push({
        active: false,
        x: 0,
        y: 0,
        startR: 12,
        endR: 96,
        thickness: 3,
        color: '#FFFFFF',
        dashed: false,
        life: 0,
        maxLife: 0.35,
      });
    }
    for (let i = 0; i < MAX_BEAMS; i++) {
      this.beams.push({
        active: false,
        x1: 0,
        y1: 0,
        x2: 0,
        y2: 0,
        width: 4,
        style: 'one_liner',
        colorRole: 'ponytail',
        life: 0,
        maxLife: 0.16,
        seed: i * 97,
      });
    }
    for (let i = 0; i < MAX_DECALS; i++) {
      this.decals.push({
        active: false,
        x: 0,
        y: 0,
        angle: 0,
        scale: 1,
        kind: 'scorch',
        text: '',
        life: 0,
        maxLife: 10,
        seed: i * 31,
      });
    }
    for (let i = 0; i < 64; i++) {
      this.popups.push({
        active: false,
        x: 0,
        y: 0,
        vx: 0,
        vy: -40,
        text: '',
        color: '#FFFFFF',
        outline: '#090b10',
        size: 14,
        bold: true,
        life: 0,
        maxLife: 0.7,
        scalePop: 1,
        hasPill: false,
      });
    }
  }

  private rand(): number {
    let s = (this.prngState + 0x6d2b79f5) | 0;
    this.prngState = s;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  private randRange(min: number, max: number): number {
    return min + (max - min) * this.rand();
  }

  reset(): void {
    for (let i = 0; i < this.particles.length; i++) this.particles[i].active = false;
    for (let i = 0; i < this.smears.length; i++) this.smears[i].active = false;
    for (let i = 0; i < this.rings.length; i++) this.rings[i].active = false;
    for (let i = 0; i < this.beams.length; i++) this.beams[i].active = false;
    for (let i = 0; i < this.decals.length; i++) this.decals[i].active = false;
    for (let i = 0; i < this.popups.length; i++) this.popups[i].active = false;
    this.impulses.shakeMag = 0;
    this.impulses.shakeTimer = 0;
    this.impulses.zoomPunch = 0;
    this.impulses.aberration = 0;
    this.impulses.rippleStrength = 0;
    this.impulses.flashAlpha = 0;
    this.lastUltPhase = 0;
  }

  spawnParticle(
    kind: ParticleKind,
    x: number,
    y: number,
    vx: number,
    vy: number,
    size: number,
    maxLife: number,
    color: string,
    coreColor = '#FFFFFF',
    drag = 3.2,
    gravity = 0,
    glyph = '',
  ): void {
    if (
      !isFiniteNum(x) ||
      !isFiniteNum(y) ||
      !isFiniteNum(vx) ||
      !isFiniteNum(vy) ||
      !isFiniteNum(size) ||
      size <= 0 ||
      !isFiniteNum(maxLife) ||
      maxLife <= 0
    ) {
      return;
    }
    const p = this.particles[this.particleCursor];
    this.particleCursor = (this.particleCursor + 1) % this.particles.length;
    p.active = true;
    p.kind = kind;
    p.x = x;
    p.y = y;
    p.vx = vx;
    p.vy = vy;
    p.size = size;
    p.rot = this.randRange(0, Math.PI * 2);
    p.vrot = this.randRange(-9, 9);
    p.life = maxLife;
    p.maxLife = maxLife;
    p.drag = isFiniteNum(drag) ? Math.max(0, drag) : 0;
    p.gravity = isFiniteNum(gravity) ? gravity : 0;
    p.color = color;
    p.coreColor = coreColor;
    p.glyph = glyph;
  }

  spawnBurst(
    kind: ParticleKind,
    x: number,
    y: number,
    count: number,
    speedMin: number,
    speedMax: number,
    sizeMin: number,
    sizeMax: number,
    lifeMin: number,
    lifeMax: number,
    color: string,
    coreColor: string,
    reducedFx: boolean,
    gravity = 0,
    drag = 3.4,
  ): void {
    if (
      !isFiniteNum(x) ||
      !isFiniteNum(y) ||
      !isFiniteNum(count) ||
      count <= 0 ||
      !isFiniteNum(speedMin) ||
      !isFiniteNum(speedMax) ||
      !isFiniteNum(sizeMin) ||
      !isFiniteNum(sizeMax) ||
      !isFiniteNum(lifeMin) ||
      !isFiniteNum(lifeMax) ||
      lifeMax <= 0
    ) {
      return;
    }
    const n = reducedFx ? Math.max(1, Math.ceil(count * 0.4)) : count;
    for (let i = 0; i < n; i++) {
      const a = this.randRange(0, Math.PI * 2);
      const spd = this.randRange(speedMin, speedMax);
      const glyph = kind === 'rune' ? RUNE_GLYPHS[i % RUNE_GLYPHS.length] : '';
      this.spawnParticle(
        kind,
        x + this.randRange(-4, 4),
        y + this.randRange(-4, 4),
        Math.cos(a) * spd,
        Math.sin(a) * spd,
        this.randRange(sizeMin, sizeMax),
        this.randRange(lifeMin, lifeMax),
        color,
        coreColor,
        drag,
        gravity,
        glyph,
      );
    }
  }

  spawnSmear(
    x: number,
    y: number,
    angle: number,
    sweep: number,
    radius: number,
    thickness: number,
    color: string,
    coreColor: string,
    dir: number,
    maxLife = 0.2,
  ): void {
    if (
      !isFiniteNum(x) ||
      !isFiniteNum(y) ||
      !isFiniteNum(angle) ||
      !isFiniteNum(sweep) ||
      !isFiniteNum(radius) ||
      radius <= 0 ||
      !isFiniteNum(thickness) ||
      thickness <= 0 ||
      !isFiniteNum(maxLife) ||
      maxLife <= 0
    ) {
      return;
    }
    const s = this.smears[this.smearCursor];
    this.smearCursor = (this.smearCursor + 1) % this.smears.length;
    s.active = true;
    s.x = x;
    s.y = y;
    s.angle = angle;
    s.sweep = sweep;
    s.radius = radius;
    s.thickness = thickness;
    s.color = color;
    s.coreColor = coreColor;
    s.dir = dir >= 0 ? 1 : -1;
    s.life = maxLife;
    s.maxLife = maxLife;
  }

  spawnRing(
    x: number,
    y: number,
    startR: number,
    endR: number,
    thickness: number,
    color: string,
    maxLife = 0.35,
    dashed = false,
  ): void {
    if (
      !isFiniteNum(x) ||
      !isFiniteNum(y) ||
      !isFiniteNum(startR) ||
      !isFiniteNum(endR) ||
      !isFiniteNum(thickness) ||
      thickness <= 0 ||
      !isFiniteNum(maxLife) ||
      maxLife <= 0
    ) {
      return;
    }
    const r = this.rings[this.ringCursor];
    this.ringCursor = (this.ringCursor + 1) % this.rings.length;
    r.active = true;
    r.x = x;
    r.y = y;
    r.startR = Math.max(0, startR);
    r.endR = Math.max(0, endR);
    r.thickness = thickness;
    r.color = color;
    r.dashed = dashed;
    r.life = maxLife;
    r.maxLife = maxLife;
  }

  spawnBeam(
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    width: number,
    style: BeamStyle,
    colorRole: ColorRole,
    maxLife = 0.16,
  ): void {
    if (
      !isFiniteNum(x1) ||
      !isFiniteNum(y1) ||
      !isFiniteNum(x2) ||
      !isFiniteNum(y2) ||
      !isFiniteNum(width) ||
      width <= 0 ||
      !isFiniteNum(maxLife) ||
      maxLife <= 0
    ) {
      return;
    }
    const b = this.beams[this.beamCursor];
    this.beamCursor = (this.beamCursor + 1) % this.beams.length;
    b.active = true;
    b.x1 = x1;
    b.y1 = y1;
    b.x2 = x2;
    b.y2 = y2;
    b.width = width;
    b.style = style;
    b.colorRole = colorRole;
    b.life = maxLife;
    b.maxLife = maxLife;
    b.seed = (this.rand() * 10000) | 0;
  }

  spawnDecal(kind: DecalKind, x: number, y: number, angle: number, scale: number, text = '', maxLife = 14): void {
    if (
      !isFiniteNum(x) ||
      !isFiniteNum(y) ||
      !isFiniteNum(angle) ||
      !isFiniteNum(scale) ||
      scale <= 0 ||
      !isFiniteNum(maxLife) ||
      maxLife <= 0
    ) {
      return;
    }
    const d = this.decals[this.decalCursor];
    this.decalCursor = (this.decalCursor + 1) % this.decals.length;
    d.active = true;
    d.kind = kind;
    d.x = x;
    d.y = y;
    d.angle = angle;
    d.scale = scale;
    d.text = text;
    d.life = maxLife;
    d.maxLife = maxLife;
    d.seed = (this.rand() * 10000) | 0;
  }

  spawnPopup(
    x: number,
    y: number,
    text: string,
    color: string,
    size = 14,
    maxLife = 0.72,
    bold = true,
    vy = -52,
    scalePop = 1.25,
    hasPill = false,
  ): void {
    if (
      !isFiniteNum(x) ||
      !isFiniteNum(y) ||
      !isFiniteNum(size) ||
      size <= 0 ||
      !isFiniteNum(maxLife) ||
      maxLife <= 0 ||
      !isFiniteNum(vy) ||
      !isFiniteNum(scalePop)
    ) {
      return;
    }

    let px = x + (hasPill ? 0 : this.randRange(-10, 10));
    let py = y + (hasPill ? 0 : this.randRange(-6, 4));
    const estHalfW = Math.max(26, text.length * size * 0.34);

    // Stagger vertically against nearby active popups so TAG ASSIST!, SHATTER!, and boss banners never collide.
    for (let pass = 0; pass < 3; pass++) {
      let moved = false;
      for (let i = 0; i < this.popups.length; i++) {
        const other = this.popups[i];
        if (!other.active) continue;
        const otherHalfW = Math.max(26, other.text.length * other.size * 0.34);
        const minGapX = Math.max(44, estHalfW + otherHalfW - 8);
        const minGapY = Math.max(20, (size + other.size) * 0.78 + (hasPill || other.hasPill ? 8 : 2));
        if (Math.abs(other.x - px) < minGapX && Math.abs(other.y - py) < minGapY) {
          py = py >= 140 ? other.y + minGapY : other.y - minGapY;
          moved = true;
        }
      }
      if (!moved) break;
    }

    const p = this.popups[this.popupCursor];
    this.popupCursor = (this.popupCursor + 1) % this.popups.length;
    p.active = true;
    p.x = px;
    p.y = py;
    p.vx = hasPill ? 0 : this.randRange(-16, 16);
    p.vy = vy;
    p.text = text;
    p.color = color;
    p.outline = '#05070a';
    p.size = size;
    p.bold = bold;
    p.life = maxLife;
    p.maxLife = maxLife;
    p.scalePop = scalePop;
    p.hasPill = hasPill;
  }

  addShake(intensity: number, duration: number, dirX = 0, dirY = 0): void {
    if (intensity >= this.impulses.shakeMag || this.impulses.shakeTimer <= 0.02) {
      this.impulses.shakeMag = Math.min(26, Math.max(this.impulses.shakeMag, intensity));
      this.impulses.shakeTimer = Math.max(this.impulses.shakeTimer, duration);
      this.impulses.shakeMaxTimer = Math.max(0.05, this.impulses.shakeTimer);
      this.impulses.shakeDirX = dirX;
      this.impulses.shakeDirY = dirY;
    }
  }

  addFlash(hex: string, alpha: number, reducedFx: boolean): void {
    const capped = reducedFx ? alpha * 0.25 : alpha;
    if (capped > this.impulses.flashAlpha) {
      this.impulses.flashHex = hex;
      this.impulses.flashAlpha = Math.min(0.68, capped);
    }
  }

  addRipple(wx: number, wy: number, strength: number, reducedFx: boolean): void {
    if (reducedFx) return;
    if (strength >= this.impulses.rippleStrength * 0.7) {
      this.impulses.rippleWorldX = wx;
      this.impulses.rippleWorldY = wy;
      this.impulses.rippleStrength = Math.min(1, strength);
      this.impulses.rippleRadius = 0.01;
    }
  }

  addAberration(amount: number, reducedFx: boolean): void {
    if (reducedFx) return;
    this.impulses.aberration = Math.min(1, Math.max(this.impulses.aberration, amount));
  }

  ingestEvents(
    events: readonly GameEvent[],
    state: GameState,
    pal: ResolvedPalette,
    settings: RenderSettings,
  ): void {
    const reduced = settings.reducedFx;
    const showDmg = settings.showDamageNumbers;

    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      switch (ev.type) {
        case 'HIT': {
          const col = getRoleColor(pal, ev.colorRole);
          const core = getRoleCore(pal, ev.colorRole);
          this.spawnBurst(
            ev.isArmor ? 'rock' : 'spark',
            ev.pos.x,
            ev.pos.y,
            ev.crit ? 10 : 5,
            60,
            ev.crit ? 260 : 170,
            2,
            ev.crit ? 5 : 3.5,
            0.16,
            0.34,
            ev.crit ? pal.roles.gold : col,
            core,
            reduced,
            ev.isArmor ? 190 : 0,
          );
          if (showDmg && ev.amount > 0) {
            const label = ev.crit ? `${Math.round(ev.amount)}!` : `${Math.round(ev.amount)}`;
            const colText = ev.isShield
              ? pal.roles.nit
              : ev.isArmor
                ? pal.roles.neutral
                : ev.crit
                  ? pal.roles.gold
                  : pal.roles.chalk;
            this.spawnPopup(
              ev.pos.x,
              ev.pos.y - 12,
              label,
              colText,
              ev.crit ? 17 : 12,
              ev.crit ? 0.78 : 0.56,
              ev.crit,
              ev.crit ? -68 : -44,
              ev.crit ? 1.45 : 1.15,
            );
          }
          if (ev.crit) {
            this.impulses.zoomPunch = Math.min(0.055, this.impulses.zoomPunch + 0.012);
            this.addAberration(0.22, reduced);
          }
          break;
        }

        case 'KILL': {
          const isBoss = Boolean(ev.bossKind);
          const killCol = isBoss
            ? pal.roles.gold
            : ev.oneLiner
              ? pal.roles.ponytail
              : ev.compressed
                ? pal.roles.caveman
                : pal.biomeAccent;
          this.spawnBurst(
            ev.oneLiner ? 'shard' : 'rock',
            ev.pos.x,
            ev.pos.y,
            isBoss ? 48 : ev.oneLiner ? 16 : 12,
            70,
            isBoss ? 420 : 250,
            3,
            isBoss ? 9 : 6,
            0.28,
            isBoss ? 0.95 : 0.58,
            killCol,
            '#FFFFFF',
            reduced,
            160,
          );
          // Diff scraps (+ / -) fluttering off deleted bloat!
          this.spawnBurst(
            this.rand() > 0.35 ? 'diff_minus' : 'diff_plus',
            ev.pos.x,
            ev.pos.y,
            isBoss ? 18 : 4,
            45,
            isBoss ? 220 : 125,
            11,
            isBoss ? 18 : 13,
            0.55,
            isBoss ? 1.25 : 0.92,
            pal.diffMinus,
            pal.diffPlus,
            reduced,
            85,
            2.1,
          );
          this.spawnRing(
            ev.pos.x,
            ev.pos.y,
            isBoss ? 20 : 8,
            isBoss ? 210 : 48,
            isBoss ? 7 : 2.5,
            killCol,
            isBoss ? 0.65 : 0.28,
          );
          this.spawnDecal(
            ev.compressed ? 'crack' : ev.oneLiner ? 'minus' : 'scorch',
            ev.pos.x,
            ev.pos.y,
            this.randRange(0, Math.PI * 2),
            isBoss ? 2.4 : 0.85 + this.randRange(0, 0.35),
            ev.oneLiner ? '-1' : '',
            isBoss ? 22 : 12,
          );
          if (isBoss) {
            this.addShake(16, 0.55);
            this.addFlash(pal.roles.gold, 0.38, reduced);
            this.addRipple(ev.pos.x, ev.pos.y, 0.95, reduced);
            this.addAberration(0.75, reduced);
            this.spawnPopup(ev.pos.x, ev.pos.y - 26, 'SHIPPED!', pal.roles.gold, 28, 1.35, true, -38, 1.6);
          } else if (ev.oneLiner && showDmg) {
            this.spawnPopup(ev.pos.x, ev.pos.y - 18, '1-LINE', pal.roles.ponytail, 12, 0.65, true, -56, 1.3);
          }
          break;
        }

        case 'MARK': {
          if (ev.linted) {
            this.spawnRing(ev.pos.x, ev.pos.y, 28, 14, 2, pal.roles.ponytail, 0.22, true);
          }
          break;
        }

        case 'SHATTER': {
          this.spawnRing(ev.pos.x, ev.pos.y, 12, Math.max(70, ev.radius), 5.5, pal.roles.caveman, 0.38);
          this.spawnRing(ev.pos.x, ev.pos.y, 8, Math.max(54, ev.radius * 0.72), 2.5, '#FFFFFF', 0.26, true);
          this.spawnBurst('shard', ev.pos.x, ev.pos.y, 22, 120, 360, 4, 8, 0.25, 0.55, pal.roles.ponytail, '#FFFFFF', reduced, 90);
          this.spawnBurst('rock', ev.pos.x, ev.pos.y, 12, 90, 290, 4, 9, 0.3, 0.6, pal.roles.caveman, pal.roleCore.caveman, reduced, 220);
          this.spawnDecal('crack', ev.pos.x, ev.pos.y, this.randRange(0, Math.PI * 2), 1.5, '', 18);
          this.addShake(9, 0.24);
          this.addRipple(ev.pos.x, ev.pos.y, 0.65, reduced);
          this.addAberration(0.45, reduced);
          this.impulses.zoomPunch = Math.min(0.06, this.impulses.zoomPunch + 0.024);
          this.spawnPopup(
            ev.pos.x,
            ev.pos.y - 28,
            ev.chainCount > 1 ? `SHATTER ×${ev.chainCount}` : 'SHATTER!',
            pal.roles.gold,
            19,
            0.95,
            true,
            -50,
            1.45,
          );
          break;
        }

        case 'COMPRESS': {
          this.spawnRing(ev.pos.x, ev.pos.y, 34, 12, 2.5, pal.roles.caveman, 0.26);
          if (showDmg) {
            this.spawnPopup(ev.pos.x, ev.pos.y - 16, `-${Math.round(ev.ratio * 100)}%`, pal.roles.caveman, 13, 0.65, true, -48, 1.2);
          }
          break;
        }

        case 'SWAP': {
          const toCol = ev.to === 'caveman' ? pal.roles.caveman : ev.to === 'megacave' ? pal.roles.megacave : pal.roles.ponytail;
          this.spawnRing(ev.pos.x, ev.pos.y, 8, 72, 4, toCol, 0.32);
          this.spawnBurst('spark', ev.pos.x, ev.pos.y, 16, 80, 260, 2.5, 5, 0.18, 0.42, toCol, '#FFFFFF', reduced);
          this.addFlash(toCol, 0.12, reduced);
          // Stagger well above SHATTER! (-28) so simultaneous swap-assist & shatter never overlap.
          this.spawnPopup(ev.pos.x, ev.pos.y - 54, ev.assistTriggered ? 'TAG ASSIST!' : 'TAG!', toCol, 15, 0.78, true, -58, 1.32);
          break;
        }

        case 'DASH': {
          const col = ev.hero === 'caveman' ? pal.roles.caveman : ev.hero === 'megacave' ? pal.roles.megacave : pal.roles.ponytail;
          this.spawnBeam(ev.from.x, ev.from.y, ev.to.x, ev.to.y, 12, 'glint', ev.hero, 0.2);
          this.spawnBurst(
            ev.hero === 'megacave' ? 'rune' : 'spark',
            ev.from.x,
            ev.from.y,
            8,
            30,
            140,
            3,
            7,
            0.2,
            0.42,
            col,
            '#FFFFFF',
            reduced,
          );
          if (ev.yagniDecoy) {
            this.spawnDecal('todo', ev.from.x, ev.from.y, 0, 1.0, 'YAGNI', 2.4);
          }
          break;
        }

        case 'ALT_SKILL': {
          if (ev.kind === 'trim') {
            const hero = state.heroes[ev.hero];
            this.spawnSmear(ev.pos.x, ev.pos.y, hero.facing, 1.5, 118, 22, pal.roles.caveman, '#FEF3C7', 1, 0.28);
            this.spawnRing(ev.pos.x, ev.pos.y, 20, 130, 3, pal.roles.caveman, 0.3, true);
            this.spawnPopup(ev.pos.x, ev.pos.y - 26, 'trim-2', pal.roles.caveman, 13, 0.72, true, -42, 1.25);
          } else if (ev.kind === 'rune_burst') {
            this.spawnBurst('rune', ev.pos.x, ev.pos.y, 12, 90, 240, 14, 22, 0.45, 0.85, pal.roles.megacave, pal.decalParchment, reduced);
            this.spawnRing(ev.pos.x, ev.pos.y, 14, 145, 4, pal.roles.megacave, 0.36);
            this.spawnDecal('rune', ev.pos.x, ev.pos.y, 0, 1.4, RUNE_GLYPHS[state.heroes.megacave.runeCycleIndex % 4], 8);
          } else {
            this.spawnRing(ev.pos.x, ev.pos.y, 12, 68, 2.5, pal.roles.risk, 0.28, true);
            this.spawnPopup(ev.pos.x, ev.pos.y - 26, 'shortcut:', pal.roles.risk, 13, 0.72, true, -38, 1.15);
          }
          break;
        }

        case 'ULT': {
          this.ultLabel = ev.label || '397 → 1';
          if (ev.phase === 1) {
            this.addFlash(pal.roles.ponytail, 0.25, reduced);
            this.addAberration(0.55, reduced);
            this.spawnRing(ev.pos.x, ev.pos.y, 320, 38, 5, pal.roles.ponytail, 0.42);
            this.spawnBurst('diff_minus', ev.pos.x, ev.pos.y, 24, 120, 340, 14, 22, 0.55, 1.1, pal.diffMinus, pal.diffPlus, reduced, 40, 1.6);
          } else if (ev.phase === 2) {
            this.addShake(20, 0.55, 0, 1);
            this.addFlash(pal.roles.caveman, 0.36, reduced);
            this.addRipple(ev.pos.x, ev.pos.y, 1.0, reduced);
            this.addAberration(0.8, reduced);
            this.impulses.zoomPunch = 0.065;
            this.spawnRing(ev.pos.x, ev.pos.y, 24, 340, 11, pal.roles.gold, 0.52);
            this.spawnRing(ev.pos.x, ev.pos.y, 16, 260, 4.5, '#FFFFFF', 0.36, true);
            this.spawnBurst('rock', ev.pos.x, ev.pos.y, 36, 140, 460, 4, 11, 0.35, 0.9, pal.roles.caveman, '#FEF3C7', reduced, 240);
            this.spawnDecal('lgtm', ev.pos.x, ev.pos.y, this.randRange(-0.18, 0.18), 2.1, 'LGTM', 22);
            this.spawnDecal('crack', ev.pos.x, ev.pos.y, 0, 2.8, '', 26);
          }
          break;
        }

        case 'PROJECTILE_CLEAR': {
          this.spawnRing(ev.pos.x, ev.pos.y, 14, Math.max(80, ev.radius), 3, pal.roles.emerald, 0.32);
          if (ev.count > 0 && showDmg) {
            this.spawnPopup(ev.pos.x, ev.pos.y - 22, `SNIP ×${ev.count}`, pal.roles.emerald, 14, 0.72, true, -50, 1.25);
          }
          break;
        }

        case 'CORE_HIT': {
          this.addShake(7, 0.22);
          this.addFlash(pal.roles.bug, 0.22, reduced);
          this.addAberration(0.35, reduced);
          this.spawnBurst('spark', ev.pos.x, ev.pos.y, 14, 80, 250, 3, 6, 0.22, 0.5, pal.roles.bug, '#FEE2E2', reduced);
          this.spawnRing(ev.pos.x, ev.pos.y, 40, 92, 4, pal.roles.bug, 0.3);
          break;
        }

        case 'CORE_SOCKET': {
          if (ev.targetPos) {
            const style: BeamStyle = ev.kind === 'first_error' ? 'tesla' : ev.kind === 'test_summary' ? 'linter' : 'review_link';
            const role: ColorRole = ev.kind === 'first_error' ? 'question' : ev.kind === 'test_summary' ? 'emerald' : ev.kind === 'wait_for' ? 'nit' : 'gold';
            this.spawnBeam(ev.pos.x, ev.pos.y, ev.targetPos.x, ev.targetPos.y, ev.kind === 'first_error' ? 5 : 4, style, role, 0.16);
          }
          this.spawnRing(ev.pos.x, ev.pos.y, 12, 34, 2, pal.roles.core, 0.2);
          break;
        }

        case 'WAVE_START': {
          this.spawnRing(0, 0, 52, 420, 4, pal.biomeAccent, 0.55, true);
          this.spawnPopup(0, -108, ev.sprintNumber > 0 ? `SPRINT ${ev.sprintNumber}` : `WAVE ${ev.wave}`, pal.biomeSecondary, 24, 1.15, true, -24, 1.4);
          break;
        }

        case 'WAVE_CLEAR': {
          this.spawnRing(0, 0, 48, 360, 5, pal.roles.emerald, 0.52);
          this.spawnBurst('diff_plus', 0, -40, 14, 70, 220, 14, 20, 0.65, 1.2, pal.diffPlus, '#FFFFFF', reduced, 45, 2.0);
          this.spawnPopup(0, -90, 'TESTS PASS', pal.roles.emerald, 22, 1.1, true, -32, 1.4);
          break;
        }

        case 'BIOME_CHANGE': {
          this.addFlash(pal.biomeAccent, 0.28, reduced);
          this.addRipple(0, 0, 0.72, reduced);
          break;
        }

        case 'BOSS_SPAWN': {
          this.addShake(14, 0.65);
          this.addFlash(pal.roles.crimson, 0.26, reduced);
          this.addAberration(0.55, reduced);
          this.spawnRing(ev.pos.x, ev.pos.y, 18, 280, 7, pal.roles.crimson, 0.72);
          // Place boss entrance banner in clear band below Core sockets & well clear of top score pill / .hud-boss-bar.
          const calloutX = isFiniteNum(ev.pos.x) ? Math.max(-220, Math.min(220, ev.pos.x)) : 0;
          const calloutY = isFiniteNum(ev.pos.y) && ev.pos.y >= 160 ? Math.min(230, ev.pos.y + 64) : 195;
          this.spawnPopup(
            calloutX,
            calloutY,
            ev.isSecret ? 'SECRET BOSS!' : 'BOSS INCOMING',
            pal.roles.crimson,
            22,
            1.6,
            true,
            -6,
            1.18,
            true,
          );
          break;
        }

        case 'BOSS_PHASE': {
          this.addShake(12, 0.42);
          this.addRipple(ev.pos.x, ev.pos.y, 0.8, reduced);
          this.addAberration(0.6, reduced);
          this.spawnRing(ev.pos.x, ev.pos.y, 24, 240, 6, pal.roles.gold, 0.5);
          const phaseY = isFiniteNum(ev.pos.y) ? (ev.pos.y - 54 < -140 ? ev.pos.y + 78 : ev.pos.y - 54) : 185;
          this.spawnPopup(ev.pos.x, phaseY, `PHASE ${ev.phase}`, pal.roles.gold, 21, 1.1, true, -24, 1.32, true);
          break;
        }

        case 'FAKE_VICTORY': {
          if (ev.active) {
            this.addAberration(0.95, reduced);
            this.addFlash(pal.roles.bug, 0.28, reduced);
            this.addShake(10, 0.45);
          }
          break;
        }

        case 'LEVEL_UP': {
          this.spawnRing(ev.pos.x, ev.pos.y, 14, 130, 5, pal.roles.gold, 0.48);
          this.spawnBurst('spark', ev.pos.x, ev.pos.y, 20, 80, 260, 3, 6, 0.3, 0.7, pal.roles.gold, '#FFFFFF', reduced);
          this.spawnPopup(ev.pos.x, ev.pos.y - 34, `LVL ${ev.level}`, pal.roles.gold, 20, 1.05, true, -48, 1.5);
          break;
        }

        case 'RUNG_UNLOCK': {
          this.spawnRing(ev.pos.x, ev.pos.y, 20, 180, 6, pal.roles.emerald, 0.55, true);
          this.spawnPopup(ev.pos.x, ev.pos.y - 42, `RUNG ${ev.rung}`, pal.roles.emerald, 22, 1.15, true, -44, 1.55);
          break;
        }

        case 'PICKUP': {
          const pCol = ev.kind === 'native_date'
            ? pal.roles.gold
            : ev.kind === 'hp_coffee'
              ? pal.roles.emerald
              : ev.kind === 'warm_cache'
                ? pal.roles.caveman
                : ev.kind === 'commit_shard'
                  ? pal.roles.crimson
                  : pal.roles.ponytail;
          this.spawnBurst('spark', ev.pos.x, ev.pos.y, ev.kind === 'native_date' ? 18 : 6, 40, 150, 2, 4.5, 0.18, 0.4, pCol, '#FFFFFF', reduced);
          if (ev.kind === 'native_date') {
            this.spawnPopup(ev.pos.x, ev.pos.y - 26, '<input type="date">', pal.roles.gold, 16, 1.25, true, -38, 1.35);
          } else if (ev.kind === 'hp_coffee') {
            this.spawnPopup(ev.pos.x, ev.pos.y - 18, `+${Math.round(ev.value)} HP`, pal.roles.emerald, 13, 0.7, true, -46, 1.2);
          } else if (ev.kind === 'warm_cache') {
            this.spawnPopup(ev.pos.x, ev.pos.y - 22, 'WARM CACHE', pal.roles.gold, 13, 0.78, true, -48, 1.2);
          }
          break;
        }

        case 'MIMIC_BITE': {
          this.addShake(8, 0.25);
          this.addFlash(pal.roles.bug, 0.24, reduced);
          this.spawnPopup(ev.pos.x, ev.pos.y - 22, 'HALLUCINATION!', pal.roles.bug, 16, 0.95, true, -55, 1.35);
          break;
        }

        case 'DEBT_ADD': {
          this.spawnDecal('rune', ev.pos.x, ev.pos.y, 0, 0.9, '?', 4.5);
          break;
        }

        case 'DEBT_RESOLVE': {
          this.spawnBurst('diff_plus', ev.pos.x, ev.pos.y, 4, 40, 120, 11, 15, 0.4, 0.8, pal.diffPlus, '#FFFFFF', reduced, 40);
          this.spawnPopup(ev.pos.x, ev.pos.y - 20, 'DEBT FIXED', pal.roles.emerald, 12, 0.72, true, -44, 1.2);
          break;
        }

        case 'DEBT_ROT': {
          this.addShake(6, 0.22);
          this.spawnBurst('spark', ev.pos.x, ev.pos.y, 10, 60, 180, 3, 5, 0.25, 0.5, pal.roles.bug, '#FFFFFF', reduced);
          this.spawnPopup(ev.pos.x, ev.pos.y - 22, 'ROT!', pal.roles.bug, 16, 0.85, true, -50, 1.4);
          break;
        }

        case 'ERASE_SPAWN': {
          this.spawnRing(ev.pos.x, ev.pos.y, 26, 6, 3, pal.roles.emerald, 0.26);
          this.spawnPopup(ev.pos.x, ev.pos.y - 16, 'ERASED', pal.roles.emerald, 12, 0.65, true, -52, 1.25);
          break;
        }

        case 'REVIEW_CHAIN': {
          for (let j = 0; j < ev.linkedPositions.length; j++) {
            const lp = ev.linkedPositions[j];
            this.spawnBeam(ev.rootPos.x, ev.rootPos.y, lp.x, lp.y, 4.5, 'review_link', 'question', 0.28);
          }
          if (ev.killedCount > 1) {
            this.spawnPopup(ev.rootPos.x, ev.rootPos.y - 30, `CHAIN ×${ev.killedCount}`, pal.roles.question, 16, 0.85, true, -52, 1.35);
          }
          break;
        }

        case 'BEAM': {
          this.spawnBeam(
            ev.start.x,
            ev.start.y,
            ev.end.x,
            ev.end.y,
            ev.width,
            ev.style,
            ev.colorRole,
            ev.style === 'gold_liner' || ev.style === 'native_date' ? 0.28 : 0.16,
          );
          if (ev.style === 'gold_liner' || ev.style === 'native_date') {
            this.addShake(4, 0.12);
          }
          break;
        }

        case 'SHAKE': {
          this.addShake(ev.intensity, ev.duration, ev.dir?.x ?? 0, ev.dir?.y ?? 0);
          break;
        }

        case 'HITSTOP': {
          this.impulses.zoomPunch = Math.min(0.06, this.impulses.zoomPunch + 0.02);
          break;
        }

        default:
          break;
      }
    }

    // Track Caveman swing smear from hero state transitions
    const cave = state.heroes.caveman;
    if (cave.active && cave.clubSwingTimer > 0.14 && this.lastUltPhase !== -1) {
      let hasActive = false;
      for (let i = 0; i < this.smears.length; i++) {
        if (this.smears[i].active && this.smears[i].life > 0.12) {
          hasActive = true;
          break;
        }
      }
      if (!hasActive) {
        this.spawnSmear(
          cave.pos.x,
          cave.pos.y,
          cave.facing,
          2.05,
          62,
          16,
          pal.roles.caveman,
          '#FEF3C7',
          cave.clubSwingDir || (cave.swingComboIndex % 2 === 0 ? 1 : -1),
          0.19,
        );
      }
    }

    this.lastUltPhase = state.duoUltPhase;
  }

  update(dt: number, state: GameState): void {
    const safeDt = isFiniteNum(dt) ? (dt < 0 ? 0 : dt > 0.05 ? 0.05 : dt) : 0;

    // Particles
    let activeP = 0;
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      p.life -= safeDt;
      if (
        !isFiniteNum(p.life) ||
        p.life <= 0 ||
        !isFiniteNum(p.x) ||
        !isFiniteNum(p.y) ||
        !isFiniteNum(p.size) ||
        p.size <= 0
      ) {
        p.active = false;
        continue;
      }
      activeP++;
      const damp = Math.exp(-p.drag * safeDt);
      p.vx *= damp;
      p.vy = p.vy * damp + p.gravity * safeDt;
      p.x += p.vx * safeDt;
      p.y += p.vy * safeDt;
      p.rot += p.vrot * safeDt;
    }
    this.particlesActiveCount = activeP;

    // Smears
    for (let i = 0; i < this.smears.length; i++) {
      const s = this.smears[i];
      if (!s.active) continue;
      s.life -= safeDt;
      if (!isFiniteNum(s.life) || s.life <= 0 || !isFiniteNum(s.x) || !isFiniteNum(s.y) || !isFiniteNum(s.radius) || s.radius <= 0) {
        s.active = false;
      }
    }

    // Shockwave rings
    for (let i = 0; i < this.rings.length; i++) {
      const r = this.rings[i];
      if (!r.active) continue;
      r.life -= safeDt;
      if (!isFiniteNum(r.life) || r.life <= 0 || !isFiniteNum(r.x) || !isFiniteNum(r.y)) {
        r.active = false;
      }
    }

    // Ephemeral beams
    let activeB = 0;
    for (let i = 0; i < this.beams.length; i++) {
      const b = this.beams[i];
      if (!b.active) continue;
      b.life -= safeDt;
      if (!isFiniteNum(b.life) || b.life <= 0 || !isFiniteNum(b.x1) || !isFiniteNum(b.y1) || !isFiniteNum(b.x2) || !isFiniteNum(b.y2)) {
        b.active = false;
        continue;
      }
      activeB++;
    }
    this.beamsActiveCount = activeB + state.beams.length;

    // Decals
    let activeD = 0;
    for (let i = 0; i < this.decals.length; i++) {
      const d = this.decals[i];
      if (!d.active) continue;
      d.life -= safeDt;
      if (!isFiniteNum(d.life) || d.life <= 0 || !isFiniteNum(d.x) || !isFiniteNum(d.y)) {
        d.active = false;
        continue;
      }
      activeD++;
    }
    this.decalsActiveCount = activeD + state.decals.length;

    // Popups + gentle vertical separation for drifting overlapping labels
    for (let i = 0; i < this.popups.length; i++) {
      const p = this.popups[i];
      if (!p.active) continue;
      p.life -= safeDt;
      if (!isFiniteNum(p.life) || p.life <= 0 || !isFiniteNum(p.x) || !isFiniteNum(p.y)) {
        p.active = false;
        continue;
      }
      p.x += p.vx * safeDt;
      p.y += p.vy * safeDt;
      p.vy *= Math.exp(-2.8 * safeDt);
      p.vx *= Math.exp(-4.0 * safeDt);
    }

    if (safeDt > 0) {
      const nudge = 85 * safeDt;
      for (let i = 0; i < this.popups.length; i++) {
        const a = this.popups[i];
        if (!a.active) continue;
        const aHalfW = Math.max(24, a.text.length * a.size * 0.32);
        for (let j = i + 1; j < this.popups.length; j++) {
          const b = this.popups[j];
          if (!b.active) continue;
          const bHalfW = Math.max(24, b.text.length * b.size * 0.32);
          const minGapX = Math.max(40, aHalfW + bHalfW - 8);
          const minGapY = Math.max(18, (a.size + b.size) * 0.72 + (a.hasPill || b.hasPill ? 8 : 2));
          if (Math.abs(a.x - b.x) < minGapX && Math.abs(a.y - b.y) < minGapY) {
            if (a.y <= b.y) {
              a.y -= nudge * 0.5;
              b.y += nudge * 0.5;
            } else {
              a.y += nudge * 0.5;
              b.y -= nudge * 0.5;
            }
          }
        }
      }
    }

    // Decay impulses
    const imp = this.impulses;
    if (imp.shakeTimer > 0) {
      imp.shakeTimer = Math.max(0, imp.shakeTimer - safeDt);
      if (imp.shakeTimer <= 0) imp.shakeMag = 0;
    }
    imp.zoomPunch = Math.max(0, imp.zoomPunch - safeDt * 0.24);
    imp.aberration = Math.max(0, imp.aberration - safeDt * 2.1);
    imp.flashAlpha = Math.max(0, imp.flashAlpha - safeDt * 1.9);
    if (imp.rippleStrength > 0) {
      imp.rippleRadius += safeDt * 1.65;
      imp.rippleStrength = Math.max(0, imp.rippleStrength - safeDt * 2.1);
    }
  }

  private renderOneDecal(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    angle: number,
    scale: number,
    kind: DecalKind,
    text: string,
    alpha: number,
    pal: ResolvedPalette,
  ): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.scale(scale, scale);
    ctx.globalAlpha = alpha;

    switch (kind) {
      case 'scorch': {
        ctx.fillStyle = 'rgba(0,0,0,0.42)';
        ctx.beginPath();
        ctx.ellipse(0, 0, 18, 12, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = hexToRgba(pal.biomeAccent, 0.25);
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.ellipse(0, 0, 13, 8.5, 0, 0, Math.PI * 2);
        ctx.stroke();
        break;
      }
      case 'crack': {
        ctx.strokeStyle = 'rgba(0,0,0,0.68)';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2 + 0.25;
          ctx.moveTo(0, 0);
          ctx.lineTo(Math.cos(a) * 14, Math.sin(a) * 10);
          ctx.lineTo(Math.cos(a + 0.18) * 24, Math.sin(a + 0.18) * 17);
        }
        ctx.stroke();
        ctx.strokeStyle = hexToRgba(pal.roles.caveman, 0.26);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(-10, -4);
        ctx.lineTo(12, 5);
        ctx.moveTo(4, -10);
        ctx.lineTo(-6, 11);
        ctx.stroke();
        break;
      }
      case 'plus': {
        ctx.font = `bold 15px ${FONT_MONO}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = hexToRgba(pal.diffPlus, 0.55);
        ctx.fillText(text || '+1', 0, 0);
        break;
      }
      case 'minus': {
        ctx.font = `bold 15px ${FONT_MONO}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = hexToRgba(pal.diffMinus, 0.52);
        ctx.fillText(text || '-1', 0, 0);
        break;
      }
      case 'rune': {
        ctx.strokeStyle = hexToRgba(pal.roles.megacave, 0.45);
        ctx.lineWidth = 1.5;
        ctx.strokeRect(-13, -13, 26, 26);
        ctx.fillStyle = hexToRgba(pal.roles.megacave, 0.5);
        ctx.font = `bold 16px ${FONT_MONO}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(text || '故', 0, 1);
        break;
      }
      case 'todo': {
        ctx.setLineDash([4, 3]);
        ctx.strokeStyle = hexToRgba(pal.roles.neutral, 0.5);
        ctx.lineWidth = 1.4;
        ctx.strokeRect(-22, -10, 44, 20);
        ctx.setLineDash([]);
        ctx.font = `bold 9px ${FONT_MONO}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = hexToRgba(pal.roles.neutral, 0.65);
        ctx.fillText(text || '// TODO', 0, 0);
        break;
      }
      case 'lgtm': {
        ctx.strokeStyle = hexToRgba(pal.roles.emerald, 0.65);
        ctx.lineWidth = 3;
        ctx.strokeRect(-32, -14, 64, 28);
        ctx.fillStyle = hexToRgba(pal.roles.emerald, 0.45);
        ctx.font = `bold 17px ${FONT_MONO}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(text || 'LGTM', 0, 1);
        break;
      }
    }
    ctx.restore();
  }

  drawDecals(ctx: CanvasRenderingContext2D, stateDecals: readonly DecalHint[], pal: ResolvedPalette): void {
    // Core-provided decals first
    for (let i = 0; i < stateDecals.length; i++) {
      const d = stateDecals[i];
      const t = Math.max(0, Math.min(1, d.life / Math.max(0.01, d.maxLife)));
      this.renderOneDecal(ctx, d.pos.x, d.pos.y, d.angle, d.scale, d.kind, d.text ?? '', t * 0.65, pal);
    }
    // Event-pooled decals
    for (let i = 0; i < this.decals.length; i++) {
      const d = this.decals[i];
      if (!d.active) continue;
      const t = Math.max(0, Math.min(1, d.life / Math.max(0.01, d.maxLife)));
      this.renderOneDecal(ctx, d.x, d.y, d.angle, d.scale, d.kind, d.text, t * 0.62, pal);
    }
  }

  private renderOneBeam(
    ctx: CanvasRenderingContext2D,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    width: number,
    style: BeamStyle,
    colorRole: ColorRole,
    alpha: number,
    seed: number,
    pal: ResolvedPalette,
  ): void {
    const col = getRoleColor(pal, colorRole);
    const core = getRoleCore(pal, colorRole);
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (style === 'tesla') {
      // Midpoint-subdivided jagged lightning arc (zero allocation)
      const dx = x2 - x1;
      const dy = y2 - y1;
      const dist = Math.hypot(dx, dy) || 1;
      const nx = -dy / dist;
      const ny = dx / dist;
      const segs = 7;

      // Dark outer halo for readability
      ctx.globalAlpha = alpha * 0.6;
      ctx.strokeStyle = pal.haloColor;
      ctx.lineWidth = width + 5;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      for (let s = 1; s < segs; s++) {
        const f = s / segs;
        const j = Math.sin(seed * 0.13 + s * 2.91) * Math.min(22, dist * 0.12);
        ctx.lineTo(x1 + dx * f + nx * j, y1 + dy * f + ny * j);
      }
      ctx.lineTo(x2, y2);
      ctx.stroke();

      ctx.globalAlpha = alpha * 0.9;
      ctx.strokeStyle = col;
      ctx.lineWidth = width;
      ctx.stroke();

      ctx.globalAlpha = alpha;
      ctx.strokeStyle = core;
      ctx.lineWidth = Math.max(1.5, width * 0.42);
      ctx.stroke();
    } else if (style === 'glint') {
      ctx.globalAlpha = alpha * 0.72;
      ctx.strokeStyle = col;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();

      ctx.globalAlpha = alpha;
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = Math.max(1.5, width * 0.3);
      ctx.stroke();
    } else {
      // Razor railgun / gold 1-liner / linter / coupling / native_date
      const isGold = style === 'gold_liner' || style === 'native_date';
      ctx.globalAlpha = alpha * 0.55;
      ctx.strokeStyle = pal.haloColor;
      ctx.lineWidth = width + (isGold ? 10 : 6);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();

      ctx.globalAlpha = alpha * 0.45;
      ctx.strokeStyle = col;
      ctx.lineWidth = width * (isGold ? 2.4 : 1.9);
      ctx.stroke();

      ctx.globalAlpha = alpha * 0.95;
      ctx.strokeStyle = col;
      ctx.lineWidth = width;
      ctx.stroke();

      ctx.globalAlpha = alpha;
      ctx.strokeStyle = isGold ? '#FFFFFF' : core;
      ctx.lineWidth = Math.max(1.5, width * 0.38);
      ctx.stroke();

      if (style === 'review_link') {
        ctx.setLineDash([6, 6]);
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 1.4;
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }
    ctx.restore();
  }

  drawBeams(ctx: CanvasRenderingContext2D, stateBeams: readonly BeamFx[], pal: ResolvedPalette): void {
    for (let i = 0; i < stateBeams.length; i++) {
      const b = stateBeams[i];
      const t = Math.max(0, Math.min(1, b.life / Math.max(0.01, b.maxLife)));
      this.renderOneBeam(ctx, b.start.x, b.start.y, b.end.x, b.end.y, b.width * (0.65 + t * 0.45), b.style, b.colorRole, t, b.id, pal);
    }
    for (let i = 0; i < this.beams.length; i++) {
      const b = this.beams[i];
      if (!b.active) continue;
      const t = Math.max(0, Math.min(1, b.life / Math.max(0.01, b.maxLife)));
      this.renderOneBeam(ctx, b.x1, b.y1, b.x2, b.y2, b.width * (0.6 + t * 0.5), b.style, b.colorRole, t, b.seed, pal);
    }
  }

  drawSmearsAndRings(ctx: CanvasRenderingContext2D): void {
    // Expanding shockwave rings
    for (let i = 0; i < this.rings.length; i++) {
      const r = this.rings[i];
      if (!r.active) continue;
      const prog = Math.max(0, Math.min(1, 1 - r.life / Math.max(0.01, r.maxLife)));
      const ease = 1 - Math.pow(1 - prog, 3);
      const radius = Math.max(0, r.startR + (r.endR - r.startR) * ease);
      if (!isFiniteNum(radius) || !isFiniteNum(r.x) || !isFiniteNum(r.y) || radius <= 0.05) continue;
      const alpha = Math.max(0, 1 - prog);
      ctx.save();
      ctx.globalAlpha = alpha * 0.9;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = Math.max(1, r.thickness * (1 - prog * 0.6));
      if (r.dashed) ctx.setLineDash([10, 8]);
      ctx.beginPath();
      ctx.arc(r.x, r.y, radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Weapon slash smear arcs
    for (let i = 0; i < this.smears.length; i++) {
      const s = this.smears[i];
      if (!s.active) continue;
      const prog = Math.max(0, Math.min(1, 1 - s.life / Math.max(0.01, s.maxLife)));
      const outerR = Math.max(0, s.radius + prog * 10);
      if (!isFiniteNum(outerR) || !isFiniteNum(s.x) || !isFiniteNum(s.y) || outerR <= 0.5) continue;
      const alpha = Math.max(0, 1 - prog * prog);
      const startA = s.angle - s.sweep * 0.5 * s.dir;
      const endA = s.angle + s.sweep * 0.5 * s.dir;
      const acw = s.dir < 0;
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.lineCap = 'round';
      ctx.globalAlpha = alpha * 0.55;
      ctx.strokeStyle = s.color;
      ctx.lineWidth = Math.max(1, s.thickness * (1.2 - prog * 0.55));
      ctx.beginPath();
      ctx.arc(0, 0, outerR, startA, endA, acw);
      ctx.stroke();

      ctx.globalAlpha = alpha * 0.95;
      ctx.strokeStyle = s.coreColor;
      ctx.lineWidth = Math.max(2, s.thickness * 0.36 * (1 - prog * 0.4));
      ctx.beginPath();
      ctx.arc(0, 0, outerR + 4, startA + 0.14 * s.dir, endA - 0.08 * s.dir, acw);
      ctx.stroke();
      ctx.restore();
    }
  }

  private pushBatch(map: Map<string, BatchBucket>, key: string, idx: number): void {
    let bucket = map.get(key);
    if (!bucket) {
      bucket = { indices: [], active: true };
      map.set(key, bucket);
    }
    bucket.active = true;
    bucket.indices.push(idx);
  }

  drawParticles(ctx: CanvasRenderingContext2D): void {
    for (const b of this.sparkBatches.values()) { b.indices.length = 0; b.active = false; }
    for (const b of this.polyBatches.values()) { b.indices.length = 0; b.active = false; }
    for (const b of this.circleBatches.values()) { b.indices.length = 0; b.active = false; }
    this.diffPlusIndices.length = 0;
    this.diffMinusIndices.length = 0;
    this.runeIndices.length = 0;

    let any = false;
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      if (!p.active || !isFiniteNum(p.x) || !isFiniteNum(p.y) || !isFiniteNum(p.life) || p.life <= 0) continue;
      any = true;
      const t = Math.max(0, Math.min(1, p.life / Math.max(0.01, p.maxLife)));
      const aBand = Math.min(3, Math.floor(t * 4));
      switch (p.kind) {
        case 'spark':
          this.pushBatch(this.sparkBatches, `${p.color}|${p.coreColor}|${aBand}`, i);
          break;
        case 'rock':
          this.pushBatch(this.polyBatches, `r|${p.color}|${aBand}`, i);
          break;
        case 'shard':
          this.pushBatch(this.polyBatches, `s|${p.color}|${p.coreColor}|${aBand}`, i);
          break;
        case 'ink':
          this.pushBatch(this.circleBatches, `i|${p.color}|${aBand}`, i);
          break;
        case 'steam':
          this.pushBatch(this.circleBatches, `m|${p.color}|${aBand}`, i);
          break;
        case 'diff_plus':
          this.diffPlusIndices.push(i);
          break;
        case 'diff_minus':
          this.diffMinusIndices.push(i);
          break;
        case 'rune':
          this.runeIndices.push(i);
          break;
        default:
          this.pushBatch(this.circleBatches, `d|${p.color}|${aBand}`, i);
          break;
      }
    }
    if (!any) return;

    const bandAlpha = [0.28, 0.56, 0.84, 1.0];
    ctx.save();

    // 1. Batched circles / ink ellipses / steam puffs (zero per-particle save/restore!)
    for (const [key, bucket] of this.circleBatches.entries()) {
      if (!bucket.active || bucket.indices.length === 0) continue;
      const kindCode = key.charCodeAt(0);
      const sep = key.lastIndexOf('|');
      const band = key.charCodeAt(sep + 1) - 48;
      const p0 = this.particles[bucket.indices[0]];
      const alpha = kindCode === 109 /* 'm' steam */ ? bandAlpha[band] * 0.3 : bandAlpha[band];
      ctx.globalAlpha = Math.max(0.05, Math.min(1, alpha));
      ctx.fillStyle = p0.color;
      ctx.beginPath();
      for (let k = 0; k < bucket.indices.length; k++) {
        const p = this.particles[bucket.indices[k]];
        const t = Math.max(0, Math.min(1, p.life / Math.max(0.01, p.maxLife)));
        if (kindCode === 105 /* 'i' ink */) {
          const sz = Math.max(0.5, p.size * (0.5 + t * 0.5));
          ctx.moveTo(p.x + Math.cos(p.rot) * sz * 1.8, p.y + Math.sin(p.rot) * sz * 1.8);
          ctx.ellipse(p.x, p.y, sz * 1.8, sz * 0.55, p.rot, 0, Math.PI * 2);
        } else if (kindCode === 109 /* 'm' steam */) {
          const r = Math.max(0.5, p.size * (1.2 - t * 0.35));
          ctx.moveTo(p.x + r, p.y);
          ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        } else {
          const r = Math.max(1, p.size * t);
          ctx.moveTo(p.x + r, p.y);
          ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        }
      }
      ctx.fill();
    }

    // 2. Batched rotated rocks & shards (trig math inline, single fill/stroke per color+band)
    for (const [key, bucket] of this.polyBatches.entries()) {
      if (!bucket.active || bucket.indices.length === 0) continue;
      const isRock = key.charCodeAt(0) === 114; /* 'r' */
      const sep = key.lastIndexOf('|');
      const band = key.charCodeAt(sep + 1) - 48;
      const p0 = this.particles[bucket.indices[0]];
      ctx.globalAlpha = bandAlpha[band];
      if (isRock) {
        ctx.fillStyle = '#1f1c1b';
        ctx.strokeStyle = p0.color;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        for (let k = 0; k < bucket.indices.length; k++) {
          const p = this.particles[bucket.indices[k]];
          const t = Math.max(0, Math.min(1, p.life / Math.max(0.01, p.maxLife)));
          const sz = Math.max(0.6, p.size * (0.45 + t * 0.55));
          const c = Math.cos(p.rot);
          const s = Math.sin(p.rot);
          ctx.moveTo(p.x + (-sz * c + sz * 0.4 * s), p.y + (-sz * s - sz * 0.4 * c));
          ctx.lineTo(p.x + (sz * 0.2 * c + sz * s), p.y + (sz * 0.2 * s - sz * c));
          ctx.lineTo(p.x + (sz * c - sz * 0.1 * s), p.y + (sz * s + sz * 0.1 * c));
          ctx.lineTo(p.x + (sz * 0.3 * c - sz * 0.9 * s), p.y + (sz * 0.3 * s + sz * 0.9 * c));
          ctx.lineTo(p.x + (-sz * 0.8 * c - sz * 0.6 * s), p.y + (-sz * 0.8 * s + sz * 0.6 * c));
          ctx.closePath();
        }
        ctx.fill();
        ctx.stroke();
      } else {
        ctx.fillStyle = p0.color;
        ctx.beginPath();
        for (let k = 0; k < bucket.indices.length; k++) {
          const p = this.particles[bucket.indices[k]];
          const t = Math.max(0, Math.min(1, p.life / Math.max(0.01, p.maxLife)));
          const sz = Math.max(0.6, p.size * (0.4 + t * 0.65));
          const c = Math.cos(p.rot);
          const s = Math.sin(p.rot);
          ctx.moveTo(p.x + sz * 1.4 * c, p.y + sz * 1.4 * s);
          ctx.lineTo(p.x - sz * 0.55 * s, p.y + sz * 0.55 * c);
          ctx.lineTo(p.x - sz * 1.1 * c, p.y - sz * 1.1 * s);
          ctx.lineTo(p.x + sz * 0.55 * s, p.y - sz * 0.55 * c);
          ctx.closePath();
        }
        ctx.fill();

        ctx.fillStyle = p0.coreColor;
        ctx.beginPath();
        for (let k = 0; k < bucket.indices.length; k++) {
          const p = this.particles[bucket.indices[k]];
          const t = Math.max(0, Math.min(1, p.life / Math.max(0.01, p.maxLife)));
          const sz = Math.max(0.6, p.size * (0.4 + t * 0.65));
          const c = Math.cos(p.rot);
          const s = Math.sin(p.rot);
          ctx.moveTo(p.x + sz * 0.8 * c, p.y + sz * 0.8 * s);
          ctx.lineTo(p.x - sz * 0.22 * s, p.y + sz * 0.22 * c);
          ctx.lineTo(p.x - sz * 0.5 * c, p.y - sz * 0.5 * s);
          ctx.lineTo(p.x + sz * 0.22 * s, p.y - sz * 0.22 * c);
          ctx.closePath();
        }
        ctx.fill();
      }
    }

    // 3. Batched sparks (rotated segments + tips in 1 stroke + 1 fill per color/core/band)
    ctx.lineCap = 'round';
    for (const [key, bucket] of this.sparkBatches.entries()) {
      if (!bucket.active || bucket.indices.length === 0) continue;
      const sep = key.lastIndexOf('|');
      const band = key.charCodeAt(sep + 1) - 48;
      const p0 = this.particles[bucket.indices[0]];
      const alpha = bandAlpha[band];
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = p0.color;
      ctx.lineWidth = Math.max(1.2, p0.size * 0.6 * ((band + 1) * 0.25));
      ctx.beginPath();
      for (let k = 0; k < bucket.indices.length; k++) {
        const p = this.particles[bucket.indices[k]];
        const t = Math.max(0, Math.min(1, p.life / Math.max(0.01, p.maxLife)));
        const halfLen = p.size * (0.8 + t * 0.9);
        const dx = Math.cos(p.rot) * halfLen;
        const dy = Math.sin(p.rot) * halfLen;
        ctx.moveTo(p.x - dx, p.y - dy);
        ctx.lineTo(p.x + dx, p.y + dy);
      }
      ctx.stroke();

      ctx.fillStyle = p0.coreColor;
      ctx.beginPath();
      for (let k = 0; k < bucket.indices.length; k++) {
        const p = this.particles[bucket.indices[k]];
        const t = Math.max(0, Math.min(1, p.life / Math.max(0.01, p.maxLife)));
        const tipDist = p.size * (1.6 + t * 1.8) * 0.3;
        const tx = p.x + Math.cos(p.rot) * tipDist;
        const ty = p.y + Math.sin(p.rot) * tipDist;
        const r = Math.max(0.8, p.size * 0.3 * t);
        ctx.moveTo(tx + r, ty);
        ctx.arc(tx, ty, r, 0, Math.PI * 2);
      }
      ctx.fill();
    }

    // 4. Text scraps (+ / - and classical runes) sharing textAlign/textBaseline state
    if (this.diffPlusIndices.length > 0 || this.diffMinusIndices.length > 0 || this.runeIndices.length > 0) {
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 1.2;

      const drawDiffBatch = (indices: number[], isPlus: boolean) => {
        for (let k = 0; k < indices.length; k++) {
          const p = this.particles[indices[k]];
          const t = Math.max(0, Math.min(1, p.life / Math.max(0.01, p.maxLife)));
          const sz = Math.max(9, p.size * (0.7 + t * 0.4));
          const col = isPlus ? p.coreColor : p.color;
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.globalAlpha = Math.min(1, t * 1.4);
          ctx.fillStyle = '#090b10';
          ctx.fillRect(-sz * 0.55, -sz * 0.52, sz * 1.1, sz * 1.04);
          ctx.strokeStyle = col;
          ctx.strokeRect(-sz * 0.55, -sz * 0.52, sz * 1.1, sz * 1.04);
          ctx.font = `bold ${Math.round(sz * 0.85)}px ${FONT_MONO}`;
          ctx.fillStyle = col;
          ctx.fillText(isPlus ? '+' : '-', 0, 0.5);
          ctx.restore();
        }
      };

      if (this.diffPlusIndices.length > 0) drawDiffBatch(this.diffPlusIndices, true);
      if (this.diffMinusIndices.length > 0) drawDiffBatch(this.diffMinusIndices, false);

      for (let k = 0; k < this.runeIndices.length; k++) {
        const p = this.particles[this.runeIndices[k]];
        const t = Math.max(0, Math.min(1, p.life / Math.max(0.01, p.maxLife)));
        const sz = Math.max(10, p.size * (0.7 + t * 0.35));
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.globalAlpha = Math.min(1, t * 1.4);
        ctx.font = `bold ${Math.round(sz)}px ${FONT_MONO}`;
        ctx.fillStyle = '#061d16';
        ctx.fillText(p.glyph || '故', 1, 1);
        ctx.fillStyle = p.color;
        ctx.fillText(p.glyph || '故', 0, 0);
        ctx.restore();
      }
    }

    ctx.restore();
  }

  /**
   * Dramatic Duo Ultimate ("SHIP IT! / ZERO-BLOAT"):
   *   Phase 1: Comic pause beat + Ponytail cyan diff-lines slicing screen
   *   Phase 2: Colossal Caveman basalt monolith slamming down -> "LGTM" + "397 → 1"
   *   Phase 3: Afterglow fade
   */
  drawDuoUltOverlay(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    pal: ResolvedPalette,
    nowSec: number,
  ): void {
    const phase = state.duoUltPhase;
    if (phase === 0) return;
    const cx = state.duoUltClusterPos.x;
    const cy = state.duoUltClusterPos.y;
    const t = state.duoUltTimer;

    ctx.save();

    if (phase === 1) {
      // Dark cinematic letterbox vignette + horizontal cyan/emerald diff slash lines
      ctx.fillStyle = 'rgba(5, 8, 14, 0.56)';
      ctx.fillRect(-1400, -1000, 2800, 2000);

      for (let i = -3; i <= 3; i++) {
        const ly = cy + i * 38;
        ctx.strokeStyle = i % 2 === 0 ? hexToRgba(pal.roles.ponytail, 0.72) : hexToRgba(pal.diffMinus, 0.65);
        ctx.lineWidth = i === 0 ? 6 : 2.2;
        ctx.beginPath();
        ctx.moveTo(-1000, ly);
        ctx.lineTo(1000, ly);
        ctx.stroke();
      }
      // Aim reticle contracting onto cluster
      const shrink = 140 + Math.sin(nowSec * 18) * 10;
      ctx.strokeStyle = pal.roles.ponytail;
      ctx.lineWidth = 4;
      ctx.setLineDash([14, 10]);
      ctx.beginPath();
      ctx.arc(cx, cy, shrink, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.font = `bold 34px ${FONT_MONO}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(5, 7, 10, 0.86)';
      ctx.strokeStyle = hexToRgba(pal.roles.ponytail, 0.65);
      ctx.lineWidth = 2;
      ctx.fillRect(cx - 196, cy - 142, 392, 54);
      ctx.strokeRect(cx - 196, cy - 142, 392, 54);
      ctx.lineWidth = 6;
      ctx.strokeStyle = '#05070a';
      ctx.strokeText('DIFFING BLOAT...', cx, cy - 115);
      ctx.fillStyle = pal.roles.ponytail;
      ctx.fillText('DIFFING BLOAT...', cx, cy - 115);
    } else if (phase === 2 || phase === 3) {
      const fade = phase === 3 ? Math.max(0, Math.min(1, t * 2.2)) : 1;
      const slamDrop = phase === 2 ? Math.max(0, (t - 0.35) * 900) : 0;
      const mx = Math.max(-520, Math.min(520, cx));
      const my = Math.max(-200, Math.min(320, cy)) - slamDrop;

      ctx.globalAlpha = fade * 0.4;
      ctx.fillStyle = '#05070a';
      ctx.fillRect(-1400, -1000, 2800, 2000);

      // Towering basalt monolith slab ("LGTM")
      ctx.globalAlpha = fade;
      ctx.save();
      ctx.translate(mx, my);
      // Ground slam shadow
      ctx.fillStyle = 'rgba(0,0,0,0.58)';
      ctx.beginPath();
      ctx.ellipse(0, 48 + slamDrop * 0.1, 130, 32, 0, 0, Math.PI * 2);
      ctx.fill();

      // Chiseled monolith body
      ctx.fillStyle = '#24201e';
      ctx.strokeStyle = pal.roles.caveman;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(-104, -172);
      ctx.lineTo(104, -172);
      ctx.lineTo(118, 42);
      ctx.lineTo(-118, 42);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Glowing magma rune trim
      ctx.strokeStyle = pal.roles.gold;
      ctx.lineWidth = 2.5;
      ctx.strokeRect(-86, -152, 172, 176);

      // Carved LGTM stamp
      ctx.font = `900 54px ${FONT_MONO}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = pal.roles.emerald;
      ctx.fillText('LGTM', 0, -90);

      // Giant "397 → 1" drop banner
      ctx.font = `900 38px ${FONT_SANS}`;
      ctx.lineWidth = 6;
      ctx.strokeStyle = '#090b10';
      ctx.strokeText(this.ultLabel, 0, -24);
      ctx.fillStyle = '#FEF9C3';
      ctx.fillText(this.ultLabel, 0, -24);

      if (state.duoUltKilledCount > 0) {
        ctx.font = `bold 18px ${FONT_MONO}`;
        ctx.fillStyle = pal.roles.ponytail;
        ctx.fillText(`-${state.duoUltKilledCount} DELETED`, 0, 14);
      }
      ctx.restore();
    }

    ctx.restore();
  }

  drawPopups(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < this.popups.length; i++) {
      const p = this.popups[i];
      if (!p.active || !isFiniteNum(p.x) || !isFiniteNum(p.y) || !isFiniteNum(p.life) || p.life <= 0) continue;
      const prog = Math.max(0, Math.min(1, 1 - p.life / Math.max(0.01, p.maxLife)));
      const alpha = prog < 0.7 ? 1 : Math.max(0, (1 - prog) / 0.3);
      const pop = prog < 0.14 ? 0.7 + (prog / 0.14) * (p.scalePop - 0.7) : p.scalePop - Math.min(0.25, (prog - 0.14) * 0.45);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.scale(pop, pop);
      ctx.globalAlpha = alpha;
      ctx.font = `${p.bold ? 'bold ' : ''}${p.size}px ${FONT_MONO}`;
      if (p.hasPill) {
        const pillW = Math.max(120, p.text.length * p.size * 0.66 + 26);
        const pillH = p.size + 14;
        ctx.fillStyle = 'rgba(7, 9, 14, 0.88)';
        ctx.strokeStyle = hexToRgba(p.color, 0.72);
        ctx.lineWidth = 1.8;
        ctx.fillRect(-pillW * 0.5, -pillH * 0.5, pillW, pillH);
        ctx.strokeRect(-pillW * 0.5, -pillH * 0.5, pillW, pillH);
      }
      ctx.lineWidth = 4;
      ctx.strokeStyle = p.outline;
      ctx.lineJoin = 'round';
      ctx.strokeText(p.text, 0, 0);
      ctx.fillStyle = p.color;
      ctx.fillText(p.text, 0, 0);
      ctx.restore();
    }
    ctx.restore();
  }

  stampLights(
    addGlow: (kind: 'core' | 'cyan' | 'amber' | 'jade' | 'emerald' | 'danger' | 'magenta' | 'gold' | 'white' | 'violet' | 'blue', wx: number, wy: number, rWorld: number, a: number) => void,
  ): void {
    for (let i = 0; i < this.beams.length; i++) {
      const b = this.beams[i];
      if (!b.active) continue;
      const t = b.life / Math.max(0.01, b.maxLife);
      const kind =
        b.colorRole === 'caveman'
          ? 'amber'
          : b.colorRole === 'gold'
            ? 'gold'
            : b.colorRole === 'emerald' || b.colorRole === 'megacave'
              ? 'emerald'
              : b.colorRole === 'question'
                ? 'violet'
                : b.colorRole === 'bug' || b.colorRole === 'crimson'
                  ? 'danger'
                  : 'cyan';
      addGlow(kind, (b.x1 + b.x2) * 0.5, (b.y1 + b.y2) * 0.5, 65 + b.width * 4, 0.35 * t);
    }
    for (let i = 0; i < this.rings.length; i++) {
      const r = this.rings[i];
      if (!r.active) continue;
      const prog = 1 - r.life / Math.max(0.01, r.maxLife);
      const rad = r.startR + (r.endR - r.startR) * prog;
      addGlow('white', r.x, r.y, rad * 0.85, (1 - prog) * 0.28);
    }
  }
}
