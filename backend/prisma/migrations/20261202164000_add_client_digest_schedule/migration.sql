ALTER TABLE "clients"
ADD COLUMN "daily_status_digest_time" VARCHAR(5) NOT NULL DEFAULT '09:00',
ADD COLUMN "daily_status_digest_timezone" VARCHAR(64) NOT NULL DEFAULT 'Asia/Kolkata',
ADD COLUMN "daily_status_digest_last_processed_on" DATE;
