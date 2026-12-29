import { z } from 'zod';

export interface Account { username: string | null; passkeys: number }
export const PASSWORD_MIN = 15;
export const Username = z.string().trim().toLowerCase().min(3, 'Use a username of 3 characters or more').max(64).regex(/^[a-z0-9][a-z0-9_.-]*$/, 'A username can have letters, numbers, dots, dashes and underscores');
export const NewPassword = z.string().min(PASSWORD_MIN, `Use a password of ${PASSWORD_MIN} characters or more`).max(128);
/** One already set, or typed at sign-in: no rules, so an old one never fails for its shape. */
export const TypedPassword = z.string().min(1).max(128);
