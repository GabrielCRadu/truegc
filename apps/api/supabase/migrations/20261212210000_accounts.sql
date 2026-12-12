-- Attendee accounts: email sign-in (code sent by Supabase Auth) and the
-- accepted terms version. Safe to re-run.

alter table public.users add column if not exists email text;
alter table public.users add column if not exists terms_version text;
alter table public.users add column if not exists terms_accepted_at timestamptz;

create unique index if not exists users_email_idx on public.users (email) where email is not null;
