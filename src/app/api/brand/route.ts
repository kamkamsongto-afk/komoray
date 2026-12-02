import { readKits, type BrandFile, kitId, MAX_KITS, MAX_KIT_NAME } from "@/lib/brand-kits";
import { putObject } from "@/lib/r2";
import { DEFAULT_STYLE, readStyle, type SubtitleStyle, withLogo } from "@/lib/subtitle-style";
import { currentUser } from "@/lib/supabase/server";
import { accessFor } from "@/lib/access";
import { newPinsProblem } from "@/lib/my-files-usage";

// The signed-in user's Logos (coach 2 Dec: it was Brand Kits, each a whole subtitle look; now the logo and nothing else,
// the look is a Template): one per channel (coach, 13 Nov).
// Kept in R2 at brand/<user id>.json (outside uploads/, so it is not deleted after 14 days). The one starred is what
// a new video starts with unless the upload window picked another (lib/upload-options.ts `kit`). A kit saved before 2
// Dec still holds a whole look; it is kept as it is (lib/kit-templates.ts makes a Template of it) and only its logo is used.
//   GET                                   { kits: [{ id, name, style }], defaultId, style }  style: the starred kit's, or null
//   PUT    { style, kitId? , name? }      save the logo of a video's style into a kit, or a new one (no kitId)  → the file
//   PATCH  { kitId, name?, star? }        rename, or make it the starred one                    → the file
//   DELETE { kitId }                      remove one (never the last)                           → the file
const brandKey = (userId: string) => `brand/${userId}.json`;

const cleanName = (name: unknown) => (typeof name === "string" ? name.replace(/[\n\r\t]/g, " ").trim().slice(0, MAX_KIT_NAME) : "");
// Only the logo of what is sent: the rest of a style is a Template's, or one video's.
const logoOf = (value: unknown): SubtitleStyle => withLogo(DEFAULT_STYLE, readStyle(value));
const answer = (file: BrandFile) => Response.json({ ...file, style: file.kits.find((k) => k.id === file.defaultId)?.style ?? null });

async function signedIn() {
	const { user } = await currentUser();
	return user ? { user, file: await readKits(brandKey(user.id)) } : null;
}
const save = async (userId: string, file: BrandFile) => {
	await putObject(brandKey(userId), JSON.stringify({ ...file, updatedAt: new Date().toISOString() }), "application/json");
	return answer(file);
};
const NO_USER = () => Response.json({ error: "Please sign in" }, { status: 401 });

export async function GET() {
	const me = await signedIn();
	if (!me) return NO_USER();
	return answer(me.file);
}

export async function PUT(request: Request) {
	const me = await signedIn();
	if (!me) return NO_USER();
	const body = (await request.json().catch(() => ({}))) as { style?: unknown; kitId?: unknown; name?: unknown };
	if (!body.style || typeof body.style !== "object") return Response.json({ error: "No style" }, { status: 400 });
	const style = logoOf(body.style);
	const { file } = me;
	// Logos and fonts from My files that none of their kits had: there, and open on this plan, or refused out loud.
	const problem = await newPinsProblem(me.user.id, (await accessFor(me.user.email)).perks.fonts, { style }, file.kits.map((k) => ({ style: withLogo(DEFAULT_STYLE, k.style) })));
	if (problem) return Response.json({ error: problem }, { status: 409 });
	const kit = typeof body.kitId === "string" ? file.kits.find((k) => k.id === body.kitId) : undefined;
	// A kit asked for by name that is gone (deleted in another tab): say so, never save into a new one unasked.
	if (body.kitId !== undefined && !kit) return Response.json({ error: "That Logo was deleted. Create a new one instead." }, { status: 404 });
	if (kit) {
		kit.style = withLogo(kit.style, style); // the rest of an old kit's look stays as it was
		if (cleanName(body.name)) kit.name = cleanName(body.name);
	} else {
		if (file.kits.length >= MAX_KITS) return Response.json({ error: `You can keep up to ${MAX_KITS} Logos. Remove one first.` }, { status: 400 });
		// How many a plan may have (Starter 1, Pro 5, Free none). Logos made before stay and can be changed.
		const allowed = (await accessFor(me.user.email)).perks.brandKits;
		if (file.kits.length >= allowed) {
			const error = allowed ? `Your plan has ${allowed} Logo${allowed > 1 ? "s" : ""}. Upgrade on the Pricing page for more.` : "Logos come with Starter and Pro. Upgrade on the Pricing page.";
			return Response.json({ error }, { status: 403 });
		}
		const id = kitId();
		file.kits.push({ id, name: cleanName(body.name) || `Logo ${file.kits.length + 1}`, style });
		if (!file.defaultId) file.defaultId = id;
	}
	return save(me.user.id, file);
}

export async function PATCH(request: Request) {
	const me = await signedIn();
	if (!me) return NO_USER();
	const body = (await request.json().catch(() => ({}))) as { kitId?: unknown; name?: unknown; star?: unknown };
	const kit = me.file.kits.find((k) => k.id === body.kitId);
	if (!kit) return Response.json({ error: "Which Logo?" }, { status: 404 });
	if (cleanName(body.name)) kit.name = cleanName(body.name);
	if (body.star === true) me.file.defaultId = kit.id;
	return save(me.user.id, me.file);
}

export async function DELETE(request: Request) {
	const me = await signedIn();
	if (!me) return NO_USER();
	const body = (await request.json().catch(() => ({}))) as { kitId?: unknown };
	const { file } = me;
	if (!file.kits.some((k) => k.id === body.kitId)) return Response.json({ error: "Which Logo?" }, { status: 404 });
	if (file.kits.length <= 1) return Response.json({ error: "Keep at least one Logo." }, { status: 400 });
	file.kits = file.kits.filter((k) => k.id !== body.kitId);
	if (file.defaultId === body.kitId) file.defaultId = file.kits[0].id;
	return save(me.user.id, file);
}
