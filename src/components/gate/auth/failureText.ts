/** One sentence for a login / unlock failure (codes are never shown as server text, BR-27-55). */
import type { LoginFailure } from '@/lib/gate/session/login';
import { minutesLeft } from '@/lib/gate/session/login';
import type { t as translate } from '@/lib/i18n';

export function loginFailureText(f: LoginFailure, t: typeof translate, now: number): string {
  switch (f.kind) {
    case 'WRONG_PIN':
      return f.attemptsLeft === null
        ? t('gate.login.wrongPinNoCount')
        : t('gate.login.wrongPin', { count: f.attemptsLeft });
    case 'PIN_LOCKED':
      return t('gate.login.locked', { minutes: minutesLeft(f.lockedUntil, now) });
    case 'NOT_ALLOWED':
      return t('gate.auth.error.notAllowed');
    case 'OFFLINE':
      return t('gate.login.offline');
    case 'OTHER':
      return f.requestId
        ? `${t('gate.login.otherError')} ${t('gate.error.requestId', { id: f.requestId })}`
        : t('gate.login.otherError');
    default:
      return t('gate.login.otherError');
  }
}
