-- Refuses the drop that follows (0048) while any free-model intake row
-- remains. The rows are deleted by `purge-model-intake --all --apply`, which
-- also deletes each request's photos from the `model-intake` bucket; a drop
-- before it would leave those photos behind, tied to nothing. A failed
-- migration stops the deploy before the new release starts.
DO $$
BEGIN
	IF EXISTS (SELECT 1 FROM "model_intake_submissions")
		OR EXISTS (SELECT 1 FROM "model_intake_letters")
		OR EXISTS (SELECT 1 FROM "model_intake_letter_scans") THEN
		RAISE EXCEPTION 'model intake tables still hold rows: run purge-model-intake --all --apply against this database first';
	END IF;
END $$;
