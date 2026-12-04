import { allCuts, type Fix } from "./edit";
import { BANNER, BANNER_ANIMS, type Banner, type BannerAnim, readBanners } from "./banners";
import { type Graphic, MAX_GRAPHICS, readGraphics } from "./graphics";
import { getJson, siblingKey, updateJson } from "./r2";
import type { Cut } from "./silences";
import { keepSegments, totalFrames, FPS } from "./timeline";
import { newTopics, roomFrames, TOPIC_LAYOUTS, TOPIC_MOTIONS, TOPICS, type TopicLayout, type TopicMotion } from "./topics";
import type { Word } from "./transcribe";

// What a user's own AI may change in a video (coach 3 Dec, step 2): add a banner or a Topics list, take one away, and put
// back what was there before its last change. Every change:
//  - goes through the same checks as the AI studio's own saves (readBanners, readGraphics), so nothing can be saved that
//    the AI studio couldn't make;
//  - keeps what was there before in ai-undo.json next to the video (undo_ai_change, and a record of what the AI did);
//  - stamps edit.json with aiStamp, so an AI studio page opened before it can't save its older banners or graphics over
//    the AI's (api/edit answers 409, and the page asks to load the video again).
export type AiEdit = {
	duration: number;
	words: Word[];
	cuts: Cut[];
	deleted?: number[];
	fixes?: Fix[];
	manual?: { start: number; end: number }[];
	keep?: { start: number; end: number }[];
	banners?: Banner[];
	graphics?: Graphic[];
	// Only for a Topics list's Make room (a Frame Me item, or a Cutout text, with id r-<list id>): kept to its list's strip.
	frames?: Room[];
	cutout?: { texts: Room[] };
	language?: string;
	aiStamp?: string;
};
type Room = { id: string; start: number; end: number };
// before: the banners and graphics just before the change; after: just after it (undo only puts "before" back while
// they are still "after", so it never takes away what the person changed by hand since). frames / texts: the Make room
// items before, kept only when the change moved or took one away, so undo puts them back too.
type Undo = { at: string; what: string; banners: Banner[]; graphics: Graphic[]; frames?: Room[]; texts?: Room[]; after?: { banners: Banner[]; graphics: Graphic[]; frames?: Room[]; texts?: Room[] } };

// A Topics list's Make room keeps to its list's strip and goes with it, as when the person changes the list in the AI
// studio (changeGraphics in app/edit/page.tsx): else a list the AI moved or took away left the speaker shrunk.
function withRooms(edit: AiEdit): { edit: AiEdit; frames?: Room[]; texts?: Room[] } {
	const graphics = edit.graphics ?? [];
	const frames = roomFrames(edit.frames ?? [], graphics);
	const texts = edit.cutout ? roomFrames(edit.cutout.texts ?? [], graphics) : null;
	return {
		edit: { ...edit, ...(frames && { frames }), ...(texts && edit.cutout && { cutout: { ...edit.cutout, texts } }) },
		...(frames && { frames: edit.frames }),
		...(texts && { texts: edit.cutout?.texts }),
	};
}
export const AI_UNDO = { file: "ai-undo.json", most: 20 };
export const AI_ITEM = { shortest: 0.5 };

export const finalSeconds = (edit: AiEdit) => totalFrames(keepSegments(edit.duration, allCuts(edit))) / FPS;
const round = (n: number) => Math.round(n * 100) / 100;

// Times the AI gives, in seconds of the final video: inside it and long enough, or what is wrong, said plainly.
function span(start: unknown, end: unknown, total: number): { start: number; end: number } | string {
	const a = Number(start);
	const b = Number(end);
	if (!Number.isFinite(a) || !Number.isFinite(b)) return "start and end are seconds of the final video, as read_video gives them.";
	if (a < 0 || a >= total) return `start must be from 0 to ${round(total)} (the final video is ${round(total)} s long).`;
	if (b <= a) return "end must come after start.";
	const e = Math.min(b, total);
	if (e - a < AI_ITEM.shortest) return `It must show for at least ${AI_ITEM.shortest} s.`;
	return { start: round(a), end: round(e) };
}

// A stamp for each change: when, and a few random letters, so two changes in the same millisecond still differ.
const stamp = () => `${new Date().toISOString()}#${crypto.randomUUID().slice(0, 8)}`;
const BUSY = { error: "Komoray is busy with this video just now. Please try again in a moment." };

