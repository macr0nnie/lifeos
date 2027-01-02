import { expect, test, type Page } from '@playwright/test';
import { addDays, localToday, weekday } from '@lifeos/shared';
import { signIn } from './db';

const post = (page: Page, path: string, data: object) =>
  page.request.post(`/api/v1${path}`, { data, headers: { origin: 'http://localhost:3000' } }).then((r) => { expect(r.ok()).toBe(true); return r.json(); });

// Works in next week, so the test never depends on the time of day.
test('events, task blocks, .ics import and the three views', { tag: '@critical' }, async ({ context, page }) => {
  await signIn(context);
  await page.goto('/');
  const today = localToday();
  const monday = addDays(today, 7 - weekday(today));
  await post(page, '/tasks', { id: crypto.randomUUID(), title: 'Draft devlog', dueDate: monday, estimateMinutes: 60 });

  await page.goto('/calendar');
  await page.getByRole('button', { name: 'Later' }).click();
  const panel = page.getByRole('region', { name: 'Calendar details', exact: true });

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
  await expect(page.getByRole('button', { name: 'Event: Dentist, 8:30 AM to 9:30 AM' })).toBeVisible();

  await page.getByRole('button', { name: 'Event', exact: true }).click();
  await panel.getByPlaceholder("What's happening?").fill('Late stream');
  await panel.getByLabel('Date').fill(monday);
  await panel.getByLabel('Starts').fill('22');
  await panel.getByLabel('Ends').fill('half past');
  await expect(panel.getByRole('alert')).toHaveText(/Type a time like 9:30/);
  await panel.getByLabel('Ends').fill('1am');
  await expect(panel.getByText('Ends the next day at 1:00 AM.')).toBeVisible();
  await panel.getByRole('button', { name: 'Save event' }).click();
  await expect(page.getByRole('button', { name: 'Event: Late stream, 10:00 PM to 11:59 PM' })).toBeVisible();
  await expect(page.getByRole('button', { name: '12:00 AM Late stream' })).toBeVisible();

  await page.getByRole('button', { name: 'Find a time' }).click();
  await expect(page.getByRole('button', { name: 'Task block: Draft devlog, 9:45 AM to 10:45 AM' })).toBeVisible();
  await page.getByRole('button', { name: /^Task block: Draft devlog/ }).click();
  await panel.getByRole('button', { name: 'Unplan' }).click();
  await expect(page.getByRole('region', { name: 'Not planned yet' }).getByText('Draft devlog')).toBeVisible();

  await page.getByRole('button', { name: 'Calendars' }).click();
  await panel.locator('input[type=file]').setInputFiles({
    name: 'holidays.ics', mimeType: 'text/calendar',
    buffer: Buffer.from(`BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:h1\r\nDTSTART;VALUE=DATE:${addDays(monday, 1).replace(/-/g, '')}\r\nSUMMARY:Office closed\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n`),
  });
  await panel.getByRole('button', { name: 'Import 1 event(s)', exact: true }).click();
  await expect(page.getByRole('status')).toHaveText('Imported 1 events from holidays.ics');
  await panel.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: 'Office closed' }).click();
  await expect(panel.getByText('From holidays.ics.', { exact: false })).toBeVisible();
  await panel.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: 'Calendars' }).click();
  await panel.getByRole('checkbox', { name: /holidays\.ics/ }).uncheck();
  await panel.getByRole('button', { name: 'Close' }).click();
  await expect(panel).toBeHidden();
  await expect(page.getByRole('button', { name: 'Office closed' })).toHaveCount(0);

  await page.getByRole('tab', { name: 'Month' }).click();
  await expect(page.getByText('8:30 AM Dentist')).toBeVisible();
  await page.getByRole('tab', { name: 'Agenda' }).click();
  await expect(page.getByText(/^Today, /)).toBeVisible();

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
  await expect(page.getByRole('button', { name: 'Event: Gym, 11:00 AM to 12:00 PM' })).toBeVisible();

  const moved = (await gym.boundingBox())!;
  await page.mouse.move(moved.x + 10, moved.y + moved.height - 2);
  await page.mouse.down();
  await page.mouse.move(moved.x + 10, moved.y + moved.height + 20, { steps: 5 });
  await page.mouse.up();
  await expect(page.getByRole('button', { name: 'Event: Gym, 11:00 AM to 12:30 PM' })).toBeVisible();

  await gym.focus();
  await page.keyboard.press('Alt+ArrowUp');
  await expect(page.getByRole('button', { name: 'Event: Gym, 10:45 AM to 12:15 PM' })).toBeVisible();
  await page.keyboard.press('Control+z');
  await expect(page.getByRole('button', { name: 'Event: Gym, 11:00 AM to 12:30 PM' })).toBeVisible();

  await page.waitForLoadState('networkidle'); // let pending saves finish

  await page.reload(); // it stays on the week it showed
  await expect(page.getByRole('button', { name: 'Event: Gym, 11:00 AM to 12:30 PM' })).toBeVisible();

  // Click an empty slot to add an event there.
  const col = page.getByRole('group', { name: new Date(`${addDays(monday, 2)}T12:00:00`).toLocaleDateString('en-US', { weekday: 'long', day: 'numeric', month: 'long' }) });
  await col.click({ position: { x: 20, y: 6 * 40 + 10 } });
  const quick = page.getByRole('form', { name: 'Quick event' });
  await expect(quick).toContainText('2:00 PM – 3:00 PM');
  await page.keyboard.type('Coffee with Sam');
  await page.keyboard.press('Enter');
  await expect(quick).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Event: Coffee with Sam, 2:00 PM to 3:00 PM' })).toBeVisible();

  // In the month view, drag it to the next day; the time stays.
  const long = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('en-US', { weekday: 'long', day: 'numeric', month: 'long' });
  await page.getByRole('tab', { name: 'Month' }).click();
  await page.locator('.mc-item', { hasText: 'Coffee with Sam' }).dragTo(page.getByRole('button', { name: new RegExp(`^${long(addDays(monday, 3))},`) }));
  await expect(page.getByRole('button', { name: new RegExp(`^${long(addDays(monday, 3))},`) })).toContainText('2:00 PM Coffee with Sam');
  await page.waitForLoadState('networkidle'); // let pending saves finish
  await page.reload();
  await page.getByRole('tab', { name: 'Week' }).click();
  await expect(page.getByRole('group', { name: long(addDays(monday, 3)) }).getByRole('button', { name: 'Event: Coffee with Sam, 2:00 PM to 3:00 PM' })).toBeVisible();
});

