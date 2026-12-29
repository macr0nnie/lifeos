import { BadRequestException, Inject, Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { and, eq, isNotNull, isNull, sql } from 'drizzle-orm';
import { z } from 'zod';
import { schema, type Db } from '@lifeos/db';
import { changed, GithubIssue, GithubRepoReply, issueFacts, issuePatch, localToday, mergeCard, newIssue, taskFacts, toSend, type GithubLink, type IsoDate, type ProjectGithub, type Task, type TaskGithub } from '@lifeos/shared';
import { CONFIG, DB, type Config } from '../config';
import { ConnectionsService } from '../connections/connections.service';
import { TasksService } from '../tasks/tasks.service';

const { projects, tasks } = schema;
const EVERY = 10 * 60_000;
const PAGES = 10;
const NEW_ISSUES = 20; // per sync, because GitHub slows down anyone who makes many issues quickly
const SIGN_IN = 'Sign in to GitHub first, in Settings → Connections.';
const NOT_ALLOWED = 'GitHub didn’t allow that. In Settings → Connections, press Choose repos and add this one. If you signed in before cards could go to GitHub, disconnect and sign in again.';

const problem = (e: unknown) => (e instanceof z.ZodError ? 'GitHub sent a reply LifeOS does not understand' : (e as Error).message);
class GithubError extends Error { constructor(message: string, readonly status = 0) { super(message); } }

// Matches a project's cards with the issues of its GitHub repository.
@Injectable()
export class GithubIssuesService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('GithubIssues');
  private timer: NodeJS.Timeout | null = null;
  private readonly running = new Map<string, Promise<ProjectGithub | null>>();

  constructor(@Inject(DB) private readonly db: Db, @Inject(CONFIG) private readonly cfg: Config, private readonly connections: ConnectionsService, private readonly tasks: TasksService) {}

  onModuleInit() {
    if (this.cfg.CONNECTION_SYNC === 'on') this.timer = setInterval(() => void this.tick().catch((e) => this.log.error(e)), EVERY);
  }
  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  private async tick() {
    const linked = await this.db.select({ id: projects.id, userId: projects.userId }).from(projects).where(and(isNotNull(projects.github), isNull(projects.archivedAt)));
    for (const p of linked) await this.sync(p.userId, p.id, localToday());
  }

  /** Cards go to a public repository only once the project has been shown as public, so nobody turns that on without having seen it. */
  async link(userId: string, projectId: string, { repo, send }: z.infer<typeof GithubLink>): Promise<ProjectGithub> {
    const info = await this.repo(userId, repo).catch((e) => { throw new BadRequestException({ code: 'bad_request', message: problem(e) }); });
    const [other] = await this.db.select({ name: projects.name }).from(projects)
      .where(and(eq(projects.userId, userId), sql`${projects.id} <> ${projectId}`, sql`${projects.github}->>'repo' = ${info.repo}`));
    if (other) throw new BadRequestException({ code: 'bad_request', message: `${info.repo} is already linked to ${other.name}` });
    const now = await this.linkOf(userId, projectId);
    const github: ProjectGithub = { since: null, syncedAt: null, error: null, ...(now?.repo === info.repo ? now : {}), ...info, send: send && (!info.public || (now?.repo === info.repo && now.public)) };
    await this.save(userId, projectId, github);
    return github;
  }

  async unlink(userId: string, projectId: string) {
    await this.db.update(projects).set({ github: null }).where(and(eq(projects.id, projectId), eq(projects.userId, userId)));
  }

  // One sync per project at a time, so a new card never becomes two issues.
  sync(userId: string, projectId: string, today: IsoDate): Promise<ProjectGithub | null> {
    const now = this.running.get(projectId) ?? this.syncNow(userId, projectId, today).finally(() => this.running.delete(projectId));
    this.running.set(projectId, now);
    return now;
  }

  private async syncNow(userId: string, projectId: string, today: IsoDate) {
    const start = await this.linkOf(userId, projectId);
    if (!start) return null;
    const done = { ...start };
    let nowPublic = false;
    try {
      const info = await this.repo(userId, start.repo);
      // A private repository that was made public must not keep receiving cards unasked.
      nowPublic = info.public && !start.public;
      if (nowPublic) done.send = false;
      done.public = info.public;
      done.since = await this.exchange(userId, projectId, done, today);
      done.error = null;
      done.syncedAt = new Date().toISOString();
    } catch (e) {
      done.error = problem(e);
    }
    // Unlinked or changed while this ran: that choice stands.
    const now = await this.linkOf(userId, projectId);
    if (now?.repo !== start.repo) return now;
    const saved = { ...done, send: now.send && !nowPublic };
    await this.save(userId, projectId, saved);
    return saved;
  }

  private async exchange(userId: string, projectId: string, { repo, send, since }: ProjectGithub, today: IsoDate) {
    const issues = new Map<number, GithubIssue>();
    let last = since;
    for (let page = 1; page <= PAGES; page++) {
      // The first time only open issues come in; after that, whatever changed.
      const q = new URLSearchParams({ state: since ? 'all' : 'open', sort: 'updated', direction: 'asc', per_page: '100', page: String(page), ...(since ? { since } : {}) });
      const batch = z.array(GithubIssue).parse(await this.call(userId, `/repos/${repo}/issues?${q}`));
      for (const i of batch) { last = i.updated_at; if (!i.pull_request) issues.set(i.number, i); }
      if (batch.length < 100) break;
    }

    const linked = await this.db.select({ id: tasks.id, github: tasks.github, deletedAt: tasks.deletedAt }).from(tasks).where(and(eq(tasks.userId, userId), sql`${tasks.github}->>'repo' = ${repo}`));
    const known = new Set(linked.map((t) => t.github!.number));
    for (const t of linked) {
      if (t.deletedAt) continue;
      const task = await this.tasks.find(userId, t.id);
      if (!task) continue;
      let issue: GithubIssue | null | undefined = issues.get(t.github!.number);
      if (!issue && !(send && toSend(task, projectId, repo))) continue;
      issue ??= await this.issue(userId, repo, t.github!.number);
      if (issue) await this.match(userId, task, issue, repo, send, today);
    }

    for (const i of issues.values()) {
      if (known.has(i.number) || i.state === 'closed') continue;
      const seen = issueFacts(i);
      const { status, ...facts } = seen;
      await this.tasks.create(userId, { id: crypto.randomUUID(), ...facts, status: status as 'todo' | 'doing' | 'waiting', projectId, github: { repo, number: i.number, seen } });
    }

    if (send) {
      const fresh = await this.db.select({ id: tasks.id }).from(tasks)
        .where(and(eq(tasks.projectId, projectId), eq(tasks.userId, userId), isNull(tasks.github), isNull(tasks.deletedAt), sql`${tasks.status} <> 'done'`)).orderBy(tasks.createdAt).limit(NEW_ISSUES);
      for (const { id } of fresh) {
        const task = await this.tasks.find(userId, id);
        if (!task) continue;
        const made = GithubIssue.parse(await this.call(userId, `/repos/${repo}/issues`, 'POST', newIssue(taskFacts(task))));
        await this.tasks.linkIssue(userId, id, { repo, number: made.number, seen: issueFacts(made) });
      }
    }
    return last;
  }

  private async match(userId: string, task: Pick<Task, 'id' | 'title' | 'notes' | 'status' | 'github'>, issue: GithubIssue, repo: string, send: boolean, today: IsoDate) {
    const mine = taskFacts(task);
    const want = mergeCard(task.github!.seen, mine, issueFacts(issue));
    const { status, ...fields } = changed(mine, want);
    if (Object.keys(fields).length) await this.tasks.update(userId, task.id, fields);
    if (status === 'done') await this.tasks.complete(userId, task.id, today);
    else if (status) {
      if (mine.status === 'done') await this.tasks.reopen(userId, task.id);
      await this.tasks.update(userId, task.id, { status });
    }
    const patch = send ? issuePatch(issue, want) : null;
    const now = patch ? GithubIssue.parse(await this.call(userId, `/repos/${repo}/issues/${issue.number}`, 'PATCH', patch)) : issue;
    await this.tasks.linkIssue(userId, task.id, { repo, number: issue.number, seen: issueFacts(now) } satisfies TaskGithub);
  }

  // Null when the issue was deleted on GitHub; the card stays here.
  private async issue(userId: string, repo: string, number: number) {
    try {
      return GithubIssue.parse(await this.call(userId, `/repos/${repo}/issues/${number}`));
    } catch (e) {
      if (e instanceof GithubError && (e.status === 404 || e.status === 410)) return null;
      throw e;
    }
  }

  private async repo(userId: string, repo: string) {
    const r = GithubRepoReply.parse(await this.call(userId, `/repos/${repo}`));
    return { repo: r.full_name, public: !r.private };
  }

  // Only ever api.github.com, and `repo` is checked when it is linked.
  private async call(userId: string, path: string, method = 'GET', body?: object): Promise<unknown> {
    const row = await this.connections.find(userId, 'github');
    if (!row || row.status === 'setup') throw new GithubError(SIGN_IN);
    const token = await this.connections.accessToken(row);
    const res = await this.connections.fetcher(`https://api.github.com${path}`, {
      method, redirect: 'error', signal: AbortSignal.timeout(10_000), body: body && JSON.stringify(body),
      headers: { accept: 'application/vnd.github+json', 'user-agent': 'LifeOS', authorization: `Bearer ${token}`, ...(body ? { 'content-type': 'application/json' } : {}) },
    }).catch(() => { throw new GithubError('Could not reach GitHub'); });
    if (res.ok) return res.json();
    if (res.status === 429 || res.headers.get('x-ratelimit-remaining') === '0' || res.headers.has('retry-after')) throw new GithubError('GitHub asked LifeOS to slow down. The rest goes with the next sync.', res.status);
    if (res.status === 401) throw new GithubError('GitHub ended the sign-in. Sign in again in Settings → Connections.', 401);
    if (res.status === 403) throw new GithubError(NOT_ALLOWED, 403);
    if (res.status === 404) throw new GithubError(`GitHub can’t find that. If the repository is private, press Choose repos in Settings → Connections and add it.`, 404);
    if (res.status === 410) throw new GithubError('Issues are turned off for this repository. Turn them on in its GitHub settings.', 410);
    throw new GithubError(`GitHub answered ${res.status}`, res.status);
  }

  private async linkOf(userId: string, projectId: string) {
    const [p] = await this.db.select({ github: projects.github }).from(projects).where(and(eq(projects.id, projectId), eq(projects.userId, userId)));
    return p?.github ?? null;
  }
  private save(userId: string, projectId: string, github: ProjectGithub) {
    return this.db.update(projects).set({ github }).where(and(eq(projects.id, projectId), eq(projects.userId, userId)));
  }
}
