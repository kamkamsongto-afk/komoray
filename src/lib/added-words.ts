// Words typed in that speech-to-text never wrote (coach, 29 Nov: "just type them, like fixing any word"). Their sound
// sits beside the word being edited, in a gap that was cut as a silence, so typed text alone showed at the neighbour's
// time and the speech stayed cut. When the box is saved, the sound in that gap is looked at: speech there takes the new
// words and stays in the video. The place found is saved in the fix (Fix.adds), so the preview, the final video and
// .srt all read the same one. Only whole words count as typed in: "walk" made "walked" is a spelling, not a new word.
import { mendBackwardWords, PADDING } from "./silences";

type Span = { start: number; end: number };
type Word = Span & { text: string };
type Cut = (text: string) => string[];
// text: the letters typed in, spaces aside. at: where they begin in the fix's text, counted the same way.
// start / end: where they are said, source seconds.
export type AddedWords = Span & { text: string; at: number };

export const MAX_ADDS = 20; // in one fix
const LONGEST_ADD = 15; // seconds
const MAX_ADD_LETTERS = 2000;

export const squash = (text: string) => text.replace(/ํา/g, "ำ").replace(/\s+/g, "");
const THAI = /[฀-๿]/;
const THAI_MARKS = /[ัิ-ฺ็-๎]/g;
// Letters that take time to say: no marks above or below Thai letters, no punctuation.
const spoken = (text: string) => text.replace(THAI_MARKS, "").replace(/[^\p{L}\p{N}]/gu, "").length;

// A text as its words: at spaces, and Thai written without any is cut by the dictionary (cut; left out: stays whole).
export function wordsOf(text: string, cut?: Cut): string[] {
	return text
		.replace(/ํา/g, "ำ")
		.split(/\s+/)
		.filter(Boolean)
		.flatMap((chunk) => {
			const words = cut && THAI.test(chunk) ? cut(chunk).filter((w) => w.trim()) : [chunk];
			return words.length ? words : [chunk];
		});
}

// How many letters have to change to make one of the other.
function distance(a: string, b: string) {
	let row = Array.from({ length: b.length + 1 }, (_, j) => j);
	for (let i = 1; i <= a.length; i++) {
		const next = [i];
		for (let j = 1; j <= b.length; j++) next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
		row = next;
	}
	return row[b.length];
}
// The same word, perhaps with its spelling put right: worth more the more alike. 0: another word.
function alike(old: string, now: string) {
	const [a, b] = [old.toLowerCase(), now.toLowerCase()];
	if (a === b) return 2 * a.length + 2;
	const long = Math.max(a.length, b.length);
	const changed = distance(a, b);
	return changed <= Math.floor(long * 0.4) ? long - changed : 0;
}

// The whole words `after` has beyond those that showed (`before`, as words): each run of them with where it begins in
// after's letters (at) and which old word it comes in front of (between; before.length: after them all). Every old word
// must still be there, as it was or respelled (up to 4 pieces of the new text each). Empty: nothing simply typed in.
export function typedIn(before: string[], after: string, cut?: Cut): { text: string; at: number; between: number }[] {
	const now = wordsOf(after, cut);
	const [n, m] = [before.length, now.length];
	if (!n || m <= n || m > 600 || n > 200) return [];
	// best[i][j]: the best score matching the old words from i on with the new pieces from j on.
	const best = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(-Infinity));
	const step = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
	for (let j = m; j >= 0; j--) best[n][j] = -(m - j);
	for (let i = n - 1; i >= 0; i--)
		for (let j = m - 1; j >= 0; j--) {
			best[i][j] = best[i][j + 1] - 1; // this piece was typed in
			let joined = "";
			for (let k = 1; k <= 4 && j + k <= m; k++) {
				joined += now[j + k - 1];
				const worth = alike(before[i], joined);
				if (worth && worth + best[i + 1][j + k] > best[i][j]) {
					best[i][j] = worth + best[i + 1][j + k];
					step[i][j] = k;
				}
			}
		}
	if (best[0][0] === -Infinity) return [];
	const out: { text: string; at: number; between: number }[] = [];
	let [i, j, at] = [0, 0, 0];
	let open: { text: string; at: number; between: number } | null = null;
	while (j < m) {
		const k = i < n ? step[i][j] : 0;
		if (k) {
			open = null;
			for (let x = 0; x < k; x++) at += now[j + x].length;
			i++;
			j += k;
		} else {
			if (open) open.text += now[j];
			else out.push((open = { text: now[j], at, between: i }));
			at += now[j++].length;
		}
	}
	// A letter alone, or ๆ, is a spelling, not a word that was missed.
	return i === n ? out.filter((b) => b.text.replace(/ๆ|[^\p{L}\p{M}\p{N}]/gu, "").length >= 2) : [];
}

