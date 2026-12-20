import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Actor, OpResult, Snapshot } from '../../shared/domain';
import { DEFAULT_SETTINGS } from '../../shared/domain';
import type { BlanketApi } from '../api/types';

export interface Toast {
  id: number;
  tone: 'success' | 'warning' | 'error' | 'info';
  title: string;
  message: string;
}

export interface Celebration {
  title: string;
  message: string;
}

interface AppState {
  api: BlanketApi;
  actor: Actor;
  /** True if the UI should show coordinator tools (the server still enforces roles). */
  canCoordinate: boolean;
  /** Collection point managers and administrators can log donated stock. */
  canManageStock: boolean;
  snapshot: Snapshot | null;
  loading: boolean;
  lastSync: Date | null;
  refresh: () => Promise<void>;
  /** Run an operation, show a toast for the outcome, refresh data. */
  run: (label: string, fn: () => Promise<OpResult>, opts?: { quiet?: boolean; toastOnFail?: boolean }) => Promise<OpResult>;
  toasts: Toast[];
  pushToast: (t: Omit<Toast, 'id'>) => void;
  dismissToast: (id: number) => void;
  celebration: Celebration | null;
  celebrate: (c: Celebration) => void;
  clearCelebration: () => void;
  switchPersona?: (actor: Actor) => void;
  signOut?: () => void;
}

const Ctx = createContext<AppState | null>(null);

const EMPTY: Snapshot = { collectionPoints: [], shelters: [], bundles: [], needs: [], claims: [], activity: [], bundleEvents: [], profiles: [], settings: DEFAULT_SETTINGS };

const CONFLICT_CODES = new Set(['BUNDLE_TAKEN', 'STALE_NEED', 'NEED_FULL', 'NEED_CLOSED', 'CHANGED', 'BUSY', 'ALREADY_CLOSED']);

export function AppProvider(props: {
  api: BlanketApi;
  actor: Actor;
  canCoordinate: boolean;
  switchPersona?: (actor: Actor) => void;
  signOut?: () => void;
  children: ReactNode;
}) {
  const { api } = props;
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [lastSync, setLastSync] = useState<Date | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [celebration, setCelebration] = useState<Celebration | null>(null);
  const clearCelebration = useCallback(() => setCelebration(null), []);
  const toastId = useRef(0);
  const inflight = useRef<Promise<void> | null>(null);
  const debounce = useRef<number | undefined>(undefined);

  const refresh = useCallback(async () => {
    if (inflight.current) return inflight.current;
    const p = (async () => {
      try {
        const s = await api.loadSnapshot();
        setSnapshot(s);
        setLastSync(new Date());
      } catch (err) {
        console.error(err);
      } finally {
        setLoading(false);
        inflight.current = null;
      }
    })();
    inflight.current = p;
    return p;
  }, [api]);

  const pushToast = useCallback((t: Omit<Toast, 'id'>) => {
    const id = ++toastId.current;
    setToasts((ts) => [...ts.slice(-3), { ...t, id }]);
    window.setTimeout(() => setToasts((ts) => ts.filter((x) => x.id !== id)), t.tone === 'success' ? 4500 : 7500);
  }, []);

  const dismissToast = useCallback((id: number) => setToasts((ts) => ts.filter((x) => x.id !== id)), []);

  useEffect(() => {
    void refresh();
    const unsubscribe = api.subscribe(() => {
      window.clearTimeout(debounce.current);
      debounce.current = window.setTimeout(() => void refresh(), 250);
    });
    return unsubscribe;
  }, [api, refresh]);

  const run = useCallback(
    async (label: string, fn: () => Promise<OpResult>, opts?: { quiet?: boolean; toastOnFail?: boolean }) => {
      let r: OpResult;
      try {
        r = await fn();
      } catch (err) {
        r = { ok: false, code: 'CLIENT_ERROR', message: (err as Error).message, operation: label, at: new Date().toISOString() };
      }
      if (!opts?.quiet || (opts.toastOnFail && !r.ok)) {
        pushToast({
          tone: r.ok ? 'success' : CONFLICT_CODES.has(r.code) ? 'warning' : 'error',
          title: r.ok ? label : r.code === 'BUNDLE_TAKEN' ? 'Someone got there first' : r.code === 'STALE_NEED' ? 'Edited by someone else' : `${label} didn't go through`,
          message: r.message,
        });
      }
      await refresh();
      return r;
    },
    [pushToast, refresh],
  );

  const value = useMemo<AppState>(
    () => ({
      api,
      actor: props.actor,
      canCoordinate: props.canCoordinate,
      canManageStock: props.canCoordinate || !!props.actor.isManager,
      snapshot: snapshot ?? EMPTY,
      loading,
      lastSync,
      refresh,
      run,
      toasts,
      pushToast,
      dismissToast,
      celebration,
      celebrate: setCelebration,
      clearCelebration,
      switchPersona: props.switchPersona,
      signOut: props.signOut,
    }),
    [api, props.actor, props.canCoordinate, props.switchPersona, props.signOut, snapshot, loading, lastSync, refresh, run, toasts, pushToast, dismissToast, celebration, clearCelebration],
  );

  return <Ctx.Provider value={value}>{props.children}</Ctx.Provider>;
}

export function useApp(): AppState & { snapshot: Snapshot } {
  const v = useContext(Ctx);
  if (!v) throw new Error('useApp must be used inside <AppProvider>');
  return v as AppState & { snapshot: Snapshot };
}
