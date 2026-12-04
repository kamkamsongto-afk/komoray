// Cutout layers: big text behind the speaker, and a picture or clip shown behind a smaller speaker.
// Saved in edit.json as "cutout": { texts, inserts }. Drawn by PlayerFrame in the preview and by
// behind_events / behind_motion / insert filters in modal_app/render.py for the final video: the motion
// is worked out frame by frame with the same formulas on both sides (behindMotion = behind_motion).
// The speaker is cut out by modal_app/cutout.py only for the windows these layers cover (cutoutWindows).
import type { OwnFont } from "./font-info";
import { type FontId, readFont, readSubAt, type SubtitlePlace } from "./subtitle-style";
import { BG_MOTION, BG_MOTIONS, type BgMotion, bgWindow, isBgMotion } from "./bg-motion";
import { FPS, type Segment } from "./timeline";
import type { Window } from "./cutout";
import { readClipSound } from "./clip-sound";
import { type Fades, fadeLevel, fadesOn, readFades } from "./fades";
import { MY_REF } from "./my-files";

// How a text arrives. run*: slides across the screen all the time it shows (a news ticker).
export type BehindFx = "fade" | "burst" | "drop" | "pulse" | "slide" | "unroll" | "runLeft" | "runRight";
export const BEHIND_FX: Record<BehindFx, string> = {
	fade: "Fade in",
	burst: "Burst from behind",
	drop: "Drop and slam",
	pulse: "Heartbeat",
	slide: "Slide in",
	unroll: "Unroll",
	runLeft: "Run right to left",
	runRight: "Run left to right",
};
export type BehindSpeed = "slow" | "normal" | "fast";
export type PicMotion = "still" | BgMotion;
export const PIC_MOTION: [PicMotion, string][] = BG_MOTIONS; // zoom, pan and tilt: lib/bg-motion.ts
// Running text: px per second. The other kinds: how long their arrival takes, 1 = normal.
export const RUN_SPEED: Record<BehindSpeed, number> = { slow: 150, normal: 300, fast: 600 };
export const ARRIVE_TIME: Record<BehindSpeed, number> = { slow: 1.6, normal: 1, fast: 0.6 };

// start / end: seconds of the final video. size: px on the 1080-wide video. y: where its middle is, share of the height.
export type BehindText = {
	id: string;
	text: string;
	start: number;
	end: number;
	font: FontId | "own"; // "own": the account's uploaded font (ownFont), as a banner's. Added 25 Nov
	ownFont?: OwnFont;
	size: number;
	color: string;
	stroke: number; // outline width, px
	strokeColor: string;
	fx: BehindFx;
	speed: BehindSpeed;
	y: number;
	x?: number; // where its middle is, share of the width. Added 30 Nov; none = the middle. Running text goes right across
	lineGap?: number; // extra px between lines, on the 1080-wide video. Older videos have none = 0
	// Added 12 Nov (coach: Darken / Blur background). While the text shows, everything but the speaker gets darker (dim:
	// black laid over it at that opacity) and blurrier (blur: px on the 1080-wide video), fading in and out over BEHIND.fade.
	// None = as before. Same as the backdrop in cutout_filters (render.py).
	dim?: number;
	blur?: number;
	// Added 29 Nov (coach: "you can always be made smaller"): while the text shows, a smaller speaker over the video
	// itself (usually blurred or darkened), as with a picture (Insert). None of the three = as filmed.
	speakerScale?: number;
	speakerX?: number;
	speakerLift?: number;
	soft?: number;
	// Added 30 Nov (coach: see-through words in front of the speaker): the same words drawn once more over the speaker,
	// lightly, so they can still be read where the speaker covers them. None = behind only, as before. See frontLook.
	front?: BehindFront;
	frontStrength?: number; // how solid that second drawing is, 0..1
	frontLine?: number; // outline only: how wide its line round each letter is, px on the 1080-wide video
	// Added 30 Nov (coach: as a banner's): its rows start, or end, where the widest row does. The block as a whole stays
	// in the middle of the screen. None = each row centred, as before. Running text is one row. See rowShifts.
	align?: "left" | "right";
	// Added 3 Dec (coach: Letters card): a bar behind the words, one for all the rows (like a banner's box), with its own colour and
	// how solid it is (barOpacity), and how solid the letters are on their own (textOpacity), so the bar can be faint and the words
	// clear or the other way round. None = the words alone, as before. Running text has no bar (it crosses the whole screen).
	bar?: true;
	barColor?: string;
	barOpacity?: number;
	barRound?: number; // how round the bar's corners are, as a share of the letters' size (0 = square; past half the bar's height it is a pill)
	textOpacity?: number;
} & Fades & SubtitlePlace; // Fade in / Fade out switches (lib/fades.ts). Added 20 Nov

