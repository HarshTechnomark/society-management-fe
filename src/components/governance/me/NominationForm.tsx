'use client';
import { useState } from 'react';
import { useMyUnits } from '@/components/amenities/resident/useMyUnits';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Select } from '@/components/ui/Select';
import { Textarea } from '@/components/ui/Textarea';
import { meElectionsService } from '@/services/governance.me';
import type { MyElectionDetail, NominationInput, PersonPick } from '@/types/governance';
import { fieldErrorsOf, governanceError } from '../format';
import { PeoplePicker, whenText } from './meShared';

export const MANIFESTO_MAX = 2000;

/** Client checks of 8.7 before sending a nomination; the server checks eligibility (BR-22-59 / 60). */
export function nominationProblems(v: {
  unitId: string;
  seatCategoryKey: string;
  proposer: number | null;
  seconder: number | null;
  manifesto: string;
}): Record<string, string> {
  const out: Record<string, string> = {};
  if (!v.unitId) out.unitId = 'Choose the flat you stand from.';
  if (!v.seatCategoryKey) out.seatCategoryKey = 'Choose a seat category.';
  if (!v.proposer) out.proposerUserId = 'Choose your proposer.';
  if (!v.seconder) out.seconderUserId = 'Choose your seconder.';
  if (v.proposer && v.proposer === v.seconder)
    out.seconderUserId = 'The proposer and seconder must be different people.';
  if (v.manifesto.length > MANIFESTO_MAX)
    out.manifesto = `Keep the manifesto to ${MANIFESTO_MAX} characters.`;
  return out;
}

/** File my own nomination (`POST /me/elections/:id/nominations`, NOMINATIONS_OPEN only). */
export function NominationForm({ election, onFiled }: { election: MyElectionDetail; onFiled: () => void }) {
  const { units, loading } = useMyUnits();
  const [unitId, setUnitId] = useState('');
  const [seatCategoryKey, setKey] = useState(election.seatCategories[0]?.key ?? '');
  const [proposer, setProposer] = useState<PersonPick | null>(null);
  const [seconder, setSeconder] = useState<PersonPick | null>(null);
  const [manifesto, setManifesto] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const unit = unitId || (units.length === 1 ? String(units[0].unitId) : '');

  async function submit() {
    const found = nominationProblems({
      unitId: unit,
      seatCategoryKey,
      proposer: proposer?.userId ?? null,
      seconder: seconder?.userId ?? null,
      manifesto,
    });
    setErrors(found);
    setProblem(null);
    if (Object.keys(found).length) return;
    const body: NominationInput = {
      unitId: Number(unit),
      seatCategoryKey,
      proposerUserId: proposer!.userId,
      seconderUserId: seconder!.userId,
      ...(manifesto.trim() ? { manifesto: manifesto.trim() } : {}),
    };
    setBusy(true);
    try {
      await meElectionsService.nominate(election.id, body);
      onFiled();
    } catch (e) {
      setErrors(fieldErrorsOf(e));
      setProblem(governanceError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={ev => {
        ev.preventDefault();
        void submit();
      }}
      aria-label="File my nomination"
      noValidate
    >
      <p className="mb-3 text-[14px] text-muted">
        Stand for the committee. Nominations close {whenText(election.nominationsCloseAt)}.
      </p>
      {problem && <Alert tone="bad">{problem}</Alert>}
      <Select
        label="Flat"
        value={unit}
        disabled={loading}
        onChange={ev => setUnitId(ev.target.value)}
        options={[
          { value: '', label: loading ? 'Loading…' : 'Choose a flat' },
          ...units.map(u => ({ value: String(u.unitId), label: u.unitLabel })),
        ]}
        error={errors.unitId}
        required
      />
      <Select
        label="Seat category"
        value={seatCategoryKey}
        onChange={ev => setKey(ev.target.value)}
        options={election.seatCategories.map(c => ({ value: c.key, label: `${c.label} (${c.seats})` }))}
        error={errors.seatCategoryKey}
        required
      />
      <PeoplePicker
        label="Proposer"
        purpose="ELECTION_SPONSOR"
        refId={election.id}
        value={proposer}
        onChange={setProposer}
        exclude={seconder ? [seconder.userId] : []}
        error={errors.proposerUserId}
      />
      <PeoplePicker
        label="Seconder"
        purpose="ELECTION_SPONSOR"
        refId={election.id}
        value={seconder}
        onChange={setSeconder}
        exclude={proposer ? [proposer.userId] : []}
        error={errors.seconderUserId}
      />
      <Textarea
        label="Manifesto (optional)"
        value={manifesto}
        rows={4}
        maxLength={MANIFESTO_MAX}
        onChange={ev => setManifesto(ev.target.value)}
        hint={`${manifesto.length} of ${MANIFESTO_MAX} characters. Plain text only.`}
        error={errors.manifesto}
      />
      <Button type="submit" loading={busy} block>
        File my nomination
      </Button>
    </form>
  );
}
