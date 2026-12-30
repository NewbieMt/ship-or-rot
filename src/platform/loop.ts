/**
 * Fixed-timestep 60Hz RAF accumulator loop with dt clamping (<= 0.05s),
 * speed scaling (Slow-Mo Assist), blur/visibility auto-pause hook,
 * and rolling FPS estimate.
 */

import { MAX_FRAME_DT } from '../core/constants';

const MIN_SPEED_SCALE = 0.1;
const MAX_SPEED_SCALE = 2.0;
const MAX_ACCUM_STEPS = 6;
const FPS_WINDOW_SIZE = 30;

export class FixedLoop {
  private readonly fixedDt: number;
  private readonly onTick: (dt: number) => void;
  private readonly onRender: (alpha: number, nowSec: number) => void;
  private readonly onBlurPause?: () => void;

  private running = false;
  private paused = false;
  private speedScale = 1.0;
  private rafId: number | null = null;
  private lastTimeMs: number | null = null;
  private accumulator = 0;

  private readonly frameTimes: number[] = [];
  private fpsEstimate = 60;

  private readonly boundFrame = (nowMs: number): void => this.handleFrame(nowMs);
  private readonly boundVisibility = (): void => {
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
      this.lastTimeMs = null;
      this.accumulator = 0;
      this.onBlurPause?.();
    }
  };
  private readonly boundBlur = (): void => {
    this.lastTimeMs = null;
    this.accumulator = 0;
    this.onBlurPause?.();
  };

  constructor(
    fixedDt: number,
    onTick: (dt: number) => void,
    onRender: (alpha: number, nowSec: number) => void,
    onBlurPause?: () => void,
  ) {
    this.fixedDt = Number.isFinite(fixedDt) && fixedDt > 0 ? fixedDt : 1 / 60;
    this.onTick = onTick;
    this.onRender = onRender;
    this.onBlurPause = onBlurPause;
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.lastTimeMs = null;
    this.accumulator = 0;

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.boundVisibility);
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('blur', this.boundBlur);
    }

    this.scheduleNext();
  }

  stop(): void {
    if (!this.running) return;
    this.running = false;
    if (this.rafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this.rafId);
    }
    this.rafId = null;
    this.lastTimeMs = null;
    this.accumulator = 0;

    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.boundVisibility);
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('blur', this.boundBlur);
    }
  }

  setPaused(p: boolean): void {
    const next = Boolean(p);
    if (this.paused && !next) {
      // Avoid dumping paused wall time on resume.
      this.lastTimeMs = null;
      this.accumulator = 0;
    }
    this.paused = next;
  }

  setSpeedScale(s: number): void {
    if (!Number.isFinite(s)) return;
    this.speedScale = Math.min(MAX_SPEED_SCALE, Math.max(MIN_SPEED_SCALE, s));
  }

  getFps(): number {
    return this.fpsEstimate;
  }

  /**
   * Advances a single frame using an explicit millisecond timestamp.
   * Exposed primarily for deterministic unit testing without browser RAF.
   */
  stepFrame(nowMs: number): void {
    if (!Number.isFinite(nowMs)) return;

    if (this.lastTimeMs === null) {
      this.lastTimeMs = nowMs;
      this.onRender(0, nowMs * 0.001);
      return;
    }

    const rawDt = (nowMs - this.lastTimeMs) * 0.001;
    this.lastTimeMs = nowMs;

    if (rawDt > 0 && rawDt < 1.0) {
      this.frameTimes.push(rawDt);
      if (this.frameTimes.length > FPS_WINDOW_SIZE) {
        this.frameTimes.shift();
      }
      const sum = this.frameTimes.reduce((acc, v) => acc + v, 0);
      if (sum > 0) {
        this.fpsEstimate = Math.max(1, Math.min(240, Math.round(this.frameTimes.length / sum)));
      }
    }

    const clampedDt = rawDt <= 0 ? 0 : Math.min(rawDt, MAX_FRAME_DT);

    if (!this.paused) {
      this.accumulator += clampedDt * this.speedScale;
      const maxAccum = this.fixedDt * MAX_ACCUM_STEPS;
      if (this.accumulator > maxAccum) {
        this.accumulator = maxAccum;
      }
      while (this.accumulator >= this.fixedDt) {
        this.onTick(this.fixedDt);
        this.accumulator -= this.fixedDt;
      }
    }

    const alpha = Math.min(1, Math.max(0, this.accumulator / this.fixedDt));
    this.onRender(alpha, nowMs * 0.001);
  }

  private handleFrame(nowMs: number): void {
    if (!this.running) return;
    this.stepFrame(nowMs);
    this.scheduleNext();
  }

  private scheduleNext(): void {
    if (!this.running) return;
    if (typeof requestAnimationFrame === 'function') {
      this.rafId = requestAnimationFrame(this.boundFrame);
    }
  }
}