// ghost: the letters, see-through. outline: only a line round each letter. Neither has the text's shadow or stroke.
// Over the background a ghost lies on its own letters and changes nothing; a line makes them look a little bolder.
export type BehindFront = "ghost" | "outline";
export const FRONT = { strength: { min: 0.1, max: 0.9, ghost: 0.35, outline: 0.75 }, line: { min: 1, max: 16, start: 4 } };
// What the second drawing looks like, or null for none. Same as front_look in render.py.
export function frontLook(t: Pick<BehindText, "front" | "frontStrength" | "frontLine">) {
	if (t.front !== "ghost" && t.front !== "outline") return null;
	return { kind: t.front, strength: t.frontStrength ?? FRONT.strength[t.front], line: t.front === "outline" ? (t.frontLine ?? FRONT.line.start) : 0 };
}

export const BACKDROP = { dim: { max: 0.8 }, blur: { max: 40 }, darken: { dim: 0.55 }, blurry: { blur: 14, dim: 0.15 } };

// How far a text's (or a see-through picture's) backdrop shows at final-video second t: 0..1, fading with BEHIND.fade.
export function backdropShown(t: { start: number; end: number; dim?: number; blur?: number } & Fades, at: number) {
	if ((!t.dim && !t.blur) || at < t.start || at >= t.end) return 0;
	return fadeLevel(t, at, BEHIND.fade);
}

// A picture or clip (uploaded next to the video as insert-<id>.<ext>) filling the screen behind the speaker,
// who becomes smaller (speakerScale, middle at speakerX, feet on the bottom edge) or hidden.
export type Insert = {
	id: string;
	kind: "image" | "video";
	file: string; // its name in R2, next to the video
	start: number;
	end: number;
	speakerScale: number;
	speakerX: number;
	hidden: boolean;
	soft?: number; // the speaker's edges melt away at the sides and the bottom over this share, 0 = a sharp cut (INSERT.soft)
	name?: string; // what the Timeline calls it. Starts as the uploaded file's name; older videos have none (insertName)
	// Added 10 Nov, so videos saved before may not have them: read with ?? (picMoved, picturePlace, speakerTransform).
	speakerLift?: number; // how far the speaker's bottom edge is raised, share of the height
	dim?: number; // a see-through picture: the video under it darkened and blurred, as a text's (added 29 Nov)
	blur?: number;
	picScale?: number; // 1 = just fills the screen; with picFit, 1 = all of it just fits the screen
	// Size counted from all of it (coach 4 Dec): picScale 1 shows all of it on black. Set on every picture or clip added from
	// 4 Dec; left out (saved before, or Fill): picScale counts from filling the screen, as it always did.
	picFit?: true;
	picX?: number; // the picture's middle, away from the screen's, share of the width
	picY?: number; // same, share of the height
	picRotate?: number; // degrees, clockwise
	// Added 11 Nov, read with ??. seeThrough: the picture has clear parts, so the normal video shows through them. Only the
	// real speaker can be there (nothing else was filmed), so the speaker stays where they are, in front of it or (hidden) behind it.
	seeThrough?: boolean;
	picMotion?: PicMotion; // pictures only: zooms, pans or tilts slowly while it shows (lib/bg-motion.ts)
	picZoom?: number; // Amount: how much bigger it gets (a pan or tilt is blown up by it). Older videos have none = INSERT.zoom.start
	picSpeed?: number; // Speed (BG_MOTION.speed): 1 = takes all the time it shows. Added 23 Nov, none = 1
	volume?: number; // clips only: how loud its own sound is, none = silent (lib/clip-sound.ts). Added 12 Nov
	muted?: boolean; // clips only: Mute ticked (keeps volume for when it is untied)
	clipFrom?: number; // clips only: the second of the clip it plays from (Trim, lib/clip-sound.ts). Added 19 Nov
} & Fades & SubtitlePlace; // Fade in / Fade out switches (lib/fades.ts): the picture and the smaller speaker together. Added 20 Nov

