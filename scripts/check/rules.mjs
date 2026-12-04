// Old bugs that must not come back (docs/bugs.md), and saved settings that must survive saving. Web code only.
import { isDeepStrictEqual } from "node:util";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { lib, repo, ts } from "./lib.mjs";

const frame = lib("src/lib/frame-me");
const layout = lib("src/lib/layout");
const banners = lib("src/lib/banners");
const behind = lib("src/lib/behind");
const zoom = lib("src/lib/zoom");
const style = lib("src/lib/subtitle-style");
const fades = lib("src/lib/fades");
const silences = lib("src/lib/silences");
const thaiWords = lib("src/lib/thai-words");
const thaiNumbers = lib("src/lib/thai-numbers");
const rows = lib("src/lib/lane-rows");

let failed = 0;
function check(name, run) {
	let problem;
	try {
		problem = run();
	} catch (err) {
		problem = `stopped: ${err.message}`;
	}
	console.log(`${problem ? "FAIL" : "ok  "}  ${name}${problem ? `\n        ${problem}` : ""}`);
	if (problem) failed++;
}
const same = (got, want) => (isDeepStrictEqual(got, want) ? null : `got ${JSON.stringify(got)}, should be ${JSON.stringify(want)}`);

// ---- saved settings: every field of a type must come back from its reader ----
// The field names written in `export type <name> = { ... }`.
function fieldsOf(file, name) {
	const source = ts.createSourceFile(file, readFileSync(join(repo, file), "utf8"), ts.ScriptTarget.ES2022, true);
	let found = null;
	const members = (node) => {
		if (ts.isTypeLiteralNode(node)) return node.members.filter(ts.isPropertySignature).map((m) => m.name.getText(source));
		if (ts.isIntersectionTypeNode(node)) return node.types.flatMap(members);
		return [];
	};
	source.forEachChild((node) => {
		if (ts.isTypeAliasDeclaration(node) && node.name.text === name) found = members(node.type);
	});
	if (!found) throw new Error(`type ${name} not found in ${file}`);
	return found;
}
const FADES = { fadeIn: false, fadeOut: false };
const CLIP = { volume: 0.4, muted: true, clipFrom: 2.5 };
// fields: the type's own field names. full: one item with every one of them set to something that is not the default.
// elsewhere: fields this reader is right to drop for this kind of item.
function survives(name, file, type, full, read, elsewhere = []) {
	check(`${name}: every saved field survives`, () => {
		const missing = fieldsOf(file, type).filter((f) => !(f in full) && !elsewhere.includes(f));
		if (missing.length) return `this check has no value for the new field(s) ${missing.join(", ")}: add them in scripts/check/rules.mjs`;
		const out = read(full);
		if (!out) return "the reader refused the item";
		const lost = Object.keys(full).filter((key) => !isDeepStrictEqual(out[key], full[key]));
		if (lost.length) return lost.map((k) => `${k}: saved ${JSON.stringify(full[k])}, back ${JSON.stringify(out[k])}`).join("; ");
		return same(read(out), out);
	});
}

survives("Frame Me", "src/lib/frame-me.ts", "FrameMe", {
	id: "a", start: 1, end: 3, shape: "heart", x: 0.4, y: 0.3, size: 0.8, zoom: 0.9, meX: 0.4, meY: 0.6, border: 12, borderColor: "#FFE600", back: "file", backColor: "#FF2D95", dim: 0.4, blur: 20,
	file: "media-abc.mp4", media: "video", ...CLIP, backMotion: "panLeft", backAmount: 0.3, backSpeed: 3, backSize: 0.6, backX: 0.2, backY: -0.1, ...(frame.FRAME.back?.rotate && { backRotate: 25 }), name: "Mine", round: 0.33, ...FADES,
}, (x) => frame.readFrames([x])?.[0]);

survives("Layout", "src/lib/layout.ts", "VideoLayout", {
	id: "a", start: 1, end: 4, kind: "side", meFirst: false, split: 0.4, meX: 0.3, meY: 0.6, meZoom: 1.4, color: "#34C759", enter: "flash", inFade: true, outFade: true, file: "media-abc.mp4", media: "video", ...CLIP,
	fileZoom: 1.5, fileX: 0.3, fileY: 0.7, ...(layout.LAYOUT.fileRotate && { fileRotate: -40 }), fileBlur: 12, fileDark: 0.4, fileMotion: "in", fileMotionZoom: 0.3, fileMotionSpeed: 3, name: "Mine",
}, (x) => layout.readLayouts([x])?.[0], ["fileSize"]);

// A layout saved from 4 Dec: Size counted from all of the picture (fileSize), so fileZoom is not kept beside it.
survives("Layout (whole picture)", "src/lib/layout.ts", "VideoLayout", {
	id: "a", start: 1, end: 4, kind: "stack", meFirst: true, split: 0.5, meX: 0.5, meY: 0.4, meZoom: 1, color: "#FFFFFF", enter: "cut", file: "media-abc.png", media: "image",
	fileSize: 0.4, fileX: 0.3, fileY: 0.7, fileRotate: 30, fileBlur: 4, fileDark: 0.2, name: "Whole",
}, (x) => layout.readLayouts([x])?.[0], ["inFade", "outFade", "volume", "muted", "clipFrom", "fileZoom", "fileMotion", "fileMotionZoom", "fileMotionSpeed", "subAt"]);

survives("Banner (words)", "src/lib/banners.ts", "Banner", {
	id: "a", kind: "price", text: "One\nTwo", sub: "small", start: 1, end: 4, place: "bottom", x: 0.3, y: 0.6, scale: 1.5, color: "#0A84FF", ink: "#FFFFFF", radius: 20, opacity: 0.8, anim: "pop",
	font: "kanit", lineGap: 12, noBox: true, align: "left", name: "Mine", rotate: 15, padding: 10, templateId: "t-1", stroke: 4, strokeColor: "#FF3B30", slant: "Two", ...FADES,
}, (x) => banners.readBanners([x])?.[0], ["ownFont", "file", "media", "volume", "muted", "clipFrom"]);

survives("Banner (a clip)", "src/lib/banners.ts", "Banner", {
	id: "a", kind: "file", text: "Clip", sub: "", start: 1, end: 4, place: "middle", x: 0.3, y: 0.6, scale: 1.5, opacity: 0.8, anim: "slideUp", name: "Mine", rotate: 15, templateId: "t-1", file: "banner-abc.mp4", media: "video", ...CLIP, ...FADES,
}, (x) => banners.readBanners([x])?.[0], ["color", "ink", "radius", "font", "ownFont", "lineGap", "noBox", "align", "padding", "stroke", "strokeColor", "slant"]);

survives("Cutout picture or clip", "src/lib/behind.ts", "Insert", {
	id: "a", kind: "video", file: "insert-abc.mp4", start: 1, end: 4, speakerScale: 0.6, speakerX: 0.7, hidden: true, name: "Mine", soft: 0.1, speakerLift: 0.1, picScale: 1.2, picFit: true, picX: 0.1, picY: -0.1, picRotate: 20,
	seeThrough: false, picMotion: "tiltUp", picZoom: 0.3, picSpeed: 3, dim: 0.3, blur: 8, ...CLIP, ...FADES,
}, (x) => behind.readCutout({ texts: [], inserts: [x] })?.inserts[0]);

