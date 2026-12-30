import { PASSWORD_MIN } from '@lifeos/shared';
import { PasswordField } from './PasswordField';

/** Username and a new password, typed twice: `username`, `new` and `again` in the form. */
export function PasswordFields({ username = '' }: { username?: string }) {
  return (
    <>
      <label className="stack">
        <span className="lab">Username</span>
        <input className="field" name="username" autoComplete="username" autoCapitalize="none" spellCheck={false} required minLength={3} maxLength={64} defaultValue={username} />
      </label>
      <PasswordField label="New password" name="new" autoComplete="new-password" required minLength={PASSWORD_MIN} aria-describedby="password-hint" />
      <span id="password-hint" className="sub" style={{ marginTop: -6 }}>{PASSWORD_MIN} characters or more. A few words in a row work well.</span>
      <PasswordField label="New password again" name="again" autoComplete="new-password" required />
    </>
  );
}