export type CutoutLayers = { texts: BehindText[]; inserts: Insert[] };
export const NO_LAYERS: CutoutLayers = { texts: [], inserts: [] };

// The bar's room round the words, as shares of the letters' size, and its corners. Same as BEHIND_BAR in render.py.
export const BEHIND_BAR = { padX: 0.4, padY: 0.06, round: { min: 0, max: 0.6, start: 0.22 }, color: "#000000", opacity: { min: 0.05, max: 1, start: 0.75 }, text: { min: 0.05, max: 1 } };
export const BEHIND = { size: { min: 80, max: 1600, start: 420 }, stroke: { max: 24 }, maxText: 200, maxLines: 5, lineGap: { min: -200, max: 160 }, maxName: 40, maxItems: 10, seconds: 3, fade: 0.25, y: 0.13 };
// edgeFade: how much a smaller speaker's edges melt away when the customer hasn't chosen (Soft edges, Insert.soft).
// 0 since 10 Nov: Yoshi saw the fade eat the shoulders (VID20261028143211 at 0:23) and wants a sharp cut, with a
// slider for anyone who likes it soft. The price of 0: if the camera cut a shoulder off at the frame's side, it
// ends in a straight line (7 Nov test). Same as INSERT_EDGE_FADE in render.py.
export const INSERT = { scale: { min: 0.25, max: 1.5, start: 0.5 }, lift: { min: -0.5, max: 0.5 }, stand: { min: -0.5, max: 1.5 }, picture: { scale: { min: 0.25, max: 2.5 }, fit: { min: 0, slider: 2.2, max: 6, least: 0.01 }, move: 0.6, rotate: 180 }, fade: 0.25, edgeFade: 0, soft: { max: 0.3 }, zoom: BG_MOTION.amount, maxBytes: { image: 10_000_000, video: 150_000_000 } };
// Running text: the words, again and again, so the screen stays full for as long as it runs. Counted the
// same way here and in render.py (run_repeats), so both draw the same string.
export const RUN_GAP = "   •   ";

export function runRepeats(t: BehindText, width: number) {
	const reach = width + RUN_SPEED[t.speed] * (t.end - t.start);
	const each = 0.4 * t.size * Array.from(t.text + RUN_GAP).length; // a low guess of its width: never too few
	return Math.min(40, Math.ceil(reach / Math.max(1, each)) + 1);
}
// Running text is one long line, so the words' line breaks become spaces. Same in build_behind in render.py.
export const runText = (t: BehindText, width: number) => Array(runRepeats(t, width)).fill(t.text.replace(/\n/g, " ")).join(RUN_GAP);

const smooth = (p: number) => {
	const q = Math.min(1, Math.max(0, p));
	return q * q * (3 - 2 * q);
};
export const SLIDE = { time: 0.3 }; // Slide in: seconds (times the speed) to arrive. SLIDE in render.py
// Unroll (coach 3 Dec, from the Topics heading's tag; the roll of paper before it did not please): with a bar, the bar opens from
// its left edge in `open` seconds (times the speed, fast then slowing), and the words fade in over `fade` once it is half open;
// words alone open from their left edge in `alone`. margin: px the cut starts and ends outside the box (more with an outline);
// rise: without a bar, the room above and below the letters (a share of their size). Same as UNROLL_TEXT in render.py.
export const UNROLL_TEXT = { open: 0.3, fade: 0.15, alone: 0.5, margin: 16, rise: 0.35 };
export const BAR_LEAD = 0.2; // With a bar: seconds (times the speed) the bar arrives before the words, whatever the effect. BAR_LEAD in render.py
const easeOutCubic = (p: number) => 1 - (1 - Math.min(1, Math.max(0, p))) ** 3;
const easeOutBack = (p: number) => 1 + 2.9 * (p - 1) ** 3 + 1.9 * (p - 1) ** 2;

