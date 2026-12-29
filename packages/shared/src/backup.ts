// `days` since the last finished backup, null when there is none. `copied`: it is also encrypted and off this computer.
// `other`: the newest backup brought in from the owner's other LifeOS, when that is set up.
export interface BackupStatus { on: boolean; days: number | null; copied: boolean; stale: boolean; other?: { days: number | null; stale: boolean } }

export const STALE_BACKUP_DAYS = 2;
export const STALE_OTHER_DAYS = 3; // it counts from the start of the backup's day, and the laptop may have been off
export const backupAge = (days: number | null) => (days === null ? 'none yet' : days < 1 ? 'in the last day' : days === 1 ? '1 day ago' : `${days} days ago`);
