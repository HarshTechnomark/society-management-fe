/**
 * Module 25 part c: Profile calls that no existing FE service covers.
 * - `PATCH /me/household/members/:linkId` (module 09, body strict: `name`, `familyRelation`, `dateOfBirth`, `canLogin`,
 *   `isResiding`, `version`). The household list itself is `residentsService.household()`; its people carry `version`
 *   and `isResiding` at runtime (BE `myHousehold`), read here with `memberOf`.
 */
import { api } from '@/lib/apiClient';
import type { FamilyRelation, Household, HouseholdPerson, HouseholdUnit } from '@/types/residents';

export interface MemberPatch {
  version: number;
  name?: string;
  familyRelation?: FamilyRelation;
  isResiding?: boolean;
  canLogin?: boolean;
}

export type HouseholdMember = HouseholdPerson & { version: number; isResiding: boolean };

/** The member with `linkId` and its flat, or null when the link is not in my household (ended or not mine). */
export function memberOf(
  h: Household,
  linkId: number,
): { unit: HouseholdUnit; person: HouseholdMember } | null {
  for (const unit of h.units) {
    const p = unit.people.find(x => x.linkId === linkId) as
      (HouseholdPerson & { version?: unknown; isResiding?: unknown }) | undefined;
    if (p)
      return {
        unit,
        person: {
          ...p,
          version: typeof p.version === 'number' ? p.version : 1,
          isResiding: p.isResiding !== false,
        },
      };
  }
  return null;
}

export const residentProfileService = {
  patchMember: (linkId: number, body: MemberPatch) =>
    api<unknown>(`/me/household/members/${linkId}`, { method: 'PATCH', body }),
};
