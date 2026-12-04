create table public.user_films (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  list text not null check (list in ('watchlist', 'watched')),
  movie_id bigint not null check (movie_id > 0),
  movie jsonb not null check (
    jsonb_typeof(movie) = 'object' and
    movie ? 'title' and jsonb_typeof(movie -> 'title') = 'string' and
    char_length(movie ->> 'title') > 0
  ),
  added_at timestamptz default now(),
  watched_on date,
  star_rating numeric check (star_rating between 0.5 and 5 and mod(star_rating, 0.5) = 0),
  primary key (user_id, list, movie_id),
  check (list = 'watched' or (watched_on is null and star_rating is null))
);

alter table public.user_films enable row level security;
revoke all on public.user_films from public, anon, authenticated;
grant select, insert, update, delete on public.user_films to authenticated;

create policy "Owners manage their film library"
  on public.user_films for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- Rating a film can add it to Watched. Existing viewing dates and timestamps are independent.
create function public.rate_watched_film(owner uuid, film_id bigint, film jsonb, rating numeric)
returns public.user_films
language sql
security invoker
set search_path = ''
as $$
  insert into public.user_films (user_id, list, movie_id, movie, star_rating)
  values (owner, 'watched', film_id, film, rating)
  on conflict (user_id, list, movie_id) do update set star_rating = excluded.star_rating
  returning *;
$$;

revoke execute on function public.rate_watched_film(uuid, bigint, jsonb, numeric) from public, anon;
grant execute on function public.rate_watched_film(uuid, bigint, jsonb, numeric) to authenticated;
