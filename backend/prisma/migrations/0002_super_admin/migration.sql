-- Platform super-admin flag (operator above all tenants)
ALTER TABLE "User" ADD COLUMN "isSuperAdmin" BOOLEAN NOT NULL DEFAULT false;

-- Tenant suspension: a frozen organization's non-super-admin users cannot sign in or use the API
ALTER TABLE "Organization" ADD COLUMN "suspended" BOOLEAN NOT NULL DEFAULT false;
