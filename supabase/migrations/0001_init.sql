-- ReTrac schema. Every row is owned by a user; composite foreign keys stop rows
-- from pointing at another user's (or another roadmap's) data.

create table public.roadmaps (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 200),
  description text not null default '' check (char_length(description) <= 10000),
  created_at timestamptz not null default now(),
  unique (id, user_id)
);

-- A branch with no parent item is the roadmap's main path.
create table public.branches (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  roadmap_id uuid not null,
  parent_item_id uuid,
  title text not null default '' check (char_length(title) <= 200),
  description text not null default '' check (char_length(description) <= 10000),
  created_at timestamptz not null default now(),
  unique (id, roadmap_id, user_id),
  foreign key (roadmap_id, user_id) references public.roadmaps (id, user_id) on delete cascade
);

create table public.items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  roadmap_id uuid not null,
  branch_id uuid not null,
  title text not null check (char_length(title) between 1 and 200),
  description text not null default '' check (char_length(description) <= 10000),
  due_date date,
  done boolean not null default false,
  images text[] not null default '{}', -- paths in the "images" storage bucket
  position integer not null,
  created_at timestamptz not null default now(),
  unique (id, roadmap_id, user_id),
  foreign key (branch_id, roadmap_id, user_id)
    references public.branches (id, roadmap_id, user_id) on delete cascade
);

alter table public.branches add foreign key (parent_item_id, roadmap_id, user_id)
  references public.items (id, roadmap_id, user_id) on delete cascade;

create unique index one_main_path on public.branches (roadmap_id) where parent_item_id is null;
create index on public.roadmaps (user_id);
create index on public.branches (roadmap_id);
create index on public.branches (parent_item_id);
create index on public.items (roadmap_id);
create index on public.items (branch_id, position);

-- Security: users only ever see and change their own rows.
alter table public.roadmaps enable row level security;
alter table public.branches enable row level security;
alter table public.items enable row level security;

create policy "own roadmaps" on public.roadmaps for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own branches" on public.branches for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own items" on public.items for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

revoke all on public.roadmaps, public.branches, public.items from anon;
grant select, insert, update, delete on public.roadmaps, public.branches, public.items to authenticated;

-- Every roadmap gets its main path automatically.
create function public.create_main_path() returns trigger
language plpgsql set search_path = '' as $$
begin
  insert into public.branches (user_id, roadmap_id) values (new.user_id, new.id);
  return new;
end $$;
create trigger create_main_path after insert on public.roadmaps
  for each row execute function public.create_main_path();

-- Items inserted without a position go to the end of their branch.
create function public.set_item_position() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.position is null then
    select coalesce(max(position) + 1, 0) into new.position
    from public.items where branch_id = new.branch_id;
  end if;
  return new;
end $$;
create trigger set_item_position before insert on public.items
  for each row execute function public.set_item_position();

create view public.roadmap_progress with (security_invoker = true) as
  select r.id, r.title, r.description, r.created_at,
         count(i.id)::int as total,
         (count(i.id) filter (where i.done))::int as done
  from public.roadmaps r left join public.items i on i.roadmap_id = r.id
  group by r.id;
revoke all on public.roadmap_progress from anon;
grant select on public.roadmap_progress to authenticated;

-- Move an item (and any branches hanging off it) to a place in a branch.
create function public.move_item(p_item uuid, p_branch uuid, p_index integer) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  v_roadmap uuid;
  v_index integer;
begin
  select roadmap_id into v_roadmap from public.items where id = p_item;
  if not found then raise exception 'Item not found'; end if;
  perform 1 from public.roadmaps where id = v_roadmap for update;

  if not exists (select 1 from public.branches where id = p_branch and roadmap_id = v_roadmap) then
    raise exception 'Branch not found in this roadmap';
  end if;
  if exists (
    with recursive up as (
      select b.id, b.parent_item_id from public.branches b where b.id = p_branch
      union
      select b.id, b.parent_item_id from up
        join public.items i on i.id = up.parent_item_id
        join public.branches b on b.id = i.branch_id
    ) select 1 from up where parent_item_id = p_item
  ) then
    raise exception 'An item cannot be moved into its own branch';
  end if;

  select greatest(0, least(p_index, count(*)::int)) into v_index
  from public.items where branch_id = p_branch and id <> p_item;

  update public.items i
  set position = o.rn + case when o.rn >= v_index then 1 else 0 end
  from (
    select id, (row_number() over (order by position, created_at, id) - 1)::int as rn
    from public.items where branch_id = p_branch and id <> p_item
  ) o
  where i.id = o.id;
  update public.items set branch_id = p_branch, position = v_index where id = p_item;
end $$;
revoke execute on function public.move_item(uuid, uuid, integer) from public, anon;
grant execute on function public.move_item(uuid, uuid, integer) to authenticated;

-- Called daily by the keep-alive function.
create function public.keepalive() returns integer
language sql set search_path = '' as 'select 1';
grant execute on function public.keepalive() to anon;

-- Private image bucket; files live under <user id>/<roadmap id>/.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('images', 'images', false, 5242880, array['image/webp', 'image/png', 'image/jpeg']);

create policy "read own images" on storage.objects for select to authenticated
  using (bucket_id = 'images' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "add own images" on storage.objects for insert to authenticated
  with check (bucket_id = 'images' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "delete own images" on storage.objects for delete to authenticated
  using (bucket_id = 'images' and (storage.foldername(name))[1] = (select auth.uid())::text);
