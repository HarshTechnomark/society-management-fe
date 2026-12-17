/**
 * "Slide to confirm" rules (BR-27-57): slide the thumb to the end, OR press and hold it for 1.5 seconds, OR use
 * the keyboard / TalkBack (arrow keys move it; Enter, Space or an accessibility click confirm). No drag-only control.
 */
export const HOLD_MS = 1_500;
/** Share of the track that counts as "slid to the end". */
export const CONFIRM_AT = 0.9;
/** One arrow key press. */
export const KEY_STEP = 0.25;

export const clamp01 = (n: number) => (Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0);

/** Progress of a drag from `startX` to `x` on a track `travel` px long. */
export const dragProgress = (startX: number, x: number, travel: number) =>
  travel > 0 ? clamp01((x - startX) / travel) : 0;

export const isConfirmed = (progress: number) => progress >= CONFIRM_AT;

/** Next progress for a key, or null when the key does nothing. `confirm` = confirm at once. */
export function keyProgress(key: string, progress: number): number | 'confirm' | null {
  switch (key) {
    case 'ArrowRight':
    case 'ArrowUp': {
      const next = clamp01(progress + KEY_STEP);
      return isConfirmed(next) ? 'confirm' : next;
    }
    case 'ArrowLeft':
    case 'ArrowDown':
      return clamp01(progress - KEY_STEP);
    case 'End':
    case 'Enter':
    case ' ':
      return 'confirm';
    case 'Home':
    case 'Escape':
      return 0;
    default:
      return null;
  }
}

/** Progress shown while holding (0 → 1 over `HOLD_MS`). */
export const holdProgress = (heldMs: number) => clamp01(heldMs / HOLD_MS);
