CREATE TABLE "artifact_docs" (
	"spec_id" text NOT NULL,
	"collection" text NOT NULL,
	"doc_id" text NOT NULL,
	"data" jsonb NOT NULL,
	"updated_at" text NOT NULL,
	CONSTRAINT "artifact_docs_spec_id_collection_doc_id_pk" PRIMARY KEY("spec_id","collection","doc_id")
);
--> statement-breakpoint
ALTER TABLE "artifact_docs" ADD CONSTRAINT "artifact_docs_spec_id_specs_id_fk" FOREIGN KEY ("spec_id") REFERENCES "public"."specs"("id") ON DELETE cascade ON UPDATE no action;