-- AI keys, tighter (agent review 3 Dec), after 004_ai_keys.sql and 005_ai_wishes.sql.
-- Run on komoray-staging first (SQL Editor), then on the live database when the work is merged.
--
-- 1. The database itself keeps the rules the AI keys page keeps: at most 3 keys in use for each person (AI_KEY.most in
--    src/lib/ai-keys.ts: change both together), a new key starts unused and not revoked, and a revoked key stays revoked.
--    Before, a signed-in person could write the table straight (with the site's public key) and get round them.
-- 2. ai_project: one of the person's videos by its id, however many videos they have (ai_projects stops at 200).

revoke insert, update on public.ai_keys from authenticated;
grant insert (name, hash, shown) on public.ai_keys to authenticated;
grant update (name, revoked_at) on public.ai_keys to authenticated;

create or replace function public.ai_keys_rules()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
	if tg_op = 'INSERT' then
		new.created_at := now();
		new.last_used_at := null;
		new.revoked_at := null;
		if (select count(*) from public.ai_keys k where k.user_id = new.user_id and k.revoked_at is null) >= 3 then
			raise exception 'At most 3 AI keys in use. Revoke one first.';
		end if;
	elsif old.revoked_at is not null and new.revoked_at is distinct from old.revoked_at then
		raise exception 'A revoked AI key stays revoked.';
	end if;
	return new;
end;
$$;

drop trigger if exists ai_keys_rules on public.ai_keys;
create trigger ai_keys_rules before insert or update on public.ai_keys for each row execute function public.ai_keys_rules();

create or replace function public.ai_project(ai_key text, project uuid)
returns table (id uuid, video_key text, filename text, created_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
	select p.id, p.video_key, p.filename, p.created_at
	from public.projects p
	where p.id = project and p.user_id = (
		select k.user_id from public.ai_keys k
		where k.hash = encode(extensions.digest(ai_key, 'sha256'), 'hex') and k.revoked_at is null
	);
$$;

revoke all on function public.ai_project(text, uuid) from public;
grant execute on function public.ai_project(text, uuid) to anon, authenticated;
