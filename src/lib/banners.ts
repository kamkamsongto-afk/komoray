// Banners: a price tag, a call to action or "follow me", shown for a few seconds of the final video
// in the brand colour. Saved in edit.json as "banners"; drawn by PlayerFrame in the preview and by
// banner_events (words) and banner_file_filters (an uploaded picture or clip) in modal_app/render.py
// for the final video (same sizes, places and fades).
import type { OwnFont } from "./font-info";
import { projectFileSrc } from "./media-library";
import { type FontId, type Format, readFont, readSubAt, type SubtitlePlace } from "./subtitle-style";
import { readClipSound } from "./clip-sound";
import { type Fades, fadesOn, readFades } from "./fades";
import { MY_REF } from "./my-files";
import { SLANT_FONT } from "./slant";

// file: the customer's own finished banner, a picture or clip uploaded next to the video (12 Nov).
export type BannerKind = "price" | "cta" | "follow" | "file";
export type BannerPlace = "top" | "middle" | "bottom";
// start / end: seconds of the final video. sub: the small second line (price tag only).
// x / y: where its middle is once dragged on the preview (share of the video's width / height);
// without them it sits in its place (top, middle, bottom). scale: its size, 1 = normal.
export type Banner = {
	id: string;
	kind: BannerKind;
	text: string;
	sub: string;
	start: number;
	end: number;
	place: BannerPlace;
	x?: number;
	y?: number;
	scale?: number;
	color?: string; // its background; without it, the brand colour
	ink?: string; // its letters; without it, dark or white to suit the background
	radius?: number; // how round its corners are, px at normal size
	opacity?: number; // how solid its background is, 0.05..1
	anim?: BannerAnim;
	// Added 12 Nov, read with ??. font: without it, the subtitles' font. lineGap: extra px between its rows
	// (text lines and the small line), at normal size. text can have up to BANNER.maxLines lines.
	font?: FontId | "own";
	ownFont?: OwnFont; // font "own": the account's uploaded font when it was picked (its name and height)
	lineGap?: number;
	noBox?: boolean; // letters only, no background (coach, 11 Nov). Added 11 Nov
	align?: "left" | "right"; // its rows inside the box; left out: centred (coach 15 Nov). Same in banner_events
	name?: string; // what it is called here and on the timeline; without it, its words (coach 23 Nov). Added 23 Nov
	rotate?: number; // degrees, clockwise, -180..180, any kind (coach 23 Nov). Same in banner_events (rz) and banner_file_filters (rotate)
	padding?: number; // space between its box and its letters, px at normal size; without it BANNER.padding (coach 23 Nov)
	templateId?: string; // the My banners entry it came from or was saved as, for "Update My banner" (coach 23 Nov)
	stroke?: number; // a line round its letters, px at normal size (coach 23 Nov); strokeColor: its colour, without it black. Same in banner_events
	strokeColor?: string;
	slant?: string; // words of its lines drawn in a slanted serif (lib/slant.ts; coach 3 Dec). Same in banner_events
	// kind "file": banner-<id>.<ext> next to the video. text is then only its name (the Timeline shows it).
	// Always placed by x / y; scale 1 = BANNER_FILE.width of the video's width.
	file?: string;
	media?: "image" | "video";
	volume?: number; // media "video": how loud its own sound is, none = silent (lib/clip-sound.ts). Added 12 Nov
	muted?: boolean; // media "video": Mute ticked (keeps volume for when it is untied)
	clipFrom?: number; // media "video": the second of the clip it plays from (Trim, lib/clip-sound.ts). Added 19 Nov
} & Fades & SubtitlePlace; // Fade in / Fade out switches (lib/fades.ts). Added 20 Nov

