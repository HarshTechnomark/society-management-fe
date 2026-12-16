import { act, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { NumberEntry, PinPad } from './Keypad';

describe('PinPad (BR-27-4)', () => {
  it('shows dots, submits on the 4th digit once, then empties; 80 px keys', () => {
    const done = vi.fn();
    render(<PinPad onComplete={done} />);
    const dots = screen.getByTestId('gate-pin-dots');
    act(() => screen.getByRole('button', { name: '2' }).click());
    act(() => screen.getByRole('button', { name: '5' }).click());
    expect(dots).toHaveAttribute('data-count', '2');
    expect(dots).toHaveAccessibleName('2 of 4 digits entered');
    expect(screen.queryByText('25')).not.toBeInTheDocument();
    act(() => screen.getByRole('button', { name: 'Delete last digit' }).click());
    act(() => screen.getByRole('button', { name: '5' }).click());
    act(() => screen.getByRole('button', { name: '8' }).click());
    act(() => screen.getByRole('button', { name: '0' }).click());
    expect(done).toHaveBeenCalledTimes(1);
    expect(done).toHaveBeenCalledWith('2580');
    expect(dots).toHaveAttribute('data-count', '0');
    expect(screen.getByRole('button', { name: '1' })).toHaveClass('g-key');
  });

  it('clear, hardware keys, vibration, disabled', () => {
    const vibrate = vi.fn();
    Object.defineProperty(navigator, 'vibrate', { value: vibrate, configurable: true });
    const done = vi.fn();
    const { rerender } = render(<PinPad onComplete={done} />);
    act(() => screen.getByRole('button', { name: '9' }).click());
    expect(vibrate).toHaveBeenCalledWith(20);
    act(() => screen.getByRole('button', { name: 'Clear' }).click());
    expect(screen.getByTestId('gate-pin-dots')).toHaveAttribute('data-count', '0');
    for (const k of ['1', '3', 'Backspace', '3', '5', '7']) fireEvent.keyDown(window, { key: k });
    expect(done).toHaveBeenCalledWith('1357');
    rerender(<PinPad onComplete={done} disabled />);
    fireEvent.keyDown(window, { key: '1' });
    expect(screen.getByRole('button', { name: '1' })).toBeDisabled();
    expect(screen.getByTestId('gate-pin-dots')).toHaveAttribute('data-count', '0');
    Object.defineProperty(navigator, 'vibrate', { value: undefined, configurable: true });
  });

  it('a new resetKey empties the dots', () => {
    const { rerender } = render(<PinPad onComplete={() => undefined} resetKey={0} />);
    act(() => screen.getByRole('button', { name: '1' }).click());
    rerender(<PinPad onComplete={() => undefined} resetKey={1} />);
    expect(screen.getByTestId('gate-pin-dots')).toHaveAttribute('data-count', '0');
  });
});

describe('NumberEntry', () => {
  function Mobile() {
    const [v, setV] = useState('');
    return <NumberEntry value={v} onChange={setV} max={3} label="Mobile" testId="v" />;
  }
  it('shows the digits up to max', () => {
    render(<Mobile />);
    for (const d of ['9', '8', '7', '6']) act(() => screen.getByRole('button', { name: d }).click());
    expect(screen.getByTestId('v')).toHaveTextContent('987');
    act(() => screen.getByRole('button', { name: 'Delete last digit' }).click());
    expect(screen.getByTestId('v')).toHaveTextContent('98');
    act(() => screen.getByRole('button', { name: 'Clear' }).click());
    expect(screen.getByTestId('v').textContent?.trim()).toBe('');
  });
});

describe('keypad key size (BR-27-4)', () => {
  it('.g-key is 80 px, shrinks only to fit three keys on a narrow phone, and comes after .g-btn', () => {
    const css = readFileSync(join(process.cwd(), 'src/app/(gate)/gate.css'), 'utf8');
    const rule = /\.g-key \{([^}]*)\}/.exec(css)?.[1] ?? '';
    expect(rule).toContain('min-height: min(5rem, calc((100vw - 4rem) / 3))');
    expect(rule).toContain('min-width: min(5rem, calc((100vw - 4rem) / 3))');
    // same specificity: the later rule wins over the 48 px minimum of .g-btn
    expect(css.indexOf('.g-key {')).toBeGreaterThan(css.indexOf('.g-btn {'));
  });
});
