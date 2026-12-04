import { type Banner, readBanners } from "@/lib/banners";
import { type CutoutLayers, readCutout } from "@/lib/behind";
import { type FrameMe, readFrames } from "@/lib/frame-me";
import { readLayouts, type VideoLayout } from "@/lib/layout";
import { type Cut, findSilences, type Pace, readPace } from "@/lib/silences";
import type { Word } from "@/lib/transcribe";
import { currentUser, ownsVideo } from "@/lib/supabase/server";
import { accessFor } from "@/lib/access";
import { newPinsProblem, type Pins } from "@/lib/my-files-usage";
import { type Fix, readFixes, readSpans } from "@/lib/edit";
import { type Graphic, readGraphics } from "@/lib/graphics";
import { getJson, readMarked, siblingKey, VIDEO_KEY, writeIfSame } from "@/lib/r2";
import { readStyle } from "@/lib/subtitle-style";
import { readZoomParts, type ZoomPart } from "@/lib/zoom";

// Save the user's edits from the editor into edit.json, next to the silences:
//   deleted  word positions deleted in the script (Make video cuts them)
//   fixes    words retyped in the script (subtitles read the fixed text)
//   style    subtitle size / outline / position
//   banners  price tags, calls to action, "follow me" (lib/banners.ts)
//   manual   parts cut by hand on the timeline (source seconds)
//   keep     silences kept by hand on the timeline
//   noZoom   parts with Auto zoom turned off on the timeline
//   zoomParts  parts with their own kind of zoom (picked on the timeline, or the AI's key moments)
//   zoomMomentsApplied  the AI's key moments were put in once, as Auto zoom asks when uploading
//   graphics motion graphics, the arrows (lib/graphics.ts)
//   cutout   text behind the speaker, pictures and clips behind a smaller speaker (lib/behind.ts)
//   frames   Frame Me: the speaker inside a shape over a background, for a stretch of the video (lib/frame-me.ts)
//   layouts  Layout: the screen split, the speaker in one part and a picture or clip in the other (lib/layout.ts)
//   pace    tight / natural / relaxed: finds the silences again (answers with the new cuts)
//   badTakesApplied  the AI's bad takes were cut once, as asked when uploading (never again by themselves)
//   spellingApplied  the AI's spelling fixes were put on once (api/spelling)
//   cutoutApplied  Cut person, ticked when uploading, was started once (never again by itself)
// Any of them can be sent on its own.
// What an AI connected to Komoray last changed (lib/ai-edit.ts stamps edit.json with aiStamp), for the AI studio: a page
// opened before it asks to load the video again (api/edit GET, and the 409 below).
export async function GET(request: Request) {
	const key = new URL(request.url).searchParams.get("key") ?? "";
	if (!VIDEO_KEY.test(key) || !(await ownsVideo(key))) return Response.json({ error: "Unknown video" }, { status: 404 });
	const edit = await getJson<{ aiStamp?: string }>(siblingKey(key, "edit.json"));
	return Response.json({ aiStamp: edit?.aiStamp ?? null }, { headers: { "Cache-Control": "no-store" } });
}

// Written only if nobody wrote edit.json since it was read (an AI's change, lib/ai-edit.ts, or another save), else this
// save is worked out again on the newest: it never puts back an older copy over theirs (agent review 3 Dec).
export async function PUT(request: Request) {
	const body: unknown = await request.json();
	for (let turn = 0; turn < 6; turn++) {
		const answer = await putOnce(body);
		if (answer) return answer;
		await new Promise((r) => setTimeout(r, 50 + Math.random() * 150 * (turn + 1)));
	}
	return Response.json({ error: "Busy saving this video, please try again" }, { status: 503 });
}

