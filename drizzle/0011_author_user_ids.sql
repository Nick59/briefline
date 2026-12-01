ALTER TABLE "attachments" ADD COLUMN "uploaded_by_user_id" text;--> statement-breakpoint
ALTER TABLE "attachments" ADD COLUMN "uploaded_by_agent" text;--> statement-breakpoint
ALTER TABLE "epic_questions" ADD COLUMN "asked_by_user_id" text;--> statement-breakpoint
ALTER TABLE "epic_questions" ADD COLUMN "asked_by_agent" text;--> statement-breakpoint
ALTER TABLE "epic_questions" ADD COLUMN "answered_by_user_id" text;--> statement-breakpoint
ALTER TABLE "epic_questions" ADD COLUMN "answered_by_agent" text;--> statement-breakpoint
ALTER TABLE "epics" ADD COLUMN "specs_approved_by_user_id" text;--> statement-breakpoint
ALTER TABLE "epics" ADD COLUMN "specs_approved_by_agent" text;--> statement-breakpoint
ALTER TABLE "epics" ADD COLUMN "specs_approved_by_source" text;--> statement-breakpoint
ALTER TABLE "question_messages" ADD COLUMN "author_user_id" text;--> statement-breakpoint
ALTER TABLE "question_messages" ADD COLUMN "author_agent" text;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "blocked_by_user_id" text;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "blocked_by_agent" text;--> statement-breakpoint
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_uploaded_by_user_id_users_id_fk" FOREIGN KEY ("uploaded_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "epic_questions" ADD CONSTRAINT "epic_questions_asked_by_user_id_users_id_fk" FOREIGN KEY ("asked_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "epic_questions" ADD CONSTRAINT "epic_questions_answered_by_user_id_users_id_fk" FOREIGN KEY ("answered_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "epics" ADD CONSTRAINT "epics_specs_approved_by_user_id_users_id_fk" FOREIGN KEY ("specs_approved_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "question_messages" ADD CONSTRAINT "question_messages_author_user_id_users_id_fk" FOREIGN KEY ("author_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_blocked_by_user_id_users_id_fk" FOREIGN KEY ("blocked_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;