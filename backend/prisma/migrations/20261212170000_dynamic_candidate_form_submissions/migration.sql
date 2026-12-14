CREATE TYPE "CandidateFormSubmissionStatus" AS ENUM ('DRAFT', 'SUBMITTED', 'NEEDS_CORRECTION');

ALTER TABLE "candidate_documents"
  ADD COLUMN "case_id" UUID,
  ADD COLUMN "document_requirement_code" VARCHAR(300);

CREATE TABLE "candidate_form_submissions" (
  "id" UUID NOT NULL,
  "case_id" UUID NOT NULL,
  "candidate_id" UUID NOT NULL,
  "responses" JSONB NOT NULL DEFAULT '{}',
  "status" "CandidateFormSubmissionStatus" NOT NULL DEFAULT 'DRAFT',
  "reference_number" VARCHAR(50),
  "submitted_at" TIMESTAMPTZ(6),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "candidate_form_submissions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "candidate_form_submissions_case_id_fkey"
    FOREIGN KEY ("case_id") REFERENCES "bgv_cases"("id")
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "candidate_form_submissions_candidate_id_fkey"
    FOREIGN KEY ("candidate_id") REFERENCES "candidates"("id")
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "candidate_documents_case_id_fkey"
    FOREIGN KEY ("case_id") REFERENCES "bgv_cases"("id")
    ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "candidate_form_submissions_case_id_key"
  ON "candidate_form_submissions"("case_id");
CREATE UNIQUE INDEX "candidate_form_submissions_reference_number_key"
  ON "candidate_form_submissions"("reference_number");
CREATE INDEX "candidate_form_submissions_candidate_id_status_idx"
  ON "candidate_form_submissions"("candidate_id", "status");
CREATE INDEX "candidate_documents_case_id_document_requirement_code_idx"
  ON "candidate_documents"("case_id", "document_requirement_code");
