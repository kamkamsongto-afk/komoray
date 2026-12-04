// npm run check: does the preview (src/lib) still work things out the same way as the final video (modal_app/render.py)?
// Both sides' real functions get the same made-up cases, and their answers are compared. No video is made, nothing is
// sent anywhere, nothing costs money. Needs Python (render_side.py). Exit code 1 when anything differs.
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { lib, repo } from "./lib.mjs";

const timeline = lib("src/lib/timeline");
const zoom = lib("src/lib/zoom");
const bg = lib("src/lib/bg-motion");
const layout = lib("src/lib/layout");
const frame = lib("src/lib/frame-me");
const banners = lib("src/lib/banners");
const slant = lib("src/lib/slant");
const behind = lib("src/lib/behind");
const style = lib("src/lib/subtitle-style");
const framing = lib("src/lib/framing");
const logo = lib("src/lib/logo-motion");
const motion = lib("src/lib/motion");
const graphics = lib("src/lib/graphics");
const graphicShapes = lib("src/lib/graphic-shapes");
const graphicTiming = lib("src/lib/graphic-timing");
const topicsLib = lib("src/lib/topics");
const exportLib = lib("src/lib/export-settings");
const { FPS } = timeline;

// The same made-up cases every run.
let seed = Number(process.env.SEED) || 20261125; // SEED=7 npm run check: other cases
const random = () => ((seed = (seed * 48271) % 2147483647) - 1) / 2147483646;
const between = (a, b) => a + random() * (b - a);
const pick = (list) => list[Math.floor(random() * list.length)];
const many = (n, make) => Array.from({ length: n }, (_, k) => make(k));
const ms = (n) => Math.round(n * 1000) / 1000;
const SIZES = [[1080, 1920], [1080, 1080], [1920, 1080]];

function cutsFor(duration) {
	const cuts = [];
	for (let at = between(0, 2); at < duration - 0.5; at += between(0.5, 6)) {
		const length = between(0.05, 1.5);
		cuts.push({ start: ms(at), end: ms(Math.min(duration, at + length)), reason: "silence" });
		at += length;
	}
	return cuts;
}

const THAI = ["วันนี้", "เรา", "จะ", "มา", "คุย", "เรื่อง", "ราคา", "990", "บาท", "สาม", "สี่", "ชั่วโมง", "ที่", "ของ", "การ", "ไม่", "กับ", "ครับ", "ค่ะ", "นะ", "มากๆ", "เพื่อน", "ประหยัด", "เวลา", "2,990", "9", "0", "AI", "studio", "Komoray"];
const ENGLISH = ["With", "Komoray,", "I", "can", "edit", "my", "videos.", "And", "the", "a", "to", "of", "10", "hours", "is", "it", "so", "very", "incredibly", "now.", "you", "make", "faster,"];
function wordsFor(thai) {
	const words = [];
	let at = between(0, 1);
	for (let k = 0; k < Math.floor(between(8, 60)); k++) {
		const length = between(0.08, 0.7);
		const word = { text: pick(thai ? THAI : ENGLISH), start: ms(at), end: ms(at + length) };
		if (k && random() < 0.04) word.br = true;
		if (k && random() < 0.04) word.glue = true;
		words.push(word);
		at += length + (random() < 0.75 ? between(0, 0.05) : between(0.2, 1.4));
	}
	return { words, duration: ms(at + 1) };
}

