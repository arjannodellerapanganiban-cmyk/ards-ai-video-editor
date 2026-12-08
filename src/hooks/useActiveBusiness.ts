import { useLiveQuery } from 'dexie-react-hooks';
import { getActiveBusiness } from '../services/businessSetup';
import type { Business } from '../db/types';
import { useDatabase } from './DatabaseProvider';

/** undefined while loading, null before store setup, else the business. */
export function useActiveBusiness(): Business | null | undefined {
  const { db } = useDatabase();
  return useLiveQuery(async () => (await getActiveBusiness(db)) ?? null, [db]);
}
