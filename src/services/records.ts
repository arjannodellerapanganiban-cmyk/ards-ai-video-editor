import { newId, nowIso } from '../lib/id';
import type { SyncMeta } from '../db/types';

/** Sync metadata for a newly created local record. */
export function newRecordMeta(timestamp: string = nowIso()): SyncMeta {
  return {
    id: newId(),
    created_at: timestamp,
    updated_at: timestamp,
    deleted_at: null,
    sync_status: 'pending',
    version: 1,
    synced_at: null,
  };
}

/** Returns the changes to apply when a record is modified locally. */
export function touchChanges(record: Pick<SyncMeta, 'version'>, timestamp: string = nowIso()) {
  return {
    updated_at: timestamp,
    sync_status: 'pending' as const,
    version: record.version + 1,
  };
}

export function isLive<T extends Pick<SyncMeta, 'deleted_at'>>(record: T): boolean {
  return record.deleted_at === null;
}
