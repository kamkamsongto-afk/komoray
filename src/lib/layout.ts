// Layout (coach, 14 Nov): for a stretch of the video, the screen is split in two: the speaker in one part, a project
// picture or clip (or a colour) in the other. Top / bottom or side by side. Saved in edit.json as "layouts". Drawn by
// PlayerFrame in the preview and by layout_filters in modal_app/render.py for the final video, with the same boxes
// (layoutBoxes = layout_boxes) and the same moves (layoutProgress = layout_ease_expr, layoutFlash = LAYOUT_FLASH).
//
// A layout saved before 22 Nov (no meZoom): the speaker's picture is never made smaller or bigger: it fills the whole
// width (top / bottom) or the whole height (side by side) already, so it is only moved, until the point picked (meX, meY:
// the face, at first) sits in the middle of its part, as far as the picture still covers the part. Moving only, the final
// video stays as sharp as before. With a meZoom (every new layout): the picture is that size, the point in the middle of
// the part with nothing holding it there, and a blurred, dimmed copy of the picture fills what it doesn't cover.

import { LIMITS, readSubAt, type SubtitlePlace } from "./subtitle-style";
import { readClipSound } from "./clip-sound";
import { MY_REF } from "./my-files";
import { BG_MOTION, type BgMotion, bgWindow, isBgMotion } from "./bg-motion";

export type LayoutKind = "stack" | "side"; // stack: top / bottom. side: left / right
export type LayoutEnter = "slide" | "fade" | "flash" | "cut";

// start / end: seconds of the final video. meFirst: the speaker on top (stack) or on the left (side).
// split: the speaker's share of the height (stack) or width (side). meX, meY: the point of the speaker's picture
// (share of its width / height) put in the middle of the speaker's part. file: a project file (Import) for the other
// part, else color fills it.
export type VideoLayout = {
	id: string;
	start: number;
	end: number;
	kind: LayoutKind;
	meFirst: boolean;
	split: number;
	meX: number;
	meY: number;
	// You in your part (coach 22 Nov): how big you are, 1 = as big as the video, and meX / meY may then go past your own
	// edge. Where you don't reach, a blurred, dimmed copy of the picture fills the part (LAYOUT.fill). Left out = a layout
	// saved before: moved only, held to cover the part, as it always was. Same as meZoom in layout_boxes (render.py).
	meZoom?: number;
	color: string;
	enter: LayoutEnter;
	inFade?: true; // the Fade in switch (coach 26 Nov): the start fades instead of what `enter` does (layoutEdges)
	outFade?: true; // the Fade out switch, the same for the end
	file?: string;
	media?: "image" | "video";
	volume?: number; // a clip's own sound (lib/clip-sound.ts)
	muted?: boolean;
	clipFrom?: number; // a clip: the second of it that plays first (Trim, lib/clip-sound.ts). Added 19 Nov
	// The picture or clip in its part (coach, 14 Nov): fileZoom times as big as it takes to fill the part (1 = just fills
	// it), and the point of it (fileX, fileY: share of its width / height) put in the part's middle, as far as it still
	// covers the part. Left out: 1, and its middle (layouts saved before).
	fileZoom?: number;
	// The picture or clip counted from all of it (coach 4 Dec): fileSize times as big as it takes to show all of it in the
	// part (1 = all of it just fits; less leaves the layout's colour round it, more cuts its edges), the point (fileX,
	// fileY) in the part's middle with nothing holding it there. Set whenever a picture or clip is picked from 4 Dec;
	// left out (layouts saved before): fileZoom, filling the part, as it always was. Same as layout_filters in render.py.
	fileSize?: number;
	fileX?: number;
	fileY?: number;
	// The picture or clip turned around its part's middle, degrees clockwise (coach 24 Nov); the layout's colour shows in
	// the corners it leaves. Left out: 0.
	fileRotate?: number;
	// The picture or clip as a background (coach 3 Dec): blurred (px of the video, 0 = sharp) and dimmed (black laid over it,
	// 0..LAYOUT.fileDark.max). Left out: sharp and bright. Same as layout_filters in render.py.
	fileBlur?: number;
	fileDark?: number;
	// Zoom in / Zoom out (coach 20 Nov, as Cutout's Movement): the picture or clip grows (in) or shrinks (out) slowly
	// around its part's middle while the layout shows, on top of Size; fileMotionZoom: how much bigger it gets in that
	// time (LAYOUT.motionZoom). Left out: still. Same as layoutFileZoom = layout_file_zoom in render.py.
	fileMotion?: BgMotion; // zoom, pan or tilt (lib/bg-motion.ts)
	fileMotionZoom?: number; // Amount
	fileMotionSpeed?: number; // Speed (BG_MOTION.speed), left out = 1. Added 23 Nov
	name?: string;
} & SubtitlePlace;

