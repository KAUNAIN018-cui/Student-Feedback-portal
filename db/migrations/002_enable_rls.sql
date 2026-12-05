-- 002_enable_rls: on Supabase, tables in "public" are reachable through its auto-generated
-- REST API with the public anon key. Row Level Security with no policies blocks that path;
-- the app connects as the table owner, which RLS does not restrict. Harmless on plain Postgres.
ALTER TABLE feedback ENABLE ROW LEVEL SECURITY;
ALTER TABLE contact_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE schema_migrations ENABLE ROW LEVEL SECURITY;
