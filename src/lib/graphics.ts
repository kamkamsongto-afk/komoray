// A motion graphic on the video (docs/motion-graphics.md): so far the arrows. Its movement is a few key moments with
// straight lines between them, so the preview and the final video (graphic_events in modal_app/render.py) work out the
// very same place and strength for every instant. Sizes in px of the final video; times in its seconds.
import { ARROW_LENGTH, ARROW_STYLES, type ArrowStyle, arrowShape, type Point } from "./graphic-shapes";
import { ARROW_TIMING, graphicRounds, type GraphicTiming, readTiming } from "./graphic-timing";

// fade: fades in and out where it is. slide: comes in from the video's edge, the way it points. bounce: keeps nudging.
export type GraphicAnim = "fade" | "slide" | "bounce";
export const GRAPHIC_ANIMS: Record<GraphicAnim, { name: string }> = { fade: { name: "Fade" }, slide: { name: "Slide in" }, bounce: { name: "Bounce" } };

// start / end: its strip on the Timeline. angle: degrees clockwise, 0 = pointing right. x / y: its middle, shares of the
// video's width / height. size: its length, share of the width. edge: the outline, px.
export type Graphic = {
	id: string;
	kind: "arrow";
	start: number;
	end: number;
	style: ArrowStyle;
	angle: number;
	x: number;
	y: number;
	size: number;
	color: string;
	edge: number;
	edgeColor: string;
	anim: GraphicAnim;
	timing: GraphicTiming;
};

// Same as GRAPHIC in render.py. bounce: how far it nudges back, share of its length; beat: seconds there and back.
export const GRAPHIC = { fade: 0.25, bounce: 0.12, beat: 0.6, size: { min: 0.05, max: 1.5 }, edge: { min: 0, max: 40 } };
// Slide in: [seconds after it starts, how much of the way is still to go].
const SLIDE: Point[] = [[0, 1], [0.12, 0.45], [0.24, 0.15], [0.4, 0]];
// Bounce: [share of a beat, share of the nudge].
const BEAT: Point[] = [[0, 0], [0.25, 0.7], [0.5, 1], [0.75, 0.7]];

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));
const centi = (t: number) => Math.round(t * 100) / 100; // subtitle files keep time to 1/100 s

// The value at t on a line through the keys [time, value], flat before the first and after the last.
function along(keys: Point[], t: number) {
	if (t <= keys[0][0]) return keys[0][1];
	for (let i = 1; i < keys.length; i++) {
		const [a, b] = [keys[i - 1], keys[i]];
		if (t < b[0]) return a[1] + ((b[1] - a[1]) * (t - a[0])) / (b[0] - a[0]);
	}
	return keys[keys.length - 1][1];
}

// How far behind its place (px, against the way it points) a sliding graphic starts: just wholly off the video.
export function slideReach(g: Pick<Graphic, "x" | "y" | "angle" | "size" | "edge">, width: number, height: number) {
	const out = g.size * width * 0.5 + g.edge;
	const turn = (g.angle * Math.PI) / 180;
	const reach = [
		[Math.cos(turn), g.x * width, width],
		[Math.sin(turn), g.y * height, height],
	].flatMap(([way, at, all]) => (way > 0.001 ? [(at + out) / way] : way < -0.001 ? [(all - at + out) / -way] : []));
	return Math.min(...reach);
}

export type GraphicKey = { t: number; opacity: number; back: number };

// One round's key moments, in order.
export function graphicKeys(g: Graphic, round: { from: number; to: number }, width: number, height: number): GraphicKey[] {
	const [from, to] = [centi(round.from), centi(round.to)];
	if (to <= from) return [];
	let strength: Point[];
	let back: Point[] = [[from, 0]];
	if (g.anim === "slide") {
		const reach = slideReach(g, width, height);
		strength = [[from, 1], [Math.max(from, centi(to - GRAPHIC.fade)), 1], [to, 0]];
		back = SLIDE.map(([after, share]): Point => [centi(from + after), reach * share]);
	} else {
		const half = (to - from) / 2;
		const peak = Math.min(1, half / GRAPHIC.fade);
		const ramp = Math.min(GRAPHIC.fade, half);
		strength = [[from, 0], [centi(from + ramp), peak], [centi(to - ramp), peak], [to, 0]];
		if (g.anim === "bounce") {
			const nudge = GRAPHIC.bounce * g.size * width;
			back = [];
			for (let beat = 0; from + beat * GRAPHIC.beat <= to; beat++)
				for (const [share, much] of BEAT) back.push([centi(from + (beat + share) * GRAPHIC.beat), nudge * much]);
		}
	}
	const times = [...new Set([from, to, ...strength.map((k) => k[0]), ...back.map((k) => k[0])])].filter((t) => t >= from && t <= to).sort((a, b) => a - b);
	return times.map((t) => ({ t, opacity: along(strength, t), back: along(back, t) }));
}

