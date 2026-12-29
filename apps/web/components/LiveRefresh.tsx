'use client';
import { useEffect, useRef, useState, useSyncExternalStore, useTransition } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { Check, Clock, CloudOff, RefreshCw, TriangleAlert, Upload } from 'lucide-react';
import type { Changes } from '@lifeos/shared';
import { api, saves } from '@/lib/client-api';
import { requestStatus, type WriteFailure } from '@/lib/request-status';
import { forgetKept, keepShown } from '@/lib/kept';
import { clearHistory, getToast, getPendingDeleteCount, subscribe as subscribeUndo } from '@/lib/undo';
import { typing } from './UndoBar';
import './sync-status.css';

const EVERY_MS = 10_000;
const CHECK_TIMEOUT_MS = 8_000;
type CheckStatus = { at: number | null; running: boolean; error: string | null; waiting: boolean };
const INITIAL: CheckStatus = { at: null, running: false, error: null, waiting: false };
const listenOnline = (listener: () => void) => {
  window.addEventListener('online', listener); window.addEventListener('offline', listener);
  return () => { window.removeEventListener('online', listener); window.removeEventListener('offline', listener); };
};
const onlineNow = () => navigator.onLine;
const serverOnline = () => true;
const noPendingDeletes = () => 0;
const valid = (reply: Changes | null): reply is Changes => !!reply && typeof reply.boot === 'string' && Number.isSafeInteger(reply.count) && reply.count >= 0;
const formatTime = (at: number) => new Date(at).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', second: '2-digit' });

function Time({ at, empty }: { at: number | null; empty: string }) {
  return at === null ? <>{empty}</> : <time dateTime={new Date(at).toISOString()}>{formatTime(at)}</time>;
}

const failedMessage: Record<WriteFailure['kind'], string> = {
  connection: 'A write lost its connection. It may have reached the server before the reply was lost.',
  server: 'The server returned an error to a write request. Its final outcome is not confirmed.',
  rejected: 'A write request was refused. Check the original page for details and correct the entry.',
  auth: 'A write request needed sign-in. Sign in again before trying to save.',
};

