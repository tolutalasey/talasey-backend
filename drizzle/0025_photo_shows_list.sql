ALTER TABLE "product_image" ADD COLUMN "shows" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
UPDATE "product_image" SET "shows" = jsonb_build_array(jsonb_build_object('option', "shows_option", 'value', "shows_value")) WHERE "shows_option" IS NOT NULL AND "shows_value" IS NOT NULL;
