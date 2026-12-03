import { allCuts, type Fix } from "./edit";
import { BANNER, BANNER_ANIMS, type Banner, type BannerAnim, readBanners } from "./banners";
import { type Graphic, MAX_GRAPHICS, readGraphics } from "./graphics";
import { getJson, putObject, siblingKey } from "./r2";
import type { Cut } from "./silences";
import { keepSegments, totalFrames, FPS } from "./timeline";
import { newTopics, TOPIC_LAYOUTS, TOPIC_MOTIONS, TOPICS, type TopicLayout, type TopicMotion } from "./topics";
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
	language?: string;
	aiStamp?: string;
};
// before: the banners and graphics just before the change; after: just after it (undo only puts "before" back while
// they are still "after", so it never takes away what the person changed by hand since).
type Undo = { at: string; what: string; banners: Banner[]; graphics: Graphic[]; after?: { banners: Banner[]; graphics: Graphic[] } };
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

async function change(videoKey: string, what: string, apply: (edit: AiEdit, total: number) => string | { done: string; edit: AiEdit }) {
	const editKey = siblingKey(videoKey, "edit.json");
	const edit = await getJson<AiEdit>(editKey);
	if (!edit) return { error: "This video's script isn't ready yet. Try again in a minute." };
	const before: Undo = { at: new Date().toISOString(), what, banners: edit.banners ?? [], graphics: edit.graphics ?? [] };
	const out = apply(edit, finalSeconds(edit));
	if (typeof out === "string") return { error: out };
	const undoKey = siblingKey(videoKey, AI_UNDO.file);
	const undo = (await getJson<Undo[]>(undoKey)) ?? [];
	const after = { banners: out.edit.banners ?? [], graphics: out.edit.graphics ?? [] };
	await putObject(undoKey, JSON.stringify([...undo, { ...before, after }].slice(-AI_UNDO.most)), "application/json");
	out.edit.aiStamp = before.at;
	await putObject(editKey, JSON.stringify(out.edit, null, 2), "application/json");
	return { done: out.done };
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
		const checked = readBanners([...banners, { id, kind, text: args.text, sub: args.sub ?? "", ...at, place, ...(anim && { anim }) }]);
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
		const cues = Array.isArray(args.cues) ? args.cues.map((c) => (typeof c === "string" ? c.trim() : "")) : [];
		const list = {
			...newTopics(at.start, at.end, args.layout as TopicLayout),
			topics,
			...(typeof args.motion === "string" && args.motion in TOPIC_MOTIONS && { motion: args.motion as TopicMotion }),
			...(cues.some(Boolean) && { cues: topics.map((_, i) => cues[i] ?? "") }),
		};
		const checked = readGraphics([...graphics, list]);
		const made = checked?.find((g) => g.id === list.id);
		if (!checked || !made || made.kind !== "topics") return `The list can't be used: each point up to ${TOPICS.maxText} letters, no emoji.`;
		return { done: `Added Topics list ${list.id} (${made.layout}): ${made.topics.join(" | ")} ${made.start}–${made.end} s. Each point comes in as it is said.`, edit: { ...edit, graphics: checked } };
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

// Back to just before the AI's last change: the banners and graphics as they were then (the rest is never touched).
export async function undoAiChange(videoKey: string) {
	const undoKey = siblingKey(videoKey, AI_UNDO.file);
	const undo = (await getJson<Undo[]>(undoKey)) ?? [];
	const last = undo[undo.length - 1];
	if (!last) return { error: "There is no change by an AI to undo on this video." };
	const editKey = siblingKey(videoKey, "edit.json");
	const edit = await getJson<AiEdit>(editKey);
	if (!edit) return { error: "This video's script isn't ready yet." };
	const same = (a: unknown, b: unknown) => JSON.stringify(a ?? []) === JSON.stringify(b ?? []);
	if (!last.after || !same(edit.banners, last.after.banners) || !same(edit.graphics, last.after.graphics))
		return { error: "The banners or lists were changed by hand (or by another change) after the AI's last change, so undoing it here could take those away. Remove what you added one by one (remove_item), or the person can use the AI studio." };
	await putObject(editKey, JSON.stringify({ ...edit, banners: last.banners, graphics: last.graphics, aiStamp: new Date().toISOString() }, null, 2), "application/json");
	await putObject(undoKey, JSON.stringify(undo.slice(0, -1)), "application/json");
	return { done: `Undone: the ${last.what.replace("_", " ")} made at ${last.at.slice(0, 16).replace("T", " ")} UTC. ${undo.length - 1} earlier change${undo.length - 1 === 1 ? "" : "s"} can still be undone.` };
}
