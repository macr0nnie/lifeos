CREATE TABLE "data_key_check" (
	"word" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "password_credentials" DROP CONSTRAINT "password_credentials_username_unique";--> statement-breakpoint
ALTER TABLE "habit_days" DROP CONSTRAINT "habit_days_value_nonneg";--> statement-breakpoint
ALTER TABLE "mood_checkins" DROP CONSTRAINT "mood_scale";--> statement-breakpoint
DROP INDEX "media_items_source_idx";--> statement-breakpoint
DROP INDEX "projects_user_name_uq";--> statement-breakpoint
DROP INDEX "tasks_source_idx";--> statement-breakpoint
DROP INDEX "transactions_import_key_uq";--> statement-breakpoint
DROP INDEX "word_rules_user_word_uq";--> statement-breakpoint
DROP INDEX "note_versions_project_idx";--> statement-breakpoint
ALTER TABLE "attachments" ALTER COLUMN "size_bytes" SET DATA TYPE text;--> statement-breakpoint
ALTER TABLE "daily_metrics" ALTER COLUMN "value" SET DATA TYPE text;--> statement-breakpoint
ALTER TABLE "envelope_limits" ALTER COLUMN "limit_cents" SET DATA TYPE text;--> statement-breakpoint
ALTER TABLE "envelopes" ALTER COLUMN "limit_cents" SET DATA TYPE text;--> statement-breakpoint
ALTER TABLE "goal_deposits" ALTER COLUMN "amount_cents" SET DATA TYPE text;--> statement-breakpoint
ALTER TABLE "habit_days" ALTER COLUMN "value" SET DATA TYPE text;--> statement-breakpoint
ALTER TABLE "habits" ALTER COLUMN "target" SET DATA TYPE text;--> statement-breakpoint
ALTER TABLE "habits" ALTER COLUMN "target" SET DEFAULT 1;--> statement-breakpoint
ALTER TABLE "habits" ALTER COLUMN "step" SET DATA TYPE text;--> statement-breakpoint
ALTER TABLE "media_items" ALTER COLUMN "progress" SET DATA TYPE text;--> statement-breakpoint
ALTER TABLE "media_items" ALTER COLUMN "total" SET DATA TYPE text;--> statement-breakpoint
ALTER TABLE "media_items" ALTER COLUMN "rating" SET DATA TYPE text;--> statement-breakpoint
ALTER TABLE "media_items" ALTER COLUMN "year" SET DATA TYPE text;--> statement-breakpoint
ALTER TABLE "mood_checkins" ALTER COLUMN "hour" SET DATA TYPE text;--> statement-breakpoint
ALTER TABLE "mood_checkins" ALTER COLUMN "energy" SET DATA TYPE text;--> statement-breakpoint
ALTER TABLE "mood_checkins" ALTER COLUMN "pleasant" SET DATA TYPE text;--> statement-breakpoint
ALTER TABLE "recipes" ALTER COLUMN "rating" SET DATA TYPE text;--> statement-breakpoint
ALTER TABLE "savings_goals" ALTER COLUMN "target_cents" SET DATA TYPE text;--> statement-breakpoint
ALTER TABLE "savings_goals" ALTER COLUMN "have_cents" SET DATA TYPE text;--> statement-breakpoint
ALTER TABLE "screen_usage_days" ALTER COLUMN "total_seconds" SET DATA TYPE text;--> statement-breakpoint
ALTER TABLE "subscriptions" ALTER COLUMN "amount_cents" SET DATA TYPE text;--> statement-breakpoint
ALTER TABLE "tasks" ALTER COLUMN "estimate_minutes" SET DATA TYPE text;--> statement-breakpoint
ALTER TABLE "transactions" ALTER COLUMN "amount_cents" SET DATA TYPE text;--> statement-breakpoint
ALTER TABLE "user_preferences" ALTER COLUMN "water_bottle_ml" SET DATA TYPE text;--> statement-breakpoint
ALTER TABLE "user_preferences" ALTER COLUMN "water_bottle_ml" SET DEFAULT 500;--> statement-breakpoint
ALTER TABLE "user_preferences" ALTER COLUMN "study_days_goal" SET DATA TYPE text;--> statement-breakpoint
ALTER TABLE "user_preferences" ALTER COLUMN "study_days_goal" SET DEFAULT 4;--> statement-breakpoint
ALTER TABLE "wish_alerts" ALTER COLUMN "price_cents" SET DATA TYPE text;--> statement-breakpoint
ALTER TABLE "wish_items" ALTER COLUMN "price_cents" SET DATA TYPE text;--> statement-breakpoint
ALTER TABLE "wish_items" ALTER COLUMN "target_cents" SET DATA TYPE text;--> statement-breakpoint
ALTER TABLE "wish_items" ALTER COLUMN "savings_target" SET DATA TYPE text;--> statement-breakpoint
ALTER TABLE "wish_items" ALTER COLUMN "saved_cents" SET DATA TYPE text;--> statement-breakpoint
ALTER TABLE "wish_price_history" ALTER COLUMN "price_cents" SET DATA TYPE text;--> statement-breakpoint
ALTER TABLE "year_goals" ALTER COLUMN "target" SET DATA TYPE text;--> statement-breakpoint
CREATE INDEX "projects_user_idx" ON "projects" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "word_rules_user_idx" ON "word_rules" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "note_versions_project_idx" ON "note_versions" USING btree ("user_id","project_id","created_at");