// Where a text is at final-video second t, on a width x height video. align: which point x is
// (its middle, or its left / right end for running text). ghosts: fading copies (Burst).
// reveal: how much of an Unroll text is open, 0..1, from its left edge (barReveal: its bar). bar*: the bar's own place and look, on a text's first pose (BehindText bar): it arrives a moment before the words (BAR_LEAD).
export type Pose = { opacity: number; x: number; y: number; sx: number; sy: number; align: "center" | "left" | "right"; barOpacity?: number; barX?: number; barY?: number; barSx?: number; barSy?: number; reveal?: number; barReveal?: number };
export function behindMotion(b: BehindText, t: number, width: number, height: number): Pose[] {
	if (t < b.start || t >= b.end) return [];
	const s = t - b.start;
	const out = fadesOn(b).out ? Math.min(1, (b.end - t) / BEHIND.fade) : 1;
	const poses = motionAt(b, s, out, width, height);
	if (b.bar !== true || b.fx === "runLeft" || b.fx === "runRight") return poses;
	if (b.fx === "unroll") {
		// The bar opens; the words, not cut, fade in once it is half open.
		const k = ARRIVE_TIME[b.speed];
		const { reveal, ...bar } = poses[0];
		const words = Math.min(1, Math.max(0, (s - (UNROLL_TEXT.open * k) / 2) / (UNROLL_TEXT.fade * k)));
		return [{ ...bar, opacity: bar.opacity * words, barOpacity: bar.opacity, barX: bar.x, barY: bar.y, barSx: bar.sx, barSy: bar.sy, barReveal: reveal }];
	}
	// The bar goes the way the effect says; the words do the same BAR_LEAD later (a beating bar: its beat, with the words fading in later).
	const later = motionAt(b, Math.max(0, s - BAR_LEAD * ARRIVE_TIME[b.speed]), out, width, height);
	const words = b.fx === "pulse" ? poses.map((p) => ({ ...p, opacity: later[0].opacity })) : later;
	const bar = poses[0];
	return words.map((p, i) => (i === 0 ? { ...p, barOpacity: bar.opacity, barX: bar.x, barY: bar.y, barSx: bar.sx, barSy: bar.sy, barReveal: bar.reveal } : p));
}
// One effect's poses s seconds after the text starts; out: how much of it is left before it fades out.
function motionAt(b: BehindText, s: number, out: number, width: number, height: number): Pose[] {
	const k = ARRIVE_TIME[b.speed];
	const on = fadesOn(b);
	// Fade in switched off: solid from its first frame, whatever the effect (the arrival's own fade is that fade).
	const arrive = (opacity: number) => (on.in ? opacity : 1);
	const y = b.y * height;
	const pose = (opacity: number, py = y, sx = 1, sy = sx, x = (b.x ?? 0.5) * width, align: Pose["align"] = "center"): Pose => ({ opacity: opacity * out, x, y: py, sx, sy, align });
	switch (b.fx) {
		case "fade": {
			if (!on.in) return [pose(1, y)];
			const p = smooth(s / (0.8 * k));
			return [pose(p, y + 40 * (1 - p))];
		}
		case "pulse": {
			const q = s % 0.9;
			const beat = 0.09 * Math.exp(-(((q - 0.05) / 0.05) ** 2)) + 0.05 * Math.exp(-(((q - 0.25) / 0.05) ** 2));
			return [pose(arrive(Math.min(1, s / 0.2)), y, 1 + beat)];
		}
		case "burst": {
			const span = 0.45 * k;
			const scale = 0.25 + 0.75 * easeOutBack(Math.min(s / span, 1));
			const py = y + 0.12 * height * (1 - smooth(s / (0.3 * k)));
			const poses = [pose(arrive(Math.min(1, s / 0.08)), py, scale)];
			const fade = Math.max(0, 1 - s / span);
			if (fade > 0) poses.push(pose(0.35 * fade, py, scale * (1 + 0.18 * (1 - fade))), pose(0.15 * fade, py, scale * (1 + 0.4 * (1 - fade))));
			return poses;
		}
		case "drop": {
			const fall = 0.32 * k;
			if (s < fall) return [pose(1, -b.size + (y + b.size) * (s / fall) ** 2)];
			const q = s - fall;
			const squash = Math.exp(-q / 0.07) * Math.cos(q * 45);
			return [pose(1, y + 20 * squash, 1 + 0.12 * squash, 1 - 0.18 * squash)];
		}
		case "slide": {
			// Slides in from the left fast, and stops. Same in render.py.
			const middle = (b.x ?? 0.5) * width;
			return [pose(1, y, 1, 1, middle - width * (1 - easeOutCubic(s / (SLIDE.time * k))))];
		}
		case "unroll": {
			// Opens from its left edge to its right, fast then slowing (its bar, or the words alone). Same in render.py.
			return [{ ...pose(1, y), reveal: easeOutCubic(s / ((b.bar === true ? UNROLL_TEXT.open : UNROLL_TEXT.alone) * k)) }];
		}
		case "runLeft":
			return [pose(arrive(Math.min(1, s / 0.3)), y, 1, 1, 0.1 * width - RUN_SPEED[b.speed] * s, "left")];
		case "runRight":
			return [pose(arrive(Math.min(1, s / 0.3)), y, 1, 1, 0.9 * width + RUN_SPEED[b.speed] * s, "right")];
	}
}

