-- Explicit DB rollback only. This reopens authenticated legacy uploads.
begin;
set local lock_timeout = '5s';
do $$
begin
  if not exists (select 1 from storage.buckets where id = 'asana-images' and public is true)
    or exists (
      select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects'
        and permissive = 'PERMISSIVE' and cmd in ('ALL','INSERT','UPDATE','DELETE')
    ) then
    raise exception 'Legacy Storage state changed; refuse to reopen writes';
  end if;
end;
$$;
create policy "Allow authenticated uploads to asana images" on storage.objects
for insert to authenticated with check (bucket_id = 'asana-images');
commit;
