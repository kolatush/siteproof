ALTER TABLE "uploads" ALTER COLUMN "data" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "storage_settings" ADD COLUMN "offload" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "uploads" ADD COLUMN "drive_id" text;--> statement-breakpoint
ALTER TABLE "uploads" ADD COLUMN "size" integer;