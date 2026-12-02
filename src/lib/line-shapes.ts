// The Highlight lines (docs/motion-graphics.md, coach 29-30 Nov): a stroke across the video, as flat polygons, so the
// preview (an SVG path) and the final video (an ASS drawing) paint the very same shape at every instant. The twin is
// line_polygons in modal_app/render.py. Nothing is random. px of the final video, round the line's middle.
import type { Point } from "./graphic-shapes";

// Three kinds of thing to write with, four looks of each (coach 2 Dec). The pencils' grain is drawn as many thin
// strokes with gaps, from numbers fixed beforehand (dice), so it is flat polygons too. Paint and knife need pictures:
// a later round.
export type LineStyle =
	| "marker"
	| "marker-chisel"
	| "marker-highlight"
	| "marker-double"
	| "pencil-2b"
	| "pencil-ee"
	| "pencil-sketch"
	| "pencil-crayon"
	| "solid"
	| "nib"
	| "dash-square"
	| "dash-round";
export const LINE_STYLES: Record<LineStyle, { name: string; short: string }> = {
	marker: { name: "Round marker", short: "Round" },
	"marker-chisel": { name: "Chisel marker", short: "Chisel" },
	"marker-highlight": { name: "Highlighter", short: "Highlighter" },
	"marker-double": { name: "Double marker", short: "Double" },
	"pencil-2b": { name: "2B pencil", short: "2B" },
	"pencil-ee": { name: "EE pencil", short: "EE soft" },
	"pencil-sketch": { name: "Sketch pencil", short: "Sketch" },
	"pencil-crayon": { name: "Crayon", short: "Crayon" },
	solid: { name: "Straight", short: "Straight" },
	nib: { name: "Dip pen", short: "Dip pen" },
	"dash-square": { name: "Square dashes", short: "Square dashes" },
	"dash-round": { name: "Round dashes", short: "Round dashes" },
};
export type LineFamily = "marker" | "pencil" | "line";
export const LINE_FAMILIES: Record<LineFamily, { name: string; styles: LineStyle[] }> = {
	marker: { name: "Marker", styles: ["marker", "marker-chisel", "marker-highlight", "marker-double"] },
	pencil: { name: "Pencil", styles: ["pencil-2b", "pencil-ee", "pencil-sketch", "pencil-crayon"] },
	line: { name: "Line", styles: ["solid", "nib", "dash-square", "dash-round"] },
};
export const familyOf = (style: LineStyle) => (Object.keys(LINE_FAMILIES) as LineFamily[]).find((f) => LINE_FAMILIES[f].styles.includes(style)) ?? "marker";

// The newer styles, as strands side by side. All lengths are shares of the line's thickness. at: how far across from the
// middle. wide: the strand's width. tilt: how far it drifts across from one end to the other. round: round ends.
// slant: its ends cut aslant, like a flat tip's. taper: pointed ends, as a pencil's stroke. grain: broken into dashes,
// each [shortest, longest] long with a [shortest, longest] gap (a thin line's counted as GRAIN_SMALLEST thick, or the
// subtitle file of the final video grew past 60 MB for one crayon line), each one up to `shake` off its place and
// leaning across by up to `lean`.
type Strand = { at: number; wide: number; tilt?: number; round?: boolean; slant?: number; taper?: boolean; grain?: { dash: [number, number]; gap: [number, number]; shake: number; lean: number } };
const spread = (count: number, across: number, wide: number, grain: NonNullable<Strand["grain"]>): Strand[] =>
	Array.from({ length: count }, (_, i): Strand => ({ at: (i / (count - 1) - 0.5) * across, wide, taper: true, grain }));
const STRANDS: Partial<Record<LineStyle, Strand[]>> = {
	"marker-chisel": [{ at: 0, wide: 1.2, slant: 0.55 }],
	"marker-highlight": [{ at: 0, wide: 2.4, slant: 0.25 }],
	"marker-double": [
		{ at: -0.42, wide: 0.36, round: true },
		{ at: 0.42, wide: 0.36, round: true },
	],
	"pencil-2b": spread(6, 0.66, 0.17, { dash: [5, 16], gap: [0.05, 0.5], shake: 0.05, lean: 0.14 }),
	"pencil-ee": spread(9, 1.15, 0.2, { dash: [3, 11], gap: [0.05, 0.45], shake: 0.07, lean: 0.2 }),
	"pencil-sketch": [
		{ at: -0.32, wide: 0.17, tilt: 0.55, taper: true },
		{ at: 0.04, wide: 0.24, tilt: -0.18, taper: true },
		{ at: 0.34, wide: 0.14, tilt: -0.6, taper: true },
	],
	"pencil-crayon": spread(7, 1.15, 0.27, { dash: [1, 3.4], gap: [0.05, 0.55], shake: 0.1, lean: 0.24 }),
	solid: [{ at: 0, wide: 1 }],
};
const GRAIN_SMALLEST = 28; // px
const GRAIN_SEED = 20261202; // the same grain every time, in the preview and the video
const dice = (seed: number) => () => (seed = (seed * 48271) % 2147483647) / 2147483647;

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
	const strands = STRANDS[style];
	if (strands) return strandPolygons(strands, motion, long, thick, drawn);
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

