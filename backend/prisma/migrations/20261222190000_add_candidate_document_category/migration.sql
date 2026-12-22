ALTER TABLE "candidate_documents"
ADD COLUMN "document_category" VARCHAR(20);

UPDATE "candidate_documents"
SET "document_category" = 'EDUCATION'
WHERE "document_requirement_code" LIKE 'CLIENT_EDUCATION:%'
   OR "document_requirement_code" LIKE 'EDUCATION:%'
   OR "document_number" LIKE 'education-%';

UPDATE "candidate_documents"
SET "document_category" = 'EMPLOYMENT'
WHERE "document_category" IS NULL
  AND (
    "document_requirement_code" LIKE 'CLIENT_EMPLOYMENT:%'
    OR "document_requirement_code" LIKE 'EMPLOYMENT:%'
    OR "document_number" LIKE 'employment-%'
  );

UPDATE "candidate_documents"
SET "document_category" = 'ADDRESS'
WHERE "document_category" IS NULL
  AND (
    "document_number" LIKE 'ADDRESS_VERIFICATION:%'
    OR "document_number" LIKE 'CANDIDATE_ADDRESS_FORM:%'
  );
