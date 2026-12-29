import { describe, expect, it } from 'vitest';
import { branchTitle, checksOf, featureGroups, issueFacts, issuePatch, issuesNamed, mergeCard, newIssue, type CardFacts, type Feature, type GithubIssue } from './github';

const issue = (o: Partial<GithubIssue> = {}): GithubIssue => ({ number: 1, title: 'Jump sticks', body: 'a\r\nb', state: 'open', updated_at: '2026-12-28T00:00:00Z', labels: ['Bug', 'ui'], ...o });
const facts = (o: Partial<CardFacts> = {}): CardFacts => ({ title: 'Jump sticks', notes: 'a\nb', status: 'todo', ...o });

describe('GitHub issues', () => {
  it('reads an issue as a card', () => {
    expect(issueFacts(issue())).toEqual(facts());
    expect(issueFacts(issue({ labels: ['Doing', 'enhancement'], body: null }))).toEqual(facts({ status: 'doing', notes: null }));
    expect(issueFacts(issue({ state: 'closed', labels: ['doing'] })).status).toBe('done');
  });

  it('keeps LifeOS edits, follows GitHub for the rest, and lets GitHub finish a card', () => {
    expect(mergeCard(facts(), facts({ title: 'Mine' }), facts({ title: 'Theirs', notes: 'new' }))).toEqual(facts({ title: 'Mine', notes: 'new' }));
    expect(mergeCard(facts(), facts({ status: 'doing' }), facts()).status).toBe('doing');
    expect(mergeCard(facts(), facts({ status: 'doing' }), facts({ status: 'done' })).status).toBe('done');
  });

  it('sends only what changed and keeps other labels', () => {
    expect(issuePatch(issue(), facts())).toBeNull();
    expect(issuePatch(issue(), facts({ status: 'doing' }))).toEqual({ labels: ['Bug', 'ui', 'doing'] });
    expect(issuePatch(issue({ labels: ['doing', 'bug', 'ui'] }), facts({ status: 'done' }))).toEqual({ state: 'closed', labels: ['bug', 'ui'] });
    expect(issuePatch(issue(), facts({ notes: null }))).toEqual({ body: '' });
    expect(issuePatch(issue({ state: 'closed' }), facts({ status: 'waiting' }))).toEqual({ state: 'open', labels: ['Bug', 'ui', 'waiting'] });
    expect(newIssue(facts({ status: 'waiting' }))).toEqual({ title: 'Jump sticks', body: 'a\nb', labels: ['waiting'] });
  });

  it('never cuts off an issue body that is longer than LifeOS keeps', () => {
    const long = issue({ body: 'x'.repeat(30_000) });
    expect(issuePatch(long, { ...issueFacts(long), notes: 'short' })).toBeNull();
  });
});

describe('GitHub features', () => {
  const run = (name: string, conclusion: string | null) => ({ name, conclusion, status: conclusion ? 'completed' : 'in_progress' });
  it('sums up checks', () => {
    expect(checksOf({ check_runs: [run('test', 'failure'), run('test', 'failure'), run('build', null)] })).toEqual({ state: 'failed', failed: 1 });
    expect([[run('a', 'success'), run('b', null)], [run('a', 'success'), run('b', 'skipped')], []].map((r) => checksOf({ check_runs: r }).state)).toEqual(['running', 'passed', 'none']);
  });

  it('finds the issues a branch or pull request is about', () => {
    expect(issuesNamed('fix/12-ice', 'Fixes #12, closes #7.\nSee #99')).toEqual([12, 7]);
    expect([issuesNamed('feature/save-slots'), issuesNamed('feature/v2-menu'), issuesNamed('14')]).toEqual([[], [], [14]]);
    expect([branchTitle('feature/save-slots'), branchTitle('main')]).toEqual(['Save slots', 'Main']);
  });

  it('groups by the milestone of the card, then GitHub’s, then none', () => {
    const f = (id: string, o: Partial<Feature> = {}): Feature => ({ id, title: id, branch: id, url: '', commits: 1, pr: null, checks: { state: 'none', failed: 0 }, mergedAt: null, milestone: null, issues: [], updatedAt: '', ...o });
    const ms = [{ id: 'm1', projectId: 'p', name: 'Demo', dueDate: '2027-01-15', doneAt: null }];
    const tasks = [{ id: 't1', title: 'Jump sticks', milestoneId: 'm1', github: { repo: 'me/moss', number: 12, seen: facts() } }];
    const groups = featureGroups([f('a', { issues: [12] }), f('jump sticks'), f('b', { milestone: 'demo' }), f('c', { milestone: 'Later' }), f('d')], 'me/moss', tasks, ms);
    expect(groups.map((g) => [g.name, g.features.map((x) => x.title)])).toEqual([['Demo', ['Jump sticks', 'Jump sticks', 'b']], ['Later', ['c']], ['No milestone', ['d']]]);
    expect(featureGroups([f('d')], 'me/moss', tasks, ms).map((g) => g.name)).toEqual(['All features']);
  });
});
