begin;

create function public.asana_image_reserve_migration(p_origin text, p_asana bigint, p_source text, p_size bigint, p_destination text)
returns text language plpgsql security definer set search_path = ''
as $$
declare
  cfg asana_image_private.settings%rowtype;
  old_object storage.objects%rowtype;
  prior asana_image_private.reservations%rowtype;
  totals record;
  owner_uuid uuid;
  target_path text;
  migration_total bigint;
  at_time timestamptz;
begin
  -- Match the reference trigger's row-before-settings lock order.
  select a.user_id into owner_uuid from public.asanas a
  where a.id = p_asana and a.private_image_path is null and a.is_demo is not true
    and a.image_url = p_origin || '/storage/v1/object/public/asana-images/' || p_source
  for update;
  if not found then raise exception 'Migration reference changed'; end if;
  select * into strict cfg from asana_image_private.settings where singleton for update;
  select * into strict old_object from storage.objects
  where bucket_id = 'asana-images' and name = p_source and owner_id = owner_uuid::text
    and name ~ '^[a-zA-Z0-9._-]+$' and metadata->>'mimetype' = 'image/webp'
    and metadata->>'size' = p_size::text and p_size between 1 and cfg.object_bytes;
  target_path := owner_uuid::text || '/' || old_object.id::text || '.webp';
  if target_path is distinct from p_destination then raise exception 'Migration destination changed'; end if;
  select * into prior from asana_image_private.reservations where request_id = old_object.id;
  if found then
    if prior.object_path is distinct from target_path or prior.reserved_bytes is distinct from p_size
      or prior.state not in ('writing','uncertain','confirmed') or prior.reclaim_started_at is not null
      then raise exception 'Migration reservation conflict'; end if;
    return prior.state;
  end if;
  if exists(select 1 from storage.objects where bucket_id='asana-images-private' and name=target_path)
    then raise exception 'Untracked migration destination'; end if;
  select * into totals from asana_image_private.usage_totals(owner_uuid);
  select coalesce(sum(r.reserved_bytes),0) into migration_total
  from asana_image_private.reservations r join storage.objects o on o.id=r.request_id
  where o.bucket_id='asana-images';
  if totals.invalid_sizes <> 0 or totals.mismatched_confirmed <> 0
    or totals.project_objects + totals.project_reserved + p_size > cfg.project_bytes
    or migration_total + p_size > cfg.migration_bytes
    then raise exception 'Migration capacity unavailable'; end if;
  at_time := clock_timestamp();
  insert into asana_image_private.reservations
    (request_id,owner_id,object_path,state,reserved_bytes,created_at,expires_at,updated_at)
  values (old_object.id,owner_uuid,target_path,'writing',p_size,at_time,at_time+cfg.start_window,at_time);
  return 'writing';
end;
$$;

revoke all on function public.asana_image_reserve_migration(text,bigint,text,bigint,text)
from public, anon, authenticated, service_role;
grant execute on function public.asana_image_reserve_migration(text,bigint,text,bigint,text) to service_role;
commit;
