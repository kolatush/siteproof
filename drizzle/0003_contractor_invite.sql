ALTER TABLE "projects" ADD COLUMN "contractor_invite_hash" text;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "contractor_invite_expires_at" timestamp with time zone;