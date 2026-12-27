-- IF NOT EXISTS: a database that ran the wish list branch before it was merged already has these.
ALTER TABLE "wish_items" ADD COLUMN IF NOT EXISTS "image_url" text;--> statement-breakpoint
ALTER TABLE "wish_items" ADD COLUMN IF NOT EXISTS "availability" text;--> statement-breakpoint
ALTER TABLE "wish_items" ADD COLUMN IF NOT EXISTS "category" text;--> statement-breakpoint
ALTER TABLE "wish_items" ADD COLUMN IF NOT EXISTS "priority" text DEFAULT 'Medium' NOT NULL;--> statement-breakpoint
ALTER TABLE "wish_items" ADD COLUMN IF NOT EXISTS "savings_target" integer;--> statement-breakpoint
ALTER TABLE "wish_items" ADD COLUMN IF NOT EXISTS "saved_cents" integer DEFAULT 0 NOT NULL;