survives("Cutout text", "src/lib/behind.ts", "BehindText", {
	id: "a", text: "WOW", start: 1, end: 4, font: "kanit", size: 200, color: "#FFE600", stroke: 6, strokeColor: "#FF3B30", fx: "pulse", speed: "fast", y: 0.4, lineGap: 10, dim: 0.3, blur: 8, speakerScale: 0.5, speakerX: 0.3, speakerLift: 0.1, soft: 0.1, front: "outline", frontStrength: 0.5, frontLine: 6, align: "left", x: 0.25, bar: true, barColor: "#112233", barOpacity: 0.4, barRound: 0.3, textOpacity: 0.6, ...FADES,
}, (x) => behind.readCutout({ texts: [x], inserts: [] })?.texts[0], ["ownFont"]);

// A text with a font of one's own (from 25 Nov, once the type has the field).
if (fieldsOf("src/lib/behind.ts", "BehindText").includes("ownFont")) {
	const file = "a".repeat(64);
	const mine = { id: "a", text: "WOW", start: 1, end: 4, font: "own", ownFont: { family: "My Font", height: 1.4, version: 0, file } };
	check("Cutout text: an own font survives saving, and counts as used in My files", () => {
		const out = behind.readCutout({ texts: [mine], inserts: [] })?.texts[0];
		if (!isDeepStrictEqual([out?.font, out?.ownFont], [mine.font, mine.ownFont])) return JSON.stringify(out);
		const { idsIn } = lib("src/lib/my-files-usage");
		return idsIn({ cutout: { texts: [out], inserts: [] } }).includes(file) ? null : "My files would let it be deleted without a warning";
	});
}

survives("Zoom part", "src/lib/zoom.ts", "ZoomPart", { start: 1, end: 4, zoom: "out", amount: 1.2, whole: true }, (x) => zoom.readZoomParts([x], 100)?.[0]);

check("Subtitle style: reading it twice changes nothing", () => {
	const once = style.readStyle({ ...style.DEFAULT_STYLE, size: 120, look: "two", zoom: "smooth", splits: [3, 1] });
	return same(style.readStyle(once), once);
});

// ---- motion graphics (docs/motion-graphics.md) ----
survives(
	"Pointer arrow",
	"src/lib/graphics.ts",
	"ArrowGraphic",
	{ id: "g1", kind: "arrow", start: 1, end: 8, style: "hand", angle: 270, x: 0.2, y: 0.8, size: 0.6, color: "#22D3EE", edge: 12, edgeColor: "#FFFFFF", anim: "bounce", timing: { mode: "times", times: 3, show: 2.5, gap: 1 }, ...FADES },
	(g) => lib("src/lib/graphics").readGraphics([g])?.[0],
);
survives(
	"Highlight line",
	"src/lib/graphics.ts",
	"LineGraphic",
	{ id: "l1", kind: "line", start: 1, end: 8, style: "dash-round", angle: 12.5, x: 0.2, y: 0.8, size: 0.9, thick: 40, color: "#22D3EE", opacity: 0.45, anim: "scribble", timing: { mode: "times", times: 3, show: 2.5, gap: 1 }, ...FADES },
	(g) => lib("src/lib/graphics").readGraphics([g])?.[0],
);
check("Motion graphics: rounds stay inside the strip, a gap apart, as many as asked", () => {
	const { graphicRounds, ARROW_TIMING, LOWER_THIRD_TIMING, readTiming } = lib("src/lib/graphic-timing");
	const spans = (start, end, timing) => graphicRounds(start, end, timing).map((r) => [r.from, r.to]);
	return same(
		[spans(0, 10, ARROW_TIMING), spans(5, 60, { mode: "times", times: 2, show: 1.5, gap: 3 }), spans(0, 95, LOWER_THIRD_TIMING), spans(0, 3, { mode: "to-end", times: 1, show: 1, gap: 0 }), spans(0, 4.6, ARROW_TIMING), spans(2, 2, ARROW_TIMING), readTiming({ mode: "x", times: 999, show: -1, gap: "3" }, ARROW_TIMING)],
		[[[0, 1.5], [4.5, 6], [9, 10]], [[5, 6.5], [9.5, 11]], [[0, 30], [40, 70], [80, 95]], [[0, 1], [1, 2], [2, 3]], [[0, 1.5]], [], { mode: "to-end", times: 50, show: 0.5, gap: 3 }],
	);
});
check("Motion graphics: every arrow fits its frame, points right, and its pieces go round the same way", () => {
	const { arrowShape, ARROW_STYLES } = lib("src/lib/graphic-shapes");
	const bad = Object.keys(ARROW_STYLES).filter((style) => {
		const shape = [0, 180].flatMap((angle) => Object.values(arrowShape(style, angle)).flat());
		const all = shape.flat();
		const tip = Math.max(...all.map((p) => p[0]));
		const outside = all.some(([x, y]) => !Number.isFinite(x + y) || Math.abs(x) > 500 || Math.abs(y) > 450);
		const turns = new Set(shape.map((poly) => Math.sign(poly.reduce((sum, [x, y], i) => sum + x * poly[(i + 1) % poly.length][1] - poly[(i + 1) % poly.length][0] * y, 0))));
		return outside || tip < 495 || turns.size !== 1;
	});
	return bad.length ? bad.join(", ") : null;
});

// ---- old bugs ----
const w = (text, start, end) => ({ text, start, end });
const said = (...texts) => texts.map((text, k) => w(text, k * 0.3, k * 0.3 + 0.28));
const texts = (words) => words.map((x) => x.text);

check("An item saved without fade switches still fades in and out (20 Nov)", () => same(fades.fadesOn({}), { in: true, out: true }));

check("A pause longer than 0.4 s is cut, with room left round the words", () =>
	same(silences.findSilences({ duration: 3, words: [w("a", 0, 0.5), w("b", 0.8, 1.2), w("c", 2.2, 3)] }).map((c) => [c.start, c.end]), [[1.3, 2.1]]));

check("Thai: a number said digit by digit is one word (22 Nov)", () => same(texts(thaiWords.mergeThaiWords(said("ราคา", "9", "9", "0", "บาท"))), ["ราคา", "990", "บาท"]));
check("Thai: two whole numbers are not joined (22 Nov)", () => {
	const out = texts(thaiWords.mergeThaiWords(said("เลข", "10", "20", "ครับ")));
	return out.includes("1020") ? `joined into ${out.join(" ")}` : null;
});
check("English: a count is not joined into one number (22 Nov)", () => same(texts(thaiWords.mergeThaiWords(said("count", "1", "2", "3", "now"))), ["count", "1", "2", "3", "now"]));
check("Thai numbers in words become digits (22 Nov)", () => same(texts(thaiNumbers.mergeThaiNumbers(said("ราคา", "สาม", "สิบ", "บาท"))), ["ราคา", "30", "บาท"]));
check("Thai: ร้อย ละ (percent) is left as heard (22 Nov)", () => same(texts(thaiNumbers.mergeThaiNumbers(said("คิด", "เป็น", "ร้อย", "ละ"))), ["คิด", "เป็น", "ร้อย", "ละ"]));

check("Thai: a letter on the wrong side of a long pause goes back to its word (28 Nov)", () => {
	const pieces = [w("เว", 84.94, 85.09), w("ลาด", 85.09, 85.66), w("ัง", 88.9, 89.14), w("นั้น", 89.14, 89.3)];
	const got = thaiWords.mergeThaiWords(thaiWords.mendAcrossPause(pieces)).map((x) => [x.text, x.start, x.end]);
	return same(got, [["เวลา", 84.94, 85.66], ["ดังนั้น", 88.9, 89.3]]);
});
check("Thai: a short pause before a vowel mark still joins, nothing moved (13 Nov)", () => {
	const pieces = [w("ส", 263, 263.35), w("่วน", 263.62, 263.9)];
	return same([texts(thaiWords.mendAcrossPause(pieces)), texts(thaiWords.mergeThaiWords(thaiWords.mendAcrossPause(pieces)))], [["ส", "่วน"], ["ส่วน"]]);
});

