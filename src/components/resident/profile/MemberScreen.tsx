'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { ConfirmDialog } from '@/components/setup/ConfirmDialog';
import { NeedsInternet, PageError, Skeleton } from '@/components/resident/states/States';
import { errorText } from '@/components/resident/states/errorKey';
import { Button, buttonClasses } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Switch } from '@/components/ui/Switch';
import { useToast } from '@/components/ui/Toast';
import { PERMISSIONS } from '@/constants/permissions';
import { useLoad } from '@/hooks/useLoad';
import { usePermission } from '@/hooks/usePermission';
import { ApiError } from '@/lib/apiClient';
import { useT, type MessageKey } from '@/lib/i18n';
import { useOnline } from '@/lib/resident/online';
import { residentHref } from '@/lib/resident/routes';
import { residentProfileService, memberOf, type HouseholdMember } from '@/services/residentProfile.service';
import { residentsService } from '@/services/residents.service';
import type { FamilyRelation, HouseholdUnit } from '@/types/residents';
import { Main } from '@/components/common/Main';

const H = PERMISSIONS.resident.household;
export const FAMILY_RELATIONS: FamilyRelation[] = [
  'SPOUSE',
  'CHILD',
  'PARENT',
  'SIBLING',
  'GRANDPARENT',
  'GRANDCHILD',
  'RELATIVE',
  'OTHER',
];

/**
 * A household member (spec 25 section 11.10 `/profile/home/members/[linkId]`, module 09 `/me/household*`): who they
 * are, edit name, relation and "lives here" (`PATCH` with `version`), invite to the app, the household permissions page,
 * remove. Actions follow `resident.household.*` and the flat's `canManage` from the API, never role names.
 */
export function MemberScreen({ linkId }: { linkId: number }) {
  const { t } = useT();
  const load = useLoad(() => residentsService.household(), linkId);
  const found = load.data ? memberOf(load.data, linkId) : null;
  return (
    <Main className="mx-auto w-full max-w-[720px] px-4 py-5 sm:px-6 sm:py-8" data-testid="member-screen">
      <Link href={residentHref('/profile/home')} className="text-[13.5px] font-semibold underline">
        {t('profile.row.household')}
      </Link>
      <div className="mt-3">
        {load.loading && !load.data ? (
          <Skeleton lines={5} card />
        ) : load.error != null ? (
          <PageError error={load.error} onRetry={load.reload} />
        ) : !found ? (
          <PageError error={new ApiError(404, 'NOT_FOUND', 'Not found')} />
        ) : (
          <Member
            key={found.person.version}
            unit={found.unit}
            person={found.person}
            onChanged={load.reload}
          />
        )}
      </div>
    </Main>
  );
}

