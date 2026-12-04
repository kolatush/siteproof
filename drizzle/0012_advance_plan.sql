ALTER TYPE "public"."payment_kind" ADD VALUE 'advance' BEFORE 'release';--> statement-breakpoint
ALTER TYPE "public"."stage_status" ADD VALUE 'advance' BEFORE 'funded';--> statement-breakpoint
CREATE TABLE "stage_proposals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"round" integer NOT NULL,
	"stages" jsonb NOT NULL,
	"submitted_by" uuid NOT NULL,
	"submitted_at" timestamp with time zone DEFAULT now() NOT NULL,
	"decision" text,
	"notes" jsonb,
	"general_note" text,
	"reviewed_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "payments" DROP CONSTRAINT "four_eyes";--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "payment_model" text DEFAULT 'escrow' NOT NULL;--> statement-breakpoint
ALTER TABLE "stages" ADD COLUMN "advance_pct" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "stage_proposals" ADD CONSTRAINT "stage_proposals_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stage_proposals" ADD CONSTRAINT "stage_proposals_submitted_by_users_id_fk" FOREIGN KEY ("submitted_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "stage_proposals_round" ON "stage_proposals" USING btree ("project_id","round");--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "four_eyes" CHECK ("payments"."kind" = 'fund' or "payments"."confirmed_by" is null or "payments"."confirmed_by" <> "payments"."verified_by");--> statement-breakpoint
ALTER TABLE "stages" ADD CONSTRAINT "advance_pct_range" CHECK ("stages"."advance_pct" between 0 and 60);