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

// An arrow is drawn pointing right, its middle at (0, 0), 1000 units from tail to tip; y grows downwards.
export const ARROW_LENGTH = 1000;

const tenth = (n: number) => Math.round(n * 10) / 10;
const points = (list: Point[]): Point[] => list.map(([x, y]) => [tenth(x), tenth(y)]);
// A straight shaft with a head on it: half its thickness, where the head's back corners are and how far out they reach.
const headed = (half: number, back: number, reach: number, neck = back): Point[] => [
	[-500, -half], [neck, -half], [back, -reach], [500, 0], [back, reach], [neck, half], [-500, half],
];
const bar = (from: number, to: number, half: number): Point[] => [[from, -half], [to, -half], [to, half], [from, half]];

// Painted strokes: a swinging shaft that swells from the tail, two strokes that meet at the tip, and two dry streaks
// off the tail. The strokes overlap, so all of them go round the same way (else the overlap would show as a hole).
function brush(): Point[][] {
	const steps = 40;
	const edge = (side: -1 | 1): Point[] =>
		Array.from({ length: steps + 1 }, (_, i): Point => {
			const t = i / steps;
			const x = -440 + 905 * t; // into the point of the head, so no gap is left there
			const middle = -46 * Math.sin(Math.PI * t); // a slight swing, as a hand makes
			const half = (12 + 50 * Math.sqrt(t)) * (t > 0.84 ? 1 - (t - 0.84) * 5 : 1);
			const ragged = 3.5 * Math.sin(i * 1.31 + side) + 2 * Math.sin(i * 3.07 + 2 * side);
			return [x, middle + side * (half + ragged)];
		});
	const shaft = [...edge(-1), ...edge(1).reverse()];
	const upper: Point[] = [[104, -226], [196, -196], [288, -148], [372, -100], [446, -52], [500, -4], [452, 26], [388, 2], [322, -46], [262, -98], [196, -156], [140, -196]];
	const lower: Point[] = [[500, -4], [458, 40], [386, 84], [306, 128], [226, 170], [128, 204], [176, 164], [238, 112], [296, 60], [356, 8], [430, -34]];
	const streaks: Point[][] = [
		[[-500, -46], [-420, -40], [-322, -41], [-250, -34], [-336, -26], [-428, -31]],
		[[-486, 34], [-408, 22], [-330, 17], [-398, 36], [-452, 42]],
	];
	return [shaft, upper, lower, ...streaks].map((polygon) => points(clockwise(polygon)));
}

const clockwise = (polygon: Point[]) => {
	const area = polygon.reduce((sum, [x, y], i) => {
		const [nx, ny] = polygon[(i + 1) % polygon.length];
		return sum + x * ny - nx * y;
	}, 0);
	return area >= 0 ? polygon : [...polygon].reverse();
};

// A long rounded bar from one point to another, `half` thick on each side: a finger.
function finger(from: Point, to: Point, half: number): Point[] {
	const lean = Math.atan2(to[1] - from[1], to[0] - from[0]);
	const round = (middle: Point, start: number): Point[] =>
		Array.from({ length: 13 }, (_, i): Point => [middle[0] + half * Math.cos(start + (i * Math.PI) / 12), middle[1] + half * Math.sin(start + (i * Math.PI) / 12)]);
	return [...round(to, lean - Math.PI / 2), ...round(from, lean + Math.PI / 2)];
}

// A hand pointing with its first finger: cuff, palm, thumb on top, three curled fingers. The thin gaps between the
// pieces draw the fingers.
function hand(): Point[][] {
	const cuff: Point[] = [[-500, -118], [-478, -134], [-382, -134], [-372, -122], [-372, 222], [-384, 236], [-478, 236], [-500, 220]];
	const palm: Point[] = [[-348, -112], [-262, -136], [-170, -150], [-40, -142], [-20, -18], [-20, 244], [-110, 258], [-240, 240], [-348, 196]];
	const pieces = [
		cuff,
		palm,
		finger([-170, -80], [438, -80], 62), // the pointing finger: its end is the tip, x = 500
		finger([-214, -112], [-34, -208], 48), // thumb
		finger([-110, 38], [132, 38], 44),
		finger([-110, 134], [106, 134], 41),
		finger([-120, 222], [50, 222], 36),
	];
	return pieces.map((polygon) => points(clockwise(polygon)));
}

// A bent shaft that grows thicker, arriving at the head almost level, so the tip still points the way that was picked.
function curved(): Point[][] {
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
	return [[...edge(-1), ...edge(1).reverse()], head].map(points);
}

// The outline pointing right, to be turned to `angle` (degrees, clockwise). A hand that will point leftwards is mirrored
// first, so its thumb stays on top instead of turning upside down.
export function arrowShape(style: ArrowStyle, angle = 0): Point[][] {
	const turned = ((angle % 360) + 360) % 360;
	if (style === "hand" && turned > 90 && turned < 270) return hand().map((polygon) => clockwise(polygon.map(([x, y]): Point => [x, y === 0 ? 0 : -y])));
	switch (style) {
		case "classic":
			return [headed(55, 170, 175)];
		case "hand":
			return hand();
		case "sharp":
			return [headed(36, 20, 215, 185)]; // swept-back barbs
		case "dashed":
			return [bar(-500, -372, 46), bar(-288, -160, 46), bar(-76, 52, 46), [[128, -52], [180, -52], [180, -180], [500, 0], [180, 180], [180, 52], [128, 52]]];
		case "brush":
			return brush();
		case "curved":
			return curved();
	}
}

// The shape as an SVG path (the preview).
export const svgPath = (shape: Point[][]) => shape.map((polygon) => `M${polygon.map(([x, y]) => `${x} ${y}`).join("L")}Z`).join("");
