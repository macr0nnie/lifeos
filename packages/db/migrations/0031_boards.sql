CREATE TABLE "boards" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"project_id" uuid,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "boards_project_id_unique" UNIQUE("project_id")
);
--> statement-breakpoint
CREATE TABLE "pins" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"board_id" uuid NOT NULL,
	"file_id" uuid NOT NULL,
	"title" text NOT NULL,
	"url" text,
	"note" text,
	"tags" text[] DEFAULT '{}'::text[] NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pins_file_id_unique" UNIQUE("file_id")
);
--> statement-breakpoint
ALTER TABLE "boards" ADD CONSTRAINT "boards_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "boards" ADD CONSTRAINT "boards_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pins" ADD CONSTRAINT "pins_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pins" ADD CONSTRAINT "pins_board_id_boards_id_fk" FOREIGN KEY ("board_id") REFERENCES "public"."boards"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pins" ADD CONSTRAINT "pins_file_id_attachments_id_fk" FOREIGN KEY ("file_id") REFERENCES "public"."attachments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "boards_user_idx" ON "boards" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "pins_user_idx" ON "pins" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "pins_board_idx" ON "pins" USING btree ("board_id");--> statement-breakpoint
-- Each project's vision board becomes a board linked to it, with every picture on it.
INSERT INTO "boards" ("id", "user_id", "project_id", "name", "created_at")
SELECT gen_random_uuid(), p."user_id", p."id", p."name", min(a."created_at")
FROM "projects" p JOIN "attachments" a ON a."entity" = 'project_pin' AND a."entity_id" = p."id" AND a."user_id" = p."user_id"
GROUP BY p."id";--> statement-breakpoint
INSERT INTO "pins" ("id", "user_id", "board_id", "file_id", "title", "created_at")
SELECT a."id", a."user_id", b."id", a."id", coalesce(nullif(regexp_replace(a."file_name", '\.\w+$', ''), ''), 'Picture'), a."created_at"
FROM "attachments" a JOIN "boards" b ON b."project_id" = a."entity_id" AND b."user_id" = a."user_id"
WHERE a."entity" = 'project_pin';--> statement-breakpoint
UPDATE "attachments" SET "entity" = 'pin', "entity_id" = "id" WHERE "id" IN (SELECT "file_id" FROM "pins");
