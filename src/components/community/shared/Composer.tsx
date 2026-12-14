'use client';
/**
 * Spec 26 section 11.1 post composer (bottom sheet on phones, modal on desktop): category, text with a counter
 * (`limits.postBodyMax`), "Add photos" (up to `limits.postPhotosMax`, shared uploader), the unit picker only when the
 * person has more than one flat, the group when opened from a group, and the notes "Do not share phone numbers" and,
 * for a safety alert, "For emergencies use SOS or the guard desk" (BR-26-18). Also the edit form of an own post
 * (PATCH with `version`, 24 h window). Write-blocking errors (no flat, role, posting ban) reload `/community/config`
 * and disable the form; filter refusals and rate limits show inline.
 */
import { useState, useSyncExternalStore } from 'react';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { Select } from '@/components/ui/Select';
import { Textarea } from '@/components/ui/Textarea';
import { useT, type MessageKey } from '@/lib/i18n';
import { unitsStore } from '@/lib/resident/units';
import { isWriteBlocked } from '@/services/community/errors';
import { postsService } from '@/services/community/feed.service';
import { POST_CATEGORIES, type Post, type PostCategory } from '@/types/community';
import { useCommunityConfig } from '../hooks';
import { writeBlockedText } from '../resident/ResidentCommunityFrame';
import { feedErrorText } from '../resident/feed/feedUtils';
import { PhotoUploader } from './Photos';

export interface ComposerGroup {
  id: number;
  name: string;
}

type ComposerProps = {
  open: boolean;
  onClose: () => void;
  /** Called with the saved post (create: `held` tells whether it went to review). */
  onSaved: (post: Post) => void;
  /** Edit an own post instead of creating one. */
  post?: Post;
  /** Opened from a group: the post goes to that group (spec 11.1 group picker). */
  group?: ComposerGroup;
};

/** Mounted only while open, so every opening starts from a fresh form. */
export function PostComposer(props: ComposerProps) {
  return props.open ? <ComposerForm {...props} /> : null;
}

function ComposerForm({ onClose, onSaved, post, group }: ComposerProps) {
  const { t } = useT();
  const { config, reload } = useCommunityConfig();
  const units = useSyncExternalStore(unitsStore.subscribe, unitsStore.get, unitsStore.get).units;
  const editing = !!post;
  const [category, setCategory] = useState<PostCategory>(post?.category ?? 'GENERAL');
  const [body, setBody] = useState(post?.body ?? '');
  const [photoIds, setPhotoIds] = useState<number[]>(post?.photos.map(p => p.fileId) ?? []);
  const [uploading, setUploading] = useState(false);
  const [unitId, setUnitId] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [blocked, setBlocked] = useState(false);

  const max = config?.limits.postBodyMax ?? 2000;
  const maxPhotos = config?.limits.postPhotosMax ?? 6;
  const unitIds = config?.unitIds ?? [];
  const chosenUnit = unitId ?? config?.defaultUnitId ?? unitIds[0] ?? null;
  const banner = writeBlockedText(config, t);
  const cannotWrite = !!config && (!config.canWrite || (!editing && !config.canStartPosts));
  const trimmed = body.trim();
  const empty = trimmed.length === 0 && photoIds.length === 0;
  const disabled = cannotWrite || blocked;

  const unitLabel = (id: number) => units?.find(u => u.unitId === id)?.label ?? `#${id}`;

  async function save() {
    if (empty || trimmed.length > max) return;
    setBusy(true);
    setError(null);
    try {
      const saved = editing
        ? await postsService.update(post.id, {
            version: post.version,
            body: trimmed,
            category,
            photoFileIds: photoIds,
          })
        : await postsService.create({
            ...(trimmed ? { body: trimmed } : {}),
            category,
            ...(group ? { groupId: group.id } : {}),
            ...(unitIds.length > 1 && chosenUnit ? { unitId: chosenUnit } : {}),
            ...(photoIds.length ? { photoFileIds: photoIds } : {}),
          });
      onSaved(saved);
      onClose();
    } catch (e) {
      if (isWriteBlocked(e)) {
        setBlocked(true);
        void reload();
      }
      setError(feedErrorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      wide
      title={editing ? t('community.composer.editTitle') : t('community.composer.title')}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('community.action.cancel')}
          </Button>
          <Button
            onClick={() => void save()}
            loading={busy}
            disabled={disabled || empty || uploading || trimmed.length > max}
          >
            {editing ? t('community.composer.save') : t('community.composer.submit')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3" data-testid="post-composer">
        {(cannotWrite || blocked) && banner && (
          <p role="status" className="rounded-xl bg-[#f6e6c9] px-3 py-2 text-[13.5px] text-[#6f4200]">
            {banner}
          </p>
        )}
        {group && (
          <p className="text-[13.5px]" data-testid="composer-group">
            {t('community.composer.inGroup', { name: group.name })}
          </p>
        )}
        <Select
          label={t('community.composer.category')}
          value={category}
          disabled={disabled}
          onChange={e => setCategory(e.target.value as PostCategory)}
          options={POST_CATEGORIES.map(c => ({
            value: c,
            label: t(`community.category.${c}` as MessageKey),
          }))}
        />
        <Textarea
          label={t('community.composer.body')}
          rows={5}
          value={body}
          maxLength={max}
          disabled={disabled}
          onChange={e => setBody(e.target.value)}
          hint={t('community.composer.counter', { n: body.length, max })}
          placeholder={t('community.composer.placeholder')}
        />
        <PhotoUploader
          max={maxPhotos}
          value={photoIds}
          onChange={setPhotoIds}
          onBusyChange={setUploading}
          existing={post?.photos}
        />
        {!editing && unitIds.length > 1 && (
          <Select
            label={t('community.composer.unit')}
            value={String(chosenUnit ?? '')}
            disabled={disabled}
            onChange={e => setUnitId(Number(e.target.value))}
            options={unitIds.map(id => ({ value: String(id), label: unitLabel(id) }))}
          />
        )}
        <ul className="flex flex-col gap-1 text-[12.5px] text-muted">
          <li>{t('community.composer.phoneNote')}</li>
          {category === 'SAFETY_ALERT' && (
            <li className="font-semibold text-bad" data-testid="composer-sos">
              {t('community.composer.sosNote')}
            </li>
          )}
          {!editing && config && config.postApprovalMode !== 'OFF' && !config.isModerator && (
            <li>{t(`community.composer.approval.${config.postApprovalMode}` as MessageKey)}</li>
          )}
        </ul>
        {error && (
          <p role="alert" className="text-[13px] font-medium text-bad">
            {error}
          </p>
        )}
      </div>
    </Modal>
  );
}
