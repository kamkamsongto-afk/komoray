// Topics (coach 2 Dec, "like Kallaway"): a list of up to TOPICS.max points drawn as one of six shapes, each point
// coming in when the speaker says its number ("ข้อ 1", "two", "3") with nobody moving anything on the Timeline.
// The twin is topics_frame / topics_events in modal_app/render.py: the same shapes, places, sizes and strength for every
// frame. When each point comes in (reveals) is worked out here only, from the words, and handed to the final video
// by api/render (withTopicReveals), so the number finding needs no twin.
// Sizes in px of the final video; times in its seconds.
import { type Fades, fadeLevel, readFades } from "./fades";
import type { Point } from "./graphic-shapes";
import { FPS, type Segment, toOutSeconds } from "./timeline";

export type TopicLayout = "cards" | "bars" | "pyramid" | "funnel" | "ring" | "path";
export type TopicMotion = "pop" | "slide" | "rise";
export type TopicTiming = "said" | "even";

// The six ready-made looks (coach: pyramid, cone, circle, bar chart ...): each picks its own colours and movement, which
// can then be changed.
export const TOPIC_LAYOUTS: Record<TopicLayout, { name: string; note: string; color: string; ink: string; accent: string; motion: TopicMotion }> = {
	cards: { name: "Cards", note: "A stack of cards, the one being talked about lit up", color: "#FFFFFF", ink: "#111111", accent: "#FFE600", motion: "pop" },
	bars: { name: "Bar chart", note: "Bars that grow, each longer than the last", color: "#FFFFFF", ink: "#111111", accent: "#3FA7E1", motion: "slide" },
	pyramid: { name: "Pyramid", note: "Steps from the top down, widening", color: "#FFFFFF", ink: "#111111", accent: "#FF8A3D", motion: "rise" },
	funnel: { name: "Funnel", note: "Wide at the top, narrowing down", color: "#FFFFFF", ink: "#111111", accent: "#4ADE80", motion: "pop" },
	ring: { name: "Circle", note: "Dots round a circle, the point being talked about in the middle", color: "#FFFFFF", ink: "#111111", accent: "#FFE600", motion: "pop" },
	path: { name: "Path", note: "A road of points, the line growing to each one", color: "#FFFFFF", ink: "#111111", accent: "#FF4D8D", motion: "slide" },
};
export const TOPIC_MOTIONS: Record<TopicMotion, { name: string; note: string }> = {
	pop: { name: "Pop", note: "Springs up to its size" },
	slide: { name: "Slide in", note: "Shoots in from the left" },
	rise: { name: "Rise", note: "Rises softly into place" },
};

// Same as TOPICS in render.py. enter: seconds a point takes to come in. lead: it starts this long before the number is
// said, so it has landed as it is heard. text: px of the topic's letters.
export const TOPICS = { max: 10, maxText: 40, size: { min: 0.4, max: 1 }, text: { min: 24, max: 90 }, enter: 0.4, fade: 0.25, lead: 0.1 };

// start / end: its strip. x / y: its middle, shares of the video. size: its width, share of the video's width.
// color: the shapes; ink: letters on them; accent: the point being talked about. dim: the ones before it fade back.
// reveals: when each point comes in, filled in for drawing (withTopicReveals), never saved.
export type TopicsGraphic = {
	id: string;
	kind: "topics";
	start: number;
	end: number;
	layout: TopicLayout;
	motion: TopicMotion;
	topics: string[];
	x: number;
	y: number;
	size: number;
	text: number;
	color: string;
	ink: string;
	accent: string;
	when: TopicTiming;
	dim: boolean;
	reveals?: number[];
} & Fades;

export const newTopics = (start: number, end: number, layout: TopicLayout = "cards"): TopicsGraphic => {
	const look = TOPIC_LAYOUTS[layout];
	return { id: crypto.randomUUID(), kind: "topics", start, end, layout, motion: look.motion, topics: ["First point", "Second point", "Third point"], x: 0.5, y: 0.4, size: 0.86, text: 60, color: look.color, ink: look.ink, accent: look.accent, when: "said", dim: true };
};
export const topicsName = (g: Pick<TopicsGraphic, "layout">) => `${TOPIC_LAYOUTS[g.layout].name} list`;

