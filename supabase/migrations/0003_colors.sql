-- Accent colors for items and branches. Null means "same as whatever it hangs off",
-- so only the colors people actually picked are stored.
begin;

alter table public.items add column color text check (color ~ '^#[0-9a-f]{6}$');
alter table public.branches add column color text check (color ~ '^#[0-9a-f]{6}$');

-- Picking a color recolors everything below, so colors picked there earlier are cleared.
create function public.spread_color() returns trigger
language plpgsql set search_path = '' as $$
begin
  with recursive down as (
    -- new is either a branch or the item that branches hang off.
    select id from public.branches where id = new.id or parent_item_id = new.id
    union
    select b.id from down
      join public.items i on i.branch_id = down.id
      join public.branches b on b.parent_item_id = i.id
  ), cleared as (
    update public.branches set color = null
    where color is not null and id <> new.id and id in (select id from down)
  )
  update public.items set color = null
  where color is not null and branch_id in (select id from down);
  return null;
end $$;

create trigger spread_color after update of color on public.items
  for each row when (new.color is not null and new.color is distinct from old.color)
  execute function public.spread_color();
create trigger spread_color after update of color on public.branches
  for each row when (new.color is not null and new.color is distinct from old.color)
  execute function public.spread_color();

commit;