// How a banner arrives. Same keyframes as BANNER_ANIMS in render.py, which writes them as ASS tags.
export type BannerAnim = "fade" | "pop" | "bounce" | "slideUp" | "slideSide" | "pulse" | "rollUp" | "unroll";
// roll: it travels up the whole screen for as long as it shows, as a film's closing titles (bannerRoll; coach 24 Nov).
// unroll: its box and words come out from the left edge, as a scroll opens, behind a small roll at the cut (bannerReveal; coach 3 Dec).
export const BANNER_ANIMS: Record<BannerAnim, { name: string; keys?: [number, number][]; fadeIn: boolean; slide?: [number, number]; roll?: true; unroll?: true }> = {
	fade: { name: "Fade in", fadeIn: true },
	pop: { name: "Pop", fadeIn: false, keys: [[0, 60], [140, 112], [260, 100]] },
	bounce: { name: "Bounce", fadeIn: false, keys: [[0, 30], [180, 118], [300, 92], [420, 104], [520, 100]] },
	slideUp: { name: "Slide up", fadeIn: true, slide: [0, 160] },
	slideSide: { name: "Slide in from the side", fadeIn: true, slide: [-300, 0] },
	pulse: { name: "Pulse", fadeIn: true },
	rollUp: { name: "Roll up", fadeIn: false, roll: true }, // words only: an uploaded banner is not offered it
	unroll: { name: "Unroll", fadeIn: false, unroll: true }, // words only too; not turned (rotate does not apply)
};
// Unroll: seconds it takes (shorter if the banner is), and px past the box that the cut starts and ends at (more with a line round the letters). Same as UNROLL in render.py.
export const UNROLL = { seconds: 0.7, margin: 16 };
// How far Unroll has the banner opened at final-video second t, 0..1, evenly. The roll's width and height are those of Topics' Unroll (a share of the box's height).
export const bannerReveal = (b: Pick<Banner, "start" | "end">, t: number) => Math.min(1, Math.max(0, (t - b.start) / Math.min(UNROLL.seconds, b.end - b.start)));
const SLIDE_MS = 320;
const PULSE_MS = 450; // up to 108% and back, again and again
const scaleOn = (keys: [number, number][], ms: number) => {
	if (ms <= keys[0][0]) return keys[0][1];
	for (let i = 1; i < keys.length; i++) if (ms < keys[i][0]) return keys[i - 1][1] + ((keys[i][1] - keys[i - 1][1]) * (ms - keys[i - 1][0])) / (keys[i][0] - keys[i - 1][0]);
	return keys[keys.length - 1][1];
};

// Where the animation has a banner at final-video second t: how visible, how big (1 = its size), how far off (px).
export function bannerMotion(b: Banner, t: number) {
	if (t < b.start || t >= b.end) return { opacity: 0, scale: 1, x: 0, y: 0 };
	const anim = BANNER_ANIMS[b.anim ?? "fade"];
	if (anim.roll) return { opacity: 1, scale: 1, x: 0, y: 0 }; // it comes and goes past the screen's edges: no fades
	const ms = (t - b.start) * 1000;
	const on = fadesOn(b);
	const fadeIn = anim.fadeIn && on.in ? (t - b.start) / BANNER.fade : 1;
	const left = Math.max(0, 1 - ms / SLIDE_MS);
	const swing = (ms % PULSE_MS) / (PULSE_MS / 2);
	return {
		opacity: Math.min(1, fadeIn, on.out ? (b.end - t) / BANNER.fade : 1),
		scale: anim.keys ? scaleOn(anim.keys, ms) / 100 : b.anim === "pulse" ? 1 + 0.08 * (swing <= 1 ? swing : 2 - swing) : 1,
		x: (anim.slide?.[0] ?? 0) * left,
		y: (anim.slide?.[1] ?? 0) * left,
	};
}

// How far a rolling banner is from where it would rest, px down, at final-video second t: from wholly below a screen
// `height` tall (its top at the bottom edge) to wholly above it (its bottom at the top edge), at one speed over all the
// time it shows. restTop, tall: its resting box's top and height. Same as the \move in banner_events (render.py).
export function bannerRoll(b: Pick<Banner, "start" | "end">, t: number, height: number, restTop: number, tall: number) {
	const p = Math.min(1, Math.max(0, (t - b.start) / (b.end - b.start)));
	return height + (-tall - height) * p - restTop;
}
// A word banner's box height at `size` (its Size times bannerFit), px: rows, the gaps between them and the padding;
// never shorter than its tallest row. Same as `tall` in banner_events.
export function bannerTall(b: Pick<Banner, "text" | "sub" | "lineGap" | "padding">, size: number) {
	const rows = bannerRows(b);
	if (!rows.length) return 0;
	const gap = Math.min(BANNER_LINE_GAP.max, Math.max(BANNER_LINE_GAP.min, b.lineGap ?? 0));
	const inside = Math.max(rows.reduce((sum, row) => sum + row.size, 0) + gap * (rows.length - 1), Math.max(...rows.map((row) => row.size)));
	return (inside + bannerPad(b)) * size;
}