// edit.json is changed with updateJson: written only if nobody wrote it since it was read, else read again and the change
// worked out again on the newest (two AI calls at once, or an AI call and an AI studio save, can't drop each other's
// work: agent review 3 Dec). Then the undo entry is added the same way.
async function change(videoKey: string, what: string, apply: (edit: AiEdit, total: number) => string | { done: string; edit: AiEdit }) {
	const at = stamp();
	const res = await updateJson<AiEdit, { done?: string; error?: string; undo?: Undo }>(siblingKey(videoKey, "edit.json"), (edit) => {
		if (!edit) return { result: { error: "This video's script isn't ready yet. Try again in a minute." } };
		const out = apply(edit, finalSeconds(edit));
		if (typeof out === "string") return { result: { error: out } };
		const rooms = withRooms(out.edit);
		const undo: Undo = {
			at,
			what,
			banners: edit.banners ?? [],
			graphics: edit.graphics ?? [],
			...(rooms.frames && { frames: rooms.frames }),
			...(rooms.texts && { texts: rooms.texts }),
			// frames / texts too: undo puts the Make room items back, so it must know they are still as this change left them
			// (else it wiped a Frame Me item or Cutout text the person added by hand since: agent review 4 Dec, docs/bugs.md).
			after: { banners: out.edit.banners ?? [], graphics: out.edit.graphics ?? [], frames: rooms.edit.frames ?? [], texts: rooms.edit.cutout?.texts ?? [] },
		};
		return { next: { ...rooms.edit, aiStamp: at }, result: { done: out.done, undo } };
	});
	if (!res) return BUSY;
	const { done, error, undo } = res.result;
	if (error || !undo) return { error: error ?? BUSY.error };
	await updateJson<Undo[], null>(siblingKey(videoKey, AI_UNDO.file), (list) => ({ next: [...(list ?? []), undo].slice(-AI_UNDO.most), result: null }));
	return { done };
}

export function addBanner(videoKey: string, args: Record<string, unknown>) {
	return change(videoKey, "add_banner", (edit, total) => {
		const at = span(args.start, args.end, total);
		if (typeof at === "string") return at;
		const kind = args.kind === "price" || args.kind === "follow" ? args.kind : "cta";
		const anim = typeof args.anim === "string" && args.anim in BANNER_ANIMS ? (args.anim as BannerAnim) : undefined;
		const place = args.place === "middle" || args.place === "bottom" ? args.place : "top";
		const banners = edit.banners ?? [];
		if (banners.length >= BANNER.maxBanners) return `This video has ${BANNER.maxBanners} banners already, the most it can have. Remove one first.`;
		const id = crypto.randomUUID();
		// Added last, never sorted by time (docs/bugs.md: the Timeline keeps each strip in its own row).
		const checked = readBanners([...banners, { id, kind, text: args.text, sub: args.sub ?? "", ...at, place, ...(anim && { anim }), ...(typeof args.slant === "string" && { slant: args.slant }) }]);
		const made = checked?.find((b) => b.id === id);
		if (!checked || !made) return `The banner's text can't be used: up to ${BANNER.maxText} letters a line, no emoji.`;
		return { done: `Added banner ${id}: "${made.text.replace(/\n/g, " / ")}" ${made.start}–${made.end} s, ${place}${anim ? `, comes in with ${anim}` : ""}.`, edit: { ...edit, banners: checked } };
	});
}

export function addTopics(videoKey: string, args: Record<string, unknown>) {
	return change(videoKey, "add_topics", (edit, total) => {
		const at = span(args.start, args.end, total);
		if (typeof at === "string") return at;
		if (typeof args.layout !== "string" || !(args.layout in TOPIC_LAYOUTS)) return `layout must be one of: ${Object.keys(TOPIC_LAYOUTS).join(", ")}.`;
		const topics = Array.isArray(args.topics) ? args.topics.filter((t): t is string => typeof t === "string" && t.trim() !== "").map((t) => t.trim()) : [];
		if (topics.length < 2 || topics.length > TOPICS.max) return `topics: 2 to ${TOPICS.max} short points.`;
		const graphics = edit.graphics ?? [];
		if (graphics.length >= MAX_GRAPHICS) return `This video has ${MAX_GRAPHICS} lists, pointers and highlights already, the most it can have. Remove one first.`;
		const list = {
			...newTopics(at.start, at.end, args.layout as TopicLayout),
			topics,
			...(typeof args.motion === "string" && args.motion in TOPIC_MOTIONS && { motion: args.motion as TopicMotion }),
			// No cues: with any typed, a point comes in only on its own words and numbers said are ignored (topicHeard), and
			// an AI's short points are rarely said word for word, so they would come in at the wrong time (agent review 3 Dec).
		};
		const checked = readGraphics([...graphics, list]);
		const made = checked?.find((g) => g.id === list.id);
		if (!checked || !made || made.kind !== "topics") return `The list can't be used: each point up to ${TOPICS.maxText} letters, no emoji.`;
		return { done: `Added Topics list ${list.id} (${made.layout}): ${made.topics.join(" | ")} ${made.start}–${made.end} s. Each point comes in as it is said.`, edit: { ...edit, graphics: checked } };
	});
}

