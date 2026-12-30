ALTER TABLE "projects" ADD COLUMN "sections" jsonb;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "shelved" boolean DEFAULT false NOT NULL;