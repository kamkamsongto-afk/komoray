// The final video's timeline, worked out in the browser for the preview.
// Mirrors modal_app/render.py (keep_segments + build_subtitles): change one, change the other,
// or the preview stops matching the video people download.
import type { SubtitleSpot } from "./subtitle-style";

type Span = { start: number; end: number };
type Word = { text: string; start: number; end: number; space?: boolean; glue?: boolean; br?: boolean; gone?: boolean }; // space: typed by the user, glue: typed onto the word before, br: two spaces typed before it = a new line (fixedWords)

export const FPS = 30;
export const WIDTH = 1080;
export const HEIGHT = 1920;

// How long a subtitle line may get, per look (subtitle-style.ts). Thai letters don't count marks
// above and below the line; thaiLetters fits text size `size` (bigger letters: fewer per line, so a
// line never wraps onto a second row). Same as LINE_LIMITS in render.py.
const LINE_LIMITS = {
	normal: { words: 3, seconds: 1.6, thaiWords: 6, thaiLetters: 16, thaiSeconds: 2.2, size: 130 },
	big: { words: 2, seconds: 1.2, thaiWords: 4, thaiLetters: 10, thaiSeconds: 1.6, size: 195 },
	two: { words: 7, seconds: 3.0, thaiWords: 12, thaiLetters: 30, thaiSeconds: 3.6, size: 117 },
};

