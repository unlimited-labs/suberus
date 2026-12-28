-- A certificate rotation failed signed documents whose template had been deleted,
-- although their file was never overwritten. Give participants those files back.
UPDATE "generated_documents"
SET "status" = 'READY', "signed" = true, "error" = NULL
WHERE "status" = 'FAILED'
  AND "templateId" IS NULL
  AND "storageKey" IS NOT NULL
  AND "error" = 'The uploaded file is no longer stored';
