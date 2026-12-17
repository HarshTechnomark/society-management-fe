/**
 * A tiny in-memory link between the SOS tile (27.4) and the SOS watcher (27.6): the tile tells which alert it raised
 * (no takeover or alarm for the tablet's own SOS) and asks for an immediate refetch of `GET /gate/sos/active`.
 * Memory only, never stored (BR-27-18).
 */
type Listener = () => void;

const raised = new Set<number>();
const listeners = new Set<Listener>();

export const sosBus = {
  raisedHere: (): ReadonlySet<number> => raised,
  /** The tile raised this alert (online answer `id`; a duplicate SOS answers with the open alert's id). */
  markRaised(id: number) {
    raised.add(id);
    listeners.forEach(l => l());
  },
  /** Refetch now (after any SOS action). */
  refresh() {
    listeners.forEach(l => l());
  },
  subscribe(fn: Listener) {
    listeners.add(fn);
    return () => void listeners.delete(fn);
  },
  /** Tests and sign-out. */
  reset() {
    raised.clear();
  },
};
