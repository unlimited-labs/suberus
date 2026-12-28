-- This e-mail goes to organizers but its default text addressed the author. An edited text stays;
-- the second one is the oldest default as rewritten by 20260211163000.
UPDATE "email_templates"
SET "body" = E'Dear Organizer,\n\nThe submission "{{submissionTitle}}" by {{authorName}} has been withdrawn.\n\nView: {{submissionUrl}}', "updatedAt" = NOW()
WHERE "eventType" = 'SUBMISSION_WITHDRAWN'
  AND "body" IN (
    E'Dear {{authorName}},\n\nYour submission "{{submissionTitle}}" has been withdrawn.\n\nView: {{submissionUrl}}\n\nIf you did not request this, please contact us immediately.',
    E'Dear {{authorName}},\n\nYour submission "{{submissionTitle}}" {{submissionUrl}} has been withdrawn.\n\nIf you did not request this, please contact us immediately.'
  );

UPDATE "email_templates"
SET "description" = 'Sent to the handling editor and administrators when an author withdraws a submission'
WHERE "eventType" = 'SUBMISSION_WITHDRAWN';
