CREATE TABLE "standalone_uan_searches" (
    "id" UUID NOT NULL,
    "company_id" UUID,
    "created_by_id" UUID,
    "uan_number" VARCHAR(12) NOT NULL,
    "candidate_name" VARCHAR(255),
    "provider" "VerificationProvider" NOT NULL,
    "result" "VerificationResult" NOT NULL,
    "api_version" VARCHAR(8) NOT NULL DEFAULT 'v1',
    "provider_request_id" VARCHAR(150),
    "provider_reference_id" VARCHAR(150),
    "input_data" JSONB NOT NULL,
    "result_data" JSONB NOT NULL,
    "raw_response" JSONB,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "standalone_uan_searches_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "standalone_uan_searches_company_id_fkey"
        FOREIGN KEY ("company_id") REFERENCES "companies"("id")
        ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "standalone_uan_searches_created_by_id_fkey"
        FOREIGN KEY ("created_by_id") REFERENCES "users"("id")
        ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX "standalone_uan_searches_company_id_created_at_idx"
    ON "standalone_uan_searches"("company_id", "created_at");
CREATE INDEX "standalone_uan_searches_created_by_id_created_at_idx"
    ON "standalone_uan_searches"("created_by_id", "created_at");
CREATE INDEX "standalone_uan_searches_uan_number_idx"
    ON "standalone_uan_searches"("uan_number");
