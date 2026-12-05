UPDATE "candidate_documents" AS document
SET
  "verification_id" = NULL,
  "verification_status" = 'PENDING',
  "verified_at" = NULL,
  "remarks" = NULL
WHERE document."verification_id" IS NOT NULL
  AND EXISTS (
    SELECT 1
    FROM "verification_events" AS reply
    JOIN "verification_events" AS request
      ON request."id"::text = reply."metadata"->>'parentEventId'
    CROSS JOIN LATERAL jsonb_array_elements_text(
      CASE
        WHEN jsonb_typeof(reply."metadata"->'documentIds') = 'array'
          THEN reply."metadata"->'documentIds'
        ELSE '[]'::jsonb
      END
    ) AS reply_document(document_id)
    WHERE reply."metadata"->>'kind' = 'INSUFFICIENCY_REPLY'
      AND request."metadata"->>'kind' = 'INSUFFICIENCY_REQUEST'
      AND COALESCE(request."metadata"->>'state', 'OPEN') <> 'RESOLVED'
      AND reply."verification_id" = document."verification_id"
      AND reply_document.document_id = document."id"::text
  );
