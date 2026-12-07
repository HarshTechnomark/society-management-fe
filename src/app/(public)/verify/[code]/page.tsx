import type { Metadata } from 'next';
import { VerifyCertificateScreen } from '@/components/documents/verify/VerifyCertificateScreen';

export const metadata: Metadata = {
  title: 'Verify a certificate',
  robots: { index: false, follow: false, nocache: true },
  referrer: 'no-referrer',
};

/**
 * Spec 11.3 public page `my.societyapp.in/verify/<code>` (the QR target, BR-23-24): no sign-in, works on phones. Any
 * code goes to the API, which answers the same `404 CERTIFICATE_NOT_FOUND` for unknown and malformed codes (D18).
 */
export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  return <VerifyCertificateScreen code={(await params).code} />;
}
