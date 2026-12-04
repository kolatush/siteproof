CREATE TABLE "agreements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"reason" text NOT NULL,
	"terms" jsonb NOT NULL,
	"terms_key" text NOT NULL,
	"hash" text NOT NULL,
	"emailed_to" text[] DEFAULT '{}'::text[] NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "archive_files" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"item_key" text NOT NULL,
	"folder" text NOT NULL,
	"name" text NOT NULL,
	"external_ref" text,
	"copied_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "storage_settings" (
	"id" text PRIMARY KEY DEFAULT 'main' NOT NULL,
	"provider" text DEFAULT 'none' NOT NULL,
	"account" text,
	"space" text DEFAULT 'shared' NOT NULL,
	"space_name" text DEFAULT 'SiteProof Records' NOT NULL,
	"root" text DEFAULT 'SiteProof Projects' NOT NULL,
	"pattern" text DEFAULT 'code-name' NOT NULL,
	"folders" text[] DEFAULT '{agreements,reports,photos,payments}'::text[] NOT NULL,
	"auto_copy" boolean DEFAULT true NOT NULL,
	"share_with_parties" boolean DEFAULT false NOT NULL,
	"connected_by" uuid,
	"connected_at" timestamp with time zone,
	"last_sync_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "outbox" ADD COLUMN "attachments" text[];--> statement-breakpoint
ALTER TABLE "agreements" ADD CONSTRAINT "agreements_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "archive_files" ADD CONSTRAINT "archive_files_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "storage_settings" ADD CONSTRAINT "storage_settings_connected_by_users_id_fk" FOREIGN KEY ("connected_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "agreements_project_version" ON "agreements" USING btree ("project_id","version");--> statement-breakpoint
CREATE UNIQUE INDEX "archive_files_item" ON "archive_files" USING btree ("item_key");