'use client';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { reduced } from '@/lib/motion';
import { MESSAGES } from './UndoBar';

/** A message, or one with an action such as Undo. `onExpire` runs when the action wasn't used: timed out, replaced or left. */
export type Notice = string | { text: string; action?: { label: string; run: () => void }; onExpire?: () => void };

// Slides up, waits while hovered or focused, leaves after 4 s (5 s with an action).
export function Toast({ notice, onClose }: { notice: Notice; onClose: () => void }) {
  const n = typeof notice === 'string' ? { text: notice } : notice;
  const [leaving, setLeaving] = useState(false);
  const ctl = useRef({ pause: () => {}, resume: () => {}, act: () => {} });
  const close = useRef(onClose);
  useEffect(() => { close.current = onClose; });

  useEffect(() => {
    if (!n.text) return;
    let settled = false, paused = false, left = n.action ? 5000 : 4000, since = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const finish = (useAction: boolean) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (useAction) n.action?.run(); else n.onExpire?.();
      setLeaving(true);
      timer = setTimeout(() => { setLeaving(false); close.current(); }, reduced() ? 0 : 180);
    };
    const resume = () => { if (settled || (!paused && since)) return; paused = false; since = Date.now(); timer = setTimeout(() => finish(false), left); };
    const pause = () => { if (settled || paused) return; paused = true; clearTimeout(timer); left -= Date.now() - since; };
    ctl.current = { pause, resume, act: () => finish(true) };
    resume();
    return () => { clearTimeout(timer); setLeaving(false); if (!settled) n.onExpire?.(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [notice]);

  return (
    <>
      <div role="status" aria-live="polite" className="sr-only">{n.text}</div>
      {n.text && createPortal(
        <div className={`toast${leaving ? ' out' : ''}`} onMouseEnter={() => ctl.current.pause()} onMouseLeave={() => ctl.current.resume()}
          onFocus={() => ctl.current.pause()} onBlur={() => ctl.current.resume()}>
          <span aria-hidden>{n.text}</span>
          {n.action && <button className="btn g sm" style={{ color: 'var(--acc-text)' }} onClick={() => ctl.current.act()}>{n.action.label}</button>}
        </div>, document.getElementById(MESSAGES) ?? document.body)}
    </>
  );
}
