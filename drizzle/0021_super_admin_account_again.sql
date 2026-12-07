-- 0020 added this account, but on the same deploy the demo seed (SEED_DEMO=1) wiped every account and recreated only
-- the demo ones. Run with SEED_DEMO off on the live site, this adds the Super admin again, once, if no admin uses the address.
-- It has no password: the only way in is "Forgot password?" on /admin, which emails a link to this mailbox.
INSERT INTO "users" ("kind", "admin_role", "status", "name", "email")
SELECT 'admin', 'super', 'active', 'Kolawole Olaniyan', 'kolawole.olaniyan@siteproofsolutions.com'
WHERE NOT EXISTS (SELECT 1 FROM "users" WHERE "kind" = 'admin' AND lower("email") = 'kolawole.olaniyan@siteproofsolutions.com');
