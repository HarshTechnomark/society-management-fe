'use client';
import { useState } from 'react';
import { FileField, FlatPicker, FormDialog, useUploadsPending } from '@/components/residents/common';
import { Select } from '@/components/ui/Select';
import { Textarea } from '@/components/ui/Textarea';
import { electionsService } from '@/services/governance.elections';
import type { PaperNominationInput, SeatCategory } from '@/types/governance';
import { GOVERNANCE_DOC_ACCEPT, GOVERNANCE_DOC_MAX_BYTES, fieldErrorsOf, governanceError } from '../format';
import type { PickedPerson } from './electionForm';
import { MemberPicker } from './parts';

/**
 * Paper nomination for a member (8.7 `POST /elections/:id/nominations`, `governance.elections.edit`): candidate,
 * flat, category, proposer and seconder (two different people on the roll), manifesto and the signed form
 * (`GOVERNANCE_DOCUMENT`, mandatory). Consent requests go to the proposer and seconder (BR-22-60).
 */
export function PaperNominationDialog({
  electionId,
  categories,
  officerId,
  onClose,
  onDone,
}: {
  electionId: number;
  categories: SeatCategory[];
  officerId: number | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const [candidate, setCandidate] = useState<PickedPerson | null>(null);
  const [unitId, setUnitId] = useState<number | null>(null);
  const [category, setCategory] = useState(categories[0]?.key ?? 'GENERAL');
  const [proposer, setProposer] = useState<PickedPerson | null>(null);
  const [seconder, setSeconder] = useState<PickedPerson | null>(null);
  const [manifesto, setManifesto] = useState('');
  const [formFileId, setFormFileId] = useState<number | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const uploads = useUploadsPending();

  const validate = () => {
    const e: Record<string, string> = {};
    if (!candidate) e.candidateUserId = 'Choose the candidate.';
    if (!unitId) e.unitId = 'Choose the flat the candidate stands from.';
    if (!proposer) e.proposerUserId = 'Choose the proposer.';
    if (!seconder) e.seconderUserId = 'Choose the seconder.';
    const ids = [candidate?.userId, proposer?.userId, seconder?.userId].filter(Boolean);
    if (new Set(ids).size !== ids.length)
      e.seconderUserId = 'The candidate, proposer and seconder must be three different people.';
    if (officerId && ids.includes(officerId))
      e.candidateUserId = 'The returning officer cannot stand, propose or second.';
    if (manifesto.length > 2000) e.manifesto = 'Use at most 2,000 characters.';
    if (!formFileId) e.formFileId = 'Attach the signed nomination form.';
    return e;
  };

  return (
    <FormDialog
      title="File a paper nomination"
      description="For a member who handed in a signed form. The proposer and seconder are asked to consent in the app."
      submitLabel="File nomination"
      wide
      onClose={onClose}
      onDone={onDone}
      onSubmit={async () => {
        const e = validate();
        setErrors(e);
        if (Object.keys(e).length) return { error: '' };
        if (uploads.uploading) return { error: 'Wait for the form to finish uploading.' };
        const body: PaperNominationInput = {
          candidateUserId: candidate!.userId,
          unitId: unitId!,
          seatCategoryKey: category,
          proposerUserId: proposer!.userId,
          seconderUserId: seconder!.userId,
          formFileId: formFileId!,
        };
        if (manifesto.trim()) body.manifesto = manifesto.trim();
        try {
          await electionsService.fileNomination(electionId, body);
          return { message: `Nomination filed for ${candidate!.name}.` };
        } catch (err) {
          setErrors(fieldErrorsOf(err));
          return { error: governanceError(err) };
        }
      }}
    >
      <MemberPicker
        label="Candidate"
        electionId={electionId}
        value={candidate}
        onPick={p => {
          setCandidate(p);
          // the flat of the picked roll row (browser test bug 11); search only when the row has none
          setUnitId(p?.unitId ?? null);
        }}
        error={errors.candidateUserId}
      />
      <FlatPicker
        value={unitId}
        onChange={id => setUnitId(id)}
        error={errors.unitId}
        fixed={candidate?.unitId ? (candidate.unitLabel ?? undefined) : undefined}
      />
      <Select
        label="Seat category"
        value={category}
        onChange={e => setCategory(e.target.value)}
        options={categories.map(c => ({ value: c.key, label: c.label }))}
        error={errors.seatCategoryKey}
      />
      <MemberPicker
        label="Proposer"
        electionId={electionId}
        value={proposer}
        onPick={setProposer}
        error={errors.proposerUserId}
      />
      <MemberPicker
        label="Seconder"
        electionId={electionId}
        value={seconder}
        onPick={setSeconder}
        error={errors.seconderUserId}
      />
      <Textarea
        label="Manifesto"
        value={manifesto}
        maxLength={2000}
        onChange={e => setManifesto(e.target.value)}
        error={errors.manifesto}
      />
      <FileField
        label="Signed nomination form"
        purpose="GOVERNANCE_DOCUMENT"
        accept={GOVERNANCE_DOC_ACCEPT}
        maxBytes={GOVERNANCE_DOC_MAX_BYTES}
        onChange={setFormFileId}
        onBusyChange={uploads.track}
        hint="PDF, JPEG or PNG, up to 10 MB."
      />
      {errors.formFileId && (
        <p role="alert" className="-mt-3 mb-3 text-[12.5px] font-medium text-bad">
          {errors.formFileId}
        </p>
      )}
    </FormDialog>
  );
}