check("Cutout: a speaker off the screen is noticed, and a drag can't lose them (28 Nov)", () => {
	const { speakerOnScreen, speakerDragged, SPEAKER_LOST } = behind;
	if (speakerOnScreen({ speakerScale: 0.65, speakerX: -0.5, speakerLift: -0.164 }) >= SPEAKER_LOST) return "the coach's lost speaker counts as seen";
	if (speakerOnScreen({ speakerScale: 0.5, speakerX: 0.25, speakerLift: 0 }) < 0.99) return "a new picture's speaker counts as off the screen";
	for (const scale of [0.25, 0.5, 1, 1.5])
		for (const [x, lift] of [[-9, -9], [9, -9], [-9, 9], [9, 9]]) {
			const got = speakerDragged(x, lift, scale);
			if (speakerOnScreen({ speakerScale: scale, ...got }) < SPEAKER_LOST) return `dragged to ${x}, ${lift} at ${scale}: lost at ${JSON.stringify(got)}`;
		}
	const far = speakerDragged(-0.2, 0, 0.5, { speakerX: -0.2, speakerLift: 0 });
	return far.speakerX === -0.2 ? null : `a speaker the slider put at -0.2 jumped to ${far.speakerX} on the first drag`;
});

check("Timeline: a strip stretched into its neighbour stops at it (17 Nov)", () => {
	const memo = new Map();
	rows.packRows([{ id: "a", start: 0, end: 2 }, { id: "b", start: 3, end: 5 }], "banners", 0, memo);
	const fitted = rows.fitInRow(memo, "a", { start: 0, end: 2 }, { end: 4 }, 10);
	return fitted.end === 3 && (fitted.start ?? 0) === 0 ? null : `became ${JSON.stringify(fitted)}`; // only what changes comes back
});

