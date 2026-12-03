/**
 * HOOK-UP (FE-D → FE-A shell): the `(admin)/parking` shell adds one tab, for example
 * `{ ...WAITLIST_TAB, render: () => <WaitlistTab /> }`. The tab checks its own permission (`parking.slots.view`)
 * and plan (`parking.waitlist_fair_lottery`, read-only after a downgrade), so the shell needs nothing else.
 */
export { WaitlistTab } from './WaitlistTab';
export { DrawResult } from './DrawResult';
export const WAITLIST_TAB = { key: 'waitlist', label: 'Waitlist' } as const;
