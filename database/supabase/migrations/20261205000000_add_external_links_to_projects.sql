ALTER TABLE public.projects 
ADD COLUMN IF NOT EXISTS external_links JSONB DEFAULT '[]'::jsonb;