// Rules that came with a fix: checked once that fix's row is in docs/bugs.md, so they hold from then on.
const bugs = readFileSync(join(repo, "docs/bugs.md"), "utf8");
if (bugs.includes("findSilences` ตัดช่วงเงียบระหว่างตัวเลข")) {
	check("Silences: nothing cut between two numbers said close together (25 Nov)", () =>
		same(silences.findSilences({ duration: 2, words: [w("59", 0, 0.3), w("0", 0.9, 1.2), w("บาท", 1.25, 2)] }), []));
}
if (bugs.includes("`mendBackwardWords`")) {
	check("A word saved ending before it starts stays in the subtitles and is not cut as a silence (29 Nov)", () => {
		const timeline = lib("src/lib/timeline");
		const { fixedWords } = lib("src/lib/edit");
		const { cutThaiWords } = lib("src/lib/newmm");
		const words = [w("มัน", 31.24, 31.54), w("ส้าง", 33.4, 32.58), w("ความรู้สึก", 33.64, 34.36)];
		const fixed = fixedWords(words, [{ from: 1, to: 2, text: "สร้างความรู้สึก" }], cutThaiWords);
		const segments = timeline.keepSegments(40, [{ start: 31.463, end: 32.633 }, { start: 32.648, end: 32.924 }]);
		const shown = timeline.subtitleLines(fixed, segments).flatMap((l) => l.parts.map((p) => p.text.trim())).join("");
		const cut = silences.findSilences({ duration: 40, words }).filter((c) => c.start < 33.6 && c.end > 33.4);
		return same([shown.includes("สร้างความรู้สึก"), cut], [true, []]);
	});
}
if (bugs.includes("`findAddedWords`")) {
	const A = lib("src/lib/added-words");
	const E = lib("src/lib/edit");
	const timeline = lib("src/lib/timeline");
	const { cutThaiWords } = lib("src/lib/newmm");
	// A waveform 100 s long: quiet, with a voice in each of these seconds.
	const wave = (...voices) => Array.from({ length: 10000 }, (_, p) => (voices.some(([a, b]) => p >= Math.round(a * 100) && p < Math.round(b * 100)) ? 0.3 : 0.001));
	// words: the clip's; from, to: the words the box was opened on; typed: what was saved.
	const find = (words, from, to, typed, voices, more = {}) =>
		A.findAddedWords({ words, from, to, before: words.slice(from, to + 1).map((x) => x.text), heard: true, after: typed, cut: cutThaiWords, manual: [], taken: [], peaks: wave(...voices, ...words.filter((x) => x.end > x.start).map((x) => [x.start, x.end])), loaded: 100, duration: 100, ...more });
	const spots = (adds) => adds.map((a) => [a.text, a.at, a.start, a.end]);
	// "เรา" 1.0-1.5, a voice nobody wrote down at 2.1-2.8, "ดี" 3.4-3.8.
	const words = [w("เรา", 1.0, 1.5), w("ดี", 3.4, 3.8)];
	const heardIt = [[2.1, 2.8]];
	check("Words typed in that were never heard show where they are said, and that sound stays (29 Nov)", () => {
		const after = find(words, 0, 0, "เรารู้สึก", heardIt);
		const fixes = E.setFix([], 0, 0, "เรารู้สึก", "เรา", after);
		const saved = E.readFixes(JSON.parse(JSON.stringify(fixes)), 2);
		const cuts = silences.findSilences({ duration: 10, words });
		const shown = (list, deleted = []) => {
			const segments = timeline.keepSegments(10, E.allCuts({ duration: 10, words, cuts, fixes: list, deleted }));
			return [segments.some((s) => 75 >= s.trim && 75 <= s.trim + s.frames), E.fixedWords(words, list, cutThaiWords, deleted).map((x) => [x.text, x.start, x.end])];
		};
		return same(
			[spots(after), spots(find(words, 1, 1, "รู้สึกดี", heardIt)), spots(find(words, 0, 1, "เรารู้สึกดี", heardIt)), shown(saved), shown(fixes, [0])[0], spots(find([w("ส้าง", 1.0, 1.5), words[1]], 0, 0, "สร้างความรู้สึก", heardIt))],
			[[["รู้สึก", 3, 2.1, 2.8]], [["รู้สึก", 0, 2.1, 2.8]], [["รู้สึก", 3, 2.1, 2.8]], [true, [["เรา", 1.0, 1.5], ["รู้สึก", 2.1, 2.8], ["ดี", 3.4, 3.8]]], false, [["ความรู้สึก", 5, 2.1, 2.8]]],
		);
	});
	check("Typed-in words: a spelling put right, a hand cut or a silent pause places nothing (review, 29 Nov)", () => {
		const english = [w("walk", 1.0, 1.4), w("home", 2.4, 2.8)];
		const tail = [[1.5, 1.9]];
		const backward = [w("ส้าง", 33.4, 32.58), w("ความรู้สึก", 33.64, 34.36)];
		return same(
			[
				find(english, 0, 0, "walked", tail), find(english, 1, 1, "unhome", tail), find([w("คร", 1.0, 1.4), english[1]], 0, 0, "ครับ", tail), find([w("มาก", 1.0, 1.2), w("ครับ", 1.2, 1.4), english[1]], 0, 1, "มากกครับ", tail),
				find(words, 0, 0, "เขา", heardIt), find(words, 0, 0, "เราๆ", heardIt), find(words, 1, 1, "ดีมาก", heardIt),
				find(words, 0, 0, "เรารู้สึก", heardIt, { manual: [{ start: 1.5, end: 3.4 }] }),
				find(words, 0, 0, "เรารู้สึก", heardIt, { taken: [{ start: 2.1, end: 2.8 }] }),
				find(words, 0, 0, "เรารู้สึก", heardIt, { loaded: 2.4 }),
				find(backward, 0, 0, "สร้างความ", [[33.4, 33.6]]),
			].map(spots),
			Array.from({ length: 11 }, () => []),
		);
	});
	check("Typed-in words: only the voice next to them, never a long stretch of the pause (review, 29 Nov)", () => {
		const last = [w("say", 1.5, 2.0)];
		const late = [w("ok", 20, 20.4)];
		return same(
			[
				find(last, 0, 0, "say today", [[2.4, 2.9], [38, 38.3]]),
				find(late, 0, 0, "well ok", [[0.3, 0.45], [19.2, 19.7]]),
				find(last, 0, 0, "say today", [[14, 14.3]]),
				find(last, 0, 0, "say today", [[2.1, 30]]),
				find([w("A", 1.0, 1.5), w("go", 1.52, 1.9)], 1, 1, "so go", [[1.2, 1.5]]),
				// Typed-in sound right beside a deleted word: the room kept round it stops at that word.
				A.addedSound([{ from: 1, to: 1, adds: [{ text: "so", at: 0, start: 1.55, end: 1.8 }] }], [0], [w("A", 1.0, 1.5), w("go", 1.9, 2.2)]).map((s) => [s.start, Math.round(s.end * 100) / 100]),
			].map((x) => (x[0] && "text" in x[0] ? spots(x) : x)),
			[[["today", 3, 2.4, 2.9]], [["well", 0, 19.2, 19.7]], [], [], [], [[1.5, 1.9]]],
		);
	});
	// Saves in turn, as the edit box makes them: each finds the words typed in, then puts the fix.
	const session = (clip, voices) => {
		let fixes = [];
		const peaks = wave(...voices, ...clip.map((x) => [x.start, x.end]));
		return (from, to, typed) => {
			const heard = !fixes.some((f) => f.to >= from && f.from <= to);
			const showing = A.shownWords(fixes, clip, from, to, cutThaiWords);
			const added = A.findAddedWords({ words: clip, from, to, before: showing.map((x) => x.text), heard, after: typed, cut: cutThaiWords, manual: [], taken: fixes.flatMap((f) => f.adds ?? []), peaks, loaded: Infinity, duration: 100 });
			const original = clip.slice(from, to + 1).map((x) => x.text).join(/[ก-๙]/.test(clip[0].text) ? "" : " ");
			fixes = E.setFix(fixes, from, to, typed, original, added, clip, cutThaiWords);
			const shown = E.fixedWords(clip, fixes, cutThaiWords);
			return { adds: fixes.flatMap((f) => f.adds ?? []).map((x) => [x.text, x.start]), times: shown.map((x) => [x.text, x.start]), inOrder: shown.every((x, k) => !k || x.start >= shown[k - 1].start - 0.001) };
		};
	};
	// A heard word at 1.0, then silence with a voice at 2.0, then the next heard word.
	const after = (first, second, typedFirst, ...then) => {
		const save = session([w(first, 1.0, 1.5), w(second, 3.4, 3.8)], [[2.1, 2.8]]);
		save(0, 0, typedFirst);
		return then.map((text) => save(0, 0, text).adds);
	};
	// A voice at 2.1 before the heard word at 3.4.
	const ahead = (heard, typedFirst, ...then) => {
		const save = session([w("so", 1.0, 1.5), w(heard, 3.4, 3.8)], [[2.1, 2.8]]);
		save(1, 1, typedFirst);
		return then.map((text) => save(1, 1, text).adds);
	};
	check("Typed-in words: they keep their place through later corrections, and go when taken out (review, 29 Nov)", () =>
		same(
			[
				after("เรา", "ดี", "เรารู้สึก", "เรารู้ตัว"), after("เรา", "ดี", "เรารู้สึก", "เรารู้สึกว่า"), after("เรา", "ดี", "เรารู้สึก", "เขารู้สึก"), after("เรา", "ดี", "เรารู้สึก", "เรา"),
				ahead("cat", "my cat", "my hat"), ahead("there", "go there", "go where"), after("we", "go", "we should", "they should"), ahead("good", "very good", "very nice"),
				ahead("good", "very good", "nice"), after("this", "fine", "this is", "This"), after("we", "go", "we should", "we."), after("um", "fine", "um welcome", "welcome"),
			],
			[
				[[["รู้ตัว", 2.1]]], [[["รู้สึกว่า", 2.1]]], [[["รู้สึก", 2.1]]], [[]],
				[[["my", 2.1]]], [[["go", 2.1]]], [[["should", 2.1]]], [[["very", 2.1]]],
				[[]], [[]], [[]], [[["welcome", 2.1]]],
			],
		));
	check("Typed-in words: a save over more words, or a second typed word, takes nothing away (review, 29 Nov)", () => {
		const clip = [w("I", 0.2, 0.5), w("am", 0.6, 0.9), w("good", 3.4, 3.8)];
		const wider = session(clip, [[2.1, 2.8]]);
		wider(2, 2, "very good");
		const same1 = wider(0, 2, "I am very good");
		const two = session([w("we", 4.0, 4.4), w("go", 6.0, 6.4)], [[1.0, 1.5], [3.0, 3.5]]);
		two(0, 0, "okay we");
		const both = two(0, 0, "and okay we");
		const twice = session([w("yes", 1.0, 1.4), w("fine", 3.4, 3.8)], [[2.1, 2.8]])(0, 0, "yes yes");
		return same(
			[same1.adds, same1.times.map((x) => x[1]), both.adds.map((x) => x[1]).includes(3.0), both.inOrder, twice.adds],
			[[["very", 2.1]], [0.2, 0.6, 2.1, 3.4], true, true, [["yes", 2.1]]],
		);
	});
	check("Typed-in words: a Thai one that joins its neighbour into one word keeps its sound (review, 29 Nov)", () => {
		// "ควม" heard, "รัก" typed after it, then the first word's spelling put right: the dictionary reads "ความรัก".
		const save = session([w("ควม", 1.0, 1.5), w("ดี", 3.4, 3.8)], [[2.1, 2.8]]);
		save(0, 0, "ควมรัก");
		const respelled = save(0, 0, "ความรัก");
		const both = session([w("ความ", 1.0, 1.5), w("ดี", 3.4, 3.8)], [[2.1, 2.8]]);
		both(1, 1, "รักดี");
		const wider = both(0, 1, "ความรักดี");
		// Taken out, it stays out.
		const gone = both(0, 1, "ความดี");
		return same([respelled.adds, wider.adds, gone.adds, respelled.inOrder], [[["รัก", 2.1]], [["รัก", 2.1]], [], true]);
	});
	check("Typed-in words: never out of order, and never a later sound in place of the one beside (review, 29 Nov)", () => {
		// Retyped words ("Alpha"), then a word typed between them while the only unheard voice is further along.
		const clip = [w("alpha", 1.0, 1.4), w("bravo", 1.7, 1.9), w("charlie", 3.0, 3.4), w("delta", 5.0, 5.4)];
		const save = session(clip, [[3.8, 4.6]]);
		save(0, 3, "Alpha bravo charlie delta");
		const middle = save(0, 3, "Alpha hello bravo charlie delta");
		const wrong = E.fixedWords(clip, [{ from: 1, to: 1, text: "bravo oh", adds: [{ text: "oh", at: 5, start: 0.2, end: 0.5 }] }], cutThaiWords);
		const last = [w("say", 1.5, 2.0)];
		const next = [w("go", 1.0, 1.4), w("now", 20, 20.4)];
		return same(
			[middle.adds, middle.inOrder, wrong.every((x, k) => !k || x.start >= wrong[k - 1].start), spots(find(last, 0, 0, "say today", [[38, 38.3]])), spots(find(next, 0, 0, "go there", [[18, 18.4]])), spots(find(next, 0, 0, "go to", [[1.7, 3.7], [6, 6.3]]))],
			[[], true, true, [], [], []],
		);
	});
}

