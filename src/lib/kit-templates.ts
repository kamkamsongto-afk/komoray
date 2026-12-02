import { readKits } from "./brand-kits";
import { exists, putIfAbsent, putObject } from "./r2";
import { DEFAULT_STYLE, withoutLogoAndZoom } from "./subtitle-style";
import { cleanTemplateName, type Template } from "./templates";
import { templateKey, templatesPrefix } from "./templates-store";

// Brand Kits used to hold a whole subtitle look (coach 2 Dec: a Brand Kit is now a Logo and nothing else, the look goes in
// a Template). So nobody loses a look, each kit that held one becomes a Template of its own, once. Its id comes from the
// kit's, so doing it twice, or two tabs at once, makes one template, and one that was changed since is never written over.
// A template past the plan's count is kept, locked, to rename or delete (api/templates), never dropped.
const flagKey = (userId: string) => `${templatesPrefix(userId)}from-brand-kits`; // no .json: templatesOf never reads it as one

async function uuidFrom(text: string) {
	const hex = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)))].map((b) => b.toString(16).padStart(2, "0")).join("");
	return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

const sorted = (v: unknown): unknown => (v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted((v as Record<string, unknown>)[k])])) : v);
export const sameLook = (a: object, b: object) => JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));

// Run before a person's templates are listed. A failure leaves the flag unset, so it is tried again next time.
export async function templatesFromKits(userId: string, now = new Date().toISOString()) {
	if (await exists(flagKey(userId))) return;
	const { kits } = await readKits(`brand/${userId}.json`);
	const plain = withoutLogoAndZoom(DEFAULT_STYLE);
	for (const kit of kits) {
		const style = withoutLogoAndZoom(kit.style);
		if (sameLook(style, plain)) continue; // a kit that held only a logo has no look to keep
		const id = await uuidFrom(`${userId}:${kit.id}`);
		const template: Template = { id, name: cleanTemplateName(kit.name) || "My look", at: now, updatedAt: now, seconds: 60, look: { style, banners: [], frames: [], layouts: [], graphics: [] } };
		await putIfAbsent(templateKey(userId, id), JSON.stringify(template), "application/json");
	}
	await putObject(flagKey(userId), JSON.stringify({ at: now, kits: kits.length }), "application/json");
}
