/**
 * Browser input adapter unifying Keyboard, Mouse, 120ms action buffer,
 * Auto-Fire, Gamepad API, and virtual twin-stick Touch state.
 *
 * Keybindings (conflict-free):
 *   Move:      WASD / Arrow keys
 *   Aim/Fire:  Mouse aim + LMB (plus Auto-Fire toggle)
 *   Tag-Swap:  Q / Tab / Space (120ms buffer)
 *   Dash:      Shift (120ms buffer)
 *   Alt-Skill: F / RMB (canvas contextmenu suppressed)
 *   Duo Ult:   E / R / U
 *   Draft:     1 / 2 / 3 (invalid keys ignored)
 *   Pause:     P / Escape
 *   Mute:      M
 *   Voice:     V
 */

import { DEFAULT_SETTINGS, INPUT_BUFFER_WINDOW } from '../core/constants';
import type { InputFrame, InputSettings, TouchInputState, Vec2 } from '../core/types';

export type BufferedAction = 'swap' | 'dash' | 'alt' | 'ult';

export interface ActionTimestampBuffer {
  swapUntil: number;
  dashUntil: number;
  altUntil: number;
  ultUntil: number;
}

export function createActionBuffer(): ActionTimestampBuffer {
  return {
    swapUntil: -1,
    dashUntil: -1,
    altUntil: -1,
    ultUntil: -1,
  };
}

export function pushActionBuffer(
  buffer: ActionTimestampBuffer,
  action: BufferedAction,
  nowSec: number,
  windowSec: number = INPUT_BUFFER_WINDOW,
): void {
  const until = nowSec + windowSec;
  switch (action) {
    case 'swap':
      buffer.swapUntil = until;
      break;
    case 'dash':
      buffer.dashUntil = until;
      break;
    case 'alt':
      buffer.altUntil = until;
      break;
    case 'ult':
      buffer.ultUntil = until;
      break;
  }
}

export function consumeActionBuffer(
  buffer: ActionTimestampBuffer,
  action: BufferedAction,
  nowSec: number,
): boolean {
  switch (action) {
    case 'swap': {
      const hit = buffer.swapUntil >= nowSec;
      buffer.swapUntil = -1;
      return hit;
    }
    case 'dash': {
      const hit = buffer.dashUntil >= nowSec;
      buffer.dashUntil = -1;
      return hit;
    }
    case 'alt': {
      const hit = buffer.altUntil >= nowSec;
      buffer.altUntil = -1;
      return hit;
    }
    case 'ult': {
      const hit = buffer.ultUntil >= nowSec;
      buffer.ultUntil = -1;
      return hit;
    }
  }
}

const PREVENT_DEFAULT_CODES = new Set([
  'Space',
  'Tab',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
]);

const GAMEPAD_DEADZONE = 0.18;

function isEditableElement(el: EventTarget | null): boolean {
  if (!el || typeof HTMLElement === 'undefined') return false;
  if (!(el instanceof HTMLElement)) return false;
  const tag = el.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (el.isContentEditable) return true;
  return false;
}

function nowSeconds(): number {
  if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
    return performance.now() * 0.001;
  }
  return Date.now() * 0.001;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function clampUnitVec(x: number, y: number): Vec2 {
  const vx = Number.isFinite(x) ? clamp(x, -1, 1) : 0;
  const vy = Number.isFinite(y) ? clamp(y, -1, 1) : 0;
  const mag = Math.hypot(vx, vy);
  if (mag <= 1) return { x: vx, y: vy };
  return { x: vx / mag, y: vy / mag };
}

/**
 * Matches `packInputToken` quantization in src/core/simulation.ts bit-for-bit
 * so live gameplay frames and decoded RLE replay frames are identical.
 */
export function quantizeMoveAxis(value: number): number {
  if (!Number.isFinite(value)) return 0;
  const q = Math.round(clamp(value, -1, 1) * 100) / 100;
  return q === 0 ? 0 : q;
}

export function quantizeAimCoord(value: number): number {
  if (!Number.isFinite(value)) return 0;
  const q = Math.round(clamp(value, -2000, 2000));
  return q === 0 ? 0 : q;
}

