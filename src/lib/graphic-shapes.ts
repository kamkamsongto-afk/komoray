// The outlines of the motion graphics (docs/motion-graphics.md). Every shape is a list of closed polygons with straight
// sides only, so the preview (an SVG path) and the final video (an ASS drawing) can draw the very same points. Nothing is
// random: the same style always gives the same points. The final video's twin is not written yet (modal_app/render.py).

export type Point = [number, number];
export type ArrowStyle = "classic" | "loop" | "hand" | "brush" | "curved" | "sharp" | "dashed";

export const ARROW_STYLES: Record<ArrowStyle, { name: string }> = {
	classic: { name: "Classic" },
	loop: { name: "Marker loop" }, // a felt-pen arrow with one loop on its way (coach 30 Nov)
	hand: { name: "Pointing hand" },
	brush: { name: "Brush" },
	curved: { name: "Curved" },
	sharp: { name: "Sharp" },
	dashed: { name: "Dashed" },
};

// An arrow is drawn pointing right, its middle at (0, 0), 1000 units from tail to tip; y grows downwards. All the
// shapes are our own drawings: none is traced from someone else's art.
export const ARROW_LENGTH = 1000;
// fill: painted in the arrow's colour, with the outline round it. marks: lines drawn on top in the outline's colour.
export type GraphicShape = { fill: Point[][]; marks: Point[][] };

// Rounded the same way as in render.py (js_round).
const tenth = (n: number) => Math.round(n * 10) / 10;
// Every polygon goes round the same way: where two overlap, the other way round would show as a hole.
const clockwise = (polygon: Point[]) => {
	const area = polygon.reduce((sum, [x, y], i) => {
		const [nx, ny] = polygon[(i + 1) % polygon.length];
		return sum + x * ny - nx * y;
	}, 0);
	return area >= 0 ? polygon : [...polygon].reverse();
};
const finish = (list: Point[][]): Point[][] => list.map((polygon) => clockwise(polygon.map(([x, y]): Point => [tenth(x), tenth(y)])));
const clockwiseAll = (list: Point[][]) => list.map(clockwise);
const solid = (...list: Point[][]): GraphicShape => ({ fill: finish(list), marks: [] });
// A straight shaft with a head on it: half its thickness, where the head's back corners are and how far out they reach.
const headed = (half: number, back: number, reach: number, neck = back): Point[] => [
	[-500, -half], [neck, -half], [back, -reach], [500, 0], [back, reach], [neck, half], [-500, half],
];
const bar = (from: number, to: number, half: number): Point[] => [[from, -half], [to, -half], [to, half], [from, half]];

// Points along a curve from a to d, drawn towards b and c (a cubic Bezier), `steps` pieces, without its first point.
const curve = (a: Point, b: Point, c: Point, d: Point, steps = 8): Point[] =>
	Array.from({ length: steps }, (_, i): Point => {
		const p = (i + 1) / steps;
		const q = 1 - p;
		return [q * q * q * a[0] + 3 * q * q * p * b[0] + 3 * q * p * p * c[0] + p * p * p * d[0], q * q * q * a[1] + 3 * q * q * p * b[1] + 3 * q * p * p * c[1] + p * p * p * d[1]];
	});

// The hand is drawn pointing up on a grid about 420 wide and 460 tall (its first finger, three curled fingers as
// bumps, the thumb out to the left, a round palm), then laid on its side so it points right with the thumb on top.
function hand(): GraphicShape {
	const half = (cx: number, cy: number, r: number): Point[] => Array.from({ length: 13 }, (_, i): Point => [cx - r * Math.cos((i * Math.PI) / 12), cy - r * Math.sin((i * Math.PI) / 12)]);
	const outline: Point[] = [
		[143, 286],
		...half(170, 68, 27), // up the first finger and over its end
		...half(224, 158, 27),
		...half(278, 183, 27),
		...half(332.5, 209, 27.5),
		[360, 318],
		...curve([360, 318], [360, 382], [318, 424], [250, 424]),
		[226, 424],
		...curve([226, 424], [182, 424], [150, 400], [124, 366]),
		[76, 296],
		...curve([76, 296], [48, 258], [66, 232], [90, 231]),
		...curve([90, 231], [110, 231], [122, 244], [143, 286], 6),
	];
	const line = (x: number, from: number, to: number): Point[] => [...half(x, from, 9), ...half(x, to, 9).map(([px, py]): Point => [2 * x - px, 2 * to - py])];
	const turn = (polygon: Point[]): Point[] => polygon.map(([x, y]): Point => [(232.5 - y) * (1000 / 383), (x - 212) * (1000 / 383)]);
	return { fill: finish([turn(outline)]), marks: finish([line(197, 150, 224), line(251, 176, 236), line(305, 202, 244)].map(turn)) };
}

