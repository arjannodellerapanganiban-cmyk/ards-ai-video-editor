import type { PosDatabase } from '../db/db';
import type { Business, Setting, User } from '../db/types';
import { hashSecret, validatePin } from '../auth/password';
import { cleanText, requireLength, ValidationError, type FieldErrors } from '../lib/validation';
import { nowIso } from '../lib/id';
import { newRecordMeta } from './records';

export const ACTIVE_BUSINESS_KEY = 'active_business_id';

export interface BusinessSetupInput {
  storeName: string;
  ownerName: string;
  ownerUsername: string;
  ownerPin: string;
}

type SetupField = keyof BusinessSetupInput;

export const DEFAULT_SETTINGS: Readonly<Record<string, unknown>> = {
  receipt_footer: 'Salamat po! Balik po kayo.',
  default_low_stock_threshold: 5,
  allow_negative_stock: false,
};

export function validateBusinessSetup(input: BusinessSetupInput): {
  values: BusinessSetupInput;
  errors: FieldErrors<SetupField>;
} {
  const values: BusinessSetupInput = {
    storeName: cleanText(input.storeName),
    ownerName: cleanText(input.ownerName),
    ownerUsername: input.ownerUsername.trim().toLowerCase(),
    ownerPin: input.ownerPin.trim(),
  };
  const errors: FieldErrors<SetupField> = {};
  const storeName = requireLength(values.storeName, 'Store name', 1, 80);
  if (storeName) errors.storeName = storeName;
  const ownerName = requireLength(values.ownerName, 'Owner name', 1, 60);
  if (ownerName) errors.ownerName = ownerName;
  if (!/^[a-z0-9._-]{3,32}$/.test(values.ownerUsername)) {
    errors.ownerUsername = 'Username must be 3–32 letters, numbers, dots, dashes or underscores';
  }
  const pin = validatePin(values.ownerPin);
  if (pin) errors.ownerPin = pin;
  return { values, errors };
}

/**
 * First-run setup: creates the business, its owner account and default
 * settings in one atomic transaction. Refuses if this device already has a
 * business, so it cannot be used to take over an existing store.
 */
export async function setupBusiness(
  database: PosDatabase,
  input: BusinessSetupInput,
  options: { pinIterations?: number } = {},
): Promise<{ business: Business; owner: User }> {
  const { values, errors } = validateBusinessSetup(input);
  if (Object.keys(errors).length > 0) throw new ValidationError(errors);

  // Hash outside the transaction: IndexedDB transactions auto-commit when
  // they wait on non-database promises.
  const pinHash = await hashSecret(values.ownerPin, options.pinIterations);
  const timestamp = nowIso();

  const business: Business = {
    ...newRecordMeta(timestamp),
    name: values.storeName,
    address: null,
    phone: null,
    currency: 'PHP',
    timezone: 'Asia/Manila',
  };
  const owner: User = {
    ...newRecordMeta(timestamp),
    business_id: business.id,
    display_name: values.ownerName,
    username: values.ownerUsername,
    role: 'owner',
    pin_hash: pinHash,
    is_active: true,
    last_login_at: null,
  };
  const settings: Setting[] = Object.entries(DEFAULT_SETTINGS).map(([key, value]) => ({
    ...newRecordMeta(timestamp),
    business_id: business.id,
    key,
    value,
  }));

  await database.transaction('rw', [database.businesses, database.users, database.settings, database.device_meta], async () => {
    const existing = await database.device_meta.get(ACTIVE_BUSINESS_KEY);
    if (existing) {
      throw new Error('A store is already set up on this device');
    }
    await database.businesses.add(business);
    await database.users.add(owner);
    await database.settings.bulkAdd(settings);
    await database.device_meta.put({ key: ACTIVE_BUSINESS_KEY, value: business.id });
  });

  return { business, owner };
}

/** The business this device is set up for, or undefined before setup. */
export async function getActiveBusiness(database: PosDatabase): Promise<Business | undefined> {
  const meta = await database.device_meta.get(ACTIVE_BUSINESS_KEY);
  if (typeof meta?.value !== 'string') return undefined;
  const business = await database.businesses.get(meta.value);
  return business && business.deleted_at === null ? business : undefined;
}
