-- IF NOT EXISTS: a database that ran the Downtime branch before it was merged already has these.
ALTER TABLE "media_items" ADD COLUMN IF NOT EXISTS "year" smallint;--> statement-breakpoint
ALTER TABLE "media_items" ADD COLUMN IF NOT EXISTS "summary" text;