const planFit = (c) => ({ measure: (text) => [...text].length * c.size * 0.5, room: c.room, wordGap: c.motion === "bounce" ? c.size * 0.14 : 0 });
// The browser's cuts: the silences and the hand cuts as dragged (allCuts, lib/edit.ts).
const browserCuts = (c) => (c.hand ? lib("src/lib/edit").allCuts({ duration: c.duration, words: c.words, cuts: c.cuts, manual: c.hand }) : c.cuts);
// Hand cuts whose edges fall a hair from the middle of a frame, where rounding to the saved milliseconds moves a frame.
function dragged(words, duration) {
	const near = (t) => (Math.floor(t * 30) + 0.5) / 30 + (random() - 0.5) * 0.0008;
	return many(Math.floor(between(1, 5)), () => {
		const w = words[Math.floor(between(1, words.length - 1))];
		const end = near((w.start + w.end) / 2);
		return { start: Math.max(0, end - between(0.3, 1.5)), end: Math.min(duration, end) };
	});
}
function planLines(c) {
	const timeline = lib("src/lib/timeline");
	return timeline.subtitleLines(c.words, timeline.keepSegments(c.duration, browserCuts(c)), c.look, c.size, c.spacing, c.splits, [], planFit(c));
}
const cases = {
	constants: null,
	segments: many(200, () => {
		const duration = ms(between(2, 90));
		return { duration, cuts: cutsFor(duration) };
	}),
	subtitles: many(240, (k) => {
		const { words, duration } = wordsFor(k % 2 === 0);
		const look = ["clean", "highlight", "big", "two"][Math.floor(k / 2) % 4];
		return { words, duration, cuts: random() < 0.5 ? cutsFor(duration) : [], look, size: pick([70, 100, 100, 130]), spacing: pick([0, 0, 4]), splits: random() < 0.2 ? [ms(between(1, duration - 1))] : [] };
	}),
	zoom: many(80, () => {
		const segments = [];
		let from = 0;
		let trim = 0;
		for (let k = 0; k < Math.floor(between(1, 8)); k++) {
			trim += Math.floor(between(0, 40));
			const frames = Math.floor(between(5, 200));
			segments.push([from, trim, frames]);
			from += frames;
			trim += frames;
		}
		const end = trim / FPS;
		const span = () => {
			const start = ms(between(0, end * 0.9));
			return { start, end: ms(start + between(0.2, end / 2)) };
		};
		const parts = zoom.readZoomParts(many(Math.floor(between(0, 4)), () => ({ ...span(), zoom: pick(zoom.PART_ZOOMS), ...(random() < 0.4 && { amount: ms(between(1.04, 1.3)) }), ...(random() < 0.4 && { whole: true }) })), end + 10) ?? [];
		return { segments, noZoom: random() < 0.4 ? [span()] : [], parts, style: { zoom: pick(["off", "in", "out", "smooth", "cuts"]), zoomAmount: pick([1.04, 1.12, 1.3]), zoomPeriod: pick([6, 12, 24]) } };
	}),
	background: many(160, () => {
		const start = ms(between(0, 20));
		const end = ms(start + between(0.5, 12));
		const frames = [0, 1, Math.floor(((end - start) * FPS) / 3), Math.floor(((end - start) * FPS) / 2), Math.floor((end - start) * FPS) - 1];
		return { motion: pick(["in", "out", "panLeft", "panRight", "tiltUp", "tiltDown"]), amount: pick([-0.6, -0.2, 0.05, 0.2, 0.8, 1.2]), speed: pick([0.5, 1, 2, 7]), start, end, frames };
	}),
	layouts: many(80, () => {
		const list = [];
		let at = ms(between(0, 3));
		for (let k = 0; k < Math.floor(between(1, 4)); k++) {
			const end = ms(at + between(0.4, 4));
			list.push({ id: `l${k}`, start: at, end, kind: pick(["stack", "side"]), meFirst: random() < 0.5, split: ms(between(0.3, 0.7)), meX: ms(between(0, 1)), meY: ms(between(0, 1)), ...(random() < 0.6 && { meZoom: ms(between(0.4, 2.5)) }), color: "#000000", enter: pick(["slide", "slide", "flash", "cut"]) });
			at = random() < 0.5 ? end : ms(end + between(0.01, 1));
		}
		return { layouts: list, size: pick(SIZES), times: many(24, () => ms(between(0, at + 1))) };
	}),
	frames: many(80, () => ({ size: pick(SIZES), frame: { shape: pick(frame.FRAME_SHAPES).id, x: ms(between(-0.2, 1.2)), y: ms(between(-0.2, 1.2)), size: ms(between(0.15, 1.2)), ...(random() < 0.6 && { round: pick([0.02, 0.1, 0.33, 0.5]) }) } })),
	banners: many(120, () => {
		const lines = Math.floor(between(1, 21));
		const start = ms(between(0, 5));
		const end = ms(start + between(0.2, 5));
		const banner = { text: many(lines, (n) => `Line ${n}`).join("\n"), sub: random() < 0.3 ? "small" : "", start, end, anim: pick(["fade", "pop", "bounce", "slideUp", "slideSide", "pulse"]), ...(random() < 0.3 && { lineGap: Math.round(between(-60, 80)) }), ...(random() < 0.3 && { padding: Math.round(between(0, 60)) }), ...(random() < 0.2 && { fadeIn: false }), ...(random() < 0.2 && { fadeOut: false }) };
		return { banner, height: pick([1920, 1080]), times: [start, start + 0.05, start + 0.2, start + 0.4, (start + end) / 2, end - 0.1, end - 0.001, end + 0.1].map(ms) };
	}),
	behind: many(80, () => {
		const start = ms(between(0, 5));
		const end = ms(start + between(0.5, 6));
		const text = { id: "t", text: pick(["WOW", "NEW DROP", "สวัสดี", "One\nTwo"]), start, end, fx: pick(Object.keys(behind.BEHIND_FX)), speed: pick(["slow", "normal", "fast"]), size: Math.round(between(100, 300)), y: ms(between(0.1, 0.9)), color: "#FFFFFF", stroke: 0, strokeColor: "#000000", font: "kanit", ...(random() < 0.2 && { fadeIn: false }), ...(Math.round(start * 100) % 2 === 0 && { bar: true }) };
		const [width, height] = pick(SIZES);
		return { text, width, height, times: many(10, (k) => ms(start + ((end - start) * k) / 10)) };
	}),
	framing: many(150, () => {
		const faces = random() < 0.15 ? null : { width: 960, height: 540, faces: many(Math.floor(between(1, 12)), (n) => [n * 0.5, ms(between(0, 1)), ms(between(0, 1)), ms(between(0.05, 0.4))]) };
		const start = ms(between(0, 5));
		return { faces, start, end: ms(start + between(0.1, 3)), aspect: pick([16 / 9, 9 / 16, 4 / 3, 1, 2.35]), zoom: ms(between(1, 1.3)), size: pick(SIZES) };
	}),
	logo: many(80, () => ({
		style: { logoEffect: pick(["still", "fade", "flash", "zoom"]), logoSpeed: pick([0.2, 0.5, 1, 2]), logoEvery: pick([0, 0, 3, 10, 60]) },
		start: ms(between(0, 40)),
		times: many(30, () => ms(between(0, 80))),
	})),
	words: many(300, () => ms(between(-20, 600))),
	// The preview's lines with a stand-in for its measuring: half the size a letter, in rows of several widths.
	plan: many(200, (k) => {
		const { words, duration } = wordsFor(k % 2 === 0);
		const look = ["clean", "big", "two"][Math.floor(k / 2) % 3];
		const c = { words, duration, cuts: random() < 0.5 ? cutsFor(duration) : [], look, motion: pick(["none", "none", "pop", "bounce"]), size: pick([70, 100, 130, 220, 300]), spacing: pick([0, 0, 4]), splits: random() < 0.2 ? [ms(between(1, duration - 1))] : [], room: pick([250, 500, 920]) };
		if (k % 2) {
			c.hand = dragged(words, duration);
			// As api/edit saves them and api/render hands them on.
			const edit = lib("src/lib/edit");
			c.serverCuts = edit.allCuts({ duration, words, cuts: c.cuts, manual: edit.readSpans(c.hand, duration) });
		}
		c.plan = lib("src/lib/timeline").linePlan(planLines(c));
		return c;
	}),
	heights: [
		...[100, 150, 220].flatMap((size) => ["hello there", "Мы тут"].flatMap((text) => [{ kind: "line", text, size }, { kind: "line", text, size, look: "box" }, { kind: "line", text, size, look: "two" }, { kind: "line", text, size, motion: "bounce" }])),
		...["hello there", "Мы тут"].flatMap((text) => [{ kind: "banner", text, size: 100 }, ...["top-left", "bottom-right"].map((logoAt) => ({ kind: "logo", text: "a", size: 100, logo: text, logoAt }))]),
		{ kind: "behind", text: "hello", size: 200 },
	],
	two_rows: [-2, -20, -40].flatMap((spacing) => ["none", "pop"].map((motion) => ({ spacing, motion }))),
	// Make video's Settings (2 Dec): the same bitrate, frame rate and sample rate read on both sides, nonsense left out.
	export: [{}, { bitrate: 8 }, { bitrate: 0.2 }, { bitrate: 99 }, { bitrate: 7.25 }, { fps: 30 }, { fps: 29.97 }, { fps: 30.0004 }, { fps: 23.976 }, { fps: 5 }, { fps: 61 }, { rate: 44100 }, { rate: 45000 }, { rate: 46050 }, { rate: 30000 }, { rate: 1 }, { rate: 200000 }, { bitrate: "8", fps: true, rate: null }, { bitrate: 12, fps: 60, rate: 48000 }],
	// An added clip's frame rates as ffprobe gives them, and how it must be brought to 30: blended, or only counted.
	rates: [
		["25/1", "25/1", true], ["24/1", "24/1", true], ["24000/1001", "24000/1001", true], ["50/1", "50/1", true],
		["30/1", "30/1", false], ["30000/1001", "30000/1001", false], ["60/1", "60/1", false], ["60000/1001", "60000/1001", false], ["12/1", "12/1", false],
		["2997/125", "90/1", false], ["0/0", "25/1", false], // an uneven rate, and one that can't be read
	]
		.map(([avg, r, blend]) => ({ file: "a.mp4", media: "video", stream: { avg_frame_rate: avg, r_frame_rate: r, pix_fmt: "yuv420p" }, blend }))
		.concat([
			{ file: "a.mov", media: "video", stream: { avg_frame_rate: "25/1", r_frame_rate: "25/1", pix_fmt: "yuva444p10le" }, blend: false },
			{ file: "a.jpg", media: "image", stream: { avg_frame_rate: "25/1", r_frame_rate: "25/1", pix_fmt: "yuvj420p" }, blend: false },
		]),
	// The source's colour labels (as ffprobe names them) and the numbers every part's header must carry.
	// A banner's slanted words (lib/slant.ts, slant_parts): where a line is cut, as typed, big or small letters alike.
	slant: [
		{ line: "Matter For Views", slant: "Views" },
		{ line: "Matter For Views", slant: "views" },
		{ line: "Matter For Views", slant: " For " },
		{ line: "Views Views", slant: "Views" },
		{ line: "ต้องรู้ เรื่องนี้", slant: "เรื่องนี้" },
		{ line: "ต้องรู้", slant: "ไม่มี" },
		{ line: "Привет мир", slant: "мир" },
		{ line: "Straße ß", slant: "SS" },
		{ line: "İstanbul", slant: "i̇" },
		{ line: "a", slant: "" },
		{ line: "Price 99", slant: "  99  " },
	],
	joined: [
		{ colours: { color_primaries: "bt709", color_transfer: "bt709" }, numbers: [1, 1, 1] }, // the clip that froze: no matrix named
		{ colours: {}, numbers: [1, 1, 1] },
		{ colours: { color_primaries: "smpte170m", color_transfer: "smpte170m", color_space: "smpte170m" }, numbers: [6, 6, 6] },
		{ colours: { color_primaries: "bt2020", color_transfer: "arib-std-b67", color_space: "bt2020nc" }, numbers: [9, 18, 9] },
		{ colours: { color_primaries: "unknown", color_transfer: "something-new", color_space: "gbr" }, numbers: [1, 1, 1] },
	],
	wraps: [...["fade", "pop", "bounce", "pulse", "slideUp", "rollUp", "unroll"].map((anim) => ({ anim })), ...["still", "fade", "flash", "zoom"].map((logo) => ({ logo }))],
	layout_file: many(150, (k) => ({
		size: pick(SIZES),
		picture: [Math.round(between(300, 4000)), Math.round(between(300, 4000))],
		layout: { id: "l", start: 0, end: 2, kind: pick(["stack", "side"]), meFirst: random() < 0.5, split: ms(between(0.3, 0.7)), meX: 0.5, meY: 0.4, color: "#000000", enter: "cut", file: "p.png", media: "image", ...(k % 4 && { fileZoom: ms(between(1, 3)), fileX: ms(between(0, 1)), fileY: ms(between(0, 1)) }), ...(k % 3 === 0 && { fileSize: pick([0, 0.01, 1, 2.2, 6, 8, ms(between(0, 8))]) }) },
	})),
	frame_back: many(80, (k) => ({
		size: pick(SIZES),
		frame: { id: "f", start: 0, end: 2, shape: "circle", x: 0.5, y: 0.5, size: 0.5, zoom: 0.7, meX: 0.5, meY: 0.4, border: 0, back: "file", backColor: "#000000", file: "p.png", media: "image", ...(k % 5 && { backSize: ms(between(0.1, 3)), backX: ms(between(-1, 1)), backY: ms(between(-1, 1)) }) },
	})),
	// A line's words as a cut can leave them: now and then out of order, before the line or after its end. Looked at half
	// way between frames' edges, never within a frame of one.
	bounce: many(200, () => {
		const start = Math.round(between(0, 90));
		const end = start + Math.round(between(12, 90));
		let at = start;
		const starts = many(Math.floor(between(1, 6)), (k) => {
			const from = k === 0 ? start : (at += Math.round(between(3, 22)));
			return random() < 0.15 && k ? Math.round(between(start - 8, end + 12)) : from;
		});
		const edges = [start, end, ...starts];
		return { start, end, starts, frames: many(end - start + 24, (k) => start - 8 + k + 0.5).filter((f) => edges.every((e) => Math.abs(f - e) >= 0.5)) };
	}),
	// Motion graphics: every arrow at every sort of angle, with each way of moving and odd timings.
	graphics: many(240, (k) => {
		const styles = Object.keys(graphicShapes.ARROW_STYLES);
		const [width, height] = pick(SIZES);
		const start = ms(between(0, 30));
		const timing = { mode: pick(["times", "to-end"]), times: Math.floor(between(1, 5)), show: pick([0.5, 0.7, 1.5, 3, 30]), gap: pick([0, 0.5, 3, 10]) };
		const graphic = { id: "g", kind: "arrow", start, end: ms(start + between(0.1, 20)), style: styles[k % styles.length], angle: k % 12 < 6 ? [0, 90, 180, 270, 45, 91][k % 6] : ms(between(0, 359.9)), x: ms(between(0, 1)), y: ms(between(0, 1)), size: ms(between(0.05, 1.5)), color: pick(["#FFFFFF", "#FFE600", "#111111", "#F2F2F2", "#E0E0E0"]), edge: pick([0, 8, 40]), edgeColor: "#000000", anim: pick(["slide", "bounce", "reflect", "draw"]), timing, ...(random() < 0.35 && { fadeIn: false }), ...(random() < 0.35 && { fadeOut: false }) };
		const saved = k % 5 ? timing : { mode: pick(["x", "times"]), times: pick([999, -1, 2.5, "3"]), show: pick([0, 500, 1.55]), gap: pick([-3, 61, 0.25]) };
		return { graphic, width, height, saved };
	}),
	// Cut me out: who places the speaker, moment by moment, with several texts and pictures over each other.
	speaker: many(150, () => {
		const layer = (k, more) => {
			const start = Math.round(between(0, 8) * 10) / 10;
			return { id: k, start, end: Math.round((start + between(0.6, 5)) * 10) / 10, ...more };
		};
		const texts = many(Math.floor(between(0, 4)), (n) => layer(`t${n}`, random() < 0.6 ? { speakerScale: 0.5, speakerX: 0.3, speakerLift: 0 } : {}));
		const inserts = many(Math.floor(between(0, 4)), (n) => layer(`i${n}`, { speakerScale: 0.6, speakerX: 0.7, hidden: random() < 0.3 }));
		// Never on an edge: the two sides count a layer's very first and last instant differently.
		return { texts, inserts, times: many(30, (n) => Math.round((n * 0.4 + 0.05) * 100) / 100) };
	}),
};

