ALTER TABLE "candidates"
ADD COLUMN "reference_checks" JSONB NOT NULL DEFAULT '[]'::jsonb;
