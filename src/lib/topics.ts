// Topics (coach 2 Dec, "like Kallaway"): a list of up to TOPICS.max points drawn as one of six shapes, each point
// coming in when the speaker says its number ("ข้อ 1", "two", "3") with nobody moving anything on the Timeline.
// The twin is topics_frame / topics_events in modal_app/render.py: the same shapes, places, sizes and strength for every
// frame. When each point comes in (reveals) is worked out here only, from the words, and handed to the final video
// by api/render (withTopicReveals), so the number finding needs no twin.
// Sizes in px of the final video; times in its seconds.
import { type Fades, fadeLevel, readFades } from "./fades";
import type { OwnFont } from "./font-info";
import type { Point } from "./graphic-shapes";
import { FONTS, type FontId, readFont } from "./subtitle-style";
import { FPS, type Segment, toOutSeconds } from "./timeline";

// Second round (coach 2 Dec, later): Bar chart became Plain (the first cards without the numbers, corners as round as
// asked) and Circle became Tag (square cards, a shaded bar down the left edge, the right end cut at 45°). Saved lists
// with the old names are read as the new looks (readTopics).
export type TopicLayout = "cards" | "plain" | "pyramid" | "funnel" | "tag" | "path" | "ranked";
export type TopicMotion = "pop" | "slide" | "rise" | "board" | "turn" | "unroll" | "flash" | "jelly" | "type";
// all: every point almost at once, all staying. word: when the words typed in `cue` are said, then a number.
export type TopicTiming = "all" | "said" | "even" | "word";
export type TopicOrder = "top" | "bottom";

// The six ready-made looks: each picks its own colours, movement and corners, which can then be changed.
// numbers: whether a look starts with each point's number (every look can switch it, coach 2 Dec).
export const TOPIC_LAYOUTS: Record<TopicLayout, { name: string; note: string; color: string; ink: string; accent: string; motion: TopicMotion; round: number; numbers: boolean }> = {
	cards: { name: "Cards", note: "A stack of cards with their numbers, the one being talked about lit up", color: "#FFFFFF", ink: "#111111", accent: "#FFE600", motion: "pop", round: 0.6, numbers: true },
	plain: { name: "Plain", note: "Cards with a bar down the left, each a shade lighter, corners as round as you like", color: "#FFFFFF", ink: "#111111", accent: "#2F80ED", motion: "slide", round: 0.3, numbers: false },
	pyramid: { name: "Pyramid", note: "A triangle in steps, from its tip or from its base", color: "#FFFFFF", ink: "#111111", accent: "#FF8A3D", motion: "rise", round: 0, numbers: true },
	funnel: { name: "Funnel", note: "Wide at the top, narrowing down to its spout", color: "#FFFFFF", ink: "#111111", accent: "#4ADE80", motion: "pop", round: 0, numbers: true },
	tag: { name: "Tag", note: "Square cards, a bar down the left a shade lighter each time, the right end cut slanting", color: "#FFFFFF", ink: "#111111", accent: "#F2477E", motion: "board", round: 0, numbers: false },
	path: { name: "Path", note: "A road of points, the line growing to each one", color: "#FFFFFF", ink: "#111111", accent: "#A78BFA", motion: "slide", round: 0, numbers: true },
	ranked: { name: "Ranked", note: "Dark glossy bars numbered 01, 02 … with a red edge; a shine sweeps the one being talked about", color: "#333333", ink: "#FFFFFF", accent: "#E1121B", motion: "rise", round: 0.15, numbers: true },
};
// Ranked (coach 3 Dec, "as near the reference as you can": Kallaway's "The 6 Metrics" list). row / gap: a bar's height and
// the space under it, shares of the letters' size and of a bar. The bar's gloss: a lighter top
// half (sheen, how strong), a soft light at its top right (glint); edge: the red strip on its left, share of a row;
// num: the 01 as a share of the letters; shine: the light that sweeps the point being talked about, starting `from` seconds
// after it comes, taking `time`, as wide as `wide` rows, slanting `slant` rows, this strong; lit: how much lighter its bar.
export const RANKED = { row: 1.6, gap: 0.3, sheen: 0.07, glint: 0.4, edge: 0.09, num: 0.72, shine: { from: 0.15, time: 0.7, wide: 2.2, slant: 0.6, solid: 0.4, blur: 0.3 }, lit: 0.16 };
export const TOPIC_MOTIONS: Record<TopicMotion, { name: string; note: string }> = {
	pop: { name: "Pop", note: "Springs up to its size" },
	slide: { name: "Slide in", note: "Shoots in from the left" },
	rise: { name: "Rise", note: "Rises softly into place" },
	board: { name: "Flip board", note: "Flips over and over top to bottom, like an airport board" },
	turn: { name: "Flip side", note: "Turns round on its side" },
	unroll: { name: "Unroll", note: "Unrolls from the left like a paper scroll" },
	flash: { name: "Flash", note: "Comes in with one bright white flash" },
	jelly: { name: "Jelly", note: "Wobbles in like jelly" },
	type: { name: "Type in", note: "Typed in letter by letter, its card racing in behind" },
};

// Same as TOPICS in render.py. enter: seconds a point takes to come in. lead: it starts this long before the number is
// said, so it has landed as it is heard. text: px of the topic's letters (coach: up to 200 since 3 Dec). jelly: seconds it wobbles.
// type (Type in, coach 3 Dec "like Kallaway"; the first try, letters racing ahead of their card, did not read as typing): its
// card opens in `open` seconds, then from `start` the letters are typed one every `letter` seconds (a whole point at most `most`),
// each popping in over `fade`, behind a cursor that blinks (every `blink`) for `caret` seconds after the last letter; the cursor
// as wide and tall as those shares of the letters' size. glow: the lit point's glow, a wide soft one and a near one (blurs as
// shares of a row) and how strong. flash: seconds the white flash takes to fade. shade: how far toward the card's colour the last point's bar is. tint:
// how far toward it a lit Plain or Tag card is.
export const TOPICS = { max: 10, maxText: 40, maxCue: 24, size: { min: 0.4, max: 1 }, text: { min: 24, max: 200 }, enter: 0.4, fade: 0.25, lead: 0.1, all: 0.08, jelly: 0.75, flash: 0.3, shade: 0.7, tint: 0.6, type: { open: 0.25, start: 0.15, letter: 0.055, most: 1.4, fade: 0.02, caret: 0.75, blink: 0.25, caretWide: 0.07, caretTall: 0.8 }, glow: { blur: 0.8, near: 0.25, solid: 1 } };

