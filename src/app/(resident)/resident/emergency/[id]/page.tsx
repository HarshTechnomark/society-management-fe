import { EmergencyAlertScreen } from '@/components/communication/resident/EmergencyAlertScreen';

export const metadata = { title: 'Emergency alert' };

/**
 * Spec 11.5 `/emergency/[id]`: the response screen (module 16), also the target of the push click. The screen lists every
 * active alert of the society, so the id (or `active` for old links without one) only names the route.
 */
export default function Page() {
  return <EmergencyAlertScreen />;
}
