ALTER TABLE "clients"
ADD COLUMN "daily_status_digest_enabled" BOOLEAN NOT NULL DEFAULT FALSE,
ADD COLUMN "daily_status_digest_last_sent_at" TIMESTAMPTZ(6);
