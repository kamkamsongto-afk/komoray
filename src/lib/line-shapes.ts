// The Highlight lines (docs/motion-graphics.md, coach 29-30 Nov): a stroke across the video, as flat polygons, so the
// preview (an SVG path) and the final video (an ASS drawing) paint the very same shape at every instant. The twin is
// line_polygons in modal_app/render.py. Nothing is random. px of the final video, round the line's middle.
import type { Point } from "./graphic-shapes";

// The solid styles. The textured ones the coach also listed (pencils, paint, knife) need pictures: a later round.
export type LineStyle = "marker" | "nib" | "dash-square" | "dash-round";
export const LINE_STYLES: Record<LineStyle, { name: string }> = {
	marker: { name: "Marker" },
	nib: { name: "Dip pen" },
	"dash-square": { name: "Square dashes" },
	"dash-round": { name: "Round dashes" },
};

// How it appears (coach's list). fade: the whole line comes in slowly. The others draw it, tip first: straight from one
// end, back and forth (scribble), or along a zigzag or a wave.
export type LineMotion = "fade" | "ltr" | "rtl" | "scribble" | "zigzag" | "wave";
export const LINE_MOTIONS: Record<LineMotion, { name: string }> = {
	ltr: { name: "Left → right" },
	rtl: { name: "Right → left" },
	fade: { name: "Slow fade" },
	scribble: { name: "Scribble" },
	zigzag: { name: "Zigzag" },
	wave: { name: "Wave" },
};

// Seconds the drawing takes (fade draws nothing: seconds its coming in takes). LINE_DRAW in render.py.
export const LINE_DRAW: Record<LineMotion, number> = { ltr: 0.5, rtl: 0.5, fade: 0.8, scribble: 0.9, zigzag: 0.7, wave: 0.7 };

// Corners of a round end or joint: fewer on a small one, where more can't be seen. Every dash has two, drawn again
// each frame of the final video, and a long thin dashed line made its subtitle file 90 MB (30 Nov).
const corners = (r: number) => (r <= 4 ? 6 : r <= 12 ? 8 : 12);
const NIB_THIN = 0.25; // a dip pen's width at its very ends, share of its middle
const PIECES = 24; // a stroke is cut at least this finely along its length, so a dip pen swells smoothly
const DASH_SMALLEST = 16; // px: a thinner line's dashes are as long as this one's

// The way the pen goes, px from the middle, before turning. long: end to end. thick: the line's width.
export function linePath(motion: LineMotion, long: number, thick: number): Point[] {
	const half = long / 2;
	if (motion === "zigzag") {
		const high = long * 0.03 + thick * 0.5;
		return Array.from({ length: 9 }, (_, i): Point => [-half + (long * i) / 8, i % 2 ? -high : high]);
	}
	if (motion === "wave") {
		const high = long * 0.03 + thick * 0.4;
		return Array.from({ length: 37 }, (_, i): Point => [-half + (long * i) / 36, -high * Math.sin((i * Math.PI) / 6)]);
	}
	if (motion === "scribble") {
		// Over and back five times, never quite along the same way: [share of the length from the left, thicks down].
		const turns: Point[] = [[0, 0.7], [0.98, -0.5], [0.05, -0.15], [1, 0.35], [0.02, 0.75], [0.95, -0.75]];
		return turns.map(([share, down]): Point => [-half + long * share, down * thick]);
	}
	return [[-half, 0], [half, 0]];
}

// Corners going the same way round (a polygon wound the other way would cut a hole where two overlap).
const clockwise = (polygon: Point[]) => {
	const area = polygon.reduce((sum, [x, y], i) => {
		const [nx, ny] = polygon[(i + 1) % polygon.length];
		return sum + x * ny - nx * y;
	}, 0);
	return area >= 0 ? polygon : [...polygon].reverse();
};
const disc = ([x, y]: Point, r: number): Point[] => Array.from({ length: corners(r) }, (_, i): Point => [x + r * Math.cos((i * 2 * Math.PI) / corners(r)), y + r * Math.sin((i * 2 * Math.PI) / corners(r))]);

