/**
 * Half-resolution additive lightmap pass.
 * Stamps pre-baked radial glow sprites with 'lighter' blending — zero shadowBlur
 * overhead, crisp illumination around the Prod Core, heroes, beams, bosses, and pickups.
 */

import type { ResolvedPalette } from './palette';
import type { GlowKind, TextureCache } from './textures';

export class LightmapPass {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D | null;
  private scale = 0.5;
  private width = 320;
  private height = 180;

  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = this.width;
    this.canvas.height = this.height;
    this.ctx = this.canvas.getContext('2d');
  }

  resize(viewWidth: number, viewHeight: number): void {
    const nw = Math.max(160, Math.round(viewWidth * this.scale));
    const nh = Math.max(90, Math.round(viewHeight * this.scale));
    if (nw !== this.width || nh !== this.height) {
      this.width = nw;
      this.height = nh;
      this.canvas.width = nw;
      this.canvas.height = nh;
    }
  }

  begin(pal: ResolvedPalette): void {
    const ctx = this.ctx;
    if (!ctx) return;
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.clearRect(0, 0, this.width, this.height);
    // Subtle colored base ambient tint keeps additive glows harmonious
    if (pal.ambientLightAlpha > 0) {
      ctx.globalAlpha = pal.ambientLightAlpha * 0.45;
      ctx.fillStyle = pal.ambientLightColor;
      ctx.fillRect(0, 0, this.width, this.height);
    }
    ctx.globalCompositeOperation = 'lighter';
  }

  addGlow(
    textures: TextureCache,
    kind: GlowKind,
    screenX: number,
    screenY: number,
    radiusPx: number,
    alpha: number,
  ): void {
    const ctx = this.ctx;
    if (!ctx || alpha <= 0.01 || radiusPx <= 2) return;
    const lx = screenX * this.scale;
    const ly = screenY * this.scale;
    const lr = radiusPx * this.scale;
    if (lx + lr < 0 || ly + lr < 0 || lx - lr > this.width || ly - lr > this.height) {
      return;
    }
    ctx.globalAlpha = alpha > 1 ? 1 : alpha;
    const sprite = textures.glows[kind];
    ctx.drawImage(sprite, lx - lr, ly - lr, lr * 2, lr * 2);
  }

  composite(targetCtx: CanvasRenderingContext2D, viewWidth: number, viewHeight: number, intensity: number): void {
    if (intensity <= 0.01) return;
    targetCtx.save();
    targetCtx.globalCompositeOperation = 'lighter';
    targetCtx.globalAlpha = intensity > 1 ? 1 : intensity;
    targetCtx.imageSmoothingEnabled = true;
    targetCtx.drawImage(this.canvas, 0, 0, viewWidth, viewHeight);
    targetCtx.restore();
  }

  dispose(): void {
    this.canvas.width = 1;
    this.canvas.height = 1;
    this.ctx = null;
  }
}
