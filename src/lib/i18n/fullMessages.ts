/**
 * Every message of the app (all route groups but the guard console). Imported for its side effect by `AppGate`,
 * `components/common/FullMessages` and the test setup. See `./index.ts`.
 */
import en from '../../../messages/en-IN.json';
import { registerMessages } from './index';

registerMessages({
  full: true,
  en,
  loaders: {
    'hi-IN': () => import('../../../messages/hi-IN.json'),
    'mr-IN': () => import('../../../messages/mr-IN.json'),
    'gu-IN': () => import('../../../messages/gu-IN.json'),
  },
});
