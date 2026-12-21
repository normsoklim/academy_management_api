import { Module } from '@nestjs/common';

import { CoursesModule } from '../courses/courses.module.js';
import { BatchesModule } from '../batches/batches.module.js';
import { EnrollmentsModule } from '../enrollments/enrollments.module.js';

import { PublicController } from './public.controller.js';
import { PublicService } from './public.service.js';
import { GuestEnrollmentService } from './services/guest-enrollment.service.js';

/**
 * Public course catalog API module.
 *
 * This is an API layer: it reuses the existing `CoursesService` and
 * `BatchesService` (and their entities) rather than creating duplicate course
 * or batch entities. It also coordinates guest enrollment through the
 * `EnrollmentsModule`.
 */
@Module({
  imports: [CoursesModule, BatchesModule, EnrollmentsModule],
  controllers: [PublicController],
  providers: [PublicService, GuestEnrollmentService],
  exports: [PublicService, GuestEnrollmentService],
})
export class PublicModule {}
