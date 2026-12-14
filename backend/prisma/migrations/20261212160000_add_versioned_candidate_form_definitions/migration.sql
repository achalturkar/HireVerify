ALTER TABLE "bgv_cases"
  ADD COLUMN "form_config_snapshot" JSONB;

CREATE TYPE "VerificationFormVersionStatus" AS ENUM ('DRAFT', 'PUBLISHED');

CREATE TABLE "verification_form_templates" (
  "id" UUID NOT NULL,
  "check_type" VARCHAR(60) NOT NULL,
  "code" VARCHAR(60) NOT NULL,
  "name" VARCHAR(120) NOT NULL,
  "description" VARCHAR(1000),
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_by_id" UUID,
  "updated_by_id" UUID,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "verification_form_templates_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "verification_form_templates_check_type_fkey"
    FOREIGN KEY ("check_type") REFERENCES "verification_check_types"("type")
    ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE "verification_form_versions" (
  "id" UUID NOT NULL,
  "template_id" UUID NOT NULL,
  "version" INTEGER NOT NULL,
  "status" "VerificationFormVersionStatus" NOT NULL DEFAULT 'DRAFT',
  "definition" JSONB NOT NULL,
  "created_by_id" UUID,
  "updated_by_id" UUID,
  "published_by_id" UUID,
  "published_at" TIMESTAMPTZ(6),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "verification_form_versions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "verification_form_versions_template_id_fkey"
    FOREIGN KEY ("template_id") REFERENCES "verification_form_templates"("id")
    ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "verification_form_templates_check_type_code_key"
  ON "verification_form_templates"("check_type", "code");
CREATE INDEX "verification_form_templates_check_type_is_active_idx"
  ON "verification_form_templates"("check_type", "is_active");
CREATE UNIQUE INDEX "verification_form_versions_template_id_version_key"
  ON "verification_form_versions"("template_id", "version");
CREATE INDEX "verification_form_versions_template_id_status_version_idx"
  ON "verification_form_versions"("template_id", "status", "version");
