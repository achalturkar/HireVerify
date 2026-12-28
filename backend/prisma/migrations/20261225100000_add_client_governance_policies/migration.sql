ALTER TABLE "clients"
  ADD COLUMN "primary_color" VARCHAR(7),
  ADD COLUMN "portal_role_presets" JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN "retention_period_days" INTEGER,
  ADD COLUMN "retention_start_event" VARCHAR(30),
  ADD COLUMN "sla_business_days" INTEGER;

ALTER TABLE "users"
  ADD COLUMN "client_portal_role_id" UUID;

ALTER TABLE "candidates"
  ADD COLUMN "retention_legal_hold" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "retention_legal_hold_reason" VARCHAR(1000),
  ADD COLUMN "retention_anonymized_at" TIMESTAMPTZ(6);

ALTER TABLE "bgv_cases"
  ADD COLUMN "sla_target_business_days" INTEGER,
  ADD COLUMN "sla_due_at" TIMESTAMPTZ(6),
  ADD COLUMN "sla_paused_at" TIMESTAMPTZ(6);

ALTER TABLE "clients"
  ADD CONSTRAINT "clients_retention_period_days_check"
    CHECK ("retention_period_days" IS NULL OR "retention_period_days" BETWEEN 1 AND 36500),
  ADD CONSTRAINT "clients_sla_business_days_check"
    CHECK ("sla_business_days" IS NULL OR "sla_business_days" BETWEEN 1 AND 365);

ALTER TABLE "bgv_cases"
  ADD CONSTRAINT "bgv_cases_sla_target_business_days_check"
    CHECK ("sla_target_business_days" IS NULL OR "sla_target_business_days" BETWEEN 1 AND 365);
