/**
 * Loads every file in public/data once and shares it with the components.
 * Components read a source with useSource('pipeline') and get its load state.
 */

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import type { BoardData, SourceId, SourceMeta, SourcesFile } from './types';

/** The state of one data file. */
export type Loaded<T> =
  | { status: 'loading' }
  | { status: 'ok'; data: T }
  | { status: 'missing' }
  | { status: 'error'; message: string };

export const SOURCE_IDS = [
  'pipeline',
  'it_roles',
  'openings',
  'quotes',
  'holdings',
  'recruiting_inbox',
  'application_confirmations',
  'applied',
  'skill_themes',
  'resume_match',
  'history',
  'georgia_jobs',
  'federal_jobs',
  'pipeline_overrides',
  'pipeline_done',
  'pipeline_local',
  'dismissed_roles',
  'health_days',
  'workouts',
  'todos',
  'habits',
  'body_log',
] as const satisfies readonly SourceId[];

type Sources = { [K in SourceId]: Loaded<BoardData[K]> };

interface BoardState {
  sources: Sources;
  meta: Loaded<SourcesFile>;
  /** Re-reads one source from disk, keeping the current rows on screen until the new ones arrive. */
  reload: (id: SourceId) => Promise<void>;
}

const LOADING = { status: 'loading' } as const;

const initialState: BoardState = {
  sources: Object.fromEntries(SOURCE_IDS.map((id) => [id, LOADING])) as unknown as Sources,
  meta: LOADING,
  reload: async () => {},
};

async function loadSource(id: SourceId): Promise<Loaded<unknown>> {
  const result = await fetchJson(`data/${id}.json`);
  return result.status === 'ok' && !Array.isArray(result.data)
    ? { status: 'error', message: 'expected a list of rows' }
    : result;
}

const BoardContext = createContext<BoardState>(initialState);

async function fetchJson(path: string): Promise<Loaded<unknown>> {
  try {
    const res = await fetch(`${import.meta.env.BASE_URL}${path}`, { cache: 'no-store' });
    const type = res.headers.get('content-type') ?? '';
    // Vite's dev server answers an unknown path with index.html, so a reply that isn't JSON means "not there".
    if (res.status === 404 || !type.includes('json')) return { status: 'missing' };
    if (!res.ok) return { status: 'error', message: `HTTP ${res.status}` };
    return { status: 'ok', data: (await res.json()) as unknown };
  } catch (err) {
    return { status: 'error', message: err instanceof Error ? err.message : String(err) };
  }
}

export function BoardDataProvider({ children }: { children: ReactNode }) {
  const reload = useCallback(async (id: SourceId) => {
    const result = await loadSource(id);
    setState((s) => ({ ...s, sources: { ...s.sources, [id]: result } as Sources }));
  }, []);
  const [state, setState] = useState<BoardState>({ ...initialState, reload });

  useEffect(() => {
    let cancelled = false;
    for (const id of SOURCE_IDS) {
      void loadSource(id).then((result) => {
        if (!cancelled) setState((s) => ({ ...s, sources: { ...s.sources, [id]: result } as Sources }));
      });
    }
    void fetchJson('data/sources.json').then((result) => {
      if (!cancelled) setState((s) => ({ ...s, meta: result as Loaded<SourcesFile> }));
    });
    return () => {
      cancelled = true;
    };
  }, []);

  return <BoardContext.Provider value={state}>{children}</BoardContext.Provider>;
}

export function useSource<K extends SourceId>(id: K): Loaded<BoardData[K]> {
  return useContext(BoardContext).sources[id];
}

export function useReload(): (id: SourceId) => Promise<void> {
  return useContext(BoardContext).reload;
}

export function useSourcesFile(): Loaded<SourcesFile> {
  return useContext(BoardContext).meta;
}

export function useSourceMeta(id: SourceId): SourceMeta | undefined {
  const file = useSourcesFile();
  return file.status === 'ok' ? file.data.sources.find((s) => s.id === id) : undefined;
}

/** Two sources at once: ok only when both are; otherwise the worse state of the two. */
export function combine<A, B>(a: Loaded<A>, b: Loaded<B>): Loaded<[A, B]> {
  if (a.status === 'ok' && b.status === 'ok') return { status: 'ok', data: [a.data, b.data] };
  if (a.status === 'error') return a;
  if (b.status === 'error') return b;
  if (a.status === 'loading' || b.status === 'loading') return LOADING;
  return { status: 'missing' };
}
