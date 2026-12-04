create table public.user_chats (
  user_id uuid not null references auth.users(id) on delete cascade,
  id uuid not null,
  title text check (char_length(btrim(title)) between 1 and 1600),
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

create index user_chats_recent
  on public.user_chats (user_id, updated_at desc, id desc) where title is not null;

create table public.user_chat_turns (
  user_id uuid not null,
  chat_id uuid not null,
  position integer not null check (position > 0),
  prompt_id uuid not null,
  prompt jsonb not null,
  reply jsonb,
  primary key (user_id, chat_id, position),
  foreign key (user_id, chat_id) references public.user_chats (user_id, id) on delete cascade,
  check (
    jsonb_typeof(prompt) = 'object' and prompt ?& array['id', 'role', 'text'] and
    prompt ->> 'id' is not distinct from prompt_id::text and prompt ->> 'role' is not distinct from 'user' and
    jsonb_typeof(prompt -> 'text') = 'string' and char_length(btrim(prompt ->> 'text')) between 1 and 1600
  ),
  check (
    reply is null or (jsonb_typeof(reply) = 'object' and reply ?& array['id', 'role', 'text'] and
      jsonb_typeof(reply -> 'id') = 'string' and reply ->> 'role' is not distinct from 'assistant' and
      jsonb_typeof(reply -> 'text') = 'string')
  )
);

alter table public.user_chats enable row level security;
alter table public.user_chat_turns enable row level security;
revoke all on public.user_chats, public.user_chat_turns from public, anon, authenticated;
grant select, insert, update on public.user_chats to authenticated;
grant select, insert, update, delete on public.user_chat_turns to authenticated;

create policy "Owners manage their chats" on public.user_chats for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

create policy "Owners manage their chat turns" on public.user_chat_turns for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- Lock the parent row so appends, retries, and deletes have a consistent order.
create function public.save_chat_turn(
  owner uuid, conversation uuid, chat_title text, turn_position integer,
  previous_prompt uuid, user_message jsonb, assistant_message jsonb default null
)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  existing_title text;
  last_turn public.user_chat_turns;
  message_id uuid := (user_message ->> 'id')::uuid;
begin
  if owner is null or owner is distinct from auth.uid() then
    raise insufficient_privilege;
  end if;

  if assistant_message is null and turn_position = 1 and previous_prompt is null then
    insert into public.user_chats (user_id, id, title) values (owner, conversation, chat_title)
      on conflict (user_id, id) do nothing;
  end if;

  select c.title into existing_title from public.user_chats c
    where c.user_id = owner and c.id = conversation for update;
  if existing_title is null then return false; end if;

  select * into last_turn from public.user_chat_turns t
    where t.user_id = owner and t.chat_id = conversation order by t.position desc limit 1;

  if assistant_message is not null then
    if last_turn.position is distinct from turn_position or last_turn.prompt_id is distinct from message_id then
      return false;
    end if;
    if last_turn.reply is not null then return last_turn.reply = assistant_message; end if;
    update public.user_chat_turns set reply = assistant_message
      where user_id = owner and chat_id = conversation and position = turn_position;
  elsif last_turn.position = turn_position and last_turn.prompt_id = message_id then
    return last_turn.reply is null and last_turn.prompt = user_message;
  elsif last_turn.position = turn_position and last_turn.prompt_id = previous_prompt and last_turn.reply is null then
    update public.user_chat_turns set prompt_id = message_id, prompt = user_message
      where user_id = owner and chat_id = conversation and position = turn_position;
  elsif turn_position = coalesce(last_turn.position, 0) + 1 and
    last_turn.prompt_id is not distinct from previous_prompt and (last_turn.position is null or last_turn.reply is not null) then
    insert into public.user_chat_turns (user_id, chat_id, position, prompt_id, prompt)
      values (owner, conversation, turn_position, message_id, user_message);
  else
    return false;
  end if;

  update public.user_chats set updated_at = clock_timestamp() where user_id = owner and id = conversation;
  return true;
end;
$$;

-- Clear the title and all turns. The empty chat ID prevents an in-flight save from recreating it.
create function public.delete_chat(owner uuid, conversation uuid)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if owner is null or owner is distinct from auth.uid() then
    raise insufficient_privilege;
  end if;
  insert into public.user_chats (user_id, id) values (owner, conversation)
    on conflict (user_id, id) do update set title = null, updated_at = clock_timestamp();
  delete from public.user_chat_turns where user_id = owner and chat_id = conversation;
end;
$$;

revoke execute on function public.save_chat_turn(uuid, uuid, text, integer, uuid, jsonb, jsonb),
  public.delete_chat(uuid, uuid) from public, anon;
grant execute on function public.save_chat_turn(uuid, uuid, text, integer, uuid, jsonb, jsonb),
  public.delete_chat(uuid, uuid) to authenticated;
