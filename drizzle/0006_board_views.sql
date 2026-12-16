CREATE TABLE "board_views" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"team_id" text,
	"x" double precision NOT NULL,
	"y" double precision NOT NULL,
	"zoom" double precision NOT NULL,
	"updated_at" text NOT NULL,
	CONSTRAINT "board_views_zoom_check" CHECK ("board_views"."zoom" > 0)
);
--> statement-breakpoint
ALTER TABLE "board_views" ADD CONSTRAINT "board_views_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "board_views" ADD CONSTRAINT "board_views_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "board_views_personal" ON "board_views" USING btree ("user_id") WHERE "board_views"."team_id" IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "board_views_team" ON "board_views" USING btree ("user_id","team_id") WHERE "board_views"."team_id" IS NOT NULL;