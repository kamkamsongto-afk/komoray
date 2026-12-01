// A motion graphic on the video (docs/motion-graphics.md): the arrows (Pointer) and the Highlight lines. An arrow's
// movement is a few key moments with straight lines between them; a line is worked out for every frame. The preview and
// the final video (graphic_events in modal_app/render.py) get the very same shape, place and strength for every
// instant. Sizes in px of the final video; times in its seconds.
import { ARROW_LENGTH, ARROW_STYLES, type ArrowStyle, arrowDrawing, arrowShape, type Point } from "./graphic-shapes";
import { ARROW_TIMING, graphicRounds, type GraphicTiming, LINE_TIMING, readTiming } from "./graphic-timing";
import { type Fades, fadesOn, readFades } from "./fades";
import { LINE_DRAW, LINE_MOTIONS, LINE_STYLES, type LineMotion, linePolygons, type LineStyle } from "./line-shapes";
import { FPS } from "./timeline";
import { readTopics, type TopicsGraphic, topicsName } from "./topics";

// slide: comes in from the video's edge, the way it points. draw: written by hand until it is an arrow (coach 30 Nov,
// arrowDrawing). bounce: keeps nudging. reflect: stays where it is while a light passes over it (in place of the plain
// Fade, coach 29 Nov). Fading in and out has its own switches (lib/fades.ts).
export type GraphicAnim = "slide" | "draw" | "bounce" | "reflect";
export const GRAPHIC_ANIMS: Record<GraphicAnim, { name: string }> = { slide: { name: "Slide in" }, draw: { name: "Draw" }, bounce: { name: "Bounce" }, reflect: { name: "Reflect" } };
export const ARROW_DRAW = 0.9; // seconds Draw takes. Same as in render.py

// start / end: its strip on the Timeline. angle: degrees clockwise, 0 = pointing right. x / y: its middle, shares of the
// video's width / height. size: its length, share of the width. edge: the outline, px.
export type ArrowGraphic = {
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
} & Fades; // Fade in / Fade out switches

// A Highlight line. size: its length, share of the width. thick: px. opacity: how solid (a marker over words is read
// through). x / y, angle, timing: as an arrow's.
export type LineGraphic = {
	id: string;
	kind: "line";
	start: number;
	end: number;
	style: LineStyle;
	angle: number;
	x: number;
	y: number;
	size: number;
	thick: number;
	color: string;
	opacity: number;
	anim: LineMotion;
	timing: GraphicTiming;
} & Fades;

// Topics: a list of points shown as they are said (lib/topics.ts, coach 2 Dec).
export type Graphic = ArrowGraphic | LineGraphic | TopicsGraphic;
export const isArrow = (g: Graphic): g is ArrowGraphic => g.kind === "arrow";
export const isLine = (g: Graphic): g is LineGraphic => g.kind === "line";
export const isTopics = (g: Graphic): g is TopicsGraphic => g.kind === "topics";
export const graphicName = (g: Graphic) => (g.kind === "topics" ? topicsName(g) : g.kind === "line" ? LINE_STYLES[g.style].name : `${ARROW_STYLES[g.style].name} arrow`);

// Same as LINE in render.py.
export const LINE = { thick: { min: 2, max: 120 }, opacity: { min: 0.2, max: 1 } };

