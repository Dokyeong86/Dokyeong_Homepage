-- First-run policy (POC-G1A §5-1): unset/'' scope → 0 rows. Comparison only — not the decision.
ALTER POLICY owner_isolation ON entities
  USING (owner_id = NULLIF(current_setting('app.user_id', true), '')::uuid)
  WITH CHECK (owner_id = NULLIF(current_setting('app.user_id', true), '')::uuid);
ALTER POLICY owner_isolation ON relations
  USING (owner_id = NULLIF(current_setting('app.user_id', true), '')::uuid)
  WITH CHECK (owner_id = NULLIF(current_setting('app.user_id', true), '')::uuid);
