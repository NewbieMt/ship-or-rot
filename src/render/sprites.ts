/**
 * Procedural layered vector rigs for every entity in SHIP OR ROT: Ponytail x Caveman.
 *
 * Includes:
 *   - Secondary motion (5-segment spring ponytail hair lag, cape/robe sway)
 *   - Grounded 2.5D shadows, squash-and-stretch, hit flash, directional facing
 *   - Strict colorblind-safe geometric silhouettes + dark outer halos
 *   - Heroes: Ponytail, Caveman, Megacave
 *   - Prod Core / Quota Furnace + 4 socketed defense turrets (Blocks)
 *   - Cavecrew drones (Investigator, Builder, Reviewer)
 *   - ALL 9 enemies + ALL 4 multi-part articulated bosses
 *   - ALL 8 pickups (with mimic tells!) + projectiles + hazards + status sigils
 */

import { FONT_MONO } from '../core/constants';
import type {
  BossState,
  CavecrewDrone,
  CoreSocket,
  CoreState,
  Enemy,
  GameState,
  HazardZone,
  HeroId,
  HeroState,
  Pickup,
  Projectile,
  SeveritySigil,
  Vec2,
} from '../core/types';
import { getRoleColor, getRoleCore, getRoleHalo, getSigilColor, hexToRgba, type ResolvedPalette } from './palette';
import type { TextureCache } from './textures';

interface HairNode {
  x: number;
  y: number;
}

interface HeroRigMem {
  initialized: boolean;
  tail: HairNode[];
  lastX: number;
  lastY: number;
}

const heroRigMems: Record<HeroId, HeroRigMem> = {
  ponytail: { initialized: false, tail: [{ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }], lastX: 0, lastY: 0 },
  caveman: { initialized: false, tail: [{ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }], lastX: 0, lastY: 0 },
  megacave: { initialized: false, tail: [{ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }], lastX: 0, lastY: 0 },
};

const RUNE_CYCLE = ['故', '則', '不', '非'];

export function resetHeroRigMemories(): void {
  for (const k of ['ponytail', 'caveman', 'megacave'] as const) {
    heroRigMems[k].initialized = false;
  }
}

