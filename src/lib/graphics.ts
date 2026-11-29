// A motion graphic on the video (docs/motion-graphics.md): so far the arrows. Its movement is a few key moments with
// straight lines between them, so the preview and the final video (graphic_events in modal_app/render.py) work out the
// very same place and strength for every instant. Sizes in px of the final video; times in its seconds.
import { ARROW_LENGTH, type ArrowStyle, arrowShape, type Point } from "./graphic-shapes";
import { graphicRounds, type GraphicTiming } from "./graphic-timing";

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
