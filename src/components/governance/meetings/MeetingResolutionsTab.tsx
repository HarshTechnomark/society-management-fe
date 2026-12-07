'use client';
import Link from 'next/link';
import { useState } from 'react';
import { buttonClasses } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import type { MeetingDetail } from '@/types/governance';
import { RESOLUTION_KIND_LABEL, RESOLUTION_STATUS_CHIP } from '../format';
import { useGovernanceCaps, useMeetingResolutions } from '../hooks';
import { ResolutionDrawer } from '../resolutions/ResolutionDrawer';
import { GovLoad, runHref } from './parts';

/** Meeting detail › Resolutions (spec 11.1): this meeting's resolutions; a row opens the drawer. */
export function MeetingResolutionsTab({ meeting }: { meeting: MeetingDetail }) {
  const caps = useGovernanceCaps();
  const load = useMeetingResolutions(meeting.id);
  const [openId, setOpenId] = useState<number | null>(null);
  return (
    <div>
      {meeting.status === 'IN_PROGRESS' && caps.resolutions.record && (
        <div className="mb-3 flex justify-end">
          <Link href={runHref(meeting.id)} className={buttonClasses('primary', 'sm')}>
            Record on the run screen
          </Link>
        </div>
      )}
      <GovLoad
        load={load}
        feature="Resolutions register"
        isEmpty={d => d.length === 0}
        empty={{
          title: 'No resolutions',
          text:
            meeting.status === 'IN_PROGRESS'
              ? 'Record resolutions while the meeting runs.'
              : 'Resolutions are recorded while the meeting runs.',
        }}
      >
        {list => (
          <>
            <ul aria-label="Resolutions of this meeting" className="flex flex-col gap-2">
              {list.map(r => {
                const [sl, st] = RESOLUTION_STATUS_CHIP[r.status];
                return (
                  <li key={r.id} className="rounded-[14px] bg-white/60 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <button
                        type="button"
                        className="font-semibold text-navy"
                        onClick={() => setOpenId(r.id)}
                      >
                        {r.resolutionNo}
                      </button>
                      <span className="flex gap-1.5">
                        <Chip tone="neutral">{RESOLUTION_KIND_LABEL[r.resolutionKind]}</Chip>
                        <Chip tone={st}>{sl}</Chip>
                      </span>
                    </div>
                    <p className="mt-1 line-clamp-3 text-[13.5px]">{r.text}</p>
                    <p className="mt-1 text-[12.5px] text-muted">
                      {r.votesFor} for · {r.votesAgainst} against · {r.votesAbstain} abstain
                    </p>
                  </li>
                );
              })}
            </ul>
            <ResolutionDrawer
              resolution={list.find(r => r.id === openId) ?? null}
              onClose={() => setOpenId(null)}
              onChanged={load.reload}
              showMeeting={false}
            />
          </>
        )}
      </GovLoad>
    </div>
  );
}