// Where it is at second t: how solid, and its middle in px. Null: not on screen.
export function graphicPose(g: Graphic, t: number, width: number, height: number) {
	for (const round of graphicRounds(g.start, g.end, g.timing)) {
		const keys = graphicKeys(g, round, width, height);
		if (!keys.length || t < keys[0].t || t >= keys[keys.length - 1].t) continue;
		const opacity = along(keys.map((k): Point => [k.t, k.opacity]), t);
		const back = along(keys.map((k): Point => [k.t, k.back]), t);
		const turn = (g.angle * Math.PI) / 180;
		return { opacity, x: g.x * width - Math.cos(turn) * back, y: g.y * height - Math.sin(turn) * back };
	}
	return null;
}

// Its polygons turned and sized, px from its middle.
export function graphicOutline(g: Pick<Graphic, "style" | "angle" | "size">, width: number) {
	const scale = (clamp(g.size, GRAPHIC.size.min, GRAPHIC.size.max) * width) / ARROW_LENGTH;
	const turn = (g.angle * Math.PI) / 180;
	const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
	const shape = arrowShape(g.style, g.angle);
	const place = (list: Point[][]) => list.map((polygon) => polygon.map(([x, y]): Point => [scale * (x * cos - y * sin), scale * (x * sin + y * cos)]));
	return { fill: place(shape.fill), marks: place(shape.marks) };
}

export const MAX_GRAPHICS = 20; // MAX_GRAPHICS in render.py
export const GRAPHIC_SECONDS = 6; // a new strip's length: two rounds with the usual timing

export const newArrow = (start: number, end: number): Graphic => ({
	id: crypto.randomUUID(),
	kind: "arrow",
	start,
	end,
	style: "classic",
	angle: 0,
	x: 0.5,
	y: 0.35,
	size: 0.35,
	color: "#FFE600",
	edge: 0,
	edgeColor: "#000000",
	anim: "fade",
	timing: ARROW_TIMING,
});

const HEX = /^#[0-9a-f]{6}$/i;
const within = (value: unknown, min: number, max: number, other: number, by: number) => (typeof value === "number" && Number.isFinite(value) ? Math.round(Math.min(max, Math.max(min, value)) * by) / by : other);

// Graphics sent by the browser, checked. Null if it isn't a list.
export function readGraphics(value: unknown): Graphic[] | null {
	if (!Array.isArray(value)) return null;
	const out: Graphic[] = [];
	for (const raw of value.slice(0, MAX_GRAPHICS) as Partial<Record<keyof Graphic, unknown>>[]) {
		if (raw?.kind !== "arrow") continue;
		const start = Number(raw.start);
		const end = Number(raw.end);
		if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end <= start) continue;
		const usual = newArrow(0, 1);
		const angle = within(raw.angle, -360000, 360000, 0, 10);
		out.push({
			id: String(raw.id ?? "").replace(/[^a-zA-Z0-9-]/g, "").slice(0, 40) || usual.id,
			kind: "arrow",
			start: Math.round(start * 100) / 100,
			end: Math.round(end * 100) / 100,
			style: typeof raw.style === "string" && Object.hasOwn(ARROW_STYLES, raw.style) ? (raw.style as ArrowStyle) : usual.style,
			angle: ((angle % 360) + 360) % 360,
			x: within(raw.x, 0, 1, usual.x, 1000),
			y: within(raw.y, 0, 1, usual.y, 1000),
			size: within(raw.size, GRAPHIC.size.min, GRAPHIC.size.max, usual.size, 1000),
			color: typeof raw.color === "string" && HEX.test(raw.color) ? raw.color.toUpperCase() : usual.color,
			edge: within(raw.edge, GRAPHIC.edge.min, GRAPHIC.edge.max, usual.edge, 1),
			edgeColor: typeof raw.edgeColor === "string" && HEX.test(raw.edgeColor) ? raw.edgeColor.toUpperCase() : usual.edgeColor,
			anim: typeof raw.anim === "string" && Object.hasOwn(GRAPHIC_ANIMS, raw.anim) ? (raw.anim as GraphicAnim) : usual.anim,
			timing: readTiming(raw.timing, ARROW_TIMING),
		});
	}
	return out;
}
