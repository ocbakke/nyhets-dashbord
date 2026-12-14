begin;

-- Bruk samme ID-type som sakene i denne databasen.
create table public.news_item_handling as
  select id as news_item_id from public.news_items with no data;

alter table public.news_item_handling
  add primary key (news_item_id),
  add foreign key (news_item_id) references public.news_items (id) on delete cascade;

alter table public.news_item_handling enable row level security;
revoke all on public.news_item_handling from public, anon, authenticated;
grant select, insert, delete on public.news_item_handling to anon, authenticated;

-- Dashbordets lesere kan markere og angre på saker de har lesetilgang til.
create policy handle_visible_news on public.news_item_handling
  for all to anon, authenticated
  using (exists (select 1 from public.news_items n where n.id = news_item_id))
  with check (exists (select 1 from public.news_items n where n.id = news_item_id));

commit;
