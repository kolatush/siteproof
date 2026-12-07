-- Move the demo Super admin (seeded as ngozi@siteproof.ng, an address SiteProof doesn't own) to the SiteProof Workspace mailbox,
-- so admin sign-in codes and password resets reach SiteProof. Does nothing if that account isn't there or that address is already an admin.
-- Live sessions for the account are signed out; the owner then uses "Forgot password?" on /admin to set a new password.
UPDATE "users" SET "email" = 'kolawole.olaniyan@siteproofsolutions.com'
WHERE "kind" = 'admin' AND "admin_role" = 'super' AND lower("email") = 'ngozi@siteproof.ng'
  AND NOT EXISTS (SELECT 1 FROM "users" WHERE "kind" = 'admin' AND lower("email") = 'kolawole.olaniyan@siteproofsolutions.com');--> statement-breakpoint
DELETE FROM "sessions" WHERE "user_id" IN (SELECT "id" FROM "users" WHERE "kind" = 'admin' AND lower("email") = 'kolawole.olaniyan@siteproofsolutions.com');