// How much of the inserted picture shows (it fades in and out), at final-video second t.
export function insertShown(i: Insert, t: number) {
	if (t < i.start || t >= i.end) return 0;
	return fadeLevel(i, t, INSERT.fade);
}

// Has the customer moved, turned or resized the picture? Then it sits on black, and is the whole picture, not
// the part that fills the screen. The same placement is in cutout_filters in render.py.
export const picMoved = (i: Insert) => Boolean(i.picFit) || (i.picScale ?? 1) !== 1 || (i.picX ?? 0) !== 0 || (i.picY ?? 0) !== 0 || (i.picRotate ?? 0) !== 0;
// In percent of the screen. ratio: the picture's width / height. frame: the screen's.
export function picturePlace(i: Insert, ratio: number, frame: number) {
	return {
		left: `${50 + (i.picX ?? 0) * 100}%`,
		top: `${50 + (i.picY ?? 0) * 100}%`,
		// picFit: all of it inside the screen (force_original_aspect_ratio=decrease in render.py), else filling it (increase).
		width: `${(i.picFit ? ratio < frame : ratio > frame) ? (ratio / frame) * 100 : 100}%`,
		height: `${(i.picFit ? ratio < frame : ratio > frame) ? 100 : (frame / ratio) * 100}%`,
		transform: `translate(-50%, -50%) rotate(${i.picRotate ?? 0}deg) scale(${i.picFit ? Math.max(INSERT.picture.fit.least, i.picScale ?? 1) : (i.picScale ?? 1)})`,
	};
}
// The window the picture is looked through at second t (zoom, pan, tilt), over the whole screen, on top of Size, Left / right and
// Rotate. Same as picture_zoom in render.py.
export function pictureWindow(i: Insert, t: number) {
	if (i.kind === "video" || !i.picMotion || i.picMotion === "still") return bgWindow(undefined, undefined, undefined, t, i.start, i.end);
	return bgWindow(i.picMotion, i.picZoom, i.picSpeed, t, i.start, i.end);
}
export const insertName = (i: Insert) => i.name || (i.kind === "video" ? "Clip" : "Picture");
export const cleanInsertName = (name: unknown) => String(name ?? "").replace(/[\n\r\t]/g, " ").trim().slice(0, BEHIND.maxName);
export const speakerTransform = (i: { speakerX: number; speakerLift?: number; speakerScale: number }, boxWidth: number) => `translate(${(i.speakerX - 0.5) * boxWidth}px, ${-(i.speakerLift ?? 0) * 100}%) scale(${i.speakerScale})`;

// Who places the speaker at final-video second t: the picture on top (the later in the list); with none showing, the last
// text that makes them smaller. Null: as filmed. shown: how far in it has faded. Same as speaker_places in render.py.
export function speakerLayer(layers: CutoutLayers, t: number) {
	const insert = layers.inserts.findLast((i) => insertShown(i, t) > 0);
	const text = insert ? undefined : layers.texts.findLast((x) => x.speakerScale !== undefined && fadeLevel(x, t, BEHIND.fade) > 0 && t >= x.start && t < x.end);
	const layer = insert ?? text;
	if (!layer) return null;
	return {
		insert,
		text,
		shown: insert ? insertShown(insert, t) : fadeLevel(text!, t, BEHIND.fade),
		hidden: insert?.hidden === true,
		speakerScale: layer.speakerScale ?? 1,
		speakerX: layer.speakerX ?? 0.5,
		speakerLift: layer.speakerLift ?? 0,
		soft: layer.soft ?? INSERT.edgeFade,
	};
}