// See-through words in front of the speaker (30 Nov): every kind, arrival and extreme. Made after the others, so
// their cases stay as they were.
cases.front = many(120, (k) => {
	const start = ms(between(0, 5));
	const end = ms(start + between(0.2, 3));
	const kind = [undefined, "ghost", "outline"][k % 3];
	const text = { id: "t", text: pick(["WOW", "สวัสดี ผู้ที่", "One\nTwo\nThree", "A B   C"]), start, end, fx: pick(Object.keys(behind.BEHIND_FX)), speed: pick(["slow", "normal", "fast"]), size: pick([80, 200, 420, 1600]), lineGap: pick([-200, 0, 160]), y: pick([0.03, 0.5, 0.97]), color: "#FFE600", stroke: pick([0, 24]), strokeColor: "#000000", font: "kanit", ...(random() < 0.2 && { fadeIn: false }), ...(random() < 0.2 && { fadeOut: false }), ...(kind && { front: kind }), ...(kind && random() < 0.6 && { frontStrength: pick([0.1, 0.5, 0.9]) }), ...(kind === "outline" && random() < 0.6 && { frontLine: pick([1, 4, 16]) }), ...(random() < 0.6 && { align: pick(["left", "right"]) }), ...(random() < 0.5 && { x: pick([0, 0.2, 0.75, 1]) }) };
	const shape = pick(Object.keys(style.FORMATS));
	const { width, height } = style.FORMATS[shape];
	return { text, shape, width, height, frames: many(8, (n) => Math.floor((start + ((end - start) * n) / 7) * FPS)) };
});

