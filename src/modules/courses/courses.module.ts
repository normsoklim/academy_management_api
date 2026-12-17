import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { Course } from './entities/course.entity.js';
import { CourseCategory } from './entities/course-category.entity.js';
import { UserRole } from '../roles/entities/user-role.entity.js';

import { CoursesController } from './courses.controller.js';
import { CourseCategoriesController } from './course-categories.controller.js';

import { CoursesService } from './courses.service.js';
import { CourseCategoriesService } from './course-categories.service.js';

import { AuditLogsModule } from '../audit-logs/audit-logs.module.js';
import { PermissionsModule } from '../permissions/permissions.module.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([Course, CourseCategory, UserRole]),
    AuditLogsModule,
    PermissionsModule,
  ],
  controllers: [CoursesController, CourseCategoriesController],
  providers: [CoursesService, CourseCategoriesService],
  exports: [CoursesService, CourseCategoriesService],
})
export class CoursesModule {}
