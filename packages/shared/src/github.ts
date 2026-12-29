import { z } from 'zod';
import type { Task, TaskStatus } from './tasks';

/** A project's linked repository. Cards go out only while `send` is on; issues always come in. */
export interface ProjectGithub { repo: string; public: boolean; send: boolean; since: string | null; syncedAt: string | null; error: string | null }
/** The parts of a card that LifeOS and GitHub both have. */
export interface CardFacts { title: string; notes: string | null; status: TaskStatus }
/** The issue a task belongs to. `seen` is what GitHub last had, so an edit on either side can be told apart. */
export interface TaskGithub { repo: string; number: number; seen: CardFacts }

export const GithubLink = z.object({ repo: z.string().regex(/^[A-Za-z0-9-]{1,39}\/[A-Za-z0-9._-]{1,100}$/, 'Write the repository as owner/name'), send: z.boolean().default(false) });
export const GithubSync = z.object({ today: z.iso.date() });

export const GithubRepoReply = z.object({ full_name: z.string(), private: z.boolean() });
export const GithubIssue = z.object({
  number: z.number().int(), title: z.string(), body: z.string().nullish(), state: z.string(), updated_at: z.string(), pull_request: z.unknown().optional(),
  labels: z.array(z.union([z.string(), z.object({ name: z.string().nullish() }).transform((l) => l.name ?? '')])).default([]),
});
export type GithubIssue = z.infer<typeof GithubIssue>;

const MAX_TITLE = 256; // GitHub's own limit; LifeOS allows 300
const MAX_NOTES = 20_000;
const LABELS = ['doing', 'waiting'];

const bodyOf = (i: GithubIssue) => (i.body ?? '').replace(/\r\n/g, '\n');
/** GitHub issues are only open or closed, so Doing and Waiting are labels. */
export function issueFacts(i: GithubIssue): CardFacts {
  const has = (label: string) => i.labels.some((l) => l.toLowerCase() === label);
  return {
    title: i.title.trim().slice(0, MAX_TITLE) || '(no title)',
    notes: bodyOf(i).slice(0, MAX_NOTES) || null,
    status: i.state === 'closed' ? 'done' : has('doing') ? 'doing' : has('waiting') ? 'waiting' : 'todo',
  };
}
export const taskFacts = (t: CardFacts): CardFacts => ({ title: t.title.slice(0, MAX_TITLE).trim(), notes: t.notes?.replace(/\r\n/g, '\n') || null, status: t.status });

export const changed = (from: CardFacts, to: CardFacts): Partial<CardFacts> =>
  Object.fromEntries((Object.keys(to) as (keyof CardFacts)[]).filter((k) => from[k] !== to[k]).map((k) => [k, to[k]]));

/** An edit made in LifeOS stays, and anything else follows GitHub. A status change on GitHub wins, so closing an issue there finishes the card. */
export function mergeCard(seen: CardFacts, task: CardFacts, issue: CardFacts): CardFacts {
  const pick = <K extends keyof CardFacts>(k: K) => (task[k] !== seen[k] ? task[k] : issue[k]);
  return { title: pick('title'), notes: pick('notes'), status: issue.status !== seen.status ? issue.status : task.status };
}

/** Whether a project's sync has something to send for this task. */
export const toSend = (t: Pick<Task, 'title' | 'notes' | 'status' | 'github' | 'projectId'>, projectId: string, repo: string) =>
  t.github ? t.github.repo === repo && Object.keys(changed(t.github.seen, taskFacts(t))).length > 0 : t.projectId === projectId && t.status !== 'done';

const labelsOf = (f: CardFacts) => LABELS.filter((l) => l === f.status);
export const newIssue = (f: CardFacts) => ({ title: f.title, body: f.notes ?? '', labels: labelsOf(f) });

/** The change that brings an issue to `want`, or null when it is there already. Labels LifeOS doesn't use are kept. */
export function issuePatch(issue: GithubIssue, want: CardFacts) {
  const c = changed(issueFacts(issue), want);
  const patch: { title?: string; body?: string; state?: 'open' | 'closed'; labels?: string[] } = {};
  if (c.title) patch.title = c.title;
  // A longer body than LifeOS keeps would lose its end.
  if ('notes' in c && bodyOf(issue).length <= MAX_NOTES) patch.body = c.notes ?? '';
  if (c.status && (c.status === 'done') !== (issue.state === 'closed')) patch.state = c.status === 'done' ? 'closed' : 'open';
  if (c.status) patch.labels = [...issue.labels.filter((l) => !LABELS.includes(l.toLowerCase())), ...labelsOf(want)];
  return Object.keys(patch).length ? patch : null;
}
