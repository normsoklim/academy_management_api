import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';

import { GoogleStrategy } from './google.strategy.js';

describe('GoogleStrategy', () => {
  let strategy: GoogleStrategy;

  const configService = {
    get: (key: string) =>
      ({
        GOOGLE_CLIENT_ID: 'client-id',
        GOOGLE_CLIENT_SECRET: 'client-secret',
        GOOGLE_CALLBACK_URL: 'http://localhost:4000/callback',
      })[key],
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        GoogleStrategy,
        { provide: ConfigService, useValue: configService },
      ],
    }).compile();

    strategy = module.get<GoogleStrategy>(GoogleStrategy);
  });

  it('normalizes a Google profile into the internal shape', async () => {
    const result = await strategy.validate(
      'access-token',
      'refresh-token',
      {
        id: 'google-sub-123',
        displayName: 'Sok Lim',
        name: { givenName: 'Sok', familyName: 'Lim' },
        emails: [{ value: 'sok@gmail.com', verified: true }],
      },
    );

    expect(result).toEqual({
      googleId: 'google-sub-123',
      email: 'sok@gmail.com',
      emailVerified: true,
      firstName: 'Sok',
      lastName: 'Lim',
    });
  });

  it('falls back to splitting the display name', async () => {
    const result = await strategy.validate(
      'access-token',
      'refresh-token',
      {
        id: 'google-sub-456',
        displayName: 'Sok Lim',
        emails: [{ value: 'sok2@gmail.com', verified: true }],
      },
    );

    expect(result.firstName).toBe('Sok');
    expect(result.lastName).toBe('Lim');
  });

  it('rejects a profile without an email', async () => {
    await expect(
      strategy.validate('access-token', 'refresh-token', {
        id: 'google-sub-789',
        displayName: 'No Email',
        emails: [],
      }),
    ).rejects.toThrow();
  });
});
