import 'dotenv/config';

import AppDataSource from '../data-source.js';
import { seedPermissions } from './permissions.seed.js';
import { seedRolePermissions } from './role-permissions.seed.js';
import { seedRolePermissionScopes } from './role-permission-scopes.seed.js';
import { seedRoles } from './roles.seed.js';
import { seedSettings } from './settings.seed.js';
import { seedEventRolePermissions } from '../../modules/events/authorization/events-permissions.seed.js';
import { seedBakongTestData } from './bakong-test-data.seed.js';
import { seedCourseBatchEnrollmentInvoice } from './course-batch-enrollment-invoice.seed.js';

async function runSeeds(): Promise<void> {
  try {
    await AppDataSource.initialize();

    console.log('Starting database seeding...');

    await AppDataSource.transaction(async (manager) => {
      await seedRoles(manager);
      await seedPermissions(manager);
      await seedRolePermissions(manager);
      await seedEventRolePermissions(manager);
      await seedRolePermissionScopes(manager);
      await seedSettings(manager);
      await seedBakongTestData(manager);
      await seedCourseBatchEnrollmentInvoice(manager);
    });

    console.log('Database seeding completed successfully');
  } catch (error) {
    console.error('Database seeding failed:', error);
    process.exitCode = 1;
  } finally {
    if (AppDataSource.isInitialized) {
      await AppDataSource.destroy();
    }
  }
}

void runSeeds();
