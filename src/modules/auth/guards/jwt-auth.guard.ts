import {
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthGuard } from '@nestjs/passport';

import { IS_PUBLIC_KEY } from '../../../common/decorators/public.decorator.js';
import { ALLOW_PASSWORD_CHANGE_REQUIRED_KEY } from '../decorators/allow-password-change-required.decorator.js';

interface AuthenticatedRequest {
  user?: {
    mustChangePassword?: boolean;
  };
}

/**
 * JWT authentication guard that recognizes the `@Public()` decorator.
 *
 * Routes marked with `@Public()` bypass JWT authentication entirely. All other
 * routes require a valid JWT token. This guard does not bypass any other
 * security controls (e.g. `PermissionsGuard` still runs on protected routes).
 *
 * When a user still has a temporary password, every protected route is blocked
 * with 403 except routes explicitly marked with
 * `@AllowPasswordChangeRequired()` (such as changing the password itself).
 */
@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  constructor(private readonly reflector: Reflector) {
    super();
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(
      IS_PUBLIC_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (isPublic) {
      return true;
    }

    const canActivate = await super.canActivate(context);

    if (!canActivate) {
      throw new UnauthorizedException(
        'Missing or invalid authentication token.',
      );
    }

    const allowPasswordChangeRequired =
      this.reflector.getAllAndOverride<boolean>(
        ALLOW_PASSWORD_CHANGE_REQUIRED_KEY,
        [context.getHandler(), context.getClass()],
      );

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();

    if (
      request.user?.mustChangePassword &&
      !allowPasswordChangeRequired
    ) {
      throw new ForbiddenException(
        'You must change your password before accessing this resource.',
      );
    }

    return true;
  }
}
