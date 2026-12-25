import { ExecutionContext, Injectable } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';

import type { OAuthFailureRequest } from './oauth-failure-request.js';

export type { OAuthFailureRequest };

/**
 * Like `AuthGuard('google')`, but never throws on failure.
 *
 * The default guard turns any OAuth problem (expired code, denied consent,
 * malformed grant) into a raw 500/401 JSON response, which leaves the user
 * staring at an error page. This guard records the failure on the request and
 * lets the controller decide how to respond.
 */
@Injectable()
export class GoogleAuthGuard extends AuthGuard('google') {
  handleRequest<TUser = unknown>(
    err: unknown,
    user: TUser | false,
    info: unknown,
    context: ExecutionContext,
  ): TUser | false {
    if (err || !user) {
      const request = context.switchToHttp().getRequest<OAuthFailureRequest>();
      request.authError = err ?? info;
      return false;
    }

    return user;
  }
}
