/**
 * BR-27-48 blacklist check on the tablet (online and offline, cache FRESH): `SHA-256(offlineSalt + ':' + mobile)`
 * against the cached `mobileHashOffline`, the normalised vehicle number against `vehicleNumber`, and the typed name
 * (trimmed, case-insensitive) against `personName` as a warning only. A BLOCK on mobile or vehicle opens the Blacklist
 * Hit takeover; WATCH shows a banner and the entry goes on.
 */
import { offlineHash } from '@/lib/gate/crypto';
import type { BootstrapBlacklistItem } from '@/types/gate';
import { normaliseMobile, normaliseVehicle } from './normalise';

export interface BlacklistInput {
  mobile?: string | null;
  vehicleNumber?: string | null;
  name?: string | null;
}

export interface BlacklistMatch {
  /** The first BLOCK item matched by mobile or vehicle. */
  block: BootstrapBlacklistItem | null;
  /** WATCH items matched by mobile or vehicle. */
  watch: BootstrapBlacklistItem[];
  /** Items whose name matches (a warning only, whatever their action). */
  nameWarnings: BootstrapBlacklistItem[];
}

export const noMatch = (): BlacklistMatch => ({ block: null, watch: [], nameWarnings: [] });

const cleanName = (s: string | null | undefined) => (s ?? '').trim().replace(/\s+/g, ' ').toLowerCase();

export async function matchBlacklist(
  input: BlacklistInput,
  list: readonly BootstrapBlacklistItem[],
  offlineSalt: string | null,
  hash: (salt: string, value: string) => Promise<string> = offlineHash,
): Promise<BlacklistMatch> {
  const result = noMatch();
  if (!list.length) return result;
  const mobile = normaliseMobile(input.mobile);
  const mobileHash = mobile && offlineSalt ? await hash(offlineSalt, mobile) : null;
  const vehicle = normaliseVehicle(input.vehicleNumber);
  const name = cleanName(input.name);
  for (const item of list) {
    const byMobile = !!mobileHash && !!item.mobileHashOffline && item.mobileHashOffline === mobileHash;
    const byVehicle = !!vehicle && normaliseVehicle(item.vehicleNumber) === vehicle;
    if (byMobile || byVehicle) {
      if (item.action === 'BLOCK') result.block ??= item;
      else result.watch.push(item);
      continue;
    }
    if (name.length >= 2 && cleanName(item.personName) === name) result.nameWarnings.push(item);
  }
  return result;
}