export const LAYOUT = {
	split: { min: 0.3, max: 0.7, start: 0.5 },
	me: { x: 0.5, y: 0.4 }, // where a face sits in the framed video (FACE_HEIGHT in framing.ts)
	slide: 0.5, // seconds the other part takes to slide in, and out. LAYOUT_SLIDE in render.py
	flash: 0.15, // seconds the white flash takes to come up, and to go, at each edge. LAYOUT_FLASH in render.py
	fade: 0.25, // seconds a Fade layout takes to fade in, and out, as Frame Me does. LAYOUT_FADE in render.py
	join: 0.05, // seconds: a layout starting this close after another ends joins it, no slide between. LAYOUT_JOIN in render.py
	maxItems: 10,
	seconds: 5,
	fileZoom: { min: 1, max: 3 },
	// fileSize: the Size slider runs -100% .. +120% of all of it just fitting (coach 4 Dec), or further, to just filling the part,
	// when that takes more (a wide picture in a tall part: agent review 4 Dec). Drawn at least `least` of it, so -100% leaves a
	// dot, never a picture of no size (FFmpeg can't scale to 0 px), and never bigger than that top (layoutFileMost), whatever is
	// saved, so a picture is never scaled past what is needed. LAYOUT_FILE_SIZE in render.py.
	fileSize: { min: 0, slider: 2.2, max: 8, least: 0.01 },
	fileRotate: 180,
	fileBlur: { min: 0, max: 40 }, // px of the video: the blur's width. LAYOUT_FILE_BLUR in render.py
	fileDark: { min: 0, max: 0.9 }, // black over the picture
	meZoom: { min: 0.4, max: 2.5, start: 1 },
	meRange: { min: -0.5, max: 1.5 }, // meX / meY once meZoom is set: may go past the picture's edge
	fill: { blur: 30, dim: 0.3 }, // the blurred copy under you, as Frame Me's Blur. LAYOUT_FILL in render.py
	motionZoom: BG_MOTION.amount, // the same as Cutout's and Frame Me's (lib/bg-motion.ts)
};

export const LAYOUT_KINDS: { id: LayoutKind; name: string }[] = [
	{ id: "stack", name: "Top / bottom" },
	{ id: "side", name: "Side by side" },
];
export const LAYOUT_ENTERS: { id: LayoutEnter; name: string; note: string }[] = [
	{ id: "slide", name: "Slide", note: "The other half slides in and pushes you over" },
	{ id: "fade", name: "Fade", note: "The split screen fades in and out" },
	{ id: "flash", name: "Flash", note: "A white flash, and the screen is split" },
	{ id: "cut", name: "Cut", note: "Splits at once" },
];
export const LAYOUT_COLORS = ["#000000", "#FFFFFF", "#1C1C1E", "#FFE600", "#FF2D95", "#0A84FF", "#34C759"];

export const NEW_LAYOUT = (start: number, end: number, kind: LayoutKind = "stack"): VideoLayout => {
	const made: VideoLayout = {
		id: crypto.randomUUID(),
		start,
		end,
		kind,
		meFirst: true,
		split: LAYOUT.split.start,
		meX: LAYOUT.me.x,
		meY: LAYOUT.me.y,
		meZoom: LAYOUT.meZoom.start,
		fileSize: 1, // a picture or clip put on it shows all of it (coach 4 Dec)
		color: "#000000",
		enter: "slide",
	};
	return kind === "stack" ? { ...made, subAt: seamSubAt(made) } : made;
};

