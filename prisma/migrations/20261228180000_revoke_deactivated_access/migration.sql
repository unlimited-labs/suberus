-- Accounts deactivated before deactivation revoked access still hold live sessions.
DELETE FROM "oauth_access_tokens" WHERE "userId" IN (SELECT "id" FROM "users" WHERE NOT "isActive");
DELETE FROM "oauth_refresh_tokens" WHERE "userId" IN (SELECT "id" FROM "users" WHERE NOT "isActive");
DELETE FROM "oauth_consents" WHERE "userId" IN (SELECT "id" FROM "users" WHERE NOT "isActive");
DELETE FROM "user_sessions" WHERE "userId" IN (SELECT "id" FROM "users" WHERE NOT "isActive");
