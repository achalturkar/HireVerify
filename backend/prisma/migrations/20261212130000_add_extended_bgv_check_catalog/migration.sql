INSERT INTO "verification_check_types" ("type", "label", "default_provider", "updated_at")
VALUES
  ('AADHAAR', 'Aadhaar Verification', 'MANUAL', CURRENT_TIMESTAMP),
  ('PASSPORT', 'Passport Verification', 'MANUAL', CURRENT_TIMESTAMP),
  ('INTERNATIONAL', 'International Verification', 'MANUAL', CURRENT_TIMESTAMP),
  ('EMPLOYMENT_EXIT', 'Employment Exit Verification', 'MANUAL', CURRENT_TIMESTAMP),
  ('CRIMINAL_RECORD', 'Criminal Record Check', 'MANUAL', CURRENT_TIMESTAMP),
  ('ADDRESS_DIGITAL', 'Address Verification (Digital / GPS)', 'MANUAL', CURRENT_TIMESTAMP),
  ('TENANT', 'Tenant Verification', 'MANUAL', CURRENT_TIMESTAMP),
  ('GLOBAL_DATABASE', 'Global Database Check', 'MANUAL', CURRENT_TIMESTAMP),
  ('DATABASE_VERIFICATION', 'Database Verification', 'MANUAL', CURRENT_TIMESTAMP),
  ('DRUG_TEST', 'Drug Test Verification', 'MANUAL', CURRENT_TIMESTAMP),
  ('GIG_WORKER', 'Gig Worker Verification', 'MANUAL', CURRENT_TIMESTAMP),
  ('VENDOR', 'Vendor Verification', 'MANUAL', CURRENT_TIMESTAMP),
  ('DIRECTOR_DUE_DILIGENCE', 'Director Due Diligence', 'MANUAL', CURRENT_TIMESTAMP),
  ('KYB', 'Business Verification (KYB)', 'MANUAL', CURRENT_TIMESTAMP),
  ('VENDOR_DUE_DILIGENCE_360', 'Vendor Due Diligence (360°)', 'MANUAL', CURRENT_TIMESTAMP)
ON CONFLICT DO NOTHING;
