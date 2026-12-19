-- Limits that keep one account from using up the free plan or spamming the database.
-- They live here because the browser talks to Supabase directly, so anything
-- enforced only in the app could be skipped. The SQL editor is not limited.
begin;

-- Not exposed through the API.
create schema private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

create index on public.branches (user_id);
create index on public.items (user_id);

-- 1. Speed: at most 120 adds or edits a minute per user. Deletes are not counted,
--    because deleting one roadmap sets off many of them.
create table private.write_counts (
  user_id uuid primary key references auth.users (id) on delete cascade,
  window_start timestamptz not null default now(),
  writes integer not null default 1
);
-- No policies: only the function below, which runs as the table's owner, can use it.
alter table private.write_counts enable row level security;

create function private.limit_writes() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_writes integer;
begin
  -- Depth above 1 means another trigger caused this write, not the user.
  if v_user is null or pg_trigger_depth() > 1 then return null; end if;
  insert into private.write_counts as c (user_id) values (v_user)
  on conflict (user_id) do update set
    writes = case when c.window_start < now() - interval '1 minute' then 1 else c.writes + 1 end,
    window_start = case when c.window_start < now() - interval '1 minute' then now() else c.window_start end
  returning writes into v_writes;
  if v_writes > 120 then
    raise sqlstate 'PT429' using message = 'Too many changes at once. Wait a minute and try again.';
  end if;
  return null;
end $$;

create trigger limit_writes before insert or update on public.roadmaps
  for each statement execute function private.limit_writes();
create trigger limit_writes before insert or update on public.branches
  for each statement execute function private.limit_writes();
create trigger limit_writes before insert or update on public.items
  for each statement execute function private.limit_writes();

-- 2. Size: how much one user can store in total.
create function private.check_quota() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_count integer;
begin
  if v_user is null then return null; end if;
  execute format('select count(*) from public.%I where user_id = $1', tg_table_name) into v_count using v_user;
  if v_count > tg_argv[0]::integer then
    raise exception 'You have reached the limit of % %. Delete some to add more.', tg_argv[0], tg_table_name;
  end if;
  return null;
end $$;

create trigger check_quota after insert on public.roadmaps
  for each statement execute function private.check_quota('20');
create trigger check_quota after insert on public.branches
  for each statement execute function private.check_quota('300');
create trigger check_quota after insert on public.items
  for each statement execute function private.check_quota('1000');

alter table public.items add constraint items_images_limit
  check (cardinality(images) <= 20 and pg_column_size(images) <= 8192);

-- 3. Images: 50 per user, 2 MB each.
update storage.buckets set file_size_limit = 2097152 where id = 'images';

create function private.image_count() returns bigint
language sql stable security definer set search_path = '' as $$
  select count(*) from storage.objects
  where bucket_id = 'images' and (storage.foldername(name))[1] = auth.uid()::text
$$;
revoke execute on function private.image_count() from public;
grant execute on function private.image_count() to authenticated;

drop policy "add own images" on storage.objects;
create policy "add own images" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'images'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (select private.image_count()) < 50
  );

commit;
