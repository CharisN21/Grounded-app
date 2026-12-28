# Optional cloud sync: design for a future release

Sync is **not implemented** and is **disabled** (`SYNC_ENABLED = false` in `src/lib/sync.ts`). This document describes how to add it safely without changing feature code.

## Principles
1. **Off by default.** The user must turn it on and sign in explicitly in Settings.
2. **End-to-end encrypted.** Entries are encrypted on the device before upload, so the server only stores ciphertext.
3. **Least privilege.** Only the public `anon` key ships in the app. The **service-role key is never used in client code.**
4. **Local-first stays primary.** IndexedDB remains the source of truth, and the app still works fully offline.

## Proposed architecture (Supabase)
- **Auth:** Supabase Auth with email magic link or passkey.
- **Table** `records`:
  ```sql
  create table records (
    id uuid primary key,
    user_id uuid not null references auth.users(id) on delete cascade,
    kind text not null,            -- 'checkIns' | 'learningSessions' | ...
    updated_at timestamptz not null,
    deleted boolean not null default false,
    ciphertext text not null,      -- AES-GCM encrypted JSON of the record
    iv text not null
  );
  alter table records enable row level security;
  create policy "own rows" on records
    for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
  create index on records (user_id, updated_at);
  ```
- **Encryption:** derive an AES-GCM key from a user passphrase with PBKDF2 or Argon2 (WebCrypto `deriveKey`, with a per-user salt stored server-side). The passphrase never leaves the device. If it is lost, the cloud copy cannot be read, so local backups remain important.
- **Sync algorithm:** every record already has a stable `id` and an `updatedAt`. Push records changed since `lastSyncedAt`, pull remote rows changed since then, and merge by id with last-write-wins on `updatedAt`. Deletions become tombstones (`deleted = true`). This is the same merge rule that **Restore → Merge** uses today.
- **Integration point:** implement the `SyncAdapter` interface in `src/lib/sync.ts`, add a settings card to configure it, and trigger sync on app focus and after saves.

## Must-haves before release
- RLS verified with a second test account (no cross-user reads).
- No secrets in the bundle (`grep` in CI, which the e2e suite already does).
- Clear UI copy about what is uploaded (ciphertext only) and how to turn sync off and delete the cloud copy.
