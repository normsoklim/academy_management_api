import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { Strategy } from 'passport-google-oauth20';

export interface GoogleProfile {
  googleId: string;
  email: string;
  emailVerified: boolean;
  firstName: string;
  lastName: string;
}

interface GoogleUserProfile {
  id: string;
  displayName: string;
  name?: { givenName?: string; familyName?: string };
  emails?: { value: string; verified?: boolean }[];
}

@Injectable()
export class GoogleStrategy extends PassportStrategy(Strategy) {
  constructor(configService: ConfigService) {
    super({
      clientID: configService.get<string>('GOOGLE_CLIENT_ID')!,
      clientSecret: configService.get<string>('GOOGLE_CLIENT_SECRET')!,
      callbackURL: configService.get<string>('GOOGLE_CALLBACK_URL')!,
      scope: ['openid', 'email', 'profile'],
    });
  }

  async validate(
    accessToken: string,
    refreshToken: string,
    profile: GoogleUserProfile,
  ): Promise<GoogleProfile> {
    const email = profile.emails?.[0]?.value;

    if (!email) {
      throw new UnauthorizedException('Google account has no email');
    }

    const givenName = profile.name?.givenName ?? '';
    const familyName = profile.name?.familyName ?? '';

    // Fall back to splitting the display name when Google omits the parts.
    const firstName = givenName || profile.displayName.split(' ')[0] || '';
    const lastName =
      familyName || profile.displayName.split(' ').slice(1).join(' ') || '';

    return {
      googleId: profile.id,
      email,
      emailVerified: profile.emails?.[0]?.verified ?? false,
      firstName,
      lastName,
    };
  }
}
