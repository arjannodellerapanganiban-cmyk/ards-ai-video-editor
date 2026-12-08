/**
 * Role-based authorization policy. Services call `assertCan` before reading
 * or writing data, so permissions are enforced in business logic and not
 * only by hiding buttons in the UI.
 */
export type Role = 'owner' | 'cashier';

export const PERMISSIONS = [
  'dashboard.view',
  'sales.create',
  'sales.view_own',
  'sales.view_all',
  'sales.void',
  'products.view',
  'products.manage',
  'products.edit_price',
  'categories.manage',
  'inventory.manage',
  'reports.view',
  'reports.view_profit',
  'expenses.manage',
  'users.manage',
  'settings.manage',
  'backup.export',
] as const;

export type Permission = (typeof PERMISSIONS)[number];

const CASHIER_PERMISSIONS: readonly Permission[] = ['sales.create', 'sales.view_own', 'products.view'];

export const ROLE_PERMISSIONS: Readonly<Record<Role, ReadonlySet<Permission>>> = {
  owner: new Set(PERMISSIONS),
  cashier: new Set(CASHIER_PERMISSIONS),
};

/** The authenticated user a service call is made on behalf of. */
export interface Actor {
  userId: string;
  businessId: string;
  role: Role;
}

export class AuthorizationError extends Error {
  constructor(public readonly permission: Permission) {
    super(`You do not have permission to perform this action (${permission})`);
    this.name = 'AuthorizationError';
  }
}

export function can(actor: Pick<Actor, 'role'> | null | undefined, permission: Permission): boolean {
  if (!actor) return false;
  return ROLE_PERMISSIONS[actor.role]?.has(permission) ?? false;
}

export function assertCan(actor: Actor | null | undefined, permission: Permission): asserts actor is Actor {
  if (!can(actor, permission)) {
    throw new AuthorizationError(permission);
  }
}

export class TenantIsolationError extends Error {
  constructor() {
    super('This record belongs to a different business');
    this.name = 'TenantIsolationError';
  }
}

/** Guards against reading or writing another business's records. */
export function assertSameBusiness(actor: Actor, record: { business_id: string }): void {
  if (record.business_id !== actor.businessId) {
    throw new TenantIsolationError();
  }
}
