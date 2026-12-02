/**
 * Booking QR codes kept on this device so the pass still opens at the facility without a signal (BR-25-31: passes valid
 * today and in the next 7 days only). Kept per signed-in user in localStorage; every read and write is guarded because
 * storage can be missing or blocked (private window, previews). Module 25 moves this into its encrypted IndexedDB store.
 */
export interface CachedPass {
  bookingId: number;
  token: string;
  bookingNo: string;
  amenityName: string;
  slotLabel: string;
  localDate: string;
  unitLabel: string | null;
  endAt: string;
}

const PREFIX = 'sa_amenity_qr_v1:';
const WINDOW_MS = 8 * 86_400_000;
const keyOf = (userId: number | string) => `${PREFIX}${userId}`;

function read(userId: number | string): CachedPass[] {
  try {
    const raw = localStorage.getItem(keyOf(userId));
    const list = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(list) ? (list as CachedPass[]) : [];
  } catch {
    return [];
  }
}
function write(userId: number | string, list: CachedPass[]) {
  try {
    if (list.length) localStorage.setItem(keyOf(userId), JSON.stringify(list));
    else localStorage.removeItem(keyOf(userId));
  } catch {
    /* storage unavailable: the QR is simply not kept offline */
  }
}
const live = (p: CachedPass, now: number) => {
  const end = Date.parse(p.endAt);
  return Number.isFinite(end) && end > now && end - now <= WINDOW_MS;
};

export const qrCache = {
  /** Passes still valid (expired ones are dropped on read). */
  list(userId: number | string, now = Date.now()): CachedPass[] {
    const all = read(userId);
    const keep = all.filter(p => live(p, now));
    if (keep.length !== all.length) write(userId, keep);
    return keep.sort((a, b) => a.endAt.localeCompare(b.endAt));
  },
  get(userId: number | string, bookingId: number, now = Date.now()): CachedPass | null {
    return this.list(userId, now).find(p => p.bookingId === bookingId) ?? null;
  },
  /** Keeps a pass only when it ends within the next 8 days (today plus 7). */
  save(userId: number | string, pass: CachedPass, now = Date.now()) {
    const rest = this.list(userId, now).filter(p => p.bookingId !== pass.bookingId);
    write(userId, live(pass, now) ? [...rest, pass] : rest);
  },
  remove(userId: number | string, bookingId: number) {
    write(
      userId,
      read(userId).filter(p => p.bookingId !== bookingId),
    );
  },
};
