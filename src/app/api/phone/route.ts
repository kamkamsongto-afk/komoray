import { getCloudflareContext } from "@opennextjs/cloudflare";
import { accessFor, canUseStudio, NO_INVITE, outOfMinutes } from "@/lib/access";
import { OWNER_FILE } from "@/lib/admin-activity";
import { hmac, verifyCallback } from "@/lib/callback";
import { bytesOfGb, fileTooBig, MAX_FILE_GB } from "@/lib/limits";
import { exists, getJson, putObject, signedUrl } from "@/lib/r2";
import { GB, roomLeft, storageFull } from "@/lib/storage";
import { currentUser, isAdmin } from "@/lib/supabase/server";
import { noteFolder } from "@/lib/upload-ledger";
import { countUpload, uploadLimitReached } from "@/lib/upload-limit";
import { uploadName } from "@/lib/upload-name";

// Upload from a phone without signing in there. The computer (signed in) makes a link with a
// QR code; the phone can put one video into one new folder with it, for 15 minutes; then the
// computer claims the video as its own project. The link never gives the phone access to anything else.
//   POST { action: "create" }                                  computer → { link, id }
//   POST { action: "upload", t, filename, contentType, size }  phone    → { uploadUrl }
//   POST { action: "uploaded", t }                             phone    → { ok }
//   POST { action: "claim", id }                               computer → { status, key? }
// What happened so far is kept in uploads/<id>/phone.json (deleted with the folder after 14 days).

const LINK_MINUTES = 15;
const ALLOWED_TYPES = ["video/mp4", "video/quicktime"]; // same as /api/upload-url
const UPLOAD_LINK_SECONDS = 3600; // a big file over mobile data can take a while

type Handoff = {
	userId: string;
	expires: number; // ms
	status: "waiting" | "uploading" | "done" | "claimed";
	key?: string;
	filename?: string;
	size?: number;
	maxGb?: number; // the plan's biggest file, from when the QR was made (the phone isn't signed in)
	room?: number | null; // bytes left in their storage then (lib/storage.ts); null or missing: no cap
	unlimited?: boolean; // no daily upload limit (the admin), from when the QR was made
};

const handoffKey = (id: string) => `uploads/${id}/phone.json`;
const secret = () => (getCloudflareContext().env as unknown as { RENDER_TOKEN: string }).RENDER_TOKEN;

// t = <folder id>.<expiry ms>.<signature>
async function readToken(t: unknown) {
	const [id, expires, sig] = typeof t === "string" ? t.split(".") : [];
	if (!id || !/^[0-9a-f-]{36}$/.test(id) || !expires || !sig) return null;
	if (Number(expires) < Date.now()) return null;
	if (!(await verifyCallback(`phone:${id}.${expires}`, sig, secret()))) return null;
	return id;
}

