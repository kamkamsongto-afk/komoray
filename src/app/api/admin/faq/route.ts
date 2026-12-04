import { sameOrigin } from "@/lib/access";
import { FAQ, loadFaq, readFaq } from "@/lib/faq";
import { updateJson } from "@/lib/r2";
import { currentUser, isAdmin } from "@/lib/supabase/server";

// The FAQ for the admin page's FAQ tab (lib/faq.ts).
//   GET                      { items }   every question, drafts too
//   PUT   { items: [...] }   { items }   save the whole list, as the admin sees it
async function admin(request?: Request) {
	const { user } = await currentUser();
	if (!user || !isAdmin(user.email)) return false;
	return !request || sameOrigin(request);
}
const NOT_ADMIN = () => Response.json({ error: "This page is for the Komoray team only" }, { status: 403 });

export async function GET() {
	if (!(await admin())) return NOT_ADMIN();
	return Response.json({ items: await loadFaq() });
}

export async function PUT(request: Request) {
	if (!(await admin(request))) return NOT_ADMIN();
	const body = (await request.json().catch(() => ({}))) as { items?: unknown };
	const read = readFaq(body.items);
	if ("error" in read) return Response.json({ error: read.error }, { status: 400 });
	const saved = await updateJson<{ items: unknown }, null>(FAQ.key, () => ({ next: { items: read.items }, result: null }));
	if (!saved) return Response.json({ error: "Could not save just now. Please try again." }, { status: 503 });
	return Response.json({ items: read.items });
}