// The path's corners with how far along each is, cut finely.
// fine: also cut into short pieces, for a width that changes along the way.
function walk(path: Point[], fine: boolean) {
	let total = 0;
	for (let i = 1; i < path.length; i++) total += Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]);
	const step = total / PIECES;
	const out: { at: number; p: Point }[] = [{ at: 0, p: path[0] }];
	let gone = 0;
	for (let i = 1; i < path.length; i++) {
		const [a, b] = [path[i - 1], path[i]];
		const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
		const pieces = fine ? Math.max(1, Math.ceil(long / step - 1e-9)) : 1;
		for (let k = 1; k <= pieces; k++) out.push({ at: gone + (long * k) / pieces, p: [a[0] + ((b[0] - a[0]) * k) / pieces, a[1] + ((b[1] - a[1]) * k) / pieces] });
		gone += long;
	}
	return { points: out, total: gone };
}

function pointAt(points: { at: number; p: Point }[], at: number): Point {
	for (let i = 1; i < points.length; i++) {
		const [a, b] = [points[i - 1], points[i]];
		if (at <= b.at) {
			const share = b.at > a.at ? Math.min(1, Math.max(0, (at - a.at) / (b.at - a.at))) : 0;
			return [a.p[0] + (b.p[0] - a.p[0]) * share, a.p[1] + (b.p[1] - a.p[1]) * share];
		}
	}
	return points[points.length - 1].p;
}

// The stroke's polygons with `drawn` (0..1) of it there: from its left end, or for Right → left from its right end.
export function linePolygons(style: LineStyle, motion: LineMotion, long: number, thick: number, drawn: number): Point[][] {
	if (drawn <= 0) return [];
	const { points, total } = walk(linePath(motion, long, thick), style === "nib");
	if (total <= 0) return [];
	const shown = Math.min(1, drawn) * total;
	const [from, to] = motion === "rtl" ? [total - shown, total] : [0, shown];
	const round = style !== "dash-square";
	const width = (at: number) => (style === "nib" ? (thick / 2) * (NIB_THIN + (1 - NIB_THIN) * Math.sqrt(Math.max(0, Math.sin((Math.PI * at) / total)))) : thick / 2);
	const unit = Math.max(thick, DASH_SMALLEST);
	// A dash and the space after it. A round dash's ends reach half a width past it, so its space is wider.
	const [dash, space] = style === "dash-square" ? [unit * 2.2, unit * 1.2] : style === "dash-round" ? [unit, unit * 2] : [total, 0];
	const out: Point[][] = [];
	for (let k = 0; k * (dash + space) < total - 1e-6; k++) {
		const a = Math.max(from, k * (dash + space));
		const b = Math.min(to, total, k * (dash + space) + dash);
		if (b - a <= 1e-6) continue;
		const inside = points.filter((q) => q.at > a + 1e-6 && q.at < b - 1e-6);
		const run = [{ at: a, p: pointAt(points, a) }, ...inside, { at: b, p: pointAt(points, b) }];
		for (let i = 1; i < run.length; i++) {
			const [u, v] = [run[i - 1], run[i]];
			const reach = Math.hypot(v.p[0] - u.p[0], v.p[1] - u.p[1]);
			if (reach <= 1e-6) continue;
			const [nx, ny] = [-(v.p[1] - u.p[1]) / reach, (v.p[0] - u.p[0]) / reach];
			const [w0, w1] = [width(u.at), width(v.at)];
			out.push(clockwise([[u.p[0] + nx * w0, u.p[1] + ny * w0], [v.p[0] + nx * w1, v.p[1] + ny * w1], [v.p[0] - nx * w1, v.p[1] - ny * w1], [u.p[0] - nx * w0, u.p[1] - ny * w0]]));
		}
		// Round joints where the stroke turns, and round ends but for the square dashes.
		for (let i = 0; i < run.length; i++) {
			const end = i === 0 || i === run.length - 1;
			if (end ? !round : false) continue;
			if (!end) {
				const [u, m, v] = [run[i - 1].p, run[i].p, run[i + 1].p];
				// Straight on: the two pieces already meet.
				if (Math.abs((m[0] - u[0]) * (v[1] - m[1]) - (m[1] - u[1]) * (v[0] - m[0])) < 1e-6 && (m[0] - u[0]) * (v[0] - m[0]) + (m[1] - u[1]) * (v[1] - m[1]) > 0) continue;
			}
			out.push(clockwise(disc(run[i].p, width(run[i].at))));
		}
	}
	return out;
}
