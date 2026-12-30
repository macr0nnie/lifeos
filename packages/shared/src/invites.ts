import { z } from 'zod';

export const INVITE_DAYS = 14;
export const RESET_HOURS = 24;
/** As typed or pasted: capitals, spaces and dashes don't matter. */
export const InviteKey = z.string().max(60).transform((k) => k.toUpperCase().replace(/[^A-Z0-9]/g, '')).pipe(z.string().length(20, 'That key is not complete'));
export interface Account { isOwner: boolean; hasRecoveryKey: boolean; username: string | null; passkeys: number }
export interface Person { id: string; displayName: string; createdAt: string; stopped: boolean }
export interface Invite { id: string; expiresAt: string }
export interface NewInvite extends Invite { key: string }
