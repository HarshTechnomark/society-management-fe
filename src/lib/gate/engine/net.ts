/**
 * Every server call of the engine, through the gate fetch wrapper (`../api.ts`): credentials `include` (device
 * cookie), CSRF, `X-App-Version`, 20-second timeout, one silent refresh, the clock sample of every response
 * (BR-27-43) and the connectivity tracker (BR-27-34). The upload `PUT` goes to the storage URL with plain `fetch`.
 */
import { ApiError } from '@/lib/apiClient';
import type {
  BatchEnvelope,
  BatchResult,
  BootstrapResult,
  ConsoleConfig,
  EntryDto,
  GuardTile,
  HeartbeatBody,
  HeartbeatResult,
} from '@/types/gate';
import { mapInside } from '@/services/staffInsideMapper';
import { gateFetch, gateUrl } from '../api';
import type { StaffInsideRow } from './pure';

/** `GET /gate/vehicles/cache` item (module 19 8.23). */
export interface VehicleCacheItem {
  regNo: string | null;
  vehicleClass: string;
  make: string | null;
  colour: string | null;
  unitLabel: string;
  slots: string[];
  ownerFirstName: string | null;
  status: string;
  deleted?: boolean;
}
export interface VehicleCacheFeed {
  full: boolean;
  serverTime: string;
  items: VehicleCacheItem[];
}

/** `POST /files/upload-url` answer (module 01 8.3). */
export interface UploadTicket {
  fileId: number;
  uploadUrl: string;
  method?: string;
  headers?: Record<string, string>;
  expiresAt?: string;
}

export interface EngineNet {
  /** An online route (direct send, lane B, priority lane). */
  route(path: string, body: unknown, idempotencyKey?: string, background?: boolean): Promise<unknown>;
  batch(envelope: BatchEnvelope): Promise<BatchResult>;
  bootstrap(since?: string): Promise<BootstrapResult>;
  config(): Promise<ConsoleConfig>;
  heartbeat(body: HeartbeatBody): Promise<HeartbeatResult>;
  guards(): Promise<GuardTile[]>;
  vehicles(since?: string): Promise<VehicleCacheFeed>;
  entry(id: number): Promise<EntryDto>;
  /** `GET /gate/staff/inside` flattened (5.9 `ALREADY_INSIDE` handler). Optional for test servers. */
  staffInside?(): Promise<StaffInsideRow[]>;
  uploadUrl(
    body: { purpose: string; fileName: string; mimeType: string; sizeBytes: number },
    key: string,
  ): Promise<UploadTicket>;
  put(ticket: UploadTicket, bytes: ArrayBuffer, mime: string): Promise<void>;
  complete(fileId: number): Promise<unknown>;
  /**
   * THE upload of one media file → `fileId`. First the module 01 spec flow `uploadUrl` → `put` → `complete`; when the
   * backend has no `/files/upload-url` route (404 / 405: module 01 files are not built yet) it falls back, for the
   * rest of this tab's life, to the backend's development upload `POST /dev/files` (raw body, society and guard from
   * the engine session). That route exists whenever the backend is not in production. Swap the body here when the
   * files service lands.
   */
  upload(meta: UploadMeta, bytes: ArrayBuffer, key: string): Promise<number>;
}

export interface UploadMeta {
  purpose: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  /** For the development upload fallback: the society and the guard (engine session). */
  societyId?: number | null;
  ownerUserId?: number | null;
}

/** The spec upload route is missing on this backend: use the development upload. */
const noFilesRoute = (e: unknown) => e instanceof ApiError && (e.status === 404 || e.status === 405);

const bg = { activity: false } as const;

