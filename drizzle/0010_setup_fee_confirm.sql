ALTER TABLE "projects" ADD COLUMN "setup_fee_confirmed_by" uuid;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "setup_fee_confirmed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_setup_fee_confirmed_by_users_id_fk" FOREIGN KEY ("setup_fee_confirmed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
-- Projects already accepted before this change count as confirmed.
UPDATE "projects" SET "setup_fee_confirmed_at" = "accepted_at", "setup_fee_confirmed_by" = "accepted_by" WHERE "status" <> 'submitted' AND "setup_fee_confirmed_at" IS NULL;
