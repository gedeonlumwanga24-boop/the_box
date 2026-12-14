ALTER TABLE "users" ADD COLUMN "token_expires_at" TIMESTAMP(3);
UPDATE "users" SET "token_expires_at" = NOW() + INTERVAL '30 days' WHERE "remember_token" IS NOT NULL;
