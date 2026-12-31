ALTER TABLE "candidate_documents"
  ADD COLUMN "employment_entry_id" VARCHAR(100);

CREATE INDEX "candidate_documents_verification_id_employment_entry_id_idx"
  ON "candidate_documents"("verification_id", "employment_entry_id");