// Change a banner already on the video (coach 4 Dec: "let the AI change what is there"): only what is given changes,
// through the same check (readBanners). A new place puts it back at that place (a position dragged by hand is let go).
export function changeBanner(videoKey: string, args: Record<string, unknown>) {
	return change(videoKey, "change_banner", (edit, total) => {
		const id = typeof args.id === "string" ? args.id : "";
		const banners = edit.banners ?? [];
		const old = banners.find((b) => b.id === id);
		if (!old) return "No banner with that id. read_video lists them with their ids.";
		if (old.kind === "file") return "That banner is a picture or clip: only the person can change it, in the AI studio.";
		const next: Record<string, unknown> = { ...old };
		if (args.start !== undefined || args.end !== undefined) {
			const at = span(args.start ?? old.start, args.end ?? old.end, total);
			if (typeof at === "string") return at;
			Object.assign(next, at);
		}
		if (typeof args.text === "string") next.text = args.text;
		if (typeof args.sub === "string") next.sub = args.sub;
		if (args.kind === "cta" || args.kind === "price" || args.kind === "follow") next.kind = args.kind;
		if (typeof args.anim === "string") {
			if (!(args.anim in BANNER_ANIMS)) return `anim must be one of: ${Object.keys(BANNER_ANIMS).join(", ")}.`;
			next.anim = args.anim;
		}
		if (args.place === "top" || args.place === "middle" || args.place === "bottom") {
			next.place = args.place;
			delete next.x;
			delete next.y;
		}
		if (typeof args.slant === "string") next.slant = args.slant.trim() || undefined;
		const checked = readBanners(banners.map((b) => (b.id === id ? next : b)));
		const made = checked?.find((b) => b.id === id);
		if (!checked || !made) return `The banner's text can't be used: up to ${BANNER.maxText} letters a line, no emoji.`;
		return { done: `Changed banner ${id}: "${made.text.replace(/\n/g, " / ")}" ${made.start}–${made.end} s, ${made.place}${made.anim ? `, comes in with ${made.anim}` : ""}${made.slant ? `, "${made.slant}" slanted` : ""}.`, edit: { ...edit, banners: checked } };
	});
}

// Change a Topics list already on the video: its look (with that look's own colours and movement, as picking it in the
// AI studio does), its points, its times, how points come in. Typed cues stay with a point of the same text.
export function changeTopics(videoKey: string, args: Record<string, unknown>) {
	return change(videoKey, "change_topics", (edit, total) => {
		const id = typeof args.id === "string" ? args.id : "";
		const graphics = edit.graphics ?? [];
		const old = graphics.find((g) => g.id === id);
		if (!old || old.kind !== "topics") return "No Topics list with that id. read_video lists them with their ids.";
		const next: Record<string, unknown> = { ...old };
		if (args.start !== undefined || args.end !== undefined) {
			const at = span(args.start ?? old.start, args.end ?? old.end, total);
			if (typeof at === "string") return at;
			Object.assign(next, at);
		}
		if (args.layout !== undefined) {
			if (typeof args.layout !== "string" || !(args.layout in TOPIC_LAYOUTS)) return `layout must be one of: ${Object.keys(TOPIC_LAYOUTS).join(", ")}.`;
			const look = TOPIC_LAYOUTS[args.layout as TopicLayout];
			Object.assign(next, { layout: args.layout, color: look.color, ink: look.ink, accent: look.accent, motion: look.motion, round: look.round, numbers: look.numbers });
		}
		if (args.topics !== undefined) {
			const topics = Array.isArray(args.topics) ? args.topics.filter((t): t is string => typeof t === "string" && t.trim() !== "").map((t) => t.trim()) : [];
			if (topics.length < 2 || topics.length > TOPICS.max) return `topics: 2 to ${TOPICS.max} short points.`;
			next.topics = topics;
			// Typed cues belong to a point's words, not to its place in the list: a cue goes on with a point of the same text,
			// the others get none (else a reordered or shorter list had cues on the wrong points, and topicHeard, which with
			// any cue ignores the numbers said, brought them in at the wrong time: agent review 4 Dec).
			const oldCues = old.cues;
			const carried = oldCues ? topics.map((t) => { const at = old.topics.indexOf(t); return at >= 0 ? (oldCues[at] ?? "") : ""; }) : [];
			if (carried.some((c) => c.trim())) next.cues = carried;
			else delete next.cues;
		}
		if (args.motion !== undefined) {
			if (typeof args.motion !== "string" || !(args.motion in TOPIC_MOTIONS)) return `motion must be one of: ${Object.keys(TOPIC_MOTIONS).join(", ")}.`;
			next.motion = args.motion;
		}
		const checked = readGraphics(graphics.map((g) => (g.id === id ? next : g)));
		const made = checked?.find((g) => g.id === id);
		if (!checked || !made || made.kind !== "topics") return `The list can't be used: each point up to ${TOPICS.maxText} letters, no emoji.`;
		return { done: `Changed Topics list ${id} (${made.layout}): ${made.topics.join(" | ")} ${made.start}–${made.end} s.`, edit: { ...edit, graphics: checked } };
	});
}

