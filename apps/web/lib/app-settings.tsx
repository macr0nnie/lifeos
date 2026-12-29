'use client';
import { createContext, useContext } from 'react';
import { useRouter } from 'next/navigation';
import { setOwnCurrency, type AppSettings } from '@lifeos/shared';
import { api } from './client-api';

const Context = createContext<AppSettings | null>(null);

/** The pages, currency and gym days someone chose. The layout loads them, so a change shows after a refresh. */
export function AppSettingsProvider({ app, children }: { app: AppSettings; children: React.ReactNode }) {
  if (typeof window !== 'undefined') setOwnCurrency(app.currency);
  return <Context.Provider value={app}>{children}</Context.Provider>;
}

export function useAppSettings() {
  const router = useRouter();
  return {
    app: useContext(Context)!,
    save: async (patch: Partial<Omit<AppSettings, 'welcome' | 'plain'>>) => {
      await api('/preferences', { method: 'PUT', body: { app: patch } });
      router.refresh();
    },
  };
}
