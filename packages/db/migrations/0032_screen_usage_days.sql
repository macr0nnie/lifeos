-- Existing preview installations already have this table with its data.
CREATE TABLE IF NOT EXISTS "screen_usage_days" (
	"user_id" uuid NOT NULL,
	"date" date NOT NULL,
	"time_zone" text NOT NULL,
	"observed_at" timestamp with time zone NOT NULL,
	"apps" jsonb NOT NULL,
	"total_seconds" integer NOT NULL,
	CONSTRAINT "screen_usage_days_user_id_date_pk" PRIMARY KEY("user_id","date")
);
--> statement-breakpoint
DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conrelid = 'public.screen_usage_days'::regclass
      AND conname = 'screen_usage_days_user_id_users_id_fk'
  ) THEN
    ALTER TABLE "screen_usage_days" ADD CONSTRAINT "screen_usage_days_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
  END IF;
END $$;