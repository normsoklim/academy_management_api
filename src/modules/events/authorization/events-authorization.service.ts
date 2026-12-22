import { Injectable, ForbiddenException, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { Event } from '../entities/event.entity.js';
import { EventRegistration } from '../entities/event-registration.entity.js';
import { User } from '../../../modules/users/entities/user.entity.js';
import { UserRole } from '../../../modules/roles/entities/user-role.entity.js';
import { Role } from '../../../modules/roles/entities/role.entity.js';
import { Permission } from '../../../modules/permissions/entities/permission.entity.js';

interface AuthenticatedUser {
  id: string;
  email: string;
}

@Injectable()
export class EventsAuthorizationService {
  constructor(
    @InjectRepository(UserRole)
    private readonly userRoleRepository: Repository<UserRole>,
    @InjectRepository(Role)
    private readonly roleRepository: Repository<Role>,
    @InjectRepository(Permission)
    private readonly permissionRepository: Repository<Permission>,
  ) {}

  /**
   * Resolves the role codes assigned to a user.
   */
  async getUserRoleCodes(userId: string): Promise<string[]> {
    const rows = await this.userRoleRepository
      .createQueryBuilder('userRole')
      .innerJoin('userRole.role', 'role', 'role.isActive = :active', { active: true })
      .select('role.code', 'code')
      .where('userRole.userId = :userId', { userId })
      .getRawMany<{ code: string }>();

    return rows.map((row) => row.code);
  }

  /**
   * Checks whether a user has a specific role.
   */
  async hasRole(userId: string, roleCode: string): Promise<boolean> {
    const roleCodes = await this.getUserRoleCodes(userId);
    return roleCodes.includes(roleCode);
  }

  /**
   * Checks whether a user is a super admin or admin.
   */
  async isSuperAdminOrAdmin(userId: string): Promise<boolean> {
    return (
      (await this.hasRole(userId, 'SUPER_ADMIN')) ||
      (await this.hasRole(userId, 'ADMIN'))
    );
  }

  /**
   * Checks whether a user can manage an event (create, update, publish, cancel,
   * complete, delete). Academic managers and above can manage any event.
   * Coordinators can manage events they organize.
   */
  async canManageEvent(userId: string, event: Event): Promise<boolean> {
    if (await this.isSuperAdminOrAdmin(userId)) {
      return true;
    }

    if (await this.hasRole(userId, 'ACADEMIC_MANAGER')) {
      return true;
    }

    // Coordinator or organizer can manage events they organize
    if (event.organizerId === userId) {
      return true;
    }

    return false;
  }

  /**
   * Checks whether a user can view an event.
   * Public events are viewable by anyone. All others require authentication
   * and either organizer access or a role that grants viewing.
   */
  async canViewEvent(
    userId: string | null,
    event: Event,
  ): Promise<boolean> {
    // Public events are viewable by anyone
    if (event.visibility === 'PUBLIC') {
      return true;
    }

    if (!userId) {
      return false;
    }

    // Organizer can always view their event
    if (event.organizerId === userId) {
      return true;
    }

    // Admins and academic managers can view all events
    if (await this.isSuperAdminOrAdmin(userId)) {
      return true;
    }

    if (await this.hasRole(userId, 'ACADEMIC_MANAGER')) {
      return true;
    }

    // Coordinators can view events they organize
    if (event.organizerId === userId) {
      return true;
    }

    return false;
  }

  /**
   * Checks whether a user can manage a registration (approve, reject, cancel).
   * Users can manage their own registrations. Event organizers and admins can
   * manage any registration for their event.
   */
  async canManageRegistration(
    userId: string,
    registration: EventRegistration,
  ): Promise<boolean> {
    // User can manage their own registration
    if (registration.userId === userId) {
      return true;
    }

    if (await this.isSuperAdminOrAdmin(userId)) {
      return true;
    }

    if (await this.hasRole(userId, 'ACADEMIC_MANAGER')) {
      return true;
    }

    return false;
  }

  /**
   * Checks whether a user can manage schedules for an event.
   * Only event organizers and admins/academic managers.
   */
  async canManageSchedules(userId: string, event: Event): Promise<boolean> {
    return this.canManageEvent(userId, event);
  }

  /**
   * Checks whether a user can manage invitations for an event.
   * Only event organizers and admins/academic managers.
   */
  async canManageInvitations(userId: string, event: Event): Promise<boolean> {
    return this.canManageEvent(userId, event);
  }

  /**
   * Checks whether a user can manage announcements for an event.
   * Only event organizers and admins/academic managers.
   */
  async canManageAnnouncements(userId: string, event: Event): Promise<boolean> {
    return this.canManageEvent(userId, event);
  }

  /**
   * Checks whether a user can view registration details for an event.
   * Participants can view their own registration. Organizers and admins can
   * view all registrations for their event.
   */
  async canViewRegistration(
    userId: string,
    registration: EventRegistration,
    event: Event,
  ): Promise<boolean> {
    // User can view their own registration
    if (registration.userId === userId) {
      return true;
    }

    if (await this.isSuperAdminOrAdmin(userId)) {
      return true;
    }

    if (await this.hasRole(userId, 'ACADEMIC_MANAGER')) {
      return true;
    }

    // Organizer can view registrations for their event
    if (event.organizerId === userId) {
      return true;
    }

    return false;
  }

  /**
   * Throws ForbiddenException if the user cannot manage the event.
   */
  requireEventManagement(userId: string, event: Event): void {
    // Synchronous check for organizer
    if (event.organizerId === userId) {
      return;
    }

    // Async role checks would need to be awaited; this is a guard for
    // cases where role has already been verified.
    throw new ForbiddenException(
      'You are not authorized to manage this event.',
    );
  }

  /**
   * Throws ForbiddenException if the user cannot manage the registration.
   */
  requireRegistrationManagement(
    userId: string,
    registration: EventRegistration,
  ): void {
    if (registration.userId === userId) {
      return;
    }

    throw new ForbiddenException(
      'You are not authorized to manage this registration.',
    );
  }

  /**
   * Throws ForbiddenException if the user cannot view the registration.
   */
  requireRegistrationView(
    userId: string,
    registration: EventRegistration,
  ): void {
    if (registration.userId === userId) {
      return;
    }

    throw new ForbiddenException(
      'You are not authorized to view this registration.',
    );
  }
}
