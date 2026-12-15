CREATE TABLE "board_items" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text,
	"team_id" text,
	"kind" text NOT NULL,
	"task_id" text,
	"text" text,
	"x" double precision NOT NULL,
	"y" double precision NOT NULL,
	"created_at" text NOT NULL,
	"updated_at" text NOT NULL,
	CONSTRAINT "board_items_owner_check" CHECK (("board_items"."user_id" IS NULL) <> ("board_items"."team_id" IS NULL)),
	CONSTRAINT "board_items_kind_check" CHECK ("board_items"."kind" IN ('task', 'text')),
	CONSTRAINT "board_items_task_check" CHECK (("board_items"."kind" = 'task') = ("board_items"."task_id" IS NOT NULL) AND ("board_items"."kind" = 'text') = ("board_items"."text" IS NOT NULL))
);
--> statement-breakpoint
ALTER TABLE "board_items" ADD CONSTRAINT "board_items_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "board_items" ADD CONSTRAINT "board_items_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "board_items" ADD CONSTRAINT "board_items_task_id_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."tasks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "board_items_user_task" ON "board_items" USING btree ("user_id","task_id") WHERE "board_items"."user_id" IS NOT NULL AND "board_items"."task_id" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "board_items_team_task" ON "board_items" USING btree ("team_id","task_id") WHERE "board_items"."team_id" IS NOT NULL AND "board_items"."task_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "board_items_task" ON "board_items" USING btree ("task_id");