// How much of the speaker's box is on the screen, 0..1, as speakerTransform places it: scale of the screen wide and
// tall, its middle at speakerX, its bottom edge raised by speakerLift.
export function speakerOnScreen(i: Pick<Insert, "speakerX" | "speakerLift" | "speakerScale">) {
	const s = i.speakerScale;
	const shown = (from: number) => Math.max(0, Math.min(1, from + s) - Math.max(0, from));
	return (shown(i.speakerX - s / 2) * shown(1 - (i.speakerLift ?? 0) - s)) / (s * s);
}
// Less than this on the screen: the preview says so and offers to bring them back. A speaker dragged right off could
// not be seen, nor grabbed again, and looked like a broken cutout (coach 28 Nov).
export const SPEAKER_LOST = 0.1;
// A drag on the video keeps this much of the box's width and of its height on the screen. (The sliders go as far as
// before.)
const KEPT_ON_SCREEN = 0.35;
// from: where this drag started. A speaker the sliders put further out than a drag may go is not pulled in by the first
// move; they just can't be dragged further out.
export function speakerDragged(speakerX: number, speakerLift: number, scale: number, from?: { speakerX: number; speakerLift: number }) {
	const within = (n: number, low: number, high: number, start?: number) =>
		Math.round(Math.min(Math.max(high, start ?? high), Math.max(Math.min(low, start ?? low), n)) * 1000) / 1000;
	const edge = scale * (0.5 - KEPT_ON_SCREEN);
	return {
		speakerX: within(speakerX, Math.max(INSERT.stand.min, -edge), Math.min(INSERT.stand.max, 1 + edge), from?.speakerX),
		speakerLift: within(speakerLift, Math.max(INSERT.lift.min, -scale * (1 - KEPT_ON_SCREEN)), Math.min(INSERT.lift.max, 1 - scale * KEPT_ON_SCREEN), from?.speakerLift),
	};
}

// The parts of the source video the speaker must be cut out for: every layer's time on the final video,
// back on the source, a little wider so a cut-in-between never shows the edge.
export function cutoutWindows(layers: CutoutLayers, segments: Segment[]): Window[] {
	const spans: Window[] = [];
	for (const item of [...layers.texts, ...layers.inserts]) {
		const a = item.start * FPS;
		const b = item.end * FPS;
		for (const seg of segments) {
			const from = Math.max(a, seg.from);
			const to = Math.min(b, seg.from + seg.frames);
			if (to > from) spans.push([(seg.trim + from - seg.from) / FPS - 0.1, (seg.trim + to - seg.from) / FPS + 0.1]);
		}
	}
	return spans;
}

// Every part of the source video that stays in the final video: Cut me out covers all of it, so a text or
// picture can then go anywhere without cutting out again. Gaps under a second are bridged: it costs almost
// nothing and a short part on its own would be too short to ask for.
export function keptWindows(segments: Segment[]): Window[] {
	const parts: Window[] = [];
	for (const seg of segments) {
		const start = Math.max(0, seg.trim / FPS - 0.1);
		const end = (seg.trim + seg.frames) / FPS + 0.1;
		const last = parts.at(-1);
		if (last && start - last[1] < 1) last[1] = Math.max(last[1], end);
		else parts.push([start, end]);
	}
	return parts.map(([a, b]): Window => [a, Math.max(b, a + 0.5)]);
}

// Are these windows (what the layers need) all inside the ones already cut out?
export const covered = (need: Window[], done: Window[]) => need.every(([a, b]) => done.some(([c, d]) => c <= a + 0.15 && d >= b - 0.15));

// ---- checking what the browser sends ----

const HEX = /^#[0-9a-f]{6}$/i;
const num = (v: unknown, lo: number, hi: number, fallback: number) => {
	const n = Number(v);
	return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : fallback;
};
const round = (n: number, by = 100) => Math.round(n * by) / by;
export const cleanBehindText = (text: string) =>
	text
		.replace(/\p{Extended_Pictographic}|‍|️/gu, "")
		.replace(/[\\{}\r]/g, "")
		.split("\n")
		.map((line) => line.trim())
		.filter(Boolean)
		.slice(0, BEHIND.maxLines)
		.join("\n")
		.slice(0, BEHIND.maxText)
		.trim();
