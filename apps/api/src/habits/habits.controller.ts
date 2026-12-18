import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { HabitCreate, HabitDaySet, HabitPatch, RestDaySet } from '@lifeos/shared';
import { z } from 'zod';
import { ZodPipe } from '../common/zod.pipe';
import { CurrentUser } from '../auth/session.guard';
import type { SessionUser } from '../auth/session.service';
import { HabitsService } from './habits.service';

const IdParam = new ParseUUIDPipe();
const DateParam = new ZodPipe(z.iso.date());
const TodayQuery = new ZodPipe(z.object({ today: z.iso.date() }));

@Controller()
export class HabitsController {
  constructor(private readonly habits: HabitsService) {}

  @Get('habits')
  list(@CurrentUser() u: SessionUser, @Query(TodayQuery) q: { today: string }) {
    return this.habits.list(u.id, q.today);
  }

  @Post('habits')
  create(@CurrentUser() u: SessionUser, @Body(new ZodPipe(HabitCreate)) body: HabitCreate) {
    return this.habits.create(u.id, body);
  }

  @Patch('habits/:id')
  update(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string, @Body(new ZodPipe(HabitPatch)) body: HabitPatch) {
    return this.habits.update(u.id, id, body);
  }

  @Delete('habits/:id') @HttpCode(204)
  remove(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string) {
    return this.habits.remove(u.id, id);
  }

  @Put('habits/:id/days/:date')
  setDay(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string, @Param('date', DateParam) date: string, @Body(new ZodPipe(HabitDaySet)) body: z.infer<typeof HabitDaySet>) {
    return this.habits.setDay(u.id, id, date, body.value, body.stepsDone, body.today);
  }

  @Put('rest-days/:date')
  addRest(@CurrentUser() u: SessionUser, @Param('date', DateParam) date: string, @Body(new ZodPipe(RestDaySet)) body: z.infer<typeof RestDaySet>) {
    return this.habits.setRest(u.id, date, body.today, true);
  }

  @Delete('rest-days/:date')
  removeRest(@CurrentUser() u: SessionUser, @Param('date', DateParam) date: string, @Query(TodayQuery) q: { today: string }) {
    return this.habits.setRest(u.id, date, q.today, false);
  }
}