const PEAKS = 100; // per second (PEAKS_PER_SECOND in waveform.ts)
// The numbers below: tried 29 Nov on four of the coach's clips, words taken out one at a time.
const QUIET_SHARE = 0.25; // louder than this share of the usual level of the words around = a voice
const QUIETEST_VOICE = 0.02;
const SAME_STRETCH = 0.15; // seconds: sounds closer than this are one stretch
const SHORTEST_VOICE = 0.12; // a shorter sound is a click or a breath
// A stretch touching the word before or after, shorter than this, is that word's own end or beginning.
const EDGE = 0.08;
const OWN_TAIL = 0.15;
const OWN_START = 0.12;
const SAME_PHRASE = 0.6; // seconds: stretches closer than this are said together
const NEAR = 3; // seconds: missed words are said this close to a word around them
// The longest that many letters can take to say, slowly.
const longestFor = (letters: number) => Math.min(LONGEST_ADD, 0.8 + 0.3 * letters);

// The stretches of speech between from and to, going by the waveform (peaks: lib/waveform.ts). words: the clip's words,
// to know how loud this voice is.
export function speechIn(peaks: ArrayLike<number>, from: number, to: number, words: Span[]): Span[] {
	const heard: number[] = [];
	for (const w of words) {
		if (w.end < from - 15 || w.start > to + 15) continue;
		for (let p = Math.max(0, Math.round(w.start * PEAKS)); p < Math.min(peaks.length, Math.round(w.end * PEAKS)); p++) heard.push(peaks[p]);
	}
	if (!heard.length) return [];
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
	return stretches.filter(
		(s) => s.end - s.start >= SHORTEST_VOICE && !(s.start - from <= EDGE && s.end - s.start < OWN_TAIL) && !(to - s.end <= EDGE && s.end - s.start < OWN_START),
	);
}

const without = (spans: Span[], holes: Span[]) =>
	holes.reduce((left, h) => left.flatMap((s) => (h.end <= s.start || h.start >= s.end ? [s] : [{ start: s.start, end: h.start }, { start: h.end, end: s.end }].filter((x) => x.end > x.start))), spans);

// side: "after" the words before the gap, "before" the words after it, or between two of them.
function phraseIn(stretches: Span[], gap: Span, side: "after" | "before" | "between", letters: number): Span | null {
	const longest = longestFor(letters);
	const ordered = side === "before" ? [...stretches].reverse() : stretches;
	const phrases: Span[] = [];
	for (const s of ordered) {
		const last = phrases[phrases.length - 1];
		const joined = last && { start: Math.min(last.start, s.start), end: Math.max(last.end, s.end) };
		if (last && joined && Math.max(s.start - last.end, last.start - s.end) < SAME_PHRASE && joined.end - joined.start <= longest) phrases[phrases.length - 1] = joined;
		else phrases.push({ ...s });
	}
	const fit = phrases.filter((p) => p.end - p.start <= longest && Math.min(p.start - gap.start, gap.end - p.end) <= NEAR);
	if (!fit.length) return null;
	// The one next to the word they were typed beside; between two words, the longest.
	return side === "between" ? fit.reduce((a, b) => (b.end - b.start > a.end - a.start ? b : a)) : fit[0];
}

const ms = (n: number) => Math.round(n * 1000) / 1000;

// The words typed in while saving words from..to, with where they are said. A run with no voice waiting beside it is
// left out (it is then timed over the words it was typed on, as before). before: what showed, as words; heard: true
// when those are the clip's own words from..to, one each. manual: hand cuts stay cut. taken: sound other typed-in words
// have already. loaded: how many seconds of the waveform are in (a gap that isn't in yet is not judged).
export function findAddedWords(o: {
	words: Word[];
	from: number;
	to: number;
	before: string[];
	heard: boolean;
	after: string;
	cut?: Cut;
	manual: Span[];
	taken: Span[];
	peaks: ArrayLike<number>;
	loaded: number;
	duration: number;
}): AddedWords[] {
	const words = mendBackwardWords(o.words);
	const out: AddedWords[] = [];
	for (const typed of typedIn(o.before, o.after, o.cut)) {
		const side = typed.between === 0 ? "before" : typed.between === o.before.length ? "after" : "between";
		// Said between word at - 1 and word at. Between retyped words there is no telling which two: every gap inside.
		const places = side === "before" ? [o.from] : side === "after" ? [o.to + 1] : o.heard ? [o.from + typed.between] : Array.from({ length: o.to - o.from }, (_, k) => o.from + 1 + k);
		const found: Span[] = [];
		for (const at of places) {
			const gap = { start: words[at - 1]?.end ?? 0, end: words[at]?.start ?? o.duration };
			if (gap.end - gap.start <= 0 || gap.end > o.loaded + 0.05) continue;
			// Hand cuts and other typed-in words stay as they are.
			const free = without([gap], [...o.manual, ...o.taken, ...out]);
			const stretches = speechIn(o.peaks, gap.start, gap.end, words).flatMap((s) =>
				free.map((f) => ({ start: Math.max(s.start, f.start), end: Math.min(s.end, f.end) })).filter((x) => x.end - x.start >= SHORTEST_VOICE),
			);
			const phrase = phraseIn(stretches, gap, side, spoken(typed.text));
			if (phrase) found.push(phrase);
		}
		const voice = found.sort((a, b) => b.end - b.start - (a.end - a.start))[0];
		if (voice && out.length < MAX_ADDS) out.push({ text: typed.text, at: typed.at, start: ms(voice.start), end: ms(voice.end) });
	}
	return out;
}