function strandPolygons(strands: Strand[], motion: LineMotion, long: number, thick: number, drawn: number): Point[][] {
	const { points, total } = walk(linePath(motion, long, thick), false);
	if (total <= 0) return [];
	const shown = Math.min(1, drawn) * total;
	const [from, to] = motion === "rtl" ? [total - shown, total] : [0, shown];
	const unit = Math.max(thick, GRAIN_SMALLEST);
	const out: Point[][] = [];
	strands.forEach((strand, n) => {
		const roll = dice(GRAIN_SEED + n * 977);
		// The whole line's dashes are laid out first and only then cut to what is drawn, so the grain stays still while the
		// pen goes along it.
		let begins = 0;
		while (begins < total - 1e-6) {
			const first = begins;
			let ends = total;
			let shake = 0;
			let lean = 0;
			let next = total;
			if (strand.grain) {
				const { dash, gap } = strand.grain;
				ends = first + unit * (dash[0] + (dash[1] - dash[0]) * roll());
				next = ends + unit * (gap[0] + (gap[1] - gap[0]) * roll());
				shake = strand.grain.shake * (2 * roll() - 1);
				lean = strand.grain.lean * (2 * roll() - 1);
			}
			begins = next;
			const last = Math.min(total, ends);
			const a = Math.max(from, first);
			const b = Math.min(to, last);
			if (b - a <= 1e-6) continue;
			const half = (strand.wide * thick) / 2;
			const slant = (strand.slant ?? 0) * half;
			// How far from each end a pointed stroke reaches its full width.
			const point = strand.taper ? Math.min((last - first) * 0.3, unit * 1.6) : 0;
			const width = (at: number) => (point > 0 ? half * (0.2 + 0.8 * Math.max(0, Math.min(1, (at - first) / point, (last - at) / point))) : half);
			const across = (at: number) => (strand.at + shake + lean * ((at - first) / (last - first) - 0.5) + (strand.tilt ?? 0) * (at / total - 0.5)) * thick;
			const stops = [a, b, ...points.map((q) => q.at), ...(point > 0 ? [first + point, last - point] : [])]
				.filter((at) => at >= a && at <= b)
				.sort((x, y) => x - y)
				.filter((at, i, all) => i === 0 || at - all[i - 1] > 1e-6);
			const run = stops.map((at) => ({ at, p: pointAt(points, at) }));
			for (let i = 1; i < run.length; i++) {
				const [u, v] = [run[i - 1], run[i]];
				const reach = Math.hypot(v.p[0] - u.p[0], v.p[1] - u.p[1]);
				if (reach <= 1e-6) continue;
				const [dx, dy] = [(v.p[0] - u.p[0]) / reach, (v.p[1] - u.p[1]) / reach];
				const [nx, ny] = [-dy, dx];
				const [o0, o1] = [across(u.at), across(v.at)];
				const [w0, w1] = [width(u.at), width(v.at)];
				const [s0, s1] = [i === 1 ? slant : 0, i === run.length - 1 ? slant : 0];
				const p0: Point = [u.p[0] + nx * o0, u.p[1] + ny * o0];
				const p1: Point = [v.p[0] + nx * o1, v.p[1] + ny * o1];
				out.push(clockwise([[p0[0] + nx * w0 + dx * s0, p0[1] + ny * w0 + dy * s0], [p1[0] + nx * w1 + dx * s1, p1[1] + ny * w1 + dy * s1], [p1[0] - nx * w1 - dx * s1, p1[1] - ny * w1 - dy * s1], [p0[0] - nx * w0 - dx * s0, p0[1] - ny * w0 - dy * s0]]));
				if (strand.round) {
					if (i === 1) out.push(clockwise(disc(p0, half)));
					out.push(clockwise(disc(p1, half)));
				} else if (!strand.grain && i < run.length - 1) out.push(clockwise(disc(p1, w1))); // fills where the stroke turns
			}
		}
	});
	return out;
}