// A Stack's subtitles on the line between its two parts, a touch above it (coach 4 Dec: the height almost nobody needs to
// change, so a new Stack starts there and the "On the line between" button went). Kept as its subAt like any height.
export const seamSubAt = (l: Pick<VideoLayout, "meFirst" | "split">) =>
	Math.round(Math.min(LIMITS.position.max, Math.max(LIMITS.position.min, (l.meFirst ? 1 - l.split : l.split) - 0.03)) * 1000) / 1000;
const onSeam = (l: VideoLayout) => l.kind === "stack" && l.subAt !== undefined && Math.abs(l.subAt - seamSubAt(l)) < 0.002;

// The subtitles keep to the line while it moves: a Stack whose subtitles sat on its line (and nobody moved them since)
// follows when its parts are resized or swapped; one turned into a Stack with no height of its own goes on the line; a
// Stack turned into another kind leaves it. A height the person set elsewhere is never touched.
export function followSeam(before: VideoLayout[], after: VideoLayout[]): VideoLayout[] {
	return after.map((l) => {
		const was = before.find((b) => b.id === l.id);
		if (!was || (was.kind === l.kind && was.split === l.split && was.meFirst === l.meFirst) || was.subAt !== l.subAt) return l;
		if (l.kind !== "stack") return onSeam(was) ? { ...l, subAt: undefined } : l;
		if (was.kind !== "stack") return l.subAt === undefined ? { ...l, subAt: seamSubAt(l) } : l;
		return onSeam(was) ? { ...l, subAt: seamSubAt(l) } : l;
	});
}

// The layout showing at final-video second t: the last one in the list wins when two overlap (it is on top, lib/layers.ts).
export const layoutAt = (layouts: VideoLayout[] | undefined, t: number) => layouts?.findLast((l) => t >= l.start && t < l.end);

const ease = (u: number) => (u < 0.5 ? 4 * u ** 3 : 1 - (-2 * u + 2) ** 3 / 2);

// Which edges of l another layout already covers, so l doesn't slide there: one ending where l starts (within
// LAYOUT.join), or showing across that moment. Two layouts end to end once slid out and back in, and the whole
// speaker flashed between them (coach, 15 Nov). Same as layout_joins in render.py.
export function layoutJoins(l: VideoLayout, layouts: VideoLayout[] | undefined) {
	const others = (layouts ?? []).filter((m) => m !== l);
	return {
		start: others.some((m) => m.start < l.start && m.end >= l.start - LAYOUT.join),
		end: others.some((m) => m.end > l.end && m.start <= l.end + LAYOUT.join),
	};
}

// How each end comes and goes (coach 26 Nov: slide in, fade out): its Transition, or a fade where that end's switch is
// on. Same as layout_edges in render.py.
export const layoutEdges = (l: Pick<VideoLayout, "enter" | "inFade" | "outFade">): { start: LayoutEnter; end: LayoutEnter } => ({
	start: l.inFade ? "fade" : l.enter,
	end: l.outFade ? "fade" : l.enter,
});

// Layouts as their subtitle heights see them (withItemSpots): a layout's own height ends when it starts to go, at the
// start of its slide or fade out, not at its very end (coach 4 Dec: the picture slid away 0.5 s before the subtitles
// came back down, and they seemed to hang on). Flash and Cut switch at the end itself; an end another layout covers
// doesn't go. The preview, Make this part and api/render all pass their layouts through here.
export function layoutSubItems(layouts: VideoLayout[] | undefined): VideoLayout[] {
	return (layouts ?? []).map((l) => {
		const end = layoutEdges(l).end;
		const join = layoutJoins(l, layouts);
		if (join.end || (end !== "slide" && end !== "fade")) return l;
		const slides = end === "slide" ? 1 + (!join.start && layoutEdges(l).start === "slide" ? 1 : 0) : 2;
		const leaving = end === "slide" ? Math.min(LAYOUT.slide, (l.end - l.start) / slides) : Math.min(LAYOUT.fade, (l.end - l.start) / slides);
		return { ...l, end: Math.round((l.end - leaving) * 1000) / 1000 };
	});
}

