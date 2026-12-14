WITH missing_types AS (
  SELECT check_type."type", check_type."label"
  FROM "verification_check_types" check_type
  WHERE check_type."is_active" = TRUE
    AND NOT EXISTS (
      SELECT 1
      FROM "verification_form_templates" template
      JOIN "verification_form_versions" version
        ON version."template_id" = template."id"
      WHERE template."check_type" = check_type."type"
        AND template."is_active" = TRUE
        AND version."status" = 'PUBLISHED'
    )
),
inserted_templates AS (
  INSERT INTO "verification_form_templates" (
    "id",
    "check_type",
    "code",
    "name",
    "description",
    "created_at",
    "updated_at"
  )
  SELECT
    md5('candidate-form-template:' || missing_types."type")::UUID,
    missing_types."type",
    left(missing_types."type", 44) || '_CLIENT_STARTER',
    missing_types."label" || ' candidate form',
    'Starter form that Company Admins can tailor for this verification check.',
    CURRENT_TIMESTAMP,
    CURRENT_TIMESTAMP
  FROM missing_types
  ON CONFLICT ("check_type", "code") DO NOTHING
  RETURNING "id", "check_type", "name"
)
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
  md5('candidate-form-version:' || inserted_templates."check_type")::UUID,
  inserted_templates."id",
  1,
  'PUBLISHED'::"VerificationFormVersionStatus",
  jsonb_build_object(
    'description',
    'Provide any information needed for the ' || inserted_templates."name" || '.',
    'sections',
    jsonb_build_array(
      jsonb_build_object(
        'id', 'check_details',
        'label', 'Candidate information',
        'enabled', TRUE,
        'repeatable', FALSE,
        'fields',
        jsonb_build_array(
          jsonb_build_object(
            'key', 'check_details',
            'label', 'Additional check details',
            'type', 'textarea',
            'required', FALSE,
            'enabled', TRUE
          )
        ),
        'documents',
        jsonb_build_array(
          jsonb_build_object(
            'code', 'SUPPORTING_DOCUMENT',
            'label', 'Supporting document',
            'required', FALSE,
            'enabled', TRUE,
            'acceptedTypes', jsonb_build_array('PDF', 'JPG', 'PNG'),
            'maxFileSizeMb', 10
          )
        )
      )
    )
  ),
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM inserted_templates;
