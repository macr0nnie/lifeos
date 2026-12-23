import { expect, test, type Page } from '@playwright/test';
import { addDays, localToday, weekday } from '@lifeos/shared';
import { signIn } from './db';

const post = (page: Page, path: string, data: object) =>
  page.request.post(`/api/v1${path}`, { data, headers: { origin: 'http://localhost:3000' } }).then((r) => { expect(r.ok()).toBe(true); return r.json(); });

// Works in next week, so the test never depends on the time of day.
test('events, task blocks, .ics import and the three views', async ({ context, page }) => {
  await signIn(context);
  await page.goto('/');
  const today = localToday();
  const monday = addDays(today, 7 - weekday(today));
  await post(page, '/tasks', { id: crypto.randomUUID(), title: 'Draft devlog', dueDate: monday, estimateMinutes: 60 });

  await page.goto('/calendar');
  await page.getByRole('button', { name: 'Later' }).click();
  const panel = page.getByRole('complementary', { name: 'Calendar panel' });

  await page.getByRole('button', { name: 'Event', exact: true }).click();
  await panel.getByPlaceholder("What's happening?").fill('Dentist');
  await panel.getByLabel('Date').fill(monday);
  await panel.getByLabel('Starts').fill('08:30');
  await panel.getByLabel('Ends').fill('08:30');
  await expect(panel.getByRole('alert')).toHaveText('The end time must differ from the start.');
  await expect(panel.getByRole('button', { name: 'Save event' })).toBeDisabled();
  await panel.getByLabel('Ends').fill('09:30');
  await expect(panel.getByRole('alert')).toHaveCount(0);
  await panel.getByLabel('Count down to it on Home').check();
  await panel.getByRole('button', { name: 'Save event' }).click();
  await expect(page.getByRole('button', { name: 'Event: Dentist, 08:30 to 09:30' })).toBeVisible();

  await page.getByRole('button', { name: 'Event', exact: true }).click();
  await panel.getByPlaceholder("What's happening?").fill('Late stream');
  await panel.getByLabel('Date').fill(monday);
  await panel.getByLabel('Starts').fill('22');
  await panel.getByLabel('Ends').fill('half past');
  await expect(panel.getByRole('alert')).toHaveText(/Type a time like 9:30/);
  await panel.getByLabel('Ends').fill('1am');
  await expect(panel.getByText('Ends the next day at 01:00.')).toBeVisible();
  await panel.getByRole('button', { name: 'Save event' }).click();
  await expect(page.getByRole('button', { name: 'Event: Late stream, 22:00 to 23:59' })).toBeVisible();
  await expect(page.getByRole('button', { name: '00:00–01:00 Late stream' })).toBeVisible();

  await panel.getByRole('button', { name: 'Find a time' }).click();
  await expect(page.getByRole('button', { name: 'Task block: Draft devlog, 09:45 to 10:45' })).toBeVisible();
  await page.getByRole('button', { name: /^Task block: Draft devlog/ }).click();
  await panel.getByRole('button', { name: 'Unplan' }).click();
  await expect(panel.getByText('Draft devlog')).toBeVisible();

  await panel.locator('input[type=file]').setInputFiles({
    name: 'holidays.ics', mimeType: 'text/calendar',
    buffer: Buffer.from(`BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:h1\r\nDTSTART;VALUE=DATE:${addDays(monday, 1).replace(/-/g, '')}\r\nSUMMARY:Office closed\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n`),
  });
  await expect(page.getByRole('status')).toHaveText('Imported 1 events from holidays.ics');
  await page.getByRole('button', { name: 'Office closed' }).click();
  await expect(panel.getByText('From holidays.ics.', { exact: false })).toBeVisible();
  await panel.getByRole('button', { name: 'Close' }).click();
  await panel.getByRole('checkbox', { name: /holidays\.ics/ }).uncheck();
  await expect(page.getByRole('button', { name: 'Office closed' })).toHaveCount(0);

  await page.getByRole('tab', { name: 'Month' }).click();
  await expect(page.getByText('08:30 Dentist')).toBeVisible();
  await page.getByRole('tab', { name: 'Agenda' }).click();
  await expect(page.getByText(/^Today ·/)).toBeVisible();

  await page.goto('/');
  await expect(page.getByRole('region', { name: 'Countdowns' }).getByText('Dentist')).toBeVisible();
});

