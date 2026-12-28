// `days` since the last finished backup, null when there is none. `copied`: it is also encrypted and off this computer.
export interface BackupStatus { on: boolean; days: number | null; copied: boolean; stale: boolean }

export const STALE_BACKUP_DAYS = 2;
export const backupAge = (days: number | null) => (days === null ? 'none yet' : days < 1 ? 'in the last day' : days === 1 ? '1 day ago' : `${days} days ago`);
