-- Service level chosen for a grading submission (admin can set it when creating on behalf of a customer).
ALTER TABLE grading_submissions ADD COLUMN service_level TEXT NOT NULL DEFAULT 'STANDARD';