test('drag an event to a new time, stretch it, and nudge it with the keyboard', async ({ context, page }) => {
  await signIn(context);
  await page.goto('/');
  const today = localToday();
  const monday = addDays(today, 7 - weekday(today));
  await post(page, '/calendar/events', { id: crypto.randomUUID(), title: 'Gym', date: monday, startTime: '09:00', endTime: '10:00' });
  await page.goto('/calendar');
  await page.getByRole('button', { name: 'Later' }).click();

  const gym = page.getByRole('button', { name: /^Event: Gym/ });
  const box = (await gym.boundingBox())!;
  await page.mouse.move(box.x + 10, box.y + 10);
  await page.mouse.down();
  await page.mouse.move(box.x + 10, box.y + 50, { steps: 5 });
  await page.mouse.move(box.x + 10, box.y + 90, { steps: 5 });
  await page.mouse.up();
  await expect(page.getByRole('button', { name: 'Event: Gym, 11:00 to 12:00' })).toBeVisible();

  const moved = (await gym.boundingBox())!;
  await page.mouse.move(moved.x + 10, moved.y + moved.height - 2);
  await page.mouse.down();
  await page.mouse.move(moved.x + 10, moved.y + moved.height + 20, { steps: 5 });
  await page.mouse.up();
  await expect(page.getByRole('button', { name: 'Event: Gym, 11:00 to 12:30' })).toBeVisible();

  await gym.focus();
  await page.keyboard.press('Alt+ArrowUp');
  await expect(page.getByRole('button', { name: 'Event: Gym, 10:45 to 12:15' })).toBeVisible();
  await page.keyboard.press('Control+z');
  await expect(page.getByRole('button', { name: 'Event: Gym, 11:00 to 12:30' })).toBeVisible();

  await page.reload();
  await page.getByRole('button', { name: 'Later' }).click();
  await expect(page.getByRole('button', { name: 'Event: Gym, 11:00 to 12:30' })).toBeVisible();

  // Click an empty slot to add an event there.
  const panel = page.getByRole('complementary', { name: 'Calendar panel' });
  const col = page.getByRole('group', { name: new Date(`${addDays(monday, 2)}T12:00:00`).toLocaleDateString('en-US', { weekday: 'long', day: 'numeric', month: 'long' }) });
  await col.click({ position: { x: 20, y: 6 * 40 + 10 } });
  await expect(panel.getByLabel('Starts')).toHaveValue('14:00');
  await expect(panel.getByLabel('Ends')).toHaveValue('15:00');
  await page.keyboard.type('Coffee with Sam');
  await panel.getByRole('button', { name: 'Save event' }).click();
  await expect(page.getByRole('button', { name: 'Event: Coffee with Sam, 14:00 to 15:00' })).toBeVisible();

  // In the month view, drag it to the next day; the time stays.
  const long = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('en-US', { weekday: 'long', day: 'numeric', month: 'long' });
  await page.getByRole('tab', { name: 'Month' }).click();
  await page.locator('.mc-item', { hasText: 'Coffee with Sam' }).dragTo(page.getByRole('button', { name: new RegExp(`^${long(addDays(monday, 3))},`) }));
  await expect(page.getByRole('button', { name: new RegExp(`^${long(addDays(monday, 3))},`) })).toContainText('14:00 Coffee with Sam');
  await page.reload();
  await page.getByRole('button', { name: 'Later' }).click();
  await expect(page.getByRole('group', { name: long(addDays(monday, 3)) }).getByRole('button', { name: 'Event: Coffee with Sam, 14:00 to 15:00' })).toBeVisible();
});
