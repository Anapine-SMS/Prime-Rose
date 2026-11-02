-- A browser's FCM token identifies a device/service-worker, not a school
-- account. Keep one association per account so shared Android devices can
-- receive alerts for every parent account that has signed in on that device.
DROP INDEX IF EXISTS "PushToken_token_key";

CREATE UNIQUE INDEX "PushToken_userId_token_key" ON "PushToken"("userId", "token");
CREATE INDEX IF NOT EXISTS "PushToken_token_idx" ON "PushToken"("token");
