import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { AreaCreate, AreaPatch, ProjectCreate, RoutineCreate, RoutineDone, RoutinePatch, RoutineUndoDone, TaskComplete, TaskCreate, TaskPatch } from '@lifeos/shared';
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
    const [routines, areas] = await Promise.all([this.tasks.listRoutines(u.id), this.tasks.listAreas(u.id)]);
    return { routines, areas };
  }

  @Post('routines')
  createRoutine(@CurrentUser() u: SessionUser, @Body(new ZodPipe(RoutineCreate)) body: RoutineCreate) {
    return this.tasks.createRoutine(u.id, body);
  }

  @Patch('routines/:id')
  updateRoutine(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string, @Body(new ZodPipe(RoutinePatch)) body: RoutinePatch) {
    return this.tasks.updateRoutine(u.id, id, body);
  }

  @Post('routines/:id/done') @HttpCode(200)
  routineDone(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string, @Body(new ZodPipe(RoutineDone)) body: z.infer<typeof RoutineDone>) {
    return this.tasks.routineDone(u.id, id, body.today);
  }

  @Post('routines/:id/undo-done') @HttpCode(200)
  undoRoutineDone(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string, @Body(new ZodPipe(RoutineUndoDone)) body: z.infer<typeof RoutineUndoDone>) {
    return this.tasks.undoRoutineDone(u.id, id, body.day, body.movedTo);
  }

  @Get('routines/:id/log')
  async routineLog(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string) {
    return { days: await this.tasks.routineLog(u.id, id) };
  }

  @Delete('routines/:id') @HttpCode(204)
  removeRoutine(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string) {
    return this.tasks.removeRoutine(u.id, id);
  }

  @Post('routine-areas')
  createArea(@CurrentUser() u: SessionUser, @Body(new ZodPipe(AreaCreate)) body: AreaCreate) {
    return this.tasks.createArea(u.id, body);
  }

  @Patch('routine-areas/:id')
  updateArea(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string, @Body(new ZodPipe(AreaPatch)) body: AreaPatch) {
    return this.tasks.updateArea(u.id, id, body);
  }

  @Delete('routine-areas/:id') @HttpCode(204)
  removeArea(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string) {
    return this.tasks.removeArea(u.id, id);
  }
}