if (bugs.includes("`momentToSee`")) {
	check("Pointer: an arrow changed while out of view is brought into view (29 Nov)", () => {
		const { momentToSee, newArrow } = lib("src/lib/graphics");
		const g = newArrow(0, 12);
		return same([momentToSee(g, 0), momentToSee(g, 1), momentToSee(g, 3), momentToSee(g, 5.2), momentToSee(g, 100)], [0.65, null, 5.15, null, 9.65]);
	});
}

if (bugs.includes("`uploadName`")) {
	check("Uploads: no name can land on a file Komoray writes (25 Nov)", () => {
		const { uploadName } = lib("src/lib/upload-name");
		const written = ["final.mp4", "part.mp4", "proxy.mp4", "matte.mp4", "proxy-cutout.mp4", "access.json", "edit.json", "owner.json", "removed.json", "banner-a.mp4", "media-a.mp4", "insert-a.mp4"];
		const bad = written.map((n) => [n, uploadName(n, "video/mp4")]).filter(([, stored]) => written.includes(stored) || !/^src-.*\.(mp4|mov)$/i.test(stored));
		return bad.length ? JSON.stringify(bad) : null;
	});
}

if (bugs.includes("`wordUse`, `thaiSpoken`")) {
	check("Word pairs: a heard side of one or two Thai letters is never fixed everywhere by itself (28 Nov)", () => {
		const { wordUse } = lib("src/lib/word-rules");
		const dictionary = lib("src/lib/word-check").thaiWords;
		const short = [["จ", "จา"], ["พ่", "พ่น"], ["อิ", "อิฐ"], ["โค้", "โค้ช"]].map(([h, f]) => `${h} ${wordUse(h, f, { ...dictionary, shared: true })}`);
		return same([...short, wordUse("ผูหญิง", "ผู้หญิง", { ...dictionary, shared: true })], ["จ ai", "พ่ ai", "อิ ai", "โค้ ai", "always"]);
	});
}
if (bugs.includes("`wordEdges`")) {
	check("Word pairs: never cut down to part of a word the creator typed (28 Nov)", () => {
		const { learnFromFix } = lib("src/lib/word-rules");
		const { cutThaiWords } = lib("src/lib/newmm");
		const learned = [[["คอม", "พิเตอร์"], "คอมพิวเตอร์"], [["โปร", "แกม"], "โปรแกรม"], [["ที่", "คอม", "พิเตอร์", "เลย"], "ที่คอมพิวเตอร์เลย"], [["ทีละ", "กอน"], "ทีละ ก้อน"]].map(([pieces, typed]) =>
			learnFromFix(pieces, typed, cutThaiWords).pairs.map((p) => `${p.heard}>${p.fixed}`).join());
		return same(learned, ["คอมพิเตอร์>คอมพิวเตอร์", "โปรแกม>โปรแกรม", "คอมพิเตอร์>คอมพิวเตอร์", "กอน>ก้อน"]);
	});
}

if (bugs.includes("`agrees` ใน")) {
	check("Word suggestions: a rule that would double a word or change a right one is counted as left (28 Nov)", () => {
		const { suggestWords } = lib("src/lib/word-suggestions");
		const { cutThaiWords, isThaiWord } = lib("src/lib/newmm");
		const say = (...texts) => texts.map((text) => ({ text }));
		const options = { cut: cutThaiWords, oneWord: isThaiWord, allowed: () => true, known: () => false, done: () => false, safe: () => false };
		const left = (clip, heard) => suggestWords([clip], options).flatMap((s) => s.variants).find((v) => v.heard === heard)?.left;
		const doubled = left({ words: say("เพราะ", "ฉ", "เรา", "เพราะ", "ฉ", "นั้น"), fixes: [{ from: 0, to: 1, text: "เพราะฉะนั้น" }, { from: 3, to: 5, text: "เพราะฉะนั้น" }], ai: [] }, "เพราะ ฉ");
		const right = left({ words: say("ยาย", "กิน", "ยาย", "มา"), fixes: [{ from: 0, to: 0, text: "ยา" }], ai: [] }, "ยาย");
		const added = suggestWords([{ words: say("ผม", "ไป"), fixes: [{ from: 0, to: 1, text: "ผมจะไม่ได้ไป" }], ai: [] }], options).length;
		return same([doubled, right, added], [1, 1, 0]);
	});
}

// A line ends at a Split (a Layout's edge, Subtitles here): before, its last word or the hold until the next line carried
// it over the edge, at the part's height, into the next scene (coach 4 Dec, On the line between). render.py does the same.
check("Subtitles: no line shows past a Split, not even by its last word or the hold (4 Dec)", () => {
	const t = lib("src/lib/timeline");
	const segments = t.keepSegments(40, []);
	const words = Array.from({ length: 80 }, (_, i) => ({ text: "word", start: i * 0.5, end: i * 0.5 + 0.4 }));
	const made = t.withItemSpots({}, [{ id: "a", start: 12.2, end: 17.2, subAt: 0.6 }], segments);
	const lines = t.subtitleLines(words, segments, "clean", 100, 0, made.splits, made.spots);
	const over = lines.filter((l) => [12.2, 17.2].some((edge) => l.from < edge * 30 - 0.5 && l.to > edge * 30 + 0.5));
	return over.length ? `${over.length} line(s) run over the edge at 12.2 s or 17.2 s: ${over.map((l) => `${(l.from / 30).toFixed(2)}–${(l.to / 30).toFixed(2)} s`).join(", ")}` : null;
});

// The Split is gone, old ones too (coach 4 Dec, choice C): a style's splits / spots are not kept on reading nor laid by
// withItemSpots (so the preview and the video agree), the timeline has no Split button, and a new Stack's subtitles sit on
// its line and follow it while nobody moved them (followSeam). docs/bugs.md.
check("Subtitles: no Split by hand; a Stack's subtitles start on its line and follow it (4 Dec)", () => {
	const t = lib("src/lib/timeline");
	const L = lib("src/lib/layout");
	const read = style.readStyle({ ...style.DEFAULT_STYLE, splits: [3], spots: [{ start: 3, end: 9, position: 0.6 }] });
	if (read.splits || read.spots) return "readStyle still keeps splits / spots";
	const laid = t.withItemSpots({ splits: [3], spots: [{ start: 3, end: 9, position: 0.6 }] }, [], t.keepSegments(20, []));
	if (laid.splits?.length || laid.spots?.length) return "withItemSpots still lays the style's own splits / spots";
	if (/>\s*Split\s*</.test(readFileSync(join(repo, "src/components/Timeline.tsx"), "utf8"))) return "the timeline still has a Split button";
	const stack = L.NEW_LAYOUT(1, 5, "stack");
	if (stack.subAt !== L.seamSubAt(stack)) return `a new Stack's subtitles are at ${stack.subAt}, not on its line ${L.seamSubAt(stack)}`;
	if (L.NEW_LAYOUT(1, 5, "side").subAt !== undefined) return "a new Side by side got a subtitle height";
	const resized = L.followSeam([stack], [{ ...stack, split: 0.6 }])[0];
	if (resized.subAt !== L.seamSubAt(resized)) return "the subtitles didn't follow the line when the parts were resized";
	const moved = { ...stack, subAt: 0.2 };
	if (L.followSeam([moved], [{ ...moved, split: 0.6 }])[0].subAt !== 0.2) return "a height the person set was moved";
	if (L.followSeam([stack], [{ ...stack, kind: "side" }])[0].subAt !== undefined) return "a Stack turned Side by side kept the line's height";
	return null;
});

