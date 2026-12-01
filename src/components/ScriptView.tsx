"use client";

import { ChevronDown, ChevronUp, Columns2, Film, FolderInput, GripHorizontal, Highlighter, Layers, ListOrdered, type LucideIcon, MoveUpRight, Palette, Pencil, Scissors, Search, Shapes, Sparkles, Tag, Trash2, Type, Undo2, X, ZoomIn } from "lucide-react";
import { type CSSProperties, Fragment, memo, type PointerEvent as ReactPointerEvent, type RefObject, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { KIND_NOTE, learnFromFix } from "@/lib/word-rules";
import { fixesNeedThaiCut, loadThaiCut, useThaiCut } from "@/lib/thai-cut";
import { addedSound, findAddedWords, wordsOf } from "@/lib/added-words";
import { allCuts, findInside, type Fix, fixedWords, LEAD_BREAK, LINE_BREAK, MAX_FIX_LENGTH, mergeSpans, normText, setFix, subtractSpans, TRAIL, TRAIL_BREAK, withNeighbours, type WordFix } from "@/lib/edit";
import { BANNER, BANNER_FILE, type Banner } from "@/lib/banners";
import type { Graphic } from "@/lib/graphics";
import { cleanInsertName, type CutoutLayers, INSERT, type Insert } from "@/lib/behind";
import { addToLibrary, filesInUse, type LibraryItem, loadLibrary, projectFileSrc } from "@/lib/media-library";
import type { useCutout } from "@/lib/use-cutout";
import type { Faces } from "@/lib/framing";
import { DEFAULT_STYLE, fontMetrics, outputSize, type SubtitleStyle, withVideoZoom } from "@/lib/subtitle-style";
import { findRepeatedTakes, groupTakes, type TakeGroup } from "@/lib/takes";
import { useSubtitleFit } from "@/components/PlayerFrame";
import { FPS, keepSegments, pieceAt, stretchPlace, subtitleLines, subtitleOwner, toOutSeconds, toSourceSeconds, totalFrames, withItemSpots } from "@/lib/timeline";
import { reportError } from "@/lib/report";
import { studioSupported } from "@/lib/player/engine";
import { type PreviewHandle, PreviewPlayer } from "./PreviewPlayer";
import { type StudioMedia, StudioPlayer } from "./StudioPlayer";
import { type ControlSection, SubtitleControls } from "./SubtitleControls";
import { BannerControls } from "./BannerControls";
import { GraphicControls } from "./GraphicControls";
import { LineControls } from "./LineControls";
import { CutoutControls } from "./CutoutControls";
import { FrameControls } from "./FrameControls";
import type { FrameMe } from "@/lib/frame-me";
import { LayoutControls } from "./LayoutControls";
import type { SubtitlesHere } from "./SubtitlesCard";
import { LAYOUT, type LayoutDrop, NEW_LAYOUT, type VideoLayout } from "@/lib/layout";
import type { RenderPart } from "@/lib/render-part";
import { newClipSound } from "@/lib/clip-sound";
import { ImportControls } from "./ImportControls";
import { clock } from "@/lib/cutout";
import { setWatching } from "@/lib/cutout-local";
import { waitLabel } from "@/lib/use-cutout";
import { AudioControls } from "./AudioControls";
import { type Clock, FINAL_CLOCK, rangeText, RowFit } from "./TimeField";
import { fitInRow, loadRows } from "@/lib/lane-rows";
import { spotInside } from "@/lib/layers";
import { logoPictureUrl } from "@/lib/logo";
import { Timeline } from "./Timeline";
import { topicHeard, withTopicReveals } from "@/lib/topics";
import { TopicsControls } from "./TopicsControls";
import { TabGroup, ToolGroup, MAIN_BUTTON, PICKED, PLAIN_BUTTON, mainStyle } from "./ToolGroup";
import { PART_AMOUNT, PART_ZOOMS, type PartZoom, setZoomPart, ZOOM_NAMES, type ZoomPart } from "@/lib/zoom";

type Word = { text: string; start: number; end: number };
type Cut = { start: number; end: number };

const PARAGRAPH_GAP = 1.5; // a pause this long (seconds) starts a new paragraph

const isThai = (text: string) => /[฀-๿]/.test(text);
const script = (text: string) => (isThai(text) ? "thai" : /^\d/.test(text) ? "number" : "latin");
// Deepgram writes sara am as nikhahit + sara aa (ํา), which fonts draw badly.
const fixThai = (text: string) => text.replace(/ํา/g, "ำ");

type Item =
	| { kind: "word"; index: number; last: number; text: string; space: boolean; fixed: boolean }
	| { kind: "silence"; seconds: number; at: number; end: number }
	| { kind: "break" };

// Turn the word list into what we draw: words, "silence cut here" markers, and paragraph breaks.
// A fixed (retyped) run of words is drawn as one word with the new text. Thai words arrive already
// joined from Deepgram's pieces (lib/thai-words.ts).
function layout(words: Word[], cuts: Cut[], fixes: Fix[]): Item[] {
	const fixAt = new Map(fixes.map((f) => [f.from, f]));
	const items: Item[] = [];
	// Thai clips only get spaces where Thai, numbers and English meet (Deepgram also splits English
	// into pieces there: "P r ice"). English clips get a space between every word.
	const thaiClip = words.filter((w) => isThai(w.text)).length > words.length / 2;
	const silenceBetween = (from: number, to: number) => {
		const inside = cuts.filter((c) => c.start >= from - 0.01 && c.end <= to + 0.01);
		return inside.length
			? { seconds: inside.reduce((sum, c) => sum + c.end - c.start, 0), at: inside[0].start, end: inside[inside.length - 1].end }
			: null;
	};

	for (let i = 0; i < words.length; i++) {
		const w = words[i];
		const prev = words[i - 1];
		const fix = fixAt.get(i);
		const silence = silenceBetween(prev ? prev.end : 0, w.start);
		if (prev && w.start - prev.end >= PARAGRAPH_GAP) items.push({ kind: "break" });
		if (silence) items.push({ kind: "silence", ...silence });
		const space = Boolean(prev) && (thaiClip ? script(prev.text) !== script(fix?.text ?? w.text) : true);
		if (fix) {
			items.push({ kind: "word", index: i, last: fix.to, text: fix.text, space, fixed: true });
			i = fix.to;
		} else items.push({ kind: "word", index: i, last: i, text: fixThai(w.text), space, fixed: false });
	}

	const last = words[words.length - 1];
	const tail = last && silenceBetween(last.end, Infinity);
	if (tail) items.push({ kind: "silence", ...tail });
	return items;
}

type WordActions = { click: (index: number) => void; edit: (from: number, to: number) => void };
type WordItem = Extract<Item, { kind: "word" }>;

const norm = normText;

// Every run of drawn words that reads `query`. Runs can span several words ("the best", or a Thai
// phrase Deepgram split into pieces). trail = punctuation after the run, kept when replacing.
// inside: also inside words, for what the Find box looks for in Thai (findInside).
function findMatches(words: WordItem[], query: string, inside = false) {
	const target = norm(query);
	const matches: { from: number; to: number; trail: string; keep?: string[] }[] = [];
	if (!target) return matches;
	if (inside && isThai(target)) return findInside(words, target);
	for (let i = 0; i < words.length; i++) {
		let text = "";
		for (let j = i; j < words.length; j++) {
			text += (j > i && words[j].space ? " " : "") + words[j].text;
			const n = norm(text);
			if (n === target) {
				matches.push({ from: words[i].index, to: words[j].last, trail: words[j].text.match(TRAIL)?.[0] ?? "" });
				i = j;
				break;
			}
			if (n.length >= target.length || !target.startsWith(n)) break;
		}
	}
	return matches;
}

// One word of the script. Memoized: while playing, the highlight moves a few times a second, and
// redrawing thousands of words each time froze long scripts (and the preview drawn on the page).
const WordSpan = memo(function WordSpan({
	item,
	gone,
	active,
	retake,
	heardAs,
	actions,
}: {
	item: WordItem;
	gone: boolean;
	active: boolean;
	retake: boolean; // the kept take of a sentence said more than once (🔁 on the timeline)
	heardAs: string | null;
	actions: RefObject<WordActions>;
}) {
	return (
		<>
			{item.space && " "}
			<span
				data-word={item.index}
				data-last={item.last}
				onClick={() => actions.current.click(item.index)}
				onDoubleClick={() => actions.current.edit(item.index, item.last)}
				title={heardAs !== null ? `Fixed · heard as "${heardAs}"` : undefined}
				className={`cursor-pointer rounded transition-colors ${
					gone ? "text-red-600/60 line-through decoration-2" : active ? "bg-blue-600 text-white" : retake ? "bg-amber-500/15 hover:bg-amber-500/25" : "hover:bg-foreground/10"
				} ${item.fixed ? "underline decoration-green-600 decoration-2 underline-offset-4" : retake && !gone ? "underline decoration-amber-500 decoration-dashed decoration-2 underline-offset-4" : ""}`}
			>
				{/* Two spaces typed in Edit text = a new subtitle line there (lib/edit.ts LINE_BREAK): a small ↵ shows where, as the
				    browser shows two spaces as one (coach 20 Nov). */}
				{item.fixed && LEAD_BREAK.test(item.text) && (
					<span className="mx-0.5 align-super text-[0.65em] font-bold text-blue-600" title="A new subtitle line starts here (two spaces typed)">
						↵
					</span>
				)}
				{item.fixed && LINE_BREAK.test(item.text.trim())
					? item.text
							.trim()
							.split(LINE_BREAK)
							.map((part, k) => (
								<Fragment key={k}>
									{k > 0 && (
										<span className="mx-0.5 align-super text-[0.65em] font-bold text-blue-600" title="A new subtitle line starts here (two spaces typed)">
											↵
										</span>
									)}
									{part}
								</Fragment>
							))
					: item.fixed
						? item.text.trim()
						: item.text}
				{/* Two spaces typed after the last word: the next line starts after it (TRAIL_BREAK, coach 22 Nov). */}
				{item.fixed && TRAIL_BREAK.test(item.text) && (
					<span className="mx-0.5 align-super text-[0.65em] font-bold text-blue-600" title="A new subtitle line starts after this (two spaces typed)">
						↵
					</span>
				)}
			</span>
		</>
	);
});

// Index of the word being said at time t (-1 before the first word).
function wordAt(words: Word[], t: number) {
	let lo = 0;
	let hi = words.length - 1;
	let found = -1;
	while (lo <= hi) {
		const mid = (lo + hi) >> 1;
		if (words[mid].start <= t) {
			found = mid;
			lo = mid + 1;
		} else hi = mid - 1;
	}
	return found;
}

type Props = {
	videoUrl: string;
	studio: StudioMedia | null; // the preview copy for our own player; null until it is made
	duration: number;
	words: Word[];
	cuts: Cut[];
	deleted: number[];
	onChange: (deleted: number[]) => void;
	// Cut and kept by hand on the timeline; a timeline edit changes them and the deleted words together.
	manual: Cut[];
	keep: Cut[];
	onTimelineChange: (change: { deleted: number[]; manual: Cut[]; keep: Cut[] }) => void;
	noZoom: Cut[]; // parts with Auto zoom turned off (lib/zoom.ts)
	zoomParts: ZoomPart[]; // parts with their own kind of zoom
	onZoomChange: (change: { noZoom: Cut[]; zoomParts: ZoomPart[] }) => void;
	moments: "idle" | "finding" | "failed"; // the AI picking where to zoom
	onFindMoments: () => void;
	fixes: Fix[];
	onFixesChange: (fixes: Fix[]) => void;
	// Personal dictionary: apply it once (then onDictionaryApplied), and learn from every fix made here.
	dictionary?: WordFix[] | null;
	onDictionaryApplied?: (count: number, before: Fix[]) => void;
	onLearn?: (heard: string, fixed: string | null) => void; // null: forget (original words put back)
	subtitle: SubtitleStyle;
	onSubtitleChange: (style: SubtitleStyle) => void;
	videoKey?: string | null; // to remember which Brand Kit this video uses (this computer only)
	startKit?: string; // the Brand Kit picked when uploading (lib/upload-options.ts)
	banners: Banner[];
	onBannersChange: (banners: Banner[]) => void;
	graphics: Graphic[];
	onGraphicsChange: (graphics: Graphic[]) => void;
	// Cutout (lib/behind.ts): text behind the speaker, pictures and clips behind a smaller speaker.
	cutoutLayers: CutoutLayers;
	onCutoutChange: (layers: CutoutLayers) => void;
	cutout: ReturnType<typeof useCutout>;
	frames: FrameMe[]; // Frame Me: the speaker inside a shape over a background (lib/frame-me.ts)
	onFramesChange: (frames: FrameMe[]) => void;
	layouts: VideoLayout[]; // Layout: the screen split, the speaker and a picture or clip (lib/layout.ts)
	onLayoutsChange: (layouts: VideoLayout[]) => void;
	onMakePart?: (part: RenderPart) => void; // Make video for a stretch picked on the timeline (seconds of the final video)
	faces: Faces | null; // where the speaker's face is, for cropping and Auto zoom
	// Repeated takes are looked for once, when the video is first opened. withoutTakes: the deleted words if the earlier tries were cut.
	takesApplied?: boolean;
	onTakesApplied?: (count: number, withoutTakes: number[]) => void;
	suggested?: Set<number> | null; // words the AI suggests cutting (BadTakes); once there, they are the ones marked in the script
	listen?: { seconds: number; original: boolean; ask: number } | null; // play from here; ask changes every time
	// Places in the page's header for My files and Brand kit, and for Original (coach 2 Dec: they left the side menu).
	panelSlot?: HTMLElement | null;
	viewSlot?: HTMLElement | null;
};

// What can be opened under the video. Nothing is open at first: the editor stays calm, and every
// setting is a click away (here, or by clicking its part of the timeline).
type Panel = ControlSection | "banners" | "graphic" | "highlight" | "topics" | "cutout" | "frame" | "layout" | "import";
const SCRIPT_HEIGHT = "komoray.scriptHeight"; // the script box's dragged height, px
const SCRIPT_ROOM = 280; // px of script (about seven lines) kept before the timeline shows more rows of strips
const AROUND_ROOM = 490; // px of what else is on the screen then: the header, the buttons over the script, the timeline without its rows
// group "focus" (shown as Point Out): tools that draw the eye to something, folded under one button so the bar stays short (coach 30 Nov;
// Circle joins them when it is built). They must stay next to each other here.
const PANELS: { id: Panel; icon: LucideIcon; name: string; group?: "focus" }[] = [
	// My files and Brand kit are buttons in the header (coach 2 Dec), not in the side menu: TOP_PANELS. Pictures and clips:
	// My files (coach 21 Nov; was Import, Yoshi 12 Nov).
	// Named for what they do to this video (coach 2 Dec: not mixed up with the My files and Brand Kits pages, where they
	// are kept): verbs here, nouns there.
	{ id: "import", icon: FolderInput, name: "Add media" },
	{ id: "text", icon: Type, name: "Subtitles" },
	{ id: "zoom", icon: ZoomIn, name: "Zoom" },
	{ id: "banners", icon: Tag, name: "Banners" },
	{ id: "graphic", icon: MoveUpRight, name: "Pointer", group: "focus" }, // arrows that point at things (coach 29 Nov)
	{ id: "highlight", icon: Highlighter, name: "Highlight", group: "focus" }, // lines under what matters (coach 30 Nov)
	{ id: "topics", icon: ListOrdered, name: "Topics" }, // points that come in as their number is said (coach 2 Dec)
	{ id: "cutout", icon: Layers, name: "Cutout" }, // only for people with Cutout on (/admin)
	{ id: "frame", icon: Shapes, name: "Frame Me" }, // the speaker in a shape, nothing cut out (coach, 12 Nov)
	{ id: "layout", icon: Columns2, name: "Layout" }, // the screen split: you and a picture or clip (coach, 14 Nov)
	{ id: "brand", icon: Palette, name: "Use Brand Kit" },
];
const TOP_PANELS: Panel[] = ["import", "brand"];

// Point Out: two rings and a dot, like a target being pointed out (coach 2 Dec).
function PointOutIcon({ className }: { className?: string }) {
	return (
		<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className} aria-hidden>
			<circle cx="12" cy="12" r="10" />
			<circle cx="12" cy="12" r="5.5" />
			<circle cx="12" cy="12" r="1.8" fill="currentColor" stroke="none" />
		</svg>
	);
}

