import {
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Request } from 'express';

const GUEST_PURPOSE = 'GUEST_ENROLLMENT';

export interface GuestEnrollmentRequest extends Request {
  guest?: {
    enrollmentId: string;
    sessionId: string;
  };
}

@Injectable()
export class GuestEnrollmentGuard {
  constructor(
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<GuestEnrollmentRequest>();
    const token = this.extractToken(request);

    if (!token) {
      throw new UnauthorizedException('Missing guest access token.');
    }

    let payload: {
      sub?: string;
      enrollmentId?: string;
      purpose?: string;
      type?: string;
      jti?: string;
    };

    try {
      payload = await this.jwtService.verifyAsync(token, {
        secret: this.configService.get<string>('JWT_ACCESS_SECRET'),
      });
    } catch {
      throw new UnauthorizedException('Invalid or expired guest access token.');
    }

    if (
      payload.type !== 'guest' ||
      payload.purpose !== GUEST_PURPOSE ||
      !payload.enrollmentId
    ) {
      throw new UnauthorizedException(
        'Invalid guest access token.',
      );
    }

    request.guest = {
      enrollmentId: payload.enrollmentId ?? '',
      sessionId: payload.sub ?? '',
    };

    return true;
  }

  private extractToken(request: GuestEnrollmentRequest): string | undefined {
    const authHeader = request.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return undefined;
    }

    return authHeader.slice(7);
  }
}
