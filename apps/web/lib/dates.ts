import { clock, type IsoDate } from '@lifeos/shared';

/** A date in the browser's own words. A calendar date is read at noon, so no time zone moves it to another day. */
export const showDate = (d: IsoDate | string, options: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' }) =>
  new Date(d.length === 10 ? `${d}T12:00:00` : d).toLocaleDateString(undefined, options);

/** The time of a moment, written like every other time in LifeOS. */
export const showTime = (at: string) => { const d = new Date(at); return clock(d.getHours() * 60 + d.getMinutes()); };

export const synced = (at: string | null) => (at ? `${showDate(at)}, ${showTime(at)}` : 'never');
