ALTER TABLE "activity" ADD COLUMN "user_id" text;--> statement-breakpoint
UPDATE "activity" SET "user_id" = u."id" FROM "users" u
WHERE "activity"."actor" = u."name" AND (SELECT count(*) FROM "users" WHERE "name" = u."name") = 1;
