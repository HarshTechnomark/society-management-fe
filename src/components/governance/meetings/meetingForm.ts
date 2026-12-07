/**
 * The create / edit meeting form (spec 8.2 POST and PATCH): pure state, client checks of the 8.2 field rules and
 * the request bodies. The server decides every rule again (BR-22-1 scope and basis come from the type).
 */
import type {
  AgendaTemplate,
  MeetingDetail,
  MeetingInput,
  MeetingMode,
  MeetingPatch,
  MeetingStatus,
  MeetingType,
} from '@/types/governance';
import { isoToLocal, localToIso, type MemberPick } from './parts';

export interface MeetingForm {
  meetingType: MeetingType;
  title: string;
  description: string;
  mode: MeetingMode;
  venue: string;
  onlineLink: string;
  /** `datetime-local` in society time. */
  start: string;
  end: string;
  agendaTemplate: AgendaTemplate;
  invitees: MemberPick[];
}

export const emptyMeetingForm = (): MeetingForm => ({
  meetingType: 'COMMITTEE',
  title: '',
  description: '',
  mode: 'IN_PERSON',
  venue: '',
  onlineLink: '',
  start: '',
  end: '',
  agendaTemplate: 'NONE',
  invitees: [],
});

export const formOfMeeting = (m: MeetingDetail): MeetingForm => ({
  meetingType: m.meetingType,
  title: m.title,
  description: m.description ?? '',
  mode: m.mode,
  venue: m.venue ?? '',
  onlineLink: m.onlineLink ?? '',
  start: isoToLocal(m.scheduledStartAt),
  end: isoToLocal(m.scheduledEndAt),
  agendaTemplate: m.agendaTemplate,
  invitees: [],
});

/** Only a draft or a published meeting can still change (6.1). */
export const MEETING_EDITABLE: MeetingStatus[] = ['DRAFT', 'PUBLISHED'];

export const needsVenue = (mode: MeetingMode) => mode === 'IN_PERSON' || mode === 'HYBRID';
export const needsLink = (mode: MeetingMode) => mode === 'ONLINE' || mode === 'HYBRID';

/**
 * 8.2 field rules, checked before sending. Venue and link are needed only at publish (BR-22-4), so a draft may
 * leave them empty, but when filled they must be valid. `now` lets tests fix the clock.
 */
export function meetingErrors(f: MeetingForm, creating: boolean, now = Date.now()): Record<string, string> {
  const e: Record<string, string> = {};
  const title = f.title.trim();
  if (title.length < 3 || title.length > 200) e.title = 'Enter a title of 3 to 200 characters.';
  if (f.description.trim().length > 2000) e.description = 'Use at most 2,000 characters.';
  const venue = f.venue.trim();
  if (venue && (venue.length < 3 || venue.length > 200)) e.venue = 'Enter a venue of 3 to 200 characters.';
  const link = f.onlineLink.trim();
  if (link && (!/^https:\/\/\S+$/i.test(link) || link.length > 500))
    e.onlineLink = 'Enter a link that starts with https://.';
  const start = localToIso(f.start);
  if (!start) e.start = 'Choose the date and time.';
  else if (Date.parse(start) <= now) e.start = 'The meeting must be in the future.';
  if (f.end) {
    const end = localToIso(f.end);
    if (!end) e.end = 'Choose a valid end time.';
    else if (start && Date.parse(end) <= Date.parse(start)) e.end = 'The end must be after the start.';
  }
  if (creating && f.meetingType === 'SUB_COMMITTEE' && (f.invitees.length < 1 || f.invitees.length > 100))
    e.invitees = 'Add 1 to 100 members to invite.';
  if (f.agendaTemplate === 'AGM_STANDARD' && f.meetingType !== 'AGM')
    e.agendaTemplate = 'The standard agenda is for an AGM only.';
  return e;
}

const opt = (s: string) => (s.trim() ? s.trim() : undefined);

export function createBody(f: MeetingForm): MeetingInput {
  return {
    meetingType: f.meetingType,
    title: f.title.trim(),
    description: opt(f.description),
    mode: f.mode,
    venue: opt(f.venue),
    onlineLink: opt(f.onlineLink),
    scheduledStartAt: localToIso(f.start)!,
    scheduledEndAt: f.end ? (localToIso(f.end) ?? undefined) : undefined,
    agendaTemplate: f.meetingType === 'AGM' ? f.agendaTemplate : undefined,
    inviteeUserIds: f.meetingType === 'SUB_COMMITTEE' ? f.invitees.map(i => i.userId) : undefined,
  };
}

/** PATCH body: only the fields that changed, plus `version`. */
export function patchBody(f: MeetingForm, m: MeetingDetail): MeetingPatch {
  const b: MeetingPatch = { version: m.version };
  const was = formOfMeeting(m);
  if (f.title.trim() !== was.title) b.title = f.title.trim();
  if (f.description.trim() !== was.description) b.description = f.description.trim();
  if (f.mode !== was.mode) b.mode = f.mode;
  if (f.venue.trim() !== was.venue) b.venue = f.venue.trim();
  if (f.onlineLink.trim() !== was.onlineLink) b.onlineLink = f.onlineLink.trim();
  if (f.start !== was.start) b.scheduledStartAt = localToIso(f.start)!;
  if (f.end !== was.end && f.end) b.scheduledEndAt = localToIso(f.end) ?? undefined;
  return b;
}
