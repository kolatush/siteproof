-- One-time reset of the live site, asked for by SiteProof's owner: delete all demo data and every account except the
-- Super admin kolawole.olaniyan@siteproofsolutions.com. Settings (rates, app and storage settings) stay. Does nothing if
-- that Super admin account is missing, so the site can never be left without an admin.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "users" WHERE "kind" = 'admin' AND "admin_role" = 'super' AND lower("email") = 'kolawole.olaniyan@siteproofsolutions.com') THEN
    TRUNCATE TABLE "ticket_messages", "tickets", "archive_files", "agreements", "outbox", "audit_log", "notifications", "disputes",
      "spot_checks", "fees", "payments", "stage_proposals", "inspection_media", "inspections", "stages", "projects",
      "inspector_credentials", "inspector_profiles", "inspector_applications", "login_codes", "password_resets", "uploads"
      RESTART IDENTITY;
    UPDATE "app_settings" SET "updated_by" = NULL;
    UPDATE "storage_settings" SET "connected_by" = NULL;
    DELETE FROM "users" WHERE NOT ("kind" = 'admin' AND lower("email") = 'kolawole.olaniyan@siteproofsolutions.com');
  END IF;
END $$;