// Numbers that look random and are the same every time, here and in render.py.
const dice = (seed: number) => () => (seed = (seed * 48271) % 2147483647) / 2147483647;

// One brush stroke from a to c, bending towards b: `hairs` bristles side by side. Where they are thin they show gaps,
// as a dry brush leaves them; where they swell they run together into solid paint. dry: how far along the stroke the
// bristles begin, each at its own place; loaded: where along it the paint runs solid.
function stroke(a: Point, b: Point, c: Point, width: (p: number) => number, hairs: number, dry: number, loaded: number, roll: () => number): Point[][] {
	const steps = 16;
	return Array.from({ length: hairs }, (_, k) => {
		const side = -0.86 + (1.72 * k) / (hairs - 1);
		const from = dry * roll() * (k % 2 ? 1 : 0.45);
		const wave = roll() * 6.283;
		const left: Point[] = [];
		const right: Point[] = [];
		for (let i = 0; i <= steps; i++) {
			const p = from + ((1 - from) * i) / steps;
			const q = 1 - p;
			const x = q * q * a[0] + 2 * q * p * b[0] + p * p * c[0];
			const y = q * q * a[1] + 2 * q * p * b[1] + p * p * c[1];
			const dx = 2 * q * (b[0] - a[0]) + 2 * p * (c[0] - b[0]);
			const dy = 2 * q * (b[1] - a[1]) + 2 * p * (c[1] - b[1]);
			const long = Math.hypot(dx, dy);
			const [nx, ny] = [-dy / long, dx / long];
			const wide = width(p);
			const at = side * wide + 0.05 * wide * Math.sin(p * 23 + wave);
			const thick = wide * (0.07 + 0.072 * Math.min(1, p / loaded)) * Math.min(1, 0.25 + (p - from) * 9);
			left.push([x + nx * (at + thick), y + ny * (at + thick)]);
			right.push([x + nx * (at - thick), y + ny * (at - thick)]);
		}
		return [...left, ...right.reverse()];
	});
}

// A painted arrow: a long sweep that starts dry and thin and ends loaded, and two strokes that meet in the point.
function brush(): GraphicShape {
	const roll = dice(20261129);
	const sweep = stroke([-490, -48], [-120, 196], [430, -74], (p) => 24 + 34 * Math.min(1, p / 0.7), 8, 0.2, 0.72, roll);
	const upper = stroke([150, -214], [330, -168], [478, -82], (p) => 34 + 14 * p, 9, 0.16, 0.42, roll);
	const lower = stroke([318, 226], [392, 78], [478, -80], (p) => 34 + 14 * p, 9, 0.16, 0.42, roll);
	const point: Point[] = [[500, -84], [468, -118], [420, -118], [396, -76], [414, -30], [466, -36]];
	// Flecks of paint along the dry end.
	const flecks = Array.from({ length: 16 }, (_, i): Point[] => {
		const p = 0.02 + 0.5 * roll();
		const q = 1 - p;
		const x = Math.max(-490, q * q * -490 + 2 * q * p * -120 + p * p * 430);
		const y = q * q * -48 + 2 * q * p * 196 + p * p * -74 + (i % 2 ? 1 : -1) * (34 + 34 * p + 16 * roll());
		const r = 3 + 6 * roll();
		return [[x - r * 1.6, y], [x, y - r * 0.7], [x + r * 1.2, y + r * 0.2], [x - r * 0.2, y + r * 0.7]];
	});
	const keep = (polygon: Point[]): Point[] => polygon.map(([x, y]): Point => [Math.min(500, Math.max(-500, x)), y]);
	return solid(...[...sweep, ...upper, ...lower, point, ...flecks].map(keep));
}

