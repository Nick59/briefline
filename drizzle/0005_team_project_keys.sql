ALTER TABLE "epics" DROP CONSTRAINT "epics_key_unique";--> statement-breakpoint
ALTER TABLE "projects" DROP CONSTRAINT "projects_key_unique";--> statement-breakpoint
ALTER TABLE "tasks" DROP CONSTRAINT "tasks_key_unique";--> statement-breakpoint
ALTER TABLE "teams" ADD COLUMN "slug" text;--> statement-breakpoint
ALTER TABLE "teams" ADD CONSTRAINT "teams_slug_unique" UNIQUE("slug");--> statement-breakpoint
DO $$
DECLARE
	team record;
	base text;
	fallback text;
	candidate text;
	suffix integer;
BEGIN
	FOR team IN SELECT id, name FROM teams ORDER BY created_at, id LOOP
		base := coalesce(nullif(trim(both '-' from regexp_replace(translate(team.name, 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', 'abcdefghijklmnopqrstuvwxyz'), '[^a-z0-9]+', '-', 'g')), ''), 'team');
		candidate := base;
		fallback := base || '-' || left(team.id, 8);
		suffix := 0;
		WHILE EXISTS (SELECT 1 FROM teams WHERE slug = candidate) LOOP
			suffix := suffix + 1;
			candidate := CASE WHEN suffix = 1 THEN fallback ELSE fallback || '-' || suffix END;
		END LOOP;
		UPDATE teams SET slug = candidate WHERE id = team.id;
	END LOOP;
END $$;--> statement-breakpoint
ALTER TABLE "teams" ALTER COLUMN "slug" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "epics" ADD CONSTRAINT "epics_project_key" UNIQUE("key","project_id");--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_team_key" UNIQUE("key","team_id");--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_epic_key" UNIQUE("key","epic_id");