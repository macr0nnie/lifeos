CREATE TABLE "sale_events" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"name" text NOT NULL,
	"starts_on" date,
	"ends_on" date,
	"stores" text[] DEFAULT '{}'::text[] NOT NULL,
	"recurrence" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "wish_alerts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"item_id" uuid NOT NULL,
	"rule" text NOT NULL,
	"price_cents" integer,
	"message" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"read_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "wish_price_history" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"item_id" uuid NOT NULL,
	"checked_at" timestamp with time zone DEFAULT now() NOT NULL,
	"price_cents" integer NOT NULL,
	"currency" text NOT NULL,
	"source" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "sale_events" ADD CONSTRAINT "sale_events_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wish_alerts" ADD CONSTRAINT "wish_alerts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wish_alerts" ADD CONSTRAINT "wish_alerts_item_id_wish_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."wish_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wish_price_history" ADD CONSTRAINT "wish_price_history_item_id_wish_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."wish_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "wish_alerts_user_idx" ON "wish_alerts" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "wish_price_history_item_idx" ON "wish_price_history" USING btree ("item_id","checked_at");