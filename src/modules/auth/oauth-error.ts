/**
 * Maps a Passport/OAuth failure to a short, user-facing reason.
 *
 * Passport reports some failures as `{ code }` (e.g. `invalid_grant` from the
 * token exchange) and others as `{ message }` (e.g. `access_denied` when the
 * user cancels consent), so both fields are checked.
 */
export function describeOAuthError(error: unknown): string {
  const fields =
    typeof error === 'object' && error !== null
      ? (error as { code?: unknown; message?: unknown })
      : {};
  const code = String(fields.code ?? '');
  const message = String(fields.message ?? '');

  if (code === 'access_denied' || message === 'access_denied') {
    return 'Google sign-in was cancelled.';
  }

  if (
    code === 'invalid_grant' ||
    code === 'invalid_request' ||
    message === 'invalid_grant'
  ) {
    return 'The Google sign-in link expired. Please try again.';
  }

  return 'Google sign-in failed. Please try again.';
}