test('Google-style moves: draw an event, pull its top edge, Alt-drag to copy, shortcuts, all-day drag and stretch', async ({ context, page }) => {
  await signIn(context);
  await page.goto('/');
  const today = localToday();
  const monday = addDays(today, 7 - weekday(today));
  const long = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('en-US', { weekday: 'long', day: 'numeric', month: 'long' });
  await post(page, '/calendar/events', { id: crypto.randomUUID(), title: 'Gym', date: monday, startTime: '11:00', endTime: '12:00' });
  await post(page, '/calendar/events', { id: crypto.randomUUID(), title: 'Trip', date: addDays(monday, 2) });
  await page.goto('/calendar');
  await page.getByRole('button', { name: 'Later' }).click();
  const panel = page.getByRole('region', { name: 'Calendar details', exact: true });

  // Draw 13:00–14:30 on Tuesday.
  const tue = page.getByRole('group', { name: long(addDays(monday, 1)) });
  const col = (await tue.boundingBox())!;
  const y = (t: number) => col.y + (t - 8) * 40;
  await page.mouse.move(col.x + 20, y(13) + 2);
  await page.mouse.down();
  await page.mouse.move(col.x + 20, y(14), { steps: 4 });
  await page.mouse.move(col.x + 20, y(14.5), { steps: 4 });
  await page.mouse.up();
  await page.getByRole('button', { name: 'More options' }).click();
  await expect(panel.getByLabel('Starts')).toHaveValue('1:00 PM');
  await expect(panel.getByLabel('Ends')).toHaveValue('2:30 PM');
  await panel.getByPlaceholder("What's happening?").fill('Study block');
  await panel.getByRole('button', { name: 'Save event' }).click();
  await expect(page.getByRole('button', { name: 'Event: Study block, 1:00 PM to 2:30 PM' })).toBeVisible();

  // Pull Gym's top edge up an hour.
  const gym = page.getByRole('button', { name: /^Event: Gym/ });
  const g = (await gym.boundingBox())!;
  await page.mouse.move(g.x + 10, g.y + 2);
  await page.mouse.down();
  await page.mouse.move(g.x + 10, g.y - 20, { steps: 4 });
  await page.mouse.move(g.x + 10, g.y - 38, { steps: 4 });
  await page.mouse.up();
  await expect(page.getByRole('button', { name: 'Event: Gym, 10:00 AM to 12:00 PM' })).toBeVisible();

  // Alt-drag Gym to Wednesday: a copy, the original stays.
  const g2 = (await gym.boundingBox())!;
  const wed = (await page.getByRole('group', { name: long(addDays(monday, 2)) }).boundingBox())!;
  await page.mouse.move(g2.x + 10, g2.y + 20);
  await page.mouse.down();
  await page.keyboard.down('Alt');
  await page.mouse.move(wed.x + 10, g2.y + 30, { steps: 4 });
  await page.mouse.move(wed.x + 10, g2.y + 20, { steps: 4 });
  await page.mouse.up();
  await page.keyboard.up('Alt');
  await expect(page.getByRole('button', { name: 'Event: Gym, 10:00 AM to 12:00 PM' })).toHaveCount(2);

  // All-day: drag Trip from Wednesday to Thursday, then stretch it to Saturday.
  const allDay = (d: string) => page.locator(`.wg-allday[data-day="${d}"]`);
  await allDay(addDays(monday, 2)).getByRole('button', { name: 'Trip' }).dragTo(allDay(addDays(monday, 3)));
  await expect(allDay(addDays(monday, 3)).getByRole('button', { name: 'Trip' })).toBeVisible();
  await allDay(addDays(monday, 3)).locator('.chip-stretch').dragTo(allDay(addDays(monday, 5)));
  await expect(allDay(addDays(monday, 5)).getByRole('button', { name: 'Trip' })).toBeVisible();
  await expect(allDay(addDays(monday, 4)).getByRole('button', { name: 'Trip' })).toBeVisible();

  // Shortcuts.
  await page.keyboard.press('m');
  await expect(page.getByRole('tab', { name: 'Month' })).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('w');
  await expect(page.getByRole('tab', { name: 'Week' })).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('c');
  await expect(panel.getByPlaceholder("What's happening?")).toBeVisible();

  // Esc closes the empty form; Delete removes the selected event; undo brings it back.
  await page.keyboard.press('Escape');
  await expect(panel.getByPlaceholder("What's happening?")).toHaveCount(0);
  const study = page.getByRole('button', { name: /^Event: Study block/ });
  await study.hover();
  await page.keyboard.press('Delete');
  await expect(study).toHaveCount(0);
  await page.keyboard.press('Control+z');
  await expect(study).toBeVisible();

  // On a planned task, R renames it and Delete only takes it off the plan.
  await post(page, '/tasks', { id: crypto.randomUUID(), title: 'Edit video', dueDate: monday, dueTime: '16:00' });
  await page.goto('/calendar');
  await page.getByRole('button', { name: 'Later' }).click();
  await page.getByRole('button', { name: /^Task block: Edit video/ }).hover();
  await page.keyboard.press('r');
  await panel.getByRole('textbox', { name: 'Rename Edit video' }).fill('Edit the video');
  await page.keyboard.press('Enter');
  const block = page.getByRole('button', { name: /^Task block: Edit the video/ });
  await block.hover();
  await page.keyboard.press('Delete');
  await expect(block).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Not planned yet' }).getByText('Edit the video')).toBeVisible();
});

