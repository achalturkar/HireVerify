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
  starter."id"::UUID,
  starter."check_type",
  starter."code",
  starter."name",
  starter."description",
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM (
  VALUES
    (
      '00000000-0000-4000-8000-000000000101',
      'IDENTITY',
      'IDENTITY_STARTER',
      'Identity details',
      'Starter candidate identity details and proof of identity.'
    ),
    (
      '00000000-0000-4000-8000-000000000102',
      'ADDRESS',
      'ADDRESS_STARTER',
      'Current and permanent address',
      'Starter current and permanent address details with proof.'
    ),
    (
      '00000000-0000-4000-8000-000000000103',
      'EDUCATION',
      'EDUCATION_STARTER',
      'Education history',
      'Starter repeatable education history and certificate upload.'
    ),
    (
      '00000000-0000-4000-8000-000000000104',
      'EMPLOYMENT',
      'EMPLOYMENT_STARTER',
      'Employment history',
      'Starter repeatable employment history and supporting document.'
    ),
    (
      '00000000-0000-4000-8000-000000000105',
      'REFERENCE',
      'REFERENCE_STARTER',
      'Reference details',
      'Starter repeatable reference details.'
    ),
    (
      '00000000-0000-4000-8000-000000000106',
      'POLICE',
      'POLICE_STARTER',
      'Police verification details',
      'Starter police verification address and disclosure details.'
    )
) AS starter("id", "check_type", "code", "name", "description")
JOIN "verification_check_types" check_type
  ON check_type."type" = starter."check_type"
