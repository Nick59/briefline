ALTER TABLE "activity" ALTER COLUMN "actor" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "task_comments" ALTER COLUMN "author" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "activity" ADD COLUMN "source" text;--> statement-breakpoint
ALTER TABLE "task_comments" ADD COLUMN "source" text;--> statement-breakpoint
UPDATE "activity" SET "source" = "actor", "actor" = NULL WHERE "actor" IN ('ticket-sync', 'seed');--> statement-breakpoint
UPDATE "task_comments" SET "source" = "author", "author" = NULL, "author_kind" = 'internal' WHERE "author" = 'ticket-sync';
