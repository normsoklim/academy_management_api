import {
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthGuard } from '@nestjs/passport';

import { IS_PUBLIC_KEY } from '../../../common/decorators/public.decorator.js';

/**
 * JWT authentication guard that recognizes the `@Public()` decorator.
 *
 * Routes marked with `@Public()` bypass JWT authentication entirely. All other
 * routes require a valid JWT token. This guard does not bypass any other
 * security controls (e.g. `PermissionsGuard` still runs on protected routes).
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

    if (canActivate instanceof Promise) {
      return canActivate;
    }

    if (canActivate) {
      return true;
    }

    throw new UnauthorizedException('Missing or invalid authentication token.');
  }
}