// start / end: its strip. x / y: its middle, shares of the video. size: its width, share of the video's width.
// color: the shapes; ink: letters on them; accent: the point being talked about. dim: the ones before it fade back.
// round: corners of Cards and Plain, 0 square .. 1 as round as a row is tall. numbers: each point's number is shown. order: Pyramid's first point at the tip (top) or the base (bottom). cue: what is said before the
// number when `when` is "word". font: as a banner's (ownFont for "own"; left out: Kanit).
// reveals: when each point comes in, filled in for drawing (withTopicReveals), never saved.
export type TopicsGraphic = {
	id: string;
	kind: "topics";
	start: number;
	end: number;
	layout: TopicLayout;
	motion: TopicMotion;
	topics: string[];
	x: number;
	y: number;
	size: number;
	text: number;
	color: string;
	ink: string;
	accent: string;
	when: TopicTiming;
	dim: boolean;
	round: number;
	numbers: boolean;
	order: TopicOrder;
	cue: string;
	cues?: string[]; // what is said for each point, typed in (coach 2 Dec: "First", then "Number two"); "" = found as usual
	name?: string; // its own name, renamed (coach 2 Dec); none = the look's
	font?: FontId | "own";
	ownFont?: OwnFont;
	reveals?: number[];
	glow?: true; // the point being talked about glows in the Now colour (coach 3 Dec); none = no glow, as lists made before
	// Heading over the list (coach 3 Dec, Kallaway's "The 6 Metrics That / Matter For Views"): title, a white line; tag, a line
	// on a box in the Now colour; slant, words of either drawn in a slanted serif (the first place they are found). None: no heading.
	title?: string;
	tag?: string;
	slant?: string;
} & Fades;

export const newTopics = (start: number, end: number, layout: TopicLayout = "cards"): TopicsGraphic => {
	const look = TOPIC_LAYOUTS[layout];
	return { id: crypto.randomUUID(), kind: "topics", start, end, layout, motion: look.motion, topics: ["First point", "Second point", "Third point"], x: 0.5, y: 0.4, size: 0.86, text: 60, color: look.color, ink: look.ink, accent: look.accent, when: "said", dim: true, round: look.round, numbers: look.numbers, order: "bottom", cue: "", glow: true }; // a new list starts At the base and with Glow on (coach 3 Dec; lists saved before keep what they had)
};
export const topicsName = (g: Pick<TopicsGraphic, "layout"> & { name?: string }) => g.name?.trim() || topicsNameOf(g);
const topicsNameOf = (g: Pick<TopicsGraphic, "layout">) => `${(TOPIC_LAYOUTS[g.layout] ?? TOPIC_LAYOUTS[OLD_LAYOUTS[g.layout] ?? "cards"]).name} list`; // a look saved under its old name too

const HEX = /^#[0-9a-fA-F]{6}$/;
const within = (n: unknown, min: number, max: number, other: number, steps: number) => {
	const v = typeof n === "number" && Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : other;
	return Math.round(v * steps) / steps;
};
export const cleanTopic = (text: unknown) =>
	String(text ?? "")
		.replace(/[\n\r\t]/g, " ")
		.replace(/[{}\\]/g, "") // marks the subtitle file would read as its own
		.slice(0, TOPICS.maxText);
const OLD_LAYOUTS: Record<string, TopicLayout> = { bars: "plain", ring: "tag" };
export const cleanCue = (cue: unknown) =>
	String(cue ?? "")
		.replace(/[\n\r\t{}\\]/g, " ")
		.slice(0, TOPICS.maxCue);

// One saved Topics graphic with every value inside its limits (start / end and id already checked by readGraphics).
export function readTopics(raw: Record<string, unknown>, shared: { id: string; start: number; end: number; x: number; y: number }): TopicsGraphic | null {
	const topics = (Array.isArray(raw.topics) ? raw.topics : []).slice(0, TOPICS.max).map(cleanTopic);
	if (!topics.length) return null;
	const named = typeof raw.layout === "string" ? (OLD_LAYOUTS[raw.layout] ?? raw.layout) : "";
	const layout = Object.hasOwn(TOPIC_LAYOUTS, named) ? (named as TopicLayout) : "cards";
	const look = TOPIC_LAYOUTS[layout];
	const colour = (c: unknown, other: string) => (typeof c === "string" && HEX.test(c) ? c.toUpperCase() : other);
	const font = raw.font !== undefined ? readFont(raw.font, raw.ownFont) : null;
	return {
		id: shared.id,
		kind: "topics",
		start: shared.start,
		end: shared.end,
		layout,
		motion: typeof raw.motion === "string" && Object.hasOwn(TOPIC_MOTIONS, raw.motion) ? (raw.motion as TopicMotion) : look.motion,
		topics,
		x: shared.x,
		y: shared.y,
		size: within(raw.size, TOPICS.size.min, TOPICS.size.max, 0.86, 1000),
		text: within(raw.text, TOPICS.text.min, TOPICS.text.max, 60, 1),
		color: colour(raw.color, look.color),
		ink: colour(raw.ink, look.ink),
		accent: colour(raw.accent, look.accent),
		when: raw.when === "even" || raw.when === "all" || raw.when === "word" ? raw.when : "said",
		dim: raw.dim !== false,
		round: within(raw.round, 0, 1, look.round, 100),
		numbers: typeof raw.numbers === "boolean" ? raw.numbers : look.numbers,
		order: raw.order === "bottom" ? "bottom" : "top",
		cue: cleanCue(raw.cue),
		...(Array.isArray(raw.cues) && { cues: topics.map((_, i) => cleanCue((raw.cues as unknown[])[i])) }),
		...(typeof raw.name === "string" && raw.name.trim() && { name: raw.name.replace(/[\n\r\t]/g, " ").trim().slice(0, 40) }),
		...(font && { font: font.font, ...(font.ownFont && { ownFont: font.ownFont }) }),
		...(raw.glow === true && { glow: true as const }),
		...(typeof raw.title === "string" && raw.title.trim() && { title: cleanTopic(raw.title) }),
		...(typeof raw.tag === "string" && raw.tag.trim() && { tag: cleanTopic(raw.tag) }),
		...(typeof raw.slant === "string" && raw.slant.trim() && { slant: cleanCue(raw.slant).trim() }),
		...readFades(raw),
	};
}
// Its font for drawing: a built-in one by its id, else its own (falling back to Kanit where it can't load).
export const topicsFont = (g: Pick<TopicsGraphic, "font">): FontId | "own" => (g.font === "own" ? "own" : g.font && Object.hasOwn(FONTS, g.font) ? g.font : "kanit");

// ---- when each point comes in ----

