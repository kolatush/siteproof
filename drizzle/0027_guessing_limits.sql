CREATE TABLE "rate_limits" (
	"id" text PRIMARY KEY NOT NULL,
	"count" integer DEFAULT 0 NOT NULL,
	"reset_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "login_codes" ALTER COLUMN "user_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "inspector_profiles" ADD COLUMN "invite_tries" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "contractor_invite_token_hash" text;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "contractor_invite_tries" integer DEFAULT 0 NOT NULL;