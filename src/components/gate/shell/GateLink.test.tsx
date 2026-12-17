import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GateLink } from './GateLink';

const setNav = (onLine: boolean, controller: unknown) => {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(onLine);
  Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: { controller } });
};

afterEach(() => {
  vi.restoreAllMocks();
  Reflect.deleteProperty(navigator, 'serviceWorker');
});

describe('GateLink (offline moves never fetch an RSC payload)', () => {
  const click = () => {
    const onClick = vi.fn((e: { defaultPrevented: boolean }) => e.defaultPrevented);
    render(
      <div onClick={e => onClick(e)}>
        <GateLink href="/gate/keys">Keys</GateLink>
      </div>,
    );
    fireEvent.click(screen.getByRole('link', { name: 'Keys' }));
    return onClick.mock.results[0]?.value as boolean;
  };

  it('online: next/link moves (the click is not taken over)', () => {
    setNav(true, null);
    const assign = vi.fn();
    vi.spyOn(window, 'location', 'get').mockReturnValue({ ...window.location, assign } as Location);
    click();
    expect(assign).not.toHaveBeenCalled();
  });

  it('offline with the service worker: a full page load', () => {
    setNav(false, {});
    const assign = vi.fn();
    vi.spyOn(window, 'location', 'get').mockReturnValue({ ...window.location, assign } as Location);
    expect(click()).toBe(true);
    expect(assign).toHaveBeenCalledWith('/gate/keys');
  });

  it('offline without a worker: stays (default prevented, no load)', () => {
    setNav(false, null);
    const assign = vi.fn();
    vi.spyOn(window, 'location', 'get').mockReturnValue({ ...window.location, assign } as Location);
    expect(click()).toBe(true);
    expect(assign).not.toHaveBeenCalled();
  });
});
