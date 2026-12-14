ALTER TABLE "candidates"
ADD COLUMN "police_verification_history" JSONB NOT NULL DEFAULT '[]'::JSONB;

INSERT INTO "verification_form_versions" (
  "id",
  "template_id",
  "version",
  "status",
  "definition",
  "published_at",
  "created_at",
  "updated_at"
)
SELECT
  '00000000-0000-4000-8000-000000000207'::UUID,
  template."id",
  2,
  'PUBLISHED'::"VerificationFormVersionStatus",
  $police$
  {
    "description": "Provide each address, its police station and district, and the period you lived there.",
    "sections": [
      {
        "id": "police_verification",
        "label": "Police verification address",
        "repeatable": true,
        "minItems": 1,
        "maxItems": 10,
        "fields": [
          { "key": "police_address", "label": "Address", "type": "textarea", "required": true },
          { "key": "police_station", "label": "Police station", "type": "text", "required": true },
          { "key": "district", "label": "District", "type": "text", "required": true },
          { "key": "duration_from", "label": "Duration from", "type": "date", "required": true },
          { "key": "duration_to", "label": "Duration to", "type": "date", "required": true },
          {
            "key": "pending_criminal_case",
            "label": "Do you have a pending criminal case to disclose?",
            "type": "select",
            "required": true,
            "options": ["Yes", "No"]
          },
          {
            "key": "criminal_case_details",
            "label": "Provide the case details",
            "type": "textarea",
            "required": true,
            "visibleWhen": { "field": "pending_criminal_case", "equals": "Yes" }
          }
        ],
        "documents": []
      }
    ]
  }
  $police$::JSONB,
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM "verification_form_templates" AS template
WHERE template."check_type" = 'POLICE'
  AND template."code" = 'POLICE_STARTER'
ON CONFLICT ("template_id", "version") DO NOTHING;

UPDATE "clients" AS client
SET "candidate_form_config" = jsonb_set(
  client."candidate_form_config",
  '{dynamicForms,POLICE,definition}',
  current_version."definition",
  TRUE
)
FROM "verification_form_templates" AS template
JOIN "verification_form_versions" AS previous_version
  ON previous_version."template_id" = template."id"
  AND previous_version."version" = 1
JOIN "verification_form_versions" AS current_version
  ON current_version."template_id" = template."id"
  AND current_version."version" = 2
WHERE template."check_type" = 'POLICE'
  AND template."code" = 'POLICE_STARTER'
  AND client."candidate_form_config" #>> '{dynamicForms,POLICE,templateId}' = template."id"::TEXT
  AND client."candidate_form_config" #> '{dynamicForms,POLICE,definition}' = previous_version."definition";
