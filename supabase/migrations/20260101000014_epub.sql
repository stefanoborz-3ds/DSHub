create or replace function public.allowed_file_mime(p_mime text)
returns boolean
language sql immutable set search_path = ''
as $$
  select p_mime = any (array[
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/vnd.oasis.opendocument.text',
    'application/vnd.oasis.opendocument.spreadsheet',
    'application/vnd.oasis.opendocument.presentation',
    'application/rtf',
    'text/plain',
    'text/csv',
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/gif',
    'image/heic',
    'audio/mpeg',
    'application/zip',
    'application/epub+zip'
  ])
$$;

update storage.buckets
   set allowed_mime_types = array_append(allowed_mime_types, 'application/epub+zip')
 where id = 'class-files'
   and not ('application/epub+zip' = any (allowed_mime_types));
