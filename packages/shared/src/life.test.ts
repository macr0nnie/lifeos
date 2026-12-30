import { describe, expect, it } from 'vitest';
import { bestHours, contentWeeks, dayCheckins, focusByAge, formatDuration, fourWeeks, gymDays, lastTrained, learningKind, metricSummary, minuteOfDay, moodPatterns, nightOf, parseDuration, parseIdea, recipeFromUrl, splitList, studyStreak, trainingLabel, trainingWorkout, youtubeId, type Workout } from './index';

describe('content', () => {
  it('reads the type from an idea', () => {
    expect(parseIdea('Jump bug in 30 seconds short')).toEqual({ title: 'Jump bug in 30 seconds', kind: 'short' });
    expect(parseIdea('Devlog Q&A #stream')).toEqual({ title: 'Devlog Q&A', kind: 'stream' });
    expect(parseIdea('Fridge tour short')).toEqual({ title: 'Fridge tour', kind: 'short' });
    expect(parseIdea('#short Fridge tour')).toEqual({ title: 'Fridge tour', kind: 'short' });
    expect(parseIdea('A short history of tea')).toEqual({ title: 'A short history of tea', kind: 'video' });
    expect(parseIdea('A short history of tea stream')).toEqual({ title: 'A short history of tea', kind: 'stream' });
    expect(parseIdea('Why I stream video games')).toEqual({ title: 'Why I stream video games', kind: 'video' });
    expect(parseIdea('Short')).toEqual({ title: 'Short', kind: 'video' });
    expect(parseIdea('Shortcuts I use')).toEqual({ title: 'Shortcuts I use', kind: 'video' });
  });

  it('flags weeks with no video or short planned', () => {
    const weeks = contentWeeks([
      { title: 'Devlog 4', kind: 'video', dueDate: '2026-12-18', stage: 'making' },
      { title: 'Q&A', kind: 'stream', dueDate: '2026-12-23', stage: 'idea' },
    ], '2026-12-16');
    expect(weeks.map((w) => [w.start, w.items.length, w.gap])).toEqual([['2026-12-14', 1, false], ['2026-12-21', 1, true], ['2026-12-28', 0, true], ['2027-01-04', 0, true]]);
  });
});

describe('learning', () => {
  it('guesses the kind from a link', () => {
    expect(learningKind('https://www.youtube.com/watch?v=x')).toEqual({ kind: 'video', provider: 'YouTube', url: 'https://www.youtube.com/watch?v=x' });
    expect(learningKind('https://www.coursera.org/learn/sql')).toMatchObject({ kind: 'course', provider: 'Coursera' });
    expect(learningKind('Designing Data-Intensive Applications')).toEqual({ kind: 'book', provider: null, url: null });
  });

  it('counts a study streak', () => {
    const days = new Set(['2026-12-14', '2026-12-15', '2026-12-16']);
    expect([studyStreak(days, '2026-12-16'), studyStreak(days, '2026-12-17'), studyStreak(days, '2026-12-18')]).toEqual([3, 3, 0]);
  });
});

describe('health', () => {
  it('counts gym days this week and finds the focus left longest', () => {
    const w = (date: string, focus: string | null, kind: 'gym' | 'yoga' = 'gym') => ({ id: date + focus, date, kind, focus, note: null });
    const log = [w('2026-12-20', 'Full body'), w('2026-12-21', 'Legs'), w('2026-12-22', 'Back'), w('2026-12-22', 'Arms'), w('2026-12-23', null, 'yoga'), w('2026-12-28', 'Legs')];
    expect([...gymDays(log, '2026-12-23')]).toEqual(['2026-12-21', '2026-12-22']); // two on one day count once, yoga and other weeks don't
    expect(focusByAge(lastTrained(log, '2026-12-23'))[0]).toBe('Full body');
    expect(focusByAge(new Map())[0]).toBe('Legs');
  });
  it('reads durations several ways', () => {
    expect(['7.5', '7:20', '7h 20m', '7h', '45m', 'lots'].map(parseDuration)).toEqual([450, 440, 440, 420, 45, null]);
    expect(formatDuration(440)).toBe('7h 20m');
  });

  it('finds the best hours from slots with two or more check-ins', () => {
    const c = (date: string, hour: number, energy: number) => ({ date, hour, energy });
    const { grid, best } = bestHours([c('2026-12-15', 9, 5), c('2026-12-22', 10, 4), c('2026-12-15', 20, 2), c('2026-12-16', 9, 3)]);
    expect(best).toEqual({ day: 1, block: 3, avg: 4.5 });
    expect(grid[1]![6]).toBeNull();
  });

  it('only shows patterns with five matching days on each side', () => {
    const checkins = [];
    const sleep = new Map<string, number>();
    for (let i = 1; i <= 10; i++) {
      const date = `2026-12-${String(i).padStart(2, '0')}`;
      checkins.push({ date, energy: i <= 5 ? 4 : 2, tags: i > 5 ? ['anxious'] : [] });
      sleep.set(date, i <= 5 ? 480 : 300);
    }
    expect(moodPatterns(checkins, sleep)).toEqual([
      { title: 'Sleep and energy', detail: 'Average energy 4.0 on 5 days after 7 h or more of sleep, 2.0 on 5 days after under 6 h.' },
      { title: 'Anxious days', detail: '5 of 5 anxious days came after under 6 h of sleep.' },
    ]);
    expect(moodPatterns(checkins.slice(0, 4), sleep)).toEqual([]);
  });
});