export async function POST(request: Request) {
	const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;

	if (body.action === "create") {
		const { supabase, user } = await currentUser();
		if (!user) return Response.json({ error: "Please sign in first" }, { status: 401 });
		const access = await accessFor(user.email);
		if (!access.allowed) return Response.json({ error: NO_INVITE }, { status: 403 });
		if (!access.left) return Response.json({ error: outOfMinutes(access) }, { status: 429 });
		const limit = await uploadLimitReached(supabase, user);
		if (limit) return Response.json({ error: limit }, { status: 429 });
		const room = await roomLeft(supabase, access);
		if (room === 0) return Response.json({ error: storageFull(access, (access.storageGb ?? 0) * GB, 1) }, { status: 413 });
		const id = crypto.randomUUID();
		const expires = Date.now() + LINK_MINUTES * 60 * 1000;
		const handoff: Handoff = { userId: user.id, expires, status: "waiting", maxGb: access.maxGb, room, unlimited: isAdmin(user.email) };
		await putObject(handoffKey(id), JSON.stringify(handoff), "application/json");
		const t = `${id}.${expires}.${await hmac(secret(), `phone:${id}.${expires}`)}`;
		return Response.json({ id, link: new URL(`/phone?t=${t}`, request.url).toString(), expires });
	}

	if (body.action === "upload" || body.action === "uploaded") {
		const id = await readToken(body.t);
		if (!id) return Response.json({ error: "This QR code has expired. Make a new one on your computer." }, { status: 403 });
		const handoff = await getJson<Handoff>(handoffKey(id));
		if (!handoff || handoff.status === "claimed" || handoff.status === "done") {
			return Response.json({ error: "This QR code was already used. Make a new one on your computer." }, { status: 409 });
		}

		if (body.action === "upload") {
			const contentType = String(body.contentType ?? "");
			const size = Number(body.size);
			if (!ALLOWED_TYPES.includes(contentType)) return Response.json({ error: "Only .mp4 and .mov videos are allowed" }, { status: 400 });
			// The plan's biggest file as the computer's sign-in had it (the admin's is bigger than MAX_FILE_GB: it was cut to it).
			const maxGb = handoff.maxGb ?? MAX_FILE_GB;
			if (!Number.isInteger(size) || size <= 0 || size > bytesOfGb(maxGb)) return Response.json({ error: fileTooBig(maxGb) }, { status: 400 });
			if (typeof handoff.room === "number" && size > handoff.room) {
				return Response.json({ error: "This video doesn't fit in your storage. Delete videos on My projects on your computer, then make a new QR code." }, { status: 413 });
			}
			const filename = String(body.filename ?? "video");
			const key = `uploads/${id}/${uploadName(filename, contentType)}`;
			// Counted when the code is first used (another try with the same code is the same upload). Not left to the claim:
			// the computer may never claim it, and many codes can be made before any is used.
			if (!handoff.key) {
				const over = await countUpload(handoff.userId, id, handoff.unlimited === true);
				if (over) return Response.json({ error: over }, { status: 429 });
			}
			await putObject(handoffKey(id), JSON.stringify({ ...handoff, status: "uploading", key, filename, size }), "application/json");
			return Response.json({ uploadUrl: await signedUrl(key, "PUT", UPLOAD_LINK_SECONDS, contentType, undefined, size) });
		}

		if (!handoff.key || !(await exists(handoff.key))) return Response.json({ error: "The video did not arrive. Please try again." }, { status: 400 });
		await putObject(handoffKey(id), JSON.stringify({ ...handoff, status: "done" }), "application/json");
		return Response.json({ ok: true });
	}

	if (body.action === "claim") {
		const { supabase, user } = await currentUser();
		if (!user) return Response.json({ error: "Please sign in first" }, { status: 401 });
		if (!(await canUseStudio(user.email))) return Response.json({ error: NO_INVITE }, { status: 403 });
		const id = String(body.id ?? "");
		if (!/^[0-9a-f-]{36}$/.test(id)) return Response.json({ error: "Unknown link" }, { status: 404 });
		const handoff = await getJson<Handoff>(handoffKey(id));
		if (!handoff || handoff.userId !== user.id) return Response.json({ error: "Unknown link" }, { status: 404 });
		if (handoff.status === "claimed") return Response.json({ status: "claimed", key: handoff.key, filename: handoff.filename });
		if (handoff.status !== "done") {
			const expired = handoff.status === "waiting" && handoff.expires < Date.now();
			return Response.json({ status: expired ? "expired" : handoff.status });
		}
		// The video becomes the computer user's project, like an upload made on the computer.
		const { error } = await supabase.from("projects").insert({ id, video_key: handoff.key, filename: handoff.filename, size: handoff.size });
		if (error) return Response.json({ error: "Could not save your project" }, { status: 500 });
		// Its folder is noted now, not when the phone sent it: a video never claimed isn't shown anywhere, so it mustn't fill
		// their storage. A note that fails here is written at the next storage count or listen (the row is there).
		await noteFolder(user.id, id).catch(() => {});
		await putObject(`uploads/${id}/${OWNER_FILE}`, JSON.stringify({ email: user.email?.toLowerCase() }), "application/json").catch(() => {}); // for the Activity tab, never worth failing an upload
		await putObject(handoffKey(id), JSON.stringify({ ...handoff, status: "claimed" }), "application/json");
		return Response.json({ status: "claimed", key: handoff.key, filename: handoff.filename });
	}

	return Response.json({ error: "Unknown action" }, { status: 400 });
}