// Same as GRAPHIC in render.py. bounce: how far it nudges back, share of its length; beat: seconds there and back.
export const GRAPHIC = { fade: 0.25, bounce: 0.12, beat: 0.6, size: { min: 0.05, max: 1.5 }, edge: { min: 0, max: 40 } };
// Slide in: [seconds after it starts, how much of the way is still to go].
const SLIDE: Point[] = [[0, 1], [0.12, 0.45], [0.24, 0.15], [0.4, 0]];
// Bounce: [share of a beat, share of the nudge].
const BEAT: Point[] = [[0, 0], [0.25, 0.7], [0.5, 1], [0.75, 0.7]];
// Reflect, as SHINE in render.py. after: seconds into a round before the first pass, and kept free at its end; long: one
// pass; every: from one pass to the next. bands: [width, share of the graphic's own; how solid], the wide faint ones
// under the narrow bright one, which reads as light shading off.
export const SHINE = { after: 0.25, long: 0.8, every: 1.6, bands: [[0.64, 0.07], [0.54, 0.08], [0.45, 0.08], [0.36, 0.09], [0.28, 0.1], [0.2, 0.11], [0.13, 0.12], [0.07, 0.14]] as Point[] };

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
export function slideReach(g: Pick<ArrowGraphic, "x" | "y" | "angle" | "size" | "edge">, width: number, height: number) {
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
export function graphicKeys(g: ArrowGraphic, round: { from: number; to: number }, width: number, height: number): GraphicKey[] {
	const [from, to] = [centi(round.from), centi(round.to)];
	if (to <= from) return [];
	// Fading in and out, each by its switch; a round too short for both ramps is most solid halfway.
	const on = fadesOn(g);
	const room = on.in && on.out ? (to - from) / 2 : to - from;
	const peak = on.in || on.out ? Math.min(1, room / GRAPHIC.fade) : 1;
	const ramp = Math.min(GRAPHIC.fade, room);
	const strength: Point[] = [
		[from, on.in ? 0 : peak],
		...(on.in ? [[centi(from + ramp), peak] as Point] : []),
		...(on.out ? [[centi(to - ramp), peak] as Point] : []),
		[to, on.out ? 0 : peak],
	];
	let back: Point[] = [[from, 0]];
	if (g.anim === "slide") {
		const reach = slideReach(g, width, height);
		back = SLIDE.map(([after, share]): Point => [centi(from + after), reach * share]);
	} else if (g.anim === "bounce") {
		const nudge = GRAPHIC.bounce * g.size * width;
		back = [];
		for (let beat = 0; from + beat * GRAPHIC.beat <= to; beat++)
			for (const [share, much] of BEAT) back.push([centi(from + (beat + share) * GRAPHIC.beat), nudge * much]);
	}
	const times = [...new Set([from, to, ...strength.map((k) => k[0]), ...back.map((k) => k[0])])].filter((t) => t >= from && t <= to).sort((a, b) => a - b);
	return times.map((t) => ({ t, opacity: along(strength, t), back: along(back, t) }));
}

// Where it is at second t: how solid, and its middle in px. Null: not on screen. Draw stays in place and is worked out
// frame by frame (drawState).
export function graphicPose(g: ArrowGraphic, t: number, width: number, height: number) {
	if (g.anim === "draw") {
		const state = drawState(g, t);
		return state && { opacity: state.opacity, x: g.x * width, y: g.y * height };
	}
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

// The light's passes over one round of a Reflect graphic. end: where a pass is cut short; the light would be at its far
// side at from + SHINE.long.
export function shineSweeps(g: Pick<ArrowGraphic, "anim">, round: { from: number; to: number }) {
	const out: { from: number; end: number }[] = [];
	if (g.anim !== "reflect") return out;
	const last = centi(round.to - SHINE.after);
	for (let k = 0; ; k++) {
		const from = centi(round.from + SHINE.after + k * SHINE.every);
		const end = Math.min(last, centi(from + SHINE.long));
		if (end - from < 0.1) return out;
		out.push({ from, end });
	}
}

// Where one band of the light is, `p` of the way across (0 just before the graphic, 1 just past it): its left and right
// edge, px from the graphic's middle. left, right: the graphic's own edges.
export function shineBand(left: number, right: number, p: number, share: number): Point {
	const span = right - left;
	const widest = span * SHINE.bands[0][0];
	const middle = left - widest / 2 + p * (span + widest);
	return [middle - (span * share) / 2, middle + (span * share) / 2];
}

// The light's colour: white, or on a nearly white arrow (where white wouldn't show) a pale blue.
export function shineColor(color: string) {
	const n = parseInt(color.slice(1), 16);
	return 0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255) > 225 ? "#8FD0FF" : "#FFFFFF";
}

// The bands showing at second t, if the light is passing: [left, right, how solid].
export function graphicShine(g: ArrowGraphic, t: number, width: number) {
	for (const round of graphicRounds(g.start, g.end, g.timing)) {
		const pass = shineSweeps(g, { from: centi(round.from), to: centi(round.to) }).find((s) => t >= s.from && t < s.end);
		if (!pass) continue;
		const xs = graphicOutline(g, width).fill.flat().map((point) => point[0]);
		const [left, right] = [Math.min(...xs), Math.max(...xs)];
		return SHINE.bands.map(([share, solid]) => [...shineBand(left, right, (t - pass.from) / SHINE.long, share), solid]);
	}
	return null;
}

const smooth = (p: number) => {
	const q = Math.min(1, Math.max(0, p));
	return q * q * (3 - 2 * q);
};

// On the video's frame at second t, for what is drawn frame by frame: the seconds since this round began and how far
// the Fade switches let it show. Null: not on screen. The twin of frame_state in render.py.
function frameState(g: ArrowGraphic | LineGraphic, t: number) {
	const at = Math.floor(t * FPS + 1e-6) / FPS;
	const round = graphicRounds(g.start, g.end, g.timing).find((r) => at >= r.from - 1e-9 && at < r.to - 1e-9);
	if (!round) return null;
	const since = Math.max(0, at - round.from);
	const on = fadesOn(g);
	return { since, shown: (on.in ? Math.min(1, since / GRAPHIC.fade) : 1) * (on.out ? Math.min(1, (round.to - at) / GRAPHIC.fade) : 1) };
}

// A line on that frame: how much of it is drawn (0..1) and how solid it is (line_state in render.py).
export function lineState(g: LineGraphic, t: number) {
	const state = frameState(g, t);
	if (!state) return null;
	const drawn = g.anim === "fade" ? 1 : smooth(state.since / LINE_DRAW[g.anim]);
	return { drawn, opacity: g.opacity * (g.anim === "fade" ? smooth(state.since / LINE_DRAW.fade) : 1) * state.shown };
}

// A Draw arrow on that frame: how far the pen has got (0..1) and how solid it is (draw_state in render.py).
export function drawState(g: ArrowGraphic, t: number) {
	const state = frameState(g, t);
	return state && { drawn: smooth(state.since / ARROW_DRAW), opacity: state.shown };
}

// A Draw arrow's parts with the pen that far (arrowDrawing), turned and sized, px from its middle.
export function drawOutline(g: Pick<ArrowGraphic, "style" | "angle" | "size">, width: number, drawn: number) {
	const parts = arrowDrawing(g.style, g.angle, drawn);
	return { pen: placed(g, width, parts.pen), fill: placed(g, width, parts.fill), marks: placed(g, width, parts.marks), solid: parts.solid };
}

// Its polygons with that much drawn, turned, px from its middle.
export function lineOutline(g: Pick<LineGraphic, "style" | "anim" | "angle" | "size" | "thick">, width: number, drawn: number): Point[][] {
	const turn = (g.angle * Math.PI) / 180;
	const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
	const long = clamp(g.size, GRAPHIC.size.min, GRAPHIC.size.max) * width;
	return linePolygons(g.style, g.anim, long, g.thick, drawn).map((polygon) => polygon.map(([x, y]): Point => [x * cos - y * sin, x * sin + y * cos]));
}

// Where to put the video so a change to g can be seen: arrived and solid, in the round going on or the next one. Null:
// it is in view already. Changed while the video stood in a gap, or on its first fading frame, picking one style after
// another showed nothing, as if it could not be changed (coach 29 Nov).
export function momentToSee(g: ArrowGraphic | LineGraphic, now: number) {
	const rounds = graphicRounds(g.start, g.end, g.timing);
	// Seconds into a round by which it has arrived, and where to jump: a little after.
	const drawing = g.kind === "line" ? LINE_DRAW[g.anim] : g.anim === "draw" ? ARROW_DRAW : null;
	const [arrived, jump] = drawing === null ? [0.45, 0.65] : [drawing, drawing + 0.1];
	const solid = rounds.some((r) => now >= r.from + Math.min(arrived, (r.to - r.from) / 2) - 0.02 && now <= r.to - Math.min(GRAPHIC.fade, (r.to - r.from) / 2) + 0.02);
	const round = rounds.find((r) => r.to > now) ?? rounds[rounds.length - 1];
	return solid || !round ? null : centi(round.from + Math.min(jump, (round.to - round.from) / 2));
}

// An arrow's own polygons (pointing right, 1000 long) turned and sized, px from its middle.
function placed(g: Pick<ArrowGraphic, "angle" | "size">, width: number, list: Point[][]) {
	const scale = (clamp(g.size, GRAPHIC.size.min, GRAPHIC.size.max) * width) / ARROW_LENGTH;
	const turn = (g.angle * Math.PI) / 180;
	const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
	return list.map((polygon) => polygon.map(([x, y]): Point => [scale * (x * cos - y * sin), scale * (x * sin + y * cos)]));
}

// Its polygons turned and sized, px from its middle.
export function graphicOutline(g: Pick<ArrowGraphic, "style" | "angle" | "size">, width: number) {
	const shape = arrowShape(g.style, g.angle);
	return { fill: placed(g, width, shape.fill), marks: placed(g, width, shape.marks) };
}

export const MAX_GRAPHICS = 20; // MAX_GRAPHICS in render.py
export const GRAPHIC_SECONDS = 6; // a new strip's length: two rounds with the usual timing

export const newArrow = (start: number, end: number): ArrowGraphic => ({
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
	anim: "slide", // Reflect first puzzled people, who took the passing light for a wrong colour (coach 30 Nov)
	timing: ARROW_TIMING,
});

export const newLine = (start: number, end: number): LineGraphic => ({
	id: crypto.randomUUID(),
	kind: "line",
	start,
	end,
	style: "marker",
	angle: 0,
	x: 0.5,
	y: 0.6,
	size: 0.5,
	thick: 24,
	color: "#FFE600",
	opacity: 1,
	anim: "ltr",
	timing: LINE_TIMING,
	fadeIn: false, // drawing it is its way in
});

const HEX = /^#[0-9a-f]{6}$/i;
const within = (value: unknown, min: number, max: number, other: number, by: number) => (typeof value === "number" && Number.isFinite(value) ? Math.round(Math.min(max, Math.max(min, value)) * by) / by : other);

// Graphics sent by the browser, checked. Null if it isn't a list.
export function readGraphics(value: unknown): Graphic[] | null {
	if (!Array.isArray(value)) return null;
	const out: Graphic[] = [];
	type Raw = Partial<Record<keyof ArrowGraphic | keyof LineGraphic, unknown>>;
	for (const raw of value.slice(0, MAX_GRAPHICS) as Raw[]) {
		if (raw?.kind !== "arrow" && raw?.kind !== "line" && raw?.kind !== "topics") continue;
		const start = Number(raw.start);
		const end = Number(raw.end);
		if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end <= start) continue;
		if (raw.kind === "topics") {
			const id = String(raw.id ?? "").replace(/[^a-zA-Z0-9-]/g, "").slice(0, 40) || crypto.randomUUID();
			const shared = { id, start: Math.round(start * 100) / 100, end: Math.round(end * 100) / 100, x: within(raw.x, 0, 1, 0.5, 1000), y: within(raw.y, 0, 1, 0.4, 1000) };
			const topics = readTopics(raw as Record<string, unknown>, shared);
			if (topics) out.push(topics);
			continue;
		}
		const usual = raw.kind === "line" ? newLine(0, 1) : newArrow(0, 1);
		const angle = within(raw.angle, -360000, 360000, 0, 10);
		const shared = {
			id: String(raw.id ?? "").replace(/[^a-zA-Z0-9-]/g, "").slice(0, 40) || usual.id,
			start: Math.round(start * 100) / 100,
			end: Math.round(end * 100) / 100,
			angle: ((angle % 360) + 360) % 360,
			x: within(raw.x, 0, 1, usual.x, 1000),
			y: within(raw.y, 0, 1, usual.y, 1000),
			size: within(raw.size, GRAPHIC.size.min, GRAPHIC.size.max, usual.size, 1000),
			color: typeof raw.color === "string" && HEX.test(raw.color) ? raw.color.toUpperCase() : usual.color,
		};
		if (usual.kind === "line") {
			out.push({
				...shared,
				kind: "line",
				style: typeof raw.style === "string" && Object.hasOwn(LINE_STYLES, raw.style) ? (raw.style as LineStyle) : usual.style,
				thick: within(raw.thick, LINE.thick.min, LINE.thick.max, usual.thick, 1),
				opacity: within(raw.opacity, LINE.opacity.min, LINE.opacity.max, usual.opacity, 100),
				anim: typeof raw.anim === "string" && Object.hasOwn(LINE_MOTIONS, raw.anim) ? (raw.anim as LineMotion) : usual.anim,
				timing: readTiming(raw.timing, LINE_TIMING),
				...readFades(raw),
			});
			continue;
		}
		out.push({
			...shared,
			kind: "arrow",
			style: typeof raw.style === "string" && Object.hasOwn(ARROW_STYLES, raw.style) ? (raw.style as ArrowStyle) : usual.style,
			edge: within(raw.edge, GRAPHIC.edge.min, GRAPHIC.edge.max, usual.edge, 1),
			edgeColor: typeof raw.edgeColor === "string" && HEX.test(raw.edgeColor) ? raw.edgeColor.toUpperCase() : usual.edgeColor,
			anim: typeof raw.anim === "string" && Object.hasOwn(GRAPHIC_ANIMS, raw.anim) ? (raw.anim as GraphicAnim) : usual.anim,
			timing: readTiming(raw.timing, ARROW_TIMING),
			...readFades(raw),
		});
	}
	return out;
}