const PREVIEW_PREF = "komoray.previewWidth"; // remembers how wide the video's side is, in this browser
const PREVIEW_WIDTH = { start: 400, min: 280, screen: 0.6 }; // px; at most this part of the screen

// The editor: script on the left, the video on the right (stacked on phones, video first).
export function ScriptView({
	videoUrl,
	studio,
	duration,
	words,
	cuts,
	deleted,
	onChange,
	manual,
	keep,
	onTimelineChange,
	noZoom,
	zoomParts,
	onZoomChange,
	moments,
	onFindMoments,
	fixes,
	onFixesChange,
	dictionary,
	onDictionaryApplied,
	onLearn,
	subtitle,
	onSubtitleChange,
	videoKey,
	startKit,
	banners,
	onBannersChange,
	graphics,
	onGraphicsChange,
	cutoutLayers,
	onCutoutChange,
	cutout,
	frames,
	onFramesChange,
	layouts,
	onLayoutsChange,
	onMakePart,
	faces,
	takesApplied,
	onTakesApplied,
	suggested,
	listen,
	panelSlot,
	viewSlot,
}: Props) {
	const videoRef = useRef<HTMLVideoElement>(null);
	const boxRef = useRef<HTMLDivElement>(null);
	const [current, setCurrent] = useState(-1);
	const [playing, setPlaying] = useState(false);
	const [selected, setSelected] = useState<number[]>([]);
	// While the preview plays, Cut me out holds back so the picture and the sound stay smooth. Not in a hidden tab: nobody
	// watches there, and the player can't even reach its end to stop (review 28 Nov).
	useEffect(() => {
		const tell = () => setWatching(playing && !document.hidden);
		tell();
		document.addEventListener("visibilitychange", tell);
		return () => {
			document.removeEventListener("visibilitychange", tell);
			setWatching(false);
		};
	}, [playing]);
	// What the script marks with ✂️: the silences still cut, and the parts cut by hand.
	const shownCuts = useMemo(() => mergeSpans([...subtractSpans(cuts, [...keep, ...addedSound(fixes, deleted, words)]), ...manual]), [cuts, keep, manual, fixes, deleted, words]);
	const items = useMemo(() => layout(words, shownCuts, fixes), [words, shownCuts, fixes]);
	// Retyping words: the transcript positions being fixed, what showed before and what is in the box now.
	const [editing, setEditing] = useState<{ from: number; to: number; text: string; before: string; original: string } | null>(null);
	// Find & replace across the whole script.
	const [finding, setFinding] = useState<{ find: string; replace: string } | null>(null);
	const wordItems = useMemo(() => items.filter((it): it is WordItem => it.kind === "word"), [items]);
	const gone = useMemo(() => new Set(deleted), [deleted]);
	const isGone = (index: number) => gone.has(index); // a fix never takes in a cut word next to it (withNeighbours)
	// Preview = the final video (cuts, 9:16, subtitles), built live in the browser. Original = the raw upload.
	const [mode, setMode] = useState<"preview" | "original">("preview");
	const [speed, setSpeed] = useState(1); // the preview's; outlives the player, which is made again after the Original
	const [panel, setPanel] = useState<Panel | null>(null);
	const [focusBanner, setFocusBanner] = useState<string | null>(null);
	const [focusGraphic, setFocusGraphic] = useState<string | null>(null);
	const [focusOpen, setFocusOpen] = useState(false); // the Focus button's tools, folded out
	const inFocus = PANELS.some((p) => p.id === panel && p.group === "focus");
	const [focusCutout, setFocusCutout] = useState<string | null>(null);
	const [focusFrame, setFocusFrame] = useState<string | null>(null);
	const [focusLayout, setFocusLayout] = useState<string | null>(null);
	// A tool box starts on its main view, ready to add, unless a strip was just clicked to open it: after a tool's button
	// is pressed, and after the timeline is pressed anywhere else (coach 28 Nov: a box that remembered the last item had
	// people changing it while they meant to make a new one). fresh counts those; an open box sees it change.
	const [fresh, setFresh] = useState(0);
	const startFresh = useCallback(() => {
		// A time typed in the box is applied when its field loses focus: first that, or resetting the box threw it away
		// (review 28 Nov).
		(document.activeElement as HTMLElement | null)?.blur();
		setFresh((n) => n + 1);
		setFocusGraphic(null);
		setFocusBanner(null);
		setFocusCutout(null);
		setFocusFrame(null);
		setFocusLayout(null);
	}, []);
	// From the timeline: the panels live under the preview.
	const openPanel = (next: Panel) => {
		setMode("preview");
		setPanel(next);
		if (next === "zoom") {
			setZoomTab("part");
			setZoomDraft(null);
		}
	};
	// The Zoom box in two (coach 20 Nov: a part picked on the timeline opened a box that changed the whole video's zoom):
	// This part (first) for the stretch picked on the timeline, Whole video for everywhere else.
	const [zoomTab, setZoomTab] = useState<"part" | "whole">("part");
	// Whole video: changes wait in a draft until Apply, and Apply asks first (coach 20 Nov: one slip changed the whole video).
	const [zoomDraft, setZoomDraft] = useState<SubtitleStyle | null>(null);
	const [confirmWhole, setConfirmWhole] = useState(false);
	const [timelinePick, setTimelinePick] = useState<{ start: number; end: number } | null>(null);
	const onTimelinePick = useCallback((picked: { start: number; end: number } | null) => {
		setTimelinePick(picked);
		if (picked) setZoomTab("part");
	}, []);
	const playerRef = useRef<PreviewHandle>(null);
	// Our own player (smooth on every browser) once the preview copy is ready and the browser can
	// run it; else the <video> player. ?engine=old in the address forces the old one, to compare.
	const [studioFailed, setStudioFailed] = useState(false);
	const [canStudio, setCanStudio] = useState<boolean | null>(null); // null: not checked yet (first render)
	useEffect(() => setCanStudio(studioSupported() && !new URLSearchParams(window.location.search).has("engine", "old")), []);
	const useStudio = Boolean(studio) && canStudio === true && !studioFailed;
	// Once the speaker is cut out, the preview plays the copy with the matte under each picture (lib/cutout.ts).
	const stackedPreview = cutout.status === "done" ? (cutout.previewUrl ?? null) : null;
	// Never the link itself: it is signed anew on every look at the cutout, which threw the player away
	// and started the video from the beginning each time a layer was changed (coach, 9 Nov).
	const playerKey = stackedPreview ? `cutout-${cutout.version}` : "plain";
	// The dot on the Cutout button: a finished cutout nobody has looked at yet, also after coming back to the page.
	const cutoutBusy = cutout.status === "processing" || Boolean(cutout.local);
	const seenKey = `komoray.cutoutSeen.${cutout.version ?? ""}`;
	const [seenNow, setSeenNow] = useState<string | null>(null);
	// Only a press on the button counts as seen. Counting an open box hid the dot from everyone who
	// waited with the box open, which is nearly everyone (coach, 9 Nov).
	const markCutoutSeen = () => {
		if (!cutout.version || cutout.status !== "done") return;
		setSeenNow(cutout.version);
		try {
			localStorage.setItem(seenKey, "1");
		} catch {
			// no storage: the dot comes back on the next visit
		}
	};
	const cutoutNews = useMemo(() => {
		if (cutout.status !== "done" || !cutout.version || seenNow === cutout.version) return false;
		try {
			return !localStorage.getItem(seenKey);
		} catch {
			return true;
		}
	}, [cutout.status, cutout.version, seenNow, seenKey]);
	const cutoutWait = waitLabel(cutout);
	// The dot on the Import button, as on Cutout (coach 15 Nov): blinks while files go in (also those dropped for a
	// layout), green once one is in until the button is pressed. A count: two uploads can overlap.
	const [importBusy, setImportBusy] = useState(0);
	// Asked for as the editor opens, so the Import box (and Layout, Pic/Clip) show the files at once (coach 15 Nov).
	useEffect(() => {
		const key = new URLSearchParams(window.location.search).get("key");
		if (key) void loadLibrary(key);
	}, []);
	const [importNews, setImportNews] = useState(false);
	const importUploading = (busy: boolean, added = false) => {
		setImportBusy((n) => Math.max(0, n + (busy ? 1 : -1)));
		if (added) setImportNews(true);
	};
	// Don't start the <video> player for a moment only to swap it for ours.
	const deciding = Boolean(studio) && canStudio === null;
	const segments = useMemo(
		() => keepSegments(duration, allCuts({ duration, words, cuts, deleted, manual, keep, fixes })),
		[duration, words, cuts, deleted, manual, keep, fixes],
	);
	// Thai typed in becomes its words once newmm is here (loaded only for a video with Thai fixes, or Thai in the edit
	// box: what a fix teaches needs it too, lib/thai-cut.ts).
	const thaiCut = useThaiCut(fixesNeedThaiCut(editing ? [...fixes, { text: editing.before }] : fixes));
	const fit = useSubtitleFit(subtitle); // lines hold what fits one row in the very font (the final video draws these)
	// Banners, frames, layouts and Cutout layers can keep a subtitle height of their own (subAt): laid over the Splits and
	// spots as they are now (withItemSpots). Make video does the same (api/render).
	const placedItems = useMemo(
		() => [...banners, ...frames, ...layouts, ...(cutout.on ? [...cutoutLayers.texts, ...cutoutLayers.inserts] : [])],
		[banners, frames, layouts, cutout.on, cutoutLayers],
	);
	// Dragging a subtitle moves the height kept on that thing: through a ref, as the lists change while it is dragged.
	const moveItemSubtitles = useRef<(id: string, position: number | undefined) => void>(() => {});
	const lines = useMemo(() => {
		const placed = withItemSpots(subtitle, placedItems, segments);
		const made = subtitleLines(fixedWords(words, fixes, thaiCut, deleted), segments, subtitle.look, subtitle.size, subtitle.letterSpacing, placed.splits, placed.spots, fit);
		const videoEnd = segments.reduce((end, s) => Math.max(end, (s.trim + s.frames) / FPS), 0);
		return made.map((line) => {
			const owner = subtitleOwner(placedItems, line.from / FPS + 0.01);
			if (owner) return { ...line, piece: undefined, onMove: (position: number) => moveItemSubtitles.current(owner.id, position) };
			// Elsewhere a drag moves the piece between the Splits made by hand only, never one an item's ends make.
			const splits = subtitle.splits ?? [];
			return { ...line, piece: line.piece && splits.length ? pieceAt(splits, toSourceSeconds(line.from / FPS, segments) + 0.01, videoEnd) : undefined };
		});
	}, [words, fixes, thaiCut, deleted, segments, subtitle, placedItems, fit]);
	// Topics lists with when each point comes in, from the words as said (lib/topics.ts). Thai typed in is not cut into
	// words here, as api/render doesn't either, so the preview and Make video find the same numbers.
	const drawnGraphics = useMemo(() => withTopicReveals(graphics, fixedWords(words, fixes, undefined, deleted), segments), [graphics, words, fixes, deleted, segments]);
	// Where we are in the source video, so switching between Preview and Original keeps the spot.
	const timeRef = useRef(0);
	// A banner, picture or text picked in a box (or just added): the blue line goes to its start, and the
	// timeline picks its strip and scrolls to it (coach, 12 Nov). n: a new ask each time, also for the same one.
	const [revealed, setRevealed] = useState<{ id: string; n: number } | null>(null);
	// Into it, not at its very start (still fading in, so it looked as if nothing was there), and left where it is if
	// already well inside it (coach, 17 Nov: spotInside). One just added isn't in the lists yet: half a second in.
	const reveal = (id: string, start: number) => {
		const thing = [...banners, ...graphics, ...cutoutLayers.texts, ...cutoutLayers.inserts, ...frames, ...layouts].find((x) => x.id === id);
		const spot = thing && thing.start === start ? spotInside(thing.start, thing.end, toOutSeconds(timeRef.current, segments)) : start + 0.5;
		jump(toSourceSeconds(Math.min(spot, totalFrames(segments) / FPS), segments));
		setRevealed((s) => ({ id, n: (s?.n ?? 0) + 1 }));
	};
	// The clock the timeline's ruler shows, for the times in the boxes (coach, 17 Nov: they never matched). Show cuts
	// on: the whole upload. Off: the final video, which is what the times are saved in.
	const [showCuts, setShowCuts] = useState(true);
	// Each timeline strip's row (lib/lane-rows.ts), kept for this video in this browser. The boxes use it too: a time
	// typed into one stops at the next strip in its row (coach, 17 Nov).
	const [rowsKey] = useState(() => new URLSearchParams(window.location.search).get("key"));
	const [rowMemo] = useState(() => (rowsKey ? loadRows(rowsKey) : new Map()));
	const fitRow = useCallback(
		(id: string, was: { start: number; end: number }, want: { start?: number; end?: number }) => fitInRow(rowMemo, id, was, want, totalFrames(segments) / FPS),
		[rowMemo, segments],
	);
	const ruler = useMemo<Clock>(
		() => (showCuts ? { shown: (t) => toSourceSeconds(t, segments), back: (t) => toOutSeconds(t, segments) } : FINAL_CLOCK),
		[showCuts, segments],
	);
	// Layout: a picture or clip dropped on the video (coach, 14 Nov). From the computer it goes into Import first.
	// Into the other part of the layout showing (id), else a new top / bottom layout here, and the Layout box opens on it.
	const layoutsRef = useRef(layouts);
	useEffect(() => {
		layoutsRef.current = layouts;
	});
	const [layoutNote, setLayoutNote] = useState("");
	const [libraryVersion, setLibraryVersion] = useState(0);
	const dropOnLayout = async (drop: LayoutDrop, id: string | null) => {
		const key = new URLSearchParams(window.location.search).get("key");
		if (!key) return;
		// Where it was dropped, read now: while playing, the upload's wait would move it on (Codex review 14 Nov).
		const droppedAt = toOutSeconds(timeRef.current, segments);
		setFocusLayout(id);
		openPanel("layout");
		let item = drop.item;
		if (!item && drop.file) {
			setLayoutNote(`Adding ${drop.file.name}…`);
			importUploading(true);
			const added = await addToLibrary(key, drop.file);
			importUploading(false, !("error" in added));
			void loadLibrary(key, true); // the Import box shows it at once next time it opens
			setLibraryVersion((v) => v + 1);
			if ("error" in added) return setLayoutNote(added.error);
			item = added.item;
		}
		setLayoutNote("");
		if (!item) return;
		const list = layoutsRef.current; // as it is now: the upload took a while
		const sound = item.media === "video" ? newClipSound("video") : {};
		if (id && list.some((l) => l.id === id)) {
			const media = item.media;
			const file = item.file;
			// As pickFile in LayoutControls: another file starts upright, filling its part.
			onLayoutsChange(list.map((l) => (l.id === id ? { ...l, file, media, clipFrom: undefined, fileZoom: undefined, fileX: undefined, fileY: undefined, fileRotate: undefined, ...(media === "video" && l.volume === undefined && !l.muted ? sound : {}) } : l)));
			return;
		}
		if (list.length >= LAYOUT.maxItems) return setLayoutNote("That's the most layouts one video can have.");
		const total = totalFrames(segments) / FPS;
		const start = Math.round(Math.min(droppedAt, Math.max(0, total - 1)) * 10) / 10;
		const made = { ...NEW_LAYOUT(start, Math.round(Math.min(total, start + LAYOUT.seconds) * 10) / 10), file: item.file, media: item.media, ...sound };
		onLayoutsChange([...list, made]);
		setFocusLayout(made.id);
		reveal(made.id, start);
	};
	// Import: a project file put on the video where it is now, then its box opens on it to place it.
	const putAsBanner = (item: LibraryItem) => {
		if (banners.length >= BANNER.maxBanners) return;
		const total = totalFrames(segments) / FPS;
		const start = Math.round(Math.min(toOutSeconds(timeRef.current, segments), Math.max(0, total - 1)) * 10) / 10;
		const end = Math.round(Math.min(total, start + Math.max(0.5, item.seconds ?? BANNER.seconds)) * 10) / 10;
		const banner: Banner = { id: crypto.randomUUID(), kind: "file", text: item.name, sub: "", start, end, place: "top", x: BANNER_FILE.x, y: BANNER_FILE.y, file: item.file, media: item.media, ...newClipSound(item.media) };
		onBannersChange([...banners, banner]); // on top of the others (lib/layers.ts)
		setFocusBanner(banner.id);
		openPanel("banners");
		reveal(banner.id, start);
	};
	const putInPicClip = (item: LibraryItem) => {
		const total = totalFrames(segments) / FPS;
		const start = Math.round(Math.min(toOutSeconds(timeRef.current, segments), Math.max(0, total - 1)) * 100) / 100;
		const end = Math.round(Math.min(total, start + Math.max(0.5, item.seconds ?? 3)) * 100) / 100;
		const clear = Boolean(item.clear);
		const insert: Insert = { ...newClipSound(item.media), id: crypto.randomUUID(), kind: item.media, file: item.file, start, end, speakerScale: clear ? 1 : INSERT.scale.start, speakerX: clear ? 0.5 : 0.25, hidden: false, seeThrough: clear, name: cleanInsertName(item.name) || undefined };
		onCutoutChange({ ...cutoutLayers, inserts: [...cutoutLayers.inserts, insert] });
		setFocusCutout(insert.id);
		openPanel("cutout");
		reveal(insert.id, start);
	};
	// Frame Me: dragged or resized on the video (while its box is open and the video paused).
	const changeFrame = (id: string, patch: Partial<FrameMe>) => onFramesChange(frames.map((f) => (f.id === id ? { ...f, ...patch } : f)));
	// Layout: you dragged inside your part of the screen (while its box is open and the video paused).
	const changeLayout = (id: string, patch: Partial<VideoLayout>) => onLayoutsChange(layouts.map((l) => (l.id === id ? { ...l, ...patch } : l)));
	// Project files in Pic/Clip have a link at once (the Cutout check signs them only after the next save).
	const cutoutFiles = useMemo(
		() => ({ ...Object.fromEntries(cutoutLayers.inserts.map((i) => [i.file, projectFileSrc(i.file)])), ...cutout.files }),
		[cutoutLayers.inserts, cutout.files],
	);

	// Which words the user has highlighted with the mouse (or a long press on a phone).
	useEffect(() => {
		const update = () => {
			const box = boxRef.current;
			const sel = window.getSelection();
			if (!box || !sel || sel.isCollapsed || !sel.anchorNode || !box.contains(sel.anchorNode)) return setSelected([]);
			const picked: number[] = [];
			box.querySelectorAll<HTMLElement>("[data-word]").forEach((el) => {
				if (!sel.containsNode(el, true)) return;
				for (let i = Number(el.dataset.word); i <= Number(el.dataset.last); i++) picked.push(i);
			});
			setSelected(picked);
		};
		document.addEventListener("selectionchange", update);
		return () => document.removeEventListener("selectionchange", update);
	}, []);

	const apply = useCallback(
		(remove: boolean) => {
			const next = new Set(deleted);
			selected.forEach((i) => (remove ? next.add(i) : next.delete(i)));
			onChange([...next].sort((a, b) => a - b));
			window.getSelection()?.removeAllRanges();
			// Clicking a deleted word plays it in the Original; once it is back, back to the edited video at that spot (coach 15 Nov).
			if (!remove) setMode("preview");
		},
		[deleted, selected, onChange],
	);

	// The words from..to as Deepgram wrote them, spaced the way the script shows them.
	const thaiClip = useMemo(() => words.filter((w) => isThai(w.text)).length > words.length / 2, [words]);
	const originalText = (from: number, to: number) =>
		words
			.slice(from, to + 1)
			.map((w, k, run) => (k > 0 && (!thaiClip || script(run[k - 1].text) !== script(w.text)) ? " " : "") + fixThai(w.text))
			.join("");

	// Open the box to retype words from..to (stretched to whole drawn words), starting from what shows now.
	function startEdit(from: number, to: number) {
		const shown = items.filter((it): it is Extract<Item, { kind: "word" }> => it.kind === "word" && it.last >= from && it.index <= to);
		if (!shown.length) return;
		const start = shown[0].index;
		const end = shown[shown.length - 1].last;
		const text = shown.map((it, k) => (k > 0 && it.space ? " " : "") + it.text).join("");
		playerRef.current?.pause();
		videoRef.current?.pause();
		window.getSelection()?.removeAllRanges();
		setFinding(null);
		setEditing({ from: start, to: end, text, before: text, original: originalText(start, end) });
	}

	// What saving words from..to as `text` teaches My words (lib/word-rules.ts): only the misspelled words, never
	// spacing, words added or taken out, numbers or ๆ, which belong to this video (coach, 13 Nov).
	// cut: the Thai dictionary, so a pair is never half of a word typed.
	const lessonOf = (from: number, to: number, text: string, cut = thaiCut) => learnFromFix(words.slice(from, to + 1).map((w) => fixThai(w.text)), text, cut);
	// Learning waits for that dictionary (Thai only): without it คอมพิวเตอร์ is learned as its second half (coach 28 Nov).
	// If it can't be loaded, learn without it rather than not at all.
	const withDictionary = (text: string, teach: (cut: typeof thaiCut) => void) =>
		void (/[฀-๿]/.test(text) ? loadThaiCut().catch(() => undefined) : Promise.resolve(undefined)).then(teach);

	// Remember a fix in the personal dictionary, keyed by what speech-to-text wrote. Back to the original: forget what
	// the fix there (`before`) had taught.
	function learn(from: number, to: number, text: string, before = "") {
		const original = originalText(from, to);
		withDictionary(original + text + before, (cut) => {
			if (!text.trim() || norm(text) === norm(original)) {
				// Both ways of cutting: what was taught before 28 Nov was cut without the dictionary.
				const taught = before ? [...lessonOf(from, to, before, cut).pairs, ...learnFromFix(words.slice(from, to + 1).map((w) => fixThai(w.text)), before).pairs] : [];
				for (const heard of new Set(taught.map((p) => p.heard))) onLearn?.(heard, null);
				onLearn?.(original, null);
				return;
			}
			for (const p of lessonOf(from, to, text, cut).pairs) onLearn?.(p.heard, p.fixed);
		});
	}

	// The words from..to as the script draws them now (fixes in).
	const drawnText = (from: number, to: number) =>
		wordItems
			.filter((w) => w.index >= from && w.last <= to)
			.map((w, k) => (k && w.space ? " " : "") + w.text)
			.join("");

	// The waveform (the timeline loads it): where typed-in words are said (lib/added-words.ts).
	const peaksRef = useRef<{ peaks: Float32Array; seconds: number } | null>(null);
	const takePeaks = useCallback((peaks: Float32Array, seconds: number) => {
		peaksRef.current = { peaks, seconds };
	}, []);

	// remember: also into My words (the box's "Save + My words"); "Save (this video only)" leaves it out.
	function saveEdit(text: string, remember = true) {
		if (!editing || text.trim().length > MAX_FIX_LENGTH) return;
		// Typed in the word next to it too ("ใช่" → "ไม่ใช่" right after "ไม่"): the fix covers that word, never repeats it.
		const { from, to } = withNeighbours(wordItems, editing.from, editing.to, text, editing.before, isGone);
		const original = from === editing.from && to === editing.to ? editing.original : originalText(from, to);
		// Words typed in that speech-to-text never wrote go to the voice beside these words, which stays in the video.
		const here = (f: Fix) => f.to >= from && f.from <= to;
		const heard = !fixes.some(here); // what shows is the clip's own words, one each
		const wave = peaksRef.current;
		const added = wave
			? findAddedWords({
					words,
					from,
					to,
					before: heard ? words.slice(from, to + 1).map((w) => fixThai(w.text)) : wordsOf(drawnText(from, to), thaiCut),
					heard,
					after: text,
					cut: thaiCut,
					manual,
					taken: fixes.flatMap((f) => f.adds ?? []),
					peaks: wave.peaks,
					loaded: wave.seconds,
					duration,
				})
			: [];
		onFixesChange(setFix(fixes, from, to, text, original, added, words, thaiCut));
		if (remember) learn(from, to, text, editing.before);
		setEditing(null);
	}

	// Put `replacement` on every run of words in `matches` (keeping a comma or full stop after it).
	// Fix all and the dictionary too never repeat the word next to a match (withNeighbours).
	// skip: a stretch (after widening) not to touch. Returns the fixes, how many matches were fixed, and those not widened.
	function fixMatches(current: Fix[], matches: ReturnType<typeof findMatches>, replacement: string, skip?: (span: { from: number; to: number }) => boolean) {
		let next = current;
		let applied = 0;
		const plain: typeof matches = [];
		for (const m of matches) {
			const text = m.keep ? m.keep.join(replacement.trim()) : replacement.trim() && m.trail && !TRAIL.test(replacement.trim()) ? replacement.trim() + m.trail : replacement;
			const span = withNeighbours(wordItems, m.from, m.to, text, drawnText(m.from, m.to), isGone);
			if (skip?.(span)) continue;
			next = setFix(next, span.from, span.to, text, originalText(span.from, span.to), [], words, thaiCut);
			if (norm(text) !== norm(originalText(span.from, span.to))) applied++; // widened onto words that already read so: nothing changed
			if (span.from === m.from && span.to === m.to) plain.push(m);
		}
		return { next, applied, plain };
	}

	// Everywhere the script reads `query`.
	function replaceAll(query: string, replacement: string, inside = false) {
		const { next, plain } = fixMatches(fixes, findMatches(wordItems, query, inside), replacement);
		onFixesChange(next);
		// Only what was replaced as found is learned: "ใช่" → "ไม่ใช่" next to "ไม่" took that word in, and must not
		// teach the dictionary to put "ไม่" before every "ใช่" (Codex review 13 Nov).
		withDictionary(query + replacement, (cut) => {
			const learned = new Map(plain.flatMap((m) => lessonOf(m.from, m.to, m.keep ? m.keep.join(replacement.trim()) : replacement, cut).pairs).map((p) => [p.heard, p.fixed]));
			for (const [heard, fixed] of learned) onLearn?.(heard, fixed);
		});
	}

	// Personal dictionary, once per video: fix every word it knows that isn't fixed by hand already.
	const appliedRef = useRef(false);
	useEffect(() => {
		if (!dictionary || appliedRef.current) return;
		appliedRef.current = true;
		const handFixed = (m: { from: number; to: number }) => fixes.some((f) => f.to >= m.from && f.from <= m.to);
		let next = fixes;
		let count = 0;
		for (const entry of dictionary) {
			const matches = findMatches(wordItems, entry.heard).filter((m) => !handFixed(m) && norm(originalText(m.from, m.to)) === entry.heard);
			// Widened over a word fixed by hand (withNeighbours): left alone, the hand fix wins (Codex review 13 Nov).
			const done = fixMatches(next, matches, entry.fixed, handFixed);
			next = done.next;
			count += done.applied;
		}
		if (count) onFixesChange(next);
		onDictionaryApplied?.(count, fixes);
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [dictionary]);

	const editTooLong = Boolean(editing && editing.text.trim().length > MAX_FIX_LENGTH);
	// What this fix would teach My words, worked out as it is typed (the same widening as saveEdit).
	const editSpan = editing ? withNeighbours(wordItems, editing.from, editing.to, editing.text, editing.before, isGone) : null;
	const editLesson = editing && editSpan && editing.text.trim() ? lessonOf(editSpan.from, editSpan.to, editing.text) : null;
	const editTeaches = Boolean(onLearn && editLesson?.kind === "spelling" && editLesson.pairs.length);
	const editingFixed = editing && fixes.some((f) => f.to >= editing.from && f.from <= editing.to);
	const sameElsewhere = editing ? findMatches(wordItems, editing.before).filter((m) => m.from !== editing.from).length : 0;
	const findCount = finding ? findMatches(wordItems, finding.find, true).reduce((sum, m) => sum + (m.keep ? m.keep.length - 1 : 1), 0) : 0;

	// Delete / Backspace removes the highlighted words, like in a text editor.
	useEffect(() => {
		if (!selected.length || editing) return;
		const onKey = (e: KeyboardEvent) => {
			if (e.key !== "Delete" && e.key !== "Backspace") return;
			if (e.target instanceof HTMLInputElement) return;
			e.preventDefault();
			apply(true);
		};
		document.addEventListener("keydown", onKey);
		return () => document.removeEventListener("keydown", onKey);
	}, [selected, apply, editing]);

	const togglePlay = useCallback(() => {
		if (mode === "preview") {
			if (playing) playerRef.current?.pause();
			else playerRef.current?.play();
		} else {
			const video = videoRef.current;
			if (video?.paused) void video.play();
			else video?.pause();
		}
	}, [mode, playing]);

	// Space plays and pauses, like every video editor (not while typing, or on a focused button).
	useEffect(() => {
		const onKey = (e: KeyboardEvent) => {
			if (e.key !== " " || e.ctrlKey || e.metaKey || e.altKey) return;
			if ((e.target as HTMLElement | null)?.closest("input, textarea, select, button, a, [contenteditable='true']")) return;
			e.preventDefault();
			togglePlay();
		};
		document.addEventListener("keydown", onKey);
		return () => document.removeEventListener("keydown", onKey);
	}, [togglePlay]);

	// Repeated takes (lib/takes.ts): every try of a sentence, the last one kept unless the user picks
	// another on the timeline. Takes not kept are deleted words.
	const groups = useMemo(() => groupTakes(words, findRepeatedTakes(words)), [words]);
	const takeRange = (t: { from: number; to: number }) => Array.from({ length: t.to - t.from + 1 }, (_, k) => t.from + k);
	const retakeWords = useMemo(
		() => new Set(groups.flatMap((g) => g.takes.filter((t) => !gone.has(t.from) && !gone.has(t.to)).flatMap(takeRange))),
		[groups, gone],
	);
	const pickTake = (group: TakeGroup, pick: number) => {
		const next = new Set(deleted);
		group.takes.forEach((t, k) => takeRange(t).forEach((i) => (k === pick ? next.delete(i) : next.add(i))));
		onChange([...next].sort((a, b) => a - b));
	};

	// Cut or keep a stretch of the source picked on the timeline. Words said mostly inside it are
	// deleted (or put back), so the script shows the change too; the stretch itself is cut by hand
	// (or kept, which also brings back silence the pace would cut).
	const wordsInside = (a: number, b: number) =>
		words.flatMap((w, i) => ((w.start + w.end) / 2 >= a && (w.start + w.end) / 2 <= b ? [i] : []));
	const cutRange = (a: number, b: number) => {
		const next = new Set(deleted);
		wordsInside(a, b).forEach((i) => next.add(i));
		const span = { start: a, end: b };
		onTimelineChange({ deleted: [...next].sort((x, y) => x - y), manual: mergeSpans([...manual, span]), keep: subtractSpans(keep, [span]) });
	};
	const keepRange = (a: number, b: number) => {
		const next = new Set(deleted);
		wordsInside(a, b).forEach((i) => next.delete(i));
		const span = { start: a, end: b };
		onTimelineChange({ deleted: [...next].sort((x, y) => x - y), manual: subtractSpans(manual, [span]), keep: mergeSpans([...keep, span]) });
	};

	// Back to the automatic cuts in a stretch: the hand cuts and keeps there are forgotten.
	const autoRange = (a: number, b: number) => {
		const span = { start: a, end: b };
		onTimelineChange({ deleted, manual: subtractSpans(manual, [span]), keep: subtractSpans(keep, [span]) });
	};
	const handSpans = useMemo(() => mergeSpans([...manual, ...keep]), [manual, keep]);

	// The Zoom box's This part tab: how the stretch picked on the timeline zooms (the same choices as the bar over the
	// timeline, Timeline.tsx). Nothing picked: how to pick one.
	function zoomPartBox() {
		const pick = timelinePick;
		const kept = pick && segments.some((s) => Math.min(pick.end * FPS, s.trim + s.frames) - Math.max(pick.start * FPS, s.trim) > 1);
		if (!pick || !kept)
			return (
				<ToolGroup tone={1} title="This part">
					<p className="text-xs text-foreground/70">
						{pick ? "That part is cut from the video. Pick a part that stays." : "Pick a part: click a zoom part on the timeline, or drag across the timeline (or double-click a sentence). Then choose how it zooms here."}
					</p>
				</ToolGroup>
			);
		const own = (spans: { start: number; end: number }[]) => spans.some((n) => n.start <= pick.start + 0.001 && n.end >= pick.end - 0.001);
		const now: PartZoom | "off" | null = own(noZoom) ? "off" : (PART_ZOOMS.find((z) => own(zoomParts.filter((n) => n.zoom === z))) ?? null);
		// Its own Zoom amount (coach 20 Nov), else the whole video's; kept when its kind changes.
		const here = zoomParts.find((n) => n.start <= pick.start + 0.001 && n.end >= pick.end - 0.001);
		const amount = here?.amount;
		const whole = here?.whole; // Entire part, kept like the amount
		const shown = amount ?? subtitle.zoomAmount;
		return (
			<ToolGroup tone={1} title="This part">
				<span className="text-xs text-foreground/70">
					<span className="font-medium text-foreground tabular-nums">{rangeText(toOutSeconds(pick.start, segments), toOutSeconds(pick.end, segments), ruler)}</span>
					{now === null && " (zooms like the whole video now)"}
				</span>
				<div className="flex flex-wrap gap-1" role="radiogroup" aria-label="How this part zooms">
					{([...PART_ZOOMS, "off"] as const).map((z) => (
						<button
							key={z}
							role="radio"
							aria-checked={now === z}
							onClick={() => zoomRange(pick.start, pick.end, z, z === "off" ? undefined : amount, whole)}
							className={`rounded-md border px-2.5 py-0.5 text-sm ${now === z ? PICKED : "border-foreground/20 hover:bg-foreground/5"}`}
						>
							{z === "off" ? "No zoom" : ZOOM_NAMES[z]}
						</button>
					))}
				</div>
				{now !== null && now !== "off" && (
					<label className="flex items-center gap-2 text-xs text-foreground/70">
						<span className="w-24 shrink-0">Zoom amount</span>
						<input
							type="range"
							min={PART_AMOUNT.min}
							max={PART_AMOUNT.max}
							step={0.01}
							value={shown}
							onChange={(e) => zoomRange(pick.start, pick.end, now, Number(e.target.value), whole)}
							className="flex-1 accent-blue-600"
						/>
						<span className="w-8 text-right tabular-nums">{Math.round((shown - 1) * 100)}%</span>
					</label>
				)}
				{(now === "in" || now === "out") && (
					<label className="flex items-center gap-2 text-xs text-foreground/70" title="Ticked: moves evenly from the start of this part to its end. Not ticked: gets there quickly, then holds.">
						<input type="checkbox" checked={Boolean(whole)} onChange={(e) => zoomRange(pick.start, pick.end, now, amount, e.target.checked)} className="accent-blue-600" />
						Entire part
					</label>
				)}
			</ToolGroup>
		);
	}

	// Turn Auto zoom on or off for a stretch of the source.
	// Give a stretch of the source its own zoom: a kind, "off" (no zoom), or null (back to the whole video's zoom).
	// amount: its own Zoom amount (the Zoom box's This part), left out: the whole video's. whole: Entire part.
	const zoomRange = (a: number, b: number, zoom: PartZoom | "off" | null, amount?: number, whole?: boolean) => {
		const span = { start: a, end: b };
		onZoomChange({
			noZoom: zoom === "off" ? mergeSpans([...noZoom, span]) : subtractSpans(noZoom, [span]),
			zoomParts: setZoomPart(zoomParts, span, zoom === "off" ? null : zoom, amount, whole),
		});
	};

	// First time the video is opened: say what was found and what cutting it would leave. Never cut by
	// itself: a list ("the days with sad news, the days with bad news") looks the same as a retry, and
	// cutting one turned "not what is prettiest, but what changes" into "not what changes".
	const takesRef = useRef(false);
	useEffect(() => {
		if (takesApplied !== false || takesRef.current) return;
		takesRef.current = true;
		const next = new Set(deleted);
		let count = 0;
		for (const g of groups) {
			for (const t of g.takes.slice(0, -1)) {
				if (takeRange(t).some((i) => next.has(i))) continue;
				takeRange(t).forEach((i) => next.add(i));
				count++;
			}
		}
		onTakesApplied?.(count, [...next].sort((a, b) => a - b));
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [takesApplied]);

	const anyKept = selected.some((i) => !gone.has(i));
	const anyGone = selected.some((i) => gone.has(i));

	// Original: follow the video every frame (timeupdate alone is too jumpy for word highlights).
	useEffect(() => {
		if (mode !== "original" || !playing) return;
		let frame = 0;
		const tick = () => {
			const video = videoRef.current;
			if (video) {
				timeRef.current = video.currentTime;
				setCurrent(wordAt(words, video.currentTime));
			}
			frame = requestAnimationFrame(tick);
		};
		frame = requestAnimationFrame(tick);
		return () => cancelAnimationFrame(frame);
	}, [mode, playing, words]);

	// Preview: the player reports where it is in the source every frame.
	const onPreviewTime = useCallback(
		(t: number) => {
			timeRef.current = t;
			setCurrent(wordAt(words, t));
		},
		[words],
	);

	// After switching, start the other player where the last one was.
	useEffect(() => {
		setPlaying(false);
		if (mode === "preview") playerRef.current?.seek(timeRef.current);
		else if (videoRef.current) videoRef.current.currentTime = timeRef.current;
	}, [mode, playerKey]); // playerKey: a finished cutout swaps the player, the video stays where it was

	// Keep the highlighted word visible inside the transcript box (without scrolling the whole page).
	useEffect(() => {
		if (!playing || current < 0) return;
		const box = boxRef.current;
		const word = items.find((it) => it.kind === "word" && it.index <= current && current <= it.last);
		const el = word?.kind === "word" ? box?.querySelector<HTMLElement>(`[data-word="${word.index}"]`) : null;
		if (!box || !el) return;
		const top = el.offsetTop; // the box is position:relative, so this is measured from its top
		if (top < box.scrollTop || top > box.scrollTop + box.clientHeight - 40) box.scrollTo({ top: top - box.clientHeight / 3, behavior: "smooth" });
	}, [current, playing, items]);

	// Jump to a moment of the source. Silences and deleted words only exist in the Original,
	// so clicking those switches over; everything else plays in the Preview.
	function seek(seconds: number, original = false) {
		// A click that ends a drag-to-select should select, not jump.
		if (!window.getSelection()?.isCollapsed) return;
		timeRef.current = seconds;
		setCurrent(wordAt(words, seconds));
		if (original && mode === "preview") {
			setMode("original");
			requestAnimationFrame(() => void videoRef.current?.play());
			return;
		}
		if (mode === "preview") {
			playerRef.current?.seek(seconds);
			playerRef.current?.play();
			return;
		}
		const video = videoRef.current;
		if (!video) return;
		video.currentTime = seconds;
		void video.play();
	}

	// A fixed word can stand for several: it is marked if any of them is.
	const markedWord = (item: WordItem) => {
		const marked = suggested ?? retakeWords;
		for (let i = item.index; i <= item.last; i++) if (marked.has(i)) return true;
		return false;
	};

	// The list of suggested cuts asks to hear one.
	useEffect(() => {
		if (!listen) return;
		const later = setTimeout(() => seek(listen.seconds, listen.original), 0);
		return () => clearTimeout(later);
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [listen]);

	// The timeline moves the playhead without starting or stopping playback.
	function jump(seconds: number) {
		timeRef.current = seconds;
		setCurrent(wordAt(words, seconds));
		if (mode === "preview") playerRef.current?.seek(seconds);
		else if (videoRef.current) videoRef.current.currentTime = seconds;
	}

	// What clicking a word does, behind a ref so word spans never re-render just for new handlers.
	const wordActions = useRef<WordActions>({ click: () => {}, edit: () => {} });
	wordActions.current = {
		click: (index) => seek(words[index].start, gone.has(index)),
		edit: (from, to) => startEdit(from, to),
	};

	// Brand Kits (api/brand, coach 13 Nov: one per channel). The panel shows the one this video uses, and can only save
	// into that one, or into a new one: picking a kit in one place and saving into another made one channel's kit take
	// another's look (coach, 13 Nov). Another kit is changed on the Brand Kit page. Which kit a video uses is kept on
	// this computer; else the one picked when uploading, else the starred one.
	type Kit = { id: string; name: string; style: SubtitleStyle };
	const [kits, setKits] = useState<Kit[] | null>(null);
	const [inUse, setInUse] = useState<string | null>(null);
	const [brandSaved, setBrandSaved] = useState<"saving" | "saved" | "failed" | null>(null);
	const [savedNew, setSavedNew] = useState(false); // which button the "Saved" goes after
	const kitMemory = videoKey ? `komoray-kit-in-use:${videoKey}` : null;
	const remember = (id: string) => {
		setInUse(id);
		try {
			if (kitMemory) localStorage.setItem(kitMemory, id);
		} catch {}
	};
	const kitsAsked = useRef(false);
	useEffect(() => {
		if (panel !== "brand" || kitsAsked.current) return;
		kitsAsked.current = true;
		fetch("/api/brand")
			.then((res) => (res.ok ? (res.json() as Promise<{ kits?: Kit[]; defaultId?: string | null }>) : null))
			.catch(() => null)
			.then((data) => {
				const list = data?.kits ?? [];
				let kept: string | null = null;
				try {
					kept = kitMemory ? localStorage.getItem(kitMemory) : null;
				} catch {}
				setKits(list);
				// Every kit's logo fetched now, so picking a kit shows its logo at once (coach, 17 Nov; PlayerFrame LogoPicture).
				for (const kit of list) if (kit.style.logoImage) new Image().src = logoPictureUrl(kit.style.logoImage);
				setInUse([kept, startKit, data?.defaultId].find((id) => id && list.some((k) => k.id === id)) ?? null);
			});
	}, [panel, kitMemory, startKit]);
	// A kit's look as it goes on this video: an English-only font has no Thai letters, so a Thai video uses Kanit
	// instead, as when a video first opens (edit page; Codex review 13 Nov).
	// Its zoom stays this video's own (withVideoZoom, coach 21 Nov), so a kit never changes the zoom, nor counts it as a change.
	const onThisVideo = (kit: Kit) => ({ ...withVideoZoom(kit.style, subtitle), font: thaiClip && !fontMetrics(kit.style).thai ? DEFAULT_STYLE.font : kit.style.font });
	// Same look, whatever order the settings are in; where subtitles were split or moved belongs to the video.
	const lookKey = (style: SubtitleStyle) => {
		const sorted = (v: unknown): unknown => (v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted((v as Record<string, unknown>)[k])])) : v);
		const look: Record<string, unknown> = { ...style };
		delete look.splits;
		delete look.spots;
		return JSON.stringify(sorted(look));
	};
	const kitInUse = kits?.find((k) => k.id === inUse) ?? null;
	const kitChanged = Boolean(kitInUse && lookKey(subtitle) !== lookKey(onThisVideo(kitInUse)));
	function applyKit(id: string) {
		const kit = kits?.find((k) => k.id === id);
		if (!kit) return;
		if (kitChanged && !window.confirm(`Put "${kit.name}" on this video? The changes you made to "${kitInUse?.name}" here go.`)) return;
		onSubtitleChange({ ...onThisVideo(kit), splits: subtitle.splits, spots: subtitle.spots });
		remember(id);
	}
	async function saveBrand(fresh: boolean) {
		if (!fresh && !kitInUse) return;
		const name = fresh ? window.prompt("Name the new Brand Kit (a channel name, say):", `Brand Kit ${(kits?.length ?? 0) + 1}`) : null;
		if (fresh && name === null) return;
		setSavedNew(fresh);
		setBrandSaved("saving");
		const res = await fetch("/api/brand", {
			method: "PUT",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ style: subtitle, ...(fresh ? { name } : { kitId: kitInUse!.id }) }),
		}).catch(() => null);
		const data = res?.ok ? ((await res.json()) as { kits?: Kit[] }) : null;
		setBrandSaved(data ? "saved" : "failed");
		if (res?.status === 404) {
			window.alert("That Brand Kit was deleted. Use Create New Brand Kit instead.");
			kitsAsked.current = false; // read the kits again next time the panel opens
			setKits((list) => list?.filter((k) => k.id !== kitInUse?.id) ?? null);
			setInUse(null);
		}
		if (data?.kits) {
			setKits(data.kits);
			if (fresh) remember(data.kits[data.kits.length - 1].id);
		}
	}
	useEffect(() => setBrandSaved((s) => (s === "saved" ? null : s)), [subtitle]);

	// The subtitles' height while one thing shows, for the Layout, Frame Me, Cutout and Banners boxes (SubtitlesCard).
	// None to move while subtitles are off. Kept on the thing itself; a height set before 2 Dec (a spot over exactly its
	// stretch) is still shown, and goes when "Same as the rest" is pressed.
	const spotOf = (item: { start: number; end: number }) => {
		const [a, b] = [toSourceSeconds(item.start, segments), toSourceSeconds(item.end, segments)];
		return subtitle.spots?.find((s) => Math.abs(s.start - a) < 0.05 && Math.abs(s.end - b) < 0.05);
	};
	const setSubAt = (id: string, subAt: number | undefined) => {
		const set = <T extends { id: string; subAt?: number }>(list: T[]) => list.map((x) => (x.id === id ? { ...x, subAt } : x));
		if (banners.some((x) => x.id === id)) onBannersChange(set(banners));
		else if (frames.some((x) => x.id === id)) onFramesChange(set(frames));
		else if (layouts.some((x) => x.id === id)) onLayoutsChange(set(layouts));
		else onCutoutChange({ texts: set(cutoutLayers.texts), inserts: set(cutoutLayers.inserts) });
	};
	useEffect(() => {
		moveItemSubtitles.current = setSubAt;
	});
	const subtitlesHere: SubtitlesHere | undefined = subtitle.subtitles
		? {
				at: (item) => item.subAt ?? stretchPlace(subtitle.spots, item.start, segments),
				normal: subtitle.position,
				set: (item, position) => {
					if (position === null) {
						const old = spotOf(item);
						if (old) onSubtitleChange({ ...subtitle, spots: subtitle.spots!.filter((s) => s !== old) });
					}
					setSubAt(item.id, position ?? undefined);
				},
			}
		: undefined;

	// Drag the bar between the script and the video to give either one more room.
	const [previewWidth, setPreviewWidth] = useState(PREVIEW_WIDTH.start);
	useEffect(() => {
		try {
			const saved = Number(localStorage.getItem(PREVIEW_PREF));
			if (saved) setPreviewWidth(saved);
		} catch {
			// no browser storage here: start at the usual width
		}
	}, []);
	function resizePreview(width: number) {
		const next = Math.round(Math.min(window.innerWidth * PREVIEW_WIDTH.screen, Math.max(PREVIEW_WIDTH.min, width)));
		setPreviewWidth(next);
		try {
			localStorage.setItem(PREVIEW_PREF, String(next));
		} catch {
			// not remembered this time
		}
	}
	function startResize(e: ReactPointerEvent<HTMLElement>) {
		e.preventDefault();
		const from = { x: e.clientX, width: previewWidth };
		const move = (ev: PointerEvent) => resizePreview(from.width + from.x - ev.clientX);
		const stop = () => {
			window.removeEventListener("pointermove", move);
			window.removeEventListener("pointerup", stop);
			window.removeEventListener("pointercancel", stop);
		};
		window.addEventListener("pointermove", move);
		window.addEventListener("pointerup", stop);
		window.addEventListener("pointercancel", stop);
	}

	// A tool's button, in the side menu or in the header: opens its box on its main view, or closes it.
	const togglePanel = (id: Panel) => {
		if (id === "cutout") markCutoutSeen();
		if (id === "import") setImportNews(false);
		startFresh();
		if (id === "zoom") {
			setZoomTab("part");
			setZoomDraft(null);
		}
		// From the Original a box was out of sight: the press brings it back rather than closing it.
		setPanel(panel === id && mode === "preview" ? null : id);
		setMode("preview");
	};

	// The settings box closes with a click anywhere outside it (coach, 6 Nov: the X was too small to aim for),
	// or Esc. Not on the video or the timeline: settings are changed while watching the video, and the zoom
	// strip and banners on the timeline belong to the open box.
	const panelRef = useRef<HTMLDivElement>(null);
	const tabsRef = useRef<HTMLDivElement>(null);
	const playerAreaRef = useRef<HTMLDivElement>(null);
	const timelineRef = useRef<HTMLDivElement>(null);
	useEffect(() => {
		if (!panel) return;
		const onDown = (e: PointerEvent) => {
			const target = e.target as Node | null;
			if (!target || !document.contains(target)) return; // something that went away as it was clicked
			if ([panelRef, tabsRef, playerAreaRef, timelineRef].some((r) => r.current?.contains(target))) return;
			// A question it asks (ConfirmDelete) sits on the page itself, outside the box: answering it keeps the box open.
			if (target instanceof Element && target.closest("[data-confirm], [data-panel-opener]")) return;
			setPanel(null);
		};
		const onKey = (e: KeyboardEvent) => {
			if (e.key !== "Escape" || (e.target as HTMLElement | null)?.closest("input, textarea, select")) return;
			setPanel(null);
		};
		document.addEventListener("pointerdown", onDown);
		document.addEventListener("keydown", onKey);
		return () => {
			document.removeEventListener("pointerdown", onDown);
			document.removeEventListener("keydown", onKey);
		};
	}, [panel]);

	// How tall the script box is once the line above the timeline is dragged (remembered in this browser).
	// Only drawn in the browser (the page waits for the video's data), so the saved height can be read at once.
	const [scriptHeight, setScriptHeight] = useState<number | null>(() => {
		try {
			const saved = Number(localStorage.getItem(SCRIPT_HEIGHT));
			return saved > 0 ? Math.min(window.innerHeight - 140, saved) : null;
		} catch {
			return null; // no storage: as tall as the screen allows
		}
	});
	const resizeScript = (h: number | null) => {
		const next = h === null ? null : Math.round(Math.min(window.innerHeight - 140, Math.max(120, h)));
		setScriptHeight(next);
		try {
			if (next === null) localStorage.removeItem(SCRIPT_HEIGHT);
			else localStorage.setItem(SCRIPT_HEIGHT, String(next));
		} catch {
			// not remembered, that's fine
		}
	};
	function startScriptResize(e: ReactPointerEvent<HTMLElement>) {
		e.preventDefault();
		const box = boxRef.current;
		if (!box) return;
		const from = { y: e.clientY, height: box.getBoundingClientRect().height };
		const move = (ev: PointerEvent) => resizeScript(from.height + ev.clientY - from.y);
		const stop = () => {
			window.removeEventListener("pointermove", move);
			window.removeEventListener("pointerup", stop);
			window.removeEventListener("pointercancel", stop);
		};
		window.addEventListener("pointermove", move);
		window.addEventListener("pointerup", stop);
		window.addEventListener("pointercancel", stop);
	}

	// How tall the settings box is once dragged by its corner, while this video is open; null: as tall as it needs, up to a limit.
	const [panelHeight, setPanelHeight] = useState<number | null>(null);
	const resizePanel = (height: number | null) => setPanelHeight(height === null ? null : Math.round(Math.min(window.innerHeight - 32, Math.max(160, height))));
	function startPanelResize(e: ReactPointerEvent<HTMLElement>) {
		e.preventDefault();
		const box = panelRef.current;
		if (!box) return;
		const from = { y: e.clientY, height: box.getBoundingClientRect().height };
		const move = (ev: PointerEvent) => resizePanel(from.height + ev.clientY - from.y);
		const stop = () => {
			window.removeEventListener("pointermove", move);
			window.removeEventListener("pointerup", stop);
			window.removeEventListener("pointercancel", stop);
		};
		window.addEventListener("pointermove", move);
		window.addEventListener("pointerup", stop);
		window.addEventListener("pointercancel", stop);
	}
	// The box ends above the timeline, never over it (coach, 17 Nov: it covered the strips, so they could not be
	// grabbed while changing them). Measured again when the page scrolls, the window or the timeline changes size.
	// Once dragged taller by its corner it may go over the timeline (coach 19 Nov: some boxes need more room); a
	// double-click on the corner brings it back above the timeline.
	// Where the box was dragged to by its title (coach 22 Nov: with many settings it sat over the timeline), as how far from its
