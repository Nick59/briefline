CREATE TABLE "activity" (
	"id" text PRIMARY KEY NOT NULL,
	"project_id" text NOT NULL,
	"epic_id" text,
	"task_id" text,
	"actor" text,
	"source" text,
	"action" text NOT NULL,
	"message" text NOT NULL,
	"data" text DEFAULT '{}' NOT NULL,
	"seq" integer,
	"session_id" text,
	"user_id" text,
	"created_at" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "activity_counter" (
	"id" integer PRIMARY KEY NOT NULL,
	"value" integer NOT NULL,
	CONSTRAINT "activity_counter_id_check" CHECK ("activity_counter"."id" = 1)
);
--> statement-breakpoint
CREATE TABLE "agent_presence" (
	"user_id" text NOT NULL,
	"actor" text NOT NULL,
	"last_seen_at" text NOT NULL,
	"transport" text NOT NULL,
	CONSTRAINT "agent_presence_user_id_actor_pk" PRIMARY KEY("user_id","actor")
);
--> statement-breakpoint
CREATE TABLE "agent_sessions" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"actor" text NOT NULL,
	"client_name" text,
	"client_version" text,
	"summary" text,
	"repo" text,
	"name" text,
	"role" text,
	"started_at" text NOT NULL,
	"last_seen_at" text NOT NULL,
	"ended_at" text
);
--> statement-breakpoint
CREATE TABLE "attachments" (
	"id" text PRIMARY KEY NOT NULL,
	"project_id" text NOT NULL,
	"task_id" text,
	"spec_id" text,
	"filename" text NOT NULL,
	"mime" text NOT NULL,
	"size" integer NOT NULL,
	"sha256" text NOT NULL,
	"uploaded_by_user_id" text,
	"uploaded_by_agent" text,
	"ord" integer GENERATED ALWAYS AS IDENTITY (sequence name "attachments_ord_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"created_at" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "email_tokens" (
	"token_hash" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"kind" text NOT NULL,
	"expires_at" text NOT NULL,
	"next" text,
	"used_at" text,
	"created_at" text NOT NULL,
	CONSTRAINT "email_tokens_kind_check" CHECK ("email_tokens"."kind" IN ('reset', 'signup'))
);
--> statement-breakpoint
CREATE TABLE "epic_questions" (
	"id" text PRIMARY KEY NOT NULL,
	"epic_id" text NOT NULL,
	"position" integer NOT NULL,
	"question" text NOT NULL,
	"context" text,
	"options" text,
	"status" text DEFAULT 'open' NOT NULL,
	"answer" text,
	"asked_by_user_id" text,
	"asked_by_agent" text,
	"answered_by_user_id" text,
	"answered_by_agent" text,
	"created_at" text NOT NULL,
	"answered_at" text
);
--> statement-breakpoint
CREATE TABLE "epics" (
	"id" text PRIMARY KEY NOT NULL,
	"project_id" text NOT NULL,
	"key" text NOT NULL,
	"title" text NOT NULL,
	"summary" text DEFAULT '' NOT NULL,
	"external_ref" text,
	"target_date" text,
	"position" integer DEFAULT 0 NOT NULL,
	"specs_approved_at" text,
	"specs_approved_by_user_id" text,
	"specs_approved_by_agent" text,
	"specs_approved_by_source" text,
	"archived_at" text,
	"created_at" text NOT NULL,
	"updated_at" text NOT NULL,
	CONSTRAINT "epics_key_unique" UNIQUE("key")
);
--> statement-breakpoint
CREATE TABLE "inbox" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "inbox_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"task_id" text,
	"epic_id" text,
	"since_seq" integer NOT NULL,
	"last_seq" integer NOT NULL,
	"flagged_at" text NOT NULL,
	CONSTRAINT "inbox_task_id_unique" UNIQUE("task_id"),
	CONSTRAINT "inbox_epic_id_unique" UNIQUE("epic_id"),
	CONSTRAINT "inbox_target_check" CHECK (("inbox"."task_id" IS NULL) <> ("inbox"."epic_id" IS NULL))
);
--> statement-breakpoint
CREATE TABLE "inbox_acks" (
	"item_id" integer NOT NULL,
	"agent" text NOT NULL,
	"acked_seq" integer NOT NULL,
	"acked_at" text NOT NULL,
	CONSTRAINT "inbox_acks_item_id_agent_pk" PRIMARY KEY("item_id","agent")
);
--> statement-breakpoint
CREATE TABLE "login_sessions" (
	"token_hash" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"expires_at" text NOT NULL,
	"created_at" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "oauth_clients" (
	"id" text PRIMARY KEY NOT NULL,
	"client_name" text NOT NULL,
	"redirect_uris" text NOT NULL,
	"created_at" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "oauth_codes" (
	"code_hash" text PRIMARY KEY NOT NULL,
	"client_id" text NOT NULL,
	"user_id" text NOT NULL,
	"redirect_uri" text NOT NULL,
	"code_challenge" text NOT NULL,
	"resource" text NOT NULL,
	"expires_at" text NOT NULL,
	"used_at" text,
	"grant_id" text
);
--> statement-breakpoint
CREATE TABLE "oauth_tokens" (
	"token_hash" text PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"grant_id" text NOT NULL,
	"user_id" text NOT NULL,
	"client_id" text NOT NULL,
	"resource" text NOT NULL,
	"expires_at" text NOT NULL,
	"used_at" text,
	"created_at" text NOT NULL,
	CONSTRAINT "oauth_tokens_kind_check" CHECK ("oauth_tokens"."kind" IN ('access', 'refresh'))
);
--> statement-breakpoint
CREATE TABLE "projects" (
	"id" text PRIMARY KEY NOT NULL,
	"team_id" text NOT NULL,
	"key" text NOT NULL,
	"name" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"ticketing" text,
	"epic_seq" integer DEFAULT 0 NOT NULL,
	"task_seq" integer DEFAULT 0 NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"created_at" text NOT NULL,
	"updated_at" text NOT NULL,
	CONSTRAINT "projects_key_unique" UNIQUE("key")
);
--> statement-breakpoint
CREATE TABLE "question_messages" (
	"id" text PRIMARY KEY NOT NULL,
	"question_id" text NOT NULL,
	"author_user_id" text,
	"author_agent" text,
	"body" text NOT NULL,
	"ord" integer GENERATED ALWAYS AS IDENTITY (sequence name "question_messages_ord_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"created_at" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "session_cursors" (
	"session_id" text PRIMARY KEY NOT NULL,
	"seq" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "spec_versions" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "spec_versions_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"spec_id" text NOT NULL,
	"title" text NOT NULL,
	"content" text NOT NULL,
	"created_at" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "specs" (
	"id" text PRIMARY KEY NOT NULL,
	"epic_id" text,
	"project_id" text,
	"task_id" text,
	"title" text NOT NULL,
	"kind" text DEFAULT 'spec' NOT NULL,
	"content" text DEFAULT '' NOT NULL,
	"brief" text,
	"position" integer NOT NULL,
	"viewed_at" text,
	"created_at" text NOT NULL,
	"updated_at" text NOT NULL,
	CONSTRAINT "specs_owner_check" CHECK ("specs"."epic_id" IS NOT NULL OR "specs"."project_id" IS NOT NULL)
);
--> statement-breakpoint
CREATE TABLE "sync_jobs" (
	"id" text PRIMARY KEY NOT NULL,
	"project_id" text NOT NULL,
	"epic_id" text,
	"task_id" text,
	"provider" text NOT NULL,
	"operation" text NOT NULL,
	"payload" text DEFAULT '{}' NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"last_error" text,
	"message" text,
	"ord" integer GENERATED ALWAYS AS IDENTITY (sequence name "sync_jobs_ord_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"created_at" text NOT NULL,
	"updated_at" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "task_comments" (
	"id" text PRIMARY KEY NOT NULL,
	"task_id" text NOT NULL,
	"author_user_id" text,
	"agent_label" text,
	"author_nickname" text,
	"source" text,
	"author_kind" text DEFAULT 'agent' NOT NULL,
	"body" text NOT NULL,
	"ord" integer GENERATED ALWAYS AS IDENTITY (sequence name "task_comments_ord_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"created_at" text NOT NULL,
	"updated_at" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tasks" (
	"id" text PRIMARY KEY NOT NULL,
	"epic_id" text NOT NULL,
	"key" text NOT NULL,
	"title" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"summary" text DEFAULT '' NOT NULL,
	"priority" text DEFAULT 'medium' NOT NULL,
	"assignee" text,
	"dev_status" text DEFAULT 'todo' NOT NULL,
	"test_status" text DEFAULT 'todo' NOT NULL,
	"deploy_status" text DEFAULT 'todo' NOT NULL,
	"external_ref" text,
	"position" integer NOT NULL,
	"cancelled_at" text,
	"blocked_at" text,
	"blocked_by_user_id" text,
	"blocked_by_agent" text,
	"block_reason" text,
	"created_at" text NOT NULL,
	"updated_at" text NOT NULL,
	CONSTRAINT "tasks_key_unique" UNIQUE("key")
);
--> statement-breakpoint
CREATE TABLE "team_invites" (
	"token_hash" text PRIMARY KEY NOT NULL,
	"team_id" text NOT NULL,
	"email" text NOT NULL,
	"created_by" text NOT NULL,
	"expires_at" text NOT NULL,
	"max_uses" integer,
	"uses" integer DEFAULT 0 NOT NULL,
	"revoked_at" text,
	"created_at" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "team_members" (
	"team_id" text NOT NULL,
	"user_id" text NOT NULL,
	"role" text NOT NULL,
	"created_at" text NOT NULL,
	CONSTRAINT "team_members_team_id_user_id_pk" PRIMARY KEY("team_id","user_id"),
	CONSTRAINT "team_members_role_check" CHECK ("team_members"."role" IN ('owner', 'member'))
);
--> statement-breakpoint
CREATE TABLE "teams" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"is_personal" integer DEFAULT 0 NOT NULL,
	"created_at" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "team_ticketing" (
	"team_id" text PRIMARY KEY NOT NULL,
	"connection_id" text NOT NULL,
	"target" text DEFAULT '{}' NOT NULL,
	"status_mapping" text DEFAULT '{}' NOT NULL,
	"auto_sync" integer DEFAULT 1 NOT NULL,
	"auto_pull" integer DEFAULT 0 NOT NULL,
	"pull_minutes" integer DEFAULT 10 NOT NULL,
	"created_at" text NOT NULL,
	"updated_at" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ticket_comments" (
	"comment_id" text NOT NULL,
	"connection_id" text NOT NULL,
	"ticket_key" text NOT NULL,
	"remote_id" text NOT NULL,
	CONSTRAINT "ticket_comments_comment_id_connection_id_ticket_key_pk" PRIMARY KEY("comment_id","connection_id","ticket_key")
);
--> statement-breakpoint
CREATE TABLE "ticket_description_hashes" (
	"task_id" text NOT NULL,
	"connection_id" text NOT NULL,
	"ticket_key" text NOT NULL,
	"hash" text NOT NULL,
	CONSTRAINT "ticket_description_hashes_task_id_connection_id_ticket_key_pk" PRIMARY KEY("task_id","connection_id","ticket_key")
);
--> statement-breakpoint
CREATE TABLE "ticketing_connections" (
	"id" text PRIMARY KEY NOT NULL,
	"team_id" text NOT NULL,
	"name" text NOT NULL,
	"provider" text NOT NULL,
	"settings" text DEFAULT '{}' NOT NULL,
	"secret_ciphertext" text,
	"headers_ciphertext" text,
	"created_at" text NOT NULL,
	"updated_at" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user_identities" (
	"issuer" text NOT NULL,
	"subject" text NOT NULL,
	"user_id" text NOT NULL,
	"created_at" text NOT NULL,
	CONSTRAINT "user_identities_issuer_subject_pk" PRIMARY KEY("issuer","subject")
);
--> statement-breakpoint
CREATE TABLE "user_profile" (
	"user_id" text PRIMARY KEY NOT NULL,
	"role" text NOT NULL,
	"role_other" text,
	"coding_level" text NOT NULL,
	"language" text,
	"updated_at" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" text PRIMARY KEY NOT NULL,
	"email" text,
	"name" text NOT NULL,
	"password_hash" text,
	"activated_at" text,
	"created_at" text NOT NULL,
	CONSTRAINT "users_name_check" CHECK (char_length("users"."name") BETWEEN 1 AND 60 AND position(':' in "users"."name") = 0)
);
--> statement-breakpoint
ALTER TABLE "activity" ADD CONSTRAINT "activity_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_presence" ADD CONSTRAINT "agent_presence_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_sessions" ADD CONSTRAINT "agent_sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_task_id_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."tasks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_spec_id_specs_id_fk" FOREIGN KEY ("spec_id") REFERENCES "public"."specs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_uploaded_by_user_id_users_id_fk" FOREIGN KEY ("uploaded_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_tokens" ADD CONSTRAINT "email_tokens_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "epic_questions" ADD CONSTRAINT "epic_questions_epic_id_epics_id_fk" FOREIGN KEY ("epic_id") REFERENCES "public"."epics"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "epic_questions" ADD CONSTRAINT "epic_questions_asked_by_user_id_users_id_fk" FOREIGN KEY ("asked_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "epic_questions" ADD CONSTRAINT "epic_questions_answered_by_user_id_users_id_fk" FOREIGN KEY ("answered_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "epics" ADD CONSTRAINT "epics_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "epics" ADD CONSTRAINT "epics_specs_approved_by_user_id_users_id_fk" FOREIGN KEY ("specs_approved_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inbox" ADD CONSTRAINT "inbox_task_id_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."tasks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inbox" ADD CONSTRAINT "inbox_epic_id_epics_id_fk" FOREIGN KEY ("epic_id") REFERENCES "public"."epics"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inbox_acks" ADD CONSTRAINT "inbox_acks_item_id_inbox_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."inbox"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "login_sessions" ADD CONSTRAINT "login_sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "oauth_codes" ADD CONSTRAINT "oauth_codes_client_id_oauth_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."oauth_clients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "oauth_codes" ADD CONSTRAINT "oauth_codes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "oauth_tokens" ADD CONSTRAINT "oauth_tokens_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "oauth_tokens" ADD CONSTRAINT "oauth_tokens_client_id_oauth_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."oauth_clients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "question_messages" ADD CONSTRAINT "question_messages_question_id_epic_questions_id_fk" FOREIGN KEY ("question_id") REFERENCES "public"."epic_questions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "question_messages" ADD CONSTRAINT "question_messages_author_user_id_users_id_fk" FOREIGN KEY ("author_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "spec_versions" ADD CONSTRAINT "spec_versions_spec_id_specs_id_fk" FOREIGN KEY ("spec_id") REFERENCES "public"."specs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "specs" ADD CONSTRAINT "specs_epic_id_epics_id_fk" FOREIGN KEY ("epic_id") REFERENCES "public"."epics"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "specs" ADD CONSTRAINT "specs_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "specs" ADD CONSTRAINT "specs_task_id_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."tasks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sync_jobs" ADD CONSTRAINT "sync_jobs_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_comments" ADD CONSTRAINT "task_comments_task_id_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."tasks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_comments" ADD CONSTRAINT "task_comments_author_user_id_users_id_fk" FOREIGN KEY ("author_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_epic_id_epics_id_fk" FOREIGN KEY ("epic_id") REFERENCES "public"."epics"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_blocked_by_user_id_users_id_fk" FOREIGN KEY ("blocked_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_invites" ADD CONSTRAINT "team_invites_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_invites" ADD CONSTRAINT "team_invites_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_members" ADD CONSTRAINT "team_members_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_members" ADD CONSTRAINT "team_members_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ticket_comments" ADD CONSTRAINT "ticket_comments_connection_id_ticketing_connections_id_fk" FOREIGN KEY ("connection_id") REFERENCES "public"."ticketing_connections"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ticket_description_hashes" ADD CONSTRAINT "ticket_description_hashes_task_id_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."tasks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ticket_description_hashes" ADD CONSTRAINT "ticket_description_hashes_connection_id_ticketing_connections_id_fk" FOREIGN KEY ("connection_id") REFERENCES "public"."ticketing_connections"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_ticketing" ADD CONSTRAINT "team_ticketing_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_ticketing" ADD CONSTRAINT "team_ticketing_connection_id_ticketing_connections_id_fk" FOREIGN KEY ("connection_id") REFERENCES "public"."ticketing_connections"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ticketing_connections" ADD CONSTRAINT "ticketing_connections_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_identities" ADD CONSTRAINT "user_identities_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_profile" ADD CONSTRAINT "user_profile_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "activity_project" ON "activity" USING btree ("project_id","created_at");--> statement-breakpoint
CREATE INDEX "activity_epic" ON "activity" USING btree ("epic_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "activity_seq" ON "activity" USING btree ("seq");--> statement-breakpoint
CREATE INDEX "activity_session" ON "activity" USING btree ("session_id","seq");--> statement-breakpoint
CREATE INDEX "agent_sessions_started" ON "agent_sessions" USING btree ("started_at");--> statement-breakpoint
CREATE INDEX "attachments_project" ON "attachments" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "attachments_task" ON "attachments" USING btree ("task_id");--> statement-breakpoint
CREATE INDEX "attachments_spec" ON "attachments" USING btree ("spec_id");--> statement-breakpoint
CREATE INDEX "email_tokens_user" ON "email_tokens" USING btree ("user_id","kind");--> statement-breakpoint
CREATE INDEX "epic_questions_epic" ON "epic_questions" USING btree ("epic_id","position");--> statement-breakpoint
CREATE INDEX "epics_project" ON "epics" USING btree ("project_id","position");--> statement-breakpoint
CREATE INDEX "login_sessions_user" ON "login_sessions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "oauth_tokens_grant" ON "oauth_tokens" USING btree ("grant_id");--> statement-breakpoint
CREATE INDEX "oauth_tokens_user" ON "oauth_tokens" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "team_ticketing_connection" ON "team_ticketing" USING btree ("connection_id");--> statement-breakpoint
CREATE INDEX "projects_team" ON "projects" USING btree ("team_id");--> statement-breakpoint
CREATE INDEX "question_messages_question" ON "question_messages" USING btree ("question_id","created_at");--> statement-breakpoint
CREATE INDEX "spec_versions_spec" ON "spec_versions" USING btree ("spec_id","id");--> statement-breakpoint
CREATE INDEX "specs_owner" ON "specs" USING btree ("epic_id","task_id","position");--> statement-breakpoint
CREATE INDEX "specs_project" ON "specs" USING btree ("project_id","position");--> statement-breakpoint
CREATE INDEX "sync_jobs_status" ON "sync_jobs" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "sync_jobs_epic" ON "sync_jobs" USING btree ("epic_id","created_at");--> statement-breakpoint
CREATE INDEX "task_comments_task" ON "task_comments" USING btree ("task_id","created_at");--> statement-breakpoint
CREATE INDEX "tasks_epic" ON "tasks" USING btree ("epic_id","position");--> statement-breakpoint
CREATE INDEX "team_invites_team" ON "team_invites" USING btree ("team_id");--> statement-breakpoint
CREATE INDEX "team_members_user" ON "team_members" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "user_identities_user" ON "user_identities" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "users_email" ON "users" USING btree (lower("email")) WHERE "users"."email" IS NOT NULL;--> statement-breakpoint
INSERT INTO "activity_counter" ("id", "value") VALUES (1, 0);
--> statement-breakpoint
CREATE FUNCTION "spec_versions_capture"() RETURNS trigger AS $$
BEGIN
	INSERT INTO "spec_versions" ("spec_id", "title", "content", "created_at")
	VALUES (OLD."id", OLD."title", OLD."content", OLD."updated_at");
	RETURN NEW;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER "spec_versions_capture" AFTER UPDATE OF "content" ON "specs"
FOR EACH ROW WHEN (OLD."content" IS DISTINCT FROM NEW."content")
EXECUTE FUNCTION "spec_versions_capture"();