const HEX = /^#[0-9a-fA-F]{6}$/;
const within = (n: unknown, min: number, max: number, other: number, steps: number) => {
	const v = typeof n === "number" && Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : other;
	return Math.round(v * steps) / steps;
};
export const cleanTopic = (text: unknown) =>
	String(text ?? "")
		.replace(/[\n\r\t]/g, " ")
		.replace(/[{}\\]/g, "") // marks the subtitle file would read as its own
		.slice(0, TOPICS.maxText);

// One saved Topics graphic with every value inside its limits (start / end and id already checked by readGraphics).
export function readTopics(raw: Record<string, unknown>, shared: { id: string; start: number; end: number; x: number; y: number }): TopicsGraphic | null {
	const topics = (Array.isArray(raw.topics) ? raw.topics : []).slice(0, TOPICS.max).map(cleanTopic);
	if (!topics.length) return null;
	const layout = typeof raw.layout === "string" && Object.hasOwn(TOPIC_LAYOUTS, raw.layout) ? (raw.layout as TopicLayout) : "cards";
	const look = TOPIC_LAYOUTS[layout];
	const colour = (c: unknown, other: string) => (typeof c === "string" && HEX.test(c) ? c.toUpperCase() : other);
	return {
		id: shared.id,
		kind: "topics",
		start: shared.start,
		end: shared.end,
		layout,
		motion: typeof raw.motion === "string" && Object.hasOwn(TOPIC_MOTIONS, raw.motion) ? (raw.motion as TopicMotion) : look.motion,
		topics,
		x: shared.x,
		y: shared.y,
		size: within(raw.size, TOPICS.size.min, TOPICS.size.max, 0.86, 1000),
		text: within(raw.text, TOPICS.text.min, TOPICS.text.max, 60, 1),
		color: colour(raw.color, look.color),
		ink: colour(raw.ink, look.ink),
		accent: colour(raw.accent, look.accent),
		when: raw.when === "even" ? "even" : "said",
		dim: raw.dim !== false,
		...readFades(raw),
	};
}

// ---- when each point comes in ----

