ALTER TABLE "oauth_codes" ADD COLUMN "used_at" text;--> statement-breakpoint
ALTER TABLE "oauth_codes" ADD COLUMN "grant_id" text;