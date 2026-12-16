/**
 * Adapter for the module 01 file upload flow (create upload, send the bytes, confirm). Module 01 files are not
 * built yet, so no uploader is registered and the screens say so and let the person go on without a file.
 * When module 01 lands, call `configureFileUploader` once at start-up with the real implementation.
 */
export type FilePurpose =
  | 'TDS_CERTIFICATE'
  | 'PLATFORM_ATTACHMENT'
  | 'IMPORT_FILE'
  | 'SOCIETY_LOGO'
  | 'KYC_DOCUMENT'
  | 'RESIDENT_RECORD'
  | 'USER_PHOTO'
  | 'HANDOVER_EVIDENCE'
  | 'PAYMENT_PROOF'
  | 'EXPENSE_BILL'
  | 'TICKET_ATTACHMENT'
  | 'TICKET_PHOTO'
  | 'NOTICE_ATTACHMENT'
  | 'SECURITY_EVIDENCE'
  | 'AMENITY_PHOTO'
  | 'BOOKING_DAMAGE_PHOTO'
  // module 19: RC / insurance / PUC of a vehicle, parking records
  | 'VEHICLE_DOCUMENT'
  | 'PARKING_RECORD'
  // module 20: police verification and other staff / help documents (PRIVATE)
  | 'STAFF_DOCUMENT'
  // module 21: vendor KYC / contracts / quotations, bill copies, asset photos and manuals, work and meter photos
  | 'VENDOR_DOCUMENT'
  | 'VENDOR_INVOICE'
  | 'ASSET_MEDIA'
  | 'WORK_PHOTO'
  // module 22: agenda attachments, proxy forms, paper nomination forms (PRIVATE)
  | 'GOVERNANCE_DOCUMENT'
  // module 23: library documents, compliance evidence, indemnity bonds, nomination forms (50 MB, any type);
  // violation evidence (photos, PDF, MP4 up to 25 MB)
  | 'DOCUMENT'
  | 'RULE_EVIDENCE'
  // module 26: feed, listing, lost and found and event photos (jpeg / png / webp, 5 MB, EXIF location stripped)
  | 'COMMUNITY_PHOTO'
  // module 27: guard console visitor photos (engine media queue) and evidence
  | 'VISITOR_PHOTO';

export interface FileUploader {
  upload(file: File, purpose: FilePurpose, opts?: UploadOptions): Promise<{ fileId: number }>;
}

/** `societyId`: the society the file belongs to when the person has no active society yet (joining one). */
export interface UploadOptions {
  societyId?: number;
}

let uploader: FileUploader | null = null;

export function configureFileUploader(next: FileUploader | null) {
  uploader = next;
}
export const fileUploadAvailable = () => uploader !== null;

export async function uploadFile(
  file: File,
  purpose: FilePurpose,
  opts?: UploadOptions,
): Promise<{ fileId: number }> {
  if (!uploader) throw new Error('File upload is not available yet.');
  return opts ? uploader.upload(file, purpose, opts) : uploader.upload(file, purpose);
}