describe('meals', () => {
  it('names a recipe from its link', () => {
    expect(recipeFromUrl('https://www.bbcgoodfood.com/recipes/creamy-tomato-pasta')).toEqual({ name: 'Creamy tomato pasta', source: 'bbcgoodfood.com' });
    expect(recipeFromUrl('https://example.com/recipe/12345/miso_soup.html')).toEqual({ name: 'Miso soup', source: 'example.com' });
    expect(recipeFromUrl('javascript:alert(1)')).toBeNull();
    expect(splitList('pasta, tomatoes\n cream ,')).toEqual(['pasta', 'tomatoes', 'cream']);
  });
});

describe('youtubeId', () => {
  it('reads every kind of video link and refuses the rest', () => {
    for (const link of ['https://www.youtube.com/watch?v=abcDEF_12-3&t=40s', 'youtu.be/abcDEF_12-3?si=x', 'https://m.youtube.com/shorts/abcDEF_12-3', 'https://www.youtube.com/live/abcDEF_12-3']) {
      expect(youtubeId(link)).toBe('abcDEF_12-3');
    }
    for (const link of ['https://www.youtube.com/playlist?list=PL1', 'https://evil.com/watch?v=abcDEF_12-3', 'https://youtube.com.evil.com/watch?v=abcDEF_12-3', 'https://youtu.be/"><script>', 'legs', '']) {
      expect(youtubeId(link)).toBeNull();
    }
  });
});

it('logs everyday activities under their own name', () => {
  expect((['Legs', 'Gym', 'Walk', 'Yoga', 'Other', null] as const).map((t) => trainingWorkout(t))).toEqual([
    { kind: 'gym', focus: 'Legs' }, { kind: 'gym', focus: null }, { kind: 'other', focus: 'Walk' }, { kind: 'yoga', focus: null }, { kind: 'other', focus: null }, { kind: 'gym', focus: null },
  ]);
  expect(trainingLabel({ kind: 'other', focus: 'Walk' })).toBe('Walk');
});

describe('Home training and sleep', () => {
  const w = (date: string, kind: Workout['kind']): Workout => ({ id: date + kind, date, kind, focus: null, note: null });
  it('counts days a week for the last four weeks', () => {
    const list = [w('2026-12-28', 'gym'), w('2026-12-28', 'gym'), w('2026-12-27', 'gym'), w('2026-12-21', 'yoga'), w('2026-12-22', 'pilates'), w('2026-12-01', 'gym')];
    expect(fourWeeks(list, ['gym'], '2026-12-29')).toEqual([0, 0, 1, 1]);
    expect(fourWeeks(list, ['yoga', 'pilates'], '2026-12-29')).toEqual([0, 0, 2, 0]);
  });
  it('places a night by its wake time, and says when that is a guess', () => {
    const night = (wake?: number) => nightOf([{ date: 'd', kind: 'sleep_minutes', value: 465 }, ...(wake === undefined ? [] : [{ date: 'd', kind: 'wake_minutes' as const, value: wake }])], 'd')!;
    expect(minuteOfDay(night(6 * 60 + 45).bed)).toBe(23 * 60);
    expect(night(6 * 60 + 45)).toMatchObject({ wake: 645, guess: false });
    expect(night()).toMatchObject({ wake: 660, bed: 195, guess: true });
    expect(minuteOfDay(-30)).toBe(19 * 60 + 30);
    expect(nightOf([], 'd')).toBeNull();
  });
});

describe('metricSummary', () => {
  const steps = (date: string, value: number) => ({ date, kind: 'steps' as const, value });
  it('shows the newest day and leaves unfinished today out of the usual', () => {
    const past = [steps('2026-12-27', 2000), steps('2026-12-28', 4000), steps('2026-12-01', 90_000)];
    expect(metricSummary(past, 'steps', '2026-12-30')).toEqual({ latest: steps('2026-12-28', 4000), usual: 3000 });
    expect(metricSummary([...past, steps('2026-12-30', 100)], 'steps', '2026-12-30')).toEqual({ latest: steps('2026-12-30', 100), usual: 3000 });
    expect(metricSummary([steps('2026-12-30', 100)], 'steps', '2026-12-30').usual).toBe(100);
    expect(metricSummary(past, 'resting_hr', '2026-12-30')).toEqual({ latest: null, usual: null });
  });
});

describe('one workout choice a day', () => {
  const row = (kind: Workout['kind'], more: Partial<Workout> = {}): Workout => ({ id: kind, date: '2026-12-30', kind, focus: null, note: null, ...more });
  const day = (...rows: Workout[]) => dayCheckins(rows, '2026-12-30');
  it('shows the choice and ignores other days and other activities', () => {
    expect(day(row('yoga'), row('meditation'), row('gym', { date: '2026-12-29' }))).toMatchObject({ locked: false, choices: [{ category: 'gym', done: false }, { category: 'pilates_yoga', done: true }] });
  });
  it('locks a day that holds details or two sessions', () => {
    expect(day(row('gym', { focus: 'Legs' })).locked).toBe(true);
    expect(day(row('yoga', { note: 'calm' })).locked).toBe(true);
    expect(day(row('gym'), row('yoga')).locked).toBe(true);
  });
});
