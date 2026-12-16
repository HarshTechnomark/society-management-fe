import { describe, expect, it, vi } from 'vitest';
import { createPinBuffer, isPinStrongEnough, vibrateKey } from './pinBuffer';

describe('PIN buffer (BR-27-4)', () => {
  it('takes 4 digits, reports full, ignores extra and non-digits', () => {
    const b = createPinBuffer();
    expect(b.push('2')).toBe(false);
    expect(b.push('x')).toBe(false);
    b.push('5');
    b.push('8');
    expect(b.push('0')).toBe(true);
    expect(b.push('9')).toBe(false);
    expect(b.length).toBe(4);
    expect(b.take()).toBe('2580');
    expect(b.length).toBe(0);
    expect(b.take()).toBe('');
  });

  it('pop and clear empty it', () => {
    const b = createPinBuffer();
    b.push('1');
    b.push('2');
    b.pop();
    expect(b.length).toBe(1);
    b.clear();
    expect(b.length).toBe(0);
    b.pop();
    expect(b.length).toBe(0);
  });

  it('module 17 strength rule', () => {
    expect(isPinStrongEnough('2580')).toBe(true);
    expect(isPinStrongEnough('1111')).toBe(false);
    expect(isPinStrongEnough('1234')).toBe(false);
    expect(isPinStrongEnough('9876')).toBe(false);
    expect(isPinStrongEnough('123')).toBe(false);
  });

  it('vibrates 20 ms where supported', () => {
    const vibrate = vi.fn();
    Object.defineProperty(navigator, 'vibrate', { value: vibrate, configurable: true });
    vibrateKey();
    expect(vibrate).toHaveBeenCalledWith(20);
    Object.defineProperty(navigator, 'vibrate', { value: undefined, configurable: true });
    expect(() => vibrateKey()).not.toThrow();
  });
});
