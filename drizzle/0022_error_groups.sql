CREATE TABLE "error_group" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"fingerprint" text NOT NULL,
	"area" text NOT NULL,
	"title" text NOT NULL,
	"page" text NOT NULL,
	"status" text DEFAULT 'new' NOT NULL,
	"count" integer DEFAULT 1 NOT NULL,
	"first_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"fixed_at" timestamp with time zone,
	"fixed_by" text,
	"note" text
);
--> statement-breakpoint
ALTER TABLE "client_error" ADD COLUMN "group_id" uuid;--> statement-breakpoint
ALTER TABLE "client_error" ADD COLUMN "request_id" text;--> statement-breakpoint
ALTER TABLE "client_error" ADD COLUMN "trail" text;--> statement-breakpoint
CREATE UNIQUE INDEX "error_group_fingerprint_idx" ON "error_group" USING btree ("fingerprint");--> statement-breakpoint
CREATE INDEX "error_group_status_idx" ON "error_group" USING btree ("status","last_seen_at");--> statement-breakpoint
ALTER TABLE "client_error" ADD CONSTRAINT "client_error_group_id_error_group_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."error_group"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "client_error_group_idx" ON "client_error" USING btree ("group_id","created_at");--> statement-breakpoint
CREATE INDEX "client_error_request_idx" ON "client_error" USING btree ("request_id");