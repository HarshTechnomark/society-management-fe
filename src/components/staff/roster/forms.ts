/** FE-C form helpers: run a write and turn its error into the section 12 text plus field errors. */
import { fieldErrorsOf, staffError } from '../format';

/**
 * For `FormDialog.onSubmit`: runs `fn`; on success returns `{ message }`, on failure `{ error }` with the readable
 * text and hands the field errors (roster rows `shifts.<i>.<field>` reduced to `<field>`) to `onFields`.
 */
export async function attempt(
  fn: () => Promise<unknown>,
  message: string,
  onFields?: (f: Record<string, string>) => void,
): Promise<{ error?: string; message?: string }> {
  try {
    await fn();
    return { message };
  } catch (e) {
    const fields = Object.fromEntries(
      Object.entries(fieldErrorsOf(e)).map(([k, v]) => [k.replace(/^shifts\.\d+\./, ''), v]),
    );
    onFields?.(fields);
    return { error: staffError(e) };
  }
}

/** Reason / note length check (5–max), as the API asks. */
export const reasonProblem = (v: string, min = 5, max = 200) =>
  v.trim().length < min
    ? `Enter at least ${min} characters.`
    : v.trim().length > max
      ? `Use at most ${max} characters.`
      : null;
