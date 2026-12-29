import { describe, expect, it } from 'vitest';
import { issueFacts, issuePatch, mergeCard, newIssue, type GithubIssue, type CardFacts } from './github';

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
