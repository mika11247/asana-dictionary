-- Apply only after reconciliation and confirmation of a private-capable rollback deployment.
begin;
set local lock_timeout = '5s';
lock table public.asanas in share mode;
do $$
begin
  if exists (
    select 1 from public.asanas a
    where a.image_url ilike '%/asana-images/%'
  ) then
    raise exception 'Legacy image references remain';
  end if;
  if not exists (select 1 from storage.buckets where id='asana-images' and public)
    or not exists (select 1 from storage.buckets where id='asana-images-private' and not public)
    or not exists (
      select 1 from pg_policies where schemaname='storage' and tablename='objects'
        and policyname='Allow public read from asana images' and cmd='SELECT'
        and permissive='PERMISSIVE' and roles=array['public']::name[]
        and qual='(bucket_id = ''asana-images''::text)' and with_check is null
    )
    or exists (
      select 1 from pg_policies where schemaname='storage' and tablename='objects'
        and permissive='PERMISSIVE'
        and not (policyname='Allow public read from asana images'
          or (policyname='asana_private_read' and cmd='SELECT'
            and roles=array['authenticated']::name[]
            and qual like '%bucket_id = ''asana-images-private''::text%'
            and qual like '%allow_any_operation%'))
    ) then
    raise exception 'Unexpected bucket configuration or Storage policy';
  end if;
end;
$$;
drop policy "Allow public read from asana images" on storage.objects;
commit;
