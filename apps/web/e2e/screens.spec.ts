import { randomUUID } from 'node:crypto';
import { addDays } from '@lifeos/shared';
import { expect, test } from '@playwright/test';
import { pool, signIn } from './db';

// Pictures of the main pages, so a change to one page or a shared style can't alter another unseen.
// After a change you meant: pnpm e2e --trace off screens --update-snapshots
test.skip(process.platform !== 'linux', 'Other systems draw letters differently, so the pictures only match on Linux, as in CI');
test.use({ timezoneId: 'UTC', locale: 'en-US', colorScheme: 'light', contextOptions: { reducedMotion: 'reduce' },
  // Letters drawn without the machine's own smoothing settings, which differ between CI and a computer.
  launchOptions: { executablePath: process.env.CHROMIUM_PATH, args: ['--font-render-hinting=none', '--disable-lcd-text'] } });

const TODAY = '2026-06-17'; // a Wednesday
const PAGES = { home: '/', tasks: '/tasks', habits: '/habits', calendar: '/calendar', health: '/health', money: '/money', reset: '/reset', projects: '/projects' };

test('the main pages look the way they did', async ({ context, page }) => {
  test.setTimeout(120_000);
  await signIn(context);
  await page.clock.setFixedTime(`${TODAY}T10:00:00Z`);
  const send = async (method: 'post' | 'put', path: string, data: object) => {
    const res = await page.request[method](`/api/v1${path}`, { data, headers: { origin: 'http://localhost:3000' } });
    expect(res.ok(), `${path}: ${await res.text()}`).toBe(true);
  };
  const make = async (path: string, data: object) => { const id = randomUUID(); await send('post', path, { id, ...data }); return id; };

  const projectId = await make('/projects', { name: 'Garden' });
  await make('/tasks', { title: 'Plant the tulips', projectId, dueDate: TODAY });
  await make('/tasks', { title: 'Answer the letter from the school about the summer trip', dueDate: TODAY, dueTime: '14:00' });
  await make('/tasks', { title: 'Return the library books', dueDate: addDays(TODAY, -1) });
  await make('/tasks', { title: 'Buy a watering can', dueDate: addDays(TODAY, 2) });
  const start = addDays(TODAY, -6);
  const stretch = await make('/habits', { name: 'Stretch', kind: 'check', schedule: 'daily', startDate: start });
  await make('/habits', { name: 'Read', kind: 'amount', target: 20, unit: 'pages', step: 5, schedule: 'daily', startDate: start });
  const db = pool(); // the server turns down ticks for a day far from its own
  for (const n of [1, 2, 4]) await db.query('insert into habit_days (habit_id, user_id, date, value) select id, user_id, $2, 1 from habits where id = $1', [stretch, addDays(TODAY, -n)]);
  await db.end();
  await make('/calendar/events', { title: 'Dentist', date: TODAY, startTime: '11:30', endTime: '12:15' });
  await make('/calendar/events', { title: 'Lunch with Sam', date: addDays(TODAY, 1), startTime: '12:00', endTime: '13:00' });
  for (const [n, minutes] of [440, 465, 400].entries()) await send('put', `/health-data/metrics/${addDays(TODAY, -n)}/sleep_minutes`, { value: minutes });
  await make('/health-data/workouts', { date: TODAY, kind: 'gym' });
  await make('/envelopes', { name: 'Groceries', limitCents: 40000, month: `${TODAY.slice(0, 7)}-01`, color: 'green' });
  await make('/transactions', { payee: 'Corner shop', amountCents: 2350, date: TODAY });
  await make('/transactions', { payee: 'Paycheck', amountCents: -150000, date: addDays(TODAY, -2) });

  for (const [size, viewport] of Object.entries({ phone: { width: 390, height: 844 }, desktop: { width: 1280, height: 900 } })) {
    await page.setViewportSize(viewport);
    for (const [name, path] of Object.entries(PAGES)) {
      await page.goto(path);
      await page.waitForLoadState('networkidle');
      await expect.soft(page).toHaveScreenshot(`${name}-${size}.png`, { maxDiffPixelRatio: 0.01 });
    }
  }
});
