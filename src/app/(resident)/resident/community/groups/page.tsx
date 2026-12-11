import { NotInThisEdition } from '@/components/resident/community/NotInThisEdition';

export const metadata = { title: 'Groups' };

/** Spec 11.9: module 26 (Community) is not built yet, so its tile is hidden and this route explains why. */
export default function Page() {
  return <NotInThisEdition area="groups" />;
}