const id = (v: unknown) => String(v ?? "").replace(/[^a-zA-Z0-9-]/g, "").slice(0, 40) || crypto.randomUUID();
const INSERT_FILE = /^(insert|media)-[a-zA-Z0-9-]{1,40}\.(jpg|png|webp|gif|mp4|mov)$/;
// A file Pic & Clip can keep. Its picker offers no other: readCutout would drop the whole item on save (review 26 Nov).
export const canBeInsert = (file: string) => INSERT_FILE.test(file) || MY_REF.test(file);

// A text's smaller speaker, checked: kept only when it really moves them.
function readSpeaker(t: Record<string, unknown>) {
	if (t.speakerScale === undefined) return {};
	const speakerScale = round(num(t.speakerScale, INSERT.scale.min, INSERT.scale.max, 1));
	const speakerX = round(num(t.speakerX, INSERT.stand.min, INSERT.stand.max, 0.5), 1000);
	const speakerLift = round(num(t.speakerLift, INSERT.lift.min, INSERT.lift.max, 0), 1000);
	if (speakerScale === 1 && speakerX === 0.5 && speakerLift === 0) return {};
	return { speakerScale, speakerX, speakerLift, soft: round(num(t.soft, 0, INSERT.soft.max, INSERT.edgeFade)) };
}

// How far each row's middle is from the block's, px: 0 when centred; left / right, every row starts / ends where the
// widest does, as the preview's text-align puts them. Same as row_shifts in render.py.
export function rowShifts(align: BehindText["align"], widths: number[]) {
	const widest = Math.max(0, ...widths);
	const side = align === "left" ? -1 : align === "right" ? 1 : 0;
	return widths.map((w) => (side * (widest - w)) / 2);
}

// Saved only while switched on, so a video without it stays exactly as before.
function readFront(t: Record<string, unknown>) {
	const front = t.front;
	if (front !== "ghost" && front !== "outline") return {};
	const frontStrength = round(num(t.frontStrength, FRONT.strength.min, FRONT.strength.max, FRONT.strength[front]), 100);
	return { front: front as BehindFront, frontStrength, ...(front === "outline" && { frontLine: Math.round(num(t.frontLine, FRONT.line.min, FRONT.line.max, FRONT.line.start)) }) };
}