export function drawShadow(
  ctx: CanvasRenderingContext2D,
  textures: TextureCache,
  x: number,
  y: number,
  radius: number,
  alpha = 0.52,
): void {
  ctx.save();
  ctx.globalAlpha = alpha;
  const w = radius * 2.55;
  const h = radius * 1.15;
  ctx.drawImage(textures.shadowSprite, x - w * 0.5, y + radius * 0.58 - h * 0.5, w, h);
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Severity Sigils & Status Overlays
// ---------------------------------------------------------------------------

export function drawSeveritySigil(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  sigil: SeveritySigil,
  size: number,
  pal: ResolvedPalette,
): void {
  if (sigil === 'none') return;
  const col = getSigilColor(pal, sigil);
  ctx.save();
  ctx.translate(x, y);
  ctx.lineJoin = 'round';
  ctx.fillStyle = col;
  ctx.strokeStyle = pal.haloColor;
  ctx.lineWidth = 2.6 + pal.haloWidthBonus * 0.5;

  switch (sigil) {
    case 'bug': {
      // Spiked diamond (distinct shape for colorblind readability)
      ctx.beginPath();
      ctx.moveTo(0, -size * 1.25);
      ctx.lineTo(size * 0.95, 0);
      ctx.lineTo(0, size * 1.25);
      ctx.lineTo(-size * 0.95, 0);
      ctx.closePath();
      ctx.stroke();
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(0, 0, size * 0.25, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'risk': {
      // Sharp warning triangle
      ctx.beginPath();
      ctx.moveTo(0, -size * 1.15);
      ctx.lineTo(size * 1.1, size * 0.9);
      ctx.lineTo(-size * 1.1, size * 0.9);
      ctx.closePath();
      ctx.stroke();
      ctx.fill();
      ctx.fillStyle = '#090b10';
      ctx.fillRect(-1.1, -size * 0.45, 2.2, size * 0.72);
      ctx.fillRect(-1.1, size * 0.42, 2.2, 2.2);
      break;
    }
    case 'nit': {
      // Crisp square
      ctx.beginPath();
      ctx.rect(-size * 0.85, -size * 0.85, size * 1.7, size * 1.7);
      ctx.stroke();
      ctx.fill();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 1.4;
      ctx.strokeRect(-size * 0.35, -size * 0.35, size * 0.7, size * 0.7);
      break;
    }
    case 'question': {
      // Hollow ring + center star dot
      ctx.strokeStyle = pal.haloColor;
      ctx.lineWidth = 4.2 + pal.haloWidthBonus * 0.5;
      ctx.beginPath();
      ctx.arc(0, 0, size * 0.9, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = col;
      ctx.lineWidth = 2.4;
      ctx.stroke();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.moveTo(0, -size * 0.45);
      ctx.lineTo(size * 0.45, 0);
      ctx.lineTo(0, size * 0.45);
      ctx.lineTo(-size * 0.45, 0);
      ctx.closePath();
      ctx.fill();
      break;
    }
  }
  ctx.restore();
}

export function drawLintedBrackets(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  nowSec: number,
  pal: ResolvedPalette,
): void {
  const pulse = Math.sin(nowSec * 12) * 2.2;
  const s = r + 7 + pulse;
  const corner = Math.max(6, r * 0.38);
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = pal.haloColor;
  ctx.lineWidth = 4.6;
  ctx.beginPath();
  // 4 L-brackets
  ctx.moveTo(-s, -s + corner); ctx.lineTo(-s, -s); ctx.lineTo(-s + corner, -s);
  ctx.moveTo(s - corner, -s); ctx.lineTo(s, -s); ctx.lineTo(s, -s + corner);
  ctx.moveTo(s, s - corner); ctx.lineTo(s, s); ctx.lineTo(s - corner, s);
  ctx.moveTo(-s + corner, s); ctx.lineTo(-s, s); ctx.lineTo(-s, s - corner);
  ctx.stroke();

  ctx.strokeStyle = Math.sin(nowSec * 16) > 0 ? pal.roles.ponytail : pal.roles.bug;
  ctx.lineWidth = 2.1;
  ctx.stroke();
  ctx.restore();
}

export function drawDebtTethers(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  pal: ResolvedPalette,
  nowSec: number,
): void {
  const entries = state.debt.entries;
  if (entries.length === 0) return;
  const hero = state.heroes[state.activeHero];
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    if (e.resolved) continue;
    const pct = Math.max(0, Math.min(1, e.remainingSec / Math.max(0.1, e.maxSec)));
    const urgent = pct < 0.32;
    const col = urgent ? pal.roles.bug : pal.roles.risk;

    ctx.save();
    ctx.strokeStyle = hexToRgba(col, urgent ? 0.85 : 0.45);
    ctx.lineWidth = urgent ? 2.4 : 1.5;
    ctx.setLineDash([5, 6]);
    ctx.lineDashOffset = -nowSec * 36;
    ctx.beginPath();
    ctx.moveTo(e.pos.x, e.pos.y);
    ctx.lineTo(hero.pos.x, hero.pos.y);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.translate(e.pos.x, e.pos.y);
    ctx.fillStyle = '#120d08';
    ctx.strokeStyle = col;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 14.5, -Math.PI / 2, -Math.PI / 2 + pct * Math.PI * 2);
    ctx.stroke();

    ctx.font = `bold 8px ${FONT_MONO}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = col;
    ctx.fillText('sc:', 0, 0.5);
    ctx.restore();
  }
}

// ---------------------------------------------------------------------------
// Prod Core / Quota Furnace & 4 Defense Sockets (Blocks)
// ---------------------------------------------------------------------------

export function drawProdCore(
  ctx: CanvasRenderingContext2D,
  core: CoreState,
  pal: ResolvedPalette,
  nowSec: number,
  pagerActive: boolean,
): void {
  const hpPct = Math.max(0, Math.min(1, core.hp / Math.max(1, core.maxHp)));
  const crit = hpPct <= 0.3 || pagerActive;
  const warn = hpPct <= 0.58 && !crit;
  const heartCol = crit
    ? pal.roles.bug
    : warn
      ? pal.roles.risk
      : pal.megacave
        ? pal.roles.megacave
        : pal.roles.core;
  const pulse = Math.sin(nowSec * (crit ? 11 : 3.2)) * 0.5 + 0.5;
  const r = core.radius;

  ctx.save();
  ctx.translate(core.pos.x, core.pos.y);

  // Outer warning beacon sweep when low HP / 3:00 AM alarm
  if (crit) {
    ctx.save();
    ctx.rotate(nowSec * 3.8);
    ctx.fillStyle = hexToRgba(pal.roles.bug, 0.14 + pulse * 0.14);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, r * 3.4, -0.35, 0.35);
    ctx.closePath();
    ctx.fill();
    ctx.rotate(Math.PI);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, r * 3.4, -0.35, 0.35);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Sunken octagonal furnace plinth
  ctx.fillStyle = '#090c10';
  ctx.strokeStyle = pal.haloColor;
  ctx.lineWidth = 6;
  drawOctagon(ctx, r + 14);
  ctx.stroke();
  ctx.fill();

  ctx.fillStyle = '#1b222c';
  ctx.strokeStyle = hexToRgba(heartCol, 0.55);
  ctx.lineWidth = 2.5;
  drawOctagon(ctx, r + 10);
  ctx.fill();
  ctx.stroke();

  // Rotating outer industrial turbine ring with bolted teeth
  ctx.save();
  ctx.rotate(nowSec * (crit ? 1.5 : 0.48));
  ctx.strokeStyle = pal.megacave ? '#a8936e' : '#475569';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(0, 0, r + 1, 0, Math.PI * 2);
  ctx.stroke();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    ctx.fillStyle = i % 2 === 0 ? heartCol : '#94a3b8';
    ctx.beginPath();
    ctx.arc(Math.cos(a) * (r + 1), Math.sin(a) * (r + 1), 3.2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Inner counter-rotating coil ring
  ctx.save();
  ctx.rotate(-nowSec * (1.2 + core.bonfireHeat * 0.015));
  ctx.strokeStyle = hexToRgba(heartCol, 0.85);
  ctx.lineWidth = 3.2;
  ctx.setLineDash([12, 8]);
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.72, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();

  // Glowing furnace hearth core (moderated inner luminance keeps PROD/3AM crisp under bloom)
  const innerR = r * (0.48 + pulse * 0.07 + core.bonfireHeat * 0.0014);
  ctx.fillStyle = core.hitFlash > 0 ? '#e2e8f0' : heartCol;
  ctx.beginPath();
  ctx.arc(0, 0, innerR, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = crit ? '#fca5a5' : pal.roleCore.core;
  ctx.globalAlpha = 0.56;
  ctx.beginPath();
  ctx.arc(0, 0, innerR * 0.62, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;

  // Center core glyph / furnace mark
  ctx.font = `bold 11px ${FONT_MONO}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#090b10';
  ctx.fillText(crit ? '3AM' : 'PROD', 0, 0.5);

  // Diegetic circular HP arc around bezel
  ctx.strokeStyle = 'rgba(0,0,0,0.55)';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(0, 0, r + 20, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = heartCol;
  ctx.lineWidth = 3.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(0, 0, r + 20, -Math.PI / 2, -Math.PI / 2 + hpPct * Math.PI * 2);
  ctx.stroke();

  // Heat pips at bottom of pedestal
  const pips = 5;
  const filledPips = Math.round((core.bonfireHeat / 100) * pips);
  for (let i = 0; i < pips; i++) {
    const px = (i - 2) * 8;
    ctx.fillStyle = i < filledPips ? pal.roles.caveman : '#1e293b';
    ctx.fillRect(px - 2.5, r + 27, 5, 3);
  }

  // Shield dome when shielded
  if (core.shieldTimer > 0 && core.shieldHp > 0) {
    ctx.strokeStyle = hexToRgba(pal.roles.nit, 0.85);
    ctx.fillStyle = hexToRgba(pal.roles.nit, 0.14);
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, r + 29, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  ctx.restore();
}

export function drawCoreSocket(
  ctx: CanvasRenderingContext2D,
  socket: CoreSocket,
  pal: ResolvedPalette,
  nowSec: number,
  targetPos?: Vec2 | null,
): void {
  ctx.save();
  ctx.translate(socket.pos.x, socket.pos.y);

  if (!socket.kind || !socket.active) {
    // Empty socket pad
    ctx.fillStyle = '#0f141b';
    ctx.strokeStyle = hexToRgba(pal.biomeSecondary, 0.25);
    ctx.lineWidth = 1.6;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.arc(0, 0, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.font = `10px ${FONT_MONO}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = hexToRgba(pal.biomeSecondary, 0.35);
    ctx.fillText(`0${socket.slot + 1}`, 0, 0.5);
    ctx.restore();
    return;
  }

  const aimAngle = targetPos
    ? Math.atan2(targetPos.y - socket.pos.y, targetPos.x - socket.pos.x)
    : nowSec * 0.6 + socket.slot * 1.5;
  const pulse = Math.max(0, socket.pulseTimer * 3);

  // Dark pedestal outline
  ctx.fillStyle = '#11161e';
  ctx.strokeStyle = pal.haloColor;
  ctx.lineWidth = 4.5 + pal.haloWidthBonus * 0.5;
  drawOctagon(ctx, 21);
  ctx.stroke();
  ctx.fill();

  switch (socket.kind) {
    case 'test_summary': {
      // Linter Laser Dish
      ctx.strokeStyle = pal.roles.emerald;
      ctx.lineWidth = 2;
      drawOctagon(ctx, 18);
      ctx.stroke();
      ctx.save();
      ctx.rotate(aimAngle);
      ctx.fillStyle = '#1e293b';
      ctx.strokeStyle = pal.roles.emerald;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 11, -Math.PI * 0.68, Math.PI * 0.68, true);
      ctx.lineTo(14, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = pulse > 0.2 ? '#FFFFFF' : pal.roles.emerald;
      ctx.beginPath();
      ctx.arc(10, 0, 3.6 + pulse * 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      break;
    }
    case 'wait_for': {
      // Cache Bumper Coil
      const bounceR = 14 + Math.sin(nowSec * 6) * 1.5 + pulse * 5;
      ctx.strokeStyle = pal.roles.nit;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, bounceR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#1e293b';
      ctx.strokeStyle = '#60A5FA';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(0, 0, 9.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#E0F2FE';
      ctx.beginPath();
      ctx.arc(0, 0, 4, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'json_peek': {
      // GC Slicing Magnet (twin spinning jaws)
      ctx.strokeStyle = pal.roles.gold;
      ctx.lineWidth = 1.8;
      drawOctagon(ctx, 18);
      ctx.stroke();
      ctx.save();
      ctx.rotate(nowSec * 2.4 + socket.slot);
      for (const s of [-1, 1]) {
        ctx.strokeStyle = pal.roles.gold;
        ctx.lineWidth = 3.6;
        ctx.beginPath();
        ctx.arc(0, 0, 10.5, s > 0 ? -0.9 : Math.PI - 0.9, s > 0 ? 0.9 : Math.PI + 0.9);
        ctx.stroke();
      }
      ctx.fillStyle = '#FEF9C3';
      ctx.beginPath();
      ctx.arc(0, 0, 4 + pulse * 1.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      break;
    }
    case 'first_error': {
      // CI/CD Tesla Spire
      ctx.strokeStyle = pal.roles.question;
      ctx.lineWidth = 2;
      drawOctagon(ctx, 18);
      ctx.stroke();
      // Stacked coil rings
      for (let i = 0; i < 3; i++) {
        ctx.strokeStyle = i % 2 === 0 ? pal.roles.caveman : pal.roles.question;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(0, 0, 12 - i * 3, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.fillStyle = pulse > 0.2 ? '#FFFFFF' : '#E9D5FF';
      ctx.beginPath();
      ctx.arc(0, 0, 4.8 + pulse * 2.4, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
  }

  // Level pips
  const lv = Math.min(5, socket.level);
  for (let i = 0; i < lv; i++) {
    const px = (i - (lv - 1) * 0.5) * 6;
    ctx.fillStyle = '#FEF9C3';
    ctx.beginPath();
    ctx.arc(px, 23, 1.8, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

// ---------------------------------------------------------------------------
// Heroes (Ponytail, Caveman, Megacave)
// ---------------------------------------------------------------------------

function updateHeroTail(mem: HeroRigMem, anchorX: number, anchorY: number, facing: number, nowSec: number, segLen: number): void {
  const tail = mem.tail;
  if (!mem.initialized) {
    mem.initialized = true;
    for (let i = 0; i < tail.length; i++) {
      tail[i].x = anchorX - Math.cos(facing) * i * segLen;
      tail[i].y = anchorY - Math.sin(facing) * i * segLen;
    }
  }
  const backX = -Math.cos(facing);
  const backY = -Math.sin(facing);
  const perpX = -backY;
  const perpY = backX;
  tail[0].x = anchorX;
  tail[0].y = anchorY;

  for (let i = 1; i < tail.length; i++) {
    const prev = tail[i - 1];
    const curr = tail[i];
    // Natural wind/sway pull behind head
    const sway = Math.sin(nowSec * 6.5 - i * 0.9) * (1.8 + i * 0.7);
    const tx = curr.x + backX * 2.4 + perpX * sway * 0.28;
    const ty = curr.y + backY * 2.4 + perpY * sway * 0.28;
    const dx = tx - prev.x;
    const dy = ty - prev.y;
    const dist = Math.hypot(dx, dy) || 1;
    curr.x = prev.x + (dx / dist) * segLen;
    curr.y = prev.y + (dy / dist) * segLen;
  }
}

export function drawHero(
  ctx: CanvasRenderingContext2D,
  hero: HeroState,
  pal: ResolvedPalette,
  nowSec: number,
  ghostAlpha = 1,
): void {
  if (!hero.alive) return;
  const flash = hero.hitFlash > 0;
  const invulnBlink = hero.invulnTimer > 0 && Math.floor(nowSec * 22) % 2 === 0;
  const speed = Math.hypot(hero.vel.x, hero.vel.y);
  const bob = Math.sin(hero.animPhase * 2.2) * (speed > 20 ? 2.8 : 1.3);
  const stretchX = hero.dashTimer > 0 ? 1.24 : 1 + Math.min(0.08, speed / 2600);
  const stretchY = hero.dashTimer > 0 ? 0.8 : 1 - Math.min(0.06, speed / 3400);

  ctx.save();
  ctx.globalAlpha = ghostAlpha * (invulnBlink ? 0.58 : 1);

  if (hero.id === 'ponytail') {
    drawHeroPonytail(ctx, hero, pal, nowSec, bob, stretchX, stretchY, flash);
  } else if (hero.id === 'caveman') {
    drawHeroCaveman(ctx, hero, pal, nowSec, bob, stretchX, stretchY, flash);
  } else {
    drawHeroMegacave(ctx, hero, pal, nowSec, bob, stretchX, stretchY, flash);
  }

  // Diegetic ground ring & standing charge arc
  if (hero.chargeReady || hero.stillTimer > 0.2) {
    const pct = hero.chargeReady ? 1 : Math.min(1, hero.stillTimer / 0.8);
    ctx.save();
    ctx.translate(hero.pos.x, hero.pos.y);
    ctx.strokeStyle = hero.chargeReady ? pal.roles.gold : hexToRgba(pal.roles.ponytail, 0.72);
    ctx.lineWidth = hero.chargeReady ? 3 : 2;
    ctx.beginPath();
    ctx.arc(0, 0, hero.radius + 9, -Math.PI / 2, -Math.PI / 2 + pct * Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  ctx.restore();
}

function drawHeroPonytail(
  ctx: CanvasRenderingContext2D,
  hero: HeroState,
  pal: ResolvedPalette,
  nowSec: number,
  bob: number,
  sx: number,
  sy: number,
  flash: boolean,
): void {
  const x = hero.pos.x;
  const y = hero.pos.y + bob;
  const f = hero.facing;
  const mem = heroRigMems.ponytail;

  // Update swaying ponytail hair ribbon in world space!
  const anchorX = x - Math.cos(f) * 8;
  const anchorY = y - 6 - Math.sin(f) * 7;
  updateHeroTail(mem, anchorX, anchorY, f, nowSec, 7.2);

  // Orbiting Tree-Shake snip blade
  const snipA = nowSec * 3.1;
  const snipX = x + Math.cos(snipA) * 34;
  const snipY = y + Math.sin(snipA) * 26;
  ctx.save();
  ctx.translate(snipX, snipY);
  ctx.rotate(snipA + Math.PI * 0.5);
  ctx.fillStyle = pal.haloColor;
  ctx.beginPath();
  ctx.arc(0, 0, 8.5, -1.1, 1.1);
  ctx.quadraticCurveTo(-2, 0, 0, -7);
  ctx.fill();
  ctx.fillStyle = pal.roles.ponytail;
  ctx.beginPath();
  ctx.arc(0, 0, 6.2, -1.0, 1.0);
  ctx.quadraticCurveTo(-1, 0, 0, -5);
  ctx.fill();
  ctx.restore();

  // Flowing articulated ponytail ribbon behind hero
  const tail = mem.tail;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = pal.haloColor;
  ctx.lineWidth = 11.5;
  ctx.beginPath();
  ctx.moveTo(tail[0].x, tail[0].y);
  for (let i = 1; i < tail.length; i++) ctx.lineTo(tail[i].x, tail[i].y);
  ctx.stroke();

  ctx.strokeStyle = flash ? '#FFFFFF' : '#2d3748';
  ctx.lineWidth = 7.4;
  ctx.stroke();

  ctx.strokeStyle = flash ? '#FFFFFF' : pal.roles.ponytail;
  ctx.lineWidth = 2.0;
  ctx.beginPath();
  ctx.moveTo(tail[0].x, tail[0].y);
  for (let i = 1; i < tail.length - 1; i++) ctx.lineTo(tail[i].x, tail[i].y);
  ctx.stroke();

  // Glowing cyan hair-tie scrunch
  ctx.fillStyle = pal.roles.ponytail;
  ctx.beginPath();
  ctx.arc(tail[0].x, tail[0].y, 4.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Body & facing rotation
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(sx, sy);

  // Dark crisp outer halo ring
  ctx.fillStyle = pal.haloColor;
  ctx.beginPath();
  ctx.arc(0, 2, 18.5 + pal.haloWidthBonus, 0, Math.PI * 2);
  ctx.fill();

  // Dark charcoal hoodie torso
  ctx.fillStyle = flash ? '#FFFFFF' : '#1F2937';
  ctx.strokeStyle = pal.roles.ponytail;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.ellipse(0, 3, 15.5, 13.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Chalk hoodie zipper seam / collar
  if (!flash) {
    ctx.strokeStyle = '#9CA3AF';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(Math.cos(f) * 2, 4);
    ctx.lineTo(Math.cos(f) * 11, 8);
    ctx.stroke();
  }

  // Off-hand coffee mug + tiny steam curl
  const mugA = f - 1.15;
  const mugX = Math.cos(mugA) * 16;
  const mugY = Math.sin(mugA) * 14;
  ctx.fillStyle = pal.haloColor;
  ctx.fillRect(mugX - 5.5, mugY - 6, 11, 12);
  ctx.fillStyle = '#F3F4F6';
  ctx.fillRect(mugX - 4, mugY - 4.5, 8, 9);
  ctx.fillStyle = '#78350F';
  ctx.fillRect(mugX - 3, mugY - 3.5, 6, 2.5);
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.lineWidth = 1.2;
  const steamOff = Math.sin(nowSec * 5) * 1.5;
  ctx.beginPath();
  ctx.moveTo(mugX, mugY - 6);
  ctx.quadraticCurveTo(mugX + steamOff, mugY - 10, mugX - steamOff, mugY - 14);
  ctx.stroke();

  // Head
  ctx.fillStyle = flash ? '#FFFFFF' : '#F3F4F6';
  ctx.strokeStyle = pal.haloColor;
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.arc(0, -5, 11.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Dark hair bangs cap
  if (!flash) {
    ctx.fillStyle = '#1E293B';
    ctx.beginPath();
    ctx.arc(0, -6.5, 11.2, Math.PI * 0.92, Math.PI * 2.08);
    ctx.closePath();
    ctx.fill();
  }

  // Iconic oval wire-rim glasses facing aim direction
  const gx = Math.cos(f) * 3.8;
  const gy = -4.5 + Math.sin(f) * 1.8;
  ctx.fillStyle = hero.chargeReady ? '#FEF9C3' : '#0F172A';
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.ellipse(gx - 3.8, gy, 3.6, 2.6, 0, 0, Math.PI * 2);
  ctx.ellipse(gx + 3.8, gy, 3.6, 2.6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Diagonal WHITE GLINT flare on glasses (always bright on crit/charge/dash!)
  const glintStrong = hero.glintTimer > 0 || hero.chargeReady || hero.dashTimer > 0;
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = glintStrong ? 2.1 : 1.1;
  ctx.beginPath();
  ctx.moveTo(gx - 5.4, gy + 1.4);
  ctx.lineTo(gx - 2.0, gy - 1.6);
  ctx.moveTo(gx + 2.2, gy + 1.4);
  ctx.lineTo(gx + 5.6, gy - 1.6);
  ctx.stroke();

  if (glintStrong) {
    ctx.save();
    ctx.translate(gx + 4, gy - 1);
    const fs = 8 + Math.sin(nowSec * 28) * 2;
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.moveTo(0, -fs); ctx.lineTo(1.5, -1.5);
    ctx.lineTo(fs, 0); ctx.lineTo(1.5, 1.5);
    ctx.lineTo(0, fs); ctx.lineTo(-1.5, 1.5);
    ctx.lineTo(-fs, 0); ctx.lineTo(-1.5, -1.5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Sleek cyan Railgun ("The One-Liner") with recoil kick
  ctx.save();
  ctx.rotate(f);
  const kick = hero.recoil * 7;
  ctx.translate(10 - kick, 6);
  ctx.fillStyle = pal.haloColor;
  ctx.fillRect(-3, -5.2, 27, 10.4);
  ctx.fillStyle = '#1E293B';
  ctx.fillRect(-1, -3.5, 23, 7);
  ctx.fillStyle = hero.chargeReady ? pal.roles.gold : pal.roles.ponytail;
  ctx.fillRect(4, -1.4, 17, 2.8);
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.arc(22, 0, hero.chargeReady ? 3.8 : 2.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.restore();
}

function drawHeroCaveman(
  ctx: CanvasRenderingContext2D,
  hero: HeroState,
  pal: ResolvedPalette,
  nowSec: number,
  bob: number,
  sx: number,
  sy: number,
  flash: boolean,
): void {
  const x = hero.pos.x;
  const y = hero.pos.y + bob;
  const f = hero.facing;
  const breath = Math.sin(nowSec * 4.5) * 0.04;

  // Orbiting mini basalt stones when energy high
  if (hero.energy > 35) {
    const count = hero.energy > 75 ? 2 : 1;
    for (let i = 0; i < count; i++) {
      const a = nowSec * 2.8 + i * Math.PI;
      ctx.fillStyle = '#292524';
      ctx.strokeStyle = pal.roles.caveman;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(x + Math.cos(a) * 32, y + Math.sin(a) * 24, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }

  ctx.save();
  ctx.translate(x, y);
  ctx.scale(sx + breath, sy - breath * 0.5);

  // Dark crisp outer halo
  ctx.fillStyle = pal.haloColor;
  ctx.beginPath();
  ctx.arc(0, 1, 21 + pal.haloWidthBonus, 0, Math.PI * 2);
  ctx.fill();

  // Broad fur pelt & terracotta shoulders
  ctx.fillStyle = flash ? '#FFFFFF' : '#78350F';
  ctx.strokeStyle = pal.roles.caveman;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.ellipse(0, 3, 18.5, 15, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Diagonal leather strap & bone clasp
  if (!flash) {
    ctx.strokeStyle = '#B45309';
    ctx.lineWidth = 5.5;
    ctx.beginPath();
    ctx.moveTo(-12, -6);
    ctx.lineTo(12, 11);
    ctx.stroke();
    ctx.fillStyle = '#FEF3C7';
    ctx.beginPath();
    ctx.arc(0, 2.5, 3.6, 0, Math.PI * 2);
    ctx.fill();
  }

  // Wild spiky hair halo
  if (!flash) {
    ctx.fillStyle = '#3B2314';
    ctx.strokeStyle = pal.haloColor;
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i < 9; i++) {
      const a = Math.PI * 0.78 + (i / 8) * Math.PI * 1.44;
      const rad = i % 2 === 0 ? 17.5 : 13;
      const px = Math.cos(a) * rad;
      const py = -5 + Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // Head
  ctx.fillStyle = flash ? '#FFFFFF' : '#D99B66';
  ctx.strokeStyle = pal.haloColor;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.arc(0, -4, 11.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Wild bushy beard
  if (!flash) {
    ctx.fillStyle = '#3B2314';
    ctx.beginPath();
    ctx.arc(Math.cos(f) * 2.5, -0.5, 10.2, 0.1, Math.PI - 0.1);
    ctx.lineTo(-4, 10);
    ctx.lineTo(0, 12);
    ctx.lineTo(4, 10);
    ctx.closePath();
    ctx.fill();

    // Heavy brow ridge & fierce amber eyes
    const ex = Math.cos(f) * 3.5;
    ctx.fillStyle = '#29170D';
    ctx.fillRect(ex - 7, -8.5, 14, 3.2);
    ctx.fillStyle = '#FEF3C7';
    ctx.beginPath();
    ctx.arc(ex - 3.2, -5.2, 1.9, 0, Math.PI * 2);
    ctx.arc(ex + 3.2, -5.2, 1.9, 0, Math.PI * 2);
    ctx.fill();
  }

  // Oversized glowing amber basalt stone club!
  const swingProg = hero.clubSwingTimer > 0 ? 1 - hero.clubSwingTimer / 0.24 : 0;
  const swingDir = hero.clubSwingDir || (hero.swingComboIndex % 2 === 0 ? 1 : -1);
  const swingOffset = hero.clubSwingTimer > 0
    ? (swingProg * 2.2 - 1.1) * swingDir
    : Math.sin(nowSec * 3.5) * 0.12 + 0.55;

  ctx.save();
  ctx.rotate(f + swingOffset);
  ctx.translate(14, 0);
  // Handle
  ctx.fillStyle = '#5C3A21';
  ctx.strokeStyle = pal.haloColor;
  ctx.lineWidth = 2;
  ctx.fillRect(-4, -3.2, 16, 6.4);
  ctx.strokeRect(-4, -3.2, 16, 6.4);
  // Huge chiseled basalt boulder head
  ctx.fillStyle = '#292524';
  ctx.strokeStyle = pal.haloColor;
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.moveTo(10, -8);
  ctx.lineTo(28, -14);
  ctx.lineTo(38, -4);
  ctx.lineTo(36, 9);
  ctx.lineTo(23, 14);
  ctx.lineTo(10, 7);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // Glowing amber magma crack runes inside club
  ctx.strokeStyle = pal.roles.caveman;
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(14, -1);
  ctx.lineTo(24, -6);
  ctx.lineTo(33, 2);
  ctx.moveTo(24, -6);
  ctx.lineTo(25, 8);
  ctx.stroke();
  ctx.strokeStyle = '#FEF3C7';
  ctx.lineWidth = 1.1;
  ctx.stroke();
  ctx.restore();

  ctx.restore();
}

function drawHeroMegacave(
  ctx: CanvasRenderingContext2D,
  hero: HeroState,
  pal: ResolvedPalette,
  nowSec: number,
  bob: number,
  sx: number,
  sy: number,
  flash: boolean,
): void {
  const x = hero.pos.x;
  const y = hero.pos.y + bob;
  const mem = heroRigMems.megacave;
  updateHeroTail(mem, x - Math.cos(hero.facing) * 6, y + 4, hero.facing, nowSec, 6.2);

  // Orbiting classical scroll emitting jade rune
  const scrollA = nowSec * 1.9;
  const scrollX = x + Math.cos(scrollA) * 32;
  const scrollY = y + Math.sin(scrollA) * 24 - 4;
  ctx.save();
  ctx.translate(scrollX, scrollY);
  ctx.rotate(Math.sin(nowSec * 3) * 0.25);
  ctx.fillStyle = '#FEF3C7';
  ctx.strokeStyle = '#18181B';
  ctx.lineWidth = 2;
  ctx.fillRect(-10, -7, 20, 14);
  ctx.strokeRect(-10, -7, 20, 14);
  ctx.fillStyle = '#10B981';
  ctx.fillRect(-12, -8, 3, 16);
  ctx.fillRect(9, -8, 3, 16);
  ctx.font = `bold 10px ${FONT_MONO}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#18181B';
  ctx.fillText(RUNE_CYCLE[hero.runeCycleIndex % 4], 0, 0.5);
  ctx.restore();

  // Floating glowing jade imperial seal above shoulder
  const sealX = x - Math.cos(hero.facing) * 18;
  const sealY = y - 24 + Math.sin(nowSec * 4.2) * 3;
  ctx.save();
  ctx.translate(sealX, sealY);
  ctx.rotate(Math.sin(nowSec * 2) * 0.2);
  ctx.fillStyle = pal.haloColor;
  ctx.fillRect(-8, -8, 16, 16);
  ctx.fillStyle = pal.roles.megacave;
  ctx.fillRect(-6, -6, 12, 12);
  ctx.strokeStyle = '#FEF3C7';
  ctx.lineWidth = 1.4;
  ctx.strokeRect(-4, -4, 8, 8);
  ctx.restore();

  // Flowing ink-brush robe ribbon trail
  const tail = mem.tail;
  ctx.save();
  ctx.strokeStyle = hexToRgba(pal.roles.megacave, 0.55);
  ctx.lineWidth = 8;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(tail[0].x, tail[0].y);
  for (let i = 1; i < tail.length; i++) ctx.lineTo(tail[i].x, tail[i].y);
  ctx.stroke();
  ctx.restore();

  ctx.save();
  ctx.translate(x, y);
  ctx.scale(sx, sy);

  // Outer halo
  ctx.fillStyle = pal.haloColor;
  ctx.beginPath();
  ctx.arc(0, 1, 19.5 + pal.haloWidthBonus, 0, Math.PI * 2);
  ctx.fill();

  // Sumi-e ink-brush robe with parchment trim
  ctx.fillStyle = flash ? '#FFFFFF' : '#18181B';
  ctx.strokeStyle = pal.roles.megacave;
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(0, -14);
  ctx.lineTo(17, 13);
  ctx.lineTo(0, 17);
  ctx.lineTo(-17, 13);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  if (!flash) {
    ctx.strokeStyle = '#FEF3C7';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-6, -4);
    ctx.lineTo(0, 10);
    ctx.lineTo(6, -4);
    ctx.stroke();
  }

  // Bamboo sage conical hat silhouette + glowing jade eyes
  ctx.fillStyle = flash ? '#FFFFFF' : '#FEF3C7';
  ctx.strokeStyle = '#18181B';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.ellipse(0, -6, 15, 7.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  if (!flash) {
    ctx.fillStyle = pal.roles.megacave;
    ctx.beginPath();
    ctx.arc(Math.cos(hero.facing) * 3 - 3, -1, 2, 0, Math.PI * 2);
    ctx.arc(Math.cos(hero.facing) * 3 + 3, -1, 2, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

// ---------------------------------------------------------------------------
// Cavecrew Drones
// ---------------------------------------------------------------------------

export function drawDrone(
  ctx: CanvasRenderingContext2D,
  drone: CavecrewDrone,
  ownerPos: Vec2,
  pal: ResolvedPalette,
  nowSec: number,
): void {
  const bob = Math.sin(nowSec * 5 + drone.id) * 2.5;
  const x = drone.pos.x;
  const y = drone.pos.y + bob;

  // Faint link tether to hero
  ctx.save();
  ctx.strokeStyle = hexToRgba(pal.biomeSecondary, 0.16);
  ctx.lineWidth = 1;
  ctx.setLineDash([3, 5]);
  ctx.beginPath();
  ctx.moveTo(ownerPos.x, ownerPos.y);
  ctx.lineTo(x, y);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();

  // Investigator ping beam + target reticle
  if (drone.kind === 'investigator' && drone.lastPingPos && drone.lastPingTimer > 0) {
    const a = Math.min(1, drone.lastPingTimer * 2);
    ctx.save();
    ctx.strokeStyle = hexToRgba(pal.roles.ponytail, a * 0.6);
    ctx.lineWidth = 1.6;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(drone.lastPingPos.x, drone.lastPingPos.y);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.arc(drone.lastPingPos.x, drone.lastPingPos.y, 14 + (1 - a) * 14, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = pal.haloColor;
  ctx.beginPath();
  ctx.arc(0, 0, 12.5 + pal.haloWidthBonus * 0.5, 0, Math.PI * 2);
  ctx.fill();

  if (drone.kind === 'investigator') {
    // Radar dish drone
    ctx.fillStyle = '#0F172A';
    ctx.strokeStyle = pal.roles.ponytail;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 9.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.rotate(nowSec * 3.2);
    ctx.strokeStyle = pal.roles.ponytail;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 6, -0.7, 0.7);
    ctx.stroke();
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(5, 0, 2, 0, Math.PI * 2);
    ctx.fill();
  } else if (drone.kind === 'builder') {
    // Amber wrench-turret sparker
    ctx.fillStyle = '#292524';
    ctx.strokeStyle = pal.roles.caveman;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.rect(-8.5, -8.5, 17, 17);
    ctx.fill();
    ctx.stroke();
    ctx.rotate(Math.sin(nowSec * 7) * 0.35);
    ctx.fillStyle = pal.roles.gold;
    ctx.fillRect(-6, -2, 12, 4);
    ctx.fillRect(-2, -6, 4, 12);
  } else {
    // Reviewer stamp pad cycling severity sigil
    const sigils: SeveritySigil[] = ['bug', 'risk', 'nit', 'question'];
    const cur = sigils[Math.floor(nowSec * 1.6) % sigils.length];
    ctx.fillStyle = '#18181B';
    ctx.strokeStyle = getSigilColor(pal, cur);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    drawSeveritySigil(ctx, 0, 0, cur, 5.2, pal);
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------
// ALL 9 Enemies
// ---------------------------------------------------------------------------

export function drawEnemy(
  ctx: CanvasRenderingContext2D,
  e: Enemy,
  pal: ResolvedPalette,
  nowSec: number,
): void {
  const flash = e.hitFlash > 0;
  const x = e.pos.x;
  const y = e.pos.y;
  const r = Math.max(8, e.radius * (0.75 + e.scale * 0.25) * (1 - e.compressedFactor * 0.25));

  // Telegraph laser / ring rendered beneath body
  if (e.telegraphTimer > 0 && e.telegraphMax > 0) {
    const pct = 1 - Math.max(0, e.telegraphTimer / e.telegraphMax);
    ctx.save();
    if (e.telegraphTarget) {
      ctx.strokeStyle = hexToRgba(pal.roles.bug, 0.35 + pct * 0.6);
      ctx.lineWidth = 1.5 + pct * 2.5;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(e.telegraphTarget.x, e.telegraphTarget.y);
      ctx.stroke();
      ctx.setLineDash([]);
    } else {
      ctx.strokeStyle = hexToRgba(pal.roles.risk, 0.4 + pct * 0.55);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y, r + 8 + (1 - pct) * 18, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Stealth alpha for Dead-Code Phantom
  const alpha = e.kind === 'dead_code_phantom' && !e.revealed
    ? 0.28 + Math.sin(nowSec * 3.5 + e.stealthPhase) * 0.1
    : 1;

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x, y);

  // Elite golden pulsing aura ring
  if (e.elite) {
    ctx.strokeStyle = pal.roles.gold;
    ctx.lineWidth = 2.2;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.arc(0, 0, r + 6 + Math.sin(nowSec * 8) * 1.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Priority Fix-First badge ring
  if (e.isPriorityFixFirst) {
    ctx.strokeStyle = pal.roles.bug;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, r + 9, 0, Math.PI * 2);
    ctx.stroke();
  }

  const wobble = Math.sin(nowSec * 7 + e.animPhase) * 0.08;
  const haloExtra = pal.haloWidthBonus;

  switch (e.kind) {
    case 'token_leech': {
      // Purple pulsing tick with glowing token bubble on back
      ctx.rotate(e.facing);
      ctx.scale(1 + wobble, 1 - wobble);
      // Wiggling legs
      ctx.strokeStyle = pal.haloColor;
      ctx.lineWidth = 3.5;
      for (const s of [-1, 1]) {
        for (let i = -1; i <= 1; i++) {
          const swing = Math.sin(nowSec * 14 + i * 2) * 3;
          ctx.beginPath();
          ctx.moveTo(i * r * 0.45, s * r * 0.5);
          ctx.lineTo(i * r * 0.55 + swing, s * (r + 5));
          ctx.stroke();
        }
      }
      ctx.fillStyle = pal.haloColor;
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 1.15 + haloExtra, r * 0.92 + haloExtra, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = flash ? '#FFFFFF' : '#581C87';
      ctx.strokeStyle = '#C084FC';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 1.05, r * 0.82, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Translucent glowing token bubble
      if (!flash) {
        const bubbleR = r * (0.48 + (e.attachedTo !== 'none' ? 0.16 : 0));
        ctx.fillStyle = hexToRgba('#E879F9', 0.85);
        ctx.beginPath();
        ctx.arc(-r * 0.15, 0, bubbleR, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(-r * 0.25, -bubbleR * 0.3, bubbleR * 0.28, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'pleasantry_siren': {
      // Pastel speech-bubble spirit with wave rings & fake smile
      const bob = Math.sin(nowSec * 5 + e.animPhase) * 3;
      ctx.translate(0, bob);
      // Expanding polite wave ring
      ctx.strokeStyle = hexToRgba('#F9A8D4', 0.35);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, r + 5 + ((nowSec * 18 + e.id * 5) % 12), 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = pal.haloColor;
      drawSpeechBubble(ctx, r * 1.05 + haloExtra);
      ctx.fill();

      ctx.fillStyle = flash ? '#FFFFFF' : '#FBCFE8';
      ctx.strokeStyle = '#EC4899';
      ctx.lineWidth = 2.2;
      drawSpeechBubble(ctx, r);
      ctx.fill();
      ctx.stroke();

      if (!flash) {
        ctx.fillStyle = '#831843';
        ctx.beginPath();
        ctx.arc(-r * 0.32, -r * 0.12, 2.2, 0, Math.PI * 2);
        ctx.arc(r * 0.32, -r * 0.12, 2.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#831843';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(0, r * 0.05, r * 0.32, 0.2, Math.PI - 0.2);
        ctx.stroke();
      }
      break;
    }

    case 'dependency_slime': {
      // Emerald translucent cube-stuffed gelatinous blob
      ctx.scale(1 + wobble * 1.5, 1 - wobble * 1.2);
      ctx.fillStyle = pal.haloColor;
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.12 + haloExtra, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = flash ? '#FFFFFF' : hexToRgba(pal.roles.emerald, 0.72);
      ctx.strokeStyle = pal.roles.emerald;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        const dr = r * (0.94 + Math.sin(nowSec * 6 + i * 1.7 + e.animPhase) * 0.12);
        if (i === 0) ctx.moveTo(Math.cos(a) * dr, Math.sin(a) * dr);
        else ctx.lineTo(Math.cos(a) * dr, Math.sin(a) * dr);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Embedded miniature package cubes tumbling inside slime
      if (!flash) {
        const count = e.splitCount > 0 ? 2 : 3;
        for (let i = 0; i < count; i++) {
          ctx.save();
          const a = nowSec * 1.8 + i * 2.1;
          ctx.translate(Math.cos(a) * r * 0.34, Math.sin(a) * r * 0.3);
          ctx.rotate(nowSec * 1.4 + i);
          ctx.fillStyle = '#064E3B';
          ctx.strokeStyle = '#A7F3D0';
          ctx.lineWidth = 1;
          ctx.fillRect(-4, -4, 8, 8);
          ctx.strokeRect(-4, -4, 8, 8);
          ctx.restore();
        }
        // Glossy rim highlight
        ctx.fillStyle = 'rgba(255,255,255,0.55)';
        ctx.beginPath();
        ctx.ellipse(-r * 0.32, -r * 0.38, r * 0.25, r * 0.13, -0.5, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'boilerplate_golem': {
      // Hulking chamfered concrete slab w/ glowing amber furnace core
      ctx.fillStyle = pal.haloColor;
      drawChamferRect(ctx, r * 1.15 + haloExtra, r * 1.05 + haloExtra, 7);
      ctx.fill();

      ctx.fillStyle = flash ? '#FFFFFF' : '#475569';
      ctx.strokeStyle = '#94A3B8';
      ctx.lineWidth = 2.6;
      drawChamferRect(ctx, r * 1.08, r * 0.98, 6);
      ctx.fill();
      ctx.stroke();

      if (!flash) {
        // Riveted bracket corners
        ctx.fillStyle = '#1E293B';
        ctx.fillRect(-r * 0.95, -r * 0.72, r * 0.45, r * 0.32);
        ctx.fillRect(r * 0.5, -r * 0.72, r * 0.45, r * 0.32);
        // Inner glowing furnace slit
        ctx.fillStyle = '#1C1917';
        ctx.fillRect(-r * 0.55, -r * 0.18, r * 1.1, r * 0.36);
        ctx.fillStyle = pal.roles.caveman;
        ctx.fillRect(-r * 0.42, -r * 0.08, r * 0.84, r * 0.16);
        // Armor crack lines when damaged
        if (e.maxArmor > 0 && e.armor < e.maxArmor * 0.65) {
          ctx.strokeStyle = pal.roles.gold;
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(-r * 0.3, -r * 0.7);
          ctx.lineTo(0, -r * 0.25);
          ctx.lineTo(r * 0.35, -r * 0.55);
          ctx.stroke();
        }
      }
      break;
    }

    case 'dead_code_phantom': {
      // Faded dashed // TODO ghost
      ctx.setLineDash([4, 3]);
      ctx.fillStyle = flash ? '#FFFFFF' : 'rgba(100, 116, 139, 0.36)';
      ctx.strokeStyle = e.revealed ? pal.roles.ponytail : '#94A3B8';
      ctx.lineWidth = 2.1;
      ctx.beginPath();
      ctx.roundRect(-r * 1.05, -r * 0.85, r * 2.1, r * 1.7, 6);
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);
      if (!flash) {
        ctx.font = `bold ${Math.max(8, Math.round(r * 0.5))}px ${FONT_MONO}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = e.revealed ? '#FFFFFF' : '#CBD5E1';
        ctx.fillText('//TODO', 0, 1);
      }
      break;
    }

    case 'race_condition_wraith': {
      // Dual cyan / magenta offset flickering afterimages!
      const jitter = Math.sin(nowSec * 28 + e.id) * 5.5 + 3.5;
      for (const side of [-1, 1]) {
        ctx.save();
        ctx.translate(side * jitter, side * Math.cos(nowSec * 22 + e.id) * 2.5);
        ctx.globalAlpha = alpha * 0.52;
        ctx.fillStyle = side < 0 ? pal.roles.ponytail : '#F472B6';
        drawDiamond(ctx, r * 0.96);
        ctx.fill();
        ctx.restore();
      }
      ctx.fillStyle = pal.haloColor;
      drawDiamond(ctx, r + haloExtra);
      ctx.fill();
      ctx.fillStyle = flash ? '#FFFFFF' : '#1E1B4B';
      ctx.strokeStyle = '#E879F9';
      ctx.lineWidth = 2.2;
      drawDiamond(ctx, r * 0.92);
      ctx.fill();
      ctx.stroke();
      if (!flash) {
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.25, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'hallucination_mimic': {
      // Fake gold chest with jittering unblinking eyes!
      const twitch = Math.sin(nowSec * 24 + e.id) > 0.7 ? Math.sin(nowSec * 60) * 2.5 : 0;
      ctx.rotate(twitch * 0.08);
      ctx.fillStyle = pal.haloColor;
      ctx.fillRect(-r - haloExtra, -r * 0.85 - haloExtra, (r + haloExtra) * 2, (r * 0.85 + haloExtra) * 2);

      ctx.fillStyle = flash ? '#FFFFFF' : '#92400E';
      ctx.strokeStyle = pal.roles.gold;
      ctx.lineWidth = 2.4;
      ctx.fillRect(-r, -r * 0.78, r * 2, r * 1.56);
      ctx.strokeRect(-r, -r * 0.78, r * 2, r * 1.56);

      if (!flash) {
        // Dark peeking mouth slit + jittering eyes
        ctx.fillStyle = '#090b10';
        ctx.fillRect(-r * 0.86, -r * 0.14, r * 1.72, r * 0.36);
        // Sharp teeth glints
        ctx.fillStyle = '#FFFFFF';
        for (let i = -2; i <= 2; i++) {
          ctx.fillRect(i * r * 0.3 - 1.5, -r * 0.14, 3, 4);
        }
        // Suspicious jittering eyes (colorblind-safe role color)
        ctx.fillStyle = pal.roles.bug;
        ctx.beginPath();
        ctx.arc(-r * 0.38 + twitch * 0.5, r * 0.04, 2.7, 0, Math.PI * 2);
        ctx.arc(r * 0.38 - twitch * 0.5, r * 0.04, 2.7, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'cache_bust_specter': {
      // Crimson cracked-bar wisp
      ctx.fillStyle = pal.haloColor;
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.02 + haloExtra, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = flash ? '#FFFFFF' : '#7F1D1D';
      ctx.strokeStyle = pal.roles.bug;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(0, -r * 1.1);
      ctx.lineTo(r * 0.95, -r * 0.15);
      ctx.lineTo(r * 0.55, r * 1.05);
      ctx.lineTo(0, r * 0.55);
      ctx.lineTo(-r * 0.6, r * 1.05);
      ctx.lineTo(-r * 0.95, -r * 0.15);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      if (!flash) {
        // Cracked progress bar icon across chest
        ctx.fillStyle = '#090b10';
        ctx.fillRect(-r * 0.62, -4, r * 1.24, 8);
        ctx.fillStyle = '#FCA5A5';
        ctx.fillRect(-r * 0.56, -2.5, r * 0.5, 5);
        ctx.fillRect(r * 0.12, -2.5, r * 0.42, 5);
      }
      break;
    }

    case 'benchmaxxer_turret': {
      // Hexagonal brass-neon twin-barrel turret
      ctx.fillStyle = pal.haloColor;
      drawHexagon(ctx, r + haloExtra + 1);
      ctx.fill();
      ctx.fillStyle = flash ? '#FFFFFF' : '#292524';
      ctx.strokeStyle = pal.roles.gold;
      ctx.lineWidth = 2.6;
      drawHexagon(ctx, r);
      ctx.fill();
      ctx.stroke();

      ctx.save();
      ctx.rotate(e.facing);
      ctx.fillStyle = '#1C1917';
      ctx.strokeStyle = pal.roles.risk;
      ctx.lineWidth = 1.6;
      ctx.fillRect(0, -7, r * 1.2, 5);
      ctx.strokeRect(0, -7, r * 1.2, 5);
      ctx.fillRect(0, 2, r * 1.2, 5);
      ctx.strokeRect(0, 2, r * 1.2, 5);
      ctx.fillStyle = pal.roles.gold;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.42, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      break;
    }
  }

  // Shield dome overlay
  if (e.shieldHp > 0) {
    ctx.strokeStyle = hexToRgba(pal.roles.nit, 0.85);
    ctx.fillStyle = hexToRgba(pal.roles.nit, 0.16);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, r + 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  ctx.restore();

  // Crisp LINTED brackets
  if (e.lintedTimer > 0) {
    drawLintedBrackets(ctx, x, y, r, nowSec, pal);
  }

  // Severity sigil badge above head
  if (e.sigil !== 'none' && e.sigilTimer > 0) {
    drawSeveritySigil(ctx, x, y - r - 12, e.sigil, 6.5, pal);
  }

  // Minimal HP bar only when damaged or elite
  if (e.hp < e.maxHp || e.elite) {
    const bw = Math.max(22, r * 1.9);
    const pct = Math.max(0, Math.min(1, e.hp / Math.max(1, e.maxHp)));
    ctx.fillStyle = 'rgba(0,0,0,0.72)';
    ctx.fillRect(x - bw * 0.5 - 1, y - r - 8, bw + 2, 5);
    ctx.fillStyle = e.vulnerableTimer > 0 ? pal.roles.gold : pal.roles.bug;
    ctx.fillRect(x - bw * 0.5, y - r - 7, bw * pct, 3);
  }
}

// ---------------------------------------------------------------------------
// ALL 4 Multi-Part Articulated Bosses
// ---------------------------------------------------------------------------

export function drawBoss(
  ctx: CanvasRenderingContext2D,
  boss: BossState,
  pal: ResolvedPalette,
  nowSec: number,
): void {
  if (!boss.active || boss.defeated) return;
  const flash = boss.hitFlash > 0;

  // Boss ground phase aura ring
  ctx.save();
  ctx.translate(boss.pos.x, boss.pos.y);
  const phaseCol = boss.phase === 3 ? pal.roles.bug : boss.phase === 2 ? pal.roles.risk : pal.biomeAccent;
  ctx.strokeStyle = hexToRgba(phaseCol, 0.45);
  ctx.lineWidth = 3;
  ctx.setLineDash([12, 10]);
  ctx.rotate(nowSec * (0.4 + boss.phase * 0.25));
  ctx.beginPath();
  ctx.arc(0, 0, boss.radius + 18 + Math.sin(nowSec * 5) * 4, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();

  // Boss telegraph geometry
  if (boss.telegraphTimer > 0 && boss.telegraphMax > 0) {
    const pct = 1 - Math.max(0, boss.telegraphTimer / boss.telegraphMax);
    const tx = boss.telegraphPos?.x ?? boss.pos.x;
    const ty = boss.telegraphPos?.y ?? boss.pos.y;
    ctx.save();
    ctx.strokeStyle = hexToRgba(pal.roles.bug, 0.4 + pct * 0.6);
    ctx.fillStyle = hexToRgba(pal.roles.bug, 0.08 + pct * 0.14);
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(tx, ty, 30 + pct * 70, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  switch (boss.kind) {
    case 'bloat_hydra':
      drawBossHydra(ctx, boss, pal, nowSec, flash);
      break;
    case 'calendar_335':
      drawBossCalendar(ctx, boss, pal, nowSec, flash);
      break;
    case 'spaghetti_leviathan':
      drawBossLeviathan(ctx, boss, pal, nowSec, flash);
      break;
    case 'infinite_loop_singularity':
      drawBossSingularity(ctx, boss, pal, nowSec, flash);
      break;
  }

  if (boss.lintedTimer > 0) {
    drawLintedBrackets(ctx, boss.pos.x, boss.pos.y, boss.radius + 6, nowSec, pal);
  }
  if (boss.sigil !== 'none') {
    drawSeveritySigil(ctx, boss.pos.x, boss.pos.y - boss.radius - 22, boss.sigil, 10, pal);
  }
}

function drawBossHydra(
  ctx: CanvasRenderingContext2D,
  boss: BossState,
  pal: ResolvedPalette,
  nowSec: number,
  flash: boolean,
): void {
  // Draw articulated curved serpent necks behind heads
  for (let i = 0; i < boss.heads.length; i++) {
    const h = boss.heads[i];
    const midX = (boss.pos.x + h.pos.x) * 0.5 + Math.sin(nowSec * 3.2 + i * 1.9) * 26;
    const midY = (boss.pos.y + h.pos.y) * 0.5 + Math.cos(nowSec * 2.8 + i * 1.7) * 24;

    ctx.save();
    ctx.lineCap = 'round';
    ctx.strokeStyle = pal.haloColor;
    ctx.lineWidth = 22;
    ctx.beginPath();
    ctx.moveTo(boss.pos.x, boss.pos.y);
    ctx.quadraticCurveTo(midX, midY, h.pos.x, h.pos.y);
    ctx.stroke();

    ctx.strokeStyle = h.alive ? (h.hitFlash > 0 ? '#FFFFFF' : '#334155') : '#1c1917';
    ctx.lineWidth = 14;
    ctx.stroke();

    // Glowing backbone spine nodes along neck
    ctx.strokeStyle = h.alive ? hexToRgba(pal.roles.caveman, 0.72) : 'rgba(100,116,139,0.28)';
    ctx.lineWidth = 3;
    ctx.setLineDash([7, 9]);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  // Central abstraction trunk node + glowing root-node weakpoint
  ctx.save();
  ctx.translate(boss.pos.x, boss.pos.y);
  ctx.fillStyle = pal.haloColor;
  drawOctagon(ctx, boss.radius + 8);
  ctx.fill();
  ctx.fillStyle = flash ? '#FFFFFF' : '#1E293B';
  ctx.strokeStyle = pal.roles.caveman;
  ctx.lineWidth = 4;
  drawOctagon(ctx, boss.radius);
  ctx.fill();
  ctx.stroke();

  // Pulsing weakpoint root node core
  const pulse = Math.sin(nowSec * 8) * 3;
  ctx.fillStyle = pal.roles.bug;
  ctx.beginPath();
  ctx.arc(0, 0, 18 + pulse, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#FEF9C3';
  ctx.beginPath();
  ctx.arc(0, 0, 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.font = `bold 10px ${FONT_MONO}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText('ROOT', 0, boss.radius - 12);
  ctx.restore();

  // Snapping abstraction heads
  for (let i = 0; i < boss.heads.length; i++) {
    const h = boss.heads[i];
    ctx.save();
    ctx.translate(h.pos.x, h.pos.y);
    ctx.rotate(h.angle);
    const snap = h.alive ? Math.max(0, Math.sin(nowSec * 6 + i * 1.4)) * 0.25 : 0;

    ctx.fillStyle = pal.haloColor;
    ctx.beginPath();
    ctx.arc(0, 0, 24, 0, Math.PI * 2);
    ctx.fill();

    // Upper & lower jaws
    ctx.fillStyle = !h.alive ? '#292524' : h.hitFlash > 0 ? '#FFFFFF' : '#475569';
    ctx.strokeStyle = h.alive ? pal.roles.gold : '#57534e';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(-14, 0);
    ctx.lineTo(24, -12 - snap * 18);
    ctx.lineTo(14, 0);
    ctx.lineTo(24, 12 + snap * 18);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    if (h.alive) {
      ctx.fillStyle = pal.roles.bug;
      ctx.beginPath();
      ctx.arc(4, -7, 3.6, 0, Math.PI * 2);
      ctx.arc(4, 7, 3.6, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.strokeStyle = '#F87171';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(-8, -8); ctx.lineTo(8, 8);
      ctx.moveTo(8, -8); ctx.lineTo(-8, 8);
      ctx.stroke();
    }
    ctx.restore();

    // Floating abstraction label badge above head
    if (h.label) {
      ctx.save();
      ctx.font = `bold 9px ${FONT_MONO}`;
      ctx.textAlign = 'center';
      ctx.fillStyle = h.alive ? pal.roles.chalk : '#78716c';
      ctx.fillText(h.label, h.pos.x, h.pos.y - 29);
      ctx.restore();
    }
  }
}

function drawBossCalendar(
  ctx: CanvasRenderingContext2D,
  boss: BossState,
  pal: ResolvedPalette,
  nowSec: number,
  flash: boolean,
): void {
  const w = boss.radius * 2.1;
  const h = boss.radius * 1.95;

  ctx.save();
  ctx.translate(boss.pos.x, boss.pos.y);
  ctx.rotate(Math.sin(nowSec * 1.8) * 0.05);

  // Heavy halo & crisp warm-parchment slab body (prevents bloom blowout!)
  ctx.fillStyle = pal.haloColor;
  ctx.fillRect(-w * 0.5 - 6, -h * 0.5 - 6, w + 12, h + 12);

  ctx.fillStyle = flash ? '#ece6d8' : '#ddd6c5';
  ctx.strokeStyle = '#1f2937';
  ctx.lineWidth = 4;
  ctx.fillRect(-w * 0.5, -h * 0.5, w, h);
  ctx.strokeRect(-w * 0.5, -h * 0.5, w, h);

  // Crisp outer accent trim
  ctx.strokeStyle = pal.roles.risk;
  ctx.lineWidth = 1.6;
  ctx.strokeRect(-w * 0.5 - 2, -h * 0.5 - 2, w + 4, h + 4);

  // Top crimson/charcoal header banner
  ctx.fillStyle = pal.colorblind ? '#1f2937' : '#b91c1c';
  ctx.fillRect(-w * 0.5, -h * 0.5, w, h * 0.24);
  ctx.fillStyle = '#1f2937';
  ctx.fillRect(-w * 0.5, -h * 0.26, w, 2.5);
  ctx.font = `bold 12px ${FONT_MONO}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = pal.colorblind ? pal.roles.gold : '#f3ede0';
  ctx.fillText('335-LINE DATE', 0, -h * 0.38);

  // Spiral binding rings across top
  for (let i = -3; i <= 3; i++) {
    ctx.strokeStyle = '#1f2937';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(i * (w * 0.12), -h * 0.5, 6, Math.PI * 0.85, Math.PI * 2.15);
    ctx.stroke();
  }

  // 7x5 day grid cells with razor-sharp charcoal ink & muted leap-bug highlights (day 29/31)
  const cols = 7;
  const rows = 5;
  const padX = 9;
  const topY = -h * 0.22;
  const cw = (w - padX * 2) / cols;
  const ch = (h * 0.54) / rows;
  ctx.font = `bold 8px ${FONT_MONO}`;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const day = r * cols + c + 1;
      if (day > 31) continue;
      const cx = -w * 0.5 + padX + c * cw;
      const cy = topY + r * ch;
      const isBugDay = day === 29 || day === 31 || ((day + Math.floor(nowSec * 3)) % 11 === 0);
      ctx.fillStyle = isBugDay ? (pal.colorblind ? '#d8c5b4' : '#e4b8b4') : '#cfc7b4';
      ctx.strokeStyle = isBugDay ? (pal.colorblind ? pal.roles.bug : '#991b1b') : '#1f2937';
      ctx.lineWidth = isBugDay ? 1.4 : 1;
      ctx.fillRect(cx + 0.8, cy + 0.8, cw - 1.6, ch - 1.6);
      ctx.strokeRect(cx + 0.8, cy + 0.8, cw - 1.6, ch - 1.6);
      ctx.fillStyle = isBugDay ? '#7f1d1d' : '#111827';
      ctx.fillText(String(day), cx + cw * 0.5, cy + ch * 0.54);
    }
  }

  // Orbiting flying leap-year tiles (parchment + dark ink so 29 stays sharp)
  for (let i = 0; i < 3; i++) {
    const a = nowSec * 2.2 + i * ((Math.PI * 2) / 3);
    ctx.save();
    ctx.translate(Math.cos(a) * (boss.radius + 30), Math.sin(a) * (boss.radius + 20));
    ctx.rotate(nowSec * 3 + i);
    ctx.fillStyle = '#ddd6c5';
    ctx.strokeStyle = '#1f2937';
    ctx.lineWidth = 2.6;
    ctx.fillRect(-10, -10, 20, 20);
    ctx.strokeRect(-10, -10, 20, 20);
    ctx.strokeStyle = pal.roles.bug;
    ctx.lineWidth = 1.2;
    ctx.strokeRect(-8, -8, 16, 16);
    ctx.fillStyle = '#7f1d1d';
    ctx.font = `bold 9px ${FONT_MONO}`;
    ctx.fillText('29', 0, 1);
    ctx.restore();
  }

  // High-contrast blinking <input type="date"> weakpoint badge (zero pure-white blowout)
  if (boss.vulnToNativeDate) {
    const glow = Math.sin(nowSec * 10) > 0;
    ctx.fillStyle = glow ? '#d97706' : '#1f2937';
    ctx.strokeStyle = glow ? '#111827' : pal.roles.gold;
    ctx.lineWidth = 2.4;
    ctx.fillRect(-w * 0.45, h * 0.34, w * 0.9, h * 0.145);
    ctx.strokeRect(-w * 0.45, h * 0.34, w * 0.9, h * 0.145);
    ctx.font = `bold 9px ${FONT_MONO}`;
    ctx.fillStyle = glow ? '#111827' : '#fde68a';
    ctx.fillText('<input type="date">', 0, h * 0.415);
  }

  ctx.restore();
}

function drawBossLeviathan(
  ctx: CanvasRenderingContext2D,
  boss: BossState,
  pal: ResolvedPalette,
  nowSec: number,
  flash: boolean,
): void {
  const segs = boss.segments;

  // Curved spaghetti call-graph arrow tethers looping between non-adjacent segments
  if (segs.length >= 3) {
    ctx.save();
    for (let i = 0; i < segs.length; i += 2) {
      const a = segs[i];
      const b = segs[(i + 3) % segs.length];
      ctx.strokeStyle = hexToRgba(pal.roles.emerald, 0.55);
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      const mx = (a.pos.x + b.pos.x) * 0.5 + Math.sin(nowSec * 2 + i) * 32;
      const my = (a.pos.y + b.pos.y) * 0.5 + Math.cos(nowSec * 2 + i) * 32;
      ctx.beginPath();
      ctx.moveTo(a.pos.x, a.pos.y);
      ctx.quadraticCurveTo(mx, my, b.pos.x, b.pos.y);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.restore();
  }

  // Draw spine segments from tail to head
  for (let i = segs.length - 1; i >= 0; i--) {
    const s = segs[i];
    ctx.save();
    ctx.translate(s.pos.x, s.pos.y);
    ctx.rotate(s.angle);
    ctx.fillStyle = pal.haloColor;
    ctx.beginPath();
    ctx.arc(0, 0, s.radius + 5, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = s.hitFlash > 0 || flash ? '#FFFFFF' : s.isRootNode ? '#065F46' : '#134E4A';
    ctx.strokeStyle = s.isRootNode ? pal.roles.gold : pal.roles.emerald;
    ctx.lineWidth = s.isRootNode ? 3.8 : 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, s.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    if (s.isRootNode) {
      ctx.fillStyle = pal.roles.gold;
      ctx.beginPath();
      ctx.arc(0, 0, 7 + Math.sin(nowSec * 9) * 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.font = `bold 8px ${FONT_MONO}`;
      ctx.textAlign = 'center';
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText('ROOT', 0, -s.radius - 8);
    } else {
      ctx.font = `bold 9px ${FONT_MONO}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#A7F3D0';
      ctx.fillText(`fn${i}`, 0, 0.5);
    }
    ctx.restore();
  }

  // Swirling fang-head
  ctx.save();
  ctx.translate(boss.pos.x, boss.pos.y);
  ctx.rotate(boss.facing);
  ctx.fillStyle = pal.haloColor;
  ctx.beginPath();
  ctx.arc(0, 0, boss.radius + 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = flash ? '#FFFFFF' : '#042F2E';
  ctx.strokeStyle = pal.roles.emerald;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(0, 0, boss.radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Snapping jaws & glowing eyes
  ctx.fillStyle = '#34D399';
  ctx.beginPath();
  ctx.moveTo(boss.radius * 0.6, -18);
  ctx.lineTo(boss.radius * 1.35, -8);
  ctx.lineTo(boss.radius * 0.75, -2);
  ctx.closePath();
  ctx.moveTo(boss.radius * 0.6, 18);
  ctx.lineTo(boss.radius * 1.35, 8);
  ctx.lineTo(boss.radius * 0.75, 2);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#FEF08A';
  ctx.beginPath();
  ctx.arc(10, -14, 5, 0, Math.PI * 2);
  ctx.arc(10, 14, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawBossSingularity(
  ctx: CanvasRenderingContext2D,
  boss: BossState,
  pal: ResolvedPalette,
  nowSec: number,
  flash: boolean,
): void {
  const r = boss.radius;
  ctx.save();
  ctx.translate(boss.pos.x, boss.pos.y);

  // Expanding O(n^2) concentric distortion waves
  for (let i = 0; i < 3; i++) {
    const phase = ((nowSec * 0.9 + i / 3) % 1);
    ctx.strokeStyle = hexToRgba(i % 2 === 0 ? '#F472B6' : pal.roles.gold, (1 - phase) * 0.45);
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, r * (0.9 + phase * 1.85), 0, Math.PI * 2);
    ctx.stroke();
  }

  // Deep swirling while(true) accretion rings
  for (let ring = 0; ring < 3; ring++) {
    ctx.save();
    ctx.rotate(nowSec * (ring % 2 === 0 ? 1.8 : -2.4) * (1 + boss.phase * 0.2));
    ctx.strokeStyle = ring === 0 ? '#F472B6' : ring === 1 ? pal.roles.gold : pal.roles.ponytail;
    ctx.lineWidth = ring === 0 ? 5 : 3;
    ctx.setLineDash([18, 12]);
    ctx.beginPath();
    ctx.arc(0, 0, r + 6 - ring * 13, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  // 3:00 AM analog clock bezel & hands
  ctx.strokeStyle = hexToRgba('#FFFFFF', 0.72);
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.72, 0, Math.PI * 2);
  ctx.stroke();
  // Clock hour ticks
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * r * 0.62, Math.sin(a) * r * 0.62);
    ctx.lineTo(Math.cos(a) * r * 0.72, Math.sin(a) * r * 0.72);
    ctx.stroke();
  }
  // 3:00 AM sweeping clock hands
  ctx.strokeStyle = pal.roles.bug;
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(r * 0.45, 0); // 3 hour hand
  ctx.stroke();
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(Math.cos(nowSec * 3.8 - Math.PI / 2) * r * 0.58, Math.sin(nowSec * 3.8 - Math.PI / 2) * r * 0.58);
  ctx.stroke();

  // Event-horizon core
  ctx.fillStyle = flash ? '#FFFFFF' : '#050208';
  ctx.strokeStyle = '#F472B6';
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.38, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.font = `bold 10px ${FONT_MONO}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#FEF9C3';
  ctx.fillText('while(1)', 0, 0.5);

  ctx.restore();
}

// ---------------------------------------------------------------------------
// Pickups (with subtle mimic tells!)
// ---------------------------------------------------------------------------

export function drawPickup(
  ctx: CanvasRenderingContext2D,
  p: Pickup,
  pal: ResolvedPalette,
  nowSec: number,
): void {
  const bob = Math.sin(nowSec * 4.5 + p.bobPhase) * 3;
  const mimicTwitch = p.isMimic && Math.sin(nowSec * 19 + p.id) > 0.82 ? Math.sin(nowSec * 70) * 2.4 : 0;

  ctx.save();
  ctx.translate(p.pos.x + mimicTwitch, p.pos.y + bob);

  if (p.kind === 'native_date') {
    // Gleaming <input type="date"> HTML5 pill badge (parchment body keeps DATE razor-sharp!)
    const pulse = 1 + Math.sin(nowSec * 7) * 0.08;
    ctx.scale(pulse, pulse);
    ctx.strokeStyle = pal.roles.gold;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 22, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#090b10';
    ctx.fillRect(-19, -13, 38, 26);
    ctx.fillStyle = '#ddd6c5';
    ctx.strokeStyle = pal.roles.gold;
    ctx.lineWidth = 2.2;
    ctx.fillRect(-17, -11, 34, 22);
    ctx.strokeRect(-17, -11, 34, 22);
    ctx.fillStyle = pal.colorblind ? '#1f2937' : '#b91c1c';
    ctx.fillRect(-17, -11, 34, 6.5);
    ctx.fillStyle = '#1f2937';
    ctx.fillRect(-17, -4.5, 34, 1.5);
    ctx.font = `bold 8px ${FONT_MONO}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#111827';
    ctx.fillText('DATE', 0, 3.5);
    ctx.restore();
    return;
  }

  switch (p.kind) {
    case 'xp_rock': {
      ctx.fillStyle = pal.haloColor;
      drawDiamond(ctx, p.radius + 3);
      ctx.fill();
      ctx.fillStyle = pal.roles.ponytail;
      drawDiamond(ctx, p.radius);
      ctx.fill();
      ctx.fillStyle = '#e0f2fe';
      drawDiamond(ctx, p.radius * 0.45);
      ctx.fill();
      break;
    }
    case 'hp_coffee': {
      ctx.fillStyle = pal.haloColor;
      ctx.fillRect(-9, -10, 18, 20);
      ctx.fillStyle = '#ddd6c5';
      ctx.strokeStyle = '#1f2937';
      ctx.lineWidth = 2.2;
      ctx.fillRect(-7, -8, 14, 16);
      ctx.strokeRect(-7, -8, 14, 16);
      ctx.strokeStyle = pal.roles.emerald;
      ctx.lineWidth = 1.2;
      ctx.strokeRect(-6, -7, 12, 14);
      ctx.fillStyle = pal.roles.emerald;
      ctx.fillRect(-2, -5, 4, 10);
      ctx.fillRect(-5, -2, 10, 4);
      break;
    }
    case 'warm_cache': {
      ctx.fillStyle = pal.haloColor;
      drawHexagon(ctx, p.radius + 4);
      ctx.fill();
      ctx.fillStyle = pal.roles.gold;
      drawHexagon(ctx, p.radius + 1);
      ctx.fill();
      // Crisp vector lightning bolt (100% font-independent)
      ctx.fillStyle = '#18181B';
      ctx.beginPath();
      ctx.moveTo(1.5, -6.5);
      ctx.lineTo(-4.2, 0.8);
      ctx.lineTo(0.2, 0.8);
      ctx.lineTo(-1.5, 6.5);
      ctx.lineTo(4.2, -0.8);
      ctx.lineTo(-0.2, -0.8);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'exit_orb': {
      ctx.strokeStyle = pal.roles.emerald;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, p.radius + 4, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = pal.roles.emerald;
      ctx.beginPath();
      ctx.arc(0, 0, p.radius - 1, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#062018';
      ctx.font = `bold 7px ${FONT_MONO}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('ret', 0, 0.5);
      break;
    }
    case 'commit_shard': {
      ctx.fillStyle = pal.haloColor;
      drawDiamond(ctx, p.radius + 4);
      ctx.fill();
      ctx.fillStyle = pal.roles.crimson;
      drawDiamond(ctx, p.radius + 1);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(0, 0, 2.5, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'dep_relic': {
      ctx.fillStyle = pal.haloColor;
      ctx.fillRect(-11, -11, 22, 22);
      ctx.fillStyle = '#B45309';
      ctx.strokeStyle = pal.roles.gold;
      ctx.lineWidth = 2.2;
      ctx.fillRect(-9, -9, 18, 18);
      ctx.strokeRect(-9, -9, 18, 18);
      ctx.font = `bold 7px ${FONT_MONO}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#FEF3C7';
      ctx.fillText('pkg', 0, 1);
      break;
    }
    case 'pixel_mode': {
      ctx.fillStyle = pal.haloColor;
      ctx.fillRect(-10, -10, 20, 20);
      ctx.fillStyle = pal.roles.question;
      ctx.fillRect(-8, -8, 16, 16);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(-5, -5, 4, 4);
      ctx.fillRect(1, 1, 4, 4);
      break;
    }
  }

  // Subtle mimic tell: peeking eye-slit (colorblind-safe role color)
  if (p.isMimic && Math.sin(nowSec * 9 + p.id) > 0.25) {
    ctx.fillStyle = pal.roles.bug;
    ctx.fillRect(-4, -1, 2.5, 2.2);
    ctx.fillRect(1.5, -1, 2.5, 2.2);
  }

  ctx.restore();
}

// ---------------------------------------------------------------------------
// Projectiles (shape-coded + dark outer halo for instant readability!)
// ---------------------------------------------------------------------------

export function drawProjectile(
  ctx: CanvasRenderingContext2D,
  p: Projectile,
  pal: ResolvedPalette,
): void {
  const col = getRoleColor(pal, p.colorRole);
  const core = getRoleCore(pal, p.colorRole);
  const halo = getRoleHalo(pal, p.colorRole);
  const r = Math.max(3.5, p.radius);
  const enemy = p.owner === 'enemy' || p.owner === 'boss';

  ctx.save();
  ctx.translate(p.pos.x, p.pos.y);

  switch (p.kind) {
    case 'one_liner':
    case 'gold_liner':
    case 'linter_laser':
    case 'native_date_shot':
    case 'exit_bolt': {
      const len = p.kind === 'gold_liner' ? 22 : p.kind === 'native_date_shot' ? 18 : 14;
      const hw = Math.max(2.6, p.width * 0.48);
      ctx.rotate(p.angle);
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.roundRect(-len * 0.7 - 2, -hw - 2.4, len + 4, (hw + 2.4) * 2, hw + 2);
      ctx.fill();
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.roundRect(-len * 0.7, -hw, len, hw * 2, hw);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.roundRect(-len * 0.35, -hw * 0.42, len * 0.72, hw * 0.84, hw * 0.42);
      ctx.fill();
      break;
    }

    case 'club_wave':
    case 'trim_filter': {
      ctx.rotate(p.angle);
      ctx.lineCap = 'round';
      ctx.strokeStyle = halo;
      ctx.lineWidth = r * 1.1 + 5;
      ctx.beginPath();
      ctx.arc(-r * 0.4, 0, r * 1.45, -1.05, 1.05);
      ctx.stroke();
      ctx.strokeStyle = col;
      ctx.lineWidth = r * 0.75;
      ctx.stroke();
      ctx.strokeStyle = core;
      ctx.lineWidth = Math.max(2, r * 0.28);
      ctx.stroke();
      break;
    }

    case 'rock_shard': {
      ctx.rotate(p.angle + p.animPhase * 3);
      ctx.fillStyle = halo;
      drawTriangle(ctx, r + 3.5);
      ctx.fill();
      ctx.fillStyle = col;
      drawTriangle(ctx, r + 0.5);
      ctx.fill();
      ctx.fillStyle = core;
      drawTriangle(ctx, r * 0.42);
      ctx.fill();
      break;
    }

    case 'rune_seal': {
      ctx.fillStyle = halo;
      ctx.fillRect(-r - 3, -r - 3, (r + 3) * 2, (r + 3) * 2);
      ctx.fillStyle = '#062018';
      ctx.strokeStyle = pal.roles.megacave;
      ctx.lineWidth = 2.2;
      ctx.fillRect(-r, -r, r * 2, r * 2);
      ctx.strokeRect(-r, -r, r * 2, r * 2);
      ctx.font = `bold ${Math.max(10, Math.round(r * 1.45))}px ${FONT_MONO}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#FEF3C7';
      ctx.fillText(p.glyph || '故', 0, 1);
      break;
    }

    case 'leap_year_tile': {
      ctx.rotate(p.animPhase * 5);
      ctx.fillStyle = halo;
      ctx.fillRect(-r - 2.5, -r - 2.5, (r + 2.5) * 2, (r + 2.5) * 2);
      ctx.fillStyle = '#FEF3C7';
      ctx.strokeStyle = pal.roles.bug;
      ctx.lineWidth = 2;
      ctx.fillRect(-r, -r, r * 2, r * 2);
      ctx.strokeRect(-r, -r, r * 2, r * 2);
      ctx.font = `bold 8px ${FONT_MONO}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#991B1B';
      ctx.fillText('29', 0, 0.5);
      break;
    }

    case 'getter_brick': {
      ctx.rotate(p.angle);
      ctx.fillStyle = halo;
      ctx.fillRect(-r * 1.4 - 2, -r * 0.8 - 2, r * 2.8 + 4, r * 1.6 + 4);
      ctx.fillStyle = '#475569';
      ctx.strokeStyle = pal.roles.risk;
      ctx.lineWidth = 1.8;
      ctx.fillRect(-r * 1.4, -r * 0.8, r * 2.8, r * 1.6);
      ctx.strokeRect(-r * 1.4, -r * 0.8, r * 2.8, r * 1.6);
      break;
    }

    case 'review_bolt': {
      drawSeveritySigil(ctx, 0, 0, p.sigil === 'none' ? 'bug' : p.sigil, r * 0.95, pal);
      break;
    }

    default: {
      // High-contrast shape-coded enemy & ally orbs (colorblind safe!)
      const hBonus = pal.haloWidthBonus;
      ctx.fillStyle = '#05070a';
      ctx.beginPath();
      if (enemy && pal.colorblind) {
        drawTriangle(ctx, r + 3.2 + hBonus);
      } else if (p.isFluff) {
        drawDiamond(ctx, r + 3 + hBonus);
      } else {
        ctx.arc(0, 0, r + 2.8 + hBonus, 0, Math.PI * 2);
      }
      ctx.fill();

      ctx.fillStyle = col;
      ctx.beginPath();
      if (enemy && pal.colorblind) {
        drawTriangle(ctx, r + 0.5);
      } else if (p.isFluff) {
        drawDiamond(ctx, r + 0.4);
      } else {
        ctx.arc(0, 0, r, 0, Math.PI * 2);
      }
      ctx.fill();

      ctx.fillStyle = enemy ? '#FFFFFF' : core;
      ctx.beginPath();
      ctx.arc(0, 0, Math.max(1.8, r * 0.46), 0, Math.PI * 2);
      ctx.fill();
      break;
    }
  }

  ctx.restore();
}

// ---------------------------------------------------------------------------
// Floor Hazards & Telegraphs
// ---------------------------------------------------------------------------

export function drawHazard(
  ctx: CanvasRenderingContext2D,
  h: HazardZone,
  pal: ResolvedPalette,
  nowSec: number,
): void {
  const col = getRoleColor(pal, h.colorRole);
  const warming = !h.active && h.warmUpTimer > 0;
  const fade = Math.max(0.2, Math.min(1, h.life / Math.max(0.2, Math.min(0.6, h.maxLife))));

  ctx.save();
  if ((h.kind === 'diff_line' || h.kind === 'coupling_laser' || h.kind === 'pager_sweep') && h.endPos) {
    const w = h.width ?? 18;
    ctx.lineCap = 'round';
    if (warming) {
      ctx.strokeStyle = hexToRgba(col, 0.35 + Math.sin(nowSec * 20) * 0.2);
      ctx.lineWidth = Math.max(2, w * 0.25);
      ctx.setLineDash([10, 8]);
      ctx.beginPath();
      ctx.moveTo(h.pos.x, h.pos.y);
      ctx.lineTo(h.endPos.x, h.endPos.y);
      ctx.stroke();
      ctx.setLineDash([]);
    } else {
      ctx.globalAlpha = fade;
      ctx.strokeStyle = pal.haloColor;
      ctx.lineWidth = w + 6;
      ctx.beginPath();
      ctx.moveTo(h.pos.x, h.pos.y);
      ctx.lineTo(h.endPos.x, h.endPos.y);
      ctx.stroke();

      ctx.strokeStyle = hexToRgba(col, 0.72);
      ctx.lineWidth = w;
      ctx.stroke();

      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = Math.max(2, w * 0.26);
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  ctx.translate(h.pos.x, h.pos.y);

  if (h.kind === 'vortex') {
    for (let i = 0; i < 3; i++) {
      ctx.save();
      ctx.rotate(nowSec * (2 + i * 0.8) * (i % 2 === 0 ? 1 : -1));
      ctx.strokeStyle = hexToRgba(col, 0.28 + i * 0.14);
      ctx.lineWidth = 2.2;
      ctx.setLineDash([14, 14]);
      ctx.beginPath();
      ctx.arc(0, 0, h.radius * (0.4 + i * 0.3), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
    return;
  }

  if (h.kind === 'fluff_ring' || h.kind === 'hedging_ring' || h.kind === 'o_n2_wave' || h.kind === 'shockwave') {
    const inner = h.innerRadius ?? Math.max(0, h.radius - 20);
    ctx.strokeStyle = hexToRgba(col, warming ? 0.45 : fade * 0.9);
    ctx.lineWidth = Math.max(4, h.radius - inner);
    if (warming) ctx.setLineDash([10, 10]);
    ctx.beginPath();
    ctx.arc(0, 0, (h.radius + inner) * 0.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
    return;
  }

  // Circular wells, club_slam, todo_decoy, shortcut_rune
  if (warming) {
    ctx.fillStyle = hexToRgba(col, 0.08 + Math.sin(nowSec * 16) * 0.04);
    ctx.strokeStyle = hexToRgba(col, 0.65);
    ctx.lineWidth = 2.2;
    ctx.setLineDash([8, 6]);
    ctx.beginPath();
    ctx.arc(0, 0, h.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.setLineDash([]);
  } else {
    ctx.globalAlpha = fade;
    ctx.fillStyle = hexToRgba(col, 0.2);
    ctx.strokeStyle = col;
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.arc(0, 0, h.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  if (h.kind === 'todo_decoy') {
    ctx.font = `bold 10px ${FONT_MONO}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = pal.roles.neutral;
    ctx.fillText('// YAGNI', 0, 0);
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Shape Primitives
// ---------------------------------------------------------------------------

function drawOctagon(ctx: CanvasRenderingContext2D, r: number): void {
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

function drawHexagon(ctx: CanvasRenderingContext2D, r: number): void {
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

function drawDiamond(ctx: CanvasRenderingContext2D, r: number): void {
  ctx.beginPath();
  ctx.moveTo(0, -r);
  ctx.lineTo(r, 0);
  ctx.lineTo(0, r);
  ctx.lineTo(-r, 0);
  ctx.closePath();
}

function drawTriangle(ctx: CanvasRenderingContext2D, r: number): void {
  ctx.beginPath();
  ctx.moveTo(0, -r);
  ctx.lineTo(r * 0.94, r * 0.78);
  ctx.lineTo(-r * 0.94, r * 0.78);
  ctx.closePath();
}

function drawChamferRect(ctx: CanvasRenderingContext2D, hw: number, hh: number, c: number): void {
  ctx.beginPath();
  ctx.moveTo(-hw + c, -hh);
  ctx.lineTo(hw - c, -hh);
  ctx.lineTo(hw, -hh + c);
  ctx.lineTo(hw, hh - c);
  ctx.lineTo(hw - c, hh);
  ctx.lineTo(-hw + c, hh);
  ctx.lineTo(-hw, hh - c);
  ctx.lineTo(-hw, -hh + c);
  ctx.closePath();
}

function drawSpeechBubble(ctx: CanvasRenderingContext2D, r: number): void {
  ctx.beginPath();
  ctx.ellipse(0, -r * 0.08, r * 1.15, r * 0.85, 0, 0, Math.PI * 2);
  ctx.moveTo(-r * 0.2, r * 0.65);
  ctx.lineTo(-r * 0.52, r * 1.18);
  ctx.lineTo(r * 0.16, r * 0.68);
  ctx.closePath();
}