function applyDeadzone(value: number, dz: number = GAMEPAD_DEADZONE): number {
  if (!Number.isFinite(value)) return 0;
  const abs = Math.abs(value);
  if (abs < dz) return 0;
  const scaled = (abs - dz) / (1 - dz);
  return Math.sign(value) * Math.min(1, scaled);
}

export class InputManager {
  private readonly target: HTMLElement;
  private readonly canvas: HTMLCanvasElement;
  private settings: InputSettings = { ...DEFAULT_SETTINGS.input };
  private attached = false;

  private readonly keysDown = new Set<string>();
  private readonly actionBuffer: ActionTimestampBuffer = createActionBuffer();

  private mouseClientX = 0;
  private mouseClientY = 0;
  private mouseMoved = false;
  private mouseDownLeft = false;
  private mouseDownRight = false;
  private lastFacingX = 1;
  private lastFacingY = 0;

  private pausePressed = false;
  private mutePressed = false;
  private voiceCyclePressed = false;
  private pendingDraftKey: 0 | 1 | 2 | 3 = 0;

  private prevGamepadButtons: boolean[] = [];

  private touchState: TouchInputState = {
    moveX: 0,
    moveY: 0,
    aimX: 0,
    aimY: 0,
    aimActive: false,
    fire: false,
    altSkill: false,
    swap: false,
    dash: false,
    ult: false,
  };

