ALTER TABLE "attachments" DROP COLUMN "uploaded_by";--> statement-breakpoint
ALTER TABLE "epic_questions" DROP COLUMN "asked_by";--> statement-breakpoint
ALTER TABLE "epic_questions" DROP COLUMN "answered_by";--> statement-breakpoint
ALTER TABLE "epics" DROP COLUMN "specs_approved_by";--> statement-breakpoint
ALTER TABLE "question_messages" DROP COLUMN "author";--> statement-breakpoint
ALTER TABLE "tasks" DROP COLUMN "blocked_by";