// How far it is split at final-video second t: 0 = the whole screen is the speaker, 1 = split. Only Slide moves, and
// not at an edge another layout covers (layoutJoins); a layout shorter than its slides slides over its time shared
// between them. layouts: all of them, l among them. Same as layout_ease_expr in render.py.
export function layoutProgress(l: VideoLayout, t: number, layouts: VideoLayout[] | undefined) {
	if (t < l.start || t >= l.end) return 0;
	const edges = layoutEdges(l);
	const join = layoutJoins(l, layouts);
	// An end that doesn't slide, or that another layout covers, stays put.
	const holds = { start: join.start || edges.start !== "slide", end: join.end || edges.end !== "slide" };
	const slides = (holds.start ? 0 : 1) + (holds.end ? 0 : 1);
	if (!slides) return 1;
	const d = Math.min(LAYOUT.slide, (l.end - l.start) / slides);
	return ease(Math.max(0, Math.min(1, holds.start ? 1 : (t - l.start) / d, holds.end ? 1 : (l.end - t) / d)));
}

// How solid a layout with a fading end is at final-video second t, 0..1, over the whole screen: it fades in at its start and out at
// its end, but not at an edge another layout covers (layoutJoins), so the whole speaker never shows between two. A layout
// shorter than both fades fades over half its time each way. The others are always solid. Same as layout_filters.
export function layoutAlpha(l: VideoLayout, t: number, layouts: VideoLayout[] | undefined) {
	const edges = layoutEdges(l);
	if (edges.start !== "fade" && edges.end !== "fade") return 1;
	const join = layoutJoins(l, layouts);
	const d = Math.min(LAYOUT.fade, (l.end - l.start) / 2);
	return Math.max(0, Math.min(1, join.start || edges.start !== "fade" ? 1 : (t - l.start) / d, join.end || edges.end !== "fade" ? 1 : (l.end - t) / d));
}

// The white flash over the picture at final-video second t, 0..1: up to full at each edge of a Flash layout, from
// LAYOUT.flash before it to LAYOUT.flash after it. Same as layout_flashes in render.py, which lays one white flash over
// another: two at once add up the same way here (1 - what each lets through), not the stronger one (Codex review 14 Nov).
export function layoutFlash(layouts: VideoLayout[] | undefined, t: number) {
	let through = 1;
	for (const l of layouts ?? []) {
		const edges = layoutEdges(l);
		for (const [how, edge] of [[edges.start, l.start], [edges.end, l.end]] as const) {
			if (how === "flash") through *= 1 - Math.max(0, 1 - Math.abs(t - edge) / LAYOUT.flash);
		}
	}
	return 1 - through;
}

type Box = { x: number; y: number; w: number; h: number };

// On a W x H video, px: the speaker's part, the other part, and where the speaker's whole picture goes once split
// (its top left corner; it keeps its size). Same as layout_boxes in render.py.
export function layoutBoxes(l: VideoLayout, W: number, H: number): { me: Box; other: Box; picture: { x: number; y: number }; zoom: number; free: boolean } {
	const stack = l.kind === "stack";
	// Even px, so both parts are whole for the final video's colour samples (2 x 2 px each). js_round(...) * 2 in render.py.
	const mine = 2 * Math.round((l.split * (stack ? H : W)) / 2);
	const me: Box = stack ? { x: 0, y: l.meFirst ? 0 : H - mine, w: W, h: mine } : { x: l.meFirst ? 0 : W - mine, y: 0, w: mine, h: H };
	const other: Box = stack ? { x: 0, y: l.meFirst ? mine : 0, w: W, h: H - mine } : { x: l.meFirst ? mine : 0, y: 0, w: W - mine, h: H };
	// The picked point in the middle of the speaker's part, as far as the picture still covers all of it.
	const along = (middle: number, point: number, from: number, size: number, whole: number) => Math.min(from, Math.max(from + size - whole, middle - point));
	// meZoom set: you at that size, the point in the middle with nothing holding you to the part (the blurred copy fills what you don't cover).
	const free = l.meZoom !== undefined;
	const zoom = free ? (l.meZoom as number) : 1;
	const picture = free
		? { x: me.x + me.w / 2 - zoom * l.meX * W, y: me.y + me.h / 2 - zoom * l.meY * H }
		: { x: along(me.x + me.w / 2, l.meX * W, me.x, me.w, W), y: along(me.y + me.h / 2, l.meY * H, me.y, me.h, H) };
	return { me, other, picture, zoom, free };
}

