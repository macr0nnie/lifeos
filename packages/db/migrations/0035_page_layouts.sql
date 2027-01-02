ALTER TABLE "dashboard_layouts" ADD COLUMN "page" text DEFAULT 'home' NOT NULL;--> statement-breakpoint
ALTER TABLE "dashboard_layouts" DROP CONSTRAINT "dashboard_layouts_user_id_breakpoint_pk";--> statement-breakpoint
ALTER TABLE "dashboard_layouts" ADD CONSTRAINT "dashboard_layouts_user_id_page_breakpoint_pk" PRIMARY KEY("user_id","page","breakpoint");