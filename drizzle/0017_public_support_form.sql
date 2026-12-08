ALTER TYPE "public"."ticket_channel" ADD VALUE 'web';--> statement-breakpoint
ALTER TABLE "tickets" ADD COLUMN "requester_phone" text;--> statement-breakpoint
CREATE INDEX "tickets_contact" ON "tickets" USING btree ("requester_contact");