// own place, px. On big screens only; the title's double-click brings it back. Kept while the video is open.
const [panelMove, setPanelMove] = useState({ x: 0, y: 0 });
// Folded to its title only (coach 23 Nov): the settings stay, the box is just its name bar, and it can still be dragged.
	const [folded, setFolded] = useState(false);
// Dragging the box from anywhere on it that is not a control (coach 23 Nov: "grab it anywhere"). The box moves by setting
// its own CSS variables while the pointer moves, not by re-rendering the whole page (that made it stiff); the place is saved
// when the pointer lets go. The room above the timeline is measured from the box's own place, so it doesn't change with a move.
const panelMoveNow = useRef({ x: 0, y: 0 });
useEffect(() => {
	panelMoveNow.current = panelMove;
}, [panelMove]);
const DRAG_SKIP = "button, input, textarea, select, label, a, [role=slider], [contenteditable], [role=tab], [role=radio], [role=separator]"; // separator: the corner that makes the box taller
function startPanelMove(e: ReactPointerEvent<HTMLElement>) {
if (!window.matchMedia("(min-width: 1024px)").matches || e.button !== 0) return;
if ((e.target as HTMLElement).closest(DRAG_SKIP)) return;
const box = panelRef.current;
if (!box) return;
e.preventDefault();
const at = box.getBoundingClientRect();
// The box keeps its size while it is dragged (coach 23 Nov: it grew and shrank under the pointer): frozen here, released when the pointer lets go.
box.style.width = `${at.width}px`;
box.style.height = `${at.height}px`;
box.style.maxHeight = "none";
const from = { x: e.clientX, y: e.clientY, move: { ...panelMoveNow.current } };
let last = { ...from.move };
// Never out of reach: a strip of its title stays on the screen.
const place = (ev: PointerEvent) => {
const x = Math.round(from.move.x + Math.min(window.innerWidth - 80 - at.left, Math.max(60 - at.right, ev.clientX - from.x)));
const y = Math.round(from.move.y + Math.min(window.innerHeight - 40 - at.top, Math.max(-at.top, ev.clientY - from.y)));
last = { x, y };
box.style.setProperty("--move-x", `${x}px`);
box.style.setProperty("--move-y", `${y}px`);
};
let frame = 0;
const move = (ev: PointerEvent) => {
cancelAnimationFrame(frame);
frame = requestAnimationFrame(() => place(ev));
};
const stop = () => {
cancelAnimationFrame(frame);
box.style.width = "";
box.style.height = "";
box.style.maxHeight = "";
window.removeEventListener("pointermove", move);
window.removeEventListener("pointerup", stop);
window.removeEventListener("pointercancel", stop);
setPanelMove(last);
};
window.addEventListener("pointermove", move);
window.addEventListener("pointerup", stop);
window.addEventListener("pointercancel", stop);
}
	// How many rows of strips the timeline may show: as many as leave the script its room (coach 2 Dec: with every new
	// row the script shrank to a few lines). SCRIPT_ROOM, or the height the script was dragged to.
	const [rowsMost, setRowsMost] = useState(5);
	useEffect(() => {
		const measure = () => setRowsMost(Math.max(1, Math.floor((window.innerHeight - (scriptHeight ?? SCRIPT_ROOM) - AROUND_ROOM) / 28)));
		measure();
		window.addEventListener("resize", measure);
		return () => window.removeEventListener("resize", measure);
	}, [scriptHeight]);
	const [panelRoom, setPanelRoom] = useState<number | null>(null);
