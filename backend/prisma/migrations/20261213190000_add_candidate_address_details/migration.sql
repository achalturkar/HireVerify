ALTER TABLE "candidates"
  ADD COLUMN "address_details" JSONB NOT NULL DEFAULT '{}';
