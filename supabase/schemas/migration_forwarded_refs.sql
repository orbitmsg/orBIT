CREATE TABLE IF NOT EXISTS public.forwarded_message_refs (
    id TEXT PRIMARY KEY,
    source_chat_id TEXT NOT NULL,
    source_message_id TEXT NOT NULL,
    creator_code TEXT NOT NULL,
    media_url TEXT,
    media_key TEXT,
    is_anonymous BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_forwarded_refs_source_msg
ON public.forwarded_message_refs (source_message_id);

CREATE TABLE IF NOT EXISTS public.forwarded_message_grants (
    id TEXT PRIMARY KEY,
    ref_id TEXT NOT NULL REFERENCES public.forwarded_message_refs(id) ON DELETE CASCADE,
    source_message_id TEXT NOT NULL,
    grantee_code TEXT NOT NULL,
    granted_by TEXT NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE (ref_id, grantee_code)
);

CREATE INDEX IF NOT EXISTS idx_forwarded_grants_grantee_msg
ON public.forwarded_message_grants (grantee_code, source_message_id);

ALTER TABLE public.forwarded_message_refs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.forwarded_message_grants ENABLE ROW LEVEL SECURITY;

REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.forwarded_message_refs FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.forwarded_message_grants FROM anon, authenticated;

GRANT SELECT ON public.forwarded_message_refs TO anon, authenticated;
GRANT SELECT ON public.forwarded_message_grants TO anon, authenticated;
GRANT ALL ON public.forwarded_message_refs TO service_role, postgres;
GRANT ALL ON public.forwarded_message_grants TO service_role, postgres;

DROP POLICY IF EXISTS "Allow granted ref read" ON public.forwarded_message_refs;
CREATE POLICY "Allow granted ref read" ON public.forwarded_message_refs
FOR SELECT USING (
  EXISTS (
    SELECT 1 FROM public.forwarded_message_grants g
    WHERE g.ref_id = id AND g.source_message_id = source_message_id
  )
);

DROP POLICY IF EXISTS "Allow grantee single grant read" ON public.forwarded_message_grants;
CREATE POLICY "Allow grantee single grant read" ON public.forwarded_message_grants
FOR SELECT USING (true);

NOTIFY pgrst, 'reload schema';