export const BANNER_KINDS: Record<BannerKind, { name: string; text: string; sub: string }> = {
	price: { name: "Price", text: "$29", sub: "Today only" },
	cta: { name: "Text", text: "Your text", sub: "" }, // was Call to action: any words (coach 23 Nov)
	follow: { name: "Follow", text: "Follow for more", sub: "" },
	file: { name: "Upload", text: "My banner", sub: "" },
};

// Sizes in px of the final video; where each place starts, as a share of its height, for each video
// shape, clear of the subtitles' usual place (bottom is under the subtitles on
// 9:16, over them on the wider shapes). Same as BANNER and BANNER_TOP in render.py.
export const BANNER = { size: 72, subSize: 44, padding: 28, fade: 0.25, seconds: 3, maxText: 40, maxLines: 20, maxBanners: 20 }; // 20 lines (coach 23 Nov: a title that rolls up, a list)
export const BANNER_ROTATE = { min: -180, max: 180 };
export const BANNER_PADDING = { min: 0, max: 60 };
export const bannerPad = (b: Pick<Banner, "padding">) => b.padding ?? BANNER.padding;
export const BANNER_STROKE = { min: 0, max: 20 }; // px of a line round the letters, at normal size
export const BANNER_FIT = 0.9; // a banner taller than this share of the video is made smaller to fit, same as BANNER_FIT in render.py
export const BANNER_LINE_GAP = { min: -60, max: 80 }; // -60: rows can touch (coach, 11 Nov)
// An uploaded banner: how wide it is at size 100%, share of the video's width; where it starts; biggest files.
// Same as BANNER_FILE in render.py.
export const BANNER_FILE = { width: 0.5, x: 0.5, y: 0.3, maxBytes: { image: 10_000_000, video: 150_000_000 } };
export const BANNER_FILE_NAME = /^(banner|media)-[a-zA-Z0-9-]{1,40}\.(jpg|png|webp|gif|mp4)$/; // clips: MP4 only for now (Yoshi, 12 Nov)
// A file a banner can keep. Its picker offers no other: readBanners would drop the whole banner on save (review 26 Nov).
export const canBeBanner = (file: string) => BANNER_FILE_NAME.test(file) || MY_REF.test(file);

// Where the preview gets an uploaded banner: the file just picked on this page (no waiting for it to come back),
// else through /api/library for the video this page edits (projectFileSrc). "" off that page.
const pickedFiles = new Map<string, string>();
export const keepBannerFile = (file: string, url: string) => pickedFiles.set(file, url);
export function bannerFileSrc(file: string) {
	return pickedFiles.get(file) ?? projectFileSrc(file);
}
export const BANNER_SCALE = { min: 0.5, max: 5 }; // up to 500% (coach, 11 Nov)
export const BANNER_RADIUS = { min: 0, max: 60 };
export const BANNER_OPACITY = { min: 0.05, max: 1 };
export const BANNER_TOP: Record<Format, Record<BannerPlace, number>> = {
	"9:16": { top: 0.135, middle: 0.448, bottom: 0.78 },
	"1:1": { top: 0.08, middle: 0.35, bottom: 0.55 },
	"16:9": { top: 0.08, middle: 0.35, bottom: 0.62 },
};

// Emoji can't be drawn in the final video (its fonts have none), so they are left out everywhere.
// lines: how many lines it may keep (the main text: up to BANNER.maxLines, each up to maxText letters).
export const cleanBannerText = (text: string, lines = 1) =>
	text
		.replace(/\p{Extended_Pictographic}|‍|️/gu, "")
		.replace(/[\\{}\r]/g, "")
		.split("\n")
		.map((line) => line.trim())
		.filter(Boolean)
		.slice(0, lines)
		.map((line) => line.slice(0, BANNER.maxText).trim())
		.join(lines > 1 ? "\n" : " ")
		.slice(0, lines > 1 ? undefined : BANNER.maxText)
		.trim();
