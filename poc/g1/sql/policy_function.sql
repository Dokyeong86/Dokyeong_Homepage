-- Decided policy (ADR-0003 §3.3): app.current_user_id(), 42501 on unset/'' scope.
ALTER POLICY owner_isolation ON entities
  USING (owner_id = app.current_user_id()) WITH CHECK (owner_id = app.current_user_id());
ALTER POLICY owner_isolation ON relations
  USING (owner_id = app.current_user_id()) WITH CHECK (owner_id = app.current_user_id());
