CREATE TABLE "board_stamps" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"label" text NOT NULL,
	"color" text NOT NULL,
	"created_at" text NOT NULL,
	CONSTRAINT "board_stamps_color_check" CHECK ("board_stamps"."color" IN ('gray', 'red', 'orange', 'amber', 'green', 'teal', 'blue', 'violet')),
	CONSTRAINT "board_stamps_label_check" CHECK (char_length("board_stamps"."label") BETWEEN 1 AND 32)
);
--> statement-breakpoint
ALTER TABLE "board_stamps" ADD CONSTRAINT "board_stamps_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "board_stamps_user_stamp" ON "board_stamps" USING btree ("user_id","label","color");