/**
 * Keyboard → movement intent. Uses `KeyboardEvent.code` (physical keys), so
 * WASD works on AZERTY/Dvorak layouts in the same hand position.
 */

export interface MoveIntent {
  /** -1 (left) .. 1 (right), relative to the camera. */
  x: number;
  /** -1 (back) .. 1 (forward), relative to the camera. */
  z: number;
  run: boolean;
}

const FORWARD = ['KeyW', 'ArrowUp'];
const BACK = ['KeyS', 'ArrowDown'];
const LEFT = ['KeyA', 'ArrowLeft'];
const RIGHT = ['KeyD', 'ArrowRight'];
const RUN = ['ShiftLeft', 'ShiftRight'];
const MOVEMENT_KEYS = new Set([...FORWARD, ...BACK, ...LEFT, ...RIGHT]);

export type KeyAction = 'interact' | 'toggle-run' | 'toggle-map';
const ACTION_KEYS: Record<string, KeyAction> = { KeyE: 'interact', Enter: 'interact', KeyR: 'toggle-run', KeyM: 'toggle-map' };

/** Pure mapping from held keys to a normalised intent (diagonals aren't faster). */
export function intentFromKeys(held: ReadonlySet<string>): MoveIntent {
  const any = (codes: string[]) => codes.some((c) => held.has(c));
  let x = (any(RIGHT) ? 1 : 0) - (any(LEFT) ? 1 : 0);
  let z = (any(FORWARD) ? 1 : 0) - (any(BACK) ? 1 : 0);
  const length = Math.hypot(x, z);
  if (length > 1) {
    x /= length;
    z /= length;
  }
  return { x, z, run: any(RUN) };
}

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
}

/**
 * Tracks held keys on `window` for the lifetime of a scene. Keys are released
 * when the window loses focus so the avatar never keeps walking on its own.
 */
export class KeyboardControls {
  private readonly held = new Set<string>();
  private readonly listeners = new Set<(action: KeyAction) => void>();
  private readonly target: Window;

  constructor(target: Window = window) {
    this.target = target;
    target.addEventListener('keydown', this.onKeyDown);
    target.addEventListener('keyup', this.onKeyUp);
    target.addEventListener('blur', this.clear);
    document.addEventListener('visibilitychange', this.clear);
  }

  /** When on, the avatar runs by default and Shift slows it to a walk. */
  alwaysRun = false;

  get intent(): MoveIntent {
    const intent = intentFromKeys(this.held);
    return this.alwaysRun ? { ...intent, run: !intent.run } : intent;
  }

  onAction(listener: (action: KeyAction) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  dispose(): void {
    this.target.removeEventListener('keydown', this.onKeyDown);
    this.target.removeEventListener('keyup', this.onKeyUp);
    this.target.removeEventListener('blur', this.clear);
    document.removeEventListener('visibilitychange', this.clear);
    this.held.clear();
    this.listeners.clear();
  }

  private readonly onKeyDown = (event: KeyboardEvent) => {
    if (event.metaKey || event.ctrlKey || event.altKey || isTypingTarget(event.target)) return;
    if (MOVEMENT_KEYS.has(event.code)) event.preventDefault(); // stop arrow keys scrolling the page
    this.held.add(event.code);
    const action = ACTION_KEYS[event.code];
    if (action && !event.repeat) {
      for (const listener of this.listeners) listener(action);
    }
  };

  private readonly onKeyUp = (event: KeyboardEvent) => {
    this.held.delete(event.code);
  };

  private readonly clear = () => {
    this.held.clear();
  };
}
