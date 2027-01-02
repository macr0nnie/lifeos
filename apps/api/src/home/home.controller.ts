import { BadRequestException, Body, ConflictException, Controller, Delete, Get, HttpCode, Inject, Param, Put, Query } from '@nestjs/common';
import { and, eq, isNull, ne } from 'drizzle-orm';
import { z } from 'zod';
import { schema, type Db } from '@lifeos/db';
import { APP_DEFAULTS, AppSettings, BREAKPOINTS, CALENDAR_DEFAULTS, CalendarSettings, currentLayout, defaultLayout, GOAL_AREAS, LayoutPage, pageLayout, type PageLayoutRow, YearGoalSave, type YearGoal, HomeLayoutSave, normalizeLayout, PreferencesPatch, type Preferences, type Breakpoint } from '@lifeos/shared';
import { DB } from '../config';
import { ZodPipe } from '../common/zod.pipe';
import { CurrentUser } from '../auth/session.guard';
import type { SessionUser } from '../auth/session.service';

const { dashboardLayouts, userPreferences, habits, yearGoals } = schema;
const YearQuery = new ZodPipe(z.object({ year: z.coerce.number().int().min(2000).max(2100) }));
const GoalParams = new ZodPipe(z.object({ year: z.coerce.number().int().min(2000).max(2100), area: z.enum(GOAL_AREAS) }));
const LayoutQuery = new ZodPipe(z.object({ page: LayoutPage.default('home'), breakpoint: z.enum(BREAKPOINTS) }));
interface LayoutOf { page: string; breakpoint: Breakpoint }

@Controller()
export class HomeController {
  constructor(@Inject(DB) private readonly db: Db) {}

  // Version 0 means the default layout, which has no row.
  @Get('home/layout')
  async layout(@CurrentUser() u: SessionUser, @Query(LayoutQuery) q: LayoutOf) {
    const [row] = await this.db.select().from(dashboardLayouts).where(this.row(u, q));
    const first = q.page === 'home' ? defaultLayout((await this.preferences(u)).app) : pageLayout(q.page, q.breakpoint);
    return { layout: normalizeLayout(currentLayout(row?.layout) ?? first, q.page), version: row?.version ?? 0 };
  }

  /** What someone changed on the other pages, for the app's layout to hand to each page. */
  @Get('page-layouts')
  layouts(@CurrentUser() u: SessionUser): Promise<PageLayoutRow[]> {
    return this.db.select({ page: dashboardLayouts.page, breakpoint: dashboardLayouts.breakpoint, layout: dashboardLayouts.layout, version: dashboardLayouts.version })
      .from(dashboardLayouts).where(and(eq(dashboardLayouts.userId, u.id), ne(dashboardLayouts.page, 'home'))) as Promise<PageLayoutRow[]>;
  }

  @Put('home/layout')
  async save(@CurrentUser() u: SessionUser, @Query(LayoutQuery) q: LayoutOf, @Body(new ZodPipe(HomeLayoutSave)) body: z.infer<typeof HomeLayoutSave>) {
    const layout = normalizeLayout(body.layout, q.page);
    const version = body.baseVersion + 1;
    const [row] = body.baseVersion === 0
      ? await this.db.insert(dashboardLayouts).values({ userId: u.id, ...q, layout, version }).onConflictDoNothing().returning()
      : await this.db.update(dashboardLayouts).set({ layout, version, updatedAt: new Date() }).where(and(this.row(u, q), eq(dashboardLayouts.version, body.baseVersion))).returning();
    if (!row) throw new ConflictException({ code: 'conflict', message: 'This layout changed somewhere else. Showing the latest.', details: await this.layout(u, q) });
    return { layout, version };
  }

  @Delete('home/layout') @HttpCode(204)
  async reset(@CurrentUser() u: SessionUser, @Query(LayoutQuery) q: LayoutOf) {
    await this.db.delete(dashboardLayouts).where(this.row(u, q));
  }

  private row(u: SessionUser, q: LayoutOf) {
    return and(eq(dashboardLayouts.userId, u.id), eq(dashboardLayouts.page, q.page), eq(dashboardLayouts.breakpoint, q.breakpoint));
  }

  @Get('preferences')
  async preferences(@CurrentUser() u: SessionUser): Promise<Preferences> {
    const [row] = await this.db.select({ waterHabitId: userPreferences.waterHabitId, waterBottleMl: userPreferences.waterBottleMl, calendar: userPreferences.calendar, app: userPreferences.app })
      .from(userPreferences).where(eq(userPreferences.userId, u.id));
    return { waterHabitId: row?.waterHabitId ?? null, waterBottleMl: row?.waterBottleMl ?? 500, calendar: (row?.calendar as CalendarSettings | null) ?? CALENDAR_DEFAULTS, app: { ...APP_DEFAULTS, ...(row?.app as AppSettings | null) } };
  }

  @Put('preferences')
  async setPreferences(@CurrentUser() u: SessionUser, @Body(new ZodPipe(PreferencesPatch)) body: z.infer<typeof PreferencesPatch>): Promise<Preferences> {
    if (body.waterHabitId) {
      const [habit] = await this.db.select({ kind: habits.kind }).from(habits)
        .where(and(eq(habits.id, body.waterHabitId), eq(habits.userId, u.id), isNull(habits.deletedAt)));
      if (habit?.kind !== 'amount') throw new BadRequestException({ code: 'bad_request', message: 'Water needs one of your amount habits' });
    }
    const { calendar: patch, app: appPatch, ...rest } = body;
    // Only the changed settings are sent, so a tab opened earlier can't put its old ones back.
    const now = await this.preferences(u);
    const calendar = patch && new ZodPipe(CalendarSettings).transform({ ...now.calendar, ...patch });
    const app = appPatch && { ...now.app, ...appPatch, looks: { ...now.app.looks, ...appPatch.looks } };
    const values = { ...rest, ...(calendar && { calendar }), ...(app && { app }), updatedAt: new Date() };
    await this.db.insert(userPreferences).values({ userId: u.id, ...values }).onConflictDoUpdate({ target: userPreferences.userId, set: values });
    return this.preferences(u);
  }

  @Get('year-goals')
  goals(@CurrentUser() u: SessionUser, @Query(YearQuery) q: { year: number }): Promise<YearGoal[]> {
    return this.db.select({ area: yearGoals.area, year: yearGoals.year, title: yearGoals.title, target: yearGoals.target }).from(yearGoals)
      .where(and(eq(yearGoals.userId, u.id), eq(yearGoals.year, q.year)));
  }

  @Put('year-goals/:year/:area')
  async saveGoal(@CurrentUser() u: SessionUser, @Param(GoalParams) p: { year: number; area: YearGoal['area'] }, @Body(new ZodPipe(YearGoalSave)) b: z.infer<typeof YearGoalSave>): Promise<YearGoal> {
    const values = { title: b.title, target: b.target, updatedAt: new Date() };
    await this.db.insert(yearGoals).values({ userId: u.id, year: p.year, area: p.area, ...values })
      .onConflictDoUpdate({ target: [yearGoals.userId, yearGoals.year, yearGoals.area], set: values });
    return { area: p.area, year: p.year, title: b.title, target: b.target };
  }

  @Delete('year-goals/:year/:area') @HttpCode(204)
  async removeGoal(@CurrentUser() u: SessionUser, @Param(GoalParams) p: { year: number; area: YearGoal['area'] }) {
    await this.db.delete(yearGoals).where(and(eq(yearGoals.userId, u.id), eq(yearGoals.year, p.year), eq(yearGoals.area, p.area)));
  }
}