// A bent shaft that grows thicker, arriving at the head almost level, so the tip still points the way that was picked.
function curved(): GraphicShape {
	const [a, b, c]: Point[] = [[-478, 250], [-230, -50], [262, 0]];
	const steps = 28;
	const at = (t: number) => {
		const u = 1 - t;
		const p: Point = [u * u * a[0] + 2 * u * t * b[0] + t * t * c[0], u * u * a[1] + 2 * u * t * b[1] + t * t * c[1]];
		const d: Point = [2 * u * (b[0] - a[0]) + 2 * t * (c[0] - b[0]), 2 * u * (b[1] - a[1]) + 2 * t * (c[1] - b[1])];
		const long = Math.hypot(d[0], d[1]);
		return { p, along: [d[0] / long, d[1] / long] as Point };
	};
	const edge = (side: -1 | 1): Point[] =>
		Array.from({ length: steps + 1 }, (_, i): Point => {
			const { p, along } = at(i / steps);
			const half = 16 + 44 * (i / steps);
			return [p[0] - side * along[1] * half, p[1] + side * along[0] * half];
		});
	const { p, along } = at(1);
	const head: Point[] = [
		[p[0] - along[0] * 20 + along[1] * 168, p[1] - along[1] * 20 - along[0] * 168],
		[p[0] + along[0] * 238, p[1] + along[1] * 238],
		[p[0] - along[0] * 20 - along[1] * 168, p[1] - along[1] * 20 + along[0] * 168],
	];
	return solid([...edge(-1), ...edge(1).reverse()], head);
}

// A pen's stroke along a path, as flat pieces that overlap (all wound one way, so they paint as one): a four-cornered
// piece for each step and a round dab at each corner. share (0..1): how much of the way the pen has gone.
function inked(path: Point[], half: number, share: number, corners: number): Point[][] {
	const steps = path.slice(1).map((p, i) => Math.hypot(p[0] - path[i][0], p[1] - path[i][1]));
	const upTo = Math.min(1, Math.max(0, share)) * steps.reduce((a, b) => a + b, 0);
	if (upTo <= 0) return [];
	const dab = ([x, y]: Point): Point[] => Array.from({ length: corners }, (_, i): Point => [x + half * Math.cos((i * 2 * Math.PI) / corners), y + half * Math.sin((i * 2 * Math.PI) / corners)]);
	const out: Point[][] = [dab(path[0])];
	let gone = 0;
	for (let i = 0; i < steps.length && gone < upTo - 1e-6; i++) {
		const long = steps[i];
		if (long <= 1e-6) continue;
		const [a, b] = [path[i], path[i + 1]];
		const part = Math.min(1, (upTo - gone) / long);
		const end: Point = [a[0] + (b[0] - a[0]) * part, a[1] + (b[1] - a[1]) * part];
		const [nx, ny] = [(-(b[1] - a[1]) / long) * half, ((b[0] - a[0]) / long) * half];
		out.push([[a[0] + nx, a[1] + ny], [end[0] + nx, end[1] + ny], [end[0] - nx, end[1] - ny], [a[0] - nx, a[1] - ny]], dab(end));
		gone += long;
	}
	return out;
}

// The felt-pen arrow's two strokes: the shaft, going once round on its way, then the head in one movement.
const LOOP_SHAFT: Point[] = Array.from({ length: 49 }, (_, i): Point => {
	const t = i / 48;
	const turn = 2 * Math.PI * Math.min(1, Math.max(0, (t - 0.22) / 0.52));
	return [-474 + 948 * t + 150 * Math.sin(turn), 70 - 30 * t - 150 * (1 - Math.cos(turn))];
});
const LOOP_HEAD: Point[] = [[322, -92], [474, 40], [330, 196]];
const LOOP_HALF = 26;
const LOOP_SHAFT_SHARE = 0.72; // of the drawing's time; the head gets the rest

// Mirrored top to bottom, still wound the same way.
const flipped = (list: Point[][]) => list.map((polygon) => clockwise(polygon.map(([x, y]): Point => [x, y === 0 ? 0 : -y])));
const leftwards = (angle: number) => {
	const turned = ((angle % 360) + 360) % 360;
	return turned > 90 && turned < 270;
};

// The part of a polygon left of x = cut.
function leftOf(polygon: Point[], cut: number): Point[] {
	const out: Point[] = [];
	for (let i = 0; i < polygon.length; i++) {
		const [a, b] = [polygon[i], polygon[(i + 1) % polygon.length]];
		if (a[0] <= cut) out.push(a);
		if ((a[0] <= cut) !== (b[0] <= cut)) out.push([cut, a[1] + ((b[1] - a[1]) * (cut - a[0])) / (b[0] - a[0])]);
	}
	return out;
}

