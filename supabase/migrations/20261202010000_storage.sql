-- ===========================================================================
-- Storage: 공개 이미지 버킷 `site-images`
--   경로 규칙: artworks/… (전시 작품) · works/… (수강생 작품) · courses/… · kits/…
--   누구나 읽기(공개 URL), 강사만 올리기·바꾸기·지우기. WebP/JPEG/PNG, 10MB 이하.
-- ===========================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('site-images', 'site-images', true, 10485760, array['image/webp', 'image/jpeg', 'image/png'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- 공개 버킷은 URL 로 바로 읽히므로 select 정책은 목록 조회(list)용으로 강사에게만 준다
create policy "site-images: 강사 목록" on storage.objects
  for select to authenticated
  using (bucket_id = 'site-images' and (select private.is_instructor()));

create policy "site-images: 강사 업로드" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'site-images' and (select private.is_instructor()));

create policy "site-images: 강사 수정" on storage.objects
  for update to authenticated
  using (bucket_id = 'site-images' and (select private.is_instructor()))
  with check (bucket_id = 'site-images' and (select private.is_instructor()));

create policy "site-images: 강사 삭제" on storage.objects
  for delete to authenticated
  using (bucket_id = 'site-images' and (select private.is_instructor()));
