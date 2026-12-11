'use client';
import { useSyncExternalStore } from 'react';
import { createStore } from '@/lib/resident/store';

/**
 * Live regions of the resident app (spec 25 section 11.16): `assertive` for visitor approval requests and emergencies
 * ("Visitor at the gate: Ramesh Kumar"), `polite` for everything else. Mounted once by the shell; screens call
 * `announce(text)` instead of adding their own regions.
 */
type Politeness = 'polite' | 'assertive';
interface State {
  polite: string;
  assertive: string;
  /** Changes on every call, so the same text is read again. */
  seq: number;
}
export const announcerStore = createStore<State>({ polite: '', assertive: '', seq: 0 });

export function announce(text: string, politeness: Politeness = 'polite') {
  const s = announcerStore.get();
  announcerStore.set({ ...s, [politeness]: text, seq: s.seq + 1 });
}

export function Announcer() {
  const s = useSyncExternalStore(announcerStore.subscribe, announcerStore.get, announcerStore.get);
  return (
    <>
      <div
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className="sr-only"
        data-testid="announce-polite"
      >
        <span key={`p${s.seq}`}>{s.polite}</span>
      </div>
      <div
        role="alert"
        aria-live="assertive"
        aria-atomic="true"
        className="sr-only"
        data-testid="announce-assertive"
      >
        <span key={`a${s.seq}`}>{s.assertive}</span>
      </div>
    </>
  );
}
