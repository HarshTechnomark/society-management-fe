'use client';
import { createContext, useContext, type HTMLAttributes } from 'react';

/** True inside a shell that already renders the page's `<main>` landmark (the resident app shell). */
const InsideMain = createContext(false);

/** Wrap a shell's own `<main>` content: screens below render `Main` as a plain `div` (one main landmark per page). */
export function MainLandmarkProvider({ children }: { children: React.ReactNode }) {
  return <InsideMain.Provider value>{children}</InsideMain.Provider>;
}

/**
 * A screen's main area: `<main>` on its own (tests, pages without a shell), a `div` inside a shell that already has
 * the `<main>` landmark (module 25 browser test: wrapped screens showed two `main` landmarks).
 */
export function Main(props: HTMLAttributes<HTMLElement>) {
  const inside = useContext(InsideMain);
  return inside ? <div {...props} /> : <main {...props} />;
}