// Where a Thai line may break. A line never starts with a word that belongs to the one before it
// ("ชุด|นี้", "ได้|ไหม", a polite ending), and breaks best at a pause or before a word that starts a
// new phrase ("แต่", "ถ้า"). Same as THAI_NO_START / THAI_STARTS in render.py.
const THAI_NO_START = new Set(["นี้", "นั้น", "โน้น", "ไหม", "มั้ย", "เลย", "ด้วย", "กัน", "ได้", "ๆ", "อยู่", "หรอ", "เหรอ", "เดียว", "กว่า", "ที่สุด", "มาก", "หน่อย", "บ้าง", "เอง", "ไว้", "ขึ้น", "ออก", "บาท"]);
// Words that lean on what follows, so a line should not end on them: "ที่|คุณเคยใช้", "จะ|ได้ยิน", "ไม่|ชอบ" (coach 22 Nov: "สามชั่วโมงสี่|ชั่วโมง"
// split a number from its unit, and 26 of 1,229 lines in 7 real clips ended on ที่). Not ได้, ให้, ว่า, คุณ, เขา: they end lines as often as they lean.
// Same as THAI_NO_END in render.py.
const THAI_NO_END = new Set(["ที่", "ที่จะ", "ซึ่ง", "จะ", "ของ", "กับ", "จาก", "ใน", "การ", "ความ", "ไม่", "และ", "หรือ", "แต่", "เพราะ", "ถ้า", "ข้อ", "ทุก", "หลาย", "บาง", "ทั้ง", "แค่", "เพียง", "ประมาณ"]);
const THAI_NUMBER_WORDS = new Set(["ศูนย์", "หนึ่ง", "เอ็ด", "สอง", "ยี่", "สาม", "สี่", "ห้า", "หก", "เจ็ด", "แปด", "เก้า", "สิบ", "ร้อย", "พัน", "หมื่น", "แสน", "ล้าน"]);
const NO_END_PENALTY = 24; // frames: a break there costs as much as a pause this long (0.8 s)
const OPEN_PAUSE = 10; // frames: after a pause this long the speaker did stop, so the break is fine
const THAI_STARTS = new Set(["แต่", "ถ้า", "และ", "หรือ", "เพราะ", "ซึ่ง", "โดย", "ดังนั้น", "เช่น", "คือ", "เมื่อ", "ตอนที่", "จน", "ทำให้", "แล้วก็", "ก็"]);
const START_BONUS = 8; // frames: a phrase start or a polite ending is worth a pause this long
// Where an English line may break (coach 20 Nov: "With Komoray, I" left the I at the end): never after a word that
// leads into the next one, best after , . ! ? or at a pause. Same as EN_NO_END / EN_PUNCT / english_break in render.py.
const EN_NO_END = new Set(["a", "an", "the", "i", "i'm", "i've", "i'll", "i'd", "to", "of", "and", "or", "but", "my", "your", "his", "her", "our", "their", "its", "in", "on", "at", "for", "with", "from", "by", "as", "if", "so", "that", "this", "these", "those", "we", "you", "they", "he", "she", "we're", "you're", "they're", "it's", "is", "are", "was", "were", "not", "don't", "can't", "very", "just", "can", "will", "would", "could", "should", "into", "about", "than", "when", "because"]);
const EN_PUNCT = /[.,!?;:…]["'”’)]*$/;
// A line that ends at a pause after such a word ("With Komoray, I … can") gives that word to the next line, if the pause
// is at most this many seconds (a longer one would show it long before the rest is said). EN_CARRY_PAUSE in render.py.
const EN_CARRY_PAUSE = 2;
// frames: what ending on such a word costs, more than any pause is worth, so it happens only when nothing else fits. EN_NO_END_COST in render.py
const EN_NO_END_COST = 100;
const enWord = (text: string) => text.toLowerCase().replace(/’/g, "'").replace(/^[^a-z0-9']+|[^a-z0-9']+$/g, "");
const THAI_LETTER_EM = 0.44; // how wide a Thai letter is, in text sizes: to work out what letter spacing costs
const THAI_PAUSE = 0.15; // a pause this long inside a Thai line gets a space
const LINE_BREAK_GAP = 0.5;
// Pop only for a line said after a pause this long (seconds). Lines said straight on just change: quick speech made a
// new line pop every 0.6 s, which looked like the subtitles flickering (coach 16 Nov, VID20261115124127 4:14). Same as
// POP_PAUSE in render.py.
const POP_PAUSE = 0.3;

// Auto zoom (lib/zoom.ts) grows the picture around this point when no face was found: a little above
// the middle, where the face usually is. Same as ZOOM_ORIGIN in render.py.
export const ZOOM_ORIGIN = { x: 0.5, y: 0.4 };

// One kept piece of the source: plays `frames` frames from source frame `trim`, at output frame `from`.
export type Segment = { from: number; trim: number; frames: number };
// A subtitle line; parts = its words as shown (with the space before them) and when each is said.
// row2 = the part that starts the second row (Two lines look), if the line is split.
// piece = the stretch of the original video this line is in, once the video has been Split: dragging the line
// moves that stretch's subtitles only. position = where that stretch's subtitles were moved to, if they were.
// afterPause: the first line, or one said after a pause (POP_PAUSE): only these pop in (motion.ts).
// shrink: one word (or number) wider than a whole row, drawn this much smaller; every other line is the set size.
// onMove: the line shows while a thing with its own subtitle height does: dragging it moves that thing's (ScriptView).
export type Line = { from: number; to: number; text: string; parts: { text: string; from: number }[]; row2?: number; piece?: [number, number]; position?: number; afterPause?: boolean; shrink?: number; onMove?: (position: number) => void };

// How much room a subtitle row has and how wide words are in it, in px of the final video, measured by the preview with
// the very font (useSubtitleFit in PlayerFrame). With it a line holds only what fits on its row at the set size, and
// breaks where the language reads well (coach 28 Nov: browser and libass wrapped a long line at different places).
// wordGap: room kept between words (Bounce).
// measure(text, line): line = all the words of the line it is in (one font is picked for a whole line).
export type Fit = { measure: (text: string, line?: string) => number; room: number; wordGap: number };

// What the final video is told about each line, so it draws the preview's lines and never breaks one itself
// (planned_lines in render.py): its first frame, how many words, where its second row starts, how much smaller.
export type LinePlan = { from: number; n: number; row2?: number; shrink?: number };
export const linePlan = (lines: Line[]): LinePlan[] =>
	lines.map((l) => ({ from: l.from, n: l.parts.length, ...(l.row2 !== undefined && { row2: l.row2 }), ...(l.shrink !== undefined && { shrink: l.shrink }) }));
// A plan as sent to Make video, or nothing if it isn't one.
export function readLinePlan(raw: unknown): LinePlan[] | undefined {
	if (!Array.isArray(raw) || raw.length > 50000) return undefined;
	const lines = raw.map((l: Partial<LinePlan> | null) => {
		if (!l || !Number.isFinite(l.from) || !Number.isInteger(l.n) || l.n! < 1) return null;
		const row2 = Number.isInteger(l.row2) && l.row2! > 0 && l.row2! < l.n! ? l.row2 : undefined;
		const shrink = typeof l.shrink === "number" && l.shrink > 0 && l.shrink < 1 ? Math.max(0.1, l.shrink) : undefined;
		return { from: l.from!, n: l.n!, ...(row2 !== undefined && { row2 }), ...(shrink !== undefined && { shrink }) };
	});
	return lines.every((l) => l !== null) ? (lines as LinePlan[]) : undefined;
}

// The stretch between the Splits around second t of the original video.
export function pieceAt(splits: number[], t: number, end: number): [number, number] {
	return [splits.findLast((s) => s <= t) ?? 0, splits.find((s) => s > t) ?? end];
}
// One stretch moved on its own: other spots keep what lies outside it.
export function setSpot(spots: SubtitleSpot[] | undefined, start: number, end: number, position: number): SubtitleSpot[] {
	const kept = (spots ?? []).flatMap((s) => {
		if (s.end <= start || s.start >= end) return [s];
		return [...(s.start < start ? [{ ...s, end: start }] : []), ...(s.end > end ? [{ ...s, start: end }] : [])];
	});
	return [...kept, { start, end, position }];
}
// Splits to add at these moments of the original video: none where one already is (within `near` seconds).
export function addSplits(splits: number[] | undefined, at: number[], near = 0.05) {
	const all = [...(splits ?? [])];
	for (const t of at) if (t > 0 && !all.some((s) => Math.abs(s - t) < near)) all.push(Math.round(t * 1000) / 1000);
	return all.sort((a, b) => a - b);
}

// Subtitles of their own place for a stretch of the final video (start / end: its seconds), e.g. while a Layout shows
// (coach 20 Nov: top / bottom put the subtitles over a face or over what is shown). One step for what took several
// Splits and a drag: Splits at both edges (on the original video, so no line runs across them) and a spot over it.
// position null: back to the place of the rest (its spot goes, the Splits stay). Only Splits and spots, which
// build_subtitles in render.py already reads: nothing new for the final video.
export function placeStretch(sub: { splits?: number[]; spots?: SubtitleSpot[] }, start: number, end: number, segments: Segment[], position: number | null) {
	const [a, b] = [toSourceSeconds(start, segments), toSourceSeconds(end, segments)];
	if (b <= a) return sub;
	const spots = setSpot(sub.spots, a, b, position ?? 0).filter((s) => position !== null || s.start !== a || s.end !== b);
	return { ...sub, splits: addSplits(sub.splits, [a, b]), spots };
}
// The spot over a stretch of the final video, if its subtitles have their own place (placeStretch).
export const stretchPlace = (spots: SubtitleSpot[] | undefined, start: number, segments: Segment[]) => {
	const a = toSourceSeconds(start, segments) + 0.01;
	return spots?.find((s) => a >= s.start && a < s.end)?.position ?? null;
};

// Things with a subtitle height of their own (subAt, lib/subtitle-style.ts): start / end are seconds of the final video.
export type PlacedItem = { id: string; start: number; end: number; subAt?: number };
const placed = (items: PlacedItem[]) => items.filter((i) => i.subAt !== undefined).sort((a, b) => a.start - b.start);
// Where two show at once, the one that began later has the say. Same answer for the preview and the video.
export const subtitleOwner = (items: PlacedItem[], at: number) => placed(items).findLast((i) => at >= i.start && at < i.end);

// The style's Splits and spots with each such thing's stretch laid over them (as placeStretch does), worked out afresh
// every time from where the things are now: nothing is kept on the timeline. The preview and Make video (api/render,
// which hands render.py the result) both call this, so render.py needs to know nothing about it.
export function withItemSpots<S extends { splits?: number[]; spots?: SubtitleSpot[] }>(style: S, items: PlacedItem[], segments: Segment[]): S {
	return placed(items).reduce((sub, item) => ({ ...sub, ...placeStretch(sub, item.start, item.end, segments, item.subAt!) }), style);
}

// A hundredth of a second in, so a line starting exactly on a Split counts as after it. Same as source_at in render.py.
function lineSource(frame: number, segments: Segment[]) {
	const seg = segments.findLast((s) => s.from <= frame && frame <= s.from + s.frames); // the last: right after a cut, the piece that starts there
	return seg ? (seg.trim + frame - seg.from) / FPS + 0.01 : null;
}

const TWO_ROWS_FROM = 14; // Two lines look: a line with more letters than this is split in two rows

// Where to split a line into two rows: between the words closest to half its letters. Same as
// second_row in render.py.
function secondRow(texts: string[]) {
	const sizes = texts.map((t) => thaiLetters(t.trim()));
	const total = sizes.reduce((a, b) => a + b, 0);
	if (texts.length < 2 || total <= TWO_ROWS_FROM) return undefined;
	let best = 1;
	let before = 0;
	let bestDiff = Infinity;
	for (let k = 1; k < texts.length; k++) {
		before += sizes[k - 1];
		const diff = Math.abs(before - total / 2);
		if (diff < bestDiff) [best, bestDiff] = [k, diff];
	}
	return best;
}

// The subtitle lines as an .srt file (YouTube, Premiere, CapCut…), timed on the final video.
export function toSrt(lines: Line[]) {
	const time = (frames: number) => {
		const ms = Math.round((frames / FPS) * 1000);
		const pad = (n: number, w = 2) => String(n).padStart(w, "0");
		return `${pad(Math.floor(ms / 3600000))}:${pad(Math.floor(ms / 60000) % 60)}:${pad(Math.floor(ms / 1000) % 60)},${pad(ms % 1000, 3)}`;
	};
	return lines
		.map((l, i) => {
			const text = l.parts.map((p, k) => (k === l.row2 ? "\n" : "") + p.text).join("");
			return `${i + 1}\n${time(l.from)} --> ${time(l.to)}\n${text}\n`;
		})
		.join("\n");
}

// The parts of the video that stay: everything that is not a cut.
export function keepSegments(duration: number, cuts: Span[]): Segment[] {
	const keeps: [number, number][] = [];
	let pos = 0;
	for (const cut of [...cuts].sort((a, b) => a.start - b.start)) {
		if (cut.start > pos) keeps.push([pos, cut.start]);
		pos = Math.max(pos, cut.end);
	}
	if (pos < duration) keeps.push([pos, duration]);

	const segments: Segment[] = [];
	let from = 0;
	for (const [a, b] of keeps) {
		if (b - a <= 0.05) continue;
		const trim = Math.round(a * FPS);
		const frames = Math.round(b * FPS) - trim;
		if (frames <= 0) continue;
		segments.push({ from, trim, frames });
		from += frames;
	}
	return segments;
}

export const totalFrames = (segments: Segment[]) => segments.reduce((sum, s) => sum + s.frames, 0);

// Seconds of the final video for a moment of the source; a moment that was cut counts as where
// the video goes on after it.
export function toOutSeconds(t: number, segments: Segment[]) {
	const f = placeFrame(t, segments);
	if (f !== null) return f / FPS;
	const next = segments.find((s) => s.trim > t * FPS);
	return (next ? next.from : totalFrames(segments)) / FPS;
}

// And back: the moment of the source shown at this second of the final video (the editor only, to move the
// player to a banner or a picture, which are timed on the final video). Same as toSource in Timeline.tsx.
export function toSourceSeconds(out: number, segments: Segment[]) {
	const f = out * FPS;
	const s = segments.find((seg) => f < seg.from + seg.frames) ?? segments[segments.length - 1];
	return s ? (s.trim + Math.min(s.frames, Math.max(0, f - s.from))) / FPS : 0;
}

// Output frame for a moment of the source, or null if that moment was cut.
function placeFrame(t: number, segments: Segment[]): number | null {
	const f = t * FPS;
	const s = segments.find((seg) => f >= seg.trim && f <= seg.trim + seg.frames);
	return s ? s.from + (f - s.trim) : null;
}

// Where a subtitle word goes on the final video: at its middle, or, when its middle was cut but part of it is still in
// the video, the middle of the biggest part left (at least PART_LEFT frames). A cut drawn by hand took the first half of
// "ภรรยา" (218.29-218.59 s, the word 218.33-218.82 s), its middle fell in it and the word vanished from the subtitles
// though it is still heard (coach 20 Nov). Never a word deleted in the script (gone, fixedWords): the start of a deleted
// "อายุ" was dragged back in on the timeline in the same video, and it must stay out. Same as place_word in render.py.
const PART_LEFT = 4;
function placeWord(start: number, end: number, segments: Segment[], gone?: boolean): { mid: number; half: number } | null {
	const mid = placeFrame((start + end) / 2, segments);
	if (mid !== null) return { mid, half: ((end - start) / 2) * FPS };
	if (gone) return null;
	let best: { mid: number; half: number } | null = null;
	for (const s of segments) {
		const a = Math.max(start * FPS, s.trim);
		const b = Math.min(end * FPS, s.trim + s.frames);
		if (b - a >= PART_LEFT && (!best || b - a > best.half * 2)) best = { mid: s.from + (a + b) / 2 - s.trim, half: (b - a) / 2 };
	}
	return best;
}

const isThai = (text: string) => /[฀-๿]/.test(text);
const fixThai = (text: string) => text.replace(/ํา/g, "ำ");

const charKind = (ch: string) => (/[฀-๿]/.test(ch) ? "thai" : /\d/.test(ch) ? "number" : /[A-Za-z]/.test(ch) ? "latin" : null);

// Polite endings: a Thai sentence usually ends on one, so a space goes after it ("นะครับ ได้ยินไหม").
export const THAI_ENDINGS = new Set(["ครับ", "คับ", "ค่ะ", "คะ", "ค่า", "นะ", "จ้ะ", "จ้า", "ฮะ", "ฮับ", "เนอะ", "นะครับ", "นะคะ"]);
const THAI_MARKS = /[ัิ-ฺ็-๎]/g;
const thaiLetters = (text: string) => text.replace(THAI_MARKS, "").length;

// Thai doesn't put spaces between words, only between phrases. A Thai line gets one where Thai,
// numbers and English letters meet ("5 นาที", "ราคา Komoray"), after a polite ending or ๆ, and
// where the speaker pauses. Returns each word with the space before it. Same as join_thai in render.py.
function joinThai(words: { text: string; start: number; end: number; space?: boolean }[]) {
	let out = "";
	return words.map((w, i) => {
		const prev = words[i - 1];
		let space = "";
		if (prev && out && w.text) {
			const a = charKind(out[out.length - 1]);
			const b = charKind(w.text[0]);
			const ending = (THAI_ENDINGS.has(prev.text) && !THAI_ENDINGS.has(w.text)) || prev.text.endsWith("ๆ");
			// a number said with pauses ("9" "9" "0") stays one number: 990, 2,990 (not typed apart by the user)
			if (w.space || (!(/\d[,.]?$/.test(prev.text) && /^\d/.test(w.text)) && ((a && b && a !== b) || ending || w.start - prev.end >= THAI_PAUSE * FPS))) space = " ";
		}
		out += space + w.text;
		return space + w.text;
	});
}

// Every word that is still in the video, on its timeline (frames), as the subtitles are made from them.
function placedWords(words: Word[], segments: Segment[]) {
	const placed: { text: string; start: number; end: number; space?: boolean; glue?: boolean; br?: boolean }[] = [];
	for (const w of words) {
		const at = placeWord(w.start, w.end, segments, w.gone);
		if (!at) continue;
		const { mid, half } = at;
		placed.push({ text: fixThai(w.text), start: Math.max(0, mid - half), end: mid + half, space: w.space, glue: w.glue, br: w.br });
	}
	return placed;
}

// Whether a plan sent to Make video is over these very words (planned_lines in render.py): asked by the website before
// anything is counted or started, so a page that is behind is told at once and for free.
export function planFits(words: Word[], segments: Segment[], plan: LinePlan[]) {
	const placed = placedWords(words, segments);
	let at = 0;
	for (const line of plan) {
		if (at + line.n > placed.length || Math.abs(placed[at].start - line.from) > 2) return false;
		at += line.n;
	}
	return at === placed.length;
}

// Short subtitle lines on the output timeline, grouped the same way as the final video.
export function subtitleLines(words: Word[], segments: Segment[], look = "clean", size = 100, spacing = 0, splits: number[] = [], spots: SubtitleSpot[] = [], fit?: Fit): Line[] {
	const thai = words.some((w) => isThai(w.text));
	const lastSegment = segments[segments.length - 1];
	const videoEnd = lastSegment ? (lastSegment.trim + lastSegment.frames) / FPS : 0;
	// A line never runs across a Split, so each piece has its own words.
	// A Split inside a cut part breaks where the video picks up again, or the pieces on either side would join.
	const breaks = splits.map((s) => placeFrame(s, segments) ?? segments.find((g) => g.trim / FPS > s)?.from ?? null).filter((f): f is number => f !== null);
	const limits = look === "big" || look === "two" ? LINE_LIMITS[look] : LINE_LIMITS.normal;
	// The line's width in letters at the limit's size, shared out among bigger or more spaced-out letters.
	const maxLetters = Math.floor((limits.thaiLetters * limits.size * THAI_LETTER_EM) / (Math.max(size, limits.size) * THAI_LETTER_EM + spacing) + 1e-9);
	const perLine = thai ? limits.thaiWords : limits.words;
	const maxFrames = (thai ? limits.thaiSeconds : limits.seconds) * FPS;
	const gapFrames = LINE_BREAK_GAP * FPS;

	const placed = placedWords(words, segments);

	type Placed = (typeof placed)[number];
	const lettersOf = (run: Placed[]) => run.reduce((sum, w) => sum + thaiLetters(w.text), 0);
	// Deepgram gives 990 as "9" "9" "0" (and 2,990 as "2," "9" "9" "0"): a line never breaks inside a number (coach 22 Nov:
	// "99" on one line, "0" on the next). Same as inside_number in group_lines (render.py).
	const insideNumber = (last: Placed, first: Placed) => /\d[,.]?$/.test(last.text) && /^\d/.test(first.text);
	// A line's words as shown, and where its second row starts (Two lines).
	const shown = (run: Placed[]) => {
		const texts = thai ? joinThai(run) : run.map((w, k) => (k ? " " : "") + w.text);
		const row2 = look === "two" ? secondRow(texts) : undefined;
		if (row2 !== undefined) texts[row2] = texts[row2].trimStart();
		return { texts, row2 };
	};
	// How wide its widest row is (0 when nothing can be measured yet).
	const widest = (run: Placed[]) => {
		if (!fit) return 0;
		const { texts, row2 } = shown(run);
		const rows = row2 === undefined ? [texts] : [texts.slice(0, row2), texts.slice(row2)];
		return Math.max(...rows.map((row) => fit.measure(row.join("").trim(), texts.join("")) + fit.wordGap * (row.length - 1)));
	};
	const narrow = (run: Placed[]) => !fit || widest(run) <= fit.room;
	const fits = (run: Placed[]) =>
		run.length <= perLine && run[run.length - 1].end - run[0].start <= maxFrames && (!thai || lettersOf(run) <= maxLetters) && narrow(run);
	// A full Thai line: break where it reads best (see THAI_NO_START), carrying the rest to the next
	// line, as long as that still fits. k = how many words stay on this line.
	const bestBreak = (run: Placed[], next: Placed) => {
		const all = [...run, next];
		let best = run.length;
		let bestScore = -Infinity;
		for (let k = 1; k <= run.length; k++) {
			const first = all[k];
			const last = all[k - 1];
			// glue: typed onto the word before it, with no space ("ของ|โค้ช" from a fix): a line never starts there.
			if (insideNumber(last, first) || first.glue || THAI_NO_START.has(first.text) || THAI_ENDINGS.has(first.text) || first.text.startsWith("ๆ")) continue;
			if (k < run.length && (lettersOf(run.slice(0, k)) < Math.max(3, maxLetters * 0.4) || !fits(all.slice(k)))) continue;
			// A word that leans on the next one, or a number apart from its unit, is a poor place to end a line unless the speaker paused there.
			const leans = (THAI_NO_END.has(last.text) || THAI_NUMBER_WORDS.has(last.text) || /\d[,.]?$/.test(last.text)) && !THAI_STARTS.has(first.text) && first.start - last.end < OPEN_PAUSE;
			const score = first.start - last.end + (THAI_STARTS.has(first.text) ? START_BONUS : 0) + (THAI_ENDINGS.has(last.text) ? START_BONUS : 0) - (leans ? NO_END_PENALTY : 0) + 0.3 * k;
			if (score >= bestScore) [best, bestScore] = [k, score];
		}
		// No break was good enough, and the next word must not start the line ("บาท", "ค่ะ"): it goes with the word before it
		// instead (coach 23 Nov: "บาท" still began lines). render.py best_break does the same.
		if (bestScore === -Infinity && run.length > 1 && (THAI_NO_START.has(next.text) || THAI_ENDINGS.has(next.text) || next.glue || next.text.startsWith("ๆ") || insideNumber(run[run.length - 1], next))) return run.length - 1;
		return best;
	};

	// A full English line: k = how many words stay (at least half), the rest carried on if it fits. Not after a word that
	// leads on ("I", "the"), best after a comma or full stop or at a pause. Same as english_break in render.py.
	const englishBreak = (run: Placed[], next: Placed) => {
		const all = [...run, next];
		let best = run.length;
		let bestScore = -Infinity;
		for (let k = Math.ceil(run.length / 2); k <= run.length; k++) {
			if (k < run.length && !fits(all.slice(k))) continue;
			const [last, first] = [all[k - 1], all[k]];
			if (insideNumber(last, first)) continue;
			const end = EN_PUNCT.test(last.text);
			const score = first.start - last.end + (end ? START_BONUS : 0) - (!end && EN_NO_END.has(enWord(last.text)) ? EN_NO_END_COST : 0) + 0.3 * k;
			if (score >= bestScore) [best, bestScore] = [k, score];
		}
		return best;
	};

	// A long number takes longer to say than a line may last ("38990" runs 2 s), so "บาท" after it began the next line
	// (coach 26 Nov). Alone with its number it stays, as long as the line is wide enough. Same in group_lines (render.py).
	const unitStays = (run: Placed[], w: Placed) => run.length === 1 && /\d[,.]?$/.test(run[0].text) && THAI_NO_START.has(w.text) && lettersOf([...run, w]) <= maxLetters && narrow([...run, w]);

	const groups: Placed[][] = [];
	let current: Placed[] = [];
	for (const w of placed) {
		const crossesSplit = current.length > 0 && breaks.some((b) => current[current.length - 1].start < b && b <= w.start + 0.01);
		// br: two spaces typed before it in Edit text, a new line here (coach 20 Nov). Same in group_lines (render.py).
		if (crossesSplit || (current.length && w.br) || (current.length && w.start - current[current.length - 1].end > gapFrames)) {
			// Ended by a pause after a word that leads on: that word starts the next line (coach 20 Nov). Never across a
			// Split or a typed line break (two spaces), and never in Thai.
			const last = current[current.length - 1];
			const carry = !thai && !crossesSplit && !w.br && w.start - last.end <= EN_CARRY_PAUSE * FPS && !EN_PUNCT.test(last.text) && EN_NO_END.has(enWord(last.text));
			if (!carry || current.length > 1) groups.push(carry ? current.slice(0, -1) : current); // a lone such word just waits for the next
			current = carry ? [last] : [];
		} else if (current.length && !fits([...current, w]) && !(thai && unitStays(current, w))) {
			const k = thai ? bestBreak(current, w) : englishBreak(current, w);
			groups.push(current.slice(0, k));
			current = current.slice(k);
		}
		current.push(w);
	}
	if (current.length) groups.push(current);

	// The rules above keep some words together even when the line they make is too wide: it is cut here after all, at
	// the longest start that fits and, where one does, never inside a number nor before a word that can't start a line.
	const narrowed = (line: Placed[]) => {
		const out: Placed[][] = [];
		let rest = line;
		while (rest.length > 1 && !narrow(rest)) {
			const ends = Array.from({ length: rest.length - 1 }, (_, i) => rest.length - 1 - i).filter((k) => narrow(rest.slice(0, k)));
			const good = ends.find((k) => !insideNumber(rest[k - 1], rest[k]) && !rest[k].glue && !(thai && (THAI_NO_START.has(rest[k].text) || THAI_ENDINGS.has(rest[k].text))));
			const k = good ?? ends[0] ?? 1;
			out.push(rest.slice(0, k));
			rest = rest.slice(k);
		}
		return [...out, rest];
	};
	const done = fit ? groups.flatMap(narrowed) : groups;

	return done.map((line, i) => {
		let to = line[line.length - 1].end;
		// Hold each line until the next one starts (if close), so subtitles don't flicker.
		const next = done[i + 1];
		if (next && next[0].start - to < gapFrames) to = next[0].start;
		// ...but never past a Split (a Layout's edge, Subtitles here): neither the hold nor a last word spoken across it may
		// carry the line, at its part's height, into the next scene (coach 4 Dec). Same in build_subtitles (render.py).
		const edges = breaks.filter((b) => b > line[0].start + 0.01 && b < to);
		if (edges.length) to = Math.min(...edges);
		const { texts, row2 } = shown(line);
		// Only a single word too wide for a row is left by now: it is drawn as much smaller as it needs.
		const wide = widest(line);
		const shrink = fit && wide > fit.room ? Math.floor((fit.room / wide) * 1000) / 1000 : undefined;
		const source = lineSource(line[0].start, segments);
		const position = source === null ? undefined : spots.find((s) => source >= s.start && source < s.end)?.position;
		const piece = source !== null && splits.length ? pieceAt(splits, source, videoEnd) : undefined;
		const before = done[i - 1];
		const afterPause = !before || line[0].start - before[before.length - 1].end >= POP_PAUSE * FPS;
		return { from: line[0].start, to, text: texts.join(""), parts: texts.map((text, k) => ({ text, from: line[k].start })), row2, piece, position, afterPause, ...(shrink !== undefined && { shrink }) };
	});
}
