import {
  BadRequestException,
} from '@nestjs/common';

import { ConfigService } from '@nestjs/config';

export function validateLessonVideoFile(
  file: Express.Multer.File,
  configService: ConfigService,
): void {
  if (!file) {
    throw new BadRequestException('Video file is required.');
  }

  const maxSizeMb = Number(
    configService.get('LMS_MAX_VIDEO_SIZE_MB', 500),
  );

  const maxSizeBytes = maxSizeMb * 1024 * 1024;

  if (file.size > maxSizeBytes) {
    throw new BadRequestException(
      `Video file size must not exceed ${maxSizeMb} MB.`,
    );
  }

  const allowedTypes = (
    configService.get<string>(
      'LMS_ALLOWED_VIDEO_TYPES',
      '',
    ) || ''
  )
    .split(',')
    .map((type) => type.trim())
    .filter(Boolean);

  if (!allowedTypes.includes(file.mimetype)) {
    throw new BadRequestException(
      'This video type is not supported.',
    );
  }
}
