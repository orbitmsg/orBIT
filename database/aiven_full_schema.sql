CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE SEQUENCE IF NOT EXISTS public.user_public_id_seq
  AS BIGINT
  START WITH 10000000
  INCREMENT BY 1
  MINVALUE 10000000
  MAXVALUE 99999999
  NO CYCLE;

CREATE TABLE IF NOT EXISTS public.user_accounts (
  id BIGINT PRIMARY KEY DEFAULT nextval('public.user_public_id_seq'),
  public_id TEXT GENERATED ALWAYS AS (id::TEXT) STORED UNIQUE,
  auth_user_id TEXT NOT NULL UNIQUE,
  signing_public_key TEXT,
  nickname TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_user_accounts_auth_user_id
  ON public.user_accounts (auth_user_id);

CREATE TABLE IF NOT EXISTS public.profile_updates (
  id BIGSERIAL PRIMARY KEY,
  chat_id TEXT NOT NULL,
  sender_code TEXT,
  numeric_id TEXT,
  nickname TEXT,
  avatar_url TEXT,
  bio TEXT,
  username TEXT,
  birthday TEXT,
  profile_music JSONB,
  hide_profile_id BOOLEAN DEFAULT FALSE,
  is_online BOOLEAN,
  last_seen_ms BIGINT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_profile_updates_chat_updated
  ON public.profile_updates (chat_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_profile_updates_sender_code_lower_updated
  ON public.profile_updates (LOWER(sender_code), updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_profile_updates_numeric_id
  ON public.profile_updates (numeric_id);
CREATE INDEX IF NOT EXISTS idx_profile_updates_username_lower_updated
  ON public.profile_updates (LOWER(username), updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_profile_updates_username_trgm
  ON public.profile_updates USING gin (username gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_profile_updates_sender_code_trgm
  ON public.profile_updates USING gin (sender_code gin_trgm_ops);
CREATE UNIQUE INDEX IF NOT EXISTS idx_profile_updates_unique_sender_code
  ON public.profile_updates (LOWER(sender_code))
  WHERE sender_code IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.user_public_keys (
  user_code TEXT PRIMARY KEY,
  identity_key TEXT NOT NULL,
  identity_signing_key TEXT,
  signed_pre_key TEXT NOT NULL,
  pre_key_signature TEXT NOT NULL,
  one_time_pre_keys TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE OR REPLACE FUNCTION public.consume_one_time_pre_key(p_user_code TEXT)
RETURNS JSON AS $$
DECLARE
  v_raw TEXT;
  v_first TEXT;
  v_rest TEXT;
  v_sep INTEGER;
  v_key_id INTEGER;
  v_pub TEXT;
BEGIN
  SELECT one_time_pre_keys INTO v_raw
  FROM public.user_public_keys
  WHERE user_code = p_user_code
  FOR UPDATE;

  IF NOT FOUND OR v_raw IS NULL OR length(trim(v_raw)) = 0 THEN
    RETURN NULL;
  END IF;

  v_raw := trim(both '/' from trim(v_raw));
  v_sep := position('/' in v_raw);
  IF v_sep > 0 THEN
    v_first := substr(v_raw, 1, v_sep - 1);
    v_rest := substr(v_raw, v_sep + 1);
  ELSE
    v_first := v_raw;
    v_rest := '';
  END IF;

  v_sep := position(':' in v_first);
  IF v_sep <= 1 THEN
    RETURN NULL;
  END IF;

  v_key_id := substr(v_first, 1, v_sep - 1)::INTEGER;
  v_pub := substr(v_first, v_sep + 1);

  UPDATE public.user_public_keys
  SET one_time_pre_keys = v_rest,
      updated_at = NOW()
  WHERE user_code = p_user_code;

  RETURN json_build_object(
    'keyId', v_key_id,
    'publicKey', v_pub
  );
END;
$$ LANGUAGE plpgsql;

CREATE TABLE IF NOT EXISTS public.messages (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::TEXT,
  chat_id TEXT NOT NULL CHECK (length(chat_id) <= 128),
  sender_id TEXT NOT NULL,
  recipient_id TEXT NOT NULL,
  ciphertext TEXT NOT NULL CHECK (length(ciphertext) <= 65536),
  message_index INTEGER DEFAULT 0,
  dh_public_key TEXT,
  prev_chain_count INTEGER,
  delivered BOOLEAN NOT NULL DEFAULT FALSE,
  expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_messages_recipient_undelivered_fast
  ON public.messages (recipient_id, created_at ASC, message_index ASC)
  WHERE delivered = false;
CREATE INDEX IF NOT EXISTS idx_messages_chat_created
  ON public.messages (chat_id, created_at ASC);

CREATE TABLE IF NOT EXISTS public.handshakes (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::TEXT,
  chat_id TEXT NOT NULL,
  recipient_code TEXT NOT NULL,
  sender_nickname TEXT NOT NULL,
  sender_public_key TEXT NOT NULL CHECK (length(sender_public_key) <= 256),
  sender_avatar_url TEXT,
  sender_code TEXT,
  consumed BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_handshakes_recipient_unconsumed_fast
  ON public.handshakes (recipient_code, created_at ASC)
  WHERE consumed = false;
CREATE INDEX IF NOT EXISTS idx_handshakes_chat_created
  ON public.handshakes (chat_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.non_messages (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::TEXT,
  chat_id TEXT NOT NULL,
  sender_id TEXT NOT NULL,
  recipient_id TEXT NOT NULL,
  ciphertext TEXT NOT NULL,
  message_index INTEGER DEFAULT 0,
  delivered BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_non_messages_recipient_undelivered_fast
  ON public.non_messages (recipient_id, created_at ASC)
  WHERE delivered = false;

CREATE TABLE IF NOT EXISTS public.message_reactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  chat_id TEXT NOT NULL,
  message_id TEXT NOT NULL,
  emoji TEXT NOT NULL,
  user_id TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT unique_user_message_emoji UNIQUE (chat_id, message_id, user_id, emoji)
);

CREATE INDEX IF NOT EXISTS idx_message_reactions_chat_msg
  ON public.message_reactions (chat_id, message_id);

CREATE TABLE IF NOT EXISTS public.user_configs (
  user_id TEXT PRIMARY KEY,
  config_blob TEXT NOT NULL,
  version BIGINT NOT NULL DEFAULT 1,
  signature TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.developers (
  code TEXT PRIMARY KEY,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.forwarded_message_refs (
  id TEXT PRIMARY KEY,
  source_chat_id TEXT NOT NULL,
  source_message_id TEXT NOT NULL,
  creator_code TEXT NOT NULL,
  media_url TEXT,
  media_key TEXT,
  is_anonymous BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_forwarded_refs_source_msg
  ON public.forwarded_message_refs (source_message_id);

CREATE TABLE IF NOT EXISTS public.forwarded_message_grants (
  id TEXT PRIMARY KEY,
  ref_id TEXT NOT NULL REFERENCES public.forwarded_message_refs(id) ON DELETE CASCADE,
  source_message_id TEXT NOT NULL,
  grantee_code TEXT NOT NULL,
  granted_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (ref_id, grantee_code)
);

CREATE INDEX IF NOT EXISTS idx_forwarded_grants_grantee_msg
  ON public.forwarded_message_grants (grantee_code, source_message_id);

CREATE OR REPLACE FUNCTION public.trg_fn_delete_consumed_handshakes()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.consumed = TRUE THEN
    DELETE FROM public.handshakes WHERE id = NEW.id;
    RETURN NULL;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_auto_delete_consumed_handshakes ON public.handshakes;
CREATE TRIGGER trg_auto_delete_consumed_handshakes
AFTER UPDATE OF consumed ON public.handshakes
FOR EACH ROW
WHEN (NEW.consumed = TRUE)
EXECUTE FUNCTION public.trg_fn_delete_consumed_handshakes();

CREATE OR REPLACE FUNCTION public.trg_fn_delete_delivered_messages()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.delivered = TRUE THEN
    DELETE FROM public.messages WHERE id = NEW.id;
    RETURN NULL;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_auto_delete_delivered_messages ON public.messages;
CREATE TRIGGER trg_auto_delete_delivered_messages
AFTER UPDATE OF delivered ON public.messages
FOR EACH ROW
WHEN (NEW.delivered = TRUE)
EXECUTE FUNCTION public.trg_fn_delete_delivered_messages();

CREATE OR REPLACE FUNCTION public.trg_fn_delete_delivered_non_messages()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.delivered = TRUE THEN
    DELETE FROM public.non_messages WHERE id = NEW.id;
    RETURN NULL;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_auto_delete_delivered_non_messages ON public.non_messages;
CREATE TRIGGER trg_auto_delete_delivered_non_messages
AFTER UPDATE OF delivered ON public.non_messages
FOR EACH ROW
WHEN (NEW.delivered = TRUE)
EXECUTE FUNCTION public.trg_fn_delete_delivered_non_messages();

DO $$
BEGIN
  CREATE EXTENSION IF NOT EXISTS pg_cron;
  PERFORM cron.schedule(
    'orbita-cleanup-stale-handshakes',
    '*/30 * * * *',
    $job$DELETE FROM public.handshakes WHERE consumed = TRUE OR created_at < NOW() - INTERVAL '3 days';$job$
  );
  PERFORM cron.schedule(
    'orbita-cleanup-stale-messages',
    '*/30 * * * *',
    $job$DELETE FROM public.messages WHERE delivered = TRUE OR created_at < NOW() - INTERVAL '7 days';$job$
  );
  PERFORM cron.schedule(
    'orbita-cleanup-stale-non-messages',
    '*/30 * * * *',
    $job$DELETE FROM public.non_messages WHERE delivered = TRUE OR created_at < NOW() - INTERVAL '3 days';$job$
  );
EXCEPTION
  WHEN OTHERS THEN
    NULL;
END $$;

CREATE TABLE IF NOT EXISTS public.user_cloud_security (
  auth_user_id TEXT PRIMARY KEY,
  public_id TEXT,
  password_salt TEXT,
  password_hash TEXT,
  encrypted_seed_bundle TEXT,
  recovery_email TEXT,
  recovery_email_verified BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.user_devices (
  id BIGSERIAL PRIMARY KEY,
  auth_user_id TEXT NOT NULL,
  device_id TEXT NOT NULL,
  device_name TEXT NOT NULL,
  app_name TEXT NOT NULL DEFAULT 'orBIT Desktop',
  app_version TEXT NOT NULL DEFAULT '2.3.2',
  platform TEXT NOT NULL DEFAULT 'desktop',
  location TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  revoked_at TIMESTAMPTZ,
  UNIQUE (auth_user_id, device_id)
);

CREATE INDEX IF NOT EXISTS idx_user_devices_auth_active
  ON public.user_devices (auth_user_id, revoked_at, last_seen_at DESC);
