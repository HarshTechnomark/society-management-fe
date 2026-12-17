'use client';
/**
 * Registers the step-up dialog with the API client so a `401 REAUTH_REQUIRED` opens it and then retries the request.
 * The dialog itself (`./StepUpDialog`, with the code input and passkey code) is a lazy chunk loaded when it opens,
 * so first screens that never ask for it do not carry it (spec 27 BR-27-64 for the guard console).
 */
import {
  createContext,
  lazy,
  Suspense,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { configureApiClient } from '@/lib/apiClient';

const StepUpDialog = lazy(() => import('./StepUpDialog').then(m => ({ default: m.StepUpDialog })));

interface StepUpCtx {
  /** Opens the dialog and resolves true after a successful confirmation. */
  requestStepUp: () => Promise<boolean>;
}
const Ctx = createContext<StepUpCtx>({ requestStepUp: async () => false });
export const useStepUp = () => useContext(Ctx);

export function StepUpProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const resolver = useRef<((ok: boolean) => void) | null>(null);

  const requestStepUp = useCallback(
    () =>
      new Promise<boolean>(resolve => {
        // A second request while the dialog is open shares the same answer.
        const prev = resolver.current;
        resolver.current = ok => {
          prev?.(ok);
          resolve(ok);
        };
        setOpen(true);
      }),
    [],
  );

  useEffect(() => {
    configureApiClient({ stepUp: requestStepUp });
    return () => configureApiClient({ stepUp: null });
  }, [requestStepUp]);

  const finish = (ok: boolean) => {
    setOpen(false);
    const r = resolver.current;
    resolver.current = null;
    r?.(ok);
  };

  return (
    <Ctx.Provider value={{ requestStepUp }}>
      {children}
      {open && (
        <Suspense fallback={null}>
          <StepUpDialog open onSuccess={() => finish(true)} onCancel={() => finish(false)} />
        </Suspense>
      )}
    </Ctx.Provider>
  );
}