/** The real calls. `rawFetch` is the `fetch` used for the storage `PUT` (tests pass their fake). */
export function gateNet(rawFetch: () => typeof fetch = () => globalThis.fetch): EngineNet {
  const data = async <T>(p: Promise<{ data: T }>) => (await p).data;
  const api: EngineNet = {
    route: (path, body, idempotencyKey, background = false) =>
      data(
        gateFetch<unknown>(path, {
          method: 'POST',
          body,
          idempotencyKey,
          ...(background ? bg : {}),
        }),
      ),
    batch: envelope =>
      data(
        gateFetch<BatchResult>('/gate/sync/batch', {
          method: 'POST',
          body: envelope,
          ...bg,
          serverTimeOf: d => (d as BatchResult | undefined)?.serverTime,
        }),
      ),
    bootstrap: since => data(gateFetch<BootstrapResult>('/gate/bootstrap', { query: { since }, ...bg })),
    config: () =>
      data(
        gateFetch<ConsoleConfig>('/gate/console/config', {
          ...bg,
          serverTimeOf: d => (d as ConsoleConfig | undefined)?.serverTime,
        }),
      ),
    heartbeat: body =>
      data(
        gateFetch<HeartbeatResult>('/gate/devices/heartbeat', {
          method: 'POST',
          body,
          ...bg,
          serverTimeOf: d => (d as HeartbeatResult | undefined)?.serverTime,
        }),
      ),
    guards: () => data(gateFetch<GuardTile[]>('/gate/shift/guards', bg)),
    vehicles: since =>
      data(
        gateFetch<VehicleCacheFeed>('/gate/vehicles/cache', {
          query: { since },
          ...bg,
          serverTimeOf: d => (d as VehicleCacheFeed | undefined)?.serverTime,
        }),
      ),
    entry: id => data(gateFetch<EntryDto>(`/gate/visitors/entries/${id}`, bg)),
    staffInside: async () => {
      const inside = mapInside(await data(gateFetch<unknown>('/gate/staff/inside', bg)));
      return [...inside.staff, ...inside.help].map(p => ({
        personType: p.personType,
        personId: p.personId,
        inAt: p.inAt,
      }));
    },
    uploadUrl: (body, key) =>
      data(
        gateFetch<UploadTicket>('/files/upload-url', { method: 'POST', body, idempotencyKey: key, ...bg }),
      ),
    async put(ticket, bytes, mime) {
      let res: Response;
      try {
        res = await rawFetch()(ticket.uploadUrl, {
          method: ticket.method ?? 'PUT',
          headers: ticket.headers ?? { 'Content-Type': mime },
          body: bytes,
        });
      } catch {
        throw new ApiError(0, 'NETWORK_ERROR', 'Cannot reach the storage.');
      }
      if (!res.ok) throw new ApiError(res.status, 'UPLOAD_FAILED', 'Upload failed');
    },
    complete: fileId =>
      data(gateFetch<unknown>(`/files/${fileId}/complete`, { method: 'POST', body: {}, ...bg })),
    async upload(meta, bytes, key) {
      if (!filesRouteMissing) {
        try {
          const { purpose, fileName, mimeType, sizeBytes } = meta;
          const ticket = await api.uploadUrl({ purpose, fileName, mimeType, sizeBytes }, key);
          await api.put(ticket, bytes, meta.mimeType);
          await api.complete(ticket.fileId);
          return ticket.fileId;
        } catch (e) {
          if (!noFilesRoute(e)) throw e;
          filesRouteMissing = true;
        }
      }
      return devUpload(meta, bytes);
    },
  };

  let filesRouteMissing = false;

  /** `POST /dev/files?societyId=&ownerUserId=&name=&purpose=` with the raw bytes → `{ fileId }` (see `lib/devFileUploader.ts`). */
  async function devUpload(meta: UploadMeta, bytes: ArrayBuffer): Promise<number> {
    // no session yet: wait like a network failure
    if (!meta.societyId || !meta.ownerUserId)
      throw new ApiError(0, 'NETWORK_ERROR', 'No guard is signed in to upload the photo.');
    const url = gateUrl('/dev/files', {
      societyId: meta.societyId,
      ownerUserId: meta.ownerUserId,
      name: meta.fileName,
      purpose: meta.purpose,
    });
    let res: Response;
    try {
      res = await rawFetch()(url, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': meta.mimeType || 'application/octet-stream' },
        body: bytes,
      });
    } catch {
      throw new ApiError(0, 'NETWORK_ERROR', 'Cannot reach the server.');
    }
    const body = (await res.json().catch(() => null)) as {
      code?: string;
      data?: { fileId?: unknown };
    } | null;
    const fileId = body?.data?.fileId;
    if (!res.ok) throw new ApiError(res.status, body?.code ?? 'UPLOAD_FAILED', 'Upload failed');
    if (typeof fileId !== 'number') throw new ApiError(502, 'UPLOAD_FAILED', 'Upload failed');
    return fileId;
  }
  return api;
}