// Which letter of `now` each letter of `old` became (-1: gone), by the longest run of letters they share, in order.
function matched(old: string, now: string) {
	const [a, b] = [old.toLowerCase(), now.toLowerCase()];
	const rows = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1));
	for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) rows[i][j] = a[i] === b[j] ? rows[i + 1][j + 1] + 1 : Math.max(rows[i + 1][j], rows[i][j + 1]);
	const to = new Array<number>(a.length).fill(-1);
	for (let i = 0, j = 0; i < a.length && j < b.length; ) {
		if (a[i] === b[j] && rows[i][j] === rows[i + 1][j + 1] + 1) to[i++] = j++;
		else if (rows[i + 1][j] >= rows[i][j + 1]) i++;
		else j++;
	}
	return to;
}

// A fix is saved again: the words typed into it before keep their sound, wherever they are in the new text now. They are
// what stands between the letters around them that stayed, so a spelling put right inside them is still them, and words
// taken out are gone. fresh: words just found (their letters are theirs).
export function carryAdds(old: { text: string; adds?: AddedWords[] }, now: string, fresh: AddedWords[]): AddedWords[] {
	if (!old.adds?.length) return [];
	const [was, is] = [squash(old.text), squash(now)];
	if (was.length > MAX_ADD_LETTERS || is.length > MAX_ADD_LETTERS) return [];
	const to = matched(was, is);
	return old.adds.flatMap((add) => {
		if (was.slice(add.at, add.at + add.text.length) !== add.text) return [];
		let from = 0;
		for (let i = add.at - 1; i >= 0; i--)
			if (to[i] >= 0) {
				from = to[i] + 1;
				break;
			}
		let end = is.length;
		for (let i = add.at + add.text.length; i < was.length; i++)
			if (to[i] >= 0) {
				end = to[i];
				break;
			}
		for (const f of fresh) {
			if (f.at >= from && f.at < end) end = f.at;
			else if (from >= f.at && from < f.at + f.text.length) from = f.at + f.text.length;
		}
		// Nothing left, or so much new text that these are other words.
		if (end <= from || end - from > add.text.length * 3 + 6) return [];
		return [{ ...add, text: is.slice(from, end), at: from }];
	});
}

// The sound the typed-in words are said in, with the room a word gets: it stays in the video (allCuts), unless every
// word the fix covers is deleted. That room never reaches into a deleted word (words: the clip's), or its end or
// beginning would be heard again.
export function addedSound(fixes: { from: number; to: number; adds?: AddedWords[] }[] = [], deleted: number[] = [], words: Span[] = []): Span[] {
	const gone = new Set(deleted);
	const room = fixes.flatMap((f) => {
		if (!f.adds?.length || Array.from({ length: f.to - f.from + 1 }, (_, k) => f.from + k).every((k) => gone.has(k))) return [];
		return f.adds.map((a) => ({ start: Math.max(0, a.start - PADDING), end: a.end + PADDING }));
	});
	return without(room, deleted.flatMap((k) => (words[k] && words[k].end > words[k].start ? [words[k]] : [])));
}

// A fix's adds as the browser sent them, checked; entries that don't fit are left out.
export function readAdds(value: unknown): AddedWords[] {
	if (!Array.isArray(value)) return [];
	return value.slice(0, MAX_ADDS).flatMap((raw) => {
		const { text, at, start, end } = (raw ?? {}) as Partial<Record<keyof AddedWords, unknown>>;
		if (typeof text !== "string" || !squash(text) || text.length > MAX_ADD_LETTERS) return [];
		if (typeof at !== "number" || !Number.isInteger(at) || at < 0 || at > MAX_ADD_LETTERS) return [];
		if (typeof start !== "number" || typeof end !== "number" || !Number.isFinite(start + end) || start < 0 || end <= start || end - start > LONGEST_ADD) return [];
		return [{ text: squash(text), at, start: ms(start), end: ms(end) }];
	});
}
