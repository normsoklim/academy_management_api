import type { Request } from 'express';

export interface AuditRequestInfo {
  ipAddress?: string | null;
  userAgent?: string | null;
  requestId?: string | null;
}

/**
 * Extracts request metadata that is safe to persist in audit logs.
 *
 * `request.ip` only honors forwarded headers when Express is explicitly
 * configured with a trusted proxy, so client-supplied X-Forwarded-For values
 * are not trusted by default.
 */
export function getRequestInfo(
  request: Request & { requestId?: string },
): AuditRequestInfo {
  const requestIdHeader = request.headers['x-request-id'];
  const userAgentHeader = request.headers['user-agent'];

  return {
    ipAddress: request.ip ?? null,
    userAgent: userAgentHeader ?? null,
    // Prefer the backend-generated request ID set by RequestIdMiddleware so
    // audit records correlate with the response header and application logs.
    requestId:
      request.requestId ??
      (Array.isArray(requestIdHeader)
        ? (requestIdHeader[0] ?? null)
        : (requestIdHeader ?? null)),
  };
}
