-- Apply after the private-upload application rollout is verified.
begin;
set local lock_timeout = '5s';
do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and policyname = 'Allow authenticated uploads to asana images'
      and permissive = 'PERMISSIVE' and cmd = 'INSERT'
      and roles = array['authenticated']::name[]
      and qual is null and with_check = '(bucket_id = ''asana-images''::text)'
  ) or exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and permissive = 'PERMISSIVE' and cmd in ('ALL','INSERT','UPDATE','DELETE')
      and policyname <> 'Allow authenticated uploads to asana images'
  ) then
    raise exception 'Unexpected Storage write policies; stop before changing legacy access';
  end if;
end;
$$;
drop policy "Allow authenticated uploads to asana images" on storage.objects;
commit;
