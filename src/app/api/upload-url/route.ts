import { accessFor, NO_INVITE, outOfMinutes } from "@/lib/access";
import { OWNER_FILE } from "@/lib/admin-activity";
import { bytesOfGb, fileTooBig } from "@/lib/limits";
import { putObject, signedUrl } from "@/lib/r2";
import { uploadBlocked } from "@/lib/storage";
import { currentUser, isAdmin } from "@/lib/supabase/server";
import { noteFolder } from "@/lib/upload-ledger";
import { countUpload, uploadLimitReached } from "@/lib/upload-limit";
import { uploadName } from "@/lib/upload-name";

// Only videos, and not too big, so strangers can't fill the bucket with junk.
const ALLOWED_TYPES = ["video/mp4", "video/quicktime"];
const URL_LIFETIME_SECONDS = 3600; // a 2 GB file on a slow connection can take a while, same as /api/phone

export async function POST(request: Request) {
	const { supabase, user } = await currentUser();
	if (!user) return Response.json({ error: "Please sign in first" }, { status: 401 });
	const access = await accessFor(user.email);
	if (!access.allowed) return Response.json({ error: NO_INVITE }, { status: 403 });
	if (!access.left) return Response.json({ error: outOfMinutes(access) }, { status: 429 });
	const limit = await uploadLimitReached(supabase, user);
	if (limit) return Response.json({ error: limit }, { status: 429 });

	const { filename, contentType, size } = (await request.json()) as {
		filename?: string;
		contentType?: string;
		size?: number;
	};

	if (!contentType || !ALLOWED_TYPES.includes(contentType)) {
		return Response.json({ error: "Only .mp4 and .mov videos are allowed" }, { status: 400 });
	}
	if (!Number.isInteger(size) || !size || size < 0 || size > bytesOfGb(access.maxGb)) {
		return Response.json({ error: fileTooBig(access.maxGb) }, { status: 400 });
	}
	// The plan's storage (lib/storage.ts): a full one takes no new videos until some are deleted.
	const full = await uploadBlocked(supabase, access, size as number);
	if (full) return Response.json({ error: full, storageFull: true }, { status: 413 });

	// Each upload gets its own folder so two files with the same name never overwrite each other.
	const safeName = uploadName(filename ?? "video", contentType);
	const id = crypto.randomUUID();
	const key = `uploads/${id}/${safeName}`;

	// Written down on our side before the row (lib/upload-ledger.ts): its owner can delete the row.
	const over = await countUpload(user.id, id, isAdmin(user.email));
	if (over) return Response.json({ error: over }, { status: 429 });
	if (!(await noteFolder(user.id, id).then(() => true, () => false))) return Response.json({ error: "Could not save your project" }, { status: 500 });

	// Remember whose video this is, so only they can see it and work on it.
	const { error } = await supabase.from("projects").insert({ id, video_key: key, filename: filename ?? "video", size });
	if (error) return Response.json({ error: "Could not save your project" }, { status: 500 });
	await putObject(`uploads/${id}/${OWNER_FILE}`, JSON.stringify({ email: user.email?.toLowerCase() }), "application/json").catch(() => {}); // for the Activity tab, never worth failing an upload

	const uploadUrl = await signedUrl(key, "PUT", URL_LIFETIME_SECONDS, contentType, undefined, size);
	return Response.json({ uploadUrl, key });
}
