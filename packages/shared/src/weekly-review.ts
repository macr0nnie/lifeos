import { addDays, weekday, type IsoDate } from './dates';
import { GYM_GOAL, type Metric } from './life';

export const reviewWeeks = (today: IsoDate) => {
  const monday = addDays(today, -weekday(today));
  return { current: addDays(monday, -7), previous: addDays(monday, -14) };
};

export const REVIEW_KINDS = ['sleep_minutes', 'steps', 'screen_minutes'] as const;
export interface ReviewInput {
  metrics: Metric[];
  workouts: { date: IsoDate; kind: string }[];
  studyDates: IsoDate[];
  studyDaysGoal: number;
  tasks: { date: IsoDate; projectId: string; projectName: string }[];
}

export function summarizeReview(input: ReviewInput, start: IsoDate) {
  const end = addDays(start, 6);
  const inWeek = (date: IsoDate) => date >= start && date <= end;
  const distinct = (dates: IsoDate[]) => new Set(dates.filter(inWeek)).size;
  const metrics = REVIEW_KINDS.map((kind) => {
    const values = input.metrics.filter((m) => m.kind === kind && inWeek(m.date));
    return { kind, days: values.length, average: values.length ? values.reduce((sum, m) => sum + m.value, 0) / values.length : null };
  });
  const workouts = input.workouts.filter((w) => inWeek(w.date));
  const projects = new Map<string, { id: string; name: string; count: number }>();
  for (const task of input.tasks.filter((t) => inWeek(t.date))) {
    const project = projects.get(task.projectId) ?? { id: task.projectId, name: task.projectName, count: 0 };
    project.count++;
    projects.set(task.projectId, project);
  }
  const breakdown = [...projects.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  return {
    start, end, metrics, activeDays: distinct(workouts.filter((w) => w.kind !== 'meditation').map((w) => w.date)),
    gymDays: distinct(workouts.filter((w) => w.kind === 'gym').map((w) => w.date)), gymGoal: GYM_GOAL,
    studyDays: distinct(input.studyDates), studyGoal: input.studyDaysGoal,
    projects: breakdown, projectTasks: breakdown.reduce((sum, p) => sum + p.count, 0),
  };
}

export type WeeklyLifeReview = { current: ReturnType<typeof summarizeReview>; previous: ReturnType<typeof summarizeReview> };
