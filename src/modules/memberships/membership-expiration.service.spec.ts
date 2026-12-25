import { Test, TestingModule } from '@nestjs/testing';

import { MembershipExpirationService } from './membership-expiration.service.js';
import { MembershipsService } from './memberships.service.js';

describe('MembershipExpirationService', () => {
  let service: MembershipExpirationService;

  let membershipsService: {
    expireDueMemberships: ReturnType<typeof vi.fn>;
  };
  let logSpy: ReturnType<typeof vi.fn>;
  let errorSpy: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    membershipsService = {
      expireDueMemberships: vi.fn().mockResolvedValue({ expired: 0 }),
    };

    logSpy = vi.fn();
    errorSpy = vi.fn();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        MembershipExpirationService,
        { provide: MembershipsService, useValue: membershipsService },
      ],
    }).compile();

    service = module.get<MembershipExpirationService>(MembershipExpirationService);

    const logger = service as unknown as { logger: { log: unknown; error: unknown } };
    logger.logger.log = logSpy;
    logger.logger.error = errorSpy;
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('expireMemberships', () => {
    it('expires due memberships and logs the count', async () => {
      membershipsService.expireDueMemberships.mockResolvedValue({ expired: 3 });

      await service.expireMemberships();

      expect(membershipsService.expireDueMemberships).toHaveBeenCalled();
      expect(logSpy).toHaveBeenCalledWith('Expired 3 membership(s).');
      expect(errorSpy).not.toHaveBeenCalled();
    });

    it('logs nothing when no memberships expire', async () => {
      membershipsService.expireDueMemberships.mockResolvedValue({ expired: 0 });

      await service.expireMemberships();

      expect(logSpy).not.toHaveBeenCalledWith(
        expect.stringContaining('Expired'),
      );
    });

    it('logs the error when expiration fails', async () => {
      const err = new Error('db down');
      membershipsService.expireDueMemberships.mockRejectedValue(err);

      await service.expireMemberships();

      expect(errorSpy).toHaveBeenCalledWith(
        'Failed to expire memberships.',
        err.stack,
      );
    });
  });
});
