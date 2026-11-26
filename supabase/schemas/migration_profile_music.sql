DO $$
BEGIN
  IF EXISTS (SELECT FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'profiles') THEN
    ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS profile_music JSONB;
  END IF;

  IF EXISTS (SELECT FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'profile_updates') THEN
    ALTER TABLE public.profile_updates ADD COLUMN IF NOT EXISTS profile_music JSONB;
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';
