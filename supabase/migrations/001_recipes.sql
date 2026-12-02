-- Basil: step 1 schema. Run once in Supabase (SQL Editor > New query > paste > Run).
-- Every row belongs to the signed-in user, and Row Level Security makes sure
-- nobody else can read or change it.

create table if not exists public.recipes (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null default auth.uid() references auth.users on delete cascade,
  -- searchable/sortable copies of a few fields
  title text not null,
  course text,
  rating smallint not null default 0,
  favorite boolean not null default false,
  source text not null default 'manual',      -- manual | link | plantoeat
  source_url text,
  external_id text,                            -- id from Plan to Eat etc, to avoid duplicate imports
  times_cooked int not null default 0,
  last_cooked_at timestamptz,
  -- the full recipe (ingredients, steps, notes…) as the app sees it
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists recipes_owner_updated on public.recipes (owner, updated_at desc);
create unique index if not exists recipes_owner_external on public.recipes (owner, source, external_id) where external_id is not null;

alter table public.recipes enable row level security;

drop policy if exists "own recipes" on public.recipes;
create policy "own recipes" on public.recipes
  for all using (owner = auth.uid()) with check (owner = auth.uid());

-- Photo storage: public-read bucket (random file names), only the owner can upload/delete.
insert into storage.buckets (id, name, public) values ('photos', 'photos', true)
  on conflict (id) do nothing;

drop policy if exists "upload own photos" on storage.objects;
create policy "upload own photos" on storage.objects for insert to authenticated
  with check (bucket_id = 'photos' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "delete own photos" on storage.objects;
create policy "delete own photos" on storage.objects for delete to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = auth.uid()::text);

-- Newer Supabase projects don't give the app's logged-in role access to new tables automatically.
grant usage on schema public to authenticated;
grant select, insert, update, delete on public.recipes to authenticated;
