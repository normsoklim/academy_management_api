import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';

import { MicrosoftStrategy } from './microsoft.strategy.js';

describe('MicrosoftStrategy', () => {
  let strategy: MicrosoftStrategy;

  const configService = {
    get: (key: string) =>
      ({
        MICROSOFT_CLIENT_ID: 'client-id',
        MICROSOFT_CLIENT_SECRET: 'client-secret',
        MICROSOFT_CALLBACK_URL: 'http://localhost:4000/auth/microsoft/callback',
        MICROSOFT_TENANT_ID: 'tenant-id',
      })[key],
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        MicrosoftStrategy,
        { provide: ConfigService, useValue: configService },
      ],
    }).compile();

    strategy = module.get<MicrosoftStrategy>(MicrosoftStrategy);
  });

  it('normalizes a Microsoft Graph profile into the internal shape', async () => {
    const result = await strategy.validate('access-token', 'refresh-token', {
      id: 'microsoft-sub-123',
      displayName: 'Sok Lim',
      name: { givenName: 'Sok', familyName: 'Lim' },
      emails: [{ value: 'sok@tenant.example.com' }],
      userPrincipalName: 'sok@tenant.onmicrosoft.com',
    });

    expect(result).toEqual({
      microsoftId: 'microsoft-sub-123',
      email: 'sok@tenant.example.com',
      emailVerified: true,
      firstName: 'Sok',
      lastName: 'Lim',
    });
  });

  it('falls back to the UPN when Graph omits mail', async () => {
    const result = await strategy.validate('access-token', 'refresh-token', {
      id: 'microsoft-sub-456',
      displayName: 'Sok Lim',
      userPrincipalName: 'sok@tenant.onmicrosoft.com',
    });

    expect(result.email).toBe('sok@tenant.onmicrosoft.com');
  });

  it('falls back to splitting the display name', async () => {
    const result = await strategy.validate('access-token', 'refresh-token', {
      id: 'microsoft-sub-789',
      displayName: 'Sok Lim',
      emails: [{ value: 'sok2@tenant.example.com' }],
    });

    expect(result.firstName).toBe('Sok');
    expect(result.lastName).toBe('Lim');
  });

  it('rejects a profile without an email', async () => {
    await expect(
      strategy.validate('access-token', 'refresh-token', {
        id: 'microsoft-sub-000',
        displayName: 'No Email',
        emails: [],
      }),
    ).rejects.toThrow();
  });
});
