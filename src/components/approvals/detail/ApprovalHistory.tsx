import type { ApprovalAction } from '@/types/approvals';
import { ACTION_LABEL, dateTime } from '../format';

/** "What happened" of a request (module 14): each action with who, on whose behalf, the comment and when. */
export function ApprovalHistory({ actions }: { actions: ApprovalAction[] }) {
  return (
    <ol className="grid gap-2" data-testid="approval-timeline">
      {actions.map((a, i) => (
        <li key={i} className="border-l-2 border-[var(--line)] pl-3 text-[14px]">
          <p>
            <strong>{ACTION_LABEL[a.action] ?? a.action}</strong>
            {a.actorName ? ` by ${a.actorName}` : ''}
            {a.onBehalfOfName ? `, on behalf of ${a.onBehalfOfName}` : ''}
          </p>
          {a.comment && <p className="text-[13.5px]">{a.comment}</p>}
          <p className="text-[12.5px] text-muted">{dateTime(a.at)}</p>
        </li>
      ))}
      {actions.length === 0 && <li className="text-[13.5px] text-muted">Nothing yet.</li>}
    </ol>
  );
}
