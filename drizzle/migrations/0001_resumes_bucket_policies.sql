-- Resume files: only signed-in Signature Staff users can upload or read them.
create policy "invited read resumes" on storage.objects for select to authenticated
  using (bucket_id = 'resumes' and public.is_invited());
create policy "invited upload resumes" on storage.objects for insert to authenticated
  with check (bucket_id = 'resumes' and public.is_invited());
create policy "invited delete resumes" on storage.objects for delete to authenticated
  using (bucket_id = 'resumes' and public.is_invited());