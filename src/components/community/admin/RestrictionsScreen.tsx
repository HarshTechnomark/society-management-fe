'use client';
/**
 * Spec 11.12 Admin › Community › Restrictions: sanctions (user, flat, type, reason, ends, issued by, status) with Lift
 * (warnings `community.posts.edit`, bans `community.posts.approve`) and "Warn or ban a resident" (user search and the
 * form of 8.12). `?user=<id>` (deep link `/community/moderation/users/<id>`) opens the user history drawer.
 */
import { useCallback, useState } from 'react';
import { Card } from '@/components/common/PageHead';
import { Button } from '@/components/ui/Button';
import { Select } from '@/components/ui/Select';
import { useLoad } from '@/hooks/useLoad';
import { moderationService } from '@/services/community/feed.service';
import type { Sanction, SanctionReason, SanctionStatus, SanctionType } from '@/types/community';
import { formatDateTime } from '../format';
import { useCommunityAccess } from '../hooks';
import { COMMUNITY_PERMS } from '../keys';
import { StatusChip } from '../shared/Chips';
import { AdminCommunityFrame } from './AdminCommunityFrame';
import {
  Filters,
  ListState,
  Pager,
  REASON_LABEL,
  ReasonDialog,
  SANCTION_LABEL,
  SanctionDialog,
  Table,
  Td,
  UserHistoryDrawer,
  useQueryId,
  useRunner,
  type ReasonAsk,
  type SanctionTarget,
} from './shared';

export function RestrictionsScreen() {
  const { can } = useCommunityAccess();
  const [type, setType] = useState('');
  const [status, setStatus] = useState('ACTIVE');
  const [page, setPage] = useState(1);
  const [tick, setTick] = useState(0);
  const [user, setUser] = useQueryId('user');
  const [form, setForm] = useState<{ target: SanctionTarget | null } | null>(null);
  const [ask, setAsk] = useState<ReasonAsk | null>(null);
  const refresh = useCallback(() => setTick(t => t + 1), []);
  const { run } = useRunner(refresh);
  const query = {
    sanctionType: (type || undefined) as SanctionType | undefined,
    status: (status || undefined) as SanctionStatus | undefined,
    page,
    limit: 20,
  };
  const load = useLoad(() => moderationService.sanctions(query), JSON.stringify(query) + tick);
  const canWarn = can(COMMUNITY_PERMS.postsEdit);
  const canBan = can(COMMUNITY_PERMS.postsApprove);
  const canLift = (s: Sanction) => s.status === 'ACTIVE' && (s.sanctionType === 'WARNING' ? canWarn : canBan);

  return (
    <AdminCommunityFrame
      section="restrictions"
      actions={
        (canWarn || canBan) && (
          <Button variant="danger" onClick={() => setForm({ target: null })}>
            Warn or ban a resident
          </Button>
        )
      }
    >
      <Card>
        <Filters>
          <Select
            label="Type"
            value={type}
            onChange={e => {
              setType(e.target.value);
              setPage(1);
            }}
            options={[
              { value: '', label: 'Warnings and bans' },
              { value: 'WARNING', label: 'Warnings' },
              { value: 'POSTING_BAN', label: 'Posting bans' },
            ]}
          />
          <Select
            label="Status"
            value={status}
            onChange={e => {
              setStatus(e.target.value);
              setPage(1);
            }}
            options={[
              { value: 'ACTIVE', label: 'Active' },
              { value: 'LIFTED', label: 'Lifted' },
              { value: 'EXPIRED', label: 'Expired' },
              { value: '', label: 'Any status' },
            ]}
          />
        </Filters>
        <ListState
          error={load.error}
          loading={load.loading}
          empty={(load.data?.items.length ?? 0) === 0 && 'No warnings or posting bans.'}
          onRetry={load.reload}
        >
          <Table
            caption="Warnings and posting bans"
            head={['Resident', 'Flat', 'Type', 'Reason', 'Ends', 'Issued by', 'Status', '']}
          >
            {(load.data?.items ?? []).map(s => (
              <tr key={s.id} data-testid={`sanction-row-${s.id}`}>
                <Td>
                  <button
                    type="button"
                    className="text-left font-semibold hover:underline"
                    onClick={() => setUser(s.userId)}
                  >
                    {s.displayName}
                  </button>
                  {s.note && <span className="block text-[12.5px] text-muted">{s.note}</span>}
                </Td>
                <Td>{s.unitLabel ?? '-'}</Td>
                <Td>{SANCTION_LABEL[s.sanctionType]}</Td>
                <Td>{REASON_LABEL[s.reasonCode as SanctionReason] ?? s.reasonCode}</Td>
                <Td className="whitespace-nowrap">
                  {s.endsAt
                    ? formatDateTime(s.endsAt)
                    : s.sanctionType === 'POSTING_BAN'
                      ? 'Until lifted'
                      : '-'}
                </Td>
                <Td>{s.issuedBy ?? '-'}</Td>
                <Td>
                  <StatusChip status={s.status} />
                </Td>
                <Td>
                  {canLift(s) && (
                    <Button
                      size="xs"
                      variant="glass"
                      onClick={() =>
                        setAsk({
                          title: `Lift the ${SANCTION_LABEL[s.sanctionType].toLowerCase()} of ${s.displayName}`,
                          description:
                            s.sanctionType === 'POSTING_BAN'
                              ? 'They can post again at once and are told.'
                              : undefined,
                          confirm: 'Lift',
                          danger: false,
                          onConfirm: note =>
                            run(`lift-${s.id}`, () => moderationService.lift(s.id, note), 'Lifted'),
                        })
                      }
                    >
                      Lift
                    </Button>
                  )}
                </Td>
              </tr>
            ))}
          </Table>
          {load.data && (
            <Pager page={load.data.page} limit={load.data.limit} total={load.data.total} onPage={setPage} />
          )}
        </ListState>
      </Card>
      <ReasonDialog ask={ask} onClose={() => setAsk(null)} />
      <UserHistoryDrawer
        userId={user}
        onClose={() => setUser(null)}
        onSanction={u => {
          setUser(null);
          setForm({ target: u });
        }}
      />
      <SanctionDialog
        open={form !== null}
        target={form?.target ?? null}
        onClose={() => setForm(null)}
        onDone={() => {
          setForm(null);
          refresh();
        }}
      />
    </AdminCommunityFrame>
  );
}
