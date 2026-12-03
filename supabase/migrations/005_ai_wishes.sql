-- What people ask their own AI for that Komoray can't do yet (coach 3 Dec: "letters that melt into green smoke"). The
-- AI tells Komoray (tool tell_komoray_wish), so we learn from real asks which looks and tools to make next.
-- Run on komoray-staging first (SQL Editor), then on the live database when the work is merged.
create table if not exists public.ai_wishes (
	id uuid primary key default gen_random_uuid(),
	user_id uuid not null references auth.users (id) on delete cascade,
	asked text not null check (char_length(btrim(asked)) between 1 and 300), -- what the person asked for, in their words
	offered text check (char_length(offered) <= 300), -- what the AI used or suggested instead
	video_id uuid, -- the video it was for, if any (a project id)
	created_at timestamptz not null default now()
);

create index if not exists ai_wishes_when on public.ai_wishes (created_at desc);
create index if not exists ai_wishes_user on public.ai_wishes (user_id, created_at desc);

-- Nobody reads or writes the table straight: the admin reads it in Supabase (Table Editor), and the AI only adds through
-- the function below, with its key.
alter table public.ai_wishes enable row level security;
revoke all on public.ai_wishes from anon, authenticated;

-- Adds one wish for the person whose key it is: a wrong or revoked key adds nothing. At most 30 a day for each person,
-- so a runaway AI can't fill the table. Answers true when it was kept.
create or replace function public.ai_wish(ai_key text, asked text, offered text default null, video uuid default null)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
	owner uuid;
begin
	if ai_key is null or char_length(ai_key) < 30 or char_length(ai_key) > 80 or asked is null or char_length(btrim(asked)) = 0 then
		return false;
	end if;
	select k.user_id into owner from public.ai_keys k
		where k.hash = encode(extensions.digest(ai_key, 'sha256'), 'hex') and k.revoked_at is null;
	if owner is null then
		return false;
	end if;
	if (select count(*) from public.ai_wishes w where w.user_id = owner and w.created_at > now() - interval '1 day') >= 30 then
		return false;
	end if;
	-- Only a video of this person's is kept with it.
	if video is not null and not exists (select 1 from public.projects p where p.id = video and p.user_id = owner) then
		video := null;
	end if;
	insert into public.ai_wishes (user_id, asked, offered, video_id)
		values (owner, left(btrim(asked), 300), nullif(left(btrim(coalesce(offered, '')), 300), ''), video);
	return true;
end;
$$;

revoke all on function public.ai_wish(text, text, text, uuid) from public;
grant execute on function public.ai_wish(text, text, text, uuid) to anon, authenticated;