// The rows a word banner draws, all on one box: its lines, then the small line. size: px at normal size.
// Same rows as banner_events in render.py. Rows are row size tall, lineGap apart, inside the box's padding; the box is
// never shorter than its tallest row (PlayerFrame, banner_events).
// How much smaller its words are drawn so all of them fit on the screen: 20 lines at the normal size would be taller than a wide video
// (coach 23 Nov: made smaller by itself, and the creator may still make it any size with Size). 1 = no change. The box's height
// at normal size: its rows, the lines' gaps and the padding. Same as banner_fit in render.py.
export function bannerFit(b: Pick<Banner, "text" | "sub" | "lineGap" | "kind" | "padding">, videoHeight: number) {
	if (b.kind === "file") return 1;
	const rows = bannerRows(b);
	if (!rows.length) return 1;
	const gap = Math.min(BANNER_LINE_GAP.max, Math.max(BANNER_LINE_GAP.min, b.lineGap ?? 0));
	const inside = Math.max(rows.reduce((sum, row) => sum + row.size, 0) + gap * (rows.length - 1), Math.max(...rows.map((row) => row.size)));
	const tall = inside + bannerPad(b); // padding is half above and half below, so one full padding in all
	return Math.min(1, (videoHeight * BANNER_FIT) / tall);
}
export const bannerRows = (b: Pick<Banner, "text" | "sub">) => [
	...cleanBannerText(b.text, BANNER.maxLines).split("\n").filter(Boolean).map((text) => ({ text, size: BANNER.size })),
	...(cleanBannerText(b.sub) ? [{ text: cleanBannerText(b.sub), size: BANNER.subSize }] : []),
];

// A line round the letters with round corners, as the final video's outline has (ASS joins the outline round; -webkit-text-stroke
// would be mitred, sharp and spiky: coach 24 Nov). Drawn as the letters copied all round at the stroke's width, in a few rings so
// thin strokes of the letters are filled too. width: px of the video.
export function bannerStrokeShadow(width: number, color: string) {
	if (width <= 0) return undefined;
	const rings = Math.min(6, Math.max(1, Math.ceil(width / 6)));
	const shadows: string[] = [];
	for (let k = 1; k <= rings; k++) {
		const r = (width * k) / rings;
		const n = Math.max(12, Math.min(36, Math.ceil(r * 2.4)));
		for (let i = 0; i < n; i++) {
			const a = (2 * Math.PI * i) / n;
			shadows.push(`${(r * Math.cos(a)).toFixed(2)}px ${(r * Math.sin(a)).toFixed(2)}px 0 ${color}`);
		}
	}
	return shadows.join(",");
}

// Dark letters on a light brand colour, white letters on a dark one.
export function bannerInk(color: string) {
	const n = parseInt(color.slice(1), 16);
	const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
	return 0.299 * r + 0.587 * g + 0.114 * b > 160 ? "#111111" : "#FFFFFF";
}

const HEX = /^#[0-9a-f]{6}$/i;
const round = (n: number) => Math.round(n * 100) / 100;
const share = (n: unknown) => (typeof n === "number" && Number.isFinite(n) ? Math.round(Math.min(1, Math.max(0, n)) * 1000) / 1000 : null);
function readSpot(x: unknown, y: unknown) {
	const [sx, sy] = [share(x), share(y)];
	return sx === null || sy === null ? {} : { x: sx, y: sy };
}
function readScale(scale: unknown) {
	if (typeof scale !== "number" || !Number.isFinite(scale) || scale === 1) return {};
	return { scale: round(Math.min(BANNER_SCALE.max, Math.max(BANNER_SCALE.min, scale))) };
}