test('tasks with only a date show on their day in every view; drag, finish and delete them', async ({ context, page }) => {
  await signIn(context);
  await page.goto('/');
  const today = localToday();
  const monday = addDays(today, 7 - weekday(today));
  for (const title of ['Buy paint', 'Pay rent', 'Old idea']) await post(page, '/tasks', { id: crypto.randomUUID(), title, dueDate: monday });
  await page.goto('/calendar');
  await page.getByRole('button', { name: 'Later' }).click();
  const row = (d: string) => page.locator(`.wg-allday[data-day="${d}"]`);
  const chip = (d: string, title: string) => row(d).locator('.day-task', { hasText: title });

  // To another day, onto an hour, and back to the all-day row.
  await chip(monday, 'Buy paint').dragTo(row(addDays(monday, 1)));
  await expect(chip(addDays(monday, 1), 'Buy paint')).toBeVisible();
  await chip(addDays(monday, 1), 'Buy paint').dragTo(page.locator(`.wg-col[data-day="${addDays(monday, 2)}"]`), { targetPosition: { x: 30, y: 6 * 40 + 5 } });
  const block = page.getByRole('button', { name: /^Task block: Buy paint, 2:\d\d PM/ });
  await expect(block).toBeVisible();
  await expect(chip(addDays(monday, 1), 'Buy paint')).toHaveCount(0);
  await block.dragTo(row(addDays(monday, 2)));
  await expect(chip(addDays(monday, 2), 'Buy paint')).toBeVisible();
  await expect(block).toHaveCount(0);

  await row(monday).getByRole('button', { name: 'Complete Pay rent' }).click();
  await expect(row(monday).getByRole('button', { name: 'Done: Pay rent' })).toBeDisabled();
  await page.keyboard.press('Control+z');
  await expect(row(monday).getByRole('button', { name: 'Complete Pay rent' })).toBeEnabled();

  await chip(monday, 'Old idea').hover();
  await page.keyboard.press('Delete');
  await expect(chip(monday, 'Old idea')).toHaveCount(0);
  await expect(page.locator('.undo-toast')).toContainText('Deleted Old idea');

  await page.keyboard.press('m');
  const cell = page.locator(`.month-cell[data-day="${monday}"]`);
  await expect(cell).toContainText('Pay rent');
  await cell.locator('.mc-item', { hasText: 'Pay rent' }).locator('.cal-check').click();
  await expect(cell.locator('.mc-item[data-done]')).toContainText('Pay rent');
  await page.keyboard.press('a');
  await expect(page.getByRole('region', { name: 'Agenda' }).getByRole('button', { name: 'Buy paint', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Calendars' }).click();
  await page.getByRole('checkbox', { name: 'Tasks' }).uncheck();
  await expect(page.getByRole('region', { name: 'Agenda' }).getByText('Buy paint')).toHaveCount(0);
});

test('quick event popup: typed text survives another click, Esc and an empty name save nothing', async ({ context, page }) => {
  await signIn(context);
  await page.goto('/calendar');
  await page.getByRole('button', { name: 'Later' }).click();
  const today = localToday();
  const monday = addDays(today, 7 - weekday(today));
  const posts: string[] = [];
  page.on('request', (r) => { if (r.method() === 'POST' && r.url().includes('/calendar/events')) posts.push(r.url()); });
  const col = (n: number) => page.locator(`.wg-col[data-day="${addDays(monday, n)}"]`);
  const at = (hour: number) => ({ position: { x: 15, y: (hour - 8) * 40 + 10 } });
  const quick = page.getByRole('form', { name: 'Quick event' });
  const name = quick.getByLabel('Event name');
  const panel = page.getByRole('region', { name: 'Calendar details', exact: true });

  await col(0).click(at(9));
  await expect(name).toBeFocused();
  await page.getByRole('heading', { name: 'Calendar', level: 1 }).click();
  await expect(quick).toHaveCount(0);
  await col(0).click(at(9));
  await page.keyboard.type('Nope');
  await page.keyboard.press('Escape');
  await expect(quick).toHaveCount(0);
  expect(posts).toEqual([]);

  await col(0).click(at(9));
  await expect(name).toHaveValue('');
  await page.keyboard.type('Haircut');
  await col(6).click(at(22));
  await expect(name).toHaveValue('Haircut');
  await expect(name).toBeFocused();
  await expect(quick).toContainText('10:00 PM – 11:00 PM');
  await expect(quick).toBeInViewport();

  // The full form takes over the text, and moves with its notes when another time is picked.
  await quick.getByRole('button', { name: 'More options' }).click();
  await expect(panel.getByPlaceholder("What's happening?")).toHaveValue('Haircut');
  await panel.getByLabel('Notes').fill('Ask for Jo');
  await col(1).click(at(10));
  await expect(quick).toHaveCount(0);
  await expect(panel.getByLabel('Starts')).toHaveValue('10:00 AM');
  await expect(panel.getByLabel('Notes')).toHaveValue('Ask for Jo');
  await panel.getByRole('button', { name: 'Save event' }).click();
  await expect(page.getByRole('button', { name: 'Event: Haircut, 10:00 AM to 11:00 AM' })).toBeVisible();

  // An all-day event, and a fresh popup starts empty.
  await page.locator(`.wg-allday[data-day="${addDays(monday, 3)}"]`).click();
  await expect(quick).toContainText('all day');
  await expect(name).toHaveValue('');
  await page.keyboard.type('Birthday');
  // The popup goes as the event comes, or a quick Ctrl+Z would land in its name field and undo nothing.
  const popupLeft = page.evaluate(() => new Promise<boolean>((done) => new MutationObserver(() => {
    if ([...document.querySelectorAll('.ev-chip')].some((e) => e.textContent?.includes('Birthday'))) done(!!document.querySelector('.quick-event'));
  }).observe(document.body, { childList: true, subtree: true })));
  await page.keyboard.press('Enter');
  expect(await popupLeft).toBe(false);
  await expect(page.locator('.ev-chip', { hasText: 'Birthday' })).toBeVisible();
  await page.keyboard.press('Control+z');
  await expect(page.locator('.ev-chip', { hasText: 'Birthday' })).toHaveCount(0);
});

test('typed times: the popup and the full form read "fri 3pm"; a picked time wins over a typed one', async ({ context, page }) => {
  await signIn(context);
  await page.goto('/calendar');
  await page.getByRole('button', { name: 'Later' }).click();
  const today = localToday();
  const monday = addDays(today, 7 - weekday(today));
  const col = (n: number) => page.locator(`.wg-col[data-day="${addDays(monday, n)}"]`);
  const quick = page.getByRole('form', { name: 'Quick event' });
  const panel = page.getByRole('region', { name: 'Calendar details', exact: true });

  await col(0).click({ position: { x: 15, y: 90 } });
  await page.keyboard.type('3-4:30pm');
  await expect(quick).toContainText('Give it a name too.');
  await page.keyboard.press('Enter');
  await expect(quick).toBeVisible();
  await page.keyboard.type(' Dentist');
  await expect(quick).toContainText('3:00 PM – 4:30 PM');
  await expect(col(0).locator('.wg-ghost')).toContainText('3:00 PM – 4:30 PM');
  await col(4).click({ position: { x: 15, y: 90 } });
  await expect(quick.getByLabel('Event name')).toHaveValue('Dentist');
  await expect(quick).toContainText('10:00 AM – 11:00 AM');
  await page.keyboard.type(' 5pm');
  await page.keyboard.press('Enter');
  await expect(col(4).getByRole('button', { name: 'Event: Dentist, 5:00 PM to 6:00 PM' })).toBeVisible();
  await expect(quick).toBeHidden(); // until then a key still goes into its name field

  await page.keyboard.press('c');
  await panel.getByPlaceholder("What's happening?").fill('Gym tomorrow at 18:00 for 90 min');
  await expect(panel.getByLabel('Date')).toHaveValue(addDays(today, 1));
  await expect(panel.getByLabel('Starts')).toHaveValue('6:00 PM');
  await expect(panel.getByLabel('Ends')).toHaveValue('7:30 PM');
  await panel.getByRole('button', { name: 'Save event' }).click();
  await expect(page.locator('.undo-toast')).toContainText('Added Gym');

  await page.goto('/');
  const plan = page.getByRole('region', { name: "Today's plan" });
  await expect(plan).toBeVisible();
  await page.keyboard.press('c');
  await page.keyboard.type('Film 8-10pm');
  await page.keyboard.press('Enter');
  await expect(plan.locator('.plan-block', { hasText: 'Film' })).toHaveAttribute('aria-label', 'Event: Film, 8:00 PM to 10:00 PM');
});

test('settings: day hours, week start, opening view, event length and gap are saved and shared with Home and Tasks', async ({ context, page }) => {
  await signIn(context);
  await page.goto('/calendar');
  await page.getByRole('button', { name: 'Calendar settings' }).click();
  const panel = page.getByRole('region', { name: 'Calendar details' });
  const set = async (label: string, option: string) => {
    const saved = page.waitForResponse((r) => r.url().endsWith('/preferences') && r.request().method() === 'PUT');
    await panel.getByLabel(label).selectOption(option);
    expect((await saved).ok()).toBe(true);
  };
  const hours = page.locator('.wg-hours span');
  await expect(hours.first()).toHaveText('8 AM');
  await set('Day starts at', '6 AM');
  await set('Day ends at', '8 PM');
  await set('Week starts on', 'Sunday');
  await set('New events last', '30 minutes');
  await set('Gap after events', 'None');
  await expect(hours.first()).toHaveText('6 AM');
  await expect(hours.last()).toHaveText('7 PM');
  await expect(page.locator('.wg-day').first()).toContainText('Sun');

  await page.reload();
  await expect(hours.first()).toHaveText('6 AM');
  await page.locator('.wg-col').nth(3).click({ position: { x: 15, y: 90 } });
  const quick = page.getByRole('form', { name: 'Quick event' });
  await expect(quick).toContainText('8:00 AM – 8:30 AM');

  // An end without am/pm means the next one after the start.
  await quick.getByRole('button', { name: 'More options' }).click();
  await panel.getByLabel('Starts').fill('3pm');
  await panel.getByLabel('Ends').fill('4:30');
  await panel.getByLabel('Ends').blur();
  await expect(panel.getByLabel('Ends')).toHaveValue('4:30 PM');

  await page.goto('/');
  await expect(page.locator('.plan-hours span').first()).toHaveText('6 AM');
  await page.goto('/tasks');
  await expect(page.locator('.hours .hr').first()).toHaveText('6 AM');
});

test('a day from midnight: nothing is dragged to before 12 AM', async ({ context, page }) => {
  await signIn(context);
  await page.goto('/');
  const today = localToday();
  const monday = addDays(today, 7 - weekday(today));
  await page.request.put('/api/v1/preferences', { data: { calendar: { dayStart: 0 } }, headers: { origin: 'http://localhost:3000' } });
  await post(page, '/calendar/events', { id: crypto.randomUUID(), title: 'Night bus', date: monday, startTime: '01:00', endTime: '02:00' });
  await page.goto('/calendar');
  await page.getByRole('button', { name: 'Later' }).click();
  const box = (await page.getByRole('button', { name: 'Event: Night bus, 1:00 AM to 2:00 AM' }).boundingBox())!;
  const x = box.x + box.width / 2;
  await page.mouse.move(x, box.y + 2);
  await page.mouse.down();
  await page.mouse.move(x, box.y - 62, { steps: 5 });
  await page.mouse.up();
  await expect(page.getByRole('button', { name: 'Event: Night bus, 12:00 AM to 2:00 AM' })).toBeVisible();
});

test('Home’s timeline grows to fit events outside the day hours', async ({ context, page }) => {
  await signIn(context);
  await page.goto('/');
  await page.request.put('/api/v1/preferences', { data: { calendar: { dayStart: 10, dayEnd: 18 } }, headers: { origin: 'http://localhost:3000' } });
  for (const [title, startTime, endTime] of [['Gym', '07:00', '08:00'], ['Breakfast', '08:00', '09:00'], ['Film', '20:00', '22:00']]) {
    await post(page, '/calendar/events', { id: crypto.randomUUID(), title, date: localToday(), startTime, endTime });
  }
  await page.goto('/');
  const hours = page.locator('.plan-hours span');
  await expect(hours.first()).toHaveText('7 AM');
  await expect(hours.last()).toHaveText('9 PM');
  const left = async (name: string) => (await page.locator('.plan-block', { hasText: name }).boundingBox())!.x;
  expect(await left('Breakfast')).toBeGreaterThan(await left('Gym') + 40);
});
