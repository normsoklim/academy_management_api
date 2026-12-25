/**
 * Maps a Passport/OAuth failure to a short, user-facing reason.
 *
 * Passport reports some failures as `{ code }` (e.g. `invalid_grant` from the
 * token exchange) and others as `{ message }` (e.g. `access_denied` when the
 * user cancels consent), so both fields are checked.
 */
export function describeOAuthError(
  error: unknown,
  provider = 'Google',
): string {
  const fields =
    typeof error === 'object' && error !== null
      ? (error as { code?: unknown; message?: unknown })
      : {};
  const code = String(fields.code ?? '');
  const message = String(fields.message ?? '');

  if (code === 'access_denied' || message === 'access_denied') {
    return `${provider} sign-in was cancelled.`;
  }

  if (
    code === 'invalid_grant' ||
    code === 'invalid_request' ||
    message === 'invalid_grant'
  ) {
    return `The ${provider} sign-in link expired. Please try again.`;
  }

  return `${provider} sign-in failed. Please try again.`;
}
