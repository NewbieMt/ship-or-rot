/**
 * One-time baked offscreen procedural <canvas> texture caches.
 * Zero per-frame allocations! Every backdrop, PCB drafting tile, noise grain,
 * radial glow sprite, contact shadow, and vignette mask is synthesized once
 * per variant using a local deterministic PRNG.
 */

import { ARENA_HEIGHT, ARENA_WIDTH, CORE_SOCKET_POSITIONS, FONT_MONO } from '../core/constants';
import { hexToRgba, type BiomeVariantKey, type ResolvedPalette } from './palette';

export type GlowKind =
  | 'core'
  | 'cyan'
  | 'amber'
  | 'jade'
  | 'emerald'
  | 'danger'
  | 'magenta'
  | 'gold'
  | 'white'
  | 'violet'
  | 'blue';

export const GUTTER_WIDTH = 54;
export const GUTTER_LINE_H = 28;
export const GUTTER_LINES = 102; // 6 * 17 so mod-17 diff bar ticks wrap seamlessly

export interface TextureCache {
  floorPatterns: Map<BiomeVariantKey, CanvasPattern | null>;
  floorTiles: Map<BiomeVariantKey, HTMLCanvasElement>;
  arenaBackdrops: Map<BiomeVariantKey, HTMLCanvasElement>;
  gutterStrips: Map<BiomeVariantKey, HTMLCanvasElement>;
  grainTile: HTMLCanvasElement;
  grainPattern: CanvasPattern | null;
  glows: Record<GlowKind, HTMLCanvasElement>;
  shadowSprite: HTMLCanvasElement;
  vignetteMask: HTMLCanvasElement;
}

/** Local deterministic PRNG so render stays self-contained w/ zero Math.random. */
function makePrng(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function createCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function bakeGlowSprite(innerHex: string, midHex: string, outerHex: string): HTMLCanvasElement {
  const size = 128;
  const c = createCanvas(size, size);
  const ctx = c.getContext('2d');
  if (!ctx) return c;
  const half = size / 2;
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0.0, hexToRgba(innerHex, 1.0));
  grad.addColorStop(0.18, hexToRgba(innerHex, 0.78));
  grad.addColorStop(0.42, hexToRgba(midHex, 0.36));
  grad.addColorStop(0.72, hexToRgba(outerHex, 0.11));
  grad.addColorStop(1.0, hexToRgba(outerHex, 0.0));
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return c;
}

