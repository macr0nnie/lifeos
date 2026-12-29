DROP INDEX "note_versions_project_idx";--> statement-breakpoint
ALTER TABLE "note_versions" ALTER COLUMN "project_id" DROP NOT NULL;--> statement-breakpoint
CREATE INDEX "note_versions_project_idx" ON "note_versions" USING btree ("user_id","project_id","path","created_at");