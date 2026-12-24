CREATE TABLE "routine_areas" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"name" text NOT NULL,
	"icon" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "routine_log" (
	"routine_id" uuid NOT NULL,
	"done_on" date NOT NULL,
	CONSTRAINT "routine_log_routine_id_done_on_pk" PRIMARY KEY("routine_id","done_on")
);
--> statement-breakpoint
ALTER TABLE "routines" ADD COLUMN "area_id" uuid;--> statement-breakpoint
ALTER TABLE "routines" ADD COLUMN "weekdays" smallint[];--> statement-breakpoint
ALTER TABLE "routines" ADD COLUMN "month_day" smallint;--> statement-breakpoint
ALTER TABLE "routines" ADD COLUMN "moved_to" date;--> statement-breakpoint
ALTER TABLE "routine_areas" ADD CONSTRAINT "routine_areas_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "routine_log" ADD CONSTRAINT "routine_log_routine_id_routines_id_fk" FOREIGN KEY ("routine_id") REFERENCES "public"."routines"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "routine_areas_user_idx" ON "routine_areas" USING btree ("user_id");--> statement-breakpoint
ALTER TABLE "routines" ADD CONSTRAINT "routines_area_id_routine_areas_id_fk" FOREIGN KEY ("area_id") REFERENCES "public"."routine_areas"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
INSERT INTO "routine_log" ("routine_id", "done_on") SELECT "id", "last_done_on" FROM "routines" WHERE "last_done_on" IS NOT NULL;
