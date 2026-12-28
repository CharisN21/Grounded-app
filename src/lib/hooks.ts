import { useCallback, useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, defaultProfile, ensureProfile, mode, PROFILE_ID } from './db';
import type { UserProfile } from './types';
import { toLocalDate } from './date';

/** Re-renders on a timer so the clock, greeting and "today" stay current. */
export function useNow(intervalMs = 15000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const tick = () => setNow(new Date());
    const id = window.setInterval(tick, intervalMs);
    const onVis = () => document.visibilityState === 'visible' && tick();
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('focus', tick);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('focus', tick);
    };
  }, [intervalMs]);
  return now;
}

export function useToday(): string {
  return toLocalDate(useNow(30000));
}

export function useProfile(): UserProfile {
  const p = useLiveQuery(() => db.profile.get(PROFILE_ID), []);
  useEffect(() => {
    if (p === undefined) void ensureProfile();
  }, [p]);
  if (!p) return defaultProfile();
  const d = defaultProfile();
  return { ...d, ...p, support: { ...d.support, ...p.support } };
}

/** Minimal hash router: #/today, #/learn?tab=history … works on any static host. */
export function parseHash(): { path: string; params: URLSearchParams } {
  const raw = window.location.hash.replace(/^#/, '') || '';
  const [path, query] = raw.split('?');
  return { path: path || '', params: new URLSearchParams(query || '') };
}

export function useHashRoute() {
  const [route, setRoute] = useState(parseHash);
  useEffect(() => {
    const on = () => setRoute(parseHash());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return route;
}

export function navigate(path: string) {
  window.location.hash = path.startsWith('/') ? path : '/' + path;
}

/**
 * Drafts let a half-finished form survive closing the app (ADHD-friendly:
 * "save incomplete entries, return easily"). Stored per mode in localStorage.
 */
const draftKey = (key: string) => `grounded:${mode}:draft:${key}`;

export function readDraft<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(draftKey(key));
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export function writeDraft<T>(key: string, value: T | null) {
  try {
    if (value === null) localStorage.removeItem(draftKey(key));
    else localStorage.setItem(draftKey(key), JSON.stringify(value));
    window.dispatchEvent(new Event('grounded-drafts'));
  } catch {
    /* storage full or blocked – drafts are a convenience only */
  }
}

export function listDrafts(): string[] {
  const prefix = `grounded:${mode}:draft:`;
  const out: string[] = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(prefix)) out.push(k.slice(prefix.length));
    }
  } catch {
    /* ignore */
  }
  return out;
}

export function useDrafts(): string[] {
  const [drafts, setDrafts] = useState(listDrafts);
  useEffect(() => {
    const on = () => setDrafts(listDrafts());
    window.addEventListener('grounded-drafts', on);
    window.addEventListener('storage', on);
    return () => {
      window.removeEventListener('grounded-drafts', on);
      window.removeEventListener('storage', on);
    };
  }, []);
  return drafts;
}

/** State that mirrors itself into a draft on every change. */
export function useDraftState<T>(key: string, initial: () => T) {
  const [value, setValue] = useState<T>(() => readDraft<T>(key) ?? initial());
  const [restored] = useState(() => readDraft<T>(key) !== null);
  const update = useCallback(
    (next: T | ((prev: T) => T)) => {
      setValue((prev) => {
        const v = typeof next === 'function' ? (next as (p: T) => T)(prev) : next;
        writeDraft(key, v);
        return v;
      });
    },
    [key],
  );
  const clear = useCallback(() => writeDraft(key, null), [key]);
  return { value, setValue: update, clear, restored };
}

export function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false);
  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (!mq) return;
    const on = () => setReduced(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return reduced;
}
