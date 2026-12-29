import { z } from 'zod';
import type { Milestone } from './projects';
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

/** A piece of work on GitHub: a branch, or a pull request once it has one. `issues` are the ones it says it is about. */
export interface Feature {
  id: string; title: string; branch: string; url: string; commits: number; pr: { number: number; draft: boolean } | null;
  checks: { state: 'passed' | 'failed' | 'running' | 'none'; failed: number }; mergedAt: string | null; milestone: string | null; issues: number[]; updatedAt: string;
}
export interface Features { features: Feature[]; at: string }

export const GithubPull = z.object({
  number: z.number().int(), title: z.string(), body: z.string().nullish(), state: z.string(), draft: z.boolean().default(false), merged_at: z.string().nullable(), updated_at: z.string(),
  html_url: z.url({ protocol: /^https$/ }), milestone: z.object({ title: z.string() }).nullish(), head: z.object({ ref: z.string(), sha: z.string() }),
});
export const GithubChecks = z.object({ check_runs: z.array(z.object({ name: z.string(), status: z.string(), conclusion: z.string().nullable() })) });
export const GithubBranch = z.object({ name: z.string() });
export const GithubCompare = z.object({ ahead_by: z.number(), commits: z.array(z.object({ commit: z.object({ committer: z.object({ date: z.string() }).nullish() }) })) });

const BAD = ['failure', 'timed_out', 'startup_failure', 'action_required'];
/** One check can run twice, for the branch and for the pull request; it counts once. */
export function checksOf({ check_runs: runs }: z.infer<typeof GithubChecks>): Feature['checks'] {
  const failed = new Set(runs.filter((r) => BAD.includes(r.conclusion ?? '')).map((r) => r.name)).size;
  return { failed, state: failed ? 'failed' : runs.some((r) => r.status !== 'completed') ? 'running' : runs.length ? 'passed' : 'none' };
}

/** The issues named by "Fixes #12" in a pull request, or by a number in the branch's name. */
export function issuesNamed(branch: string, body = ''): number[] {
  const said = [...body.matchAll(/\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?):? #(\d+)/gi)].map((m) => Number(m[1]));
  const number = branch.match(/(?:^|[/_-])(\d{1,6})(?=[/_-]|$)/);
  return [...new Set([...said, ...(number ? [Number(number[1])] : [])])];
}

/** "feature/save-slots" as "Save slots". */
export const branchTitle = (branch: string) => (branch.split('/').pop()!.replace(/[-_]+/g, ' ').trim() || branch).replace(/^./, (c) => c.toUpperCase());

/** Features under their milestones: the one of the card they belong to, or the one GitHub has. Those without come last. */
export function featureGroups(features: Feature[], repo: string, tasks: Pick<Task, 'id' | 'title' | 'milestoneId' | 'github'>[], milestones: Milestone[]) {
  const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
  const rows = features.map((f) => {
    const task = tasks.find((t) => t.github?.repo === repo && f.issues.includes(t.github.number)) ?? tasks.find((t) => same(t.title, f.title));
    const own = milestones.find((m) => m.id === task?.milestoneId) ?? milestones.find((m) => f.milestone && same(m.name, f.milestone));
    return { ...f, title: task?.title ?? f.title, taskId: task?.id ?? null, group: own?.id ?? f.milestone ?? '' };
  });
  const named = [...milestones.map((m) => ({ id: m.id, name: m.name, dueDate: m.dueDate })), ...[...new Set(rows.map((r) => r.group))].filter((g) => g && !milestones.some((m) => m.id === g)).map((g) => ({ id: g, name: g, dueDate: null }))];
  return [...named, { id: '', name: named.some((n) => rows.some((r) => r.group === n.id)) ? 'No milestone' : 'All features', dueDate: null }]
    .map((g) => ({ ...g, features: rows.filter((r) => r.group === g.id) })).filter((g) => g.features.length);
}
