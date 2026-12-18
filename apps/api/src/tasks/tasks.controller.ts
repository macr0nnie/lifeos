import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { ProjectCreate, RoutineCreate, RoutineDone, RoutinePatch, TaskComplete, TaskCreate, TaskPatch } from '@lifeos/shared';
import type { z } from 'zod';
import { ZodPipe } from '../common/zod.pipe';
import { CurrentUser } from '../auth/session.guard';
import type { SessionUser } from '../auth/session.service';
import { TasksService } from './tasks.service';

const IdParam = new ParseUUIDPipe();

@Controller()
export class TasksController {
  constructor(private readonly tasks: TasksService) {}

  @Get('tasks')
  async list(@CurrentUser() u: SessionUser) {
    return { tasks: await this.tasks.list(u.id) };
  }

  @Post('tasks')
  create(@CurrentUser() u: SessionUser, @Body(new ZodPipe(TaskCreate)) body: TaskCreate) {
    return this.tasks.create(u.id, body);
  }

  @Patch('tasks/:id')
  update(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string, @Body(new ZodPipe(TaskPatch)) body: TaskPatch) {
    return this.tasks.update(u.id, id, body);
  }

  @Delete('tasks/:id') @HttpCode(204)
  remove(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string) {
    return this.tasks.remove(u.id, id);
  }

  @Post('tasks/:id/complete') @HttpCode(200)
  complete(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string, @Body(new ZodPipe(TaskComplete)) body: z.infer<typeof TaskComplete>) {
    return this.tasks.complete(u.id, id, body.today);
  }

  @Post('tasks/:id/reopen') @HttpCode(200)
  reopen(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string) {
    return this.tasks.reopen(u.id, id);
  }

  @Get('projects')
  async projects(@CurrentUser() u: SessionUser) {
    return { projects: await this.tasks.listProjects(u.id) };
  }

  @Post('projects')
  createProject(@CurrentUser() u: SessionUser, @Body(new ZodPipe(ProjectCreate)) body: z.infer<typeof ProjectCreate>) {
    return this.tasks.createProject(u.id, body);
  }

  @Get('routines')
  async routines(@CurrentUser() u: SessionUser) {
    return { routines: await this.tasks.listRoutines(u.id) };
  }

  @Post('routines')
  createRoutine(@CurrentUser() u: SessionUser, @Body(new ZodPipe(RoutineCreate)) body: z.infer<typeof RoutineCreate>) {
    return this.tasks.saveRoutine(u.id, body.id, body, true);
  }

  @Patch('routines/:id')
  updateRoutine(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string, @Body(new ZodPipe(RoutinePatch)) body: z.infer<typeof RoutinePatch>) {
    return this.tasks.saveRoutine(u.id, id, body);
  }

  @Post('routines/:id/done') @HttpCode(200)
  routineDone(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string, @Body(new ZodPipe(RoutineDone)) body: z.infer<typeof RoutineDone>) {
    return this.tasks.saveRoutine(u.id, id, { lastDoneOn: body.today });
  }

  @Delete('routines/:id') @HttpCode(204)
  removeRoutine(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string) {
    return this.tasks.removeRoutine(u.id, id);
  }
}
