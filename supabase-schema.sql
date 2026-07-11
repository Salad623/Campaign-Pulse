-- Campaign Pulse: Supabase schema
-- Run this in Supabase SQL Editor, then enable Anonymous Sign-ins.

create extension if not exists pgcrypto;

create table if not exists public.campaigns (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid(),
  title text not null check (char_length(title) between 1 and 55),
  purpose text not null check (char_length(purpose) between 1 and 220),
  mission text not null check (char_length(mission) between 1 and 160),
  emoji text not null default '🚀',
  target integer not null check (target between 5 and 1000000),
  impact_unit text not null check (char_length(impact_unit) between 1 and 24),
  created_at timestamptz not null default now()
);

create table if not exists public.participants (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns(id) on delete cascade,
  user_id uuid not null default auth.uid(),
  display_name text not null check (char_length(display_name) between 1 and 40),
  joined_at timestamptz not null default now(),
  unique(campaign_id, user_id)
);

create table if not exists public.completions (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns(id) on delete cascade,
  user_id uuid not null default auth.uid(),
  display_name text not null check (char_length(display_name) between 1 and 40),
  proof_note text not null check (char_length(proof_note) between 1 and 180),
  impact_amount integer not null check (impact_amount between 1 and 9999),
  day_key date not null default current_date,
  created_at timestamptz not null default now(),
  unique(campaign_id, user_id, day_key)
);

alter table public.campaigns enable row level security;
alter table public.participants enable row level security;
alter table public.completions enable row level security;

drop policy if exists "Campaigns are readable" on public.campaigns;
create policy "Campaigns are readable"
on public.campaigns for select
using (true);

drop policy if exists "Authenticated users create campaigns" on public.campaigns;
create policy "Authenticated users create campaigns"
on public.campaigns for insert
to authenticated
with check (owner_id = auth.uid());

drop policy if exists "Owners update campaigns" on public.campaigns;
create policy "Owners update campaigns"
on public.campaigns for update
to authenticated
using (owner_id = auth.uid())
with check (owner_id = auth.uid());

drop policy if exists "Participants are readable" on public.participants;
create policy "Participants are readable"
on public.participants for select
using (true);

drop policy if exists "Users join as themselves" on public.participants;
create policy "Users join as themselves"
on public.participants for insert
to authenticated
with check (user_id = auth.uid());

drop policy if exists "Users update themselves" on public.participants;
create policy "Users update themselves"
on public.participants for update
to authenticated
using (user_id = auth.uid())
with check (user_id = auth.uid());

drop policy if exists "Completions are readable" on public.completions;
create policy "Completions are readable"
on public.completions for select
using (true);

drop policy if exists "Users add their own completion" on public.completions;
create policy "Users add their own completion"
on public.completions for insert
to authenticated
with check (user_id = auth.uid());

create index if not exists participants_campaign_idx on public.participants(campaign_id);
create index if not exists completions_campaign_created_idx on public.completions(campaign_id, created_at desc);
