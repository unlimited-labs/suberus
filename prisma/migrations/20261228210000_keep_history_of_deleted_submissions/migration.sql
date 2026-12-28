-- Activity entries outlive the submission they are about.
ALTER TABLE "activity_log" DROP CONSTRAINT "activity_log_submissionId_fkey";
ALTER TABLE "activity_log" ADD CONSTRAINT "activity_log_submissionId_fkey" FOREIGN KEY ("submissionId") REFERENCES "submissions"("id") ON DELETE SET NULL ON UPDATE CASCADE;
