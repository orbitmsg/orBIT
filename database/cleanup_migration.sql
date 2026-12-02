BEGIN;

ALTER TABLE public.user_public_keys
  ADD COLUMN IF NOT EXISTS one_time_pre_keys TEXT NOT NULL DEFAULT '';

DO $$
BEGIN
  IF to_regclass('public.groups') IS NOT NULL THEN
    ALTER TABLE public.groups
      ADD COLUMN IF NOT EXISTS permissions JSONB NOT NULL DEFAULT '{"canSendMessages":true,"canSendMedia":true,"canPinMessages":false,"canInviteUsers":true}'::jsonb;
  END IF;
END $$;

DO $$
BEGIN
  IF to_regclass('public.one_time_pre_keys') IS NOT NULL THEN
    WITH agg AS (
      SELECT
        user_code,
        STRING_AGG(key_id::TEXT || ':' || public_key, '/' ORDER BY created_at ASC, key_id ASC) AS packed
      FROM public.one_time_pre_keys
      GROUP BY user_code
    )
    UPDATE public.user_public_keys u
    SET one_time_pre_keys = CASE
          WHEN length(trim(u.one_time_pre_keys)) > 0 THEN u.one_time_pre_keys || '/' || agg.packed
          ELSE agg.packed
        END,
        updated_at = NOW()
    FROM agg
    WHERE u.user_code = agg.user_code;

    DROP TABLE public.one_time_pre_keys CASCADE;
  END IF;
END $$;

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

WITH ranked_profiles AS (
  SELECT
    id,
    ROW_NUMBER() OVER (
      PARTITION BY COALESCE(NULLIF(LOWER(sender_code), ''), LOWER(chat_id))
      ORDER BY updated_at DESC, id DESC
    ) AS rn
  FROM public.profile_updates
)
DELETE FROM public.profile_updates p
USING ranked_profiles r
WHERE p.id = r.id AND r.rn > 1;

DROP INDEX IF EXISTS public.idx_profile_updates_chat_id;
DROP INDEX IF EXISTS public.idx_profile_updates_sender_code_updated;
DROP INDEX IF EXISTS public.idx_profile_updates_username;
DROP INDEX IF EXISTS public.idx_messages_chat_id_pk;
DROP INDEX IF EXISTS public.idx_groups_invite_code;

DO $$
BEGIN
  IF to_regclass('public.group_sender_key_envelopes') IS NOT NULL THEN
    WITH ranked_env AS (
      SELECT
        id,
        ROW_NUMBER() OVER (
          PARTITION BY group_id, sender_code, recipient_code
          ORDER BY epoch DESC, created_at DESC, key_id DESC
        ) AS rn
      FROM public.group_sender_key_envelopes
    )
    DELETE FROM public.group_sender_key_envelopes e
    USING ranked_env r
    WHERE e.id = r.id AND r.rn > 1;

    ALTER TABLE public.group_sender_key_envelopes
      DROP COLUMN IF EXISTS sender_ephemeral_key;
  END IF;
END $$;

DELETE FROM public.messages WHERE delivered = TRUE OR (expires_at IS NOT NULL AND expires_at < NOW());
DELETE FROM public.handshakes WHERE consumed = TRUE;

UPDATE public.profile_updates p
SET is_online = COALESCE(dup.is_online, p.is_online),
    last_seen_ms = GREATEST(COALESCE(p.last_seen_ms, 0), COALESCE(dup.last_seen_ms, 0))
FROM public.user_accounts a
JOIN public.profile_updates dup
  ON dup.sender_code = a.auth_user_id
WHERE p.sender_code = a.public_id
  AND dup.id <> p.id
  AND dup.nickname IS NULL;

DELETE FROM public.profile_updates dup
USING public.user_accounts a
WHERE dup.sender_code = a.auth_user_id
  AND dup.nickname IS NULL
  AND EXISTS (
    SELECT 1 FROM public.profile_updates p WHERE p.sender_code = a.public_id
  );

DELETE FROM public.profile_updates
WHERE nickname IS NULL
  AND username IS NULL
  AND bio IS NULL
  AND avatar_url IS NULL
  AND sender_code ~ '^[0-9a-f]{8}-[0-9a-f]{4}-';

COMMIT;
