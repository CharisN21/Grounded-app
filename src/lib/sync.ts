/**
 * Optional cloud synchronisation: interface only, disabled by default.
 *
 * Grounded is local-first. Nothing in this release sends data anywhere.
 * This file defines the seam a future sync provider plugs into, so adding
 * one later does not require changing feature code. See docs/SYNC.md for
 * the full design (Supabase + Row Level Security + client-side encryption).
 */
import type { DataBundle } from './types';

export interface SyncAdapter {
  readonly id: 'supabase' | string;
  /** Must require explicit sign-in; never a shared or service-role key. */
  signIn(): Promise<void>;
  signOut(): Promise<void>;
  /** Push local changes (records whose updatedAt > lastSyncedAt), already encrypted client-side. */
  push(changes: Partial<DataBundle>, lastSyncedAt: string | null): Promise<void>;
  /** Pull remote changes since lastSyncedAt; caller merges by id using updatedAt (last write wins). */
  pull(lastSyncedAt: string | null): Promise<Partial<DataBundle>>;
}

/** The only adapter shipped today: does nothing and says so. */
export const noSync: SyncAdapter = {
  id: 'none',
  async signIn() {
    throw new Error('Cloud sync is not available in this version. Your data stays on this device.');
  },
  async signOut() {},
  async push() {},
  async pull() {
    return {};
  },
};

export const SYNC_ENABLED = false;
