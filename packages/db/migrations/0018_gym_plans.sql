-- IF (NOT) EXISTS: a database that ran the Health branch before it was merged already has these.
CREATE TABLE IF NOT EXISTS "gym_plans" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"title" text NOT NULL,
	"focus" text,
	"youtube_id" text,
	"file_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "gym_plans_one_source" CHECK (num_nonnulls("gym_plans"."youtube_id", "gym_plans"."file_id") = 1)
);
--> statement-breakpoint
ALTER TABLE "habits" ADD COLUMN IF NOT EXISTS "on_health" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "habits" ADD COLUMN IF NOT EXISTS "auto_from" text;--> statement-breakpoint
ALTER TABLE "gym_plans" DROP CONSTRAINT IF EXISTS "gym_plans_user_id_users_id_fk", ADD CONSTRAINT "gym_plans_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gym_plans" DROP CONSTRAINT IF EXISTS "gym_plans_file_id_attachments_id_fk", ADD CONSTRAINT "gym_plans_file_id_attachments_id_fk" FOREIGN KEY ("file_id") REFERENCES "public"."attachments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "gym_plans_user_idx" ON "gym_plans" USING btree ("user_id");