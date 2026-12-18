\set ON_ERROR_STOP on
create database testgallerynew;
\c testgallerynew
\i tests/asana-image-reservations-fixture.sql
alter table public.asanas add column user_id uuid default '00000000-0000-4000-8000-000000000001', add column is_demo boolean default false;
create function auth.uid() returns uuid language sql stable as $$select current_setting('test.uid')::uuid$$;
grant usage on schema auth to authenticated;
grant select,update on public.asanas to authenticated;
create policy own_asana on public.asanas for all to authenticated using(user_id=auth.uid());
create policy asana_private_delete_unused on storage.objects for delete using(false);
create function public.check_asana_private_image() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.private_image_path is not null and (
    new.user_id is null or new.is_demo is true
    or split_part(new.private_image_path, '/', 1) <> new.user_id::text
    or new.private_image_path !~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.webp$'
    or not exists (
      select 1 from storage.objects o
      where o.bucket_id = 'asana-images-private' and o.name = new.private_image_path
    )
  ) then
    raise exception using errcode = '23514', message = 'Invalid private image reference';
  end if;
  return new;
end;
$$;
revoke all on function public.check_asana_private_image() from public, anon, authenticated;

create trigger check_asana_private_image
before insert or update of private_image_path, user_id, is_demo on public.asanas
for each row execute function public.check_asana_private_image();


\i supabase/rollouts/asana-image-privacy/04-upload-reservations.sql
\i supabase/rollouts/asana-image-privacy/05-upload-image-references.sql
\i supabase/rollouts/asana-image-privacy/06-image-maintenance.sql
\i supabase/rollouts/illustration-practice/01.sql
\i supabase/rollouts/illustration-practice/rollback-empty.sql
\i supabase/rollouts/illustration-practice/01.sql
insert into storage.objects values('asana-images-private','00000000-0000-4000-8000-000000000001/00000000-0000-4000-8000-000000000002.webp','{}');
set role authenticated;
set test.uid='00000000-0000-4000-8000-000000000001';
insert into public.pose_practice(asana_id,stars) values(1,1);
create temp table t as select first_at from public.pose_practice;
insert into public.pose_practice(asana_id,stars) values(1,3) on conflict(user_id,asana_id) do update set stars=excluded.stars;
update public.pose_practice set stars=0;
insert into public.pose_gallery(asana_id,private_image_path,kind) values(1,'00000000-0000-4000-8000-000000000001/00000000-0000-4000-8000-000000000002.webp','original');
select public.pose_cover(1,(select id from public.pose_gallery));
do $$begin
if not exists(select from public.pose_practice where stars=0 and first_at=(select first_at from t)) or not exists(select from public.pose_gallery where is_primary) then raise exception 'owner';end if;
begin insert into public.pose_gallery(asana_id,private_image_path,kind) values(1,'00000000-0000-4000-8000-000000000001/00000000-0000-4000-8000-000000000002.webp','original');raise exception 'duplicate';exception when unique_violation then null;end;
begin insert into public.pose_gallery(asana_id,private_image_path,kind) values(1,'00000000-0000-4000-8000-000000000002/00000000-0000-4000-8000-000000000001.webp','original');raise exception 'path';exception when check_violation then null;end;
end$$;
set test.uid='00000000-0000-4000-8000-000000000002';
do $$begin
if exists(select from public.pose_practice) or exists(select from public.pose_gallery) then raise exception 'leak';end if;
begin insert into public.pose_practice(user_id,asana_id,stars) values('00000000-0000-4000-8000-000000000001',1,3);raise exception 'foreign';exception when insufficient_privilege then null;end;
end$$;
reset role;
insert into storage.objects values('asana-images-private','00000000-0000-4000-8000-000000000001/00000000-0000-4000-8000-000000000003.webp','{}');
set role authenticated;
set test.uid='00000000-0000-4000-8000-000000000001';
update public.pose_gallery set private_image_path='00000000-0000-4000-8000-000000000001/00000000-0000-4000-8000-000000000003.webp';
do $$begin if not exists(select from public.pose_gallery where private_image_path like '%003.webp' and is_primary) then raise exception 'replace';end if;end$$;
delete from public.pose_gallery;
do $$begin if exists(select from public.pose_gallery) then raise exception 'delete'; end if;end$$;
select 'PASS';