ON CONFLICT ("id") DO NOTHING;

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
  starter."version_id"::UUID,
  starter."template_id"::UUID,
  1,
  'PUBLISHED'::"VerificationFormVersionStatus",
  starter."definition"::JSONB,
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM (
  VALUES
    (
      '00000000-0000-4000-8000-000000000201',
      '00000000-0000-4000-8000-000000000101',
      $identity$
      {
        "description": "Provide your basic identity details and one clear identity document.",
        "sections": [
          {
            "id": "identity_details",
            "label": "Identity details",
            "fields": [
              { "key": "legal_name", "label": "Full legal name", "type": "text", "required": true },
              { "key": "date_of_birth", "label": "Date of birth", "type": "date", "required": true },
              {
                "key": "identity_document_type",
                "label": "Identity document type",
                "type": "select",
                "required": true,
                "options": ["Aadhaar", "PAN", "Passport", "Driving licence", "Voter ID", "Other"]
              },
              { "key": "identity_document_number", "label": "Identity document number", "type": "text", "required": true }
            ],
            "documents": [
              {
                "code": "IDENTITY_PROOF",
                "label": "Identity proof",
                "required": true,
                "acceptedTypes": ["PDF", "JPG", "PNG"],
                "maxFileSizeMb": 10,
                "instructions": "Upload a clear image or PDF of the selected identity document."
              }
            ]
          }
        ]
      }
      $identity$::JSONB
    ),
    (
      '00000000-0000-4000-8000-000000000202',
      '00000000-0000-4000-8000-000000000102',
      $address$
      {
        "description": "Enter your current address and tell us whether your permanent address is the same.",
        "sections": [
          {
            "id": "address_details",
            "label": "Address details",
            "fields": [
              { "key": "current_address_line", "label": "Current address", "type": "textarea", "required": true },
              { "key": "current_city", "label": "City", "type": "text", "required": true },
              { "key": "current_state", "label": "State", "type": "text", "required": true },
              { "key": "current_postal_code", "label": "Postal code", "type": "text", "required": true },
              {
                "key": "residence_type",
                "label": "Current residence type",
                "type": "select",
                "required": true,
                "options": ["Owned", "Rented", "Family", "Other"]
              },
              {
                "key": "permanent_same_as_current",
                "label": "Is your permanent address the same as your current address?",
                "type": "select",
                "required": true,
                "options": ["Yes", "No"]
              },
              {
                "key": "permanent_address_line",
                "label": "Permanent address",
                "type": "textarea",
                "required": true,
                "visibleWhen": { "field": "permanent_same_as_current", "equals": "No" }
              },
              {
                "key": "permanent_city",
                "label": "Permanent city",
                "type": "text",
                "required": true,
                "visibleWhen": { "field": "permanent_same_as_current", "equals": "No" }
              },
              {
                "key": "permanent_state",
                "label": "Permanent state",
                "type": "text",
                "required": true,
                "visibleWhen": { "field": "permanent_same_as_current", "equals": "No" }
              },
              {
                "key": "permanent_postal_code",
                "label": "Permanent postal code",
                "type": "text",
                "required": true,
                "visibleWhen": { "field": "permanent_same_as_current", "equals": "No" }
              }
            ],
            "documents": [
              {
                "code": "CURRENT_ADDRESS_PROOF",
                "label": "Current address proof",
                "required": true,
                "acceptedTypes": ["PDF", "JPG", "PNG"],
                "maxFileSizeMb": 10
              },
              {
                "code": "PERMANENT_ADDRESS_PROOF",
                "label": "Permanent address proof",
                "required": true,
                "acceptedTypes": ["PDF", "JPG", "PNG"],
                "maxFileSizeMb": 10,
                "visibleWhen": { "field": "permanent_same_as_current", "equals": "No" }
              }
            ]
          }
        ]
      }
      $address$::JSONB
    ),
    (
      '00000000-0000-4000-8000-000000000203',
      '00000000-0000-4000-8000-000000000103',
      $education$
      {
        "description": "Add each qualification you want verified and upload a supporting certificate.",
        "sections": [
          {
            "id": "education_history",
            "label": "Education history",
            "repeatable": true,
            "minItems": 1,
            "maxItems": 10,
            "fields": [
              { "key": "institution_name", "label": "School or institution", "type": "text", "required": true },
              { "key": "qualification", "label": "Qualification", "type": "text", "required": true },
              { "key": "start_date", "label": "Start date", "type": "date", "required": true },
              { "key": "completion_date", "label": "Completion date", "type": "date", "required": true }
            ],
            "documents": [
              {
                "code": "EDUCATION_CERTIFICATE",
                "label": "Degree or qualification certificate",
                "required": true,
                "acceptedTypes": ["PDF", "JPG", "PNG"],
                "maxFileSizeMb": 10
              }
            ]
          }
        ]
      }
      $education$::JSONB
    ),
    (
      '00000000-0000-4000-8000-000000000204',
      '00000000-0000-4000-8000-000000000104',
      $employment$
      {
        "description": "Add each employer you want verified and provide a supporting employment document.",
        "sections": [
          {
            "id": "employment_history",
            "label": "Employment history",
            "repeatable": true,
            "minItems": 1,
            "maxItems": 10,
            "fields": [
              { "key": "employer_name", "label": "Employer name", "type": "text", "required": true },
              { "key": "job_title", "label": "Job title", "type": "text", "required": true },
              { "key": "employment_start_date", "label": "Start date", "type": "date", "required": true },
              {
                "key": "currently_employed",
                "label": "Do you still work here?",
                "type": "select",
                "required": true,
                "options": ["Yes", "No"]
              },
              {
                "key": "employment_end_date",
                "label": "Last working date",
                "type": "date",
                "required": true,
                "visibleWhen": { "field": "currently_employed", "equals": "No" }
              }
            ],
            "documents": [
              {
                "code": "EMPLOYMENT_PROOF",
                "label": "Employment proof",
                "required": true,
                "acceptedTypes": ["PDF", "JPG", "PNG"],
                "maxFileSizeMb": 10
              }
            ]
          }
        ]
      }
      $employment$::JSONB
    ),
    (
      '00000000-0000-4000-8000-000000000205',
      '00000000-0000-4000-8000-000000000105',
      $reference$
      {
        "description": "Add one or more professional references who may be contacted for verification.",
        "sections": [
          {
            "id": "professional_references",
            "label": "Professional references",
            "repeatable": true,
            "minItems": 1,
            "maxItems": 5,
            "fields": [
              { "key": "reference_name", "label": "Reference name", "type": "text", "required": true },
              { "key": "relationship", "label": "Relationship", "type": "text", "required": true },
              { "key": "organization", "label": "Organization", "type": "text", "required": true },
              { "key": "reference_email", "label": "Email", "type": "email", "required": true },
              { "key": "reference_phone", "label": "Phone", "type": "phone", "required": true }
            ],
            "documents": []
          }
        ]
      }
      $reference$::JSONB
    ),
    (
      '00000000-0000-4000-8000-000000000206',
      '00000000-0000-4000-8000-000000000106',
      $police$
      {
        "description": "Provide the details needed for police verification and declare any pending criminal case.",
        "sections": [
          {
            "id": "police_verification",
            "label": "Police verification",
            "fields": [
              { "key": "police_address", "label": "Address for police verification", "type": "textarea", "required": true },
              { "key": "police_city", "label": "City", "type": "text", "required": true },
              { "key": "police_state", "label": "State", "type": "text", "required": true },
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
      $police$::JSONB
    )
) AS starter("version_id", "template_id", "definition")
WHERE EXISTS (
  SELECT 1
  FROM "verification_form_templates" template
  WHERE template."id" = starter."template_id"::UUID
)
ON CONFLICT ("id") DO NOTHING;
