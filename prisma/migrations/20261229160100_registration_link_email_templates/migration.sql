INSERT INTO "email_templates" ("id", "eventType", "subject", "body", "isHtml", "ccEmails", "bccEmails", "isEnabled", "availablePlaceholders", "description", "createdAt", "updatedAt")
VALUES
  (gen_random_uuid(), 'REGISTRATION_LINK', 'Complete your registration - {{conferenceName}}', E'Hello,\n\nUse the link below to create your {{conferenceName}} account:\n\n{{registrationUrl}}\n\nThis link expires in 24 hours. If you did not ask for it, ignore this message.', false, '{}', '{}', true, '{"registrationUrl","conferenceName"}', 'Sent to an address entered on the registration page; registration cannot continue without it', NOW(), NOW()),
  (gen_random_uuid(), 'REGISTRATION_EXISTING_ACCOUNT', 'You already have an account - {{conferenceName}}', E'Hello {{firstName}},\n\nSomeone, probably you, tried to register at {{conferenceName}} with this e-mail address. You already have an account.\n\nSign in: {{loginUrl}}\nForgot your password? {{resetUrl}}\n\nIf it was not you, ignore this message.', false, '{}', '{}', true, '{"firstName","loginUrl","resetUrl","conferenceName"}', 'Sent instead of the registration link when the address already has an account', NOW(), NOW())
ON CONFLICT ("eventType") DO NOTHING;

-- The address is confirmed before the account exists. An edited text stays.
UPDATE "email_templates"
SET "body" = E'Dear {{firstName}},\n\nYour account has been created successfully.', "updatedAt" = NOW()
WHERE "eventType" = 'ACCOUNT_CREATED'
  AND "body" = E'Dear {{firstName}},\n\nYour account has been created successfully.\n\nPlease verify your email address to get started.';

UPDATE "email_templates"
SET "description" = 'Sent to confirm a changed or not yet confirmed e-mail address'
WHERE "eventType" = 'EMAIL_VERIFICATION';
