-- Time window and limited places per sidequest. Additive, safe to re-run.

alter table public.quests add column if not exists duration_min integer;
alter table public.quests add column if not exists closes_at timestamptz;
alter table public.quests add column if not exists spots integer;
alter table public.submissions add column if not exists file_deleted boolean not null default false;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'quests_duration_check') then
    alter table public.quests add constraint quests_duration_check check (duration_min between 30 and 1440);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'quests_spots_check') then
    alter table public.quests add constraint quests_spots_check check (spots between 1 and 1000);
  end if;
end $$;
