'use client';
import { useSyncExternalStore } from 'react';
import { Check, CloudOff, RefreshCw, TriangleAlert } from 'lucide-react';
import { onSaves, saveState, type SaveState } from '@/lib/client-api';
import './save-status.css';

const LOOK = {
  ok: { label: 'Connected', Icon: Check },
  saving: { label: 'Saving…', Icon: RefreshCw },
  offline: { label: 'Offline', Icon: CloudOff },
  failed: { label: 'Not saved', Icon: TriangleAlert },
};
const loadedFromServer = (): SaveState => 'ok';

export function SaveStatus() {
  const state = useSyncExternalStore(onSaves, saveState, loadedFromServer);
  const { label, Icon } = LOOK[state];
  return <span className="save-status" data-state={state}><Icon size={16} aria-hidden /><span>{label}</span></span>;
}
