/**
 * Which `GateEngine` the console runs. Until part b (27.3) lands this is an INTERIM online-only engine: the fake
 * engine with a responder that calls the real online route of each item (spec 27 8.9) through the gate fetch
 * wrapper, and the shared clock and connectivity fed into its state. Nothing is replayed after a network error.
 *
 * `createEngine()` now returns the real engine of part b (`src/lib/gate/engine/*`). The interim engine moved to
 * `./interimEngine` (tests only), so the console bundle does not carry the fake engine (BR-27-64).
 */
import type { GateEngine } from './engine.types';
import { createGateEngine } from './engine';

/** The real offline engine (part b, `engine/*`). */
export function createEngine(): GateEngine {
  return createGateEngine();
}
