-- The job queue is not in the backup, so nothing would ever pick these rows up. Back to
-- draft, not re-queued: the lost server may have sent them after the backup was made.
DO $$
DECLARE
  campaigns int;
  announcements int;
  documents int;
BEGIN
  -- Backups older than scheduled sending lack these columns.
  IF NOT EXISTS (
    SELECT FROM information_schema.columns
    WHERE table_name = 'announcement' AND column_name = 'scheduled_at'
  ) THEN
    RETURN;
  END IF;

  UPDATE email_campaign
  SET status = 'DRAFT', scheduled_at = NULL, rendered_html = NULL, job_progress_id = NULL
  WHERE status IN ('SCHEDULED', 'QUEUED', 'SENDING');
  GET DIAGNOSTICS campaigns = ROW_COUNT;

  UPDATE announcement
  SET status = 'DRAFT', scheduled_at = NULL, rendered_html = NULL
  WHERE status IN ('SCHEDULED', 'PUBLISHING');
  GET DIAGNOSTICS announcements = ROW_COUNT;

  UPDATE generated_documents
  SET status = 'FAILED', error = 'Interrupted by a restore from backup. Generate it again.'
  WHERE status = 'PENDING';
  GET DIAGNOSTICS documents = ROW_COUNT;

  RAISE NOTICE 'returned to draft: % campaign(s), % announcement(s); marked failed: % document(s)',
    campaigns, announcements, documents;
END $$;
