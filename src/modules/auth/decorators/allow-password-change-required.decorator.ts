import { SetMetadata } from '@nestjs/common';

export const ALLOW_PASSWORD_CHANGE_REQUIRED_KEY =
  'allowPasswordChangeRequired';

/**
 * Allows an authenticated route to be used while the account still has
 * `mustChangePassword` set (for example, the change-password endpoint itself).
 */
export const AllowPasswordChangeRequired = () =>
  SetMetadata(ALLOW_PASSWORD_CHANGE_REQUIRED_KEY, true);
