-- This bucket is only read and written by the server's service_role client.
-- Restrict permissive Storage policies that may exist elsewhere in a shared project.
do $$
begin
  if to_regclass('storage.objects') is not null then
    if exists(select from storage.buckets where id='wall-photos' and public) then
      raise exception 'Set the wall-photos bucket to private before applying this migration';
    end if;
    create policy wall_private_files on storage.objects as restrictive
      for all to anon,authenticated using (bucket_id <> 'wall-photos')
      with check (bucket_id <> 'wall-photos');
  end if;
end $$;
