/** Editing the Health tab's own lists (to-dos, habits, body log) from the page, under `npm run dev` only. */

import { useCallback, useState } from 'react';
import { useReload } from './data';

export type HealthList = 'todos' | 'habits' | 'body_log';

/** Sends one change to /api/health-log (vite.config.ts) and reloads that list. */
export function useHealthLog(file: HealthList) {
  const reload = useReload();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const send = useCallback(
    async (change: Record<string, unknown>) => {
      setBusy(true);
      setError(null);
      try {
        const res = await fetch('/api/health-log', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ file, ...change }),
        });
        if (!res.ok) throw new Error((await res.text()) || `HTTP ${res.status}`);
        await reload(file);
        return true;
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
        return false;
      } finally {
        setBusy(false);
      }
    },
    [file, reload],
  );

  return { send, busy, error };
}
