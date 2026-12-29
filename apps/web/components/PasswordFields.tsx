import { PASSWORD_MIN } from '@lifeos/shared';

/** Username and a new password, typed twice: `username`, `new` and `again` in the form. */
export function PasswordFields({ username = '' }: { username?: string }) {
  return (
    <>
      <label className="stack">
        <span className="lab">Username</span>
        <input className="field" name="username" autoComplete="username" autoCapitalize="none" spellCheck={false} required minLength={3} maxLength={64} defaultValue={username} />
      </label>
      <label className="stack">
        <span className="lab">New password</span>
        <input className="field" name="new" type="password" autoComplete="new-password" required minLength={PASSWORD_MIN} maxLength={128} aria-describedby="password-hint" />
      </label>
      <span id="password-hint" className="sub" style={{ marginTop: -6 }}>{PASSWORD_MIN} characters or more. A few words in a row work well.</span>
      <label className="stack">
        <span className="lab">New password again</span>
        <input className="field" name="again" type="password" autoComplete="new-password" required maxLength={128} />
      </label>
    </>
  );
}
