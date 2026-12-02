import type { Transcript, Word } from "./transcribe";

export type Cut = { start: number; end: number; reason: "silence" };

// A pause longer than this between two words counts as dead air.
export const MIN_SILENCE = 0.4;
// Leave a little breathing room around each word so cuts never clip a syllable.
export const PADDING = 0.1;

// Speech-to-text often stretches the last word of a phrase over the pause after it
// ("strong" reported as 1.04s). A word gets at most BASE + PER_LETTER × letters seconds;
// anything past that is treated as silence. Tuned on a real clip: "strong" 1.04s → 0.50s.
export const WORD_BASE_SECONDS = 0.2;
export const WORD_SECONDS_PER_LETTER = 0.05;

const round = (n: number) => Math.round(n * 1000) / 1000;

// Nothing is cut between two numbers said close together (coach 24 Nov: "59" | cut | "0", which was 590). Speech-to-text
// gives a number in pieces, and trimStretchedWords shortens digits said slowly, which looks like a pause. A longer pause
// than this is two numbers, and is cut as usual. Same reach as NUMBER_GAP in thai-words.ts.
const NUMBER_PAUSE = 1;
const insideNumber = (before = "", after = "", pause: number) => pause <= NUMBER_PAUSE && /\d[,.]?$/.test(before) && /^\d/.test(after);

export function trimStretchedWords(words: Word[]): Word[] {
	return words.map((w) => {
		const letters = w.text.replace(/[^\p{L}\p{N}]/gu, "").length || 1;
		const maxEnd = w.start + WORD_BASE_SECONDS + WORD_SECONDS_PER_LETTER * letters;
		return w.end > maxEnd ? { ...w, end: round(maxEnd) } : w;
	});
}

// A word saved ending before it starts: videos listened to before readTranscript put words in time order (26 Nov
// 13:23) can hold one, made of pieces that came the wrong way round ("ส้าง" 33.40 → 32.58). Its start is kept and it gets
// the longest a word of its letters may take, up to the next word. Read as saved, the word typed over it got no time at
// all and left the subtitles, and the silence after it was cut from inside the speech (coach 29 Nov).
export function mendBackwardWords<W extends Word>(words: W[]): W[] {
	return words.map((w, i) => {
		if (w.end > w.start) return w;
		const letters = w.text.replace(/[^\p{L}\p{N}]/gu, "").length || 1;
		const longest = w.start + WORD_BASE_SECONDS + WORD_SECONDS_PER_LETTER * letters;
		const next = words[i + 1]?.start ?? longest;
		return { ...w, end: round(next > w.start ? Math.min(longest, next) : longest) };
	});
}

// How tight the edit is: the shortest pause that gets cut and the room left around words.
// "natural" is MIN_SILENCE / PADDING above. Picked on the Cut Vibe slider (coach 2 Dec): one of the three names, or a
// number between them, the shortest pause cut in seconds. Saved in edit.json as "pace".
export type PaceName = "tight" | "natural" | "relaxed";
export type Pace = PaceName | number;
export const PACES: Record<PaceName, { name: string; minSilence: number; padding: number }> = {
	tight: { name: "Tight", minSilence: 0.2, padding: 0.05 },
	natural: { name: "Natural", minSilence: MIN_SILENCE, padding: PADDING },
	relaxed: { name: "Relaxed", minSilence: 0.8, padding: 0.15 },
};
export const readPace = (value: unknown): Pace | null => {
	if (value === "tight" || value === "natural" || value === "relaxed") return value;
	if (typeof value !== "number" || !Number.isFinite(value) || value < PACES.tight.minSilence || value > PACES.relaxed.minSilence) return null;
	const seconds = Math.round(value * 100) / 100;
	// Exactly on a named stop: saved by its name.
	return (Object.keys(PACES) as PaceName[]).find((name) => PACES[name].minSilence === seconds) ?? seconds;
};
export function paceSettings(pace: Pace) {
	if (typeof pace === "string") return PACES[pace];
	// Between two stops the room left around words goes evenly from one's to the other's.
	const [a, b] = pace <= PACES.natural.minSilence ? [PACES.tight, PACES.natural] : [PACES.natural, PACES.relaxed];
	const share = (pace - a.minSilence) / (b.minSilence - a.minSilence);
	return { name: "Custom", minSilence: pace, padding: round(a.padding + (b.padding - a.padding) * share) };
}

export function findSilences({ duration, words }: Transcript, pace: Pace = "natural"): Cut[] {
	if (words.length === 0) return [];
	const { minSilence, padding } = paceSettings(pace);

	// Treat the start and end of the clip as "words" so leading/trailing silence is caught too.
	// In time order, and a silence starts after the furthest any word so far reaches: speech-to-text can hand one word
	// out of order, and the gap up to it then swallowed the words spoken in between (coach's clip, 26 Nov).
	const inTime = mendBackwardWords(words).sort((a, b) => a.start - b.start);
	const edges = [{ end: 0 }, ...inTime, { start: duration }] as { text?: string; start?: number; end?: number }[];
	const cuts: Cut[] = [];

	let gapStart = 0;
	for (let i = 0; i < edges.length - 1; i++) {
		gapStart = Math.max(gapStart, edges[i].end!);
		const gapEnd = edges[i + 1].start!;
		if (gapEnd - gapStart <= minSilence || insideNumber(edges[i].text, edges[i + 1].text, gapEnd - gapStart)) continue;

		// No padding at the very start/end of the clip: there is no word there to protect.
		const start = i === 0 ? 0 : gapStart + padding;
		const end = i === edges.length - 2 ? duration : gapEnd - padding;
		if (end > start) cuts.push({ start: round(start), end: round(end), reason: "silence" });
	}
	return cuts;
}
