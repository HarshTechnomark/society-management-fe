'use client';
/**
 * Idempotency-Key of an online-only action (move start / complete, amenity check-in, guest parking check-in).
 * The key is made once when the guard confirms an action and reused on every retry of the SAME action (same
 * route and body), whatever the failure was: a lost answer (timeout, 5xx after the commit, network drop) and a
 * retry then replays the first result instead of acting twice. The BE frees the key of a failed request, so a
 * retry after a refusal simply runs again. A new key is made only when the action (route or body) changes or
 * after it succeeded.
 */
import { useState } from 'react';
import { uuid } from '@/lib/gate/crypto';

export interface ActionKeys {
  /** The key of this action: the same one while the action stays the same and has not succeeded. */
  keyFor: (action: string, body: unknown) => string;
  /** The action succeeded: the next confirm gets a new key. */
  done: () => void;
}

/** Pure part (tests): a store of the last confirmed action and its key. */
export function actionKeyStore(make: () => string = uuid): ActionKeys {
  let last: { fp: string; key: string } | null = null;
  return {
    keyFor(action, body) {
      const fp = `${action}\n${JSON.stringify(body ?? null)}`;
      if (!last || last.fp !== fp) last = { fp, key: make() };
      return last.key;
    },
    done() {
      last = null;
    },
  };
}

/** One store per screen (or per row) for the life of the component. */
export function useActionKey(): ActionKeys {
  const [keys] = useState(() => actionKeyStore());
  return keys;
}