// Highlight lines (30 Nov): every style and way of appearing, thin and thick, any angle, frame by frame. Made after the
// others, so their cases stay as they were.
cases.lines = many(144, (k) => {
	const styles = ["marker", "nib", "dash-square", "dash-round", "marker-chisel", "marker-highlight", "marker-double", "pencil-2b", "pencil-ee", "pencil-sketch", "pencil-crayon", "solid"];
	const motions = ["ltr", "rtl", "fade", "scribble", "zigzag", "wave"];
	const [width, height] = pick(SIZES);
	const start = ms(between(0, 6));
	const timing = { mode: pick(["times", "to-end"]), times: Math.floor(between(1, 4)), show: pick([0.5, 1.5, 3]), gap: pick([0, 0.5, 3]) };
	const line = { id: "l", kind: "line", start, end: ms(start + between(0.4, 9)), style: styles[k % 12], anim: motions[Math.floor(k / 12) % 6], angle: pick([0, 90, 180, 345, 12.5]), x: ms(between(0, 1)), y: ms(between(0, 1)), size: pick([0.05, 0.3, 0.8, 1.5]), thick: pick([2, 8, 24, 120]), color: "#FFE600", opacity: pick([0.2, 0.55, 1]), timing, ...(random() < 0.4 && { fadeIn: false }), ...(random() < 0.4 && { fadeOut: false }) };
	const frames = many(10, (n) => Math.floor((line.start + ((line.end - line.start) * n) / 9) * FPS));
	return { line, width, height, frames: [...frames, Math.ceil(line.start * FPS), Math.ceil(line.start * FPS) + 4, Math.ceil(line.start * FPS) + 11] };
});

