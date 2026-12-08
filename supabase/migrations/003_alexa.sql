-- Basil: Alexa voice commands. Run once in Supabase SQL Editor.
-- Remembers each Alexa request id for a short while so the same request is never handled twice.
create table if not exists public.alexa_requests (
  request_id text primary key,
  owner uuid not null references auth.users on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists alexa_requests_created on public.alexa_requests (created_at);

-- Only the server (with its private service key) uses this table; the app and the public can't.
alter table public.alexa_requests enable row level security;
revoke all on public.alexa_requests from anon, authenticated;
