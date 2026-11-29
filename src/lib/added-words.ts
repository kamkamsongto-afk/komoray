// Words typed in that speech-to-text never wrote (coach, 29 Nov: "just type them, like fixing any word"). Their sound
// sits beside the word being edited, in a gap that was cut as a silence, so typed text alone showed at the neighbour's
// time and the speech stayed cut. When the box is saved, the sound in that gap is looked at: speech there takes the new
// words and stays in the video. The place found is saved in the fix (Fix.adds), so the preview, the final video and
// .srt all read the same one.
import { PADDING } from "./silences";

type Span = { start: number; end: number };
type Word = Span & { text: string };
// text: the letters typed in, spaces aside. start / end: where they are said, source seconds.
export type AddedWords = Span & { text: string };

export const MAX_ADDS = 20; // in one fix
const LONGEST_ADD = 60; // seconds

export const squash = (text: string) => text.replace(/ํา/g, "ำ").replace(/\s+/g, "");

// What `after` has that `before` (what showed) didn't, typed at one place: before the words, after them, or between two
// of `words`. between: the position in `words` of the word it comes in front of. Null: not simply words typed in.
export function typedIn(before: string, after: string, words: string[]): { text: string; between: number } | null {
	const [was, now] = [squash(before), squash(after)];
	if (!was || now.length <= was.length) return null;
	const found = (text: string, between: number) => (/[\p{L}\p{N}]/u.test(text.replace(/ๆ/g, "")) ? { text, between } : null);
	if (now.startsWith(was)) return found(now.slice(was.length), words.length);
	if (now.endsWith(was)) return found(now.slice(0, now.length - was.length), 0);
	for (let k = 1; k < words.length; k++) {
		const head = squash(words.slice(0, k).join(""));
		const tail = squash(words.slice(k).join(""));
		if (now.length > head.length + tail.length && now.startsWith(head) && now.endsWith(tail)) return found(now.slice(head.length, now.length - tail.length), k);
	}
	return null;
}

const PEAKS = 100; // per second (PEAKS_PER_SECOND in waveform.ts)
const QUIET_SHARE = 0.25; // louder than this share of the usual level of the words around = a voice
const QUIETEST_VOICE = 0.02;
const SAME_STRETCH = 0.15; // seconds: sounds closer than this are one stretch
const SHORTEST_VOICE = 0.12; // a shorter sound is a click or a breath
// A stretch touching the word before or after, shorter than this, is that word's own end or beginning.
const EDGE = 0.08; // the numbers: tried 29 Nov on four of the coach's clips, words taken out one at a time
const OWN_TAIL = 0.15;
const OWN_START = 0.12;

// Where someone speaks between from and to, going by the waveform (peaks: lib/waveform.ts). words: the clip's words, to
// know how loud this voice is. Null: nothing there that sounds like speech.
export function speechIn(peaks: ArrayLike<number>, from: number, to: number, words: Span[]): Span | null {
	const heard: number[] = [];
	for (const w of words) {
		if (w.end < from - 15 || w.start > to + 15) continue;
		for (let p = Math.max(0, Math.round(w.start * PEAKS)); p < Math.min(peaks.length, Math.round(w.end * PEAKS)); p++) heard.push(peaks[p]);
	}
	if (!heard.length) return null;
	const usual = heard.sort((a, b) => a - b)[Math.floor(heard.length / 2)];
	const loud = Math.max(QUIETEST_VOICE, usual * QUIET_SHARE);
	const stretches: Span[] = [];
	for (let p = Math.ceil(from * PEAKS); p < Math.min(peaks.length, Math.floor(to * PEAKS)); p++) {
		if (peaks[p] < loud) continue;
		const [start, end] = [p / PEAKS, (p + 1) / PEAKS];
		const last = stretches[stretches.length - 1];
		if (last && start - last.end < SAME_STRETCH) last.end = end;
		else stretches.push({ start, end });
	}
	const voices = stretches.filter(
		(s) => s.end - s.start >= SHORTEST_VOICE && !(s.start - from <= EDGE && s.end - s.start < OWN_TAIL) && !(to - s.end <= EDGE && s.end - s.start < OWN_START),
	);
	return voices.length ? { start: voices[0].start, end: voices[voices.length - 1].end } : null;
}

const ms = (n: number) => Math.round(n * 1000) / 1000;

// The words typed in while saving words from..to, with where they are said: null when nothing was typed in, or no voice
// is waiting beside them (then they are timed over the words they were typed on, as before). Sound cut by hand stays cut.
// before: what showed. had: the fix there already has words typed in; then what was heard is compared first, so that
// correcting one of them finds all of them again.
export function findAddedWords(o: { words: Word[]; from: number; to: number; before: string; had: boolean; after: string; manual: Span[]; peaks: ArrayLike<number>; duration: number }): AddedWords | null {
	const run = o.words.slice(o.from, o.to + 1).map((w) => w.text);
	const heard = run.join("");
	const [first, second] = o.had ? [heard, o.before] : [o.before, heard];
	const typed = typedIn(first, o.after, run) ?? typedIn(second, o.after, run);
	if (!typed) return null;
	const at = o.from + typed.between; // it is said between word at - 1 and word at
	const from = o.words[at - 1]?.end ?? 0;
	const to = o.words[at]?.start ?? o.duration;
	// What is left of the gap once the hand cuts are taken out.
	let free: Span[] = to > from ? [{ start: from, end: to }] : [];
	for (const cut of o.manual) free = free.flatMap((s) => (cut.end <= s.start || cut.start >= s.end ? [s] : [{ start: s.start, end: cut.start }, { start: cut.end, end: s.end }].filter((x) => x.end > x.start)));
	const voices = free.map((s) => speechIn(o.peaks, s.start, s.end, o.words)).filter((s): s is Span => s !== null);
	const voice = voices.sort((a, b) => b.end - b.start - (a.end - a.start))[0];
	return voice ? { text: typed.text, start: ms(voice.start), end: ms(Math.min(voice.end, voice.start + LONGEST_ADD)) } : null;
}

// The sound the typed-in words are said in, with the room a word gets: it stays in the video (allCuts), unless every
// word the fix covers is deleted.
export function addedSound(fixes: { from: number; to: number; adds?: AddedWords[] }[] = [], deleted: number[] = []): Span[] {
	const gone = new Set(deleted);
	return fixes.flatMap((f) => {
		if (!f.adds?.length || Array.from({ length: f.to - f.from + 1 }, (_, k) => f.from + k).every((k) => gone.has(k))) return [];
		return f.adds.map((a) => ({ start: Math.max(0, a.start - PADDING), end: a.end + PADDING }));
	});
}

// A fix's adds as the browser sent them, checked; entries that don't fit are left out.
export function readAdds(value: unknown): AddedWords[] {
	if (!Array.isArray(value)) return [];
	return value.slice(0, MAX_ADDS).flatMap((raw) => {
		const { text, start, end } = (raw ?? {}) as Partial<Record<keyof AddedWords, unknown>>;
		if (typeof text !== "string" || !squash(text) || text.length > 2000) return [];
		if (typeof start !== "number" || typeof end !== "number" || !Number.isFinite(start + end) || start < 0 || end <= start || end - start > LONGEST_ADD) return [];
		return [{ text: squash(text), start: ms(start), end: ms(end) }];
	});
}
