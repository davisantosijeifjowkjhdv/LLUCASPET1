-- Grant permissions to anon role for all PetLink tables
GRANT USAGE ON SCHEMA public TO anon;
GRANT SELECT ON public.users TO anon;
GRANT SELECT ON public.pets TO anon;
GRANT SELECT ON public.health TO anon;
GRANT SELECT ON public.reminders TO anon;
GRANT SELECT ON public.groups TO anon;
GRANT SELECT ON public.group_members TO anon;
GRANT SELECT ON public.lost_pets TO anon;
GRANT SELECT ON public.password_resets TO anon;

-- Grant for authenticated users (insert/update/delete via RLS)
GRANT INSERT, UPDATE, DELETE ON public.users TO authenticated;
GRANT INSERT, UPDATE, DELETE ON public.pets TO authenticated;
GRANT INSERT, UPDATE, DELETE ON public.health TO authenticated;
GRANT INSERT, UPDATE, DELETE ON public.reminders TO authenticated;
GRANT INSERT, UPDATE, DELETE ON public.groups TO authenticated;
GRANT INSERT, UPDATE, DELETE ON public.group_members TO authenticated;
GRANT INSERT, UPDATE, DELETE ON public.lost_pets TO authenticated;
GRANT INSERT, UPDATE, DELETE ON public.password_resets TO authenticated;

SELECT 'Grants aplicados com sucesso!' AS message;