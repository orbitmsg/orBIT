CREATE EXTENSION IF NOT EXISTS pg_trgm;

DO $$
BEGIN
  IF EXISTS (SELECT FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'profile_updates') THEN
    CREATE INDEX IF NOT EXISTS idx_profile_updates_sender_code_updated
    ON public.profile_updates (sender_code, updated_at DESC);

    CREATE INDEX IF NOT EXISTS idx_profile_updates_sender_code_lower_updated
    ON public.profile_updates (LOWER(sender_code), updated_at DESC);

    CREATE INDEX IF NOT EXISTS idx_profile_updates_username_trgm
    ON public.profile_updates USING gin (username gin_trgm_ops);

    CREATE INDEX IF NOT EXISTS idx_profile_updates_sender_code_trgm
    ON public.profile_updates USING gin (sender_code gin_trgm_ops);
  END IF;

  IF EXISTS (SELECT FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'non_messages') THEN
    CREATE INDEX IF NOT EXISTS idx_non_messages_recipient_undelivered_fast
    ON public.non_messages (recipient_id, created_at ASC)
    WHERE delivered = false;
  END IF;

  IF EXISTS (SELECT FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'message_reactions') THEN
    CREATE INDEX IF NOT EXISTS idx_message_reactions_chat_msg
    ON public.message_reactions (chat_id, message_id);
  END IF;
END $$;
