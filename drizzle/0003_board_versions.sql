CREATE TABLE "board_versions" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text,
	"team_id" text,
	"number" integer NOT NULL,
	"created_at" text NOT NULL,
	CONSTRAINT "board_versions_owner_check" CHECK (("board_versions"."user_id" IS NULL) <> ("board_versions"."team_id" IS NULL))
);
--> statement-breakpoint
ALTER TABLE "board_items" DROP CONSTRAINT "board_items_kind_check";--> statement-breakpoint
ALTER TABLE "board_items" DROP CONSTRAINT "board_items_task_check";--> statement-breakpoint
DROP INDEX "board_items_user_task";--> statement-breakpoint
DROP INDEX "board_items_team_task";--> statement-breakpoint
ALTER TABLE "board_items" ADD COLUMN "color" text;--> statement-breakpoint
ALTER TABLE "board_items" ADD COLUMN "version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "board_versions" ADD CONSTRAINT "board_versions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "board_versions" ADD CONSTRAINT "board_versions_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "board_versions_user_number" ON "board_versions" USING btree ("user_id","number");--> statement-breakpoint
CREATE UNIQUE INDEX "board_versions_team_number" ON "board_versions" USING btree ("team_id","number");--> statement-breakpoint
CREATE UNIQUE INDEX "board_items_user_task" ON "board_items" USING btree ("user_id","version","task_id") WHERE "board_items"."user_id" IS NOT NULL AND "board_items"."task_id" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "board_items_team_task" ON "board_items" USING btree ("team_id","version","task_id") WHERE "board_items"."team_id" IS NOT NULL AND "board_items"."task_id" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "board_items" ADD CONSTRAINT "board_items_color_check" CHECK (("board_items"."kind" = 'stamp') = ("board_items"."color" IS NOT NULL) AND ("board_items"."color" IS NULL OR "board_items"."color" IN ('gray', 'red', 'orange', 'amber', 'green', 'teal', 'blue', 'violet')));--> statement-breakpoint
ALTER TABLE "board_items" ADD CONSTRAINT "board_items_kind_check" CHECK ("board_items"."kind" IN ('task', 'text', 'stamp'));--> statement-breakpoint
ALTER TABLE "board_items" ADD CONSTRAINT "board_items_task_check" CHECK (("board_items"."kind" = 'task') = ("board_items"."task_id" IS NOT NULL) AND ("board_items"."kind" IN ('text', 'stamp')) = ("board_items"."text" IS NOT NULL));