import { accessFor } from "@/lib/access";
import { AI_KEY, AI_PLANS, fingerprint, newAiKey } from "@/lib/ai-keys";
import { backTo, checkAuthorize, sealCode } from "@/lib/oauth";
import { currentUser } from "@/lib/supabase/server";

// The Allow page's two sides (app/oauth/authorize, lib/oauth.ts).
//   GET  ?<the app's request>  → { app, goesTo, signedIn, allowed, full } | { stop } | { back }   what the page shows
//   POST form (the request + decision=allow|deny) → 303 back to the app with ?code=… or ?error=access_denied
// The key is made on Allow, named after the app, so it shows on the AI keys page and Revoke stops it.

async function whoMayConnect() {
	const { supabase, user } = await currentUser();
	if (!user?.email) return { supabase, user: null, allowed: false };
	return { supabase, user, allowed: AI_PLANS.includes((await accessFor(user.email)).plan) };
}

async function keysInUse(supabase: Awaited<ReturnType<typeof currentUser>>["supabase"]) {
	const { count, error } = await supabase.from("ai_keys").select("id", { count: "exact", head: true }).is("revoked_at", null);
	return error ? null : (count ?? 0);
}

export async function GET(request: Request) {
	const url = new URL(request.url);
	const checked = await checkAuthorize(url.searchParams, url.origin);
	if ("stop" in checked) return Response.json({ stop: checked.stop });
	if ("back" in checked) return Response.json({ back: backTo(checked.redirect, { error: checked.back, state: checked.state }, url.origin) });
	const { client, redirect } = checked.ok;
	const who = await whoMayConnect();
	const inUse = who.user ? await keysInUse(who.supabase) : 0;
	return Response.json({
		app: client.name,
		goesTo: new URL(redirect).protocol.startsWith("http") ? new URL(redirect).host : new URL(redirect).protocol.replace(/:$/, ""),
		signedIn: Boolean(who.user),
		email: who.user?.email ?? null,
		allowed: who.allowed,
		full: inUse === null ? false : inUse >= AI_KEY.most,
		most: AI_KEY.most,
	});
}

export async function POST(request: Request) {
	const url = new URL(request.url);
	// Only Komoray's own Allow page may press Allow (another site's form, with the person's cookies, may not).
	if (request.headers.get("origin") !== url.origin) return new Response("Forbidden", { status: 403 });
	const form = new URLSearchParams(await request.text());
	const checked = await checkAuthorize(form, url.origin);
	const page = (extra = "") => Response.redirect(`${url.origin}/oauth/authorize?${form.toString().replace(/(^|&)decision=[^&]*/g, "")}${extra}`, 303);
	if ("stop" in checked) return page();
	if ("back" in checked) return Response.redirect(backTo(checked.redirect, { error: checked.back, state: checked.state }, url.origin), 303);
	const { client, clientId, redirect, state, challenge } = checked.ok;
	if (form.get("decision") !== "allow") return Response.redirect(backTo(redirect, { error: "access_denied", state }, url.origin), 303);
	const who = await whoMayConnect();
	if (!who.user || !who.allowed) return page();
	const inUse = await keysInUse(who.supabase);
	if (inUse === null || inUse >= AI_KEY.most) return page("&tried=1");
	const key = newAiKey();
	const { error } = await who.supabase.from("ai_keys").insert({ name: client.name.slice(0, AI_KEY.name), hash: await fingerprint(key), shown: key.slice(0, AI_KEY.shown) });
	if (error) return page("&tried=1");
	const code = await sealCode({ key, client: clientId, redirect, challenge });
	return Response.redirect(backTo(redirect, { code, state }, url.origin), 303);
}
