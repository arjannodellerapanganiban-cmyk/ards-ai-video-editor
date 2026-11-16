-- Public photo bucket for vehicle and hero photos. Anyone can view; only admins can upload, replace or delete.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('vehicle-photos', 'vehicle-photos', true, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = true, file_size_limit = 5242880,
  allowed_mime_types = array['image/jpeg','image/png','image/webp'];

drop policy if exists "vehicle photos admin insert" on storage.objects;
create policy "vehicle photos admin insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'vehicle-photos' and public.is_admin());

drop policy if exists "vehicle photos admin update" on storage.objects;
create policy "vehicle photos admin update" on storage.objects for update to authenticated
  using (bucket_id = 'vehicle-photos' and public.is_admin())
  with check (bucket_id = 'vehicle-photos' and public.is_admin());

drop policy if exists "vehicle photos admin delete" on storage.objects;
create policy "vehicle photos admin delete" on storage.objects for delete to authenticated
  using (bucket_id = 'vehicle-photos' and public.is_admin());

drop policy if exists "vehicle photos admin select" on storage.objects;
create policy "vehicle photos admin select" on storage.objects for select to authenticated
  using (bucket_id = 'vehicle-photos' and public.is_admin());
