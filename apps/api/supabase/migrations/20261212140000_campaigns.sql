-- Campaigns, structured quests, brand kit and assets, draft cuts.
-- Design decisions 2026-12-12 (trueGC design decisions.md). Safe to re-run.

create table if not exists public.campaigns (
  id uuid primary key default gen_random_uuid(),
  organiser_id uuid not null references public.users (id),
  name text not null,
  type text not null check (type in ('single', 'multi')),
  cover_url text,
  stage text not null default 'DRAFT' check (stage in ('DRAFT', 'FILMING', 'READY')),
  settings jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists campaigns_organiser_idx
  on public.campaigns (organiser_id, created_at desc);

-- Quests: optional campaign link and structured fields.
alter table public.quests add column if not exists campaign_id uuid
  references public.campaigns (id) on delete cascade;
alter table public.quests add column if not exists role text;
alter table public.quests add column if not exists position integer not null default 0;
alter table public.quests add column if not exists status text not null default 'PUBLISHED';
alter table public.quests add column if not exists visible text;
alter table public.quests add column if not exists said text;
alter table public.quests add column if not exists vibe text;
alter table public.quests add column if not exists avoid text;
alter table public.quests add column if not exists reference_video_url text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'quests_role_check') then
    alter table public.quests add constraint quests_role_check
      check (role is null or role in ('hook', 'content', 'cta'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'quests_status_check') then
    alter table public.quests add constraint quests_status_check
      check (status in ('DRAFT', 'PUBLISHED'));
  end if;
end $$;

create index if not exists quests_campaign_idx on public.quests (campaign_id, position);

-- Cuts: optional campaign link and the DRAFT status.
alter table public.cuts add column if not exists campaign_id uuid
  references public.campaigns (id) on delete cascade;
alter table public.cuts add column if not exists approved_at timestamptz;
alter table public.cuts drop constraint if exists cuts_status_check;
alter table public.cuts add constraint cuts_status_check
  check (status in ('DRAFT', 'RENDERING', 'READY', 'APPROVED', 'FAILED'));

create index if not exists cuts_campaign_idx on public.cuts (campaign_id, created_at desc);
create index if not exists cuts_approved_idx on public.cuts (approved_at desc) where status = 'APPROVED';

-- Brand kit: one row per organiser. Assets: uploaded files (logo, font, ...).
create table if not exists public.brand_kits (
  organiser_id uuid primary key references public.users (id) on delete cascade,
  logo_url text,
  primary_color text not null default '#1F3AFF',
  accent_color text not null default '#FF7A1A',
  palette jsonb not null default '[]'::jsonb,
  font text not null default 'Bricolage Grotesque',
  font_url text,
  updated_at timestamptz not null default now()
);

create table if not exists public.brand_assets (
  id uuid primary key default gen_random_uuid(),
  organiser_id uuid not null references public.users (id) on delete cascade,
  kind text not null check (kind in ('logo', 'font', 'song', 'sound', 'cover', 'reference')),
  name text not null,
  url text not null,
  created_at timestamptz not null default now()
);

create index if not exists brand_assets_organiser_idx
  on public.brand_assets (organiser_id, kind, created_at desc);

alter table public.campaigns enable row level security;
alter table public.brand_kits enable row level security;
alter table public.brand_assets enable row level security;
