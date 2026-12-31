import { Global, Module, type DynamicModule } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import type { Db } from '@lifeos/db';
import { CONFIG, DB, type Config } from './config';
import { ErrorFilter } from './common/error.filter';
import { ChangesController, ChangesInterceptor } from './common/changes';
import { IdempotencyInterceptor } from './common/idempotency.interceptor';
import { OriginGuard } from './common/origin.guard';
import { AccountController } from './account/account.controller';
import { GoogleController } from './auth/google.controller';
import { AuthController } from './auth/auth.controller';
import { AuthService } from './auth/auth.service';
import { SessionGuard } from './auth/session.guard';
import { SessionService } from './auth/session.service';
import { HealthController } from './health/health.controller';
import { HabitsController } from './habits/habits.controller';
import { HabitsService } from './habits/habits.service';
import { TasksController } from './tasks/tasks.controller';
import { TasksService } from './tasks/tasks.service';
import { XpController } from './xp/xp.controller';
import { HomeController } from './home/home.controller';
import { ResetController } from './reset/reset.controller';
import { CalendarController } from './calendar/calendar.controller';
import { MoneyController } from './money/money.controller';
import { GithubIssuesService } from './projects/github-issues.service';
import { ProjectsController } from './projects/projects.controller';
import { ProjectTablesController } from './projects/project-tables.controller';
import { ProjectNotesController } from './projects/project-notes.controller';
import { BoardsController } from './boards/boards.controller';
import { ContentController } from './life/content.controller';
import { LearningController } from './life/learning.controller';
import { HealthDataController } from './life/health.controller';
import { GymPlansController } from './life/gym-plans.controller';
import { GroceriesController } from './life/groceries.controller';
import { MealsController } from './life/meals.controller';
import { PricesController } from './prices/prices.controller';
import { VaultFiles } from './vault/vault-files';
import { VaultNotesController } from './vault/vault-notes.controller';
import { VaultController } from './vault/vault.controller';
import { PriceService } from './prices/price.service';
import { ConnectionsController } from './connections/connections.controller';
import { ConnectionsService } from './connections/connections.service';
import { DriveService } from './connections/drive';
import { DriveNotes } from './projects/drive-notes';
import { DriveNotesController } from './projects/drive-notes.controller';
import { SignInService } from './connections/sign-in.service';
import { DowntimeController } from './downtime/downtime.controller';
import { SearchController } from './search/search.controller';
import { MobileController } from './mobile/mobile.controller';
import { MobileHealthController } from './mobile/health.controller';
import { MobileScreenTimeController, ScreenTimeController } from './mobile/screen-time.controller';

/** Built with the config and database passed in, so tests can use their own. */
@Global()
@Module({})
export class AppModule {
  static create(cfg: Config, db: Db): DynamicModule {
    return {
      module: AppModule,
      imports: [ThrottlerModule.forRoot([{ name: 'default', ttl: 60_000, limit: 300 }])],
      controllers: [HealthController, AuthController, GoogleController, AccountController, TasksController, HabitsController, XpController, HomeController, ResetController, CalendarController, MoneyController, ProjectsController, BoardsController, ProjectNotesController, ProjectTablesController,
        ContentController, LearningController, HealthDataController, GymPlansController, MealsController, GroceriesController, PricesController, VaultNotesController, DriveNotesController, VaultController, ConnectionsController, DowntimeController, SearchController, ChangesController, MobileController, MobileHealthController, MobileScreenTimeController, ScreenTimeController],
      providers: [
        { provide: CONFIG, useValue: cfg },
        { provide: DB, useValue: db },
        SessionService,
        AuthService,
        TasksService,
        HabitsService,
        PriceService,
        ConnectionsService,
        DriveService,
        DriveNotes,
        VaultFiles,
        SignInService,
        GithubIssuesService,
        { provide: APP_FILTER, useClass: ErrorFilter },
        { provide: APP_GUARD, useClass: ThrottlerGuard },
        { provide: APP_GUARD, useClass: OriginGuard },
        { provide: APP_GUARD, useClass: SessionGuard },
        { provide: APP_INTERCEPTOR, useClass: IdempotencyInterceptor },
        { provide: APP_INTERCEPTOR, useClass: ChangesInterceptor }, // after the one above, so a replayed save is not counted again
      ],
      exports: [CONFIG, DB, SessionService],
    };
  }
}
