import { z } from 'zod';
import { Id } from './ids';

export interface Board { id: string; name: string; projectId: string | null }
export interface Pin { id: string; boardId: string; fileId: string; title: string; url: string | null; note: string | null; tags: string[]; createdAt: string }
export interface BoardsData { boards: Board[]; pins: Pin[] }

const Name = z.string().trim().min(1).max(60);
const Link = z.url({ protocol: /^https?$/ }).max(2000);
export const pinTags = (tags: string[]) => [...new Set(tags.map((t) => t.replace(/^#+/, '').trim().toLowerCase()).filter(Boolean))];

export const BoardCreate = z.object({ id: Id, name: Name, projectId: Id.nullable().default(null) });
export const BoardPatch = z.object({ name: Name });
export const PinLink = z.object({ url: Link });
export const PinPatch = z.object({
  boardId: Id, title: z.string().trim().min(1).max(200), url: Link.nullable(), note: z.string().trim().max(5000).nullable(), tags: z.array(z.string().max(40)).max(20).transform(pinTags),
}).partial();
