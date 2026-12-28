ALTER TABLE "projects" ADD COLUMN "tracking" text DEFAULT 'board' NOT NULL;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "ticket_type" text;