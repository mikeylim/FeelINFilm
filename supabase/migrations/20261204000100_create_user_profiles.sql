create table public.user_profiles (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  first_name text check (char_length(btrim(first_name)) between 1 and 60),
  last_name text check (char_length(btrim(last_name)) between 1 and 60),
  avatar text check (
    char_length(avatar) <= 65536 and
    avatar ~ '^data:image/jpeg;base64,[A-Za-z0-9+/]+={0,2}$'
  ),
  top_movies jsonb not null default '[]'::jsonb check (
    case when jsonb_typeof(top_movies) = 'array'
      then jsonb_array_length(top_movies) <= 10 and octet_length(top_movies::text) <= 49152
      else false
    end
  )
);

alter table public.user_profiles enable row level security;
revoke all on public.user_profiles from public, anon, authenticated;
grant select, insert, update on public.user_profiles to authenticated;

create policy "Owners can read their profile"
  on public.user_profiles for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "Owners can create their profile"
  on public.user_profiles for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "Owners can update their profile"
  on public.user_profiles for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