// Banners sent by the browser, checked. Null if it isn't a list.
export function readBanners(value: unknown): Banner[] | null {
	if (!Array.isArray(value)) return null;
	const out: Banner[] = [];
	for (const raw of value.slice(0, BANNER.maxBanners) as Partial<Record<keyof Banner, unknown>>[]) {
		const kind = raw?.kind;
		if (kind !== "price" && kind !== "cta" && kind !== "follow" && kind !== "file") continue;
		const start = Number(raw.start);
		const end = Number(raw.end);
		if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end <= start) continue;
		// Its own file next to the video, or one from My files by reference (MY_REF, coach 21 Nov).
		const file = kind === "file" && typeof raw.file === "string" && canBeBanner(raw.file) ? raw.file : undefined;
		if (kind === "file" && !file) continue;
		const text = cleanBannerText(String(raw.text ?? ""), file ? 1 : BANNER.maxLines) || (file ? BANNER_KINDS.file.text : "");
		if (!text) continue;
		// No font sent = the subtitles' font. readFont turns one it can't use into Kanit.
		const font = !file && raw.font !== undefined ? readFont(raw.font, raw.ownFont) : null;
		const gap = Number(raw.lineGap);
		out.push({
			id: String(raw.id ?? "").slice(0, 40) || crypto.randomUUID(),
			kind,
			text,
			sub: kind === "price" ? cleanBannerText(String(raw.sub ?? "")) : "",
			start: round(start),
			end: round(end),
			place: raw.place === "middle" || raw.place === "bottom" ? raw.place : "top",
			...readSpot(raw.x, raw.y),
			...readScale(raw.scale),
			...(typeof raw.color === "string" && HEX.test(raw.color) && { color: raw.color.toUpperCase() }),
			...(typeof raw.ink === "string" && HEX.test(raw.ink) && { ink: raw.ink.toUpperCase() }),
			...(typeof raw.radius === "number" && raw.radius > 0 && { radius: Math.round(Math.min(BANNER_RADIUS.max, raw.radius)) }),
			...(typeof raw.opacity === "number" && raw.opacity < 1 && { opacity: round(Math.max(BANNER_OPACITY.min, raw.opacity)) }),
			...(typeof raw.anim === "string" && raw.anim in BANNER_ANIMS && raw.anim !== "fade" && { anim: raw.anim as BannerAnim }),
			...(font && { font: font.font, ...(font.ownFont && { ownFont: font.ownFont }) }),
			...(!file && raw.noBox === true && { noBox: true }),
			...(typeof raw.rotate === "number" && Number.isFinite(raw.rotate) && Math.abs(raw.rotate) >= 0.1 && { rotate: Math.round(Math.min(BANNER_ROTATE.max, Math.max(BANNER_ROTATE.min, raw.rotate)) * 10) / 10 }),
			...(!file && typeof raw.padding === "number" && Number.isFinite(raw.padding) && raw.padding !== BANNER.padding && { padding: Math.round(Math.min(BANNER_PADDING.max, Math.max(BANNER_PADDING.min, raw.padding))) }),
			...(typeof raw.templateId === "string" && raw.templateId && { templateId: raw.templateId.replace(/[^a-zA-Z0-9-]/g, "").slice(0, 40) }),
			...(typeof raw.name === "string" && cleanBannerText(raw.name) && { name: cleanBannerText(raw.name).slice(0, 40) }),
			...(!file && typeof raw.stroke === "number" && raw.stroke > 0 && { stroke: Math.round(Math.min(BANNER_STROKE.max, raw.stroke) * 10) / 10 }),
			...(!file && typeof raw.strokeColor === "string" && HEX.test(raw.strokeColor) && { strokeColor: raw.strokeColor.toUpperCase() }),
			...(!file && typeof raw.slant === "string" && cleanBannerText(raw.slant).slice(0, SLANT_FONT.max).trim() && { slant: cleanBannerText(raw.slant).slice(0, SLANT_FONT.max).trim() }),
			...(!file && (raw.align === "left" || raw.align === "right") && { align: raw.align }),
			...(!file && Number.isFinite(gap) && gap !== 0 && { lineGap: Math.round(Math.min(BANNER_LINE_GAP.max, Math.max(BANNER_LINE_GAP.min, gap))) }),
			// An uploaded banner always sits where it was put (at first: the middle, near the top).
			...(file && { file, media: /\.(mp4|mov)$/.test(file) ? ("video" as const) : ("image" as const), x: share(raw.x) ?? BANNER_FILE.x, y: share(raw.y) ?? BANNER_FILE.y }),
			...readClipSound(raw, Boolean(file && /\.(mp4|mov)$/.test(file))), // .mov: a My files clip (MY_REF)
			...readFades(raw),
			...readSubAt(raw),
		});
	}
	return out;
}
