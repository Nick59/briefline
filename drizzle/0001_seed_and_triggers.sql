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