// Draw arrows (30 Nov): every style, any angle, frame by frame while the pen goes and after.
cases.draws = many(112, (k) => {
	const styles = ["classic", "loop", "hand", "brush", "curved", "sharp", "dashed"];
	const [width, height] = pick(SIZES);
	const start = ms(between(0, 6));
	const timing = { mode: pick(["times", "to-end"]), times: Math.floor(between(1, 4)), show: pick([0.5, 1.5, 3]), gap: pick([0, 0.5, 3]) };
	const arrow = { id: "a", kind: "arrow", start, end: ms(start + between(0.4, 9)), style: styles[k % 7], anim: "draw", angle: pick([0, 90, 135, 180, 270, 12.5]), x: ms(between(0, 1)), y: ms(between(0, 1)), size: pick([0.05, 0.35, 1.5]), color: "#FFE600", edge: pick([0, 8, 40]), edgeColor: "#000000", timing, ...(random() < 0.4 && { fadeIn: false }), ...(random() < 0.4 && { fadeOut: false }) };
	const first = Math.ceil(start * FPS);
	return { arrow, width, height, frames: [first, first + 2, first + 7, first + 12, first + 19, first + 23, first + 27, first + 40, Math.floor(((start + arrow.end) / 2) * FPS)] };
});

// Topics lists (2 Dec): every look and movement, 1 to 10 points, some said and some not, frame by frame while they come
// in and after. What is on each frame: every shape's corners, colour and strength, every bit of text's place and size.
// Second round (2 Dec): the eight movements, Plain / Tag (and the old names they replaced), corners, numbers, the
// Pyramid's order, Still show all.
cases.topics = many(160, (k) => {
	const layouts = [...Object.keys(topicsLib.TOPIC_LAYOUTS), "bars", "ring"];
	const [width, height] = pick(SIZES);
	const start = ms(between(0, 6));
	const end = ms(start + between(1, 20));
	const n = 1 + Math.floor(random() * 10);
	const topics = many(n, (i) => pick(["Hook", "ข้อแรก สำคัญที่สุด", "Price {x}", "  ", "A much longer point to read", `Point ${i + 1}`]));
	const reveals = random() < 0.3 ? undefined : many(n, (i) => ms(start + ((end - start) * (i + random() * 0.5)) / (n + 1)));
	const g = { id: "t", kind: "topics", start, end, layout: layouts[k % layouts.length], motion: pick(Object.keys(topicsLib.TOPIC_MOTIONS)), topics, round: pick([0, 0.35, 1, undefined]), numbers: pick([true, false, undefined]), order: pick(["top", "bottom"]), when: pick(["said", "all", "even", "word"]), x: ms(between(0.1, 0.9)), y: ms(between(0.1, 0.9)), size: pick([0.4, 0.7, 1]), text: pick([24, 46, 90, 140]), color: "#FFFFFF", ink: "#111111", accent: pick(["#FFE600", "#FF4D8D"]), dim: random() < 0.7, ...(random() < 0.3 && { fadeIn: false }), ...(random() < 0.3 && { fadeOut: false }), ...(reveals && { reveals }), ...(k % 3 === 0 && { glow: true }) };
	const frames = [...many(8, (i) => Math.floor((start + ((end - start) * i) / 7) * FPS)), ...(reveals ?? []).flatMap((r) => [Math.ceil(r * FPS), Math.ceil(r * FPS) + 1, Math.ceil(r * FPS) + 3, Math.ceil(r * FPS) + 5, Math.ceil(r * FPS) + 9, Math.ceil(r * FPS) + 17])];
	return { graphic: g, width, height, frames };
});

// ---- the final video's side ----
let python = null;
for (const command of ["python", "python3", "py"]) {
	const run = spawnSync(command, [join(repo, "scripts/check/render_side.py")], { input: JSON.stringify(cases), encoding: "utf8", maxBuffer: 512 * 1024 * 1024, env: { ...process.env, PYTHONDONTWRITEBYTECODE: "1" } });
	if (run.error?.code === "ENOENT") continue;
	if (run.status !== 0) {
		console.error(`Python stopped:\n${run.stderr}`);
		process.exit(1);
	}
	python = JSON.parse(run.stdout);
	break;
}
if (!python) {
	console.error("Python was not found.");
	process.exit(1);
}

// ---- comparing ----
// Where two answers differ (the first place), else null. tolerance: how far numbers may be apart.
function differ(web, video, tolerance, at = "") {
	if (typeof web === "number" && typeof video === "number") return Math.abs(web - video) <= tolerance ? null : `${at || "value"}: web ${web} / video ${video}`;
	if (Array.isArray(web) && Array.isArray(video)) {
		if (web.length !== video.length) return `${at || "list"}: web has ${web.length} / video ${video.length}`;
		for (let i = 0; i < web.length; i++) {
			const found = differ(web[i], video[i], tolerance, `${at}[${i}]`);
			if (found) return found;
		}
		return null;
	}
	if (web && video && typeof web === "object" && typeof video === "object") {
		for (const key of Object.keys(web)) {
			const found = differ(web[key], video[key], tolerance, at ? `${at}.${key}` : key);
			if (found) return found;
		}
		return null;
	}
	return web === video ? null : `${at || "value"}: web ${JSON.stringify(web)} / video ${JSON.stringify(video)}`;
}
const box = (b) => [b.x, b.y, b.w, b.h];
const sorted = (o) => Object.fromEntries(Object.entries(o).sort());