  private readonly boundKeyDown = (e: KeyboardEvent): void => this.onKeyDown(e);
  private readonly boundKeyUp = (e: KeyboardEvent): void => this.onKeyUp(e);
  private readonly boundMouseMove = (e: MouseEvent): void => this.onMouseMove(e);
  private readonly boundMouseDown = (e: MouseEvent): void => this.onMouseDown(e);
  private readonly boundMouseUp = (e: MouseEvent): void => this.onMouseUp(e);
  private readonly boundContextMenu = (e: MouseEvent): void => this.onContextMenu(e);
  private readonly boundBlur = (): void => this.clearHeld();
  private readonly boundVisibility = (): void => {
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
      this.clearHeld();
    }
  };

  constructor(target: HTMLElement, canvas: HTMLCanvasElement) {
    this.target = target;
    this.canvas = canvas;
  }

  attach(): void {
    if (this.attached) return;
    this.attached = true;

    window.addEventListener('keydown', this.boundKeyDown, { passive: false });
    window.addEventListener('keyup', this.boundKeyUp);
    window.addEventListener('mouseup', this.boundMouseUp);
    window.addEventListener('blur', this.boundBlur);
    document.addEventListener('visibilitychange', this.boundVisibility);

    this.target.addEventListener('mousemove', this.boundMouseMove);
    this.target.addEventListener('mousedown', this.boundMouseDown);
    this.canvas.addEventListener('contextmenu', this.boundContextMenu);
  }

  detach(): void {
    if (!this.attached) return;
    this.attached = false;

    window.removeEventListener('keydown', this.boundKeyDown);
    window.removeEventListener('keyup', this.boundKeyUp);
    window.removeEventListener('mouseup', this.boundMouseUp);
    window.removeEventListener('blur', this.boundBlur);
    document.removeEventListener('visibilitychange', this.boundVisibility);

    this.target.removeEventListener('mousemove', this.boundMouseMove);
    this.target.removeEventListener('mousedown', this.boundMouseDown);
    this.canvas.removeEventListener('contextmenu', this.boundContextMenu);
    this.clearHeld();
  }

  setSettings(s: InputSettings): void {
    this.settings = { ...s };
  }

  setTouchState(t: Partial<TouchInputState>): void {
    const now = nowSeconds();
    if (t.moveX !== undefined) {
      this.touchState.moveX = Number.isFinite(t.moveX) ? clamp(t.moveX, -1, 1) : 0;
    }
    if (t.moveY !== undefined) {
      this.touchState.moveY = Number.isFinite(t.moveY) ? clamp(t.moveY, -1, 1) : 0;
    }
    if (t.aimX !== undefined) {
      this.touchState.aimX = Number.isFinite(t.aimX) ? clamp(t.aimX, -1, 1) : 0;
    }
    if (t.aimY !== undefined) {
      this.touchState.aimY = Number.isFinite(t.aimY) ? clamp(t.aimY, -1, 1) : 0;
    }
    if (t.aimX !== undefined || t.aimY !== undefined) {
      const normAim = clampUnitVec(this.touchState.aimX, this.touchState.aimY);
      this.touchState.aimX = normAim.x;
      this.touchState.aimY = normAim.y;
    }
    if (t.moveX !== undefined || t.moveY !== undefined) {
      const normMove = clampUnitVec(this.touchState.moveX, this.touchState.moveY);
      this.touchState.moveX = normMove.x;
      this.touchState.moveY = normMove.y;
    }
    if (t.aimActive !== undefined) this.touchState.aimActive = Boolean(t.aimActive);
    if (t.fire !== undefined) this.touchState.fire = Boolean(t.fire);
    if (t.altSkill) {
      this.touchState.altSkill = true;
      pushActionBuffer(this.actionBuffer, 'alt', now);
    }
    if (t.swap) {
      this.touchState.swap = true;
      pushActionBuffer(this.actionBuffer, 'swap', now);
    }
    if (t.dash) {
      this.touchState.dash = true;
      pushActionBuffer(this.actionBuffer, 'dash', now);
    }
    if (t.ult) {
      this.touchState.ult = true;
      pushActionBuffer(this.actionBuffer, 'ult', now);
    }
  }

  consumePausePressed(): boolean {
    const hit = this.pausePressed;
    this.pausePressed = false;
    return hit;
  }

  consumeMutePressed(): boolean {
    const hit = this.mutePressed;
    this.mutePressed = false;
    return hit;
  }

  consumeVoiceCyclePressed(): boolean {
    const hit = this.voiceCyclePressed;
    this.voiceCyclePressed = false;
    return hit;
  }

  consumeDraftKey(): 0 | 1 | 2 | 3 {
    const hit = this.pendingDraftKey;
    this.pendingDraftKey = 0;
    return hit;
  }

  sampleFrame(
    tick: number,
    heroWorldPos: Vec2,
    screenToWorld: (sx: number, sy: number) => Vec2,
  ): InputFrame {
    const now = nowSeconds();
    const editing = typeof document !== 'undefined' && isEditableElement(document.activeElement);

    if (editing) {
      return {
        tick,
        moveX: 0,
        moveY: 0,
        aimX: quantizeAimCoord(heroWorldPos.x + this.lastFacingX * 180),
        aimY: quantizeAimCoord(heroWorldPos.y + this.lastFacingY * 180),
        fire: false,
        altSkill: false,
        swap: false,
        dash: false,
        ult: false,
        draftPick: 0,
        autoFire: this.settings.autoFire,
      };
    }

    // 1. Keyboard movement
    let moveX = 0;
    let moveY = 0;
    if (this.keysDown.has('KeyA') || this.keysDown.has('ArrowLeft')) moveX -= 1;
    if (this.keysDown.has('KeyD') || this.keysDown.has('ArrowRight')) moveX += 1;
    if (this.keysDown.has('KeyW') || this.keysDown.has('ArrowUp')) moveY -= 1;
    if (this.keysDown.has('KeyS') || this.keysDown.has('ArrowDown')) moveY += 1;

    // 2. Touch virtual left stick
    moveX += this.touchState.moveX;
    moveY += this.touchState.moveY;

    // 3. Gamepad sampling (guarded for headless / restricted browsers)
    let gpAimX = 0;
    let gpAimY = 0;
    let gpAimActive = false;
    let gpFire = false;
    const gp = this.sampleGamepad(now);
    moveX += gp.moveX;
    moveY += gp.moveY;
    gpAimX = gp.aimX;
    gpAimY = gp.aimY;
    gpAimActive = gp.aimActive;
    gpFire = gp.fire;

    const move = clampUnitVec(moveX, moveY);
    if (Math.hypot(move.x, move.y) > 0.15) {
      this.lastFacingX = move.x;
      this.lastFacingY = move.y;
    }

    // 4. Aim priority: touch twin-stick > gamepad right stick > mouse pointer > movement heading
    let aimX = heroWorldPos.x + this.lastFacingX * 180;
    let aimY = heroWorldPos.y + this.lastFacingY * 180;

    if (
      this.touchState.aimActive &&
      (Math.abs(this.touchState.aimX) > 0.05 || Math.abs(this.touchState.aimY) > 0.05)
    ) {
      const clampedTouchAim = clampUnitVec(this.touchState.aimX, this.touchState.aimY);
      aimX = heroWorldPos.x + clampedTouchAim.x * 260;
      aimY = heroWorldPos.y + clampedTouchAim.y * 260;
    } else if (gpAimActive) {
      const clampedGpAim = clampUnitVec(gpAimX, gpAimY);
      aimX = heroWorldPos.x + clampedGpAim.x * 260;
      aimY = heroWorldPos.y + clampedGpAim.y * 260;
    } else if (this.settings.mouseAim && this.mouseMoved) {
      const rect = this.canvas.getBoundingClientRect();
      const sx = this.mouseClientX - rect.left;
      const sy = this.mouseClientY - rect.top;
      const world = screenToWorld(sx, sy);
      if (Number.isFinite(world.x) && Number.isFinite(world.y)) {
        aimX = world.x;
        aimY = world.y;
      }
    }

    // 5. Buffered discrete actions (120ms window) + touch edge resets
    const swap = consumeActionBuffer(this.actionBuffer, 'swap', now) || this.touchState.swap;
    const dash = consumeActionBuffer(this.actionBuffer, 'dash', now) || this.touchState.dash;
    const altSkill =
      consumeActionBuffer(this.actionBuffer, 'alt', now) || this.mouseDownRight || this.touchState.altSkill;
    const ult = consumeActionBuffer(this.actionBuffer, 'ult', now) || this.touchState.ult;

    this.touchState.swap = false;
    this.touchState.dash = false;
    this.touchState.altSkill = false;
    this.touchState.ult = false;

    // Keep autoFire separate from manual `fire` so simulation auto-aim runs when LMB/touch/RT is released.
    const fire = Boolean(this.mouseDownLeft || this.touchState.fire || gpFire);

    return {
      tick,
      moveX: quantizeMoveAxis(move.x),
      moveY: quantizeMoveAxis(move.y),
      aimX: quantizeAimCoord(aimX),
      aimY: quantizeAimCoord(aimY),
      fire,
      altSkill,
      swap,
      dash,
      ult,
      draftPick: 0,
      autoFire: this.settings.autoFire,
    };
  }

  private clearHeld(): void {
    this.keysDown.clear();
    this.mouseDownLeft = false;
    this.mouseDownRight = false;
    this.touchState.moveX = 0;
    this.touchState.moveY = 0;
    this.touchState.aimActive = false;
    this.touchState.fire = false;
    this.touchState.swap = false;
    this.touchState.dash = false;
    this.touchState.altSkill = false;
    this.touchState.ult = false;
    this.actionBuffer.swapUntil = -1;
    this.actionBuffer.dashUntil = -1;
    this.actionBuffer.altUntil = -1;
    this.actionBuffer.ultUntil = -1;
  }

  private onKeyDown(e: KeyboardEvent): void {
    if (isEditableElement(e.target) || isEditableElement(document.activeElement)) {
      return;
    }

    const code = e.code;
    if (PREVENT_DEFAULT_CODES.has(code)) {
      e.preventDefault();
    }

    const now = nowSeconds();
    const isFresh = !e.repeat;
    this.keysDown.add(code);

    if (!isFresh) return;

    switch (code) {
      case 'KeyQ':
      case 'Tab':
      case 'Space':
        pushActionBuffer(this.actionBuffer, 'swap', now);
        break;
      case 'ShiftLeft':
      case 'ShiftRight':
        pushActionBuffer(this.actionBuffer, 'dash', now);
        break;
      case 'KeyF':
        pushActionBuffer(this.actionBuffer, 'alt', now);
        break;
      case 'KeyE':
      case 'KeyR':
      case 'KeyU':
        pushActionBuffer(this.actionBuffer, 'ult', now);
        break;
      case 'KeyP':
      case 'Escape':
        this.pausePressed = true;
        break;
      case 'KeyM':
        this.mutePressed = true;
        break;
      case 'KeyV':
        this.voiceCyclePressed = true;
        break;
      case 'Digit1':
      case 'Numpad1':
        this.pendingDraftKey = 1;
        break;
      case 'Digit2':
      case 'Numpad2':
        this.pendingDraftKey = 2;
        break;
      case 'Digit3':
      case 'Numpad3':
        this.pendingDraftKey = 3;
        break;
      default:
        // Invalid draft keys (9, 0, Enter, etc.) intentionally ignored.
        break;
    }
  }

  private onKeyUp(e: KeyboardEvent): void {
    this.keysDown.delete(e.code);
  }

  private onMouseMove(e: MouseEvent): void {
    this.mouseClientX = e.clientX;
    this.mouseClientY = e.clientY;
    this.mouseMoved = true;
  }

  private onMouseDown(e: MouseEvent): void {
    if (isEditableElement(e.target)) return;
    // Ignore clicks on UI buttons so clicking Pause/HUD doesn't fire an alt-skill.
    if (
      e.target instanceof HTMLElement &&
      e.target.closest('button, input, textarea, select, [role="button"], [data-testid="touch-controls"]')
    ) {
      return;
    }
    this.mouseClientX = e.clientX;
    this.mouseClientY = e.clientY;
    this.mouseMoved = true;
    const now = nowSeconds();
    if (e.button === 0) {
      this.mouseDownLeft = true;
    } else if (e.button === 2) {
      this.mouseDownRight = true;
      pushActionBuffer(this.actionBuffer, 'alt', now);
    }
  }

  private onMouseUp(e: MouseEvent): void {
    if (e.button === 0) this.mouseDownLeft = false;
    else if (e.button === 2) this.mouseDownRight = false;
  }

  private onContextMenu(e: MouseEvent): void {
    e.preventDefault();
  }

  private sampleGamepad(nowSec: number): {
    moveX: number;
    moveY: number;
    aimX: number;
    aimY: number;
    aimActive: boolean;
    fire: boolean;
  } {
    const empty = { moveX: 0, moveY: 0, aimX: 0, aimY: 0, aimActive: false, fire: false };
    if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') {
      return empty;
    }

    let pads: ArrayLike<Gamepad | null>;
    try {
      pads = navigator.getGamepads();
    } catch {
      return empty;
    }
    if (!pads || typeof pads.length !== 'number') {
      return empty;
    }

    let pad: Gamepad | null = null;
    for (let i = 0; i < pads.length; i++) {
      if (pads[i]?.connected) {
        pad = pads[i];
        break;
      }
    }
    if (!pad) return empty;

    const axes = Array.isArray(pad.axes) ? pad.axes : [];
    const buttons = Array.isArray(pad.buttons) ? pad.buttons : [];

    const moveX = applyDeadzone(axes[0] ?? 0);
    const moveY = applyDeadzone(axes[1] ?? 0);
    const aimX = applyDeadzone(axes[2] ?? 0);
    const aimY = applyDeadzone(axes[3] ?? 0);
    const aimActive = Math.hypot(aimX, aimY) > 0.12;

    const pressed = buttons.map((b) => Boolean(b?.pressed || (typeof b?.value === 'number' && b.value > 0.5)));
    const edge = (idx: number): boolean => Boolean(pressed[idx] && !this.prevGamepadButtons[idx]);

    if (edge(0) || edge(4)) pushActionBuffer(this.actionBuffer, 'swap', nowSec);
    if (edge(1) || edge(6)) pushActionBuffer(this.actionBuffer, 'dash', nowSec);
    if (edge(2) || edge(5)) pushActionBuffer(this.actionBuffer, 'alt', nowSec);
    if (edge(3)) pushActionBuffer(this.actionBuffer, 'ult', nowSec);
    if (edge(9)) this.pausePressed = true;

    this.prevGamepadButtons = pressed;
    return {
      moveX,
      moveY,
      aimX,
      aimY,
      aimActive,
      fire: Boolean(pressed[7]),
    };
  }
}