// A Layout's subtitle height ends when it starts to go (its slide or fade out), not at its very end (coach 4 Dec, choice ข:
// the picture slid away while the subtitles stayed up). The preview, Make this part and api/render all use layoutSubItems.
check("Subtitles: a Layout's own height ends as it starts to slide or fade out (4 Dec)", () => {
	const L = lib("src/lib/layout");
	if (typeof L.layoutSubItems !== "function") return "no layoutSubItems: a Layout's height lasts to its very end";
	const base = { ...L.NEW_LAYOUT(10, 20, "stack"), enter: "slide" };
	const got = (l, all = [l]) => L.layoutSubItems(all).find((x) => x.id === l.id).end;
	const fade = { ...base, enter: "fade" };
	const cut = { ...base, enter: "cut" };
	const next = { ...base, id: "next", start: 20, end: 25 };
	const short = { ...base, end: 10.6 };
	const bad = [];
	if (got(base) !== 20 - L.LAYOUT.slide) bad.push(`Slide: ${got(base)}`);
	if (got(fade) !== 20 - L.LAYOUT.fade) bad.push(`Fade: ${got(fade)}`);
	if (got(cut) !== 20) bad.push(`Cut: ${got(cut)}`);
	if (got(base, [base, next]) !== 20) bad.push("an end another layout covers moved");
	if (Math.abs(got(short) - 10.3) > 0.001) bad.push(`short layout: ${got(short)}`);
	const read = (f) => readFileSync(join(repo, f), "utf8");
	for (const f of ["src/app/api/render/route.ts", "src/app/edit/page.tsx", "src/components/ScriptView.tsx"]) if (!read(f).includes("layoutSubItems(")) bad.push(`${f} doesn't use layoutSubItems`);
	return bad.length ? bad.join("; ") : null;
});

if (bugs.includes("`withItemSpots`")) {
	check("Subtitle heights: kept on the item, they move and go with it (2 Dec)", () => {
		const t = lib("src/lib/timeline");
		const segments = t.keepSegments(40, []);
		const base = { splits: [30], spots: [{ start: 30, end: 40, position: 0.5 }] };
		const at = (item) => t.withItemSpots(base, item ? [item] : [], segments);
		const first = at({ id: "a", start: 5, end: 10, subAt: 0.8 });
		const moved = at({ id: "a", start: 12, end: 17, subAt: 0.8 });
		const gone = at(null);
		const words = Array.from({ length: 80 }, (_, i) => ({ text: "word", start: i * 0.5, end: i * 0.5 + 0.4 }));
		const made = at({ id: "a", start: 12, end: 17, subAt: 0.8 });
		const high = t.subtitleLines(words, segments, "clean", 100, 0, made.splits, made.spots).filter((l) => l.position === 0.8);
		const inside = high.length > 0 && high.every((l) => l.from >= 12 * 30 - 1 && l.to <= 17 * 30 + 1);
		const owner = t.subtitleOwner([{ id: "a", start: 5, end: 10, subAt: 0.8 }, { id: "b", start: 7, end: 9, subAt: 0.2 }, { id: "c", start: 8, end: 12 }], 8.5)?.id;
		const saved = [
			banners.readBanners([{ id: "b", kind: "cta", text: "x", start: 0, end: 1, subAt: 0.7 }])[0].subAt,
			frame.readFrames([{ id: "f", start: 0, end: 1, subAt: 0.7 }])[0].subAt,
			layout.readLayouts([{ id: "l", start: 0, end: 1, subAt: 0.7 }])[0].subAt,
			behind.readCutout({ texts: [{ id: "t", text: "x", start: 0, end: 1, subAt: 0.7 }], inserts: [] }).texts[0].subAt,
		];
		const source = (file) => readFileSync(join(repo, file), "utf8");
		const both = ["src/app/api/render/route.ts", "src/app/edit/page.tsx", "src/components/ScriptView.tsx"].every((f) => source(f).includes("withItemSpots("));
		return same(
			[first.spots.map((s) => [s.start, s.end]), moved.spots.map((s) => [s.start, s.end]), gone, inside, owner, saved, both],
			// The style's own Splits and spots (base) count no more (coach 4 Dec, the Split taken away): only the item's are laid.
			[[[5, 10]], [[12, 17]], {}, true, "b", [0.7, 0.7, 0.7, 0.7], true],
		);
	});
}