function Member({
  unit,
  person: p,
  onChanged,
}: {
  unit: HouseholdUnit;
  person: HouseholdMember;
  onChanged: () => void;
}) {
  const { t } = useT();
  const toast = useToast();
  const router = useRouter();
  const online = useOnline();
  const canEdit = usePermission(H.edit);
  const canCreate = usePermission(H.create);
  const canDelete = usePermission(H.delete);
  const householdKind = p.relation === 'FAMILY' || p.relation === 'CARETAKER';
  const manage = unit.canManage && householdKind;
  const [name, setName] = useState(p.name);
  const [family, setFamily] = useState<FamilyRelation>(p.familyRelation ?? 'OTHER');
  const [residing, setResiding] = useState(p.isResiding);
  const [busy, setBusy] = useState<string | null>(null);
  const [removing, setRemoving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const relationText =
    p.relation === 'FAMILY' && p.familyRelation
      ? t(`profile.member.family.${p.familyRelation}` as MessageKey)
      : t(`relation.${p.relation}` as MessageKey);

  const run = async (what: string, fn: () => Promise<unknown>, done: string) => {
    setBusy(what);
    setError(null);
    try {
      await fn();
      toast.show(done);
      return true;
    } catch (e) {
      setError(errorText(e));
      if (e instanceof ApiError && e.code === 'STALE_VERSION') onChanged();
      return false;
    } finally {
      setBusy(null);
    }
  };

  const save = async () => {
    const trimmed = name.trim();
    if (trimmed.length < 2) {
      setError(t('profile.details.nameInvalid'));
      return;
    }
    const body = {
      version: p.version,
      ...(trimmed !== p.name ? { name: trimmed } : {}),
      ...(p.relation === 'FAMILY' && family !== p.familyRelation ? { familyRelation: family } : {}),
      ...(residing !== p.isResiding ? { isResiding: residing } : {}),
    };
    if (Object.keys(body).length === 1) return;
    if (
      await run('save', () => residentProfileService.patchMember(p.linkId, body), t('profile.member.saved'))
    )
      onChanged();
  };

  return (
    <>
      <section className="glass p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <h1 className="text-[24px] font-bold tracking-tight">{p.name}</h1>
            <p className="text-[14px] text-muted">
              {relationText} · {unit.unitLabel}
            </p>
            {p.mobile && <p className="text-[14px]">{p.mobile}</p>}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {p.isPrimary && <Chip tone="gold">{t('profile.member.primary')}</Chip>}
            <Chip tone={p.hasLogin ? 'info' : 'neutral'}>
              {p.hasLogin ? t('profile.member.hasApp') : t('profile.member.noApp')}
            </Chip>
            {p.isMinor && <Chip>{t('profile.member.minor')}</Chip>}
          </div>
        </div>
        {error && (
          <p role="alert" className="mt-3 text-[13.5px] font-medium text-bad">
            {error}
          </p>
        )}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          {manage && canCreate && !p.hasLogin && p.mobile && (
            <Button
              size="sm"
              variant="glass"
              disabled={!online}
              loading={busy === 'invite'}
              onClick={() =>
                void run(
                  'invite',
                  () => residentsService.inviteMember(p.linkId),
                  t('profile.member.invited', { name: p.name }),
                )
              }
            >
              {t('profile.member.invite')}
            </Button>
          )}
          {unit.canManage && canEdit && p.memberId && (
            <Link
              href={residentHref(`/profile/home/permissions/${p.memberId}`)}
              className={buttonClasses('glass', 'sm')}
            >
              {t('profile.member.permissions')}
            </Link>
          )}
          {manage && canDelete && (
            <Button size="sm" variant="danger-soft" disabled={!online} onClick={() => setRemoving(true)}>
              {t('profile.member.remove')}
            </Button>
          )}
          {!online && <NeedsInternet />}
        </div>
      </section>

      {manage && canEdit && (
        <section className="glass mt-4 p-4 sm:p-5" aria-labelledby="member-edit">
          <h2 id="member-edit" className="mb-3 text-[17px] font-bold">
            {t('profile.member.edit')}
          </h2>
          <Input
            label={t('profile.details.name')}
            value={name}
            maxLength={80}
            onChange={e => setName(e.target.value)}
          />
          {p.relation === 'FAMILY' && (
            <Select
              label={t('profile.member.relation')}
              value={family}
              onChange={e => setFamily(e.target.value as FamilyRelation)}
              options={FAMILY_RELATIONS.map(r => ({
                value: r,
                label: t(`profile.member.family.${r}` as MessageKey),
              }))}
            />
          )}
          <div className="mt-2 flex items-center justify-between gap-3">
            <span className="text-[15px] font-semibold">{t('profile.member.residing')}</span>
            <Switch label={t('profile.member.residing')} checked={residing} onChange={setResiding} />
          </div>
          <div className="mt-4">
            <Button size="sm" disabled={!online} loading={busy === 'save'} onClick={() => void save()}>
              {t('profile.details.save')}
            </Button>
          </div>
        </section>
      )}

      <ConfirmDialog
        open={removing}
        title={t('profile.member.removeTitle', { name: p.name })}
        description={t('profile.member.removeText')}
        confirmLabel={t('profile.member.remove')}
        onCancel={() => setRemoving(false)}
        onConfirm={async () => {
          const ok = await run(
            'remove',
            () => residentsService.removeMember(p.linkId),
            t('profile.member.removed', { name: p.name }),
          );
          setRemoving(false);
          if (ok) router.push(residentHref('/profile/home'));
        }}
      />
    </>
  );
}