function bakeShadowSprite(): HTMLCanvasElement {
  const w = 96;
  const h = 48;
  const c = createCanvas(w, h);
  const ctx = c.getContext('2d');
  if (!ctx) return c;
  ctx.save();
  ctx.translate(w / 2, h / 2);
  ctx.scale(1, 0.5);
  const grad = ctx.createRadialGradient(0, 0, 2, 0, 0, w * 0.48);
  grad.addColorStop(0.0, 'rgba(0,0,0,0.62)');
  grad.addColorStop(0.55, 'rgba(0,0,0,0.34)');
  grad.addColorStop(1.0, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, w * 0.48, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  return c;
}

function bakeGrainTile(): HTMLCanvasElement {
  const size = 128;
  const c = createCanvas(size, size);
  const ctx = c.getContext('2d');
  if (!ctx) return c;
  const img = ctx.createImageData(size, size);
  const rng = makePrng(0x51a7f00d);
  const data = img.data;
  for (let i = 0; i < data.length; i += 4) {
    const v = rng() > 0.5 ? 255 : 0;
    data[i] = v;
    data[i + 1] = v;
    data[i + 2] = v;
    data[i + 3] = Math.floor(rng() * 14); // subtle matte texture
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

function bakeVignetteMask(): HTMLCanvasElement {
  const w = 512;
  const h = 320;
  const c = createCanvas(w, h);
  const ctx = c.getContext('2d');
  if (!ctx) return c;
  const grad = ctx.createRadialGradient(w * 0.5, h * 0.5, w * 0.24, w * 0.5, h * 0.5, w * 0.62);
  grad.addColorStop(0.0, 'rgba(0,0,0,0)');
  grad.addColorStop(0.65, 'rgba(0,0,0,0.18)');
  grad.addColorStop(1.0, 'rgba(0,0,0,0.72)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
  return c;
}

function bakeFloorTile(pal: ResolvedPalette): HTMLCanvasElement {
  const size = 288;
  const c = createCanvas(size, size);
  const ctx = c.getContext('2d');
  if (!ctx) return c;

  const seedHash =
    (pal.variantKey.charCodeAt(0) * 131 +
      pal.variantKey.charCodeAt(pal.variantKey.length - 1) * 977 +
      (pal.megacave ? 4242 : 0)) | 0;
  const rng = makePrng(seedHash);

  // Drafting grid lines
  ctx.strokeStyle = pal.gridMinor;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let p = 0; p < size; p += 36) {
    ctx.moveTo(p + 0.5, 0);
    ctx.lineTo(p + 0.5, size);
    ctx.moveTo(0, p + 0.5);
    ctx.lineTo(size, p + 0.5);
  }
  ctx.stroke();

  // Major blueprint grid lines
  ctx.strokeStyle = pal.gridMajor;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  for (let p = 0; p < size; p += 144) {
    ctx.moveTo(p + 0.5, 0);
    ctx.lineTo(p + 0.5, size);
    ctx.moveTo(0, p + 0.5);
    ctx.lineTo(size, p + 0.5);
  }
  ctx.stroke();

  // Subtle biome PCB / drafting trace motifs
  if (pal.megacave) {
    // Bamboo scroll lattice & faint classical corner marks
    ctx.strokeStyle = pal.traceSecondary;
    ctx.lineWidth = 1;
    for (let i = 0; i < 6; i++) {
      const x = Math.floor(rng() * 8) * 36 + 18;
      const y = Math.floor(rng() * 8) * 36 + 18;
      ctx.strokeRect(x - 6, y - 6, 12, 12);
    }
    ctx.fillStyle = hexToRgba(pal.biomeSecondary, 0.06);
    ctx.font = `14px ${FONT_MONO}`;
    const runes = ['故', '則', '不', '非'];
    for (let i = 0; i < 4; i++) {
      const rx = ((i * 73 + 30) % (size - 32)) + 16;
      const ry = ((i * 111 + 52) % (size - 32)) + 16;
      ctx.fillText(runes[i], rx, ry);
    }
  } else {
    // PCB copper/emerald/coral orthogonal+45deg traces with solder-pad vias
    const traceCount = pal.biome === 'node_modules_abyss' ? 9 : pal.biome === 'ai_slop_singularity' ? 10 : 8;
    for (let i = 0; i < traceCount; i++) {
      const sx = Math.floor(rng() * 8) * 36 + 18;
      const sy = Math.floor(rng() * 8) * 36 + 18;
      const len1 = (1 + Math.floor(rng() * 3)) * 18;
      const dirX = rng() > 0.5 ? 1 : -1;
      const dirY = rng() > 0.5 ? 1 : -1;
      const mx = sx + len1 * dirX;
      const my = sy;
      const ex = mx + 18 * dirX;
      const ey = my + 18 * dirY;
      ctx.strokeStyle = i % 2 === 0 ? pal.tracePrimary : pal.traceSecondary;
      ctx.lineWidth = i % 3 === 0 ? 1.8 : 1.1;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(mx, my);
      ctx.lineTo(ex, ey);
      ctx.stroke();

      // Solder-pad vias at endpoints
      ctx.fillStyle = pal.padFill;
      ctx.beginPath();
      ctx.arc(sx, sy, 2.3, 0, Math.PI * 2);
      ctx.arc(ex, ey, 2.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = pal.arenaBg;
      ctx.beginPath();
      ctx.arc(sx, sy, 1.0, 0, Math.PI * 2);
      ctx.arc(ex, ey, 1.0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Tiny registration crosshairs at grid intersections
  ctx.strokeStyle = hexToRgba(pal.biomeAccent, 0.14);
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let gx = 0; gx < size; gx += 144) {
    for (let gy = 0; gy < size; gy += 144) {
      ctx.moveTo(gx - 5, gy);
      ctx.lineTo(gx + 5, gy);
      ctx.moveTo(gx, gy - 5);
      ctx.lineTo(gx, gy + 5);
    }
  }
  ctx.stroke();

  // Micro drafting marks / diff specks
  ctx.fillStyle = hexToRgba(pal.biomeSecondary, 0.09);
  ctx.font = `10px ${FONT_MONO}`;
  const tokens = pal.biome === 'node_modules_abyss'
    ? ['{}', 'npm', '[]', '//']
    : pal.biome === 'ai_slop_singularity'
      ? ['O(n²)', 'while', '??', '++']
      : ['+', '-', ';', '//'];
  for (let i = 0; i < 4; i++) {
    ctx.fillText(tokens[i], 22 + ((i * 79) % 230), 34 + ((i * 107) % 230));
  }

  return c;
}

/**
 * Half-resolution (720 x 450) static central arena drafting backdrop covering
 * the full 1440 x 900 logical arena — radial PCB bus rings, Prod Core compass
 * dial, socket trace highways, biome architectural silhouettes, and subtle warmth.
 */
function bakeArenaBackdrop(pal: ResolvedPalette): HTMLCanvasElement {
  const scale = 0.5;
  const w = Math.round(ARENA_WIDTH * scale);
  const h = Math.round(ARENA_HEIGHT * scale);
  const c = createCanvas(w, h);
  const ctx = c.getContext('2d');
  if (!ctx) return c;

  ctx.save();
  ctx.scale(scale, scale);

  // Base floor radial gradient (slightly lighter around central drafting core)
  const cx = ARENA_WIDTH * 0.5;
  const cy = ARENA_HEIGHT * 0.5;
  const bgGrad = ctx.createRadialGradient(cx, cy, 40, cx, cy, ARENA_WIDTH * 0.58);
  bgGrad.addColorStop(0.0, pal.arenaBgCenter);
  bgGrad.addColorStop(0.55, pal.arenaBg);
  bgGrad.addColorStop(1.0, pal.voidBg);
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, ARENA_WIDTH, ARENA_HEIGHT);

  ctx.translate(cx, cy);

  // Biome-specific large low-luminance drafting motifs
  if (pal.biome === 'node_modules_abyss') {
    // Deep server trench racks running vertically at edges
    ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
    for (const side of [-1, 1]) {
      for (let i = 0; i < 4; i++) {
        const bx = side * (420 + i * 62);
        ctx.fillRect(bx - 18, -390, 36, 780);
        ctx.strokeStyle = hexToRgba(pal.biomeAccent, 0.1);
        ctx.lineWidth = 1.5;
        ctx.strokeRect(bx - 18, -390, 36, 780);
        // Tiny blinking-style rack LED rows
        ctx.fillStyle = hexToRgba(pal.biomeSecondary, 0.14);
        for (let y = -350; y <= 350; y += 56) {
          ctx.fillRect(bx - 10, y, 20, 4);
        }
        ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
      }
    }
  } else if (pal.biome === 'ai_slop_singularity') {
    // Cathedral rose-window arcs & skewed glitch perspective rays
    ctx.strokeStyle = hexToRgba(pal.biomeAccent, 0.08);
    ctx.lineWidth = 2;
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 165, Math.sin(a) * 165);
      ctx.lineTo(Math.cos(a) * 680, Math.sin(a) * 680);
      ctx.stroke();
    }
    ctx.strokeStyle = hexToRgba(pal.biomeSecondary, 0.09);
    ctx.setLineDash([14, 18]);
    ctx.beginPath();
    ctx.arc(0, 0, 340, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  } else {
    // Legacy Monolith: warm blueprint PCB bus traces framing the arena
    ctx.strokeStyle = hexToRgba(pal.biomeAccent, 0.085);
    ctx.lineWidth = 3;
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(-640, s * 290);
      ctx.lineTo(-300, s * 290);
      ctx.lineTo(-220, s * 210);
      ctx.lineTo(220, s * 210);
      ctx.lineTo(300, s * 290);
      ctx.lineTo(640, s * 290);
      ctx.stroke();
    }
    // Blueprint drafting corner bevels
    ctx.strokeStyle = hexToRgba(pal.biomeSecondary, 0.08);
    ctx.lineWidth = 2;
    ctx.strokeRect(-620, -370, 1240, 740);
  }

  // Concentric radar / furnace drafting rings around Prod Core
  const ringRadii = [88, 152, 238, 355];
  for (let i = 0; i < ringRadii.length; i++) {
    const r = ringRadii[i];
    ctx.strokeStyle = hexToRgba(i % 2 === 0 ? pal.biomeAccent : pal.biomeSecondary, i === 0 ? 0.24 : 0.11);
    ctx.lineWidth = i === 0 ? 2 : 1.2;
    if (i === 2) ctx.setLineDash([10, 10]);
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Subtle compass tick marks on outer Core bezel ring
  ctx.strokeStyle = hexToRgba(pal.biomeSecondary, 0.16);
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * Math.PI * 2;
    const inner = i % 3 === 0 ? 142 : 148;
    const outer = 156;
    ctx.moveTo(Math.cos(a) * inner, Math.sin(a) * inner);
    ctx.lineTo(Math.cos(a) * outer, Math.sin(a) * outer);
  }
  ctx.stroke();

  // Sunken power trench channels from Core (0, 0) to the 4 defense sockets
  for (const sp of CORE_SOCKET_POSITIONS) {
    ctx.strokeStyle = 'rgba(0,0,0,0.45)';
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(sp.x, sp.y);
    ctx.stroke();

    ctx.strokeStyle = hexToRgba(pal.biomeAccent, 0.22);
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(sp.x, sp.y);
    ctx.stroke();

    // Recessed octagonal socket base pad
    ctx.fillStyle = 'rgba(0,0,0,0.34)';
    ctx.beginPath();
    ctx.arc(sp.x, sp.y, 34, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = hexToRgba(pal.biomeSecondary, 0.2);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(sp.x, sp.y, 34, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Subtle diagonal blueprint hatch ticks near corners
  ctx.strokeStyle = hexToRgba(pal.biomeAccent, 0.09);
  ctx.lineWidth = 1.5;
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      ctx.save();
      ctx.translate(sx * 645, sy * 380);
      ctx.beginPath();
      ctx.moveTo(-sx * 48, 0);
      ctx.lineTo(0, 0);
      ctx.lineTo(0, -sy * 48);
      ctx.stroke();
      ctx.restore();
    }
  }

  if (pal.megacave) {
    // Faint giant ink-brush seal circle framing the center
    ctx.strokeStyle = hexToRgba(pal.biomeSecondary, 0.09);
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(0, 0, 290, 0.2, Math.PI * 1.92);
    ctx.stroke();
    ctx.fillStyle = hexToRgba(pal.biomeAccent, 0.055);
    ctx.font = `bold 82px ${FONT_MONO}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('故', -490, -220);
    ctx.fillText('則', 490, -220);
    ctx.fillText('不', -490, 220);
    ctx.fillText('非', 490, 220);
  }

  ctx.restore();
  return c;
}

function bakeGutterStrip(pal: ResolvedPalette): HTMLCanvasElement {
  const w = GUTTER_WIDTH;
  const h = GUTTER_LINES * GUTTER_LINE_H;
  const c = createCanvas(w, h);
  const ctx = c.getContext('2d');
  if (!ctx) return c;

  ctx.fillStyle = pal.gutterBg;
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = pal.gutterBorder;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(w - 0.75, 0);
  ctx.lineTo(w - 0.75, h);
  ctx.stroke();

  ctx.font = `11px ${FONT_MONO}`;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';

  for (let i = 0; i < GUTTER_LINES; i++) {
    const ln = i + 1;
    const y = i * GUTTER_LINE_H + GUTTER_LINE_H * 0.5;
    const mod = ln % 17;
    if (mod === 3 || mod === 11) {
      ctx.fillStyle = pal.diffPlus;
      ctx.fillRect(w - 4, y - 9, 3, 18);
    } else if (mod === 7) {
      ctx.fillStyle = pal.diffMinus;
      ctx.fillRect(w - 4, y - 9, 3, 18);
    }
    const lnStr = ln < 10 ? `00${ln}` : ln < 100 ? `0${ln}` : String(ln);
    ctx.fillStyle = mod === 0 ? pal.gutterAccent : pal.gutterText;
    ctx.fillText(lnStr, w - 9, y);
  }

  return c;
}

export function buildTextureCache(ctx: CanvasRenderingContext2D, initialPalette: ResolvedPalette): TextureCache {
  const glows: Record<GlowKind, HTMLCanvasElement> = {
    core: bakeGlowSprite('#ECFEFF', '#67E8F9', '#0891B2'),
    cyan: bakeGlowSprite('#E0F9FF', '#67E8F9', '#06B6D4'),
    amber: bakeGlowSprite('#FEF3C7', '#F0A63C', '#B45309'),
    jade: bakeGlowSprite('#D1FAE5', '#10B981', '#047857'),
    emerald: bakeGlowSprite('#ECFDF5', '#34D399', '#059669'),
    danger: bakeGlowSprite('#FEE2E2', '#EF4444', '#991B1B'),
    magenta: bakeGlowSprite('#FCE7F3', '#F472B6', '#9D174D'),
    gold: bakeGlowSprite('#FEF9C3', '#FBBF24', '#B45309'),
    white: bakeGlowSprite('#FFFFFF', '#E2E8F0', '#94A3B8'),
    violet: bakeGlowSprite('#F3E8FF', '#A855F7', '#581C87'),
    blue: bakeGlowSprite('#DBEAFE', '#3B82F6', '#1E3A8A'),
  };

  const grainTile = bakeGrainTile();
  const cache: TextureCache = {
    floorPatterns: new Map(),
    floorTiles: new Map(),
    arenaBackdrops: new Map(),
    gutterStrips: new Map(),
    grainTile,
    grainPattern: ctx.createPattern(grainTile, 'repeat'),
    glows,
    shadowSprite: bakeShadowSprite(),
    vignetteMask: bakeVignetteMask(),
  };

  ensureTextureVariant(cache, ctx, initialPalette);
  return cache;
}

export function ensureTextureVariant(
  cache: TextureCache,
  ctx: CanvasRenderingContext2D,
  pal: ResolvedPalette,
): { backdrop: HTMLCanvasElement; pattern: CanvasPattern | null; gutterStrip: HTMLCanvasElement } {
  const key = pal.variantKey;
  let backdrop = cache.arenaBackdrops.get(key);
  if (!backdrop) {
    backdrop = bakeArenaBackdrop(pal);
    cache.arenaBackdrops.set(key, backdrop);
  }
  let tile = cache.floorTiles.get(key);
  if (!tile) {
    tile = bakeFloorTile(pal);
    cache.floorTiles.set(key, tile);
    cache.floorPatterns.set(key, ctx.createPattern(tile, 'repeat'));
  }
  let gutterStrip = cache.gutterStrips.get(key);
  if (!gutterStrip) {
    gutterStrip = bakeGutterStrip(pal);
    cache.gutterStrips.set(key, gutterStrip);
  }
  return { backdrop, pattern: cache.floorPatterns.get(key) ?? null, gutterStrip };
}

/** Rebuild CanvasPattern handles when switching active target context (e.g. WebGL2 <-> Canvas2D fallback). */
export function refreshTexturePatterns(cache: TextureCache, ctx: CanvasRenderingContext2D): void {
  cache.grainPattern = ctx.createPattern(cache.grainTile, 'repeat');
  for (const [key, tile] of cache.floorTiles.entries()) {
    cache.floorPatterns.set(key, ctx.createPattern(tile, 'repeat'));
  }
}

export function disposeTextureCache(cache: TextureCache): void {
  cache.floorPatterns.clear();
  cache.floorTiles.clear();
  cache.arenaBackdrops.clear();
  cache.gutterStrips.clear();
}
