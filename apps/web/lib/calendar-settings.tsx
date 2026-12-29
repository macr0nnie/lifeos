'use client';
import { createContext, useContext, useState } from 'react';
import type { CalendarSettings, Preferences } from '@lifeos/shared';
import { api } from './client-api';

interface Value { settings: CalendarSettings; save: (patch: Partial<CalendarSettings>) => Promise<void> }
const Context = createContext<Value | null>(null);

/** Shared by Calendar, Home's timeline and the Tasks day, so a change shows on all of them. */
export function CalendarSettingsProvider({ initial, children }: { initial: CalendarSettings; children: React.ReactNode }) {
  const [settings, setSettings] = useState(initial);
  const save = async (patch: Partial<CalendarSettings>) => {
    setSettings({ ...settings, ...patch });
    try {
      setSettings((await api<Preferences>('/preferences', { method: 'PUT', body: { calendar: patch } })).calendar);
    } catch (e) {
      setSettings(settings);
      throw e;
    }
  };
  return <Context.Provider value={{ settings, save }}>{children}</Context.Provider>;
}

export const useCalendarSettings = () => useContext(Context)!;
