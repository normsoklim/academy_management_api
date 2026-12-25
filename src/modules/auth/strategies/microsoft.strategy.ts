import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import {
  Strategy,
  type MicrosoftStrategyOptions,
} from 'passport-microsoft';

export interface MicrosoftProfile {
  microsoftId: string;
  email: string;
  emailVerified: boolean;
  firstName: string;
  lastName: string;
}

interface MicrosoftUserProfile {
  id: string;
  displayName?: string;
  name?: { givenName?: string; familyName?: string };
  emails?: { value?: string }[];
  userPrincipalName?: string;
}

type MicrosoftOptions = MicrosoftStrategyOptions & {
  addUPNAsEmail?: boolean;
};

@Injectable()
export class MicrosoftStrategy extends PassportStrategy(Strategy, 'microsoft') {
  constructor(configService: ConfigService) {
    const tenant =
      configService.get<string>('MICROSOFT_TENANT_ID')?.trim() || 'common';

    const options: MicrosoftOptions = {
      clientID: configService.get<string>('MICROSOFT_CLIENT_ID')!,
      clientSecret: configService.get<string>('MICROSOFT_CLIENT_SECRET')!,
      callbackURL: configService.get<string>('MICROSOFT_CALLBACK_URL')!,
      tenant,
      scope: ['openid', 'profile', 'email', 'User.Read'],
      // Some work/school accounts have no `mail` value, only a UPN.
      addUPNAsEmail: true,
    };

    super(options);
  }

  async validate(
    accessToken: string,
    refreshToken: string,
    profile: MicrosoftUserProfile,
  ): Promise<MicrosoftProfile> {
    const email =
      profile.emails?.find((entry) => entry.value)?.value ??
      profile.userPrincipalName;

    if (!email) {
      throw new UnauthorizedException('Microsoft account has no email');
    }

    const displayName = profile.displayName ?? '';
    const givenName = profile.name?.givenName ?? '';
    const familyName = profile.name?.familyName ?? '';

    const firstName = givenName || displayName.split(' ')[0] || '';
    const lastName =
      familyName || displayName.split(' ').slice(1).join(' ') || '';

    return {
      microsoftId: profile.id,
      email,
      // Accounts authenticated by the configured Microsoft tenant are trusted.
      emailVerified: true,
      firstName,
      lastName,
    };
  }
}
