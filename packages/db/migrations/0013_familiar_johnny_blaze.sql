ALTER TABLE "wish_items" ADD COLUMN "image_url" text;--> statement-breakpoint
ALTER TABLE "wish_items" ADD COLUMN "availability" text;--> statement-breakpoint
ALTER TABLE "wish_items" ADD COLUMN "category" text;--> statement-breakpoint
ALTER TABLE "wish_items" ADD COLUMN "priority" text DEFAULT 'Medium' NOT NULL;--> statement-breakpoint
ALTER TABLE "wish_items" ADD COLUMN "savings_target" integer;--> statement-breakpoint
ALTER TABLE "wish_items" ADD COLUMN "saved_cents" integer DEFAULT 0 NOT NULL;