import { Injectable, NotFoundException } from '@nestjs/common';

import { CoursesService } from '../courses/courses.service.js';
import { BatchesService } from '../batches/batches.service.js';

// The courses module's public query DTO, aliased to avoid clashing with the
// public module's own PublicCourseQueryDto. The public service translates the
// public contract into this shape before delegating to the courses service.
import {
  PublicCourseQueryDto as CoursesPublicCourseQueryDto,
} from '../courses/dto/public-course-query.dto.js';

import { PublicCourseQueryDto } from './dto/public-course-query.dto.js';
import { PublicBatchQueryDto } from './dto/public-batch-query.dto.js';

/**
 * Public catalog API layer.
 *
 * This service does not duplicate course or batch entities. It delegates to the
 * existing `CoursesService` and `BatchesService`, which already encapsulate the
 * published-course and publicly-available-batch business logic, and projects
 * the results into a safe public shape that excludes internal/administrative
 * fields.
 */
@Injectable()
export class PublicService {
  constructor(
    private readonly coursesService: CoursesService,
    private readonly batchesService: BatchesService,
  ) {}

  async getCourses(query: PublicCourseQueryDto) {
    const coursesQuery: CoursesPublicCourseQueryDto = {
      search: query.search,
      categoryId: query.categoryId,
      level: query.level,
      learningMode: query.learningMode,
      page: query.page,
      limit: query.limit,
      sortBy: query.sort === 'name' ? 'title' : 'createdAt',
      sortOrder: query.sort === 'name' ? 'ASC' : 'DESC',
    };

    const { data, pagination } = await this.coursesService.findPublic(
      coursesQuery,
    );

    return {
      items: data,
      pagination,
    };
  }

  async getCourseBySlug(slug: string) {
    const course = await this.coursesService.findPublicBySlug(slug);

    // Project a safe public view: exclude administrative fields
    // (createdBy, updatedBy) and never expose internal notes or trainer
    // private information. `title` is exposed as `name` and `learningMode`
    // as `mode` to match the public catalog contract.
    return {
      id: course.id,
      courseCode: course.courseCode,
      name: course.title,
      slug: course.slug,
      shortDescription: course.shortDescription,
      description: course.description,
      level: course.level,
      mode: course.learningMode,
      durationHours: course.durationHours,
      price: course.price,
      currency: course.currency,
      thumbnailUrl: course.thumbnailUrl,
      category: course.category
        ? {
            id: course.category.id,
            name: course.category.name,
            code: course.category.code,
          }
        : null,
      createdAt: course.createdAt,
    };
  }

  async getCourseBatches(
    slug: string,
    query: PublicBatchQueryDto,
  ) {
    return this.batchesService.findPublicByCourseSlug(slug, {
      page: query.page,
      limit: query.limit,
    });
  }
}
