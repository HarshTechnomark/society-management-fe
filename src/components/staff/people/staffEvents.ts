'use client';
import { useEffect, useState } from 'react';

/**
 * The page head (Add staff) and the Society staff tab are siblings in `StaffScreen`; a write in one tells the other
 * to reload through this window event (the app has no realtime client yet, so `staff.changed` is local only).
 */
const EVENT = 'societyapp:staff-changed';

export const emitStaffChanged = () => {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(EVENT));
};

/** A counter that goes up on every `emitStaffChanged()`; use it in a `useLoad` key. */
export function useStaffChangedTick(): number {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const on = () => setTick(t => t + 1);
    window.addEventListener(EVENT, on);
    return () => window.removeEventListener(EVENT, on);
  }, []);
  return tick;
}