// Where everything is at progress p (layoutProgress): the speaker's picture moved p of the way, the other part slid in
// from its own edge of the screen. Same as the overlay x / y expressions in layout_filters (render.py).
export function layoutPose(l: VideoLayout, p: number, W: number, H: number) {
	const { me, other, picture, zoom, free } = layoutBoxes(l, W, H);
	const away = 1 - p;
	const slid = l.kind === "stack" ? { x: other.x, y: other.y + (l.meFirst ? 1 : -1) * away * other.h } : { x: other.x + (l.meFirst ? 1 : -1) * away * other.w, y: other.y };
	// scale: you grow (or shrink) with the same eased amount, from the top left corner (layout_filters does it with perspective).
	return { me, other: { ...other, ...slid }, picture: { x: p * picture.x, y: p * picture.y }, scale: 1 + (zoom - 1) * p, free };
}

// Where the picture or clip goes inside its part (w x h px), from its width / height (ratio): left, top, width, height
// px from the part's corner. Same as the scale and crop in layout_filters (render.py).
export function layoutFilePlace(l: VideoLayout, w: number, h: number, ratio: number) {
	if (l.fileSize !== undefined) {
		// All of it at 1, the point in the middle, the layout's colour round it (layout_filters lays it on that colour).
		const size = Math.min(w / ratio, h) * Math.max(LAYOUT.fileSize.least, Math.min(l.fileSize, layoutFileMost(w, h, ratio)));
		const [fw, fh] = [size * ratio, size];
		return { x: w / 2 - (l.fileX ?? 0.5) * fw, y: h / 2 - (l.fileY ?? 0.5) * fh, w: fw, h: fh };
	}
	const size = Math.max(w / ratio, h) * (l.fileZoom ?? 1); // its height; its width is ratio times that
	const [fw, fh] = [size * ratio, size];
	const along = (part: number, whole: number, point: number) => Math.min(0, Math.max(part - whole, part / 2 - point * whole));
	return { x: along(w, fw, l.fileX ?? 0.5), y: along(h, fh, l.fileY ?? 0.5), w: fw, h: fh };
}

// The biggest fileSize drawn in a w x h part: the slider's top, or just filling the part when that is more. Same as the min / max
// in layout_filters (render.py).
export const layoutFileMost = (w: number, h: number, ratio: number) => Math.min(LAYOUT.fileSize.max, Math.max(LAYOUT.fileSize.slider, Math.max(w / ratio, h) / Math.min(w / ratio, h)));

// The window the picture or clip is looked through at final-video second t (zoom, pan, tilt), over its part.
// Same as layout_file_zoom in render.py.
export function layoutFileWindow(l: VideoLayout, t: number) {
	if (!l.file || !l.fileMotion) return bgWindow(undefined, undefined, undefined, t, l.start, l.end);
	return bgWindow(l.fileMotion, l.fileMotionZoom, l.fileMotionSpeed, t, l.start, l.end);
}

// Dropped on the video: a file from the computer, or a project file dragged from the Layout box (LAYOUT_DRAG).
export type LayoutDrop = { file?: File; item?: { file: string; media: "image" | "video" } };
export const LAYOUT_DRAG = "application/x-komoray-media";

export const layoutName = (l: VideoLayout) => l.name?.trim() || LAYOUT_KINDS.find((k) => k.id === l.kind)?.name || "Layout";

// ---- checking what the browser sends ----

const num = (v: unknown, lo: number, hi: number, fallback: number) => {
	const n = Number(v);
	return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : fallback;
};
const round = (n: number, by = 1000) => Math.round(n * by) / by;
const HEX = /^#[0-9a-f]{6}$/i;
const LAYOUT_FILE = /^(media|banner|insert)-[a-zA-Z0-9-]{1,40}\.(jpg|png|webp|gif|mp4|mov)$/;

