ALTER TABLE "task_comments" ADD COLUMN "author_user_id" text;--> statement-breakpoint
ALTER TABLE "task_comments" ADD COLUMN "agent_label" text;--> statement-breakpoint
ALTER TABLE "task_comments" ADD COLUMN "author_nickname" text;--> statement-breakpoint
ALTER TABLE "task_comments" ADD CONSTRAINT "task_comments_author_user_id_users_id_fk" FOREIGN KEY ("author_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;