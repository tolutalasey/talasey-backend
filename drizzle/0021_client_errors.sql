CREATE TABLE "client_error" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"area" text NOT NULL,
	"page" text NOT NULL,
	"message" text NOT NULL,
	"detail" text,
	"digest" text,
	"staff_name" text,
	"user_agent" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "client_error_created_idx" ON "client_error" USING btree ("created_at");