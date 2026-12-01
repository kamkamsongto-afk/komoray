import { renderRunning } from "@/lib/access";
import { deleteObject, getJson, listObjects, siblingKey, signedUrl, VIDEO_KEY } from "@/lib/r2";
import { CURRENT, type MadeKind, readMadeName, readRenderPart, type RenderPart } from "@/lib/render-part";
import { ownsVideo } from "@/lib/supabase/server";

// History (lib/render-history.ts): what was made of this video, newest first, to watch, download or delete.
const LINK_SECONDS = 3600;

export type Made = { file: string; kind: MadeKind; at: string; bytes: number; part?: RenderPart; url: string; downloadUrl: string };

async function readKey(key: string | null) {
	return key && VIDEO_KEY.test(key) && (await ownsVideo(key)) ? key : null;
}

// The newest of this kind, if the file's name is one of those.
const currentOf = (file: string) => (Object.keys(CURRENT) as MadeKind[]).find((kind) => CURRENT[kind].out === file);

export async function GET(request: Request) {
	const key = await readKey(new URL(request.url).searchParams.get("key"));
	if (!key) return Response.json({ error: "Unknown video" }, { status: 404 });
	const folder = await listObjects(siblingKey(key, ""));
	const found = await Promise.all(
		folder.map(async (item) => {
			const file = item.key.slice(siblingKey(key, "").length);
			if (item.key === key) return null; // the upload itself, whatever it is called
			const older = readMadeName(file);
			const kind = older?.kind ?? currentOf(file);
			if (!kind) return null;
			let at = older?.at ?? 0;
			let part = older?.part;
			if (!older) {
				const job = await getJson<{ startedAt?: string; part?: unknown }>(siblingKey(key, CURRENT[kind].job)).catch(() => null);
				at = Date.parse(job?.startedAt ?? "") || Date.parse(item.lastModified) || 0;
				part = kind === "part" ? (readRenderPart(job?.part, Infinity) ?? undefined) : undefined;
			}
			const ext = file.endsWith(".mp3") ? "mp3" : "mp4";
			const name = `komoray-${kind}-${new Date(at).toISOString().slice(0, 16).replace(/[:T]/g, "-")}.${ext}`;
			const made: Made = {
				file,
				kind,
				at: new Date(at).toISOString(),
				bytes: item.size,
				...(part && { part }),
				url: await signedUrl(item.key, "GET", LINK_SECONDS),
				downloadUrl: await signedUrl(item.key, "GET", LINK_SECONDS, undefined, name),
			};
			return made;
		}),
	);
	return Response.json({ made: found.filter((m): m is Made => m !== null).sort((a, b) => b.at.localeCompare(a.at)) });
}

export async function DELETE(request: Request) {
	const { key: rawKey, file } = (await request.json().catch(() => ({}))) as { key?: string; file?: unknown };
	const key = await readKey(rawKey ?? null);
	if (!key) return Response.json({ error: "Unknown video" }, { status: 404 });
	if (typeof file !== "string") return Response.json({ error: "Unknown file" }, { status: 400 });
	const kind = currentOf(file);
	// Only a made file's name, and never the upload itself.
	if ((!kind && !readMadeName(file)) || siblingKey(key, file) === key) return Response.json({ error: "Unknown file" }, { status: 400 });
	if (kind && (await renderRunning(key))) return Response.json({ error: "A video is being made right now. Please delete this one when it's done." }, { status: 409 });
	await deleteObject(siblingKey(key, file));
	// The newest of its kind goes with its job's record, or the page would wait for a video that isn't coming.
	if (kind) await deleteObject(siblingKey(key, CURRENT[kind].job));
	return Response.json({ ok: true });
}
