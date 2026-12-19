-- Supabase Dashboard -> SQL Editor -> New query -> einfügen -> Run. Mehrfaches Ausführen ist unproblematisch.
create table if not exists public.rooms (
  code text primary key,
  state jsonb not null,
  rev int not null default 0,
  updated_at timestamptz not null default now()
);
create index if not exists rooms_updated_at_idx on public.rooms (updated_at);

-- Der Raumzustand enthält private Standorte und geheime Stimmen: Browser dürfen die Tabelle NIE direkt lesen/schreiben.
-- Zugriff hat ausschließlich die Edge Function "game" (service_role).
alter table public.rooms enable row level security;
drop policy if exists "rooms lesen" on public.rooms;
revoke all on public.rooms from anon, authenticated;
grant all on public.rooms to service_role;

-- Einmalig: alte Räume aus früheren Versionen haben ein anderes Format und werden entfernt.
delete from public.rooms;
