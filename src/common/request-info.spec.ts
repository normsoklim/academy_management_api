import type { Request } from 'express';

import { getRequestInfo } from './request-info.js';

describe('getRequestInfo', () => {
  it('extracts the client IP, user agent, and request id', () => {
    const request = {
      ip: '127.0.0.1',
      headers: {
        'user-agent': 'vitest-agent',
        'x-request-id': 'request-123',
      },
    } as unknown as Request;

    expect(getRequestInfo(request)).toEqual({
      ipAddress: '127.0.0.1',
      userAgent: 'vitest-agent',
      requestId: 'request-123',
    });
  });

  it('does not trust client-supplied forwarded-for headers over request.ip', () => {
    const request = {
      ip: '127.0.0.1',
      headers: {
        'x-forwarded-for': '203.0.113.99',
        'x-real-ip': '203.0.113.99',
      },
    } as unknown as Request;

    expect(getRequestInfo(request)).toEqual({
      ipAddress: '127.0.0.1',
      userAgent: null,
      requestId: null,
    });
  });

  it('prefers the backend-generated request id over the client header', () => {
    const request = {
      ip: '127.0.0.1',
      requestId: 'generated-request-id',
      headers: {
        'x-request-id': 'client-supplied-id',
      },
    } as unknown as Request & { requestId?: string };

    expect(getRequestInfo(request).requestId).toBe('generated-request-id');
  });

  it('uses the first request id when the header is repeated', () => {
    const request = {
      ip: '127.0.0.1',
      headers: {
        'x-request-id': ['request-1', 'request-2'],
      },
    } as unknown as Request;

    expect(getRequestInfo(request).requestId).toBe('request-1');
  });

  it('returns nulls when metadata is unavailable', () => {
    const request = {
      headers: {},
    } as unknown as Request;

    expect(getRequestInfo(request)).toEqual({
      ipAddress: null,
      userAgent: null,
      requestId: null,
    });
  });
});
