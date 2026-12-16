CREATE TABLE "board_items" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text,
	"team_id" text,
	"kind" text NOT NULL,
	"task_id" text,
	"text" text,
	"color" text,
	"size" text,
	"version" integer DEFAULT 1 NOT NULL,
	"x" double precision NOT NULL,
	"y" double precision NOT NULL,
	"width" real,
	"height" real,
	"created_at" text NOT NULL,
	"updated_at" text NOT NULL,
	CONSTRAINT "board_items_owner_check" CHECK (("board_items"."user_id" IS NULL) <> ("board_items"."team_id" IS NULL)),
	CONSTRAINT "board_items_kind_check" CHECK ("board_items"."kind" IN ('task', 'text', 'stamp')),
	CONSTRAINT "board_items_task_check" CHECK (("board_items"."kind" = 'task') = ("board_items"."task_id" IS NOT NULL) AND ("board_items"."kind" IN ('text', 'stamp')) = ("board_items"."text" IS NOT NULL)),
	CONSTRAINT "board_items_size_check" CHECK ("board_items"."size" IS NULL OR ("board_items"."kind" = 'stamp' AND "board_items"."size" IN ('s', 'm', 'l', 'xl'))),
	CONSTRAINT "board_items_color_check" CHECK (("board_items"."kind" = 'stamp') = ("board_items"."color" IS NOT NULL) AND ("board_items"."color" IS NULL OR "board_items"."color" IN ('gray', 'red', 'orange', 'amber', 'green', 'teal', 'blue', 'violet')))
);
--> statement-breakpoint
CREATE TABLE "board_stamps" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"label" text NOT NULL,
	"color" text NOT NULL,
	"created_at" text NOT NULL,
	CONSTRAINT "board_stamps_color_check" CHECK ("board_stamps"."color" IN ('gray', 'red', 'orange', 'amber', 'green', 'teal', 'blue', 'violet')),
	CONSTRAINT "board_stamps_label_check" CHECK (char_length("board_stamps"."label") BETWEEN 1 AND 32)
);
--> statement-breakpoint
CREATE TABLE "board_versions" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text,
	"team_id" text,
	"number" integer NOT NULL,
	"created_at" text NOT NULL,
	CONSTRAINT "board_versions_owner_check" CHECK (("board_versions"."user_id" IS NULL) <> ("board_versions"."team_id" IS NULL))
);
--> statement-breakpoint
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
ALTER TABLE "board_items" ADD CONSTRAINT "board_items_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "board_items" ADD CONSTRAINT "board_items_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "board_items" ADD CONSTRAINT "board_items_task_id_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."tasks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "board_stamps" ADD CONSTRAINT "board_stamps_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "board_versions" ADD CONSTRAINT "board_versions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "board_versions" ADD CONSTRAINT "board_versions_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "board_views" ADD CONSTRAINT "board_views_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "board_views" ADD CONSTRAINT "board_views_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "board_items_user_task" ON "board_items" USING btree ("user_id","version","task_id") WHERE "board_items"."user_id" IS NOT NULL AND "board_items"."task_id" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "board_items_team_task" ON "board_items" USING btree ("team_id","version","task_id") WHERE "board_items"."team_id" IS NOT NULL AND "board_items"."task_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "board_items_task" ON "board_items" USING btree ("task_id");--> statement-breakpoint
CREATE UNIQUE INDEX "board_stamps_user_stamp" ON "board_stamps" USING btree ("user_id","label","color");--> statement-breakpoint
CREATE UNIQUE INDEX "board_versions_user_number" ON "board_versions" USING btree ("user_id","number");--> statement-breakpoint
CREATE UNIQUE INDEX "board_versions_team_number" ON "board_versions" USING btree ("team_id","number");--> statement-breakpoint
CREATE UNIQUE INDEX "board_views_personal" ON "board_views" USING btree ("user_id") WHERE "board_views"."team_id" IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "board_views_team" ON "board_views" USING btree ("user_id","team_id") WHERE "board_views"."team_id" IS NOT NULL;