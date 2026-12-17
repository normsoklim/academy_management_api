import 'dotenv/config';

import AppDataSource from '../data-source.js';
import { seedPermissions } from './permissions.seed.js';
import { seedRolePermissions } from './role-permissions.seed.js';
import { seedRolePermissionScopes } from './role-permission-scopes.seed.js';
import { seedRoles } from './roles.seed.js';

async function runSeeds(): Promise<void> {
  try {
    await AppDataSource.initialize();

    console.log('Starting database seeding...');

    await AppDataSource.transaction(async (manager) => {
      await seedRoles(manager);
      await seedPermissions(manager);
      await seedRolePermissions(manager);
      await seedRolePermissionScopes(manager);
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
