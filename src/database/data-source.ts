import 'dotenv/config';
import { DataSource } from 'typeorm';

import { User } from '../modules/users/entities/user.entity.js';
import { Trainer } from '../modules/trainers/entities/trainer.entity.js';
import { Student } from '../modules/students/entities/student.entity.js';
import { Role } from '../modules/roles/entities/role.entity.js';
import { UserRole } from '../modules/roles/entities/user-role.entity.js';
import { Permission } from '../modules/permissions/entities/permission.entity.js';
import { RolePermission } from '../modules/permissions/entities/role-permission.entity.js';
import { AuditLog } from '../modules/audit-logs/entities/audit-log.entity.js';
import { Course } from '../modules/courses/entities/course.entity.js';
import { CourseCategory } from '../modules/courses/entities/course-category.entity.js';
import { Batch } from '../modules/batches/entities/batch.entity.js';
import { BatchTrainer } from '../modules/batches/entities/batch-trainer.entity.js';
import { BatchSchedule } from '../modules/batches/entities/batch-schedule.entity.js';
import { BatchStatusHistory } from '../modules/batches/entities/batch-status-history.entity.js';

export default new DataSource({
  type: 'postgres',

  host: process.env.DATABASE_HOST,
  port: Number(process.env.DATABASE_PORT ?? 5432),
  username: process.env.DATABASE_USERNAME,
  password: process.env.DATABASE_PASSWORD,
  database: process.env.DATABASE_NAME,

  ssl:
    process.env.DATABASE_SSL === 'true'
      ? { rejectUnauthorized: true }
      : false,

  // Explicit entity list instead of a directory glob. The glob is loaded by
  // TypeORM's directory scanner, which imports the entity files eagerly and
  // trips over the circular Course <-> CourseCategory import under ts-node ESM
  // ("Cannot access 'CourseCategory' before initialization"). Explicit imports
  // let the circular lazy relations resolve before metadata is built.
  entities: [
    User,
    Trainer,
    Student,
    Role,
    UserRole,
    Permission,
    RolePermission,
    AuditLog,
    Course,
    CourseCategory,
    Batch,
    BatchTrainer,
    BatchSchedule,
    BatchStatusHistory,
  ],
  migrations: ['src/database/migrations/*{.ts,.js}'],

  synchronize: false,
  migrationsRun: false,
  logging: process.env.NODE_ENV === 'development',
});