const web = {
	export: (c) => {
		const e = exportLib.readExport(c);
		return { bitrate: e.bitrate ?? null, fps: e.fps ?? null, rate: e.rate ?? null };
	},
	constants: () => ({
		FPS,
		formats: Object.fromEntries(Object.entries(style.FORMATS).map(([k, f]) => [k, [f.width, f.height]])),
		fonts: Object.keys(style.FONTS).sort(),
		bannerTop: banners.BANNER_TOP,
		bannerAnims: Object.keys(banners.BANNER_ANIMS).sort(),
		bannerFit: banners.BANNER_FIT,
		frameFade: frame.FRAME.fade,
		frameRatio: sorted(Object.fromEntries(frame.FRAME_SHAPES.map((s) => [s.id, s.ratio]))),
		behindBar: behind.BEHIND_BAR,
		slide: behind.SLIDE,
		insertFitLeast: behind.INSERT.picture.fit.least,
		barLead: behind.BAR_LEAD,
		unrollText: behind.UNROLL_TEXT,
		layoutSlide: layout.LAYOUT.slide,
		layoutFlash: layout.LAYOUT.flash,
		layoutJoin: layout.LAYOUT.join,
		layoutFill: layout.LAYOUT.fill,
		layoutFileSize: [layout.LAYOUT.fileSize.least, layout.LAYOUT.fileSize.slider, layout.LAYOUT.fileSize.max],
		partHold: zoom.PART_HOLD,
		partGlide: zoom.PART_GLIDE,
		pop: motion.POP,
		bounce: motion.BOUNCE,
		bounceGap: motion.BOUNCE_WORD_GAP,
		logo: [logo.LOGO_MOTION.show, logo.LOGO_MOTION.zoomFrom, logo.LOGO_MOTION.flash, logo.LOGO_MOTION.glow],
	}),
	segments: (c) => timeline.keepSegments(c.duration, c.cuts).map((s) => [s.from, s.trim, s.frames]),
	subtitles: (c) =>
		timeline.subtitleLines(c.words, timeline.keepSegments(c.duration, c.cuts), c.look, c.size, c.spacing, c.splits).map((l) => ({ from: l.from / FPS, to: l.to / FPS, text: l.parts.map((p) => p.text).join("") })),
	zoom: (c) => {
		const segments = c.segments.map(([from, trim, frames]) => ({ from, trim, frames }));
		const at = zoom.zoomTrack(segments, c.noZoom, c.style, c.parts);
		return Array.from({ length: segments.reduce((n, s) => n + s.frames, 0) }, (_, f) => at(f));
	},
	background: (c) => c.frames.map((f) => bg.bgWindow(c.motion, c.amount, c.speed, c.start + f / FPS, c.start, c.end)),
	layouts: (c) => {
		const [W, H] = c.size;
		return c.layouts.map((l) => {
			const b = layout.layoutBoxes(l, W, H);
			return { other: box(b.other), me: box(b.me), picture: [b.picture.x, b.picture.y], zoom: b.zoom, progress: c.times.map((t) => layout.layoutProgress(l, t, c.layouts)) };
		});
	},
	frames: (c) => ({ rect: box(frame.frameRect(c.frame, ...c.size)), points: frame.framePoints(c.frame.shape, c.frame.round) }),
	banners: (c) => ({
		fit: banners.bannerFit(c.banner, c.height),
		poses: c.times.map((t) => {
			const m = banners.bannerMotion(c.banner, t);
			return [m.opacity, m.scale, m.x, m.y];
		}),
	}),
	behind: (c) => c.times.map((t) => behind.behindMotion(c.text, t, c.width, c.height)),
	// The second drawing in front of the speaker: what each row of it looks like on a given frame.
	// Each row's place too (Align left / right), with a stand-in for measuring: half the size a letter.
	front: (c) => {
		const look = behind.frontLook(c.text);
		const rows = c.text.fx.startsWith("run") ? [c.text.text] : c.text.text.split("\n");
		const shifts = behind.rowShifts(c.text.align, rows.map((row) => [...row].length * c.text.size * 0.5));
		return c.frames.map((f) => {
			const poses = behind.behindMotion(c.text, f / FPS, c.width, c.height).filter((pose) => pose.opacity > 0.004 && pose.reveal !== 0); // an Unroll not yet open shows nothing
			// Left / right with more than one row: every row hung by that edge, from where the preview's widest row has it.
			const side = rows.length > 1 ? { left: -1, right: 1 }[c.text.align] : undefined;
			const place = (pose, r) => ({
				x: pose.x + (side ? (shifts[r] + (side * [...rows[r]].length * c.text.size * 0.5) / 2) * pose.sx : 0),
				anchor: side ? (side < 0 ? 4 : 6) : { center: 5, left: 4, right: 6 }[pose.align],
			});
			const x = poses.flatMap((pose) => rows.map((_, r) => place(pose, r)));
			const front = !look ? [] : poses.flatMap((pose) => rows.map((_, r) => ({ solid: pose.opacity * look.strength, line: look.kind === "outline" ? [look.line * pose.sx, look.line * pose.sy] : null, ...place(pose, r), hollow: look.kind === "outline" })));
			return { x, front };
		});
	},
	framing: (c) => {
		const focus = framing.focusFor(c.faces, c.start, c.end);
		const rect = framing.framePiece(c.aspect, focus, c.zoom, { width: c.size[0], height: c.size[1] });
		return { focus: focus ? [focus.x, focus.y] : null, rect: box(rect) };
	},
	logo: (c) => {
		const seen = c.times.map((t) => logo.logoIn(c.start + t, c.style.logoEffect, c.style.logoSpeed, c.style.logoEvery));
		return { sum: seen, ffmpeg: seen };
	},
	words: (t) => [motion.scaleAt(motion.POP, t), motion.scaleAt(motion.BOUNCE, t)],
	// PlayerFrame draws a banner row `pre` and the channel name `nowrap`: neither ever breaks by itself. Read from its
	// source, so taking either out fails here too.
	plan: (c) => {
		const preview = readFileSync(join(repo, "src/components/PlayerFrame.tsx"), "utf8");
		if (!/left: 0,\s*right: 0,\s*whiteSpace: "nowrap",/.test(preview)) throw new Error("the preview's subtitles may wrap again");
		const fit = planFit(c);
		const lines = planLines(c);
		// api/render looks at the plan before it counts anything: it must accept the preview's own.
		const timeline = lib("src/lib/timeline");
		if (timeline.planFits && !timeline.planFits(c.words, timeline.keepSegments(c.duration, c.serverCuts ?? c.cuts), c.plan)) throw new Error("the website would refuse the preview's own lines");
		for (const l of lines) {
			const rows = l.row2 === undefined ? [l.parts] : [l.parts.slice(0, l.row2), l.parts.slice(l.row2)];
			const widest = Math.max(...rows.map((row) => fit.measure(row.map((p) => p.text).join("").trim()) + fit.wordGap * (row.length - 1)));
			if (widest * (l.shrink ?? 1) > c.room + 1) throw new Error(`a line wider than its row (${Math.round(widest)} in ${c.room}): ${l.text}`);
			if (l.shrink !== undefined && l.parts.length > 1) throw new Error(`more than one word made smaller: ${l.text}`);
		}
		return { lines: c.motion === "none" ? lines.map((l) => ({ from: l.from / FPS, to: l.to / FPS, text: l.parts.map((p) => p.text).join("") })) : null, mayWrap: [] };
	},
	// Where the browser puts letters: the font's content (its "typographic" height) centred in a line of the size; the
	// video's engine uses the font's full (Windows) height. The final video moves its letters by the difference.
	heights: (c) => {
		const style = lib("src/lib/subtitle-style");
		const em = style.FONTS.kanit.height;
		const russian = /[Ѐ-ԯ]/.test(c.kind === "logo" ? c.logo : c.text);
		const [a, d, wa, wd] = russian ? [0.935, 0.265, 0.935, 0.265] : [1.1, 0.395, 1.18, 0.4];
		const preview = readFileSync(join(repo, "src/components/PlayerFrame.tsx"), "utf8");
		if (!preview.includes("padding: `${BOX_PAD_Y}px ${BOX_PADDING}px`") || !preview.includes("(boxed ? BOX_PAD_Y : rowGap / 2)")) throw new Error("the preview's box is not placed by BOX_PAD_Y");
		const S = c.kind === "logo" ? 52 : c.kind === "banner" ? 72 * 2 : c.size;
		const p = S / em;
		const full = russian && c.kind !== "behind" ? S * (style.CYRILLIC_FONT.height === em ? 1.2 / 1.58 : 1) : S;
		const lift = (S - (a + d) * p) / 2 + d * p - (full * wd) / (wa + wd);
		let moved;
		if (c.kind === "banner" || c.kind === "behind") moved = ((a - d) * p) / 2 - (full * (wa - wd)) / (2 * (wa + wd));
		else if (c.kind === "logo") moved = c.logoAt.startsWith("bottom") ? lift : S - full - lift;
		else if (c.look === "two" && russian) moved = -lift; // each row placed by its bottom: up the screen is less
		else if (c.motion === "bounce") moved = -lift;
		else moved = lift;
		return { moved, box: c.look === "box" ? S + 2 * style.BOX_PAD_Y : null };
	},
	two_rows: () => ({ drawn: true, leftToLibass: [] }),
	rates: ({ blend }) => {
		const read = [blend ? "framerate=fps=30" : "fps=30"];
		return { cutout: read, frame: read, layout: read, banner: read };
	},
	slant: (c) => slant.slantParts(c.line, c.slant).map((p) => [p.text, p.slant]),
	joined: ({ numbers: [p, t, m] }) => ({ video: "copy", label: `h264_metadata=colour_primaries=${p}:transfer_characteristics=${t}:matrix_coefficients=${m}` }),
	wraps: (c) => {
		const preview = readFileSync(join(repo, "src/components/PlayerFrame.tsx"), "utf8");
		const kept = c.logo ? /whiteSpace: "pre",(?:(?!whiteSpace)[\s\S]){0,400}?\{subtitle\.logo\}\s*<\/div>/ : /key=\{r\}(?:(?!<\/span>)[\s\S]){0,200}?whiteSpace: "pre",/;
		return { drawn: true, mayWrap: kept.test(preview) ? [] : ["the preview no longer forbids wrapping here"] };
	},
	// As PlayerFrame shows a line: only inside its time, every word once, the last one that has started coloured.
	bounce: (c) =>
		c.frames.map((frame) => {
			const on = frame >= c.start && frame < c.end;
			const now = c.starts.findLastIndex((from) => from <= frame);
			return { drawn: c.starts.map(() => (on ? 1 : 0)), lit: on && now >= 0 ? [now] : [] };
		}),
	graphics: (c) => {
		const outline = graphics.graphicOutline(c.graphic, c.width);
		const rounds = graphicTiming.graphicRounds(c.graphic.start, c.graphic.end, c.graphic.timing);
		return {
			read: graphicTiming.readTiming(c.saved, graphicTiming.ARROW_TIMING),
			fill: outline.fill,
			marks: outline.marks,
			rounds: rounds.map((r) => [r.from, r.to]),
			keys: rounds.slice(0, 4).map((r) => graphics.graphicKeys(c.graphic, r, c.width, c.height).map((key) => [key.t, key.opacity, key.back])),
			shine: rounds.slice(0, 3).map((r) => graphics.shineSweeps(c.graphic, { from: Math.round(r.from * 100) / 100, to: Math.round(r.to * 100) / 100 }).slice(0, 5).map((s) => [s.from, s.end])),
			band: graphics.SHINE.bands.map(([share]) => graphics.shineBand(-120, 260, 0.37, share)),
			light: graphics.shineColor(c.graphic.color),
		};
	},
	// What is on each frame: how solid, where the drawing's top left corner lands, and every corner of the shape.
	lines: (c) => ({
		frames: c.frames.map((f) => {
			const state = graphics.lineState(c.line, f / FPS);
			if (!state || state.opacity <= 0.004) return null;
			const outline = graphics.lineOutline(c.line, c.width, state.drawn);
			if (!outline.length) return null;
			const corners = outline.flat();
			return { alpha: Math.round((1 - state.opacity) * 255), left: c.line.x * c.width + Math.min(...corners.map((p) => p[0])), top: c.line.y * c.height + Math.min(...corners.map((p) => p[1])), corners: corners.length };
		}),
		shape: [0.01, 0.37, 0.8, 1].map((drawn) => graphics.lineOutline(c.line, c.width, drawn)),
	}),
	// What is on each frame of a Draw arrow: each layer's solidness, place and corners; and the parts themselves.
	topics: (c) => {
		const g = graphics.readGraphics([c.graphic])[0];
		const drawn = g && { ...g, ...(c.graphic.reveals && { reveals: c.graphic.reveals }) };
		const frames = c.frames.map((f) => (drawn ? topicsLib.topicsFrame(drawn, f / FPS, c.width, c.height) : null));
		// Each frame's shapes in drawing order, as the subtitle file must have them (render_side.py).
		const order = frames.map((f) => (f ? f.shapes.filter((s) => Math.round((1 - s.opacity) * 255) < 255).map((s) => s.color.slice(1).toUpperCase()) : []));
		return { frames, order };
	},
	draws: (c) => ({
		frames: c.frames.map((f) => {
			const state = graphics.drawState(c.arrow, f / FPS);
			if (!state || state.opacity <= 0.004) return [];
			const parts = graphics.drawOutline(c.arrow, c.width, state.drawn);
			return [[0, parts.fill, parts.solid], [1, parts.pen, 1], [2, parts.marks, parts.solid]].flatMap(([over, polygons, solid]) => {
				const alpha = state.opacity * solid;
				if (!polygons.length || alpha <= 0.004) return [];
				const corners = polygons.flat();
				return [{ over, alpha: Math.round((1 - alpha) * 255), left: c.arrow.x * c.width + Math.min(...corners.map((p) => p[0])), top: c.arrow.y * c.height + Math.min(...corners.map((p) => p[1])), corners: corners.length }];
			});
		}),
		shape: [0.1, 0.5, 0.74, 0.9, 1].map((drawn) => graphics.drawOutline(c.arrow, c.width, drawn)),
	}),
	speaker: (c) =>
		c.times.map((t) => {
			const p = behind.speakerLayer({ texts: c.texts, inserts: c.inserts }, t);
			return { full: !p, small: p && !p.hidden ? [(p.insert ?? p.text).id] : [] };
		}),
	// The preview places the picture from its width / height; the final video scales it to even px, so up to 2 px apart.
	layout_file: (c) => {
		const [, , w, h] = box(layout.layoutBoxes(c.layout, ...c.size).other);
		const p = layout.layoutFilePlace(c.layout, w, h, c.picture[0] / c.picture[1]);
		return [p.x, p.y, p.w, p.h];
	},
	frame_back: (c) => {
		if (!frame.frameBackMoved(c.frame)) return { moved: false };
		const p = frame.frameBackPlace(c.frame, 1, c.size[0] / c.size[1]);
		return { moved: true, grow: c.frame.backSize ?? 1, dx: ((parseFloat(p.left) - 50) / 100) * c.size[0], dy: ((parseFloat(p.top) - 50) / 100) * c.size[1] };
	},
};

