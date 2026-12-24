import { z } from 'zod';
import type { IsoDate } from './dates';

export const SEARCH_KINDS = ['task', 'event', 'project', 'habit', 'content', 'learning', 'recipe', 'media', 'transaction', 'wish'] as const;
export type SearchKind = (typeof SEARCH_KINDS)[number];
export interface SearchHit { kind: SearchKind; id: string; title: string; date: IsoDate | null }

export const SearchQuery = z.object({ q: z.string().trim().min(1).max(100) });
export const searchWords = (text: string) => text.toLowerCase().split(/\s+/).filter(Boolean);
