-- Eksisterende markeringer får tidspunktet for migreringen.
alter table public.news_item_handling
  add column handled_at timestamptz not null default now();
