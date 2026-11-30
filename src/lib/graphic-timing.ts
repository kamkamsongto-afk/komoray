// When a motion graphic is on screen (docs/motion-graphics.md, coach 29 Nov). Its strip on the Timeline is its span; inside
// it the graphic shows for `show` seconds, is away for `gap` seconds, and comes again: `times` rounds, or all the way to
// the strip's end. Seconds of the final video. The final video's twin: graphic_rounds in modal_app/render.py.

export type GraphicTiming = { mode: "times" | "to-end"; times: number; show: number; gap: number };

export const GRAPHIC_TIMES = { min: 1, max: 50 };
export const GRAPHIC_SHOW = { min: 0.5, max: 120, step: 0.1 };
export const GRAPHIC_GAP = { min: 0, max: 60, step: 0.5 }; // 0: back to back, so its way in plays again every `show` seconds
export const ARROW_TIMING: GraphicTiming = { mode: "to-end", times: 1, show: 1.5, gap: 3 };
export const LINE_TIMING: GraphicTiming = { mode: "to-end", times: 1, show: 3, gap: 3 };
export const LOWER_THIRD_TIMING: GraphicTiming = { mode: "to-end", times: 1, show: 30, gap: 10 };
const SHORTEST_ROUND = 0.2; // a last round cut shorter than this by the strip's end is left out: it would only flash
const MOST_ROUNDS = 1000;

const within = (value: unknown, { min, max }: { min: number; max: number }, other: number) =>
	typeof value === "number" && Number.isFinite(value) ? Math.round(Math.min(max, Math.max(min, value)) * 10) / 10 : other;

// Saved timing, checked. `other`: what the kind starts with, used for anything missing or unusable.
export function readTiming(value: unknown, other: GraphicTiming): GraphicTiming {
	const raw = (value ?? {}) as Partial<Record<keyof GraphicTiming, unknown>>;
	return {
		mode: raw.mode === "times" || raw.mode === "to-end" ? raw.mode : other.mode,
		times: Math.round(within(raw.times, GRAPHIC_TIMES, other.times)),
		show: within(raw.show, GRAPHIC_SHOW, other.show),
		gap: within(raw.gap, GRAPHIC_GAP, other.gap),
	};
}

// Each time it shows, in order. The first starts with the strip; none runs past the strip's end.
export function graphicRounds(start: number, end: number, timing: GraphicTiming) {
	const out: { from: number; to: number }[] = [];
	const most = timing.mode === "times" ? timing.times : MOST_ROUNDS;
	for (let k = 0; k < most; k++) {
		// From the strip's start each time, never by adding round after round: sums of decimals drift apart between languages.
		const from = Math.round((start + k * (timing.show + timing.gap)) * 1000) / 1000;
		const to = Math.min(end, Math.round((from + timing.show) * 1000) / 1000);
		if (from >= end || (k > 0 && to - from < SHORTEST_ROUND)) break;
		out.push({ from, to });
	}
	return out;
}