// Both sides' text without what only changes how it is drawn: letter case (the Big look) and where Two lines breaks.
// Times as the final video writes them (hundredths of a second). A line a hundredth long is at most one frame and
// comes from rounding: left out of both sides.
const cs = (t) => Math.round(t * 100) / 100;
const plain = (lines, look) => lines.map((l) => ({ from: cs(l.from), to: cs(l.to), text: (look === "two" ? l.text.replace(/\s+/g, "") : l.text.replace(/\s+/g, " ").trim()).toLowerCase() })).filter((l) => l.to - l.from > 0.015);

const TOLERANCE = { constants: 1e-9, segments: 0, subtitles: 0.0101, zoom: 4e-4, background: 2e-3, layouts: 2e-3, frames: 1e-6, banners: 1e-6, behind: 1e-3, front: 0.051, framing: 1e-6, logo: 2e-3, words: 1e-9, layout_file: 4.5, frame_back: 0.06, bounce: 0, wraps: 0, two_rows: 0, plan: 0.0101, heights: 1.01, graphics: 1e-6, lines: 0.051, draws: 1.01, topics: 1e-6, speaker: 0, joined: 0, slant: 0, rates: 0, export: 0 };
let failed = 0;
for (const name of Object.keys(cases)) {
	const answer = python[name];
	if (!answer || answer.error) {
		console.log(`FAIL  ${name.padEnd(11)} the video side stopped: ${answer?.error ?? "no answer"}`);
		failed++;
		continue;
	}
	const list = name === "constants" ? [null] : cases[name];
	const problems = [];
	for (let k = 0; k < list.length; k++) {
		try {
			let ours = web[name](list[k]);
			let theirs = name === "constants" ? answer.ok : answer.ok[k];
			if (name === "constants") theirs = { ...theirs, frameRatio: sorted(theirs.frameRatio) };
			if (name === "subtitles") [ours, theirs] = [plain(ours, list[k].look), plain(theirs, list[k].look)];
			if (name === "plan" && ours.lines) [ours, theirs] = [{ ...ours, lines: plain(ours.lines, list[k].look) }, { ...theirs, lines: plain(theirs.lines, list[k].look) }];
			const found = differ(ours, theirs, TOLERANCE[name]);
			if (found) problems.push(`case ${k}: ${found}`);
			if (found && process.env.SHOW) console.log(JSON.stringify({ k, in: list[k], web: ours, video: theirs }));
		} catch (err) {
			problems.push(`case ${k}: the web side stopped: ${err.message}`);
		}
	}
	console.log(`${problems.length ? "FAIL" : "ok  "}  ${name.padEnd(11)} ${problems.length ? `${problems.length} of ${list.length} cases differ` : `${list.length} cases the same`}`);
	for (const p of problems.slice(0, 3)) console.log(`        ${p.slice(0, 300)}`);
	if (problems.length) failed++;
}
console.log(failed ? `\n${failed} section(s) differ between the preview and the final video.` : "\nThe preview and the final video agree.");
process.exit(failed ? 1 : 0);
