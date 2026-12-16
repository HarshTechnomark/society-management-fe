/**
 * The PIN while it is typed (BR-27-4): digits live in a small array that is overwritten when the PIN is taken or
 * cleared. The PIN is never written to storage, the outbox, the URL or a log. JavaScript strings cannot be wiped,
 * so callers keep the string from `take()` in one local variable and set it to '' as soon as the request ends.
 */
export const PIN_LENGTH = 4;

export interface PinBuffer {
  readonly length: number;
  /** Adds a digit; returns true when the buffer just became full. Ignores anything that is not 0-9. */
  push(digit: string): boolean;
  pop(): void;
  /** Overwrites and empties the buffer. */
  clear(): void;
  /** The digits as a string; the buffer is overwritten and emptied at once. */
  take(): string;
}

export function createPinBuffer(size = PIN_LENGTH): PinBuffer {
  const digits: string[] = [];
  const wipe = () => {
    for (let i = 0; i < digits.length; i += 1) digits[i] = '0';
    digits.length = 0;
  };
  return {
    get length() {
      return digits.length;
    },
    push(digit) {
      if (!/^\d$/.test(digit) || digits.length >= size) return false;
      digits.push(digit);
      return digits.length === size;
    },
    pop() {
      if (digits.length) {
        digits[digits.length - 1] = '0';
        digits.pop();
      }
    },
    clear: wipe,
    take() {
      const pin = digits.join('');
      wipe();
      return pin;
    },
  };
}

/** Module 17 `isPinStrongEnough` (BR-17-6): 4 digits, not one digit repeated, not a sequence up or down. */
export function isPinStrongEnough(pin: string): boolean {
  if (!/^\d{4}$/.test(pin)) return false;
  const d = [...pin].map(Number);
  if (d.every(x => x === d[0])) return false;
  const asc = d.every((x, i) => i === 0 || x === d[i - 1] + 1);
  const desc = d.every((x, i) => i === 0 || x === d[i - 1] - 1);
  return !asc && !desc;
}

/** Short vibration per key where supported (BR-27-4: 20 ms). */
export function vibrateKey(ms = 20): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') navigator.vibrate(ms);
  } catch {
    /* not allowed before a gesture: ignore */
  }
}
