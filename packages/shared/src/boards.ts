import { z } from 'zod';
import { Id } from './ids';

export interface Board { id: string; name: string; projectId: string | null }
export interface Pin { id: string; boardId: string; fileId: string; title: string; url: string | null; note: string | null; tags: string[]; createdAt: string }
export interface BoardsData { boards: Board[]; pins: Pin[]; photoSite: PhotoSite | null }

const Name = z.string().trim().min(1).max(60);
const Link = z.url({ protocol: /^https?$/ }).max(2000);
export const pinTags = (tags: string[]) => [...new Set(tags.map((t) => t.replace(/^#+/, '').trim().toLowerCase()).filter(Boolean))];

export const BoardCreate = z.object({ id: Id, name: Name, projectId: Id.nullable().default(null) });
export const BoardPatch = z.object({ name: Name });
export const PinLink = z.object({ url: Link });
export const PinPatch = z.object({
  boardId: Id, title: z.string().trim().min(1).max(200), url: Link.nullable(), note: z.string().trim().max(5000).nullable(), tags: z.array(z.string().max(40)).max(20).transform(pinTags),
}).partial();

// ---------- Photo search ----------
export const PHOTO_SITES = { pixabay: { name: 'Pixabay', home: 'https://pixabay.com' }, pexels: { name: 'Pexels', home: 'https://www.pexels.com' } } as const;
export type PhotoSite = keyof typeof PHOTO_SITES;
/** The site a photo's page is on. */
export const photoSite = (url: string): PhotoSite => (new URL(url).hostname === 'pixabay.com' ? 'pixabay' : 'pexels');
export const PHOTOS_A_PAGE = 30;
export interface FoundPhoto { url: string; src: string; thumb: string; title: string; credit: string; creditUrl: string; width: number; height: number; color: string | null }
export interface FoundPhotos { photos: FoundPhoto[]; more: boolean }
export const PhotoQuery = z.object({ q: z.string().trim().min(1).max(100), page: z.coerce.number().int().min(1).max(50).default(1) });
const pexels = (host: 'www' | 'images') => z.url({ protocol: /^https$/, hostname: new RegExp(`^${host}\\.pexels\\.com$`) }).max(2000);
const pixabay = z.url({ protocol: /^https$/, hostname: /^pixabay\.com$/ }).max(2000);
export const PhotoPin = z.object({ url: z.union([pexels('www'), pixabay]), src: z.union([pexels('images'), pixabay]), title: z.string().trim().min(1).max(200), credit: z.string().trim().min(1).max(200) });
export const PexelsReply = z.object({
  next_page: z.string().nullish(),
  photos: z.array(z.object({
    url: pexels('www'), width: z.number().positive(), height: z.number().positive(), alt: z.string().nullish(), avg_color: z.string().regex(/^#[0-9a-f]{6}$/i).nullish().catch(null),
    photographer: z.string().min(1), photographer_url: pexels('www'), src: z.object({ large2x: pexels('images'), medium: pexels('images') }),
  })),
});
export const pexelsPhotos = (r: z.infer<typeof PexelsReply>): FoundPhotos => ({
  more: !!r.next_page,
  photos: r.photos.map((p) => ({
    url: p.url, src: p.src.large2x, thumb: p.src.medium, title: (p.alt?.trim() || `Photo by ${p.photographer}`).slice(0, 200), credit: p.photographer.slice(0, 200), creditUrl: p.photographer_url,
    width: p.width, height: p.height, color: p.avg_color ?? null,
  })),
});
export const PixabayReply = z.object({
  totalHits: z.number(),
  hits: z.array(z.object({
    pageURL: pixabay, tags: z.string(), webformatURL: pixabay, webformatWidth: z.number().positive(), webformatHeight: z.number().positive(), largeImageURL: pixabay,
    user: z.string().min(1), user_id: z.number(),
  })),
});
export const pixabayPhotos = (r: z.infer<typeof PixabayReply>, page: number): FoundPhotos => ({
  more: r.totalHits > page * PHOTOS_A_PAGE,
  photos: r.hits.map((p) => {
    const tags = p.tags.trim();
    return {
      url: p.pageURL, src: p.largeImageURL, thumb: p.webformatURL, title: (tags ? tags[0]!.toUpperCase() + tags.slice(1) : `Photo by ${p.user}`).slice(0, 200), credit: p.user.slice(0, 200),
      creditUrl: `https://pixabay.com/users/${encodeURIComponent(p.user)}-${p.user_id}/`, width: p.webformatWidth, height: p.webformatHeight, color: null,
    };
  }),
});
