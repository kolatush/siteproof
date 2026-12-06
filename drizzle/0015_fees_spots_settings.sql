ALTER TYPE "public"."inspection_kind" ADD VALUE 'owner_spot';--> statement-breakpoint
CREATE TABLE "app_settings" (
	"key" text PRIMARY KEY NOT NULL,
	"value" jsonb NOT NULL,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "spot_checks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"stage_id" uuid NOT NULL,
	"requested_by" uuid NOT NULL,
	"description" text NOT NULL,
	"amount" bigint NOT NULL,
	"ref" text,
	"status" text DEFAULT 'paid' NOT NULL,
	"issues" text,
	"issues_at" timestamp with time zone,
	"closure_note" text,
	"closed_at" timestamp with time zone,
	"pause_requested_at" timestamp with time zone,
	"resumed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "inspections" ADD COLUMN "spot_id" uuid;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "setup_kobo" bigint;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "per_inspection_kobo" bigint;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "geo_radius_m" integer DEFAULT 50 NOT NULL;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "paused_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "paused_by" uuid;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "pause_spot_id" uuid;--> statement-breakpoint
ALTER TABLE "app_settings" ADD CONSTRAINT "app_settings_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "spot_checks" ADD CONSTRAINT "spot_checks_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "spot_checks" ADD CONSTRAINT "spot_checks_stage_id_stages_id_fk" FOREIGN KEY ("stage_id") REFERENCES "public"."stages"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "spot_checks" ADD CONSTRAINT "spot_checks_requested_by_users_id_fk" FOREIGN KEY ("requested_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "spot_checks_project" ON "spot_checks" USING btree ("project_id");--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_paused_by_users_id_fk" FOREIGN KEY ("paused_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
UPDATE "projects" SET "setup_kobo" = CASE "plan" WHEN 'starter' THEN 30000000 WHEN 'standard' THEN 60000000 ELSE 100000000 END, "per_inspection_kobo" = CASE "plan" WHEN 'starter' THEN 9000000 WHEN 'standard' THEN 8000000 ELSE 18000000 END WHERE "setup_kobo" IS NULL;
