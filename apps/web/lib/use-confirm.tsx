'use client';
import { useState, type FormEvent } from 'react';
import type { Account } from '@lifeos/shared';
import { PasswordField } from '@/components/PasswordField';
import { askPasskey } from './passkey';

export type Proof = { password: string } | { response: Awaited<ReturnType<typeof askPasskey>> } | Record<string,never>;
type Job = (proof: Proof) => Promise<void>;

/** For things that need more than a signed-in browser: the current password, or the passkey when there is no password. */
export function useConfirm({ username, passkeys }: Pick<Account, 'username' | 'passkeys'>, run: (job: () => Promise<void>) => Promise<void>, busy: boolean, googleOnly = false) {
  const [asking, setAsking] = useState<Job | null>(null);
  const confirmed = (job: Job) => {
    if (googleOnly && !username && !passkeys) void run(()=>job({}));
    else if (username) setAsking(() => job);
    else void run(async () => job({ response: await askPasskey() }));
  };
  const answer = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const password = String(new FormData(e.currentTarget).get('password'));
    void run(async () => {
      await asking!(password ? { password } : { response: await askPasskey() });
      setAsking(null);
    });
  };
  const form = asking && (
    <form className="card" aria-label="Confirm it’s you" onSubmit={answer}>
      <b>Confirm it’s you</b>
      <PasswordField label="Current password" name="password" autoComplete="current-password" autoFocus required={!passkeys} />
      {passkeys > 0 && <span className="sub">Leave it empty to use your passkey.</span>}
      <div className="w-row">
        <button className="btn p" disabled={busy}>Continue</button>
        <button type="button" className="btn g" onClick={() => setAsking(null)}>Cancel</button>
      </div>
    </form>
  );
  return { confirmed, form };
}
