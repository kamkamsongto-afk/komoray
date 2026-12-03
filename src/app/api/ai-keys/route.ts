import { accessFor } from "@/lib/access";
import { AI_KEY, AI_PLANS, fingerprint, newAiKey } from "@/lib/ai-keys";
import { currentUser } from "@/lib/supabase/server";

// The signed-in user's AI keys (lib/ai-keys.ts, table ai_keys). The key itself is only ever in the answer to POST.
//   GET                → { keys: [{ id, name, shown, created_at, last_used_at }], allowed, most }
//   POST { name? }     → { key, keys }   a new key, shown this once
//   DELETE ?id=        → { keys }        revoke it: it stops working at once
type Row = { id: string; name: string; shown: string; created_at: string; last_used_at: string | null };
const NOT_PAID = "Connecting your own AI comes with a paid plan. Upgrade on the Pricing page.";
const FAILED = () => Response.json({ error: "Could not reach your AI keys. Please try again." }, { status: 503 });

async function me() {
	const { supabase, user } = await currentUser();
	if (!user?.email) return { error: Response.json({ error: "Please sign in" }, { status: 401 }) };
	const access = await accessFor(user.email);
	return { supabase, user, allowed: AI_PLANS.includes(access.plan) };
}

async function listOf(supabase: Awaited<ReturnType<typeof currentUser>>["supabase"]) {
	const { data, error } = await supabase.from("ai_keys").select("id, name, shown, created_at, last_used_at").is("revoked_at", null).order("created_at");
	return error ? null : ((data ?? []) as Row[]);
}

export async function GET() {
	const m = await me();
	if ("error" in m) return m.error;
	const keys = await listOf(m.supabase);
	if (!keys) return FAILED();
	return Response.json({ keys, allowed: m.allowed, most: AI_KEY.most });
}

export async function POST(request: Request) {
	const m = await me();
	if ("error" in m) return m.error;
	if (!m.allowed) return Response.json({ error: NOT_PAID }, { status: 403 });
	const body = (await request.json().catch(() => ({}))) as { name?: unknown };
	const name = (typeof body.name === "string" ? body.name.replace(/[\n\r\t]/g, " ").trim().slice(0, AI_KEY.name) : "") || "My AI";
	const before = await listOf(m.supabase);
	if (!before) return FAILED();
	if (before.length >= AI_KEY.most) return Response.json({ error: `You can have ${AI_KEY.most} AI keys. Revoke one you don't use first.` }, { status: 409 });
	const key = newAiKey();
	const { error } = await m.supabase.from("ai_keys").insert({ name, hash: await fingerprint(key), shown: key.slice(0, AI_KEY.shown) });
	if (error) return FAILED();
	return Response.json({ key, keys: (await listOf(m.supabase)) ?? before });
}

export async function DELETE(request: Request) {
	const m = await me();
	if ("error" in m) return m.error;
	const id = new URL(request.url).searchParams.get("id") ?? "";
	if (!/^[0-9a-f-]{36}$/.test(id)) return Response.json({ error: "Unknown key" }, { status: 404 });
	const { error } = await m.supabase.from("ai_keys").update({ revoked_at: new Date().toISOString() }).eq("id", id).is("revoked_at", null);
	if (error) return FAILED();
	const keys = await listOf(m.supabase);
	return keys ? Response.json({ keys }) : FAILED();
}