const THAI_NUMBERS = ["หนึ่ง", "สอง", "สาม", "สี่", "ห้า", "หก", "เจ็ด", "แปด", "เก้า", "สิบ"];
const EN_NUMBERS = ["one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
const EN_ORDINALS = ["first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth"];
// Words said before a number that point at a list ("ข้อ 2", "ที่สาม", "number 4"): taken off before reading the number.
const LEADS = /^(ข้อที่|ข้อ|อันดับที่|อันดับ|อันที่|ที่|เรื่องที่|ขั้นที่|ขั้นตอนที่|number|no|step|tip|point|#)/;

// The point number a spoken word is, or null. Only a whole word (Thai is said in words: "สามารถ" is not 3).
export function spokenNumber(word: string): number | null {
	let t = word.toLowerCase().replace(/[\s.,!?:;()"'“”‘’]/g, "");
	t = t.replace(LEADS, "");
	if (!t) return null;
	const digits = t.match(/^(\d{1,2})(st|nd|rd|th)?$/);
	if (digits) {
		const n = Number(digits[1]);
		return n >= 1 && n <= TOPICS.max ? n : null;
	}
	for (const list of [THAI_NUMBERS, EN_NUMBERS, EN_ORDINALS]) {
		const k = list.indexOf(t);
		if (k >= 0) return k + 1;
	}
	return null;
}

const centi = (t: number) => Math.round(t * 100) / 100;

// Evenly over the strip: the first one almost at once.
function evenly(g: Pick<TopicsGraphic, "start" | "end">, n: number) {
	const span = Math.max(0.2, g.end - g.start);
	return Array.from({ length: n }, (_, i) => centi(g.start + Math.min(0.2, span * 0.05) + (span * 0.85 * i) / n));
}

// words: what is said, as the script shows it (times of the original video; gone: cut). Each point comes in on the
// first time its number is said after the one before came in; a number never said is spaced evenly between its
// neighbours that were, so the order always holds.
// When each point's number is first said (after the one before), or null where it never is.
export function topicHeard(g: Pick<TopicsGraphic, "start" | "end" | "topics">, words: { text: string; start: number; gone?: boolean }[], segments: Segment[]): (number | null)[] {
	const n = g.topics.length;
	const kept = (t: number) => segments.some((s) => t * FPS >= s.trim && t * FPS < s.trim + s.frames);
	const said = words
		.filter((w) => !w.gone && kept(w.start))
		.map((w) => ({ at: toOutSeconds(w.start, segments), k: spokenNumber(w.text) }))
		.filter((w) => w.k !== null && w.at >= g.start - 0.05 && w.at < g.end)
		.sort((a, b) => a.at - b.at);
	const found: (number | null)[] = [];
	let after = g.start - 0.05;
	for (let i = 0; i < n; i++) {
		const hit = said.find((w) => w.k === i + 1 && w.at >= after);
		found.push(hit ? hit.at : null);
		if (hit) after = hit.at + 0.2;
	}
	return found;
}

export function topicReveals(g: Pick<TopicsGraphic, "start" | "end" | "topics" | "when">, words: { text: string; start: number; gone?: boolean }[] | null, segments: Segment[]): number[] {
	const n = g.topics.length;
	if (g.when === "even" || !words) return evenly(g, n);
	const found = topicHeard(g, words, segments).map((t) => (t === null ? null : Math.max(g.start, t - TOPICS.lead)));
	// The ones never said, evenly between what is known on either side.
	const out = [...found];
	for (let i = 0; i < n; i++) {
		if (out[i] !== null) continue;
		let j = i;
		while (j < n && out[j] === null) j++;
		const from = i === 0 ? g.start : (out[i - 1] as number);
		const to = Math.max(from, j < n ? (out[j] as number) : g.end - 0.2);
		const m = j - i;
		// The first point never said comes in at the start; others between the ones on either side.
		for (let k = i; k < j; k++) out[k] = i === 0 ? from + ((to - from) * (k - i)) / m : from + ((to - from) * (k - i + 1)) / (m + 1);
		i = j - 1;
	}
	let last = -Infinity;
	return out.map((t) => {
		const at = centi(Math.min(g.end - 0.1, Math.max(g.start, t as number, last + 0.15)));
		last = at;
		return at;
	});
}

// The graphics as drawn: each Topics graphic with its reveals (the preview, and api/render for the final video).
export function withTopicReveals<G extends { kind: string }>(graphics: G[] | undefined, words: { text: string; start: number; gone?: boolean }[] | null, segments: Segment[]): G[] {
	return (graphics ?? []).map((g) => (g.kind === "topics" ? { ...g, reveals: topicReveals(g as unknown as TopicsGraphic, words, segments) } : g));
}

// ---- what is on a frame ----

export type TopicShape = { id: string; points: Point[]; color: string; opacity: number };
export type TopicText = { id: string; text: string; x: number; y: number; size: number; scale: number; color: string; opacity: number; anchor: "center" | "left" };
export type TopicsFrame = { shapes: TopicShape[]; texts: TopicText[] };

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));
const cubic = (p: number) => 1 - (1 - p) ** 3;
const back = (p: number) => 1 + 2.70158 * (p - 1) ** 3 + 1.70158 * (p - 1) ** 2;
const ROUND = 6; // corners on each round corner
const CIRCLE = 32; // corners of a circle

function roundRect(cx: number, cy: number, w: number, h: number, r: number): Point[] {
	const rr = Math.min(r, w / 2, h / 2);
	const out: Point[] = [];
	const corners: [number, number, number][] = [
		[cx + w / 2 - rr, cy - h / 2 + rr, -90],
		[cx + w / 2 - rr, cy + h / 2 - rr, 0],
		[cx - w / 2 + rr, cy + h / 2 - rr, 90],
		[cx - w / 2 + rr, cy - h / 2 + rr, 180],
	];
	for (const [x, y, from] of corners) {
		for (let k = 0; k <= ROUND; k++) {
			const a = ((from + (90 * k) / ROUND) * Math.PI) / 180;
			out.push([x + rr * Math.cos(a), y + rr * Math.sin(a)]);
		}
	}
	return out;
}
const circle = (cx: number, cy: number, r: number): Point[] => Array.from({ length: CIRCLE }, (_, k): Point => [cx + r * Math.cos((2 * Math.PI * k) / CIRCLE), cy + r * Math.sin((2 * Math.PI * k) / CIRCLE)]);

// How a point stands `since` seconds after it came in: grown (scale, about its middle), moved, and how solid.
function arrival(motion: TopicMotion, since: number, width: number, height: number) {
	const p = clamp(since / TOPICS.enter, 0, 1);
	if (motion === "pop") return { scale: 0.5 + 0.5 * back(p), dx: 0, dy: 0, opacity: clamp(since / 0.12, 0, 1), grow: cubic(p) };
	if (motion === "slide") return { scale: 1, dx: -width * 0.35 * (1 - cubic(p)), dy: 0, opacity: clamp(since / 0.15, 0, 1), grow: cubic(p) };
	return { scale: 1, dx: 0, dy: height * 0.04 * (1 - cubic(p)), opacity: cubic(p), grow: cubic(p) };
}

// Everything the graphic shows on the frame at second t of the final video (the frame it falls in), in drawing order.
export function topicsFrame(g: TopicsGraphic, t: number, width: number, height: number): TopicsFrame {
	const at = Math.floor(t * FPS + 1e-6) / FPS;
	const shapes: TopicShape[] = [];
	const texts: TopicText[] = [];
	if (at < g.start - 1e-9 || at >= g.end - 1e-9) return { shapes, texts };
	const whole = fadeLevel(g, at, TOPICS.fade);
	if (whole <= 0) return { shapes, texts };
	const n = g.topics.length;
	const reveals = g.reveals && g.reveals.length === n ? g.reveals : evenly(g, n);
	let current = -1;
	for (let i = 0; i < n; i++) if (reveals[i] <= at + 1e-9) current = i;
	const cx = g.x * width;
	const cy = g.y * height;
	const wide = g.size * width;
	const ts = g.text;
	const rh = ts * 1.9; // a row
	const gap = rh * 0.22;
	const left = cx - wide / 2;
	// A point's place on the frame: its parts moved about its middle (mx, my) by its arrival.
	const pose = (i: number) => {
		const since = at - reveals[i];
		if (since < -1e-9) return null;
		const a = arrival(g.motion, since, width, height);
		const dimmed = g.dim && i < current ? 0.5 : 1;
		return { ...a, opacity: a.opacity * dimmed * whole };
	};
	const move = (points: Point[], mx: number, my: number, a: { scale: number; dx: number; dy: number }): Point[] => points.map(([x, y]): Point => [mx + a.scale * (x - mx) + a.dx, my + a.scale * (y - my) + a.dy]);
	const text = (id: string, words: string, x: number, y: number, size: number, color: string, opacity: number, anchor: "center" | "left", mx: number, my: number, a: { scale: number; dx: number; dy: number }) => {
		if (!words.trim() || opacity <= 0) return;
		texts.push({ id, text: words, x: mx + a.scale * (x - mx) + a.dx, y: my + a.scale * (y - my) + a.dy, size, scale: a.scale, color, opacity, anchor });
	};
	const shape = (id: string, points: Point[], color: string, opacity: number) => {
		if (opacity > 0) shapes.push({ id, points, color, opacity });
	};
	const rowY = (i: number, step: number, tall: number) => cy - (n * tall + (n - 1) * (step - tall)) / 2 + i * step + tall / 2;

	if (g.layout === "cards" || g.layout === "path") {
		const path = g.layout === "path";
		const node = left + rh * 0.4;
		if (path) {
			// The road: faint all the way, solid up to the point being talked about.
			const top = rowY(0, rh + gap, rh);
			const bottom = rowY(n - 1, rh + gap, rh);
			const thick = Math.max(4, ts * 0.16);
			shape("road", roundRect(node, (top + bottom) / 2, thick, bottom - top, thick / 2), g.color, 0.35 * whole);
			if (current >= 0) {
				const a = pose(current)!;
				const reach = rowY(Math.max(0, current - 1), rh + gap, rh) + (rowY(current, rh + gap, rh) - rowY(Math.max(0, current - 1), rh + gap, rh)) * (current === 0 ? 1 : a.grow);
				if (reach > top) shape("road-lit", roundRect(node, (top + reach) / 2, thick, reach - top, thick / 2), g.accent, whole);
			}
		}
		for (let i = 0; i < n; i++) {
			const a = pose(i);
			if (!a) continue;
			const y = rowY(i, rh + gap, rh);
			const lit = i === current;
			if (path) {
				const r = rh * 0.3;
				shape(`dot${i}`, move(circle(node, y, r), node, y, a), lit ? g.accent : g.color, a.opacity);
				text(`num${i}`, String(i + 1), node, y, ts * 0.8, g.ink, a.opacity, "center", node, y, a);
				text(`txt${i}`, g.topics[i], node + rh * 0.62, y, ts, g.color, a.opacity, "left", node, y, a);
			} else {
				shape(`card${i}`, move(roundRect(cx, y, wide, rh, rh * 0.3), cx, y, a), lit ? g.accent : g.color, a.opacity);
				const bx = left + rh * 0.5;
				shape(`badge${i}`, move(circle(bx, y, rh * 0.34), cx, y, a), g.ink, a.opacity);
				text(`num${i}`, String(i + 1), bx, y, ts * 0.8, lit ? g.accent : g.color, a.opacity, "center", cx, y, a);
				text(`txt${i}`, g.topics[i], left + rh * 0.95, y, ts, g.ink, a.opacity, "left", cx, y, a);
			}
		}
	} else if (g.layout === "bars") {
		for (let i = 0; i < n; i++) {
			const a = pose(i);
			if (!a) continue;
			const y = rowY(i, rh + gap, rh);
			const long = wide * (0.42 + (0.58 * (i + 1)) / n) * Math.max(0.02, a.grow);
			const still = { scale: 1, dx: a.dx, dy: a.dy };
			shape(`bar${i}`, move(roundRect(left + long / 2, y, long, rh, rh * 0.18), left, y, still), i === current ? g.accent : g.color, a.opacity);
			text(`txt${i}`, `${i + 1}. ${g.topics[i]}`, left + ts * 0.6, y, ts, g.ink, a.opacity, "left", left, y, still);
		}
	} else if (g.layout === "pyramid" || g.layout === "funnel") {
		const band = rh;
		const step = band + rh * 0.12;
		const total = n * band + (n - 1) * (step - band);
		const top = cy - total / 2;
		const narrow = 0.34;
		const widthAt = (y: number) => {
			const f = clamp((y - top) / total, 0, 1);
			return wide * (g.layout === "pyramid" ? narrow + (1 - narrow) * f : 1 - (1 - narrow) * f);
		};
		for (let i = 0; i < n; i++) {
			const a = pose(i);
			if (!a) continue;
			const y0 = top + i * step;
			const y1 = y0 + band;
			const [w0, w1] = [widthAt(y0), widthAt(y1)];
			const y = (y0 + y1) / 2;
			shape(`band${i}`, move([[cx - w0 / 2, y0], [cx + w0 / 2, y0], [cx + w1 / 2, y1], [cx - w1 / 2, y1]], cx, y, a), i === current ? g.accent : g.color, a.opacity);
			text(`txt${i}`, g.topics[i], cx, y, ts, g.ink, a.opacity, "center", cx, y, a);
		}
	} else {
		// ring: dots round a disc, the point being talked about written in the disc.
		const R = wide * 0.42;
		const rd = clamp(Math.min(R * 0.13, ((2 * Math.PI * R) / n) * 0.3), 8, 80);
		shape("disc", circle(cx, cy, R * 0.74), g.color, whole);
		for (let i = 0; i < n; i++) {
			const turn = -Math.PI / 2 + (2 * Math.PI * i) / n;
			const [x, y] = [cx + R * Math.cos(turn), cy + R * Math.sin(turn)];
			const a = pose(i);
			if (!a) {
				shape(`dot${i}`, circle(x, y, rd), g.color, 0.3 * whole);
				continue;
			}
			const still = { scale: a.scale, dx: 0, dy: 0 };
			shape(`dot${i}`, move(circle(x, y, rd), x, y, still), i === current ? g.accent : g.color, Math.max(0.3 * whole, a.opacity));
			text(`num${i}`, String(i + 1), x, y, rd * 1.1, g.ink, Math.max(0.3 * whole, a.opacity), "center", x, y, still);
		}
		if (current >= 0) {
			const a = pose(current)!;
			const solid = clamp((at - reveals[current]) / 0.12, 0, 1) * whole;
			const still = { scale: a.scale, dx: 0, dy: 0 };
			text("big", String(current + 1), cx, cy - ts * 0.9, ts * 2.4, g.ink, solid, "center", cx, cy, still);
			text("now", g.topics[current], cx, cy + ts * 0.9, ts, g.ink, solid, "center", cx, cy, still);
		}
	}
	return { shapes, texts };
}
