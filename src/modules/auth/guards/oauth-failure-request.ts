/**
 * Request shape used by OAuth callbacks. When an OAuth sign-in fails we store
 * the failure here instead of throwing, so the controller can redirect the
 * browser back to the frontend with a readable message.
 */
export interface OAuthFailureRequest {
  authError?: unknown;
}