// Checks the count of server saves without reloading the page while a draft, undo or drag is active.
export function LiveRefresh({ loaded: { boot, count } }: { loaded: Changes }) {
  const router = useRouter();
  const path = usePathname();
  const [checkState, setCheck] = useState<CheckStatus>(INITIAL);
  const requests = useSyncExternalStore(requestStatus.subscribe, requestStatus.get, requestStatus.initial);
  const pendingDeletes = useSyncExternalStore(subscribeUndo, getPendingDeleteCount, noPendingDeletes);
  const online = useSyncExternalStore(listenOnline, onlineNow, serverOnline);
  const [refreshing, startRefresh] = useTransition();
  const [open, setOpen] = useState(false);
  const menu = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const checkNow = useRef<() => void>(() => {});
  useEffect(forgetKept, [path]);

  useEffect(() => {
    const own = saves.done;
    const typed = new Set<HTMLElement>();
    let pressed = false, stopped = false, inFlight = false, again = false;
    let active: AbortController | null = null;
    const hasText = (el: Element | null) => typing(el) && !(el instanceof HTMLSelectElement) && !!((el as HTMLInputElement).value || el!.textContent);
    const busy = () => pressed || new URLSearchParams(location.search).has('customize') || saves.running > 0 || getPendingDeleteCount() > 0 || !!getToast() || hasText(document.activeElement) || [...typed].some((el) => el.isConnected && hasText(el));

    const check = async (allowRefresh = true) => {
      if (stopped || !navigator.onLine || document.visibilityState !== 'visible') return;
      if (inFlight) { again = true; return; }
      inFlight = true;
      setCheck(s => ({ ...s, running: true }));
      const before = saves.done;
      const controller = new AbortController();
      active = controller;
      const timeout = setTimeout(() => controller.abort(), CHECK_TIMEOUT_MS);
      try {
        const now = await api<Changes>('/changes', { signal: controller.signal });
        if (stopped) return;
        if (!valid(now)) throw new Error('Unexpected server reply');
        requestStatus.checked();
        setCheck(s => ({ ...s, at: Date.now(), error: null }));
        if (before !== saves.done) return;
        const waiting = !(now.boot === boot && now.count - (saves.done - own) <= count);
        setCheck(s => ({ ...s, waiting }));
        if (!waiting || !allowRefresh || busy()) return;
        await clearHistory();
        if (stopped || !navigator.onLine || busy() || before !== saves.done) return;
        const main = document.querySelector<HTMLElement>('main.content');
        if (main) {
          main.style.minHeight = `${main.offsetHeight}px`;
          setTimeout(() => { main.style.minHeight = ''; }, 3000);
        }
        keepShown();
        startRefresh(() => router.refresh());
      } catch (error) {
        if (!stopped) {
          const status = (error as { status?: number } | null)?.status;
          setCheck(s => ({ ...s, error: status === 401 ? 'Sign in again to check the server.' : 'Could not check for changes. Try again when LifeOS is reachable.' }));
        }
      } finally {
        clearTimeout(timeout);
        active = null;
        inFlight = false;
        if (!stopped) {
          setCheck(s => ({ ...s, running: false }));
          if (again) { again = false; void check(); }
        }
      }
    };
    checkNow.current = () => void check();
    const onInput = (e: Event) => { if (typing(e.target)) typed.add(e.target as HTMLElement); };
    const press = (e: Event) => { pressed = e.type === 'pointerdown'; };
    const offline = () => { active?.abort(); setCheck(s => ({ ...s, error: 'The browser is offline.' })); };
    // The server just loaded this page. Establish connection status before allowing a refresh
    // on the ordinary interval, focus, reconnect or explicit check.
    const initial = setTimeout(() => void check(false), 0);
    const timer = setInterval(checkNow.current, EVERY_MS);
    const presses = ['pointerdown', 'pointerup', 'pointercancel'];
    document.addEventListener('visibilitychange', checkNow.current);
    document.addEventListener('input', onInput);
    window.addEventListener('focus', checkNow.current);
    window.addEventListener('online', checkNow.current);
    window.addEventListener('offline', offline);
    presses.forEach((p) => window.addEventListener(p, press));
    const trigger = checkNow.current;
    return () => {
      stopped = true;
      active?.abort();
      clearTimeout(initial);
      clearInterval(timer);
      document.removeEventListener('visibilitychange', trigger);
      document.removeEventListener('input', onInput);
      window.removeEventListener('focus', trigger);
      window.removeEventListener('online', trigger);
      window.removeEventListener('offline', offline);
      presses.forEach((p) => window.removeEventListener(p, press));
    };
  }, [boot, count, router, startRefresh]);

  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => { if (e.target instanceof Node && !menu.current?.contains(e.target)) setOpen(false); };
    const escape = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); toggle.current?.focus(); } };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape); };
  }, [open]);

  const { at, running, error, waiting } = checkState;
  const { writes, failedWrite, authRequired } = requests;
  const status = !online ? { label: 'Offline', Icon: CloudOff, tone: 'warn' }
    : authRequired ? { label: 'Sign in required', Icon: TriangleAlert, tone: 'bad' }
    : writes ? { label: `Sending (${writes})`, Icon: Upload, tone: 'normal' }
    : running ? { label: error ? 'Reconnecting' : 'Checking', Icon: RefreshCw, tone: 'normal' }
    : error ? { label: 'Check failed', Icon: TriangleAlert, tone: 'bad' }
    : refreshing ? { label: 'Refreshing', Icon: RefreshCw, tone: 'normal' }
    : waiting ? { label: 'Changes waiting', Icon: RefreshCw, tone: 'warn' }
    : failedWrite ? { label: 'Save needs attention', Icon: TriangleAlert, tone: 'bad' }
    : pendingDeletes ? { label: 'Undo window', Icon: Clock, tone: 'warn' }
    : at ? { label: 'Connected', Icon: Check, tone: 'ok' } : { label: 'Not checked yet', Icon: RefreshCw, tone: 'normal' };
  const { Icon } = status;

  return (
    <div className="sync-status" ref={menu}>
      <button className="btn g sync-toggle" ref={toggle} type="button" aria-label={`Sync status: ${status.label}`} aria-expanded={open} aria-controls="sync-status-panel" data-tone={status.tone} onClick={() => setOpen(v => !v)}>
        <Icon size={16} aria-hidden/><span>{status.label}</span>
      </button>
      {open && <section className="sync-panel" id="sync-status-panel" aria-label="Sync details">
        <div className="sync-head"><b>Sync status</b><span data-tone={status.tone}>{status.label}</span></div>
        <dl>
          <dt>Last server check</dt><dd><Time at={at} empty="Not checked yet"/></dd>
          <dt>Last acknowledged write request</dt><dd><Time at={requests.acknowledgedAt} empty="None in this visit"/></dd>
          <dt>Requests in progress</dt><dd>{requests.requests}</dd>
          <dt>Pending write requests</dt><dd>{writes}</dd>
          <dt>Deletes awaiting Undo</dt><dd>{pendingDeletes}</dd>
        </dl>
        {!online && <p className="sub">No server check while offline. LifeOS checks again when you reconnect.</p>}
        {online && error && <p className="err">{error}</p>}
        {waiting && <p className="sub">New server changes are waiting. LifeOS won&apos;t replace your page while a draft, drag, Undo message or customization is active.</p>}
        {failedWrite && <div className="sync-failure">
          <b>Write needs attention · <Time at={failedWrite.at} empty=""/></b>
          <p>{failedMessage[failedWrite.kind]} Review the original page before retrying; checking the server alone does not retry the write.</p>
          <button className="btn g sm" type="button" onClick={requestStatus.dismissFailure}>Dismiss notice</button>
        </div>}
        <button className="btn" type="button" disabled={!online || running || refreshing} onClick={() => checkNow.current()}><RefreshCw size={14}/>{error ? 'Retry server check' : 'Check for changes'}</button>
        <span className="sub">This browser only. Acknowledgements use the server&apos;s write marker. No general offline write queue; drafts and failed saves stay with their original pages.</span>
      </section>}
    </div>
  );
}