export function readCutout(value: unknown): CutoutLayers | null {
	if (!value || typeof value !== "object") return null;
	const raw = value as { texts?: unknown; inserts?: unknown };
	const texts: BehindText[] = [];
	for (const t of (Array.isArray(raw.texts) ? raw.texts : []).slice(0, BEHIND.maxItems) as Record<string, unknown>[]) {
		const start = Number(t?.start);
		const end = Number(t?.end);
		const text = cleanBehindText(String(t?.text ?? ""));
		// No words: only a Topics list's Make room (coach 2 Dec), which makes the speaker smaller while the list shows.
		if ((!text && t?.speakerScale === undefined) || !Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end <= start) continue;
		texts.push({
			id: id(t.id),
			text,
			start: round(start),
			end: round(end),
			...readFont(t.font, t.ownFont),
			size: Math.round(num(t.size, BEHIND.size.min, BEHIND.size.max, BEHIND.size.start)),
			color: typeof t.color === "string" && HEX.test(t.color) ? t.color.toUpperCase() : "#FFFFFF",
			stroke: Math.round(num(t.stroke, 0, BEHIND.stroke.max, 8)),
			strokeColor: typeof t.strokeColor === "string" && HEX.test(t.strokeColor) ? t.strokeColor.toUpperCase() : "#000000",
			fx: typeof t.fx === "string" && t.fx in BEHIND_FX ? (t.fx as BehindFx) : "fade",
			speed: t.speed === "slow" || t.speed === "fast" ? t.speed : "normal",
			y: round(num(t.y, 0.03, 0.97, BEHIND.y), 1000),
			...(num(t.x, 0, 1, 0.5) !== 0.5 && { x: round(num(t.x, 0, 1, 0.5), 1000) }),
			lineGap: Math.round(num(t.lineGap, BEHIND.lineGap.min, BEHIND.lineGap.max, 0)),
			...(num(t.dim, 0, BACKDROP.dim.max, 0) > 0 && { dim: round(num(t.dim, 0, BACKDROP.dim.max, 0), 100) }),
			...(num(t.blur, 0, BACKDROP.blur.max, 0) >= 1 && { blur: Math.round(num(t.blur, 0, BACKDROP.blur.max, 0)) }),
			...readSpeaker(t),
			...readFront(t),
			...((t.align === "left" || t.align === "right") && { align: t.align as "left" | "right" }),
			...(t.bar === true && t.fx !== "runLeft" && t.fx !== "runRight" && {
				bar: true as const,
				barColor: typeof t.barColor === "string" && HEX.test(t.barColor) ? t.barColor.toUpperCase() : BEHIND_BAR.color,
				barOpacity: round(num(t.barOpacity, BEHIND_BAR.opacity.min, BEHIND_BAR.opacity.max, BEHIND_BAR.opacity.start)),
				barRound: round(num(t.barRound, BEHIND_BAR.round.min, BEHIND_BAR.round.max, BEHIND_BAR.round.start)),
			}),
			...(num(t.textOpacity, BEHIND_BAR.text.min, BEHIND_BAR.text.max, 1) < 1 && { textOpacity: round(num(t.textOpacity, BEHIND_BAR.text.min, BEHIND_BAR.text.max, 1)) }),
			...readFades(t),
			...readSubAt(t),
		});
	}
	const inserts: Insert[] = [];
	for (const i of (Array.isArray(raw.inserts) ? raw.inserts : []).slice(0, BEHIND.maxItems) as Record<string, unknown>[]) {
		const start = Number(i?.start);
		const end = Number(i?.end);
		if (typeof i?.file !== "string" || !canBeInsert(i.file) || !Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end <= start) continue;
		inserts.push({
			id: id(i.id),
			kind: /\.(mp4|mov)$/.test(i.file) ? "video" : "image",
			file: i.file,
			start: round(start),
			end: round(end),
			speakerScale: round(num(i.speakerScale, INSERT.scale.min, INSERT.scale.max, INSERT.scale.start)),
			speakerX: round(num(i.speakerX, INSERT.stand.min, INSERT.stand.max, 0.25), 1000), // past the edges allowed (coach 23 Nov, as Frame Me)
			hidden: i.hidden === true,
			name: cleanInsertName(i.name) || undefined,
			soft: round(num(i.soft, 0, INSERT.soft.max, INSERT.edgeFade)),
			speakerLift: round(num(i.speakerLift, INSERT.lift.min, INSERT.lift.max, 0), 1000),
			picScale: i.picFit === true ? round(num(i.picScale, INSERT.picture.fit.min, INSERT.picture.fit.max, 1)) : round(num(i.picScale, INSERT.picture.scale.min, INSERT.picture.scale.max, 1)),
			...(i.picFit === true && { picFit: true as const }),
			picX: round(num(i.picX, -INSERT.picture.move, INSERT.picture.move, 0), 1000),
			picY: round(num(i.picY, -INSERT.picture.move, INSERT.picture.move, 0), 1000),
			picRotate: Math.round(num(i.picRotate, -INSERT.picture.rotate, INSERT.picture.rotate, 0)),
			...(num(i.dim, 0, BACKDROP.dim.max, 0) > 0 && { dim: round(num(i.dim, 0, BACKDROP.dim.max, 0), 100) }),
			...(num(i.blur, 0, BACKDROP.blur.max, 0) >= 1 && { blur: Math.round(num(i.blur, 0, BACKDROP.blur.max, 0)) }),
			seeThrough: i.seeThrough === true && !/\.(mp4|mov)$/.test(i.file),
			picMotion: isBgMotion(i.picMotion) ? i.picMotion : "still",
			picZoom: round(num(i.picZoom, INSERT.zoom.min, INSERT.zoom.max, INSERT.zoom.start)),
			...(i.picSpeed !== undefined && { picSpeed: round(num(i.picSpeed, BG_MOTION.speed.min, BG_MOTION.speed.max, BG_MOTION.speed.start), 100) }),
			...readClipSound(i, /\.(mp4|mov)$/.test(i.file)),
			...readFades(i),
			...readSubAt(i),
		});
	}
	return { texts, inserts };
}
