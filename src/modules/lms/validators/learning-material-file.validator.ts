import {
  BadRequestException,
} from '@nestjs/common';

import { ConfigService } from '@nestjs/config';

export function validateLearningMaterialFile(
  file: Express.Multer.File,
  configService: ConfigService,
): void {
  if (!file) {
    throw new BadRequestException(
      'Learning material file is required.',
    );
  }

  const maxSizeMb = Number(
    configService.get('LMS_MAX_FILE_SIZE_MB', 25),
  );

  const maxSizeBytes = maxSizeMb * 1024 * 1024;

  if (file.size > maxSizeBytes) {
    throw new BadRequestException(
      `File size must not exceed ${maxSizeMb} MB.`,
    );
  }

  const allowedTypes = (
    configService.get<string>(
      'LMS_ALLOWED_FILE_TYPES',
      '',
    ) || ''
  )
    .split(',')
    .map((type) => type.trim())
    .filter(Boolean);

  if (!allowedTypes.includes(file.mimetype)) {
    throw new BadRequestException(
      'This file type is not supported.',
    );
  }
}