export function readLayouts(value: unknown): VideoLayout[] | null {
	if (!Array.isArray(value)) return null;
	const layouts: VideoLayout[] = [];
	for (const l of value.slice(0, LAYOUT.maxItems) as Record<string, unknown>[]) {
		const start = Number(l?.start);
		const end = Number(l?.end);
		if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end <= start) continue;
		const file = typeof l.file === "string" && (LAYOUT_FILE.test(l.file) || MY_REF.test(l.file)) ? l.file : undefined; // or from My files (MY_REF)
		const clip = Boolean(file && /\.(mp4|mov)$/.test(file));
		layouts.push({
			id: String(l.id ?? "").replace(/[^a-zA-Z0-9-]/g, "").slice(0, 40) || crypto.randomUUID(),
			start: round(start, 100),
			end: round(end, 100),
			kind: l.kind === "side" ? "side" : "stack",
			meFirst: l.meFirst !== false,
			split: round(num(l.split, LAYOUT.split.min, LAYOUT.split.max, LAYOUT.split.start)),
			// Past 0..1 only counts with meZoom; without it layoutBoxes holds the picture over the part anyway.
			meX: round(num(l.meX, LAYOUT.meRange.min, LAYOUT.meRange.max, LAYOUT.me.x)),
			meY: round(num(l.meY, LAYOUT.meRange.min, LAYOUT.meRange.max, LAYOUT.me.y)),
			...(l.meZoom !== undefined && { meZoom: round(num(l.meZoom, LAYOUT.meZoom.min, LAYOUT.meZoom.max, LAYOUT.meZoom.start), 100) }),
			color: typeof l.color === "string" && HEX.test(l.color) ? l.color.toUpperCase() : "#000000",
			enter: LAYOUT_ENTERS.some((e) => e.id === l.enter) ? (l.enter as LayoutEnter) : "slide",
			...(l.inFade === true && l.enter !== "fade" && { inFade: true as const }),
			...(l.outFade === true && l.enter !== "fade" && { outFade: true as const }),
			...(file && { file, media: clip ? ("video" as const) : ("image" as const) }),
			...readClipSound(l, clip),
			// Kept without a file too: a new layout carries it (NEW_LAYOUT) until a picture is dropped on it.
			...(typeof l.fileSize === "number" && Number.isFinite(l.fileSize) && { fileSize: round(num(l.fileSize, LAYOUT.fileSize.min, LAYOUT.fileSize.max, 1)) }),
			...(file && typeof l.fileSize !== "number" && Number(l.fileZoom) > LAYOUT.fileZoom.min && { fileZoom: round(num(l.fileZoom, LAYOUT.fileZoom.min, LAYOUT.fileZoom.max, 1), 100) }),
			...(file && l.fileX !== undefined && { fileX: round(num(l.fileX, 0, 1, 0.5)) }),
			...(file && l.fileY !== undefined && { fileY: round(num(l.fileY, 0, 1, 0.5)) }),
			...(file && Math.round(Number(l.fileRotate)) && { fileRotate: Math.round(num(l.fileRotate, -LAYOUT.fileRotate, LAYOUT.fileRotate, 0)) }),
			...(file && Number(l.fileBlur) > 0 && { fileBlur: Math.round(num(l.fileBlur, LAYOUT.fileBlur.min, LAYOUT.fileBlur.max, 0)) }),
			...(file && Number(l.fileDark) > 0 && { fileDark: round(num(l.fileDark, LAYOUT.fileDark.min, LAYOUT.fileDark.max, 0), 100) }),
			...(file && isBgMotion(l.fileMotion) && { fileMotion: l.fileMotion, fileMotionZoom: round(num(l.fileMotionZoom, LAYOUT.motionZoom.min, LAYOUT.motionZoom.max, LAYOUT.motionZoom.start), 100), ...(l.fileMotionSpeed !== undefined && { fileMotionSpeed: round(num(l.fileMotionSpeed, BG_MOTION.speed.min, BG_MOTION.speed.max, BG_MOTION.speed.start), 100) }) }),
			...readSubAt(l),
			...(typeof l.name === "string" && l.name.trim() && { name: l.name.replace(/[\n\r\t]/g, " ").trim().slice(0, 40) }),
		});
	}
	return layouts;
}
