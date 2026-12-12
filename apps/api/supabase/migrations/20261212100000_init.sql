-- trueGC initial schema. Safe to re-run (if not exists / on conflict).
-- RLS on, no policies: only the API (service role) touches data.

create table if not exists public.users (
  id uuid primary key default gen_random_uuid(),
  role text not null check (role in ('organiser', 'attendee')),
  name text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.quests (
  id uuid primary key default gen_random_uuid(),
  organiser_id uuid not null references public.users (id),
  title text not null,
  description text not null,
  criteria jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

-- One brand row per quest.
create table if not exists public.brands (
  quest_id uuid primary key references public.quests (id) on delete cascade,
  logo_url text,
  primary_color text not null default '#111111',
  accent_color text not null default '#ff3366',
  font text not null default 'Inter',
  cta_text text not null default 'Join the quest',
  updated_at timestamptz not null default now()
);

create table if not exists public.submissions (
  id uuid primary key default gen_random_uuid(),
  quest_id uuid not null references public.quests (id) on delete cascade,
  attendee_id uuid not null references public.users (id),
  status text not null default 'UPLOADED'
    check (status in ('UPLOADED', 'PROCESSING', 'SCORED', 'REJECTED')),
  storage_path text not null,
  score real,
  brand_safe boolean,
  reject_reason text,
  analysis jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists submissions_quest_score_idx
  on public.submissions (quest_id, score desc nulls last);
create index if not exists submissions_status_idx
  on public.submissions (status);

create table if not exists public.cuts (
  id uuid primary key default gen_random_uuid(),
  quest_id uuid not null references public.quests (id) on delete cascade,
  status text not null default 'RENDERING'
    check (status in ('RENDERING', 'READY', 'APPROVED', 'FAILED')),
  timeline jsonb,
  video_url text,
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists cuts_quest_idx on public.cuts (quest_id, created_at desc);

alter table public.users enable row level security;
alter table public.quests enable row level security;
alter table public.brands enable row level security;
alter table public.submissions enable row level security;
alter table public.cuts enable row level security;

-- Storage buckets: uploads private (signed urls), renders + brand public.
insert into storage.buckets (id, name, public)
values
  ('uploads', 'uploads', false),
  ('renders', 'renders', true),
  ('brand', 'brand', true)
on conflict (id) do nothing;
