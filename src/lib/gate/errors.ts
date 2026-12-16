/** Client-side errors of the engine contract (`engine.types.ts`). */

/** Thrown by `recordEvent` when nothing could be stored (BR-27-21, BR-27-32). SOS never throws it. */
export class LocalStorageFullError extends Error {
  readonly code = 'LOCAL_STORAGE_FULL';
  constructor() {
    super('Storage full. Connect to the internet to sync.');
    this.name = 'LocalStorageFullError';
  }
}

/** Thrown by `sendDirect` when the server cannot be reached (BR-27-25 "No internet. Call the flat."). */
export class GateOfflineError extends Error {
  readonly code = 'OFFLINE';
  constructor() {
    super('No internet.');
    this.name = 'GateOfflineError';
  }
}

/**
 * Thrown by `sendDirect` when the visitor photo was refused for good (a 4xx other than 408 / 429, for example no
 * upload route on a production backend). Never shown as "entry not found": the screen says the photo could not be
 * sent. A retryable upload failure (network, 5xx) throws `GateOfflineError` instead.
 */
export class GatePhotoUploadError extends Error {
  readonly code = 'PHOTO_UPLOAD_FAILED';
  constructor(readonly status: number) {
    super('The photo could not be sent.');
    this.name = 'GatePhotoUploadError';
  }
}