export function removeItem(videoKey: string, args: Record<string, unknown>) {
	return change(videoKey, "remove_item", (edit) => {
		const id = typeof args.id === "string" ? args.id : "";
		const banner = (edit.banners ?? []).find((b) => b.id === id);
		const graphic = (edit.graphics ?? []).find((g) => g.id === id);
		if (!banner && !graphic) return "No banner, list, pointer or highlight with that id. read_video lists them with their ids.";
		return {
			done: `Removed ${banner ? `banner "${banner.text.replace(/\n/g, " / ")}"` : graphic?.kind === "topics" ? "the Topics list" : `the ${graphic?.kind === "arrow" ? "pointer" : "highlight"}`} (${id}).`,
			edit: { ...edit, banners: (edit.banners ?? []).filter((b) => b.id !== id), graphics: (edit.graphics ?? []).filter((g) => g.id !== id) },
		};
	});
}

// Back to just before the AI's last change: the banners and graphics as they were then (the rest is never touched), only
// while they are still as that change left them.
export async function undoAiChange(videoKey: string) {
	const undoKey = siblingKey(videoKey, AI_UNDO.file);
	const undo = (await getJson<Undo[]>(undoKey)) ?? [];
	const last = undo[undo.length - 1];
	if (!last) return { error: "There is no change by an AI to undo on this video." };
	const same = (a: unknown, b: unknown) => JSON.stringify(a ?? []) === JSON.stringify(b ?? []);
	const res = await updateJson<AiEdit, string | null>(siblingKey(videoKey, "edit.json"), (edit) => {
		if (!edit) return { result: "This video's script isn't ready yet." };
		// An entry made before frames / texts were kept has none to compare: those are then judged as before.
		const roomsSame = (!last.after?.frames || same(edit.frames, last.after.frames)) && (!last.after?.texts || same(edit.cutout?.texts, last.after.texts));
		if (!last.after || !same(edit.banners, last.after.banners) || !same(edit.graphics, last.after.graphics) || !roomsSame)
			return { result: "The banners, lists, Frame Me items or Cutout texts were changed by hand (or by another change) after the AI's last change, so undoing it here could take those away. Remove what you added one by one (remove_item), or the person can use the AI studio." };
		const back: AiEdit = { ...edit, banners: last.banners, graphics: last.graphics };
		if (last.frames) back.frames = last.frames;
		if (last.texts && edit.cutout) back.cutout = { ...edit.cutout, texts: last.texts };
		return { next: { ...back, aiStamp: stamp() }, result: null };
	});
	if (!res) return BUSY;
	if (res.result) return { error: res.result };
	await updateJson<Undo[], null>(undoKey, (list) => ({ next: (list ?? []).filter((u) => u.at !== last.at), result: null }));
	return { done: `Undone: the ${last.what.replace("_", " ")} made at ${last.at.slice(0, 16).replace("T", " ")} UTC. ${undo.length - 1} earlier change${undo.length - 1 === 1 ? "" : "s"} can still be undone.` };
}
