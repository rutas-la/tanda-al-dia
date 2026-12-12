import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { AppState } from 'react-native';
import { SqlDb } from '../data/db';
import { DEFAULT_SETTINGS, Repo, Settings } from '../data/repo';
import { todayISO } from '../domain/dates';
import { isActive, summarizeTanda } from '../domain/tanda';
import { Payment, Payout, Person, Slot, Tanda, TandaSummary } from '../domain/types';
import { isProActive, onProChange } from '../services/billing';
import { openRepo } from '../services/database';
import { maybeSeedDemo } from '../services/demo';

export interface AppData {
  tandas: Tanda[];
  people: Person[];
  slots: Slot[];
  payments: Payment[];
  payouts: Payout[];
}

const EMPTY: AppData = { tandas: [], people: [], slots: [], payments: [], payouts: [] };

interface AppValue extends AppData {
  ready: boolean;
  repo: Repo;
  db: SqlDb;
  settings: Settings;
  summaries: TandaSummary[];
  summaryById: Map<string, TandaSummary>;
  personById: Map<string, Person>;
  activeCount: number;
  today: string;
  isPro: boolean;
  reload(): Promise<void>;
  saveSettings(p: Partial<Settings>): Promise<void>;
  setPro(v: boolean): void;
}

const Ctx = createContext<AppValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [handle, setHandle] = useState<{ repo: Repo; db: SqlDb } | null>(null);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [data, setData] = useState<AppData>(EMPTY);
  const [isPro, setPro] = useState(false);
  const [ready, setReady] = useState(false);
  const [today, setToday] = useState(todayISO());

  const reload = useCallback(async () => {
    if (!handle) return;
    const { repo } = handle;
    const [s, tandas, people, slots, payments, payouts] = await Promise.all([
      repo.getSettings(),
      repo.listTandas(),
      repo.listPeople(),
      repo.listSlots(),
      repo.listPayments(),
      repo.listPayouts(),
    ]);
    setSettings(s);
    setData({ tandas, people, slots, payments, payouts });
    setToday(todayISO());
  }, [handle]);

  const rememberPro = useCallback(
    async (v: boolean) => {
      setPro(v);
      if (handle) setSettings(await handle.repo.saveSettings({ proCache: v }));
    },
    [handle],
  );

  useEffect(() => {
    if (!handle) openRepo().then(setHandle);
  }, [handle]);

  useEffect(() => {
    if (!handle) return;
    (async () => {
      await maybeSeedDemo(handle.repo);
      setPro((await handle.repo.getSettings()).proCache);
      await reload();
      setReady(true);
      const pro = await isProActive();
      if (pro !== null) await rememberPro(pro);
    })();
    return onProChange((v) => void rememberPro(v));
  }, [handle, reload, rememberPro]);

  // Late turns depend on the date: refresh at local midnight and when the app comes back
  useEffect(() => {
    const now = new Date();
    const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 5);
    const refresh = () => {
      if (todayISO() !== today) reload();
    };
    const t = setTimeout(refresh, next.getTime() - now.getTime());
    const sub = AppState.addEventListener('change', (st) => st === 'active' && refresh());
    return () => {
      clearTimeout(t);
      sub.remove();
    };
  }, [today, reload]);

  const personById = useMemo(() => new Map(data.people.map((p) => [p.id, p])), [data.people]);
  const summaries = useMemo(
    () => data.tandas.map((t) => summarizeTanda(t, data.slots, personById, data.payments, data.payouts, today)),
    [data.tandas, data.slots, data.payments, data.payouts, personById, today],
  );
  const summaryById = useMemo(() => new Map(summaries.map((s) => [s.tanda.id, s])), [summaries]);
  const activeCount = useMemo(() => summaries.filter(isActive).length, [summaries]);

  const value = useMemo<AppValue | null>(
    () =>
      handle
        ? {
            ...data,
            ready,
            repo: handle.repo,
            db: handle.db,
            settings,
            summaries,
            summaryById,
            personById,
            activeCount,
            today,
            isPro,
            reload,
            saveSettings: async (p) => setSettings(await handle.repo.saveSettings(p)),
            setPro: (v: boolean) => void rememberPro(v),
          }
        : null,
    [handle, data, ready, settings, summaries, summaryById, personById, activeCount, today, isPro, reload, rememberPro],
  );

  if (!value || !ready) return null; // native splash stays until local data is loaded
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useApp(): AppValue {
  const v = useContext(Ctx);
  if (!v) throw new Error('useApp fuera de AppProvider');
  return v;
}
