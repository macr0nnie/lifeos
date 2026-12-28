import type { ATTRIBUTES } from './habits';

export type Attribute = (typeof ATTRIBUTES)[number];
export interface XpTotals { today: number; categories: Record<Attribute, number> }

// What pays XP outside Tasks and Habits, and the category it goes to.
export const ACTIVITY_XP = {
  workout_day: { attribute: 'vitality', amount: 10 },
  study_day: { attribute: 'intelligence', amount: 10 },
  saving_day: { attribute: 'financial', amount: 10 },
  recipe_tried: { attribute: 'exploration', amount: 10 },
  content_published: { attribute: 'creativity', amount: 25 },
} as const satisfies Record<string, { attribute: Attribute; amount: number }>;

export const LEVEL_XP = 100;
export const xpLevel = (xp: number) => ({ level: Math.floor(xp / LEVEL_XP) + 1, into: xp % LEVEL_XP });
