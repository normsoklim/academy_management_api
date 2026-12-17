import type { EntityManager } from 'typeorm';

import { Role } from '../../modules/roles/entities/role.entity.js';

const roles = [
  {
    name: 'Super Admin',
    code: 'SUPER_ADMIN',
    description: 'Full system administration access',
  },
  {
    name: 'Admin',
    code: 'ADMIN',
    description: 'General academy management',
  },
  {
    name: 'Academic Manager',
    code: 'ACADEMIC_MANAGER',
    description: 'Manages academic operations',
  },
  {
    name: 'Trainer',
    code: 'TRAINER',
    description: 'Manages assigned classes and attendance',
  },
  {
    name: 'Accountant',
    code: 'ACCOUNTANT',
    description: 'Manages financial operations',
  },
  {
    name: 'Student',
    code: 'STUDENT',
    description: 'Accesses student learning services',
  },
];

export async function seedRoles(manager: EntityManager): Promise<void> {
  const repository = manager.getRepository(Role);

  for (const item of roles) {
    const existing = await repository.findOne({
      where: { code: item.code },
    });

    if (!existing) {
      await repository.save(
        repository.create({
          ...item,
          isSystem: true,
          isActive: true,
        }),
      );
    }
  }

  console.log('Roles seeded successfully');
}
