// Komoray's ray (coach 5 Dec: the name comes from the ray, the fish), as one shape for every picture that draws it:
// the Connect your AI picture and the one gliding behind the studio panel on the home page.
// u runs across the wings (-1 left tip, 1 right tip), v from the front edge (0) to the back edge (1).
// The front and back edges meet at the tips; the wings flap from the body out, the body stays almost still.
export type V3 = [number, number, number];

const lead = (u: number) => 0.5 - 0.62 * Math.pow(Math.abs(u), 1.9); // a round front, like the fish
const trail = (u: number) => -0.42 + 0.3 * Math.pow(Math.abs(u), 1.6);

/** A point on the wing, flat in x-z with the nose toward +z, 1.2 wide each side; flap 1 = the usual beat. */
export function rayPoint(u: number, v: number, t: number, flap = 1, speed = 1.6): V3 {
	const x = 1.2 * u;
	const z = lead(u) + (trail(u) - lead(u)) * v;
	const y = Math.sin(t * speed - Math.abs(u) * 1.4) * 0.2 * flap * u * u + 0.07 * (1 - u * u) * Math.sin(Math.PI * v);
	return [x, y, z];
}

/** The long thin tail, from the back of the body. */
export function rayTail(t: number, steps = 10, length = 1.1): V3[] {
	const back = rayPoint(0, 1, t);
	const out: V3[] = [];
	for (let s = 0; s <= steps; s++) {
		const k = s / steps;
		out.push([back[0] + Math.sin(t * 2 - s * 0.6) * 0.04 * k, back[1], back[2] - k * length]);
	}
	return out;
}
