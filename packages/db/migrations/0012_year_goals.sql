CREATE TABLE "year_goals" (
	"user_id" uuid NOT NULL,
	"year" smallint NOT NULL,
	"area" text NOT NULL,
	"title" text NOT NULL,
	"target" integer,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "year_goals_user_id_year_area_pk" PRIMARY KEY("user_id","year","area")
);
--> statement-breakpoint
ALTER TABLE "year_goals" ADD CONSTRAINT "year_goals_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;