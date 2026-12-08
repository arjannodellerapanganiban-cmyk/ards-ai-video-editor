import { describe, expect, it } from 'vitest';
import { assertCan, assertSameBusiness, AuthorizationError, can, TenantIsolationError, type Actor } from './permissions';
import { hashSecret, validatePin, verifySecret } from './password';

const owner: Actor = { userId: 'u1', businessId: 'b1', role: 'owner' };
const cashier: Actor = { userId: 'u2', businessId: 'b1', role: 'cashier' };

describe('permissions', () => {
  it('lets cashiers sell but not edit prices, manage users or see profit', () => {
    expect(can(cashier, 'sales.create')).toBe(true);
    expect(can(cashier, 'products.view')).toBe(true);
    expect(can(cashier, 'products.edit_price')).toBe(false);
    expect(can(cashier, 'users.manage')).toBe(false);
    expect(can(cashier, 'reports.view_profit')).toBe(false);
    expect(() => assertCan(cashier, 'products.edit_price')).toThrow(AuthorizationError);
  });

  it('gives owners every permission', () => {
    expect(can(owner, 'reports.view_profit')).toBe(true);
    expect(can(owner, 'users.manage')).toBe(true);
  });

  it('denies anonymous callers', () => {
    expect(can(null, 'sales.create')).toBe(false);
    expect(() => assertCan(undefined, 'sales.create')).toThrow(AuthorizationError);
  });

  it('blocks access to another business', () => {
    expect(() => assertSameBusiness(owner, { business_id: 'b1' })).not.toThrow();
    expect(() => assertSameBusiness(owner, { business_id: 'b2' })).toThrow(TenantIsolationError);
  });
});

describe('PIN hashing', () => {
  it('verifies the right PIN and rejects a wrong one', async () => {
    const hash = await hashSecret('482913', 1000);
    expect(hash).not.toContain('482913');
    expect(await verifySecret('482913', hash)).toBe(true);
    expect(await verifySecret('482914', hash)).toBe(false);
  });

  it('salts every hash', async () => {
    expect(await hashSecret('482913', 1000)).not.toBe(await hashSecret('482913', 1000));
  });

  it('rejects malformed stored hashes', async () => {
    expect(await verifySecret('482913', 'garbage')).toBe(false);
  });

  it('validates PIN format', () => {
    expect(validatePin('482913')).toBeNull();
    expect(validatePin('1234')).not.toBeNull();
    expect(validatePin('12ab56')).not.toBeNull();
  });
});
