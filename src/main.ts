/**
 * Minimal Milestone-0 composition stub for SHIP OR ROT: Ponytail x Caveman.
 * Replaced in M2 once M1-Core, M1-Render, M1-Audio, and M1-UI land.
 */

import { ARENA_HEIGHT, ARENA_WIDTH, CORE_RADIUS, FONT_MONO, PALETTE } from './core/constants';

function bootstrap(): void {
  const canvasEl = document.getElementById('game-canvas');
  const uiRootEl = document.getElementById('ui-root');

  if (!(canvasEl instanceof HTMLCanvasElement) || !(uiRootEl instanceof HTMLElement)) {
    throw new Error('Missing #game-canvas or #ui-root mount elements in index.html');
  }

  document.documentElement.style.margin = '0';
  document.documentElement.style.padding = '0';
  document.documentElement.style.background = PALETTE.voidBg;
  document.body.style.margin = '0';
  document.body.style.overflow = 'hidden';
  document.body.style.background = PALETTE.voidBg;
  document.body.style.color = PALETTE.ponytailChalk;
  document.body.style.fontFamily = FONT_MONO;

  canvasEl.style.display = 'block';
  canvasEl.style.width = '100vw';
  canvasEl.style.height = '100vh';

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.max(window.innerWidth, 320);
  const h = Math.max(window.innerHeight, 240);
  canvasEl.width = Math.floor(w * dpr);
  canvasEl.height = Math.floor(h * dpr);

  const ctx = canvasEl.getContext('2d');
  if (ctx) {
    ctx.scale(dpr, dpr);
    ctx.fillStyle = PALETTE.voidBg;
    ctx.fillRect(0, 0, w, h);

    // Subtle terminal drafting grid
    ctx.strokeStyle = PALETTE.gridLine;
    ctx.lineWidth = 1;
    const step = 48;
    for (let x = 0; x < w; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = 0; y < h; y += step) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    // Prod Core placeholder silhouette centered in viewport
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, CORE_RADIUS, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(103, 232, 249, 0.14)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = PALETTE.ponytailCyan;
    ctx.stroke();

    ctx.fillStyle = PALETTE.ponytailChalk;
    ctx.font = `14px ${FONT_MONO}`;
    ctx.textAlign = 'center';
    ctx.fillText(`SHIP OR ROT // M0 SCAFFOLD (${ARENA_WIDTH}x${ARENA_HEIGHT})`, w / 2, h / 2 + CORE_RADIUS + 28);
  }

  uiRootEl.style.position = 'fixed';
  uiRootEl.style.inset = '0';
  uiRootEl.style.pointerEvents = 'none';
}

bootstrap();
