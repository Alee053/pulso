begin;

-- Añadir la columna external_links a la tabla projects si no existe
alter table public.projects 
add column if not exists external_links jsonb default '[]'::jsonb;

-- Comentario para documentar la columna
comment on column public.projects.external_links is
  'Lista de enlaces externos del proyecto en formato JSON (type, url, label).';

commit;