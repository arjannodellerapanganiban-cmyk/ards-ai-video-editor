import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { db, describeDatabaseError, initDatabase, type DatabaseInitResult, type PosDatabase } from '../db/db';

type DatabaseState =
  | { status: 'loading' }
  | { status: 'ready'; db: PosDatabase; info: DatabaseInitResult }
  | { status: 'error'; message: string };

const DatabaseContext = createContext<DatabaseState>({ status: 'loading' });

export function DatabaseProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<DatabaseState>({ status: 'loading' });

  const open = useCallback(() => {
    setState({ status: 'loading' });
    initDatabase(db)
      .then((info) => setState({ status: 'ready', db, info }))
      .catch((error: unknown) => {
        console.error('Failed to open database', error);
        setState({ status: 'error', message: describeDatabaseError(error) });
      });
  }, []);

  useEffect(open, [open]);

  if (state.status === 'loading') {
    return (
      <div className="flex min-h-dvh items-center justify-center text-slate-500" role="status">
        Opening store data…
      </div>
    );
  }
  if (state.status === 'error') {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-4 p-6 text-center" role="alert">
        <h1 className="text-xl font-semibold">Can’t open store data</h1>
        <p className="max-w-sm text-slate-600">{state.message}</p>
        <button
          type="button"
          onClick={open}
          className="min-h-12 rounded-xl bg-brand-700 px-6 font-semibold text-white active:bg-brand-800"
        >
          Try again
        </button>
      </div>
    );
  }
  return <DatabaseContext.Provider value={state}>{children}</DatabaseContext.Provider>;
}

/** The open database. Only usable below DatabaseProvider. */
export function useDatabase(): { db: PosDatabase; info: DatabaseInitResult } {
  const state = useContext(DatabaseContext);
  if (state.status !== 'ready') throw new Error('useDatabase must be used inside DatabaseProvider');
  return state;
}