useEffect(() => {
if (!panel) return;
		const measure = () => {
			const box = panelRef.current;
			const line = timelineRef.current;
			if (!box || !line) return;
			// The box's place without its drag: the room doesn't change when it is moved (that made it jump in size).
			setPanelRoom(Math.max(160, Math.round(line.getBoundingClientRect().top - (box.getBoundingClientRect().top - panelMoveNow.current.y) - 12)));
		};
		measure();
		const watch = new ResizeObserver(measure);
		if (timelineRef.current) watch.observe(timelineRef.current);
		// (No scroll listener: scrolling the page moved the sticky timeline and made the box grow and shrink.)
		window.addEventListener("resize", measure);
		return () => {
			watch.disconnect();
			window.removeEventListener("resize", measure);
};
}, [panel]);

	return (
		<div className="flex flex-col gap-4">
			{panelSlot &&
				createPortal(
					TOP_PANELS.map((id) => {
						const p = PANELS.find((x) => x.id === id)!;
						const on = panel === id && mode === "preview";
						return (
							<button
								key={id}
								data-panel-opener
								aria-pressed={on}
								onClick={() => togglePanel(id)}
								title={id === "import" ? "Put a picture or clip from My files on this video, or upload one" : "Give this video the look of one of your Brand Kits: subtitles, channel name and logo"}
								className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-sm ${on ? "border-blue-600 bg-blue-600/15 font-medium" : "border-foreground/20 hover:bg-foreground/5"}`}
							>
								<span className="relative">
									<p.icon className="h-3.5 w-3.5" aria-hidden />
									{id === "import" && importBusy > 0 && <span title="Uploading" className="absolute -top-1 -right-1 h-2 w-2 animate-pulse rounded-full bg-blue-500" />}
									{id === "import" && importBusy === 0 && importNews && <span title="Your files are in" className="absolute -top-1.5 -right-1.5 h-3 w-3 animate-pulse rounded-full bg-green-500 ring-2 ring-background" />}
								</span>
								{p.name}
							</button>
						);
					}),
					panelSlot,
				)}
			{viewSlot &&
				createPortal(
					<>
						<button
							onClick={() => setMode(mode === "preview" ? "original" : "preview")}
							aria-pressed={mode === "original"}
							title={mode === "preview" ? "See the original video, before any cuts" : "Back to the edited video: nothing was lost"}
							className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-sm ${mode === "original" ? "border-blue-600 bg-blue-600 font-medium text-white" : "border-foreground/20 hover:bg-foreground/5"}`}
						>
							{/* In the Original, the same button says how to get back, so it doesn't look like the edits are gone (coach, 6 Nov). */}
							{mode === "original" ? <Undo2 className="h-3.5 w-3.5" aria-hidden /> : <Film className="h-3.5 w-3.5" aria-hidden />}
							{mode === "original" ? "Back to editing" : "Original"}
						</button>
						<span aria-hidden className="hidden h-6 w-px bg-foreground/20 sm:block" />
					</>,
					viewSlot,
				)}
			<div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_12px_var(--preview-w)] lg:items-start lg:gap-x-1" style={{ "--preview-w": `${previewWidth}px` } as CSSProperties}>
				{/* Right on big screens (sticky while the script scrolls), on top on phones. */}
				<div
					className="flex flex-col gap-3 [--player-h:42vh] lg:sticky lg:top-4 lg:z-30 lg:order-3 lg:[--player-h:max(15rem,calc(100vh-14rem))]"
				>
					<div className="flex flex-col gap-2 lg:flex-row lg:items-start">
					<div ref={playerAreaRef} className="relative min-w-0 flex-1">
					{/* Over the video, where people look when their text is still in front. */}
					{mode === "preview" && cutoutWait && (
						<div className="pointer-events-none absolute inset-x-0 top-2 z-20 flex justify-center px-2">
							<span className="rounded-full bg-black/75 px-3 py-1 text-xs text-white tabular-nums">Cutting you out · {cutoutWait}</span>
						</div>
					)}
					{mode === "preview" && deciding ? (
						<div
							className="mx-auto w-full rounded-lg bg-black"
							style={{ aspectRatio: `${outputSize(subtitle).width} / ${outputSize(subtitle).height}`, maxWidth: `calc(var(--player-h, 70vh) * ${outputSize(subtitle).width} / ${outputSize(subtitle).height})` }}
						/>
					) : mode === "preview" && useStudio && studio ? (
						<StudioPlayer
							key={playerKey}
							ref={playerRef}
							media={stackedPreview ? { ...studio, videoUrl: stackedPreview, stacked: true } : studio}
							cutout={{ layers: cutoutLayers, files: cutoutFiles, onInsert: (id, patch) => onCutoutChange({ ...cutoutLayers, inserts: cutoutLayers.inserts.map((i) => (i.id === id ? { ...i, ...patch } : i)) }), onText: (id, patch) => onCutoutChange({ ...cutoutLayers, texts: cutoutLayers.texts.map((t) => (t.id === id ? { ...t, ...patch } : t)) }) }}
							segments={segments}
							lines={lines}
							subtitle={subtitle}
							onSubtitleChange={onSubtitleChange}
							onTime={onPreviewTime}
							onPlayingChange={setPlaying}
							banners={banners}
							onBannersChange={onBannersChange}
							graphics={drawnGraphics}
							onGraphicsChange={onGraphicsChange}
							frames={frames}
							onFrameChange={panel === "frame" ? changeFrame : undefined}
							layouts={layouts}
							onLayoutChange={panel === "layout" ? changeLayout : undefined}
							onLayoutDrop={(drop, id) => void dropOnLayout(drop, id)}
							faces={faces}
							noZoom={noZoom}
							zoomParts={zoomParts}
							speed={speed}
							onSpeedChange={setSpeed}
							onFail={(error) => {
								reportError("studio player", error.message);
								setStudioFailed(true);
							}}
						/>
					) : mode === "preview" ? (
						<PreviewPlayer
							key={videoUrl} // start fresh when the preview copy replaces the original
							ref={playerRef}
							src={videoUrl}
							segments={segments}
							lines={lines}
							subtitle={subtitle}
							onSubtitleChange={onSubtitleChange}
							onTime={onPreviewTime}
							onPlayingChange={setPlaying}
							banners={banners}
							onBannersChange={onBannersChange}
							graphics={drawnGraphics}
							onGraphicsChange={onGraphicsChange}
							frames={frames}
							onFrameChange={panel === "frame" ? changeFrame : undefined}
							layouts={layouts}
							onLayoutChange={panel === "layout" ? changeLayout : undefined}
							onLayoutDrop={(drop, id) => void dropOnLayout(drop, id)}
							noZoom={noZoom}
							zoomParts={zoomParts}
						/>
					) : (
						<>
						<div className="mb-2 flex items-center justify-between gap-2 rounded-lg bg-blue-600/10 px-3 py-1.5 text-xs">
							<span>The original video, before any cuts. Your edits are safe.</span>
							<button onClick={() => setMode("preview")} className="shrink-0 rounded-md bg-blue-600 px-2 py-1 font-medium text-white hover:bg-blue-700">
								Back to editing
							</button>
						</div>
						<video
							ref={videoRef}
							src={videoUrl}
							controls
							playsInline
							preload="metadata"
							onPlay={() => setPlaying(true)}
							onPause={() => setPlaying(false)}
							onEnded={() => setPlaying(false)}
							onSeeked={(e) => {
								timeRef.current = e.currentTarget.currentTime;
								setCurrent(wordAt(words, e.currentTarget.currentTime));
							}}
							className="max-h-[65vh] w-full rounded-lg bg-black"
						/>
						</>
					)}
					</div>
					{/* Beside the video on big screens, so the tools never take height from it. */}
					<div ref={tabsRef} className="g-rail flex shrink-0 flex-wrap justify-center gap-1 lg:flex-col" role="tablist" aria-label="Settings">
						{mode === "preview" &&
							PANELS.filter((p) => !TOP_PANELS.includes(p.id) && (p.id !== "cutout" || cutout.on)).map((p) => {
								const toolButton = (p: (typeof PANELS)[number]) => (
									<button
										key={p.id}
										role="tab"
										aria-selected={panel === p.id}
										title={p.name}
										onClick={() => togglePanel(p.id)}
										className={`flex w-14 flex-col items-center gap-0.5 rounded-lg px-1 py-1.5 text-[10px] leading-3 ${
											panel === p.id
												? p.group
													? "bg-blue-600 font-semibold text-white"
													: "bg-foreground text-background"
												: "text-foreground/70 hover:bg-foreground/5 hover:text-foreground"
										}`}
									>
										<span className="relative">
											<p.icon className="h-[18px] w-[18px]" aria-hidden />
											{p.id === "cutout" && cutoutBusy && <span title="Cutting you out" className="absolute -top-1 -right-1 h-2 w-2 animate-pulse rounded-full bg-blue-500" />}
											{p.id === "cutout" && cutoutNews && <span title="Your cutout is ready" className="absolute -top-1.5 -right-1.5 h-3 w-3 animate-pulse rounded-full bg-green-500 ring-2 ring-background" />}
										</span>
										{p.id === "cutout" && cutout.timeLeft !== null && cutout.timeLeft > 0 ? <span className="tabular-nums">{clock(cutout.timeLeft)}</span> : p.name}
									</button>
								);
								if (!p.group) return toolButton(p);
								const tools = PANELS.filter((x) => x.group === p.group);
								if (tools[0] !== p) return null; // drawn once, where the first of them stands
								const out = focusOpen || inFocus;
								// Open, a soft blue lies under the button and its tools, and the one in use is a solid blue (coach 30 Nov:
								// the icons look alike, and which was picked, and that it sat under this button, was hard to see).
								return (
									<div key={p.group} className={`g-group flex gap-1 rounded-xl lg:flex-col ${out ? "g-open bg-sky-400/20 p-0.5 ring-1 ring-sky-500/50" : ""}`}>
										<button
											aria-expanded={out}
											title={out ? "Fold these tools away" : "Point Out: open Pointer and Highlight"}
											onClick={() => {
												// Folding away also closes the box of the tool that was open in it.
												if (inFocus) setPanel(null);
												setFocusOpen(!out);
											}}
											className={`relative flex w-14 flex-col items-center gap-0.5 rounded-lg px-1 py-1.5 text-[10px] leading-3 hover:bg-sky-400/20 hover:text-foreground ${out ? "font-semibold text-foreground" : "text-foreground/70"}`}
										>
											<PointOutIcon className="h-[18px] w-[18px]" />
											Point Out
											{/* The corner mark: there is more behind this button. */}
											<span aria-hidden className={`absolute top-1 right-1 h-0 w-0 border-b-[7px] border-l-[7px] border-b-current border-l-transparent transition-transform ${out ? "rotate-180" : ""}`} />
										</button>
										{out && tools.map(toolButton)}
									</div>
								);
							})}
					</div>
					</div>
					{mode === "preview" && <AudioControls style={subtitle} onChange={onSubtitleChange} />}
					{/* Floats over the script on big screens: the video keeps its size while you watch the change. */}
					{mode === "preview" && panel && (
						<RowFit.Provider value={fitRow}>
						<div
							ref={panelRef}
							onPointerDown={startPanelMove}
							// A slider or tick box used with the mouse lets the keyboard go, so ← and Space work the video (Timeline.tsx).
							onPointerUp={(e) => (e.target as HTMLElement).closest<HTMLInputElement>("input[type='range'], input[type='checkbox'], input[type='radio']")?.blur()}
							className={`g-panel relative flex flex-col rounded-lg border border-foreground/15 shadow-xl lg:cursor-grab lg:absolute lg:top-0 lg:right-full lg:z-30 lg:mr-3 lg:w-[26rem] lg:translate-x-[var(--move-x)] lg:translate-y-[var(--move-y)] ${panelHeight ? "" : "lg:max-h-[var(--panel-room,calc(100vh-26rem))]"}`}
							style={{ ...(panelHeight && { "--panel-h": `${panelHeight}px` }), ...(panelRoom && { "--panel-room": `${panelRoom}px` }), "--move-x": `${panelMove.x}px`, "--move-y": `${panelMove.y}px` } as CSSProperties}
						>
						<div className={`flex min-h-0 flex-col gap-2 lg:overflow-y-auto ${folded ? "[&>*:not(:first-child)]:hidden" : panelHeight ? "lg:h-[min(var(--panel-h),calc(100vh-2rem))]" : "lg:flex-1"}`}>
							<div
onDoubleClick={() => setPanelMove({ x: 0, y: 0 })}
title="Drag the box by any empty part of it (double-click the name: back to its place)"
className="flex items-center justify-between px-3 pt-2 text-sm font-medium select-none lg:cursor-grab lg:active:cursor-grabbing"
>
<span className="flex items-center gap-1.5">
<GripHorizontal className="hidden h-4 w-4 text-foreground/40 lg:block" aria-hidden />
{PANELS.find((p) => p.id === panel)?.name}
</span>
								<button onClick={() => setFolded((f) => !f)} aria-expanded={!folded} aria-label={folded ? "Open this box" : "Fold this box to its name"} title={folded ? "Open" : "Fold to the name"} className="g-round mr-2 ml-auto rounded p-1 text-foreground/50 hover:bg-foreground/5 hover:text-foreground">
									{folded ? <ChevronDown className="h-4 w-4" aria-hidden /> : <ChevronUp className="h-4 w-4" aria-hidden />}
								</button>
								<button onClick={() => setPanel(null)} aria-label="Close settings" title="Close (Esc, or click outside)" className="g-round rounded p-1 text-foreground/50 hover:bg-foreground/5 hover:text-foreground">
									<X className="h-4 w-4" aria-hidden />
								</button>
							</div>
					{panel !== "banners" && panel !== "graphic" && panel !== "highlight" && panel !== "topics" && panel !== "cutout" && panel !== "frame" && panel !== "layout" && panel !== "import" && (
						<SubtitleControls
							style={panel === "zoom" && zoomDraft ? zoomDraft : subtitle}
							onChange={panel === "zoom" ? setZoomDraft : onSubtitleChange}
							thai={thaiClip}
							section={panel}
							bodyHidden={panel === "zoom" && zoomTab === "part"}
							top={
								panel === "zoom" ? (
									<TabGroup
										tone={3}
										value={zoomTab}
										onChange={(id) => {
											setZoomTab(id);
											setZoomDraft(null);
										}}
										tabs={[
											{ id: "part", label: "This part", icon: <Scissors className="h-4 w-4" aria-hidden /> },
											{ id: "whole", label: "Whole video", icon: <Film className="h-4 w-4" aria-hidden /> },
										]}
									>
										{zoomTab === "part" ? (
											<>
												{zoomPartBox()}
												<ToolGroup tone={2} title="Key moments">
													<div className="flex flex-wrap items-center gap-2">
														<button onClick={onFindMoments} disabled={moments === "finding"} title={zoomParts.length ? "Puts back the zoom parts the AI picked, in place of these" : "The AI reads the script and zooms only where it adds something: a punchline, a key point, a strong feeling"} className={`${MAIN_BUTTON} disabled:opacity-60`} style={mainStyle(2)}>
															<Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden />
															{moments === "finding" ? "Finding key moments…" : zoomParts.length ? "Find key moments again" : "Zoom on key moments"}
														</button>
														{zoomParts.length > 0 && (
															<button onClick={() => onZoomChange({ noZoom, zoomParts: [] })} className={PLAIN_BUTTON}>
																Remove all {zoomParts.length} zoom parts
															</button>
														)}
													</div>
													<span className="text-xs text-foreground/70">
														{moments === "failed"
															? "Could not find the key moments. Please try again."
															: zoomParts.length
																? `${zoomParts.length} ${zoomParts.length === 1 ? "part zooms" : "parts zoom"} on its own (marked on the sound wave). Click one there to change it.`
																: "The AI picks the moments worth a zoom, and how each one zooms."}{" "}
														Drag across the timeline to pick any part, then choose how it zooms.
													</span>
												</ToolGroup>
											</>
										) : (
											<p className="text-xs text-foreground/60">How the whole video zooms. Nothing changes until you press Apply, which asks whether the parts with their own zoom change too.</p>
										)}
									</TabGroup>
								) : undefined
							}
							footer={
								panel === "zoom" && zoomTab === "whole" ? (
									<div className="flex items-center gap-2">
										<button
											onClick={() => setConfirmWhole(true)}
											disabled={!zoomDraft}
											className="g-main rounded-md bg-blue-600 px-3 py-1 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-40"
										>
											Apply
										</button>
										{zoomDraft && (
											<button onClick={() => setZoomDraft(null)} className="rounded-md border border-foreground/20 px-3 py-1 text-sm hover:bg-foreground/5">
												Cancel
											</button>
										)}
										{confirmWhole && zoomDraft && (
											<div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={() => setConfirmWhole(false)}>
												<div onClick={(e) => e.stopPropagation()} className="flex max-w-sm flex-col gap-3 rounded-xl bg-background p-4 text-foreground shadow-xl">
													<p className="font-medium">Change the zoom of the whole video?</p>
													{/* With parts of their own (a zoom, or No zoom): everywhere clears them too (coach 20 Nov: None + Apply
													    left those parts zooming), or only the rest, as before. */}
													{(() => {
														const own = zoomParts.length + noZoom.length;
														const apply = (everywhere: boolean) => {
															onSubtitleChange({ ...subtitle, zoom: zoomDraft.zoom, zoomAmount: zoomDraft.zoomAmount, zoomPeriod: zoomDraft.zoomPeriod });
															if (everywhere && own) onZoomChange({ noZoom: [], zoomParts: [] });
															setZoomDraft(null);
															setConfirmWhole(false);
														};
														return (
															<>
																<p className="text-sm text-foreground/70">
																	{own
																		? `This video has ${own} ${own === 1 ? "part" : "parts"} with a zoom of ${own === 1 ? "its" : "their"} own (marked on the timeline). Apply everywhere removes ${own === 1 ? "it" : "them"}.`
																		: "The whole video zooms this way."}
																</p>
																<div className="flex flex-wrap justify-end gap-2">
																	<button onClick={() => setConfirmWhole(false)} className="rounded-md border border-foreground/20 px-3 py-1 text-sm hover:bg-foreground/5">
																		Cancel
																	</button>
																	{own > 0 && (
																		<button onClick={() => apply(false)} className="rounded-md border border-blue-600/50 px-3 py-1 text-sm hover:bg-blue-600/10">
																			Only where a part has none of its own
																		</button>
																	)}
																	<button onClick={() => apply(true)} className="rounded-md bg-blue-600 px-3 py-1 text-sm font-medium text-white hover:bg-blue-700">
																		{own ? "Apply everywhere" : "Apply to the whole video"}
																	</button>
																</div>
															</>
														);
													})()}
												</div>
											</div>
										)}
									</div>
								) : panel === "brand" ? (
									<div className="flex flex-col gap-2">
										{kits && kits.length > 0 && (
											<label className="flex flex-wrap items-center gap-2 text-sm">
												<span className="text-foreground/70">Brand Kit for this video</span>
												<select value={inUse ?? ""} onChange={(e) => applyKit(e.target.value)} className="rounded-md border border-foreground/20 bg-background px-2 py-1 text-sm">
													{!inUse && (
														<option value="" disabled>
															Custom look
														</option>
													)}
													{kits.map((k) => (
														<option key={k.id} value={k.id}>
															{k.name}
														</option>
													))}
												</select>
												{kitChanged && <span className="text-xs font-medium text-amber-600">changed</span>}
											</label>
										)}
										{/* Coach, 13 Nov: "Save to" the kit in use, "Saved" right after the button pressed, "Create New Brand Kit" below. */}
										{kitInUse && (
											<div className="flex flex-wrap items-center gap-2 text-sm">
												<button
													onClick={() => void saveBrand(false)}
													disabled={brandSaved === "saving" || !kitChanged}
													title={kitChanged ? `Your next videos with "${kitInUse.name}" start with this look` : "Nothing changed yet"}
													className="rounded-md border border-foreground/20 px-2.5 py-1 hover:bg-foreground/5 disabled:opacity-50"
												>
													Save to &ldquo;{kitInUse.name}&rdquo;
												</button>
												{!savedNew && brandSaved === "saved" && <span className="text-xs font-medium text-green-600">Saved</span>}
												{!savedNew && brandSaved === "failed" && <span className="text-xs text-red-600">Could not save, try again</span>}
											</div>
										)}
										<div className="flex flex-wrap items-center gap-2 text-sm">
											<button
												onClick={() => void saveBrand(true)}
												disabled={brandSaved === "saving" || kits === null}
												className="rounded-md border border-foreground/20 px-2.5 py-1 hover:bg-foreground/5 disabled:opacity-50"
											>
												Create New Brand Kit
											</button>
											{savedNew && brandSaved === "saved" && <span className="text-xs font-medium text-green-600">Saved</span>}
											{savedNew && brandSaved === "failed" && <span className="text-xs text-red-600">Could not save, try again</span>}
										</div>
										{/* Coach, 6 Nov: does a saved logo stay? 13 Nov: several Brand Kits, one per channel. */}
										<p className="text-xs text-foreground/60">
											Brand Kits are looks kept in your account, one per channel if you like. New videos start with the starred one, or the one you pick when
											uploading. Here you save only into the kit this video uses, or a new one; change other kits on the Brand Kit page. Videos you already made keep their own look, but your logo is one picture: Change picture
											uses the new one everywhere.
										</p>
									</div>
								) : undefined
							}
						/>
					)}
					{panel === "cutout" && (
						<CutoutControls
							subtitles={subtitlesHere}
							layers={cutoutLayers}
							onChange={onCutoutChange}
							cutout={{ ...cutout, files: cutoutFiles }}
							segments={segments}
							now={() => toOutSeconds(timeRef.current, segments)}
							total={totalFrames(segments) / FPS}
							videoUrl={studio?.videoUrl ?? null}
							thai={thaiClip}
							focus={focusCutout}
							fresh={fresh}
							onReveal={reveal}
							ruler={ruler}
							onPickImported={putInPicClip}
							onUploading={(busy, added) => {
								importUploading(busy, added);
								if (added) void loadLibrary(new URLSearchParams(window.location.search).get("key") ?? "", true); // it shows in Import too
							}}
						/>
					)}
					{panel === "frame" && (
						<FrameControls
							subtitles={subtitlesHere}
							frames={frames}
							onChange={onFramesChange}
							now={() => toOutSeconds(timeRef.current, segments)}
							total={totalFrames(segments) / FPS}
							focus={focusFrame}
							fresh={fresh}
							onReveal={reveal}
							ruler={ruler}
							format={subtitle.format}
						/>
					)}
					{panel === "layout" && (
						<LayoutControls
							layouts={layouts}
							onChange={onLayoutsChange}
							now={() => toOutSeconds(timeRef.current, segments)}
							total={totalFrames(segments) / FPS}
							focus={focusLayout}
							fresh={fresh}
							onReveal={reveal}
							ruler={ruler}
							note={layoutNote}
							libraryVersion={libraryVersion}
							onImportFile={(file, id) => void dropOnLayout({ file }, id)}
							subtitles={subtitlesHere}
						/>
					)}
					{panel === "import" && (
						<ImportControls
							onUseAsBanner={putAsBanner}
							onUseInPicClip={cutout.on ? putInPicClip : undefined}
							usedNow={filesInUse({ banners, cutout: cutoutLayers, frames, layouts })}
							onUploading={importUploading}
						/>
					)}
					{panel === "graphic" && (
						<GraphicControls
							graphics={graphics}
							onChange={onGraphicsChange}
							now={() => toOutSeconds(timeRef.current, segments)}
							total={totalFrames(segments) / FPS}
							focus={focusGraphic}
							fresh={fresh}
							onReveal={reveal}
							onShow={(at) => {
								if (!playing) jump(toSourceSeconds(Math.min(at, totalFrames(segments) / FPS), segments));
							}}
						/>
					)}
					{panel === "highlight" && (
						<LineControls
							graphics={graphics}
							onChange={onGraphicsChange}
							now={() => toOutSeconds(timeRef.current, segments)}
							total={totalFrames(segments) / FPS}
							focus={focusGraphic}
							fresh={fresh}
							onReveal={reveal}
							onShow={(at) => {
								if (!playing) jump(toSourceSeconds(Math.min(at, totalFrames(segments) / FPS), segments));
							}}
						/>
					)}
					{panel === "topics" && (
						<TopicsControls
							graphics={drawnGraphics}
							onChange={onGraphicsChange}
							now={() => toOutSeconds(timeRef.current, segments)}
							total={totalFrames(segments) / FPS}
							focus={focusGraphic}
							fresh={fresh}
							onReveal={reveal}
							onShow={(at) => {
								if (!playing) jump(toSourceSeconds(Math.min(at, totalFrames(segments) / FPS), segments));
							}}
							heard={(g) => topicHeard(g, fixedWords(words, fixes, undefined, deleted), segments)}
						/>
					)}
					{panel === "banners" && (
						<BannerControls
							subtitles={subtitlesHere}
							format={subtitle.format}
							banners={banners}
							onChange={onBannersChange}
							now={() => toOutSeconds(timeRef.current, segments)}
							total={totalFrames(segments) / FPS}
							brand={subtitle.color}
							focus={focusBanner}
							fresh={fresh}
							onUseFile={putAsBanner}
							onReveal={reveal}
						/>
					)}
						</div>
						{/* Drag the corner to make the box taller, instead of scrolling inside it (coach, 6 Nov). */}
						<div
							role="separator"
							aria-orientation="horizontal"
							aria-label="Drag to make the settings taller or shorter"
							style={folded ? { display: "none" } : undefined}
							title="Drag to make this box taller or shorter (double-click: back to normal)"
							onPointerDown={startPanelResize}
							onDoubleClick={() => resizePanel(null)}
							className="absolute right-0 bottom-0 hidden h-4 w-4 cursor-nwse-resize touch-none items-end justify-end p-0.5 text-foreground/40 hover:text-foreground lg:flex"
						>
							<svg viewBox="0 0 10 10" className="h-2.5 w-2.5" aria-hidden>
								<path d="M9 1 1 9M9 5 5 9" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
							</svg>
						</div>
						</div>
						</RowFit.Provider>
					)}
				</div>
	
				<div
					role="separator"
					aria-orientation="vertical"
					aria-label="Drag to change the size of the video"
					aria-valuenow={previewWidth}
					tabIndex={0}
					title="Drag to make the video bigger or smaller"
					onPointerDown={startResize}
					onKeyDown={(e) => {
						if (e.key === "ArrowLeft") resizePreview(previewWidth + 24);
						if (e.key === "ArrowRight") resizePreview(previewWidth - 24);
					}}
					className="group hidden cursor-col-resize touch-none justify-center self-stretch lg:order-2 lg:flex"
				>
					<span className="my-2 w-1 rounded-full bg-foreground/10 transition-colors group-hover:bg-blue-600 group-focus-visible:bg-blue-600" />
				</div>

				<div className="flex min-w-0 flex-col gap-3 lg:order-1">
					{editing && (
						<form
							onSubmit={(e) => {
								e.preventDefault();
								saveEdit(editing.text);
							}}
							className="flex flex-wrap items-center gap-2 rounded-lg border border-blue-600/40 bg-blue-600/5 p-2"
						>
							<input
								autoFocus
								value={editing.text}
								onChange={(e) => setEditing({ ...editing, text: e.target.value })}
								onKeyDown={(e) => e.key === "Escape" && setEditing(null)}
								aria-label="Fixed text"
								className="min-w-40 flex-1 rounded-md border border-foreground/20 bg-background px-2 py-1.5 text-base"
							/>
							<button
								type="submit"
								disabled={editTooLong}
								title={editTeaches ? "Fix it here and in your next videos (Enter)" : undefined}
								className="rounded-lg bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-40"
							>
								{editTeaches ? "Save + My words" : "Save"}
							</button>
							{editTeaches && !editTooLong && (
								<button
									type="button"
									onClick={() => saveEdit(editing.text, false)}
									title="Fix it in this video only. My words stays as it is."
									className="rounded-lg border border-blue-600 px-3 py-1.5 text-sm font-medium text-blue-600 hover:bg-blue-600/10"
								>
									Save (this video only)
								</button>
							)}
							{sameElsewhere > 0 && !editTooLong && (
								<button
									type="button"
									onClick={() => {
										replaceAll(editing.before, editing.text);
										setEditing(null);
									}}
									title={`Also fix the other ${sameElsewhere} places that read "${editing.before}"`}
									className="rounded-lg border border-blue-600 px-3 py-1.5 text-sm font-medium text-blue-600 hover:bg-blue-600/10"
								>
									Fix all ({sameElsewhere + 1})
								</button>
							)}
							<button type="button" onClick={() => setEditing(null)} className="rounded-lg border border-foreground/20 px-3 py-1.5 text-sm hover:bg-foreground/5">
								Cancel
							</button>
							{editingFixed && (
								<button
									type="button"
									onClick={() => saveEdit("")}
									title={`Back to "${editing.original}"`}
									className="rounded-lg border border-foreground/20 px-3 py-1.5 text-sm hover:bg-foreground/5"
								>
									Original
								</button>
							)}
							{editTooLong && <span className="w-full text-xs font-medium text-red-600">That is too much text to fix at once. Select a shorter part, up to {MAX_FIX_LENGTH} letters.</span>}
							{editTeaches && editLesson && (
								<span className="w-full text-xs text-foreground/70">
									My words will remember: <span className="font-medium">{editLesson.pairs.map((p) => `${p.heard} → ${p.fixed}`).join(", ")}</span>. A word that is right either way is only fixed where the sentence fits.
								</span>
							)}
							{editLesson && editLesson.kind !== "spelling" && editLesson.kind !== "same" && onLearn && <span className="w-full text-xs text-foreground/70">{KIND_NOTE[editLesson.kind]}</span>}
							<span className="w-full text-xs text-foreground/60">
								Heard as: {editing.original} · The subtitles show what you type. Enter to save, Esc to cancel.
							</span>
						</form>
					)}
					{finding && (
						<form
							onSubmit={(e) => {
								e.preventDefault();
								if (!findCount || !finding.replace.trim()) return;
								replaceAll(finding.find, finding.replace, true);
								setFinding({ find: finding.replace, replace: "" });
							}}
							className="flex flex-wrap items-center gap-2 rounded-lg border border-foreground/20 p-2"
						>
							<input
								autoFocus
								value={finding.find}
								onChange={(e) => setFinding({ ...finding, find: e.target.value })}
								onKeyDown={(e) => e.key === "Escape" && setFinding(null)}
								placeholder="Find"
								aria-label="Find"
								className="min-w-32 flex-1 rounded-md border border-foreground/20 bg-background px-2 py-1.5 text-base"
							/>
							<span className="text-foreground/50">→</span>
							<input
								value={finding.replace}
								onChange={(e) => setFinding({ ...finding, replace: e.target.value })}
								onKeyDown={(e) => e.key === "Escape" && setFinding(null)}
								placeholder="Replace with"
								aria-label="Replace with"
								className="min-w-32 flex-1 rounded-md border border-foreground/20 bg-background px-2 py-1.5 text-base"
							/>
							<button
								type="submit"
								disabled={!findCount || !finding.replace.trim()}
								className="rounded-lg bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-40"
							>
								Replace all{findCount ? ` (${findCount})` : ""}
							</button>
							<button type="button" onClick={() => setFinding(null)} className="rounded-lg border border-foreground/20 px-3 py-1.5 text-sm hover:bg-foreground/5">
								Close
							</button>
							<span className="w-full text-xs text-foreground/60">
								{finding.find.trim() ? (findCount ? `Found ${findCount} in the script.` : "Not found in the script.") : "Type a word as it shows in the script."}{" "}
								Capitals and punctuation don&apos;t matter.
							</span>
						</form>
					)}
					<div className="flex min-h-9 flex-wrap items-center gap-2">
						{!finding && !editing && (
							<button
								onMouseDown={(e) => e.preventDefault()}
								onClick={() => setFinding({ find: "", replace: "" })}
								className="inline-flex items-center gap-1.5 rounded-lg border border-foreground/20 px-3 py-1.5 text-sm hover:bg-foreground/5"
							>
								<Search className="h-3.5 w-3.5 shrink-0" aria-hidden />
								Find &amp; replace
							</button>
						)}
						{/* onMouseDown preventDefault: keep the highlighted words selected while clicking the button */}
						{selected.length > 0 && !editing && (
							<button
								onMouseDown={(e) => e.preventDefault()}
								onClick={() => startEdit(Math.min(...selected), Math.max(...selected))}
								className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700"
							>
								<Pencil className="h-3.5 w-3.5 shrink-0" aria-hidden />
								Fix text
							</button>
						)}
						{anyKept && (
							<button
								onMouseDown={(e) => e.preventDefault()}
								onClick={() => apply(true)}
								className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-red-700"
							>
								<Trash2 className="h-3.5 w-3.5 shrink-0" aria-hidden />
								Delete
							</button>
						)}
						{anyGone && (
							<button
								onMouseDown={(e) => e.preventDefault()}
								onClick={() => apply(false)}
								className="inline-flex items-center gap-1.5 rounded-lg border border-foreground/20 px-3 py-1.5 text-sm font-medium hover:bg-foreground/5"
							>
								<Undo2 className="h-3.5 w-3.5 shrink-0" aria-hidden />
								Restore
							</button>
						)}
						{!selected.length && deleted.length > 0 && (
							<button
								onClick={() => {
								onChange([]);
								setMode("preview");
							}}
								className="inline-flex items-center gap-1.5 rounded-lg border border-foreground/20 px-3 py-1.5 text-sm hover:bg-foreground/5"
							>
								<Undo2 className="h-3.5 w-3.5 shrink-0" aria-hidden />
								Restore all deleted words
							</button>
						)}
						{!editing && !finding && !selected.length && (
							<p className="ml-auto text-xs text-foreground/60" title="On the timeline, drag across any part to cut it or keep it. Click a green sentence for subtitle settings. Shift+S or ← goes back 3 seconds before what you are working on; Space plays.">
								Click a word to jump there. Double-click to fix it. Drag across words to delete them.
							</p>
						)}
					</div>
					<div
						ref={boxRef}
						className={`g-script relative overflow-y-auto rounded-lg bg-foreground/5 p-4 text-base leading-8 lg:text-lg lg:leading-9 ${scriptHeight ? "" : "max-h-[50vh] lg:max-h-[max(18rem,calc(100vh-29rem))]"}`}
						style={scriptHeight ? { height: scriptHeight } : undefined}
					>
						{items.map((item, i) => {
							if (item.kind === "break") return <span key={i} className="block h-3" />;
							if (item.kind === "silence") {
								return (
									<button
										key={i}
										onClick={() => seek(item.at, true)}
										title="Silence that will be cut"
										className="mx-1 inline-flex items-center gap-1 rounded bg-red-500/15 px-1.5 align-middle text-xs leading-5 text-red-600 hover:bg-red-500/25"
									>
										<Scissors className="h-3 w-3 shrink-0" aria-hidden />
										{item.seconds.toFixed(1)}s
									</button>
								);
							}
							return (
								<WordSpan
									key={i}
									item={item}
									gone={gone.has(item.index)}
									active={item.index <= current && current <= item.last}
									retake={markedWord(item)}
									heardAs={item.fixed ? originalText(item.index, item.last) : null}
									actions={wordActions}
								/>
							);
						})}
					</div>
			{/* Pinned to the bottom of the screen on big screens, like a video editor's timeline. */}
			<div ref={timelineRef} className="sticky bottom-0 z-20 flex flex-col lg:bottom-2">
				{/* Drag to give the script more room, or the timeline (coach, 7 Nov: only a few lines of the script showed). */}
				<div
					role="separator"
					aria-orientation="horizontal"
					aria-label="Drag to make the script taller or shorter"
					title="Drag to make the script taller or shorter (double-click: back to normal)"
					onPointerDown={startScriptResize}
					onDoubleClick={() => resizeScript(null)}
					className="group flex h-3 cursor-row-resize touch-none items-center justify-center"
				>
					<span className="h-1 w-12 rounded-full bg-foreground/15 transition-colors group-hover:bg-blue-600" />
				</div>
				<Timeline
					duration={duration}
					words={words}
					scriptWords={wordItems}
					gone={gone}
					segments={segments}
					timeRef={timeRef}
					playing={playing}
					onTogglePlay={togglePlay}
					onSeek={jump}
					onLeaveItem={startFresh}
					audioUrl={studio?.audioUrl ?? null}
					groups={groups}
					onPickTake={pickTake}
					onCut={cutRange}
					onKeep={keepRange}
					onPeaks={takePeaks}
					onAuto={autoRange}
					handSpans={handSpans}
					zoomStyle={subtitle}
					zoomEditing={mode === "preview" && panel === "zoom"}
					onOpenZoom={() => (panel === "zoom" ? setPanel(null) : openPanel("zoom"))}
					onOpenSubtitles={() => openPanel("text")}
					graphics={graphics}
					onGraphicsChange={onGraphicsChange}
					onOpenGraphics={(id) => {
						setFocusGraphic(id);
						const kind = graphics.find((g) => g.id === id)?.kind;
						openPanel(kind === "line" ? "highlight" : kind === "topics" ? "topics" : "graphic");
					}}
					banners={banners}
					onBannersChange={onBannersChange}
					onOpenBanners={(id) => {
						setFocusBanner(id);
						openPanel("banners");
					}}
					cutoutLayers={cutoutLayers}
					onCutoutChange={onCutoutChange}
					revealed={revealed}
					splits={subtitle.splits ?? []}
					spots={subtitle.spots ?? []}
					subtitlePosition={subtitle.position}
					onSplitsChange={(splits, spots) => onSubtitleChange({ ...subtitle, splits, ...(spots && { spots }) })}
					onShowCutsChange={setShowCuts}
					rowMemo={rowMemo}
					rowsKey={rowsKey}
					rowsMost={rowsMost}
					onOpenCutout={(id) => {
						setFocusCutout(id);
						openPanel("cutout");
					}}
					frames={frames}
					onFramesChange={onFramesChange}
					onOpenFrame={(id) => {
						setFocusFrame(id);
						openPanel("frame");
					}}
					layouts={layouts}
					onLayoutsChange={onLayoutsChange}
					onMakePart={onMakePart && ((start, end) => onMakePart({ start: toOutSeconds(start, segments), end: toOutSeconds(end, segments) }))}
					onOpenLayout={(id) => {
						setFocusLayout(id);
						openPanel("layout");
					}}
					noZoom={noZoom}
					zoomParts={zoomParts}
					onZoomRange={zoomRange}
					onSelectionChange={onTimelinePick}
					onPlayFrom={(t) => seek(t)}
					onListen={(from) => seek(Math.max(0, words[from].start - 0.3), gone.has(from))}
				/>
			</div>
				</div>
			</div>
		</div>
	);
}
