import { BadRequestException } from '@nestjs/common';

export function validateTimezone(timezone: string): void {
  try {
    new Intl.DateTimeFormat('en-US', {
      timeZone: timezone,
    });
  } catch {
    throw new BadRequestException(
      `Invalid timezone: ${timezone}`,
    );
  }
}
