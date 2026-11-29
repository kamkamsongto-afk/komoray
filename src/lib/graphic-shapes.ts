// The outlines of the motion graphics (docs/motion-graphics.md). Every shape is a list of closed polygons with straight
// sides only, so the preview (an SVG path) and the final video (an ASS drawing) can draw the very same points. Nothing is
// random: the same style always gives the same points. The final video's twin is not written yet (modal_app/render.py).

export type Point = [number, number];
export type ArrowStyle = "classic" | "hand" | "brush" | "curved" | "sharp" | "dashed";

export const ARROW_STYLES: Record<ArrowStyle, { name: string }> = {
	classic: { name: "Classic" },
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

// The outline pointing right, to be turned to `angle` (degrees, clockwise). A hand that will point leftwards is mirrored
// first, so its thumb stays on top instead of turning upside down.
export function arrowShape(style: ArrowStyle, angle = 0): GraphicShape {
	const turned = ((angle % 360) + 360) % 360;
	switch (style) {
		case "classic":
			return solid(headed(55, 170, 175));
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
