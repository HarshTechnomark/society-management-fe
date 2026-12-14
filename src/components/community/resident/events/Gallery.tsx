'use client';
/**
 * Event gallery (spec 26 section 8.19, BR-26-40): after the event, the EVENT_PHOTO posts newest first ("Show more" by
 * cursor), and "Add photos" (1 to 3 photos, caption up to 300) for people who went, the organiser and event admins
 * while the gallery window is open. A held post shows "waiting for approval". Photo URLs are short-lived: the list
 * reloads when the first one expires.
 */
import { useEffect, useMemo, useState } from 'react';
import { Empty, PageError, Skeleton } from '@/components/resident/states/States';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { Textarea } from '@/components/ui/Textarea';
import { useLoad } from '@/hooks/useLoad';
import { useT } from '@/lib/i18n';
import { communityErrorText, isWriteBlocked } from '@/services/community/errors';
import { eventsService } from '@/services/community/events.service';
import type { CommunityEvent, Post } from '@/types/community';
import { AuthorChip, RelativeTime } from '../../shared/Chips';
import { PhotoGrid, PhotoUploader } from '../../shared/Photos';

export const GALLERY_PHOTOS_MAX = 3;
const CAPTION_MAX = 300;

export function EventGallery({
  event: e,
  canAdd,
  onConfigStale,
}: {
  event: CommunityEvent;
  /** Gallery open, the caller may write, and went / organises / manages events (BR-26-40). */
  canAdd: boolean;
  onConfigStale: () => void;
}) {
  const { t } = useT();
  // pages loaded with "Show more", kept for the first page they continue
  const [extra, setExtra] = useState<{ base: unknown; posts: Post[]; cursor: string | null } | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [adding, setAdding] = useState(false);
  const [held, setHeld] = useState(false);
  const { data, loading, error, reload } = useLoad(() => eventsService.photos(e.id, { limit: 20 }), e.id);

  const fresh = !!extra && extra.base === data;
  const more = useMemo(() => (fresh ? extra.posts : []), [fresh, extra]);
  const cursor = fresh ? extra.cursor : (data?.nextCursor ?? null);

  // signed URLs: reload once the first one expires (README "reload the item after expiresAt")
  useEffect(() => {
    const times = [...(data?.items ?? []), ...more]
      .flatMap(p => p.photos.map(ph => (ph.expiresAt ? Date.parse(ph.expiresAt) : Number.NaN)))
      .filter(n => !Number.isNaN(n));
    if (times.length === 0) return;
    const wait = Math.max(5_000, Math.min(...times) - Date.now());
    const id = window.setTimeout(reload, wait);
    return () => window.clearTimeout(id);
  }, [data, more, reload]);

  async function loadMore() {
    if (!cursor) return;
    setLoadingMore(true);
    try {
      const r = await eventsService.photos(e.id, { limit: 20, cursor });
      setExtra({ base: data, posts: [...more, ...r.items], cursor: r.nextCursor });
    } catch {
      /* the button stays; the next tap retries */
    } finally {
      setLoadingMore(false);
    }
  }

  const posts = [...(data?.items ?? []), ...more];
  return (
    <section className="flex flex-col gap-3" aria-labelledby="gallery-title" data-testid="event-gallery">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="gallery-title" className="text-[17px] font-bold">
          {t('community.gallery.title')}
        </h2>
        {canAdd && (
          <Button size="sm" onClick={() => setAdding(true)}>
            {t('community.photos.add')}
          </Button>
        )}
      </div>
      {!e.galleryOpen && <p className="text-[12.5px] text-muted">{t('community.gallery.closed')}</p>}
      {held && (
        <p role="status" className="glass px-4 py-3 text-[13.5px]" data-testid="gallery-held">
          {t('community.gallery.held')}
        </p>
      )}
      {error ? (
        <PageError error={error} onRetry={reload} />
      ) : loading && !data ? (
        <Skeleton lines={3} card />
      ) : posts.length === 0 ? (
        <Empty title={t('community.gallery.empty')} />
      ) : (
        <ul className="grid gap-3 min-[900px]:grid-cols-2" data-testid="gallery-list">
          {posts.map(p => (
            <li key={p.id} className="glass flex flex-col gap-2 p-3">
              <PhotoGrid photos={p.photos} alt={p.body || t('community.photos.alt')} />
              {p.body && <p className="text-[14px] whitespace-pre-line">{p.body}</p>}
              <span className="flex items-center justify-between gap-2">
                <AuthorChip author={p.author} />
                <RelativeTime iso={p.publishedAt} />
              </span>
            </li>
          ))}
        </ul>
      )}
      {cursor && (
        <Button
          variant="glass"
          size="sm"
          className="self-center"
          loading={loadingMore}
          onClick={() => void loadMore()}
        >
          {t('community.events.more')}
        </Button>
      )}
      <AddPhotosModal
        open={adding}
        eventId={e.id}
        onClose={() => setAdding(false)}
        onAdded={post => {
          setAdding(false);
          setHeld(!!post.held || post.status === 'PENDING_REVIEW');
          reload();
        }}
        onConfigStale={onConfigStale}
      />
    </section>
  );
}

function AddPhotosModal({
  open,
  eventId,
  onClose,
  onAdded,
  onConfigStale,
}: {
  open: boolean;
  eventId: number;
  onClose: () => void;
  onAdded: (p: Post) => void;
  onConfigStale: () => void;
}) {
  const { t } = useT();
  const [ids, setIds] = useState<number[]>([]);
  const [uploading, setUploading] = useState(false);
  const [caption, setCaption] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setBusy(true);
    setError(null);
    try {
      const body = caption.trim() ? { photoFileIds: ids, caption: caption.trim() } : { photoFileIds: ids };
      const p = await eventsService.addPhotos(eventId, body);
      setIds([]);
      setCaption('');
      onAdded(p);
    } catch (err) {
      setError(communityErrorText(err));
      if (isWriteBlocked(err)) onConfigStale();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('community.gallery.addTitle')}
      description={t('community.gallery.addHint', { n: GALLERY_PHOTOS_MAX })}
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="glass" onClick={onClose}>
            {t('community.action.cancel')}
          </Button>
          <Button
            loading={busy}
            disabled={uploading || ids.length === 0 || caption.length > CAPTION_MAX}
            onClick={() => void save()}
          >
            {t('community.gallery.send')}
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-3">
        <PhotoUploader max={GALLERY_PHOTOS_MAX} value={ids} onChange={setIds} onBusyChange={setUploading} />
        <Textarea
          label={t('community.gallery.caption')}
          value={caption}
          maxLength={CAPTION_MAX}
          onChange={ev => setCaption(ev.target.value)}
          hint={t('community.gallery.captionHint', { n: caption.length, max: CAPTION_MAX })}
        />
        {error && (
          <p role="alert" className="text-[13px] font-medium text-bad" data-testid="gallery-error">
            {error}
          </p>
        )}
      </div>
    </Modal>
  );
}