// The Draw appearance (coach 30 Nov: written by hand until it is an arrow), `p` (0..1) of the way through. pen: what the
// pen has traced, in the arrow's colour. fill: the arrow itself so far, `solid` of the way in, with its marks.
// - Marker loop is its own strokes, drawn in order.
// - Brush is painted from the tail to the tip.
// - The others: a pen traces their outline (three quarters of the time), then they fill in.
const TRACE_SHARE = 0.75;
const TRACE_HALF = 11;
export function arrowDrawing(style: ArrowStyle, angle: number, p: number): { pen: Point[][]; fill: Point[][]; marks: Point[][]; solid: number } {
	const whole = arrowShape(style, angle);
	if (p >= 1) return { pen: [], fill: whole.fill, marks: whole.marks, solid: 1 };
	if (style === "loop") {
		const so = finish([...inked(LOOP_SHAFT, LOOP_HALF, p / LOOP_SHAFT_SHARE, 12), ...inked(LOOP_HEAD, LOOP_HALF, (p - LOOP_SHAFT_SHARE) / (1 - LOOP_SHAFT_SHARE), 12)]);
		return { pen: [], fill: leftwards(angle) ? flipped(so) : so, marks: [], solid: 1 };
	}
	if (style === "brush") {
		const cut = -500 + 1000 * Math.max(0, p);
		return { pen: [], fill: whole.fill.map((polygon) => leftOf(polygon, cut)).filter((polygon) => polygon.length > 2), marks: [], solid: 1 };
	}
	const closed = whole.fill.map((polygon) => [...polygon, polygon[0]]);
	const lengths = closed.map((path) => path.slice(1).reduce((sum, q, i) => sum + Math.hypot(q[0] - path[i][0], q[1] - path[i][1]), 0));
	let left = Math.min(1, Math.max(0, p / TRACE_SHARE)) * lengths.reduce((a, b) => a + b, 0);
	const pen: Point[][] = [];
	for (let i = 0; i < closed.length && left > 0; i++) {
		pen.push(...inked(closed[i], TRACE_HALF, left / lengths[i], 8));
		left -= lengths[i];
	}
	const q = Math.min(1, Math.max(0, (p - TRACE_SHARE) / (1 - TRACE_SHARE)));
	const solid = q * q * (3 - 2 * q);
	return { pen: clockwiseAll(pen), fill: solid > 0 ? whole.fill : [], marks: solid > 0 ? whole.marks : [], solid };
}

// The outline pointing right, to be turned to `angle` (degrees, clockwise). A hand or a looped arrow that will point
// leftwards is mirrored first, so the thumb, and the loop, stay on top instead of turning upside down.
export function arrowShape(style: ArrowStyle, angle = 0): GraphicShape {
	const turned = ((angle % 360) + 360) % 360;
	switch (style) {
		case "classic":
			return solid(headed(55, 170, 175));
		case "loop": {
			const shape = solid(...inked(LOOP_SHAFT, LOOP_HALF, 1, 12), ...inked(LOOP_HEAD, LOOP_HALF, 1, 12));
			return leftwards(angle) ? { fill: flipped(shape.fill), marks: [] } : shape;
		}
		case "hand": {
			const shape = hand();
			if (turned <= 90 || turned >= 270) return shape;
			const mirror = (list: Point[][]) => list.map((polygon) => clockwise(polygon.map(([x, y]): Point => [x, y === 0 ? 0 : -y])));
			return { fill: mirror(shape.fill), marks: mirror(shape.marks) };
		}
		case "sharp":
			return solid(headed(36, 20, 215, 185)); // swept-back barbs
		case "dashed":
			return solid(bar(-500, -372, 46), bar(-288, -160, 46), bar(-76, 52, 46), [[128, -52], [180, -52], [180, -180], [500, 0], [180, 180], [180, 52], [128, 52]]);
		case "brush":
			return brush();
		case "curved":
			return curved();
	}
}

// Polygons as an SVG path (the preview).
export const svgPath = (list: Point[][]) => list.map((polygon) => `M${polygon.map(([x, y]) => `${x} ${y}`).join("L")}Z`).join("");
