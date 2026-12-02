-- Basil: meal plan + shopping list storage. Run once in Supabase SQL Editor.

create table if not exists public.meal_plan (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null default auth.uid() references auth.users on delete cascade,
  day date not null,
  slot text not null default 'dinner',          -- breakfast | lunch | dinner
  recipe_id uuid references public.recipes on delete cascade,
  servings numeric,
  created_at timestamptz not null default now()
);
create index if not exists meal_plan_owner_day on public.meal_plan (owner, day);

-- Small settings and lists: which store you buy each item at, ticked-off
-- shopping items, extra items you added by hand, etc.
create table if not exists public.kv (
  owner uuid not null default auth.uid() references auth.users on delete cascade,
  key text not null,
  value jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (owner, key)
);

alter table public.meal_plan enable row level security;
alter table public.kv enable row level security;

drop policy if exists "own plan" on public.meal_plan;
create policy "own plan" on public.meal_plan for all using (owner = auth.uid()) with check (owner = auth.uid());
drop policy if exists "own kv" on public.kv;
create policy "own kv" on public.kv for all using (owner = auth.uid()) with check (owner = auth.uid());

grant select, insert, update, delete on public.meal_plan to authenticated;
grant select, insert, update, delete on public.kv to authenticated;
