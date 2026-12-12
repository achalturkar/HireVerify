ALTER TABLE "clients"
ADD COLUMN "default_check_types" TEXT[] NOT NULL DEFAULT ARRAY['PAN', 'UAN', 'COURT']::TEXT[];
