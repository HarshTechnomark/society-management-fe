/** Module 20 "inside now" mapper (staff and domestic help on the premises), shared by the staff screens and the guard console engine. */
import type { InsideNow, InsidePerson } from '@/types/staff';
import { arr, num, numOrNull, obj, str, strOrNull } from './visitorsMappers';

const strList = (v: unknown): string[] =>
  arr(v)
    .map(x => str(x))
    .filter(Boolean);

export function mapInsidePerson(raw: unknown, personType: InsidePerson['personType']): InsidePerson {
  const r = obj(raw);
  return {
    personType: str(r.personType, personType) as InsidePerson['personType'],
    personId: num(r.personId ?? r.staffId ?? r.domesticHelpId ?? r.id),
    visitId: numOrNull(r.visitId ?? r.openVisitId),
    name: str(r.name),
    label: str(r.label ?? r.category ?? r.helpType),
    photoFileId: numOrNull(r.photoFileId),
    inAt: str(r.inAt),
    gate: strOrNull(r.gate),
    units: strList(r.units),
  };
}

export function mapInside(raw: unknown): InsideNow {
  const r = obj(raw);
  return {
    staff: arr(r.staff).map(x => mapInsidePerson(x, 'STAFF')),
    help: arr(r.help).map(x => mapInsidePerson(x, 'HELP')),
  };
}
