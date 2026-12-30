import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { signIn } from './db';

// Next keeps the stylesheet of every page that was open, so two pages using one class name for different things
// break each other, depending on the order they are opened in.
const PAGES = ['/tasks', '/habits', '/calendar', '/reset', '/projects', '/tables', '/content', '/boards', '/learning', '/money', '/health', '/meals', '/downtime', '/notes', '/'];
const VIEWS: Record<string, string[]> = { '/tasks': ['Week', 'Board'], '/projects': ['Garden'] };

const styles = (page: Page) => page.locator('main').evaluate((main) => {
  const props = ['display', 'position', 'padding', 'margin-top', 'background-color', 'border-radius', 'font-size', 'gap', 'min-width', 'min-height', 'overflow-x', 'white-space', 'align-items', 'justify-content'];
  const found: Record<string, string[]> = {};
  for (const el of main.querySelectorAll('[class]:not(svg, svg *)')) {
    const style = getComputedStyle(el);
    for (const p of props) (found[`${el.tagName.toLowerCase()}.${el.getAttribute('class')} ${p}`] ??= []).push(style.getPropertyValue(p));
  }
  return found;
});

test('a page looks the same whichever pages were open before it', async ({ context, page }) => {
  test.setTimeout(120_000);
  await signIn(context);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.clock.setFixedTime(new Date()); // Home's sky changes with the hour
  const today = new Date().toLocaleDateString('en-CA');
  const make = async (path: string, data: object) => {
    const id = randomUUID();
    const res = await page.request.post(`/api/v1${path}`, { data: { id, ...data }, headers: { origin: 'http://localhost:3000' } });
    expect(res.ok(), path).toBe(true);
    return id;
  };
  const projectId = await make('/projects', { name: 'Garden' });
  await make('/project-tables', { projectId, name: 'Seeds', columns: [{ id: 'name', name: 'Name', type: 'text' }, { id: 'sown', name: 'Sown', type: 'date' }], rows: [{ name: 'Tulip' }] });
  await make('/tasks', { title: 'Plant the tulips', projectId, dueDate: today });
  await make('/habits', { name: 'Stretch', kind: 'check', schedule: 'daily', startDate: today });
  await make('/content', { title: 'Garden tour', dueDate: today });
  await make('/boards', { name: 'Flowers' });
  await make('/learning/items', { title: 'Botany', kind: 'course' });
  await make('/health-data/workouts', { date: today, kind: 'gym' });
  await make('/downtime/items', { title: 'The Secret Garden', kind: 'film' });

  const look = async (path: string) => {
    await expect(page.getByText('Loading…', { exact: true })).toHaveCount(0);
    await page.waitForLoadState('networkidle');
    // networkidle does not wait after a click inside the app, and Home's buttons look different until its data is in.
    if (path === '/') await expect(page.locator('main button.btn', { hasText: /^Gym$/ })).toBeEnabled();
    // A button still fading to its new color would count as changed.
    await page.evaluate(() => Promise.allSettled(document.getAnimations().filter((a) => a instanceof CSSTransition).map((a) => a.finished)));
    const seen = [await styles(page)];
    for (const name of VIEWS[path] ?? []) {
      await page.getByRole('tab', { name: new RegExp(`^${name}`) }).click();
      await page.waitForTimeout(300);
      seen.push(await styles(page));
    }
    return seen;
  };
  const alone: Record<string, Awaited<ReturnType<typeof look>>> = {};
  for (const path of PAGES) { await page.goto(path); alone[path] = await look(path); }

  const changed = new Set<string>();
  for (const round of [1, 2]) for (const path of PAGES) {
    await page.locator(`nav a[href="${path}"]`).first().click();
    await page.waitForURL(path);
    const after = await look(path);
    if (round === 2) after.forEach((view, i) => {
      const before = alone[path]![i]!;
      for (const [key, values] of Object.entries(view)) if (before[key] && values.some((v) => !before[key]!.includes(v))) changed.add(`${path} ${key}`);
    });
  }
  expect([...changed]).toEqual([]);
});
