import { PartialType } from '@nestjs/swagger';

import { CreateCourseDto } from './create-course.dto.js';

/**
 * Course update payload.
 *
 * `status` is intentionally not part of this DTO. Publishing and archiving
 * have dedicated endpoints so a normal update cannot bypass the publication
 * rules (for example, publishing an incomplete or archived course).
 */
export class UpdateCourseDto extends PartialType(CreateCourseDto) {}