if (bugs.includes("`ALL_JOBS`")) {
	check("History: made files are never taken for uploads or copied, and the MP3 job counts as one (2 Dec)", () => {
		const r = lib("src/lib/render-part");
		const names = [r.madeName("video", 1764500000000), r.madeName("part", 1764500000000, { start: 10.04, end: 22.5 }), r.madeName("sound", 1764500000000)];
		const back = names.map((n) => r.readMadeName(n)?.kind);
		const source = (file) => readFileSync(join(repo, file), "utf8");
		const notCopied = new RegExp(source("src/app/api/projects/route.ts").match(/const NOT_COPIED = \/(.*)\/;/)[1]);
		const copied = [...names, "final.mp3", "sound.json", "sound-progress.json"].filter((n) => !notCopied.test(n));
		const { isUpload } = lib("src/lib/admin-activity");
		const asUpload = names.filter((name) => isUpload({ name }));
		return same(
			[back, r.readMadeName(names[1]).part, r.readMadeName("src-made.mp4"), copied, asUpload, r.ALL_JOBS.map((j) => j.out)],
			[["video", "part", "sound"], { start: 10, end: 22.5 }, null, [], [], ["final.mp4", "part.mp4", "final.mp3"]],
		);
	});
	check("Cut Vibe: any pause from Tight to Relaxed is saved and cut by (2 Dec)", () => {
		const w = (start, end) => ({ text: "a", start, end });
		const words = [w(0, 0.3), w(0.6, 0.9), w(1.5, 1.8)];
		const cut = (pace) => silences.findSilences({ duration: 1.8, words }, pace).length;
		return same(
			[silences.readPace("tight"), silences.readPace(0.4), silences.readPace(0.33), silences.readPace(0.19), silences.readPace(0.81), cut(0.25), cut(0.45), cut("relaxed")],
			["tight", "natural", 0.33, null, null, 2, 1, 0],
		);
	});
	check("Topics: numbers heard in the video's language and English; \"one\" that is \"a\" needs a lead word (2 Dec)", () => {
		const t = lib("src/lib/topics");
		const seg = [{ from: 0, frames: 30 * 60, trim: 0 }];
		const say = (...words) => words.map((text, i) => ({ text, start: 1 + i * 0.5, end: 1.3 + i * 0.5 }));
		const list = (extra = {}) => ({ start: 0, end: 60, topics: ["a", "b", "c"], when: "said", cue: "", ...extra });
		return same(
			[
				["nove", "tres", "Două", "ข้อ3", "three", "Number", "один"].map((w, i) => t.spokenNumber(w, ["it", "pt", "ro", "th", "es", "en", "ru"][i])),
				t.topicHeard(list(), say("one", "of", "them", "two", "three"), seg),
				t.topicHeard(list(), say("number", "one", "two", "three"), seg),
				t.topicHeard(list({ when: "word", cue: "ข้อที่" }), say("ที่", "1", "ข้อ", "ที่", "1", "ข้อที่2", "สาม", "ข้อที่", "สาม"), seg),
				// Typed in for each point (2 Dec): "First", then "Number two" said apart. Since 3 Dec (coach: only what is typed counts)
				// the third, its box empty, waits for its own words ("c"), not "three".
				t.topicHeard(list({ when: "said", cues: ["First", "Number two", ""] }), say("first", "x", "number", "two", "three"), seg),
				// Coach 3 Dec: point 2 typed "กฎข้อที่สอง" (box empty) came in on "ต้องมี 2 ลายเซ็นต์". Only "กฎ ข้อ ที่ 2" may bring it.
				t.topicHeard(list({ topics: ["ข้อที่ 1", "กฎข้อที่สอง", "c"], cues: ["", "", ""] }), say("ข้อ", "ที่", "1", "ต้อง", "มี", "2", "ลายเซ็นต์", "กฎ", "ข้อ", "ที่", "2"), seg),
			],
			[[9, 3, null, 3, 3, null, 1], [null, 2.5, 3], [1.5, 2, 2.5], [3, 3.5, 5], [1, 2.5, null], [2, 6, null]],
		);
	});
	check("Polar: the live shop's four products are set and tell plan and period right; none shared with the sandbox (2 Dec)", () => {
		const b = lib("src/lib/billing");
		const live = b.polarProducts("production");
		const test = b.polarProducts("sandbox");
		if (!live || !test) return "a shop's products are missing";
		const ids = (x) => ["starter", "pro"].flatMap((plan) => ["month", "year"].map((every) => [plan, every, x[plan][every]]));
		const all = ids(live).map((r) => r[2]);
		const clash = all.some((id) => ids(test).some((r) => r[2] === id)) || new Set(all).size !== 4;
		const wrong = ids(live).filter(([plan, every, id]) => !/^[0-9a-f-]{36}$/.test(id) || JSON.stringify(b.productMeaning(id)) !== JSON.stringify({ plan, every }));
		return clash ? "a live product is a copy of a sandbox one or of another live one" : wrong.length ? `a live product is read wrong: ${JSON.stringify(wrong)}` : null;
	});
	check("Logo and Template: a Logo is only the logo; a Template never carries logo or zoom; every style field belongs to one group (2 Dec)", () => {
		const d = style.DEFAULT_STYLE;
		const loud = { ...d, logo: "My channel", logoAt: "top-left", logoSize: 33, zoom: true, zoomAmount: 9, position: "top", format: "1:1", fontFamily: "Prompt" };
		const logoOnly = style.withLogo(d, loud);
		const noLogoZoom = style.withoutLogoAndZoom(loud);
		const bad = [];
		if (logoOnly.logo !== "My channel" || logoOnly.logoSize !== 33) bad.push("withLogo drops the logo");
		if (logoOnly.fontFamily !== d.fontFamily || logoOnly.zoom !== d.zoom || logoOnly.position !== d.position) bad.push("withLogo lets more than the logo through");
		for (const k of [...style.LOGO_FIELDS, ...style.ZOOM_FIELDS]) if (noLogoZoom[k] !== undefined && noLogoZoom[k] === loud[k] && loud[k] !== d[k]) bad.push(`a Template keeps ${k}`);
		if (noLogoZoom.fontFamily !== "Prompt" || noLogoZoom.position !== "top") bad.push("a Template loses the look");
		const overlap = style.LOGO_FIELDS.filter((k) => style.ZOOM_FIELDS.includes(k) || style.SHAPE_SOUND_FIELDS.includes(k));
		if (overlap.length) bad.push(`a field is in two groups: ${overlap}`);
		return bad.length ? bad.join("; ") : null;
	});
}

	// An added picture or clip that zooms, pans or tilts in the preview is drawn on a canvas (BgMove), never moved with a CSS transform
	// on its <video> / <img>: measured 3 Dec, CSS moved it unevenly (6.4x jumps at a slow zoom, canvas 1.0x), which showed as shaking
	// while the page itself was smooth. docs/bugs.md. bgStyle (lib/bg-motion.ts) is the CSS way; only BgMove's fallback may use it.
	check("Preview: a picture's or clip's zoom is drawn on a canvas by BgMove, not moved by CSS (3 Dec)", () => {
		const read = (f) => readFileSync(join(repo, f), "utf8");
		const frame = read("src/components/PlayerFrame.tsx");
		const bad = [];
		if (/\bbgStyle\s*\(/.test(frame)) bad.push("PlayerFrame.tsx moves a picture or clip with bgStyle (CSS): use <BgMove>");
		const uses = (frame.match(/<BgMove\b/g) ?? []).length;
		if (uses < 3) bad.push(`PlayerFrame.tsx has ${uses} <BgMove> (Frame Me, Layout and inserted pictures need one each)`);
		const move = read("src/components/BgMove.tsx");
		if (!/drawImage\(/.test(move) || !/getContext\("2d"\)/.test(move)) bad.push("BgMove.tsx no longer draws on a canvas");
		return bad.length ? bad.join("; ") : null;
	});
	// A picture with a size or place of its own (Whole picture, moved, turned) is drawn on the canvas too, from `placed`: coach 4 Dec,
	// whole pictures (the start for every new one) went the CSS way and zoomed unevenly again, as before 3 Dec. docs/bugs.md.
	check("Preview: a resized or moved picture's zoom is drawn on the canvas too (placed, 4 Dec)", () => {
		const frame = readFileSync(join(repo, "src/components/PlayerFrame.tsx"), "utf8");
		const tags = frame.match(/<BgMove\b.*$/gm) ?? [];
		const bare = tags.filter((t) => !/\bplaced=\{/.test(t)).length;
		if (bare) return `${bare} <BgMove> in PlayerFrame.tsx without placed=: a resized or moved picture there zooms the CSS way (uneven)`;
		if (!/\bplaced\b/.test(readFileSync(join(repo, "src/components/BgMove.tsx"), "utf8"))) return "BgMove.tsx doesn't draw a placed picture";
		return null;
	});

// The FAQ the admin edits (lib/faq.ts): a question needs both its question and its answer, only a ticked "published" shows, and a
// list too long is refused. What /faq shows is only what passes here.
check("FAQ: readFaq refuses empty questions or answers, drafts stay drafts, and the list is capped", () => {
	const faq = lib("src/lib/faq");
	const ok = faq.readFaq([{ id: "a", q: " How? ", a: "Like this.", group: "", published: true }, { q: "Q2", a: "A2" }]);
	if (!("items" in ok)) return `a good list was refused: ${ok.error}`;
	if (ok.items[0].q !== "How?" || ok.items[0].group !== "General" || ok.items[0].published !== true) return `a good item was changed wrongly: ${JSON.stringify(ok.items[0])}`;
	if (ok.items[1].published !== false) return "an item without published: true must stay a draft";
	if (!("error" in faq.readFaq([{ q: "", a: "x" }])) || !("error" in faq.readFaq([{ q: "x", a: " " }]))) return "an empty question or answer was accepted";
	if (!("error" in faq.readFaq(Array.from({ length: faq.FAQ.max + 1 }, () => ({ q: "q", a: "a" }))))) return "a list over the cap was accepted";
	const same = faq.readFaq([{ id: "x", q: "q", a: "a" }, { id: "x", q: "q2", a: "a2" }]);
	if (!("items" in same) || same.items[0].id === same.items[1].id) return "two items kept the same id";
	return null;
});

// The AI's own writes (docs/bugs.md, 4 Dec): its Topics change keeps typed cues only with a point of the same text, undo
// compares the Make room items too, and the 409 guard of PUT /api/edit covers frames and cutout. Read from the source.
check("AI changes: cues follow their point, undo and the 409 guard cover Make room items", () => {
	const read = (file) => readFileSync(join(repo, file), "utf8");
	const edit = read("src/lib/ai-edit.ts");
	const route = read("src/app/api/edit/route.ts");
	const bad = [];
	if (!/delete next\.cues/.test(edit) || !/old\.topics\.indexOf\(/.test(edit)) bad.push("changeTopics no longer maps typed cues to points of the same text");
	if (!/frames:\s*rooms\.edit\.frames/.test(edit) || !/last\.after\?\.frames/.test(edit)) bad.push("undo no longer compares the Make room frames and texts");
	if (!/graphics !== undefined \|\| frames !== undefined \|\| cutout !== undefined\) && edit\.aiStamp/.test(route)) bad.push("PUT /api/edit: the 409 guard no longer covers frames and cutout");
	return bad.length ? bad.join("; ") : null;
});

// A tab left open across a release ran old code and broke ("Failed to load chunk", staging 4 Dec): every page carries the
// NewVersion bar, the build is stamped, and the crash page sends a missing file to Reload, not to Try again. docs/bugs.md.
check("New version: open pages learn of a release and offer Reload (4 Dec)", () => {
	const read = (f) => readFileSync(join(repo, f), "utf8");
	if (!/<NewVersion\s*\/>/.test(read("src/app/layout.tsx"))) return "the root layout doesn't show <NewVersion />";
	if (!/KOMORAY_BUILD/.test(read("next.config.ts"))) return "next.config.ts doesn't stamp KOMORAY_BUILD";
	if (!/isChunkError/.test(read("src/components/PageCrash.tsx"))) return "PageCrash doesn't tell a missing file (new version) from a crash";
	const nv = lib("src/lib/new-version");
	for (const m of ["Failed to load chunk /_next/static/chunks/x.js from module 1", "Failed to fetch dynamically imported module: https://komoray.com/_next/static/chunks/x.js", "Importing a module script failed.", "Loading chunk 12 failed."])
		if (!nv.isChunkError(new Error(m))) return `a missing file isn't noticed: "${m}"`;
	if (nv.isChunkError(new Error("Cannot read properties of undefined"))) return "an ordinary crash is taken for a new version";
	return null;
});

// Sign in with Komoray for AI apps (OAuth, lib/oauth.ts, coach 4 Dec): the code an app gets after Allow gives its key only
// with the right PKCE verifier, for the same app and address, and not after 5 minutes; a client id can't be forged; an
// app can't be sent back to javascript: or a stranger's http address.
async function checkAsync(name, run) {
	let problem;
	try {
		problem = await run();
	} catch (err) {
		problem = `stopped: ${err.message}`;
	}
	console.log(`${problem ? "FAIL" : "ok  "}  ${name}${problem ? `\n        ${problem}` : ""}`);
	if (problem) failed++;
}
await checkAsync("OAuth: a code gives its key only with the right verifier, app and address, for 5 minutes; ids can't be forged (4 Dec)", async () => {
	globalThis[Symbol.for("__cloudflare-context__")] = { env: { RENDER_TOKEN: "check-only-secret" } };
	const oauth = lib("src/lib/oauth");
	const redirect = "https://claude.ai/api/mcp/auth_callback";
	const client = await oauth.makeClientId({ name: "Claude", redirects: [redirect] });
	if ((await oauth.readClientId(client))?.name !== "Claude") return "a good client id was not read back";
	if (await oauth.readClientId(client.replace(/.$/, (c) => (c === "A" ? "B" : "A")))) return "a client id with a changed signature was accepted";
	const forged = `kc_${Buffer.from(JSON.stringify({ n: "Claude", r: ["https://evil.example/cb"] })).toString("base64url")}.${client.split(".")[1]}`;
	if (await oauth.readClientId(forged)) return "a client id with someone else's address was accepted";
	for (const bad of ["javascript:alert(1)", "data:text/html,x", "http://evil.example/cb", "https://a.example/#x", "JavaScript:alert(1)"]) if (oauth.redirectAllowed(bad)) return `${bad} allowed as a return address`;
	for (const good of [redirect, "http://localhost:6274/cb", "http://127.0.0.1:33418/", "cursor://anysphere.cursor-retrieval/oauth/callback"]) if (!oauth.redirectAllowed(good)) return `${good} refused as a return address`;
	const verifier = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
	if ((await oauth.challengeOf(verifier)) !== "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM") return "PKCE S256 doesn't match RFC 7636's example";
	const key = "kmr_" + "a".repeat(43);
	const code = await oauth.sealCode({ key, client, redirect, challenge: await oauth.challengeOf(verifier) });
	if (code.includes(key) || Buffer.from(code.split(".")[1], "base64url").toString("latin1").includes("kmr_")) return "the key can be read in the code";
	const opened = await oauth.openCode(code);
	if (opened?.key !== key || opened.client !== client || opened.redirect !== redirect) return "a fresh code didn't open";
	const [iv, body] = code.split(".");
	const flipped = Buffer.from(body, "base64url");
	flipped[0] ^= 1;
	if (await oauth.openCode(`${iv}.${flipped.toString("base64url")}`)) return "a changed code opened";
	if ((await oauth.challengeOf("x".repeat(43))) === opened.challenge) return "a wrong verifier matched";
	const now = Date.now;
	Date.now = () => now() + (oauth.OAUTH.codeSeconds + 1) * 1000;
	const late = await oauth.openCode(code);
	Date.now = now;
	if (late) return "a code older than 5 minutes still opened";
	globalThis[Symbol.for("__cloudflare-context__")] = { env: { RENDER_TOKEN: "another-secret" } };
	if (await oauth.openCode(code)) return "a code opened with another server secret";
	return null;
});

// Thai letters with two marks (ที่, นี้) lost their tone mark in the final video when letter spacing was on: a spacing tag
// sat between the vowel and the tone mark, so libass shaped the mark alone (coach 4 Dec, docs/bugs.md). The preview was
// right. Asked of render.py's own spaced_marks, through Python.
check("Final video: letter spacing never puts a tag inside a Thai letter's marks (ที่, นี้; 4 Dec)", () => {
	const code = [
		"import sys, types, json",
		"from unittest.mock import MagicMock",
		"sys.modules.setdefault('modal', MagicMock())",
		"r = types.ModuleType('render')",
		"exec(compile(open(sys.argv[1], encoding='utf-8').read(), sys.argv[1], 'exec'), r.__dict__)",
		"text = 'ที่จะแก้ปัญหานี้ค่ะ ก็ได้'",
		"print(json.dumps({'spaced': r.spaced_marks(text, 3), 'none': r.spaced_marks(text, 0), 'text': text}))",
	].join("\n");
	let run = null;
	for (const command of ["python", "python3", "py"]) {
		run = spawnSync(command, ["-c", code, join(repo, "modal_app/render.py")], { encoding: "utf8", env: { ...process.env, PYTHONDONTWRITEBYTECODE: "1", PYTHONIOENCODING: "utf-8" } });
		if (run.status === 0) break;
	}
	if (!run || run.status !== 0) return `Python couldn't run render.py: ${run?.stderr?.slice(-300)}`;
	const { spaced, none, text } = JSON.parse(run.stdout);
	if (none !== text) return "no letter spacing changed the text";
	const split = spaced.match(/\}[\u0E31\u0E34-\u0E3A\u0E47-\u0E4E]/u);
	if (split) return `a tag sits right before a Thai mark ("${split[0]}"): the mark is shaped alone and lost in the final video`;
	if (spaced.replace(/\{[^}]*\}/g, "").replace(/\u2060/g, "") !== text) return "letter spacing changed the letters themselves";
	if (!spaced.includes(String.raw`\fsp3`)) return "the spacing itself is gone";
	return null;
});

console.log(failed ? `\n${failed} rule check(s) failed.` : "\nAll rule checks pass.");
process.exit(failed ? 1 : 0);
