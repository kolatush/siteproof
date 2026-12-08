-- Make sure SiteProof's owner has a Super admin sign-in at their Workspace mailbox. The live Super admin wasn't the demo
-- account that 0019 looked for, so that update changed nothing. This adds the account only if no admin uses this address;
-- it has no password, so the only way in is "Forgot password?" on /admin, which emails a link to this mailbox.
INSERT INTO "users" ("kind", "admin_role", "status", "name", "email")
SELECT 'admin', 'super', 'active', 'Kolawole Olaniyan', 'kolawole.olaniyan@siteproofsolutions.com'
WHERE NOT EXISTS (SELECT 1 FROM "users" WHERE "kind" = 'admin' AND lower("email") = 'kolawole.olaniyan@siteproofsolutions.com');