async function putOnce(body: unknown): Promise<Response | null> {
	const { key, aiSeen, deleted, fixes, dictionaryApplied, takesApplied, badTakesApplied, spellingApplied, style, banners, pace, manual, keep, noZoom, zoomParts, zoomMomentsApplied, cutoutApplied, cutout, frames, layouts, graphics } = body as {
		key?: string;
		aiSeen?: string | null; // the aiStamp the page loaded with
		pace?: unknown;
		deleted?: unknown;
		fixes?: unknown;
		dictionaryApplied?: unknown;
		takesApplied?: unknown;
		badTakesApplied?: unknown;
		spellingApplied?: unknown;
		style?: unknown;
		banners?: unknown;
		manual?: unknown;
		keep?: unknown;
		noZoom?: unknown;
		zoomParts?: unknown;
		zoomMomentsApplied?: unknown;
		cutoutApplied?: unknown;
		cutout?: unknown;
		frames?: unknown;
		layouts?: unknown;
		graphics?: unknown;
	};
	if (!key || !VIDEO_KEY.test(key) || !(await ownsVideo(key))) return Response.json({ error: "Unknown video" }, { status: 404 });

	const editKey = siblingKey(key, "edit.json");
	const { value: edit, mark } = await readMarked<{
		duration: number;
		words: Word[];
		cuts: Cut[];
		pace?: Pace;
		deleted?: number[];
		fixes?: Fix[];
		dictionaryApplied?: boolean;
		takesApplied?: boolean;
		badTakesApplied?: boolean;
		spellingApplied?: boolean;
		style?: unknown;
		banners?: Banner[];
		manual?: { start: number; end: number }[];
		keep?: { start: number; end: number }[];
		noZoom?: { start: number; end: number }[];
		zoomParts?: ZoomPart[];
		zoomMomentsApplied?: boolean;
		cutoutApplied?: boolean;
		cutout?: CutoutLayers;
		frames?: FrameMe[];
		layouts?: VideoLayout[];
		graphics?: Graphic[];
		aiStamp?: string;
	}>(editKey);
	if (!edit) return Response.json({ error: "Find silences first" }, { status: 400 });
	// An AI changed the banners or graphics after this page loaded them: saving the page's would take the AI's away. Refused
	// as a whole (nothing of this save is written), and the page asks to load the video again (docs/bugs.md).
	// frames and cutout too: the AI's Make room moves Frame Me items and Cutout texts along with a Topics list.
	if ((banners !== undefined || graphics !== undefined || frames !== undefined || cutout !== undefined) && edit.aiStamp && aiSeen !== edit.aiStamp)
		return Response.json({ error: "Your AI changed this video. Load it again to see its changes.", aiChanged: true }, { status: 409 });

	if (deleted !== undefined) {
		const count = edit.words.length;
		if (!Array.isArray(deleted) || !deleted.every((i) => Number.isInteger(i) && i >= 0 && i < count)) {
			return Response.json({ error: "Bad word list" }, { status: 400 });
		}
		edit.deleted = [...new Set(deleted as number[])].sort((a, b) => a - b);
	}
	if (fixes !== undefined) {
		const checked = readFixes(fixes, edit.words.length);
		if (!checked) return Response.json({ error: "Bad word fixes" }, { status: 400 });
		edit.fixes = checked;
	}
	for (const [name, value] of [
		["manual", manual],
		["keep", keep],
		["noZoom", noZoom],
	] as const) {
		if (value === undefined) continue;
		const checked = readSpans(value, edit.duration);
		if (!checked) return Response.json({ error: "Bad timeline cuts" }, { status: 400 });
		edit[name] = checked;
	}
	if (dictionaryApplied === true) edit.dictionaryApplied = true;
	if (takesApplied === true) edit.takesApplied = true;
	if (badTakesApplied === true) edit.badTakesApplied = true;
	if (spellingApplied === true) edit.spellingApplied = true;
	if (zoomMomentsApplied === true) edit.zoomMomentsApplied = true;
	if (cutoutApplied === true) edit.cutoutApplied = true;
	if (zoomParts !== undefined) {
		const checked = readZoomParts(zoomParts, edit.duration);
		if (!checked) return Response.json({ error: "Bad zoom parts" }, { status: 400 });
		edit.zoomParts = checked;
	}
	// Logos and fonts from My files it didn't point at before: there, and open on this plan (lib/my-files-usage.ts), or
	// the save is refused out loud, never changed into something else (agent review 21 Nov).
	const nextStyle = style !== undefined ? readStyle(style) : undefined;
	const nextBanners = banners !== undefined ? readBanners(banners) : undefined;
	if (banners !== undefined && !nextBanners) return Response.json({ error: "Bad banners" }, { status: 400 });
	// Pictures and clips from My files on Pic/Clip, Frame Me and Layout too (MY_REF): there, or refused out loud.
	const nextCutout = cutout !== undefined ? readCutout(cutout) : undefined;
	const nextFrames = frames !== undefined ? readFrames(frames) : undefined;
	const nextLayouts = layouts !== undefined ? readLayouts(layouts) : undefined;
	if (nextStyle || nextBanners || nextCutout || nextFrames || nextLayouts) {
		const { user } = await currentUser();
		const before: Pins = { style: edit.style as Pins["style"], banners: edit.banners, cutout: edit.cutout, frames: edit.frames, layouts: edit.layouts };
		const next: Pins = { style: nextStyle ?? before.style, banners: nextBanners ?? before.banners, cutout: nextCutout ?? before.cutout, frames: nextFrames ?? before.frames, layouts: nextLayouts ?? before.layouts };
		const problem = user ? await newPinsProblem(user.id, (await accessFor(user.email)).perks.fonts, next, [before]) : null;
		if (problem) return Response.json({ error: problem }, { status: 409 });
	}
	if (nextStyle) edit.style = nextStyle;
	if (nextBanners) edit.banners = nextBanners;
	if (cutout !== undefined) {
		const checked = readCutout(cutout);
		if (!checked) return Response.json({ error: "Bad cutout layers" }, { status: 400 });
		edit.cutout = checked;
	}
	if (frames !== undefined) {
		const checked = readFrames(frames);
		if (!checked) return Response.json({ error: "Bad Frame Me" }, { status: 400 });
		edit.frames = checked;
	}
	if (layouts !== undefined) {
		const checked = readLayouts(layouts);
		if (!checked) return Response.json({ error: "Bad layouts" }, { status: 400 });
		edit.layouts = checked;
	}

	if (graphics !== undefined) {
		const checked = readGraphics(graphics);
		if (!checked) return Response.json({ error: "Bad graphics" }, { status: 400 });
		edit.graphics = checked;
	}

	// A new pace: the silences are found again in the words we already have (no new transcript).
	if (pace !== undefined) {
		const checked = readPace(pace);
		if (!checked) return Response.json({ error: "Bad pace" }, { status: 400 });
		edit.pace = checked;
		edit.cuts = findSilences({ duration: edit.duration, words: edit.words }, checked);
	}

	if (!(await writeIfSame(editKey, JSON.stringify(edit, null, 2), mark))) return null;
	return Response.json({ ok: true, cuts: edit.cuts });
}
