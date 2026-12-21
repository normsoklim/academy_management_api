import { Module } from '@nestjs/common';

import { CoursesModule } from '../courses/courses.module.js';
import { BatchesModule } from '../batches/batches.module.js';

import { PublicController } from './public.controller.js';
import { PublicService } from './public.service.js';

/**
 * Public course catalog API module.
 *
 * This is an API layer: it reuses the existing `CoursesService` and
 * `BatchesService` (and their entities) rather than creating duplicate course
 * or batch entities.
 */
@Module({
  imports: [CoursesModule, BatchesModule],
  controllers: [PublicController],
  providers: [PublicService],
  exports: [PublicService],
})
export class PublicModule {}