const THAI_NUMBERS = ["หนึ่ง", "สอง", "สาม", "สี่", "ห้า", "หก", "เจ็ด", "แปด", "เก้า", "สิบ"];
const EN_NUMBERS = ["one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
const EN_ORDINALS = ["first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth"];
// 1 to 10 in the other spoken languages (lib/languages.ts), written as plain() leaves them (no accents). A video's own
// language counts, and English in every language (coach 2 Dec: some say numbers in English).
const NUMBER_WORDS: Record<string, string[][]> = {
	es: [["uno", "una", "primero", "primera"], ["dos", "segundo", "segunda"], ["tres", "tercero", "tercera"], ["cuatro", "cuarto"], ["cinco", "quinto"], ["seis", "sexto"], ["siete"], ["ocho"], ["nueve"], ["diez"]],
	fr: [["un", "une", "premier", "premiere"], ["deux", "deuxieme"], ["trois", "troisieme"], ["quatre"], ["cinq"], ["six"], ["sept"], ["huit"], ["neuf"], ["dix"]],
	de: [["eins", "ein", "eine", "erstens"], ["zwei", "zweitens"], ["drei", "drittens"], ["vier"], ["funf"], ["sechs"], ["sieben"], ["acht"], ["neun"], ["zehn"]],
	pt: [["um", "uma", "primeiro", "primeira"], ["dois", "duas", "segundo"], ["tres", "terceiro"], ["quatro"], ["cinco"], ["seis"], ["sete"], ["oito"], ["nove"], ["dez"]],
	it: [["uno", "una", "primo"], ["due", "secondo"], ["tre", "terzo"], ["quattro"], ["cinque"], ["sei"], ["sette"], ["otto"], ["nove"], ["dieci"]],
	nl: [["een", "eerste"], ["twee"], ["drie"], ["vier"], ["vijf"], ["zes"], ["zeven"], ["acht"], ["negen"], ["tien"]],
	pl: [["jeden", "jedna"], ["dwa", "dwie"], ["trzy"], ["cztery"], ["piec"], ["szesc"], ["siedem"], ["osiem"], ["dziewiec"], ["dziesiec"]],
	id: [["satu", "pertama"], ["dua", "kedua"], ["tiga", "ketiga"], ["empat"], ["lima"], ["enam"], ["tujuh"], ["delapan"], ["sembilan"], ["sepuluh"]],
	ru: [["один", "одна"], ["два", "две"], ["три"], ["четыре"], ["пять"], ["шесть"], ["семь"], ["восемь"], ["девять"], ["десять"]],
	uk: [["один", "одна"], ["два", "дві"], ["три"], ["чотири"], ["пять"], ["шість"], ["сім"], ["вісім"], ["девять"], ["десять"]],
	bg: [["едно", "един", "една"], ["две", "два"], ["три"], ["четири"], ["пет"], ["шест"], ["седем"], ["осем"], ["девет"], ["десет"]],
	fi: [["yksi"], ["kaksi"], ["kolme"], ["nelja"], ["viisi"], ["kuusi"], ["seitseman"], ["kahdeksan"], ["yhdeksan"], ["kymmenen"]],
	no: [["en", "ett"], ["to"], ["tre"], ["fire"], ["fem"], ["seks"], ["sju"], ["atte"], ["ni"], ["ti"]],
	ca: [["un", "una"], ["dos", "dues"], ["tres"], ["quatre"], ["cinc"], ["sis"], ["set"], ["vuit"], ["nou"], ["deu"]],
};
// "One" that is also "a" ("one of them", "un ejemplo"): it counts only right after a word that points at a list.
const ALSO_A = new Set(["one", "un", "une", "uno", "una", "um", "uma", "een", "ein", "eine", "en", "ett"]);
// Words said before a number that point at a list ("ข้อ 2", "ที่สาม", "number 4", "punto 3").
const LEAD_WORDS = ["ข้อที่", "ข้อ", "อันดับที่", "อันดับ", "อันที่", "ที่", "เรื่องที่", "ขั้นที่", "ขั้นตอนที่", "number", "no", "step", "tip", "point", "numero", "nummer", "punto", "punkt", "punt", "paso", "etape", "schritt", "passo", "stap", "krok", "langkah", "nomor", "номер", "пункт", "kohta", "#"];
const LEADS = new RegExp(`^(${LEAD_WORDS.join("|")})`);

// A word as compared: small letters, no accents (Latin ones only: Thai marks stay), no marks around it.
export const plain = (word: string) =>
	word
		.toLowerCase()
		.normalize("NFD")
		.replace(/[̀-ͯ]/g, "")
		.replace(/[\s.,!?:;()"'“”‘’]/g, "");

function numberIn(t: string, language?: string): number | null {
	const digits = t.match(/^(\d{1,2})(st|nd|rd|th)?$/);
	if (digits) {
		const n = Number(digits[1]);
		return n >= 1 && n <= TOPICS.max ? n : null;
	}
	for (const list of [THAI_NUMBERS, EN_NUMBERS, EN_ORDINALS]) {
		const k = list.indexOf(t);
		if (k >= 0) return k + 1;
	}
	const own = language ? NUMBER_WORDS[language] : undefined;
	const k = own ? own.findIndex((words) => words.includes(t)) : -1;
	return k >= 0 ? k + 1 : null;
}

// The point number a spoken word is, or null: the word alone, or after a lead said in the same word ("ข้อ2").
// Only a whole word (Thai is said in words: "สามารถ" is not 3).
export function spokenNumber(word: string, language?: string): number | null {
	const t = plain(word);
	if (!t) return null;
	const whole = numberIn(t, language);
	if (whole !== null) return whole;
	const rest = t.replace(LEADS, "");
	return rest && rest !== t ? numberIn(rest, language) : null;
}

// Words as compared with what is typed for a point: plain, a number word 1 to 10 (Thai or English) written as its digits,
// so "ข้อที่สอง" typed matches "ข้อที่ 2" heard. Both sides the same way, so a number inside a longer word does no harm.
const NUMBER_FORMS = [...THAI_NUMBERS.map((w, i) => [w, String(i + 1)]), ...EN_NUMBERS.map((w, i) => [w, String(i + 1)])].sort((a, b) => b[0].length - a[0].length);
const NUMBER_FORM = new RegExp(NUMBER_FORMS.map(([w]) => w).join("|"), "g");
export const sayForm = (words: string) => plain(words).replace(NUMBER_FORM, (w) => NUMBER_FORMS.find(([f]) => f === w)?.[1] ?? w);

const centi = (t: number) => Math.round(t * 100) / 100;

// Evenly over the strip: the first one almost at once.
function evenly(g: Pick<TopicsGraphic, "start" | "end">, n: number) {
	const span = Math.max(0.2, g.end - g.start);
	return Array.from({ length: n }, (_, i) => centi(g.start + Math.min(0.2, span * 0.05) + (span * 0.85 * i) / n));
}

type Said = { text: string; start: number; gone?: boolean };

// words: what is said, as the script shows it (times of the original video; gone: cut). Each point comes in on the
// first time its number is said after the one before came in.
// When each point's number is first said (after the one before), or null where it never is. With `when` "word", only a
// number right after the words of `cue` ("ข้อที่", "Number"), said apart or in one word with it.
export function topicHeard(g: Pick<TopicsGraphic, "start" | "end" | "topics" | "when" | "cue" | "cues">, words: Said[], segments: Segment[], language?: string): (number | null)[] {
	const n = g.topics.length;
	const kept = (t: number) => segments.some((s) => t * FPS >= s.trim && t * FPS < s.trim + s.frames);
	const heard = words.filter((w) => !w.gone && kept(w.start));
	const cue = g.when === "word" ? plain(g.cue) : "";
	const said: { at: number; k: number }[] = [];
	heard.forEach((w, j) => {
		const t = plain(w.text);
		let k: number | null = null;
		if (cue) {
			if (t.startsWith(cue) && t.length > cue.length) k = numberIn(t.slice(cue.length), language);
			else if (numberIn(t, language) !== null) {
				const before = heard
					.slice(Math.max(0, j - 4), j)
					.map((b) => plain(b.text))
					.join("");
				if (before.endsWith(cue)) k = numberIn(t, language);
			}
		} else {
			k = spokenNumber(w.text, language);
			// "one" alone, which is also "a", needs a lead word just before it.
			if (k !== null && ALSO_A.has(t) && !(j > 0 && LEAD_WORDS.includes(plain(heard[j - 1].text)))) k = null;
		}
		if (k === null) return;
		const at = toOutSeconds(w.start, segments);
		if (at >= g.start - 0.05 && at < g.end) said.push({ at, k });
	});
	// "Type what I say for each point" on (coach 3 Dec: point 2 came in on "ต้องมี 2 ลายเซ็นต์" though "กฎข้อที่สอง" was typed):
	// only what is typed counts, never a number heard on its own. A point's box left empty: the point's own words. Said one
	// after another (up to 12 words); a number may be said as a word or in digits ("สอง" = "2"), nothing else is guessed.
	const own = g.cues ? g.topics.map((t, i) => sayForm(g.cues?.[i]?.trim() ? (g.cues[i] as string) : t)) : [];
	if (g.cues) said.length = 0;
	for (let i = 0; i < n; i++) {
		if (!own[i]) continue;
		for (let k = said.length - 1; k >= 0; k--) if (said[k].k === i + 1) said.splice(k, 1);
		heard.forEach((w, j) => {
			let joined = "";
			for (let m = j; m < Math.min(heard.length, j + 12); m++) {
				joined += sayForm(heard[m].text);
				if (joined === own[i]) {
					const at = toOutSeconds(heard[m].start, segments);
					if (at >= g.start - 0.05 && at < g.end) said.push({ at, k: i + 1 });
					return;
				}
				if (!own[i].startsWith(joined)) return;
			}
		});
	}
	said.sort((a, b) => a.at - b.at);
	const found: (number | null)[] = [];
	let after = g.start - 0.05;
	for (let i = 0; i < n; i++) {
		const hit = said.find((w) => w.k === i + 1 && w.at >= after);
		found.push(hit ? hit.at : null);
		if (hit) after = hit.at + 0.2;
	}
	return found;
}

export function topicReveals(g: Pick<TopicsGraphic, "start" | "end" | "topics" | "when" | "cue" | "cues">, words: Said[] | null, segments: Segment[], language?: string): number[] {
	const n = g.topics.length;
	if (g.when === "all") {
		// Still show all (coach 2 Dec): one after another almost at once, then all of them stay.
		const first = g.start + Math.min(0.2, Math.max(0.2, g.end - g.start) * 0.05);
		return Array.from({ length: n }, (_, i) => centi(Math.min(g.end - 0.1, first + TOPICS.all * i)));
	}
	if (g.when === "even" || !words) return evenly(g, n);
	const found = topicHeard(g, words, segments, language).map((t) => (t === null ? null : Math.max(g.start, t - TOPICS.lead)));
	// The ones never said, evenly between what is known on either side.
	const out = [...found];
	for (let i = 0; i < n; i++) {
		if (out[i] !== null) continue;
		let j = i;
		while (j < n && out[j] === null) j++;
		const from = i === 0 ? g.start : (out[i - 1] as number);
		const to = Math.max(from, j < n ? (out[j] as number) : g.end - 0.2);
		const m = j - i;
		// The first point never said comes in at the start; others between the ones on either side.
		for (let k = i; k < j; k++) out[k] = i === 0 ? from + ((to - from) * (k - i)) / m : from + ((to - from) * (k - i + 1)) / (m + 1);
		i = j - 1;
	}
	let last = -Infinity;
	return out.map((t) => {
		const at = centi(Math.min(g.end - 0.1, Math.max(g.start, t as number, last + 0.15)));
		last = at;
		return at;
	});
}

// The graphics as drawn: each Topics graphic with its reveals (the preview, and api/render for the final video). Each
// list read through readTopics first: one saved before a field was added (corners, numbers, a look's old name) has
// it filled in as render.py fills it, or the preview drew NaN corners (2 Dec).
export function withTopicReveals<G extends { kind: string }>(graphics: G[] | undefined, words: Said[] | null, segments: Segment[], language?: string): G[] {
	return (graphics ?? []).map((g) => {
		if (g.kind !== "topics") return g;
		const raw = g as unknown as TopicsGraphic;
		const read = readTopics(raw as unknown as Record<string, unknown>, raw) ?? raw;
		return { ...g, ...read, reveals: topicReveals(read, words, segments, language) } as unknown as G;
	});
}

// ---- Make room (coach 2 Dec): the speaker made small while a list shows, with Frame Me ----

// The Frame Me item that shrinks the speaker for a list carries the list's id, so it keeps to the list's strip.
export const roomId = (g: Pick<TopicsGraphic, "id">) => `r-${g.id}`.slice(0, 40);
// Frames with every list's room on its list's strip, a room whose list is gone taken away; null: nothing to change.
export function roomFrames<F extends { id: string; start: number; end: number }>(frames: F[], graphics: { kind: string; id: string; start: number; end: number }[]): F[] | null {
	const lists = new Map(graphics.filter((g) => g.kind === "topics").map((g) => [roomId(g), g]));
	let changed = false;
	const out = frames.flatMap((f) => {
		if (!f.id.startsWith("r-")) return [f];
		const g = lists.get(f.id);
		if (!g) {
			changed = true;
			return [];
		}
		if (f.start === g.start && f.end === g.end) return [f];
		changed = true;
		return [{ ...f, start: g.start, end: g.end }];
	});
	return changed ? out : null;
}

// ---- what is on a frame ----

// blur: drawn soft, px (Glow: libass \blur there, here a Gaussian of GLOW_SIGMA times it).
export type TopicShape = { id: string; points: Point[]; color: string; opacity: number; blur?: number };
// sx / sy: how much wider and taller than its size it is drawn (about x, y). clip: only from x0 to x1 shows (Unroll).
// type: being typed in (Type in): [seconds since the typing started, seconds between letters, 1 if the cursor shows now];
// letter k is typedLetter solid; the cursor stands after the letters shown (typedCount).
export type TopicText = { id: string; text: string; x: number; y: number; size: number; sx: number; sy: number; color: string; opacity: number; anchor: "center" | "left"; clip?: [number, number]; type?: [number, number, number] };
// The heading's lines (title, tag), each drawn by each side with its own fonts, so that a tag's box fits its letters there:
// centred on x, its middle on y, `size` px letters; parts: its words in turn, slanted ones in HEADING_SLANT's font; box: the
// tag's box, padX / padY of size round the letters, opened from the left `open` of the way.
export type HeadingPart = { text: string; slant: boolean; opacity: number };
// fit: px it may be wide at most (with the box): wider, the whole line is drawn smaller to fit, each side measuring its own letters.
export type HeadingLine = { id: "title" | "tag"; x: number; y: number; size: number; fit: number; color: string; parts: HeadingPart[]; box?: { color: string; open: number; opacity: number; padX: number; padY: number } };
export type TopicsFrame = { shapes: TopicShape[]; texts: TopicText[]; heading?: HeadingLine[] };
// Same as HEADING in render.py. size: the heading's letters, times the points'. gap: space under it, line: between its
// lines, pad: round the tag's letters (shares of its size). word: seconds between the title's words coming in, fade: each
// taking this long; tag: the tag's box starts opening this long after the title (with no title: at once), taking open, its
// words fading in over fade after it is half open.
export const HEADING = { fit: 0.92, most: 0.11, least: 1.2, size: 2, gap: 0.4, line: 0.06, padX: 0.14, padY: 0.04, word: 0.09, fade: 0.15, tag: 0.35, open: 0.3 };
// The slanted words' font (Trirong Italic, Thai and English, as libass finds it on the renderer), its height in ems.
export const HEADING_SLANT = { name: "Trirong", em: 1.734 };

// A heading line cut into its words (a word keeps the spaces after it) and, inside, where the slanted words start and end.
// word: which word each part is in. The slanted words are found as typed, big or small letters alike where that keeps the length.
export function headingParts(line: string, slant: string | undefined): { text: string; slant: boolean; word: number }[] {
	const s = (slant ?? "").trim();
	const same = line.toLowerCase().length === line.length && s.toLowerCase().length === s.length;
	const at = s ? (same ? line.toLowerCase().indexOf(s.toLowerCase()) : line.indexOf(s)) : -1;
	const [a, b] = at < 0 ? [-1, -1] : [at, at + s.length];
	const out: { text: string; slant: boolean; word: number }[] = [];
	let pos = 0;
	(line.match(/\S+\s*|\s+/g) ?? []).forEach((token, word) => {
		const cuts = [pos, ...[a, b].filter((c) => c > pos && c < pos + token.length), pos + token.length];
		for (let k = 0; k + 1 < cuts.length; k++) out.push({ text: line.slice(cuts[k], cuts[k + 1]), slant: cuts[k] >= a && cuts[k] < b, word });
		pos += token.length;
	});
	return out;
}

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));
const cubic = (p: number) => 1 - (1 - p) ** 3;
const back = (p: number) => 1 + 2.70158 * (p - 1) ** 3 + 1.70158 * (p - 1) ** 2;
const ROUND = 6; // corners on each round corner
const CIRCLE = 32; // corners of a circle

function roundRect(cx: number, cy: number, w: number, h: number, r: number): Point[] {
	const rr = Math.min(r, w / 2, h / 2);
	const out: Point[] = [];
	const corners: [number, number, number][] = [
		[cx + w / 2 - rr, cy - h / 2 + rr, -90],
		[cx + w / 2 - rr, cy + h / 2 - rr, 0],
		[cx - w / 2 + rr, cy + h / 2 - rr, 90],
		[cx - w / 2 + rr, cy - h / 2 + rr, 180],
	];
	for (const [x, y, from] of corners) {
		for (let k = 0; k <= ROUND; k++) {
			const a = ((from + (90 * k) / ROUND) * Math.PI) / 180;
			out.push([x + rr * Math.cos(a), y + rr * Math.sin(a)]);
		}
	}
	return out;
}
const circle = (cx: number, cy: number, r: number): Point[] => Array.from({ length: CIRCLE }, (_, k): Point => [cx + r * Math.cos((2 * Math.PI * k) / CIRCLE), cy + r * Math.sin((2 * Math.PI * k) / CIRCLE)]);

// A colour `f` of the way from a to b (#RRGGBB), as mix_hex in render.py.
export function mixHex(a: string, b: string, f: number) {
	const ch = (c: string, k: number) => parseInt(c.slice(1 + 2 * k, 3 + 2 * k), 16);
	return `#${[0, 1, 2].map((k) => Math.round(ch(a, k) + (ch(b, k) - ch(a, k)) * f).toString(16).padStart(2, "0")).join("")}`.toUpperCase();
}

// The part of a shape left of x = cut (Unroll): the shape's corners in order, a corner on the cut where an edge crosses it.
function leftOf(points: Point[], cut: number): Point[] {
	const out: Point[] = [];
	const cross = (p: Point, c: Point): Point => [cut, p[1] + ((c[1] - p[1]) * (cut - p[0])) / (c[0] - p[0])];
	for (let i = 0; i < points.length; i++) {
		const c = points[i];
		const p = points[(i + points.length - 1) % points.length];
		const cin = c[0] <= cut;
		const pin = p[0] <= cut;
		if (cin) {
			if (!pin) out.push(cross(p, c));
			out.push(c);
		} else if (pin) out.push(cross(p, c));
	}
	return out;
}
// The part right of x = cut: leftOf seen in a mirror.
const rightOf = (points: Point[], cut: number): Point[] => leftOf(points.map(([x, y]): Point => [-x, y]), -cut).map(([x, y]): Point => [-x, y]);

// The letters of a text as typed in: one per character, a Thai vowel or tone mark (or an accent, a joiner) kept with the
// letter before it, so no mark is ever shown alone. Same as topic_letters in render.py.
const MARK = /[\u0E31\u0E34-\u0E3A\u0E47-\u0E4E\u0300-\u036F\u200D\uFE0F]/;
export function topicLetters(text: string): string[] {
	const out: string[] = [];
	for (const c of Array.from(text)) {
		if (out.length && (MARK.test(c) || out[out.length - 1].endsWith("\u200D"))) out[out.length - 1] += c;
		else out.push(c);
	}
	return out;
}
// How solid letter k of a typed text is (TopicText type), 0..1. Same as typed_letter in render.py.
export const typedLetter = (type: [number, number, number], k: number) => clamp((type[0] - k * type[1]) / TOPICS.type.fade, 0, 1);
// How many letters show at all, so where the cursor stands. Same as typed_count in render.py.
export const typedCount = (type: [number, number, number], count: number) => Array.from({ length: count }, (_, k) => k).filter((k) => typedLetter(type, k) > 0).length;
// The preview's Gaussian sigma for a libass \blur of 1. Not yet measured against libass on the staging renderer.
export const GLOW_SIGMA = 0.42;

type Pose = { sx: number; sy: number; dx: number; dy: number; opacity: number; grow: number; roll: number; flash: number; typing?: number };
// How a point stands `since` seconds after it came in: grown (sx, sy about its middle), moved, how solid, and how much
// of it has unrolled (roll, 1 = all).
function arrival(motion: TopicMotion, since: number, width: number, height: number): Pose {
	const p = clamp(since / TOPICS.enter, 0, 1);
	const q = cubic(p);
	const quick = clamp(since / 0.05, 0, 1);
	if (motion === "pop") {
		const s = 0.5 + 0.5 * back(p);
		return { sx: s, sy: s, dx: 0, dy: 0, opacity: clamp(since / 0.12, 0, 1), grow: q, roll: 1, flash: 0 };
	}
	if (motion === "slide") return { sx: 1, sy: 1, dx: -width * 0.35 * (1 - q), dy: 0, opacity: clamp(since / 0.15, 0, 1), grow: q, roll: 1, flash: 0 };
	// Flip board: shown edge-on, flipping over once and landing (|cos|: 0 → 1 → 0 → 1).
	if (motion === "board") return { sx: 1, sy: Math.abs(Math.cos(1.5 * Math.PI * (1 - q))), dx: 0, dy: 0, opacity: quick, grow: q, roll: 1, flash: 0 };
	if (motion === "turn") return { sx: Math.sin((Math.PI / 2) * q), sy: 1, dx: 0, dy: 0, opacity: quick, grow: q, roll: 1, flash: 0 };
	if (motion === "unroll") return { sx: 1, sy: 1, dx: 0, dy: 0, opacity: quick, grow: q, roll: q, flash: 0 };
	// Type in: the letters and the card are worked out in topicsFrame (they need the words); here only how long since.
	if (motion === "type") return { sx: 1, sy: 1, dx: 0, dy: 0, opacity: quick, grow: q, roll: 1, flash: 0, typing: since };
	// Flash (coach 2 Dec: once, bright white; blinking looked like something broken): it comes in white and fades to its
	// own colours.
	if (motion === "flash") return { sx: 1, sy: 1, dx: 0, dy: 0, opacity: quick, grow: q, roll: 1, flash: 1 - clamp(since / TOPICS.flash, 0, 1) };
	if (motion === "jelly") {
		const pj = clamp(since / TOPICS.jelly, 0, 1);
		const base = clamp(since / 0.1, 0, 1);
		const w = 0.3 * (1 - pj) ** 2 * Math.sin(since * 26);
		return { sx: base * (1 + w), sy: base * (1 - w), dx: 0, dy: 0, opacity: base, grow: q, roll: 1, flash: 0 };
	}
	return { sx: 1, sy: 1, dx: 0, dy: height * 0.04 * (1 - q), opacity: q, grow: q, roll: 1, flash: 0 };
}

// Where the list's top edge is (its first row, or the Pyramid's tip, the Funnel's top), the heading standing on it.
function listTop(g: TopicsGraphic, n: number, cy: number, ts: number, rh: number, gap: number, rowY: (i: number, step: number, tall: number) => number) {
	if (g.layout === "pyramid" || g.layout === "funnel") {
		const cap = g.layout === "pyramid" ? 1 : 0;
		return cy - ((n + cap) * rh + (n + cap - 1) * rh * 0.12) / 2;
	}
	if (g.layout === "ranked") return rowY(0, ts * RANKED.row * (1 + RANKED.gap), ts * RANKED.row) - (ts * RANKED.row) / 2;
	return rowY(0, rh + gap, rh) - rh / 2;
}

// The heading at final-video second `at`: the title's words coming in one by one, then the tag's box opening and its words.
function headingAt(g: TopicsGraphic, at: number, whole: number, cx: number, top: number, fit: number, wide: number): HeadingLine[] {
	const [title, tag] = [g.title?.trim() ?? "", g.tag?.trim() ?? ""];
	if (!title && !tag) return [];
	const since = at - g.start;
	// `most` of the list's width, but from `least` to `size` times the points' letters: always bigger than them, and never
	// twice them when they are big already (coach 3 Dec: points at 124 px made a 248 px heading).
	const size = Math.min(g.text * HEADING.size, Math.max(g.text * HEADING.least, wide * HEADING.most));
	const tall = size * (1 + 2 * HEADING.padY);
	const out: HeadingLine[] = [];
	const inTitle = title && headingParts(title, g.slant).some((p) => p.slant);
	const tagY = top - HEADING.gap * size - tall / 2;
	if (title) {
		const y = tag ? tagY - tall / 2 - HEADING.line * size - size / 2 : top - HEADING.gap * size - size / 2;
		const parts = headingParts(title, g.slant).map((p) => ({ text: p.text, slant: p.slant, opacity: whole * clamp((since - p.word * HEADING.word) / HEADING.fade, 0, 1) }));
		out.push({ id: "title", x: cx, y, size, fit, color: "#FFFFFF", parts });
	}
	if (tag) {
		const from = title ? HEADING.tag : 0;
		const open = cubic(clamp((since - from) / HEADING.open, 0, 1));
		const words = whole * clamp((since - from - HEADING.open / 2) / HEADING.fade, 0, 1);
		const parts = headingParts(tag, inTitle ? "" : g.slant).map((p) => ({ text: p.text, slant: p.slant, opacity: words }));
		out.push({ id: "tag", x: cx, y: tagY, size, fit, color: g.ink, parts, box: { color: g.accent, open, opacity: since >= from ? whole : 0, padX: HEADING.padX, padY: HEADING.padY } });
	}
	return out;
}

// Everything the graphic shows on the frame at second t of the final video (the frame it falls in), in drawing order.
export function topicsFrame(g: TopicsGraphic, t: number, width: number, height: number): TopicsFrame {
	const at = Math.floor(t * FPS + 1e-6) / FPS;
	const shapes: TopicShape[] = [];
	const texts: TopicText[] = [];
	if (at < g.start - 1e-9 || at >= g.end - 1e-9) return { shapes, texts };
	const whole = fadeLevel(g, at, TOPICS.fade);
	if (whole <= 0) return { shapes, texts };
	const n = g.topics.length;
	const reveals = g.reveals && g.reveals.length === n ? g.reveals : evenly(g, n);
	const all = g.when === "all";
	let current = -1;
	for (let i = 0; i < n; i++) if (reveals[i] <= at + 1e-9) current = i;
	const lit = all ? -1 : current; // Still show all: none lit up, none faded back
	const cx = g.x * width;
	const cy = g.y * height;
	const wide = g.size * width;
	const ts = g.text;
	const rh = ts * 1.0; // a row (coach 3 Dec: 1.9, then 1.6 left the letters loose in their card; tried at 1.0)
	const gap = rh * 0.22;
	const left = cx - wide / 2;
	const pose = (i: number) => {
		const since = at - reveals[i];
		if (since < -1e-9) return null;
		const a = arrival(g.motion, since, width, height);
		const dimmed = g.dim && !all && i < current ? 0.5 : 1;
		return { ...a, opacity: a.opacity * dimmed * whole };
	};
	const move = (points: Point[], mx: number, my: number, a: Pose): Point[] => points.map(([x, y]): Point => [mx + a.sx * (x - mx) + a.dx, my + a.sy * (y - my) + a.dy]);
	const text = (id: string, words: string, x: number, y: number, size: number, color: string, opacity: number, anchor: "center" | "left", mx: number, my: number, a: Pose) => {
		if (!words.trim() || opacity <= 0) return;
		texts.push({ id, text: words, x: mx + a.sx * (x - mx) + a.dx, y: my + a.sy * (y - my) + a.dy, size, sx: a.sx, sy: a.sy, color, opacity, anchor });
	};
	const shape = (id: string, points: Point[], color: string, opacity: number) => {
		if (opacity > 0) shapes.push({ id, points, color, opacity });
	};
	// A point drawn whole, then (Unroll) cut back to how far it has unrolled, with the roll standing at the cut.
	const point = (i: number, a: Pose, draw: () => void) => {
		const s0 = shapes.length;
		const t0 = texts.length;
		draw();
		if (a.flash > 0) {
			for (let k = s0; k < shapes.length; k++) shapes[k] = { ...shapes[k], color: mixHex(shapes[k].color, "#FFFFFF", a.flash) };
			for (let k = t0; k < texts.length; k++) texts[k] = { ...texts[k], color: mixHex(texts[k].color, "#FFFFFF", a.flash) };
		}
		if (a.typing !== undefined) typeIn(a.typing, s0, t0);
		// Glow: a soft copy of the point's first shape (its card, band or dot) under it, in the Now colour.
		if (g.glow && i === lit && shapes.length > s0) {
			const main = shapes[s0];
			shapes.splice(s0, 0, { id: `glow${i}`, points: main.points, color: g.accent, opacity: main.opacity * TOPICS.glow.solid, blur: rh * TOPICS.glow.blur }, { id: `glowNear${i}`, points: main.points, color: g.accent, opacity: main.opacity * TOPICS.glow.solid, blur: rh * TOPICS.glow.near });
		}
		const mine = shapes.slice(s0);
		if (a.roll >= 1 || !mine.length) return;
		const xs = mine.flatMap((s) => s.points.map((p) => p[0]));
		const ys = mine.flatMap((s) => s.points.map((p) => p[1]));
		const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
		const cut = x0 + (x1 - x0) * a.roll;
		shapes.splice(s0, shapes.length - s0, ...mine.map((s) => ({ ...s, points: leftOf(s.points, cut) })).filter((s) => s.points.length >= 3));
		for (let k = t0; k < texts.length; k++) texts[k] = { ...texts[k], clip: [x0, cut] };
		const tall = y1 - y0;
		shape(`roll${i}`, roundRect(cut, (y0 + y1) / 2, Math.max(4, tall * 0.14), tall * 1.1, Math.max(2, tall * 0.07)), mine[0].color, a.opacity);
	};
	// Type in: the point's shapes open from the left, then each of its texts is typed letter by letter behind a cursor,
	// which blinks a little after the last letter and goes.
	const typeIn = (since: number, s0: number, t0: number) => {
		const typing = since - TOPICS.type.start;
		for (let k = t0; k < texts.length; k++) {
			const count = topicLetters(texts[k].text).length;
			const all = Math.min(TOPICS.type.most, TOPICS.type.letter * count);
			if (typing >= all + TOPICS.type.caret) continue;
			const blinking = typing > all && Math.floor((typing - all) / TOPICS.type.blink) % 2 === 1;
			texts[k] = { ...texts[k], type: [typing, all / Math.max(1, count), blinking ? 0 : 1] };
		}
		const open = cubic(clamp(since / TOPICS.type.open, 0, 1));
		const mine = shapes.slice(s0);
		if (open >= 1 || !mine.length) return;
		const xs = mine.flatMap((s) => s.points.map((p) => p[0]));
		const cut = Math.min(...xs) + (Math.max(...xs) - Math.min(...xs)) * open;
		shapes.splice(s0, shapes.length - s0, ...mine.map((s) => ({ ...s, points: leftOf(s.points, cut) })).filter((s) => s.points.length >= 3));
	};
	const numbered = (i: number) => (g.numbers ? `${i + 1}. ${g.topics[i]}` : g.topics[i]);
	// Plain and Tag: a solid bar down the card's left edge, darkest on the first point, each next one a shade nearer the
	// card's colour (coach 2 Dec). The point being talked about: its bar in the full Now colour (never black), its card a
	// light tint of it, so the letters on it stay easy to read.
	const barColor = (i: number, on: boolean) => (on ? g.accent : mixHex(g.accent, g.color, (TOPICS.shade * i) / Math.max(1, n - 1)));
	const litCard = mixHex(g.accent, g.color, TOPICS.tint);
	const rowY = (i: number, step: number, tall: number) => cy - (n * tall + (n - 1) * (step - tall)) / 2 + i * step + tall / 2;
	const heading = headingAt(g, at, whole, cx, listTop(g, n, cy, ts, rh, gap, rowY), width * HEADING.fit, wide);
	const done = (): TopicsFrame => ({ shapes, texts, ...(heading.length && { heading }) });

	if (g.layout === "pyramid" || g.layout === "funnel") {
		const band = rh;
		const step = band + rh * 0.12;
		const pyramid = g.layout === "pyramid";
		// Pyramid: its tip is a band of its own with no words (coach 3 Dec: a point at the very tip was too narrow for letters).
		const cap = pyramid ? 1 : 0;
		const total = (n + cap) * band + (n + cap - 1) * (step - band);
		const top = cy - total / 2;
		const narrow = 0.34;
		// Pyramid from its very tip (coach 2 Dec); Funnel down to its spout.
		const widthAt = (y: number) => {
			const f = clamp((y - top) / total, 0, 1);
			return wide * (pyramid ? f : 1 - (1 - narrow) * f);
		};
		if (pyramid) {
			// The tip shows once the point next to it has come (the first, or the last when the first is at the base).
			const next = g.order === "bottom" ? n - 1 : 0;
			const w = widthAt(top + band);
			shape("tip", [[cx, top], [cx + w / 2, top + band], [cx - w / 2, top + band]], g.color, whole * (reveals[next] <= at + 1e-9 ? 1 : 0));
		} else {
			// The spout (coach 3 Dec): none until the last point is talked about (a faint one early only puzzled people), then it
			// comes in with that point, as wide as the funnel's last band at its foot, narrowing a little.
			const y0 = top + total + rh * 0.12;
			const [w0, w1] = [wide * narrow, wide * narrow * 0.88];
			const last = pose(n - 1);
			if (last) shape("spout", [[cx - w0 / 2, y0], [cx + w0 / 2, y0], [cx + w1 / 2, y0 + rh * 0.7], [cx - w1 / 2, y0 + rh * 0.7]], g.color, last.opacity);
		}
		for (let i = 0; i < n; i++) {
			const a = pose(i);
			if (!a) continue;
			const b = pyramid && g.order === "bottom" ? n - 1 - i : i;
			const y0 = top + (b + cap) * step;
			const y1 = y0 + band;
			const [w0, w1] = [widthAt(y0), widthAt(y1)];
			const y = (y0 + y1) / 2;
			const corners: Point[] = w0 < 0.5 ? [[cx, y0], [cx + w1 / 2, y1], [cx - w1 / 2, y1]] : [[cx - w0 / 2, y0], [cx + w0 / 2, y0], [cx + w1 / 2, y1], [cx - w1 / 2, y1]];
			point(i, a, () => {
				shape(`band${i}`, move(corners, cx, y, a), i === lit ? g.accent : g.color, a.opacity);
				text(`txt${i}`, numbered(i), cx, y, ts, g.ink, a.opacity, "center", cx, y, a);
			});
		}
		return done();
	}

	if (g.layout === "ranked") {
		const row = ts * RANKED.row; // its own height and gap (the reference's bars stand tall round small letters)
		const r = row * 0.5 * g.round;
		for (let i = 0; i < n; i++) {
			const a = pose(i);
			if (!a) continue;
			const y = rowY(i, row * (1 + RANKED.gap), row);
			const on = i === lit;
			point(i, a, () => {
				const y0 = y - row / 2;
				const bar = roundRect(cx, y, wide, row, r);
				shape(`card${i}`, move(bar, cx, y, a), on ? mixHex(g.color, "#FFFFFF", RANKED.lit) : g.color, a.opacity);
				shape(`sheen${i}`, move(roundRect(cx, y0 + row * 0.24, wide, row * 0.46, r), cx, y, a), "#FFFFFF", a.opacity * RANKED.sheen);
				const glint = move(roundRect(left + wide * 0.84, y0 + row * 0.12, wide * 0.24, row * 0.1, row * 0.05), cx, y, a);
				if (a.opacity > 0) shapes.push({ id: `glint${i}`, points: glint, color: "#FFFFFF", opacity: a.opacity * RANKED.glint, blur: row * 0.06 });
				const edge = Math.max(4, row * RANKED.edge);
				shape(`edge${i}`, move(leftOf(bar, left + edge), cx, y, a), g.accent, a.opacity);
				// The shine: a slanted band of light crossing the bar once, cut to the bar.
				const p = (at - reveals[i] - RANKED.shine.from) / RANKED.shine.time;
				if (on && p > 0 && p < 1) {
					const [bw, sl] = [row * RANKED.shine.wide, row * RANKED.shine.slant];
					const x = left - bw - sl + (wide + 2 * (bw + sl)) * cubic(p);
					const band: Point[] = [[x + sl, y0], [x + sl + bw, y0], [x + bw, y0 + row], [x, y0 + row]];
					const cut = rightOf(leftOf(band, left + wide), left);
					if (cut.length >= 3 && a.opacity > 0) shapes.push({ id: `shine${i}`, points: move(cut, cx, y, a), color: "#FFFFFF", opacity: a.opacity * RANKED.shine.solid, blur: row * RANKED.shine.blur });
				}
				const nx = left + edge + row * 0.3;
				if (g.numbers) text(`num${i}`, String(i + 1).padStart(2, "0"), nx, y, ts * RANKED.num, g.ink, a.opacity, "left", cx, y, a);
				text(`txt${i}`, g.topics[i], g.numbers ? nx + ts * 1.25 : nx, y, ts, g.ink, a.opacity, "left", cx, y, a);
			});
		}
		return done();
	}

	const path = g.layout === "path";
	const node = left + rh * 0.4;
	if (path) {
		// The road: faint all the way, solid up to the point being talked about.
		const top = rowY(0, rh + gap, rh);
		const bottom = rowY(n - 1, rh + gap, rh);
		const thick = Math.max(4, ts * 0.16);
		shape("road", roundRect(node, (top + bottom) / 2, thick, bottom - top, thick / 2), g.color, 0.35 * whole);
		if (lit >= 0) {
			const a = pose(lit)!;
			const reach = rowY(Math.max(0, lit - 1), rh + gap, rh) + (rowY(lit, rh + gap, rh) - rowY(Math.max(0, lit - 1), rh + gap, rh)) * (lit === 0 ? 1 : a.grow);
			if (reach > top) shape("road-lit", roundRect(node, (top + reach) / 2, thick, reach - top, thick / 2), g.accent, whole);
		}
	}
	for (let i = 0; i < n; i++) {
		const a = pose(i);
		if (!a) continue;
		const y = rowY(i, rh + gap, rh);
		const on = i === lit;
		point(i, a, () => {
			if (path) {
				shape(`dot${i}`, move(circle(node, y, rh * 0.3), node, y, a), on ? g.accent : g.color, a.opacity);
				if (g.numbers) text(`num${i}`, String(i + 1), node, y, ts * 0.8, g.ink, a.opacity, "center", node, y, a);
				text(`txt${i}`, g.topics[i], node + rh * 0.62, y, ts, g.color, a.opacity, "left", node, y, a);
			} else if (g.layout === "tag") {
				// Square, its right end cut at 45° (as far in as it is tall), a solid bar on its left edge.
				const [y0, y1] = [y - rh / 2, y + rh / 2];
				shape(`card${i}`, move([[left, y0], [left + wide, y0], [left + wide - rh, y1], [left, y1]], cx, y, a), on ? litCard : g.color, a.opacity);
				const bar = Math.max(8, rh * 0.16);
				shape(`bar${i}`, move([[left, y0], [left + bar, y0], [left + bar, y1], [left, y1]], cx, y, a), barColor(i, on), a.opacity);
				text(`txt${i}`, numbered(i), left + bar + rh * 0.35, y, ts, g.ink, a.opacity, "left", cx, y, a);
			} else {
				const card = roundRect(cx, y, wide, rh, rh * 0.5 * g.round);
				shape(`card${i}`, move(card, cx, y, a), on ? (g.layout === "plain" ? litCard : g.accent) : g.color, a.opacity);
				if (g.layout === "plain") {
					// The bar is the card's own left edge, so it follows the round corners.
					const bar = Math.max(8, rh * 0.16);
					shape(`bar${i}`, move(leftOf(card, left + bar), cx, y, a), barColor(i, on), a.opacity);
					text(`txt${i}`, numbered(i), left + bar + rh * 0.35, y, ts, g.ink, a.opacity, "left", cx, y, a);
				} else if (g.numbers) {
					const bx = left + rh * 0.5;
					shape(`badge${i}`, move(circle(bx, y, rh * 0.34), cx, y, a), g.ink, a.opacity);
					text(`num${i}`, String(i + 1), bx, y, ts * 0.8, on ? g.accent : g.color, a.opacity, "center", cx, y, a);
					text(`txt${i}`, g.topics[i], left + rh * 0.95, y, ts, g.ink, a.opacity, "left", cx, y, a);
				} else {
					text(`txt${i}`, g.topics[i], left + rh * 0.45, y, ts, g.ink, a.opacity, "left", cx, y, a);
				}
			}
		});
	}
	return done();
}
