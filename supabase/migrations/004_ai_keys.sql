-- AI keys (coach 3 Dec): a paying user connects their own AI (Claude, ChatGPT…) to Komoray with a key of their own.
-- Only a SHA-256 fingerprint of each key is kept, never the key: the key is shown once when it is made. A key that
-- leaks is revoked from the AI keys page; a lost one is replaced by a new one.
-- Run on komoray-staging first (SQL Editor), then on the live database when the work is merged.
create extension if not exists pgcrypto with schema extensions;

create table if not exists public.ai_keys (
	id uuid primary key default gen_random_uuid(),
	user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
	name text not null default 'My AI' check (char_length(btrim(name)) between 1 and 40),
	hash text not null unique, -- hex SHA-256 of the whole key
	shown text not null check (char_length(shown) <= 16), -- the key's first letters, to tell keys apart (kmr_ab12…)
	created_at timestamptz not null default now(),
	last_used_at timestamptz,
	revoked_at timestamptz
);

create index if not exists ai_keys_user on public.ai_keys (user_id, created_at);

-- Row Level Security: each person sees, makes and revokes only their own keys. Nobody can read a key back (there is
-- none to read), and nothing is ever deleted here: a revoked key stays, so it is plain when it stopped working.
alter table public.ai_keys enable row level security;

drop policy if exists "own ai keys: read" on public.ai_keys;
create policy "own ai keys: read" on public.ai_keys for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "own ai keys: add" on public.ai_keys;
create policy "own ai keys: add" on public.ai_keys for insert to authenticated with check (user_id = (select auth.uid()) and revoked_at is null);
drop policy if exists "own ai keys: revoke" on public.ai_keys;
create policy "own ai keys: revoke" on public.ai_keys for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

grant select, insert, update (name, revoked_at) on public.ai_keys to authenticated;
revoke all on public.ai_keys from anon;

-- The AI's only door. It is given the key itself (not its fingerprint), so a copy of this table opens nothing. It
-- answers whose key it is (and their email, for their plan), or nothing for a wrong or revoked key, and notes when it
-- was used. security definer: it runs with the table owner's rights, as the AI has no signed-in session.
create or replace function public.ai_key_owner(ai_key text)
returns table (user_id uuid, email text)
language plpgsql
security definer
set search_path = ''
as $$
declare
	fingerprint text := encode(extensions.digest(ai_key, 'sha256'), 'hex');
begin
	if ai_key is null or char_length(ai_key) < 30 or char_length(ai_key) > 80 then
		return;
	end if;
	update public.ai_keys k set last_used_at = now()
		where k.hash = fingerprint and k.revoked_at is null
			and (k.last_used_at is null or k.last_used_at < now() - interval '1 minute');
	return query
		select k.user_id, u.email::text
		from public.ai_keys k
		join auth.users u on u.id = k.user_id
		where k.hash = fingerprint and k.revoked_at is null;
end;
$$;

-- That person's videos, newest first, for the same key (the same check as above, again inside the database).
create or replace function public.ai_projects(ai_key text, most integer default 50)
returns table (id uuid, video_key text, filename text, created_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
	select p.id, p.video_key, p.filename, p.created_at
	from public.projects p
	where p.user_id = (
		select k.user_id from public.ai_keys k
		where k.hash = encode(extensions.digest(ai_key, 'sha256'), 'hex') and k.revoked_at is null
	)
	order by p.created_at desc
	limit least(greatest(most, 1), 200);
$$;

revoke all on function public.ai_key_owner(text) from public;
revoke all on function public.ai_projects(text, integer) from public;
grant execute on function public.ai_key_owner(text) to anon, authenticated;
grant execute on function public.ai_projects(text, integer) to anon, authenticated;
