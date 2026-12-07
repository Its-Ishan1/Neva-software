export type ActionResult = { ok: true; message?: string } | { ok: false; error: string; fieldErrors?: Record<string, string> };
export const fail = (error: string, fieldErrors?: Record<string, string>): ActionResult => ({ ok: false, error, fieldErrors });
export const success = (message?: string): ActionResult => ({ ok: true, message });

/** Never leak internals: only our own trigger messages (SQLSTATE P0001) and well-known constraint classes are shown. */
export function dbError(e: { code?: string; message?: string } | null | undefined): ActionResult {
  const code = e?.code ?? '';
  if (code === 'P0001') return fail(e?.message ?? 'Operation rejected');
  if (code === '42501') return fail('You do not have permission to do that.');
  if (code === '23505') return fail('That value already exists (duplicate).');
  if (code === '23503') return fail('A related record is missing or still in use.');
  if (code === '23514' || code === '23502') return fail('Some values are not allowed. Please review the form.');
  console.error('db error', code); // code only: never log payloads
  return fail('Something went wrong. Please try again.');
}
export const denied = () => fail('You do not have permission to do that.');
