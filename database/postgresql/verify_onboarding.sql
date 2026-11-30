-- Isolated migration verification only; transaction rolls back synthetic fixtures.
BEGIN;
INSERT INTO onboarding.applications(id,applicant_subject,sector,workflow_id,workflow_version,status)
VALUES('00000000-0000-4000-8000-000000000001','synthetic-subject','residential','ONB-RES-OWNER','2.0.0','draft');
INSERT INTO onboarding.submission_snapshots(application_id,revision,workflow_version,response)
VALUES('00000000-0000-4000-8000-000000000001',1,'2.0.0','{}');
DO $$ BEGIN
 BEGIN UPDATE onboarding.submission_snapshots SET response='{"changed":true}'; RAISE EXCEPTION 'Mutation unexpectedly allowed'; EXCEPTION WHEN raise_exception THEN IF SQLERRM <> 'Immutable onboarding evidence' THEN RAISE; END IF; END;
 BEGIN INSERT INTO onboarding.applications(id,applicant_subject,sector,workflow_id,workflow_version,status) VALUES('00000000-0000-4000-8000-000000000002','synthetic','unknown','test','2','draft'); RAISE EXCEPTION 'Invalid sector accepted'; EXCEPTION WHEN check_violation THEN NULL; END;
END $$;
ROLLBACK;
