/**
 * The media queue (spec 27 BR-27-54, BR-27-32): photos are resized to an 800 px JPEG (quality 0.7, 0.5 above
 * 200 KB) by a canvas redraw (which also drops EXIF), encrypted into the `media` store, and uploaded BEFORE the
 * outbox item that uses them through `net.upload` (spec: `POST /files/upload-url` with Idempotency-Key = media id →
 * `PUT` → `POST /files/:id/complete`; while the backend has no files route: `POST /dev/files`).
 */
import { aadOf, decryptBytes, encryptBytes, uuid } from '../crypto';
import type { MediaRecord } from '../db';
import { LocalStorageFullError } from '../errors';
import type { Core } from './core';
import { PHOTO_EDGE_PX, PHOTO_SOFT_LIMIT } from './pure';

export type PhotoPurpose = MediaRecord['purpose'];

async function blobBytes(blob: Blob): Promise<ArrayBuffer> {
  if (typeof blob.arrayBuffer === 'function') return blob.arrayBuffer();
  return new Response(blob).arrayBuffer();
}

type AnyCanvas = HTMLCanvasElement | OffscreenCanvas;
function canvasOf(w: number, h: number): AnyCanvas | null {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}
function toJpeg(c: AnyCanvas, quality: number): Promise<Blob | null> {
  if ('convertToBlob' in c) return c.convertToBlob({ type: 'image/jpeg', quality });
  return new Promise(resolve => c.toBlob(resolve, 'image/jpeg', quality));
}

/**
 * Long edge 800 px, JPEG 0.7 (0.5 when the result is above 200 KB). Returns the input unchanged where the browser
 * cannot decode or draw (tests, very old browsers).
 */
export async function resizePhoto(blob: Blob): Promise<Blob> {
  if (typeof createImageBitmap !== 'function') return blob;
  try {
    const bmp = await createImageBitmap(blob);
    const scale = Math.min(1, PHOTO_EDGE_PX / Math.max(bmp.width, bmp.height));
    const w = Math.max(1, Math.round(bmp.width * scale));
    const h = Math.max(1, Math.round(bmp.height * scale));
    const c = canvasOf(w, h);
    const ctx = c?.getContext('2d') as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
    if (!c || !ctx) return blob;
    ctx.drawImage(bmp, 0, 0, w, h);
    bmp.close?.();
    let out = await toJpeg(c, 0.7);
    if (out && out.size > PHOTO_SOFT_LIMIT) out = (await toJpeg(c, 0.5)) ?? out;
    return out ?? blob;
  } catch {
    return blob;
  }
}

/** Files and bytes in the queue (BR-27-32). */
export async function mediaUsage(core: Core) {
  const rows = await core.db.getAll('media');
  const live = rows.filter(r => r.status !== 'DROPPED' && r.status !== 'LINKED');
  return { files: live.length, bytes: live.reduce((n, r) => n + r.sizeBytes, 0) };
}

export async function addPhoto(
  core: Core,
  blob: Blob,
  purpose: PhotoPurpose,
  resize: (b: Blob) => Promise<Blob>,
): Promise<string> {
  const small = await resize(blob);
  const bytes = await blobBytes(small);
  const lim = core.limits();
  const use = await mediaUsage(core);
  if (use.files + 1 > lim.mediaFiles || use.bytes + bytes.byteLength > lim.mediaBytes)
    throw new LocalStorageFullError();
  const id = uuid();
  const key = await core.key();
  const sealed = await encryptBytes(key, bytes, aadOf('media', id));
  try {
    await core.db.put('media', {
      id,
      ownerClientEventId: null,
      purpose,
      mime: small.type || 'image/jpeg',
      sizeBytes: bytes.byteLength,
      status: 'QUEUED',
      fileId: null,
      attempts: 0,
      createdAt: core.wall(),
      sealed,
    });
  } catch {
    throw new LocalStorageFullError();
  }
  core.changed();
  return id;
}

export async function getPhoto(core: Core, id: string): Promise<Blob | null> {
  const row = await core.db.get('media', id);
  const key = await core.keyIfAny();
  if (!row || !key || row.status === 'DROPPED') return null;
  try {
    const buf = await decryptBytes(key, row.sealed, aadOf('media', id));
    return new Blob([buf], { type: row.mime });
  } catch {
    await core.db.delete('media', id);
    return null;
  }
}

const extOf = (mime: string) =>
  mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : mime === 'image/heic' ? 'heic' : 'jpg';

/**
 * Uploads one media row (idempotent: a row already UPLOADED returns its `fileId`). Throws the `ApiError` of the
 * failing step; the row keeps `attempts`.
 */
export async function uploadMedia(core: Core, id: string): Promise<number> {
  const row = await core.db.get('media', id);
  if (!row) throw new Error('media row gone');
  if ((row.status === 'UPLOADED' || row.status === 'LINKED') && row.fileId) return row.fileId;
  const key = await core.key();
  const bytes = await decryptBytes(key, row.sealed, aadOf('media', id));
  await core.db.put('media', { ...row, status: 'UPLOADING', attempts: row.attempts + 1 });
  try {
    const fileId = await core.net.upload(
      {
        purpose: row.purpose,
        fileName: `${id}.${extOf(row.mime)}`,
        mimeType: row.mime,
        sizeBytes: row.sizeBytes,
        societyId: core.uploader()?.societyId ?? null,
        ownerUserId: core.uploader()?.userId ?? null,
      },
      bytes,
      id,
    );
    const cur = (await core.db.get('media', id)) ?? row;
    await core.db.put('media', { ...cur, status: 'UPLOADED', fileId });
    return fileId;
  } catch (e) {
    const cur = await core.db.get('media', id);
    if (cur && cur.status === 'UPLOADING') await core.db.put('media', { ...cur, status: 'QUEUED' });
    throw e;
  }
}

/** Where the file id goes in each payload: incidents carry `fileIds[]`, the rest `photoFileId`. */
export function withFileId(payload: Record<string, unknown>, type: string, fileId: number) {
  if (type === 'INCIDENT_CREATE' || type === 'BUILDING_ISSUE') {
    const ids = Array.isArray(payload.fileIds) ? (payload.fileIds as number[]) : [];
    return ids.includes(fileId) ? payload : { ...payload, fileIds: [...ids, fileId] };
  }
  return { ...payload, photoFileId: fileId };
}
