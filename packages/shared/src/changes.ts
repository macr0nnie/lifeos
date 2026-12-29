/** How many saves the server has done since it started (`boot`). A page is out of date once this moved without it. */
export interface Changes { boot: string; count: number }
export const CHANGED_HEADER = 'lifeos-changed';
