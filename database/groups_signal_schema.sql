CREATE TABLE IF NOT EXISTS public.groups (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT,
  avatar_url TEXT,
  avatars JSONB NOT NULL DEFAULT '[]'::jsonb,
  creator_code TEXT NOT NULL,
  invite_code TEXT UNIQUE,
  invite_revoked_at TIMESTAMPTZ,
  key_epoch INTEGER NOT NULL DEFAULT 1,
  permissions JSONB NOT NULL DEFAULT '{"canSendMessages":true,"canSendMedia":true,"canPinMessages":false,"canInviteUsers":true}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.group_members (
  id TEXT PRIMARY KEY,
  group_id TEXT NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE,
  user_code TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'member',
  added_by TEXT,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT unique_group_member UNIQUE (group_id, user_code)
);

CREATE INDEX IF NOT EXISTS idx_group_members_user_code
  ON public.group_members (user_code);

CREATE INDEX IF NOT EXISTS idx_group_members_group_id
  ON public.group_members (group_id, joined_at ASC);

CREATE TABLE IF NOT EXISTS public.group_sender_key_envelopes (
  id TEXT PRIMARY KEY,
  group_id TEXT NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE,
  sender_code TEXT NOT NULL,
  recipient_code TEXT NOT NULL,
  key_id BIGINT NOT NULL,
  epoch INTEGER NOT NULL DEFAULT 1,
  envelope TEXT NOT NULL,
  delivered BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT unique_group_sender_envelope UNIQUE (group_id, sender_code, recipient_code, key_id)
);

CREATE INDEX IF NOT EXISTS idx_group_sk_recipient
  ON public.group_sender_key_envelopes (group_id, recipient_code, created_at DESC);

CREATE TABLE IF NOT EXISTS public.group_messages (
  id TEXT PRIMARY KEY,
  group_id TEXT NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE,
  sender_code TEXT NOT NULL,
  key_id BIGINT NOT NULL DEFAULT 0,
  iteration INTEGER NOT NULL DEFAULT 0,
  ciphertext TEXT NOT NULL,
  reply_to_id TEXT,
  msg_kind TEXT NOT NULL DEFAULT 'chat',
  edited_at TIMESTAMPTZ,
  pinned BOOLEAN NOT NULL DEFAULT FALSE,
  deleted_for_all BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_group_messages_group_created
  ON public.group_messages (group_id, created_at ASC);

CREATE TABLE IF NOT EXISTS public.group_message_reads (
  id TEXT PRIMARY KEY,
  group_id TEXT NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE,
  message_id TEXT NOT NULL REFERENCES public.group_messages(id) ON DELETE CASCADE,
  reader_code TEXT NOT NULL,
  read_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT unique_group_message_reader UNIQUE (message_id, reader_code)
);

CREATE INDEX IF NOT EXISTS idx_group_reads_group_msg
  ON public.group_message_reads (group_id, message_id, read_at ASC);

CREATE TABLE IF NOT EXISTS public.group_calls (
  id TEXT PRIMARY KEY,
  group_id TEXT NOT NULL UNIQUE REFERENCES public.groups(id) ON DELETE CASCADE,
  room_name TEXT NOT NULL,
  call_type TEXT NOT NULL DEFAULT 'audio',
  started_by TEXT NOT NULL,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  participants JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
