import { useLiveQuery } from 'dexie-react-hooks';
import { db } from './db';
import type { Dataset } from './insights';

export function useDataset(): Dataset | undefined {
  return useLiveQuery(async () => {
    const [checkIns, emotional, pauses, learning, evenings] = await Promise.all([
      db.checkIns.toArray(),
      db.emotionalEntries.toArray(),
      db.pauseSessions.toArray(),
      db.learningSessions.toArray(),
      db.eveningReflections.toArray(),
    ]);
    return { checkIns, emotional: emotional.filter((e) => !e.draft), pauses, learning, evenings };
  }, []);
}
