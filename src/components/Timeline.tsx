"use client";

import { AudioWaveform, Clapperboard, Copy, Film, GripVertical, Pause, Play, Repeat2, RotateCcw, Rows3, Scissors, SkipBack, SkipForward, Undo2, X, ZoomIn } from "lucide-react";
import { type PointerEvent, type RefObject, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { BANNER, type Banner } from "@/lib/banners";
import { type Graphic, graphicName, MAX_GRAPHICS } from "@/lib/graphics";
import { BEHIND, type CutoutLayers, insertName } from "@/lib/behind";
import { CLIP_LAST, useClipLengths } from "@/lib/clip-length";
import { FRAME, type FrameMe, frameName } from "@/lib/frame-me";
import { duplicateOf, pasteOf, spotInside } from "@/lib/layers";
import { fitInRow, type LaneGroup, packRows, rowIsFree, type RowMemo, saveRows } from "@/lib/lane-rows";
import { LAYOUT, layoutName, type VideoLayout } from "@/lib/layout";
import type { TakeGroup } from "@/lib/takes";
import { roomFrames } from "@/lib/topics";
import { addSplits, FPS, pieceAt, type Segment, toOutSeconds, totalFrames } from "@/lib/timeline";
import type { SubtitleSpot } from "@/lib/subtitle-style";
import { loadPeaks, PEAKS_PER_SECOND } from "@/lib/waveform";
import { PART_ZOOMS, type PartZoom, ZOOM_NAMES, type ZoomPart, type ZoomStyle, zoomTrack } from "@/lib/zoom";
import { ConfirmDelete } from "./ConfirmDelete";

type Word = { text: string; start: number; end: number };
// A word as the script draws it (a fixed run of words is one item, with the new text).
type ScriptWord = { index: number; last: number; text: string; space: boolean };

type Props = {
	duration: number;
	words: Word[];
	scriptWords: ScriptWord[];
	gone: Set<number>; // deleted word positions
	segments: Segment[]; // the kept pieces of the source
	timeRef: RefObject<number>; // where the player is in the source, seconds (read every frame)
	playing: boolean;
	onTogglePlay: () => void;
	onSeek: (source: number) => void;
	onLeaveItem?: () => void; // pressed away from every strip: the open tool box goes back to its main view
	audioUrl: string | null; // the preview's sound, for the waveform; null until it is made
	groups: TakeGroup[];
	onPickTake: (group: TakeGroup, take: number) => void;
	onListen: (from: number, to: number) => void; // play these words (in the Original if they are cut)
	onCut: (start: number, end: number) => void; // cut this stretch of the source by hand
	onKeep: (start: number, end: number) => void; // keep it (bring back what was cut there)
	onPeaks?: (peaks: Float32Array, seconds: number) => void; // the waveform as it loads, and how far it has (it places typed-in words)
	onAuto: (start: number, end: number) => void; // forget the hand cuts and keeps there (back to the automatic cuts)
	handSpans: { start: number; end: number }[]; // where cuts were changed by hand (marked on the timeline)
	zoomStyle: ZoomStyle;
	zoomEditing: boolean; // the Zoom panel is open: the zoom strip shows over the waveform
	onOpenZoom: () => void; // the 🔍 on the waveform
	onOpenSubtitles: () => void; // a sentence chip clicked
	noZoom: { start: number; end: number }[]; // parts with Auto zoom turned off
	zoomParts: ZoomPart[]; // parts with their own kind of zoom
	onZoomRange: (start: number, end: number, zoom: PartZoom | "off" | null) => void; // null: back to the whole video's zoom
	onSelectionChange?: (picked: { start: number; end: number } | null) => void; // the picked stretch (the Zoom box's This part)
	onPlayFrom: (source: number) => void; // play from here (to hear a cut edge just moved)
	banners: Banner[];
	onBannersChange: (banners: Banner[]) => void; // dragged along the timeline
	graphics: Graphic[]; // motion graphics: their own rows under the banners
	onGraphicsChange: (graphics: Graphic[]) => void;
	onOpenGraphics: (id: string) => void; // an arrow's strip clicked
	onOpenBanners: (id: string) => void; // a banner's strip clicked
	cutoutLayers: CutoutLayers; // text behind the speaker, pictures or clips: their own rows under the banners
	onCutoutChange: (layers: CutoutLayers) => void;
	onOpenCutout: (id: string) => void;
	frames: FrameMe[]; // Frame Me: its own rows under the Cutout layers
	onFramesChange: (frames: FrameMe[]) => void;
	onOpenFrame: (id: string) => void;
	layouts: VideoLayout[]; // Layout: its own rows under Frame Me
	onLayoutsChange: (layouts: VideoLayout[]) => void;
	onOpenLayout: (id: string) => void;
	onMakePart?: (start: number, end: number) => void; // Make video for only the picked stretch (source seconds). Left out: not now
	revealed: { id: string; n: number } | null; // picked in a box: pick its strip here and scroll to it (n: each ask)
	splits: number[]; // where Split divided the sound and the words, seconds of the original video
	onSplitsChange: (splits: number[], spots?: SubtitleSpot[]) => void; // spots: when a dragged Split took a piece's own height along
	spots?: SubtitleSpot[]; // pieces whose subtitles have their own height (shown on each piece)
	subtitlePosition?: number; // the subtitles' height everywhere else
	onShowCutsChange?: (on: boolean) => void; // Show cuts switched: the boxes show their times on the same clock as the ruler
	rowMemo: RowMemo; // each strip's row, shared with the boxes so a typed time can't overlap the next strip (lib/lane-rows.ts)
	rowsKey: string | null; // the video: rows are kept for it in this browser
	rowsMost?: number; // how many rows of strips fit while leaving the script its room; the rest scroll
	original?: boolean; // the Original (the upload before any cut) is showing
	onOriginal?: () => void; // to the Original and back (coach 2 Dec: from the header to a small icon here)
};

// Things shown over the video, as strips under the waveform: banners first, then the Cutout layers, then Frame Me, then Layout, each in rows of their own.
type LaneKind = "banner" | "graphic" | "text" | "insert" | "frame" | "layout";
// clip: an uploaded clip (not a picture): its file, and the second of it that plays first (Trim, lib/clip-sound.ts).
// media: a banner's uploaded picture or clip (its colour, lookOf).
// subAt: its own subtitle height, if it has one (shown on the strip).
type LaneItem = { id: string; kind: LaneKind; label: string; start: number; end: number; clip?: { file: string; from: number }; media?: "image" | "video"; subAt?: number };
type ItemPatch = { start?: number; end?: number; clipFrom?: number };
// One colour per kind, so a glance tells them apart (coach 19 Nov): Pic/Clip picture green, clip indigo, Cutout's text
// black, Frame Me orange, Layout dark blue; banners yellow, a banner's picture light green, its clip dark cyan, so a
// banner's picture is never taken for a Pic/Clip one. Zoom is sky blue (coach 2 Dec: the same family as the tool boxes; it was purple), the sentence chips a softer green. Stronger
// on the light theme (hard to see on white). ink: the strip's letters where its colour is dark. lookOf picks the look.
// No dark: classes: they follow the computer, not the Theme switch (ThemeToggle).
type LookKind = LaneKind | "clip" | "bannerPic" | "bannerClip";
const LANE_LOOK: Record<LookKind, { edge: string; body: string; picked: string; ring: string; name: string; ink?: string }> = {
	banner: { edge: "bg-yellow-400", body: "bg-yellow-400/60 hover:bg-yellow-400/75", picked: "bg-yellow-400/85", ring: "ring-yellow-500", name: "banner" },
	bannerPic: { edge: "bg-lime-400", body: "bg-lime-400/60 hover:bg-lime-400/75", picked: "bg-lime-400/85", ring: "ring-lime-500", name: "banner" },
	// Cyan, not teal (coach 19 Nov: teal looked too close to the greens); lighter than Layout's dark blue.
	bannerClip: { edge: "bg-cyan-600", body: "bg-cyan-600/55 hover:bg-cyan-600/70", picked: "bg-cyan-600/80", ring: "ring-cyan-700", name: "banner" },
	// Pink: no other strip is.
	graphic: { edge: "bg-pink-500", body: "bg-pink-500/50 hover:bg-pink-500/65", picked: "bg-pink-500/75", ring: "ring-pink-600", name: "graphic" },
	text: {
		edge: "bg-neutral-500",
		body: "bg-neutral-800 hover:bg-neutral-700",
		picked: "bg-neutral-700",
		ring: "ring-neutral-500",
		name: "text behind you",
		ink: "text-white",
	},
	insert: { edge: "bg-green-600/85", body: "bg-green-600/50 hover:bg-green-600/65", picked: "bg-green-600/75", ring: "ring-green-700", name: "picture" },
	clip: { edge: "bg-indigo-500/85", body: "bg-indigo-500/50 hover:bg-indigo-500/65", picked: "bg-indigo-500/75", ring: "ring-indigo-600", name: "clip" },
	frame: { edge: "bg-orange-500/80", body: "bg-orange-500/50 hover:bg-orange-500/65", picked: "bg-orange-500/75", ring: "ring-orange-600", name: "Frame Me" },
	// Dark blue (coach 19 Nov: sky blue sat too close to a banner's clip).
	layout: { edge: "bg-blue-700", body: "bg-blue-700/55 hover:bg-blue-700/70", picked: "bg-blue-700/80", ring: "ring-blue-700", name: "layout" },
};
const lookOf = (item: LaneItem) =>
	LANE_LOOK[item.kind === "insert" && item.clip ? "clip" : item.kind === "banner" && item.media ? (item.media === "video" ? "bannerClip" : "bannerPic") : item.kind];
// Which kind of rows each strip goes in (lib/lane-rows.ts: rows stay put, strips never overlap in a row).
const GROUP_OF: Record<LaneKind, LaneGroup> = { banner: "all", graphic: "all", text: "all", insert: "all", frame: "all", layout: "all" };

// Heights, px: time ruler, sentence chips, waveform (the zoom strip lies on top of it while it shows).
const RULER = 22;
const CHIPS_TOP = RULER + 4;
const CHIPS = 26;
const WAVE_TOP = CHIPS_TOP + CHIPS + 6;
const ZOOM_TOP = WAVE_TOP;
const ZOOM_STRIP = 16;
const WAVE = 58;
const WAVE_SMALL = 16; // the waveform folded away, so the script above has more room (coach, 7 Nov)
const LANE_ROW = 28; // one row of things shown over the video (banners, later graphics): all in this one lane, stacked only where they overlap. Was 20: too small to grab (coach, 17 Nov)
const SCROLL_EDGE_PX = 40; // dragging a strip this close to the timeline's edge scrolls it
const SCROLL_SPEED_PX = 12; // per frame
const LANE_MAX_ROWS = 5; // more rows than this scroll up and down under the waveform (coach, 17 Nov: the rows pushed the timeline off the screen); fewer on a low screen (rowsMost)
const BEFORE = 2; // seconds: Shift+S or ← goes back to this long before what is picked (coach 2 Dec)
const SMALL_ROWS = "komoray.timelineOneRow"; // remembers that the rows of strips are folded to one

const CHIP_GAP = 0.7; // a pause this long (seconds) starts a new chip
const CHIP_MAX = 12; // a chip never covers more seconds than this
const MAX_PPS = 300; // most zoomed in: pixels per second
const START_PPS = 40;
const TICK_STEPS = [0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600];
const SHOW_CUTS = "komoray.timelineCuts"; // remembers the Show cuts switch in this browser
const SMALL_WAVE = "komoray.timelineSmallWave"; // and whether the waveform is folded away
const DRAG_PX = 4; // the mouse has to move this far before a press becomes a drag (else it is a click)
const EDGE_PX = 8; // how close to a picked stretch's edge grabs the edge (its handle is 8 px wide)
const MIN_PICK = 0.05; // seconds

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const clockTenths = (s: number) => `${clock(s)}.${Math.floor((s * 10) % 10)}`;

// A run of script words drawn as one chip: a sentence or so, all kept or all deleted.
type Chip = { start: number; end: number; text: string; gone: boolean };

function makeChips(words: Word[], items: ScriptWord[], gone: Set<number>): Chip[] {
	const chips: Chip[] = [];
	let chip: Chip | null = null;
	for (const it of items) {
		const start = words[it.index].start;
		const end = words[it.last].end;
		const isGone = gone.has(it.index);
		if (!chip || chip.gone !== isGone || start - chip.end >= CHIP_GAP || end - chip.start > CHIP_MAX || /[.!?…]$/.test(chip.text)) {
			if (chip) chips.push(chip);
			chip = { start, end, text: it.text, gone: isGone };
		} else {
			chip.text += (it.space ? " " : "") + it.text;
			chip.end = end;
		}
	}
	if (chip) chips.push(chip);
	return chips;
}

// The timeline under the editor, like a video editor's: time ruler, the script as chips, the
// waveform, and the cuts. With Show cuts on it is the whole upload (cuts shaded); off, it is the
// final video with the cuts closed up. 🔁 marks a sentence said more than once: pick the take to keep.
export function Timeline({
	duration,
	words,
	scriptWords,
	gone,
	segments,
	timeRef,
	playing,
	onTogglePlay,
	onSeek,
	audioUrl,
	groups,
	onPickTake,
	onListen,
	onCut,
	onKeep,
	onPeaks,
	onAuto,
	handSpans,
	zoomStyle,
	zoomEditing,
	onOpenZoom,
	onOpenSubtitles,
	noZoom,
	zoomParts,
	onZoomRange,
	onSelectionChange,
	onPlayFrom,
	banners,
	onBannersChange,
	graphics,
	onGraphicsChange,
	onOpenGraphics,
	onOpenBanners,
	cutoutLayers,
	onCutoutChange,
	onOpenCutout,
	frames,
	onFramesChange,
	onOpenFrame,
	layouts,
	onLayoutsChange,
	onOpenLayout,
	onLeaveItem,
	onMakePart,
	revealed,
	splits,
	onSplitsChange,
	spots = [],
	subtitlePosition,
	onShowCutsChange,
	rowMemo,
	rowsKey,
	rowsMost = LANE_MAX_ROWS,
	original = false,
	onOriginal,
}: Props) {
	const scrollRef = useRef<HTMLDivElement>(null);
	const canvasRef = useRef<HTMLCanvasElement>(null);
	const headRef = useRef<HTMLDivElement>(null);
	const headLaneRef = useRef<HTMLDivElement>(null); // the playhead's line on down through the rows of strips
	const timeTextRef = useRef<HTMLSpanElement>(null);
	const [viewWidth, setViewWidth] = useState(800);
	const [pps, setPps] = useState(START_PPS);
	const [showCuts, setShowCuts] = useState(true);
	const [smallWave, setSmallWave] = useState(false);
	const [oneRow, setOneRow] = useState(false); // the rows of strips folded to one, for more room for the script
	const wave = smallWave ? WAVE_SMALL : WAVE;
	const height = WAVE_TOP + wave + 4;
	const [peaks, setPeaks] = useState<{ data: Float32Array; version: number } | null>(null);
	const [openGroup, setOpenGroup] = useState<number | null>(null);
	// The stretch picked by dragging, in source seconds: cut it or keep it.
	const [selection, setSelection] = useState<{ start: number; end: number } | null>(null);
	useEffect(() => onSelectionChange?.(selection), [selection, onSelectionChange]);
	// A cut's edge being dragged (Show cuts on): which cut, which side, and where it is now.
	const [edge, setEdge] = useState<{ cut: [number, number]; side: "start" | "end"; to: number } | null>(null);
	const anchor = useRef<{ time: number; at: number } | null>(null); // keep this moment under this x after zooming
	const follow = useRef(true); // the view follows the playhead while playing; not while something is being dragged
	const [overWave, setOverWave] = useState(false);

	useEffect(() => {
		try {
			if (localStorage.getItem(SHOW_CUTS) === "0") setShowCuts(false);
			if (localStorage.getItem(SMALL_WAVE) === "1") setSmallWave(true);
			if (localStorage.getItem(SMALL_ROWS) === "1") setOneRow(true);
		} catch {
			// no storage: the switches start as they are
		}
	}, []);
	useEffect(() => onShowCutsChange?.(showCuts), [showCuts, onShowCutsChange]);
	const toggleWave = () => {
		setSmallWave(!smallWave);
		try {
			localStorage.setItem(SMALL_WAVE, smallWave ? "0" : "1");
		} catch {
			// not remembered, that's fine
		}
	};
	const toggleRows = () => {
		setUserRows(null);
		setOneRow(!oneRow);
		try {
			localStorage.setItem(SMALL_ROWS, oneRow ? "0" : "1");
		} catch {
			// not remembered, that's fine
		}
	};
	const toggleCuts = (on: boolean) => {
		setShowCuts(on);
		try {
			localStorage.setItem(SHOW_CUTS, on ? "1" : "0");
		} catch {
			// not remembered, that's fine
		}
	};

	const total = totalFrames(segments) / FPS;
	const length = showCuts ? duration : total; // seconds across the whole timeline
	const fit = viewWidth / Math.max(1, length);
	const scale = Math.max(fit, Math.min(MAX_PPS, pps));
	const width = Math.max(viewWidth, Math.ceil(length * scale));

	// Source seconds → x on the timeline, and back.
	const xOf = useCallback((t: number) => (showCuts ? t : toOutSeconds(t, segments)) * scale, [showCuts, segments, scale]);
	const timeAt = useCallback(
		(x: number) => {
			const t = Math.max(0, x / scale);
			if (showCuts) return Math.min(duration, t);
			const f = t * FPS;
			const s = segments.find((seg) => f < seg.from + seg.frames) ?? segments[segments.length - 1];
			return s ? (s.trim + Math.min(s.frames, Math.max(0, f - s.from))) / FPS : 0;
		},
		[showCuts, segments, scale, duration],
	);

	// Seconds of the final video → the source (banners are timed on the final video).
	const toSource = useCallback(
		(out: number) => {
			const f = out * FPS;
			const s = segments.find((seg) => f < seg.from + seg.frames) ?? segments[segments.length - 1];
			return s ? (s.trim + Math.min(s.frames, Math.max(0, f - s.from))) / FPS : 0;
		},
		[segments],
	);
	// Banners in their rows, then the Cutout layers, Frame Me and Layout, each in rows of their own. Each strip keeps
	// its row (lib/lane-rows.ts); rowsVersion: a strip was dragged to another row, so draw them again.
	const [rowsVersion, setRowsVersion] = useState(0);
	const lane = useMemo(() => {
		void rowsVersion;
		const memo = rowMemo;
		const subAt = new Map([...banners, ...cutoutLayers.texts, ...cutoutLayers.inserts, ...frames, ...layouts].flatMap((x) => (x.subAt === undefined ? [] : [[x.id, x.subAt] as const])));
		const item = (kind: LaneKind, id: string, label: string, start: number, end: number, clip?: { file?: string; clipFrom?: number } | false): LaneItem => ({
			...(subAt.has(id) && { subAt: subAt.get(id) }),
			id,
			kind,
			label,
			start,
			end,
			...(clip && clip.file && { clip: { file: clip.file, from: clip.clipFrom ?? 0 } }),
		});
		const lists: [LaneGroup, LaneItem[]][] = [
			["banner", banners.map((b) => ({ ...item("banner", b.id, (b.name || b.text).replace(/\n/g, " "), b.start, b.end, b.kind === "file" && b.media === "video" && b), ...(b.kind === "file" && b.media && { media: b.media }) }))],
			["graphic", graphics.map((g) => item("graphic", g.id, graphicName(g), g.start, g.end))],
			["cutout", [...cutoutLayers.texts.map((t) => item("text", t.id, t.text, t.start, t.end)), ...cutoutLayers.inserts.map((i) => item("insert", i.id, insertName(i), i.start, i.end, i.kind === "video" && i))]],
			["frame", frames.map((f) => item("frame", f.id, frameName(f), f.start, f.end, f.back === "file" && f.media === "video" && f))],
			["layout", layouts.map((l) => item("layout", l.id, layoutName(l), l.start, l.end, l.media === "video" && l))],
		];
		const placed: { item: LaneItem; row: number }[] = [];
		const firstRow = {} as Record<LaneGroup, number>;
		const rowCount = {} as Record<LaneGroup, number>;
		let next = 0;
		// Every kind in one set of rows (coach 3 Dec): a strip may go to any row where it fits.
		for (const [group, items] of [["all", lists.flatMap(([, list]) => list)] as [LaneGroup, LaneItem[]]]) {
			const packed = packRows(items, group, next, memo);
			firstRow[group] = next;
			rowCount[group] = packed.length ? Math.max(...packed.map((p) => p.row)) + 1 - next : 0;
			next += rowCount[group];
			placed.push(...packed);
		}
		const here = new Set(placed.map((p) => p.item.id));
		for (const id of [...memo.keys()]) if (!here.has(id)) memo.delete(id); // removed: not in anyone's way any more
		return { placed, firstRow, rowCount };
	}, [banners, graphics, cutoutLayers, frames, layouts, rowMemo, rowsVersion]);
	useEffect(() => {
		if (rowsKey) saveRows(rowsKey, rowMemo);
	}, [lane, rowsKey, rowMemo]);
	// Each clip's length, so a trim stops at its real end (read once per file, lib/clip-length.ts).
	const clipLengths = useClipLengths(lane.placed.flatMap((p) => (p.item.clip ? [p.item.clip.file] : [])));
	// While a clip's edge is dragged: the second of the clip at that edge, shown by the strip (coach 19 Nov).
	const [trimNote, setTrimNote] = useState<{ id: string; side: "start" | "end"; at: number } | null>(null);
	const laneRows = lane.placed.length ? Math.max(...lane.placed.map((l) => l.row)) + 1 : 0;
	const laneHeight = laneRows * LANE_ROW + (laneRows ? 2 : 0);
	// userRows: as many rows as the corner grip was dragged to (coach 3 Dec), over the folded and the usual number.
	const [userRows, setUserRows] = useState<number | null>(null);
	const rowsShown = userRows !== null ? Math.max(1, Math.min(userRows, laneRows)) : oneRow ? 1 : Math.max(1, Math.min(LANE_MAX_ROWS, rowsMost));
	const laneShown = Math.min(laneHeight, rowsShown * LANE_ROW + 2); // the rest scrolls
	// The grip at the rows' bottom right corner: drag down for more rows to see at once, up for fewer.
	const startRowsDrag = (e: PointerEvent<HTMLElement>) => {
		e.preventDefault();
		e.stopPropagation();
		const y0 = e.clientY;
		const from = rowsShown;
		const move = (ev: globalThis.PointerEvent) => setUserRows(Math.max(1, Math.min(laneRows, Math.round(from + (ev.clientY - y0) / LANE_ROW))));
		const stop = () => {
			window.removeEventListener("pointermove", move);
			window.removeEventListener("pointerup", stop);
			window.removeEventListener("pointercancel", stop);
		};
		window.addEventListener("pointermove", move);
		window.addEventListener("pointerup", stop);
		window.addEventListener("pointercancel", stop);
	};
	// The strip clicked on the timeline: highlighted, and Delete removes it (coach, 6 Nov: no trip back to the box's ×).
	const [pickedItem, setPickedItem] = useState<string | null>(null);
	// Several strips at once (coach 3 Dec): Shift+click adds or takes one off, a drag over empty rows rings the ones it
	// touches. Then they move together, and Delete removes them with one question. Left empty: one (or none) as before.
	const [multi, setMulti] = useState<string[]>([]);
	const [marquee, setMarquee] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
	const [removingMany, setRemovingMany] = useState<LaneItem[] | null>(null);
	const marq = useRef<{ x: number; y: number; moved: boolean; base: string[] } | null>(null);
	// Picked in the Banners or Cutout box: picked here too (set while drawing, as the boxes do with focus).
	const [seenReveal, setSeenReveal] = useState(revealed);
	if (revealed !== seenReveal) {
		setSeenReveal(revealed);
		if (revealed) setPickedItem(revealed.id);
	}
	// patch null: remove it.
	const changeItem = useCallback(
		(item: LaneItem, patch: ItemPatch | null) => {
			const apply = <T extends { id: string }>(list: T[]) => (patch ? list.map((x) => (x.id === item.id ? { ...x, ...patch } : x)) : list.filter((x) => x.id !== item.id));
			if (item.kind === "banner") onBannersChange(apply(banners));
			else if (item.kind === "graphic") onGraphicsChange(apply(graphics));
			else if (item.kind === "text") onCutoutChange({ ...cutoutLayers, texts: apply(cutoutLayers.texts) });
			else if (item.kind === "frame") onFramesChange(apply(frames));
			else if (item.kind === "layout") onLayoutsChange(apply(layouts));
			else onCutoutChange({ ...cutoutLayers, inserts: apply(cutoutLayers.inserts) });
		},
		[banners, graphics, cutoutLayers, frames, layouts, onBannersChange, onGraphicsChange, onCutoutChange, onFramesChange, onLayoutsChange],
	);
	// Several strips changed in one go (a null patch removes it): every list is rewritten once, from what it is now.
	const changeMany = useCallback(
		(entries: [LaneItem, ItemPatch | null][]) => {
			const patches = new Map(entries.map(([item, patch]) => [item.id, patch]));
			const kinds = new Set(entries.map(([item]) => item.kind));
			const apply = <T extends { id: string }>(list: T[]) => list.flatMap((x) => (patches.has(x.id) ? (patches.get(x.id) ? [{ ...x, ...patches.get(x.id) }] : []) : [x]));
			if (kinds.has("banner")) onBannersChange(apply(banners));
			// A Topics list's Make room (a Frame Me or Cutout item, roomFrames) follows the list here too: the page does it for
			// graphics alone, but the frames or Cutout sent next would put the old ones back (agent review 3 Dec).
			const nextGraphics = kinds.has("graphic") ? apply(graphics) : null;
			const room = <F extends { id: string; start: number; end: number }>(list: F[]) => (nextGraphics ? (roomFrames(list, nextGraphics) ?? list) : list);
			if (nextGraphics) onGraphicsChange(nextGraphics);
			if (kinds.has("text") || kinds.has("insert")) onCutoutChange({ ...cutoutLayers, texts: room(apply(cutoutLayers.texts)), inserts: apply(cutoutLayers.inserts) });
			if (kinds.has("frame")) onFramesChange(room(apply(frames)));
			if (kinds.has("layout")) onLayoutsChange(apply(layouts));
		},
		[banners, graphics, cutoutLayers, frames, layouts, onBannersChange, onGraphicsChange, onCutoutChange, onFramesChange, onLayoutsChange],
	);
	// Duplicate (coach, 14 Nov): a copy right after it, as long, on top of the others (last in its list), picked.
	// Near the end of the video it goes as late as still fits. Same settings, a new id.
	// The thing a strip stands for, from its own list.
	type Thing = { id: string; start: number; end: number };
	const thingOf = useCallback(
		(kind: LaneKind, id: string): Thing | undefined =>
			(kind === "banner" ? banners : kind === "graphic" ? graphics : kind === "text" ? cutoutLayers.texts : kind === "insert" ? cutoutLayers.inserts : kind === "frame" ? frames : layouts).find((x) => x.id === id),
		[banners, graphics, cutoutLayers, frames, layouts],
	);
	// A copy added last in its list (on top), and picked. Not past the most its kind can have: a copy over it would be
	// dropped when saved (the read* checks). false: there was no room.
	const addThing = useCallback(
		(kind: LaneKind, thing: Thing) => {
			const room = (list: Thing[], most: number) => list.length < most;
			const full =
				kind === "banner"
					? !room(banners, BANNER.maxBanners)
					: kind === "graphic"
						? !room(graphics, MAX_GRAPHICS)
						: kind === "text"
						? !room(cutoutLayers.texts, BEHIND.maxItems)
						: kind === "insert"
							? !room(cutoutLayers.inserts, BEHIND.maxItems)
							: kind === "frame"
								? !room(frames, FRAME.maxItems)
								: !room(layouts, LAYOUT.maxItems);
			if (full) return false;
			if (kind === "banner") onBannersChange([...banners, thing as Banner]);
			else if (kind === "graphic") onGraphicsChange([...graphics, thing as Graphic]);
			else if (kind === "text") onCutoutChange({ ...cutoutLayers, texts: [...cutoutLayers.texts, thing as CutoutLayers["texts"][number]] });
			else if (kind === "insert") onCutoutChange({ ...cutoutLayers, inserts: [...cutoutLayers.inserts, thing as CutoutLayers["inserts"][number]] });
			else if (kind === "frame") onFramesChange([...frames, thing as FrameMe]);
			else onLayoutsChange([...layouts, thing as VideoLayout]);
			setPickedItem(thing.id);
			return true;
		},
		[banners, graphics, cutoutLayers, frames, layouts, onBannersChange, onGraphicsChange, onCutoutChange, onFramesChange, onLayoutsChange],
	);
	// Duplicate (the strip's button, Ctrl+D): right after it (lib/layers.ts).
	const duplicateItem = useCallback(
		(item: LaneItem) => {
			const thing = thingOf(item.kind, item.id);
			if (thing) addThing(item.kind, duplicateOf(thing, total));
		},
		[thingOf, addThing, total],
	);
	// Ctrl+C on a picked strip, then Ctrl+V where the playhead is, as often as wanted (coach, 14 Nov). What was copied
	// is kept as it was then, so it can be pasted even after the original is changed or deleted.
	const [copied, setCopied] = useState<{ kind: LaneKind; thing: Thing; label: string } | null>(null);
	const [copyNote, setCopyNote] = useState("");
	useEffect(() => {
		if (!copyNote) return;
		const timer = setTimeout(() => setCopyNote(""), 2500);
		return () => clearTimeout(timer);
	}, [copyNote]);
	const copyItem = useCallback(
		(item: LaneItem) => {
			const thing = thingOf(item.kind, item.id);
			if (!thing) return;
			setCopied({ kind: item.kind, thing, label: item.label });
			setCopyNote(`Copied. Move the playhead and press ${navigator.platform.startsWith("Mac") ? "⌘V" : "Ctrl+V"} to paste.`);
		},
		[thingOf],
	);
	const pasteCopied = useCallback(() => {
		if (!copied) return;
		const ok = addThing(copied.kind, pasteOf(copied.thing, toOutSeconds(timeRef.current ?? 0, segments), total));
		setCopyNote(ok ? `Pasted ${copied.label}.` : `That's the most of these one video can have.`);
	}, [copied, addThing, segments, timeRef, total]);
	// Every layer asks first: text behind you, pictures and clips (coach, 9 Nov), and banners too (coach, 11 Nov).
	const [removing, setRemoving] = useState<LaneItem | null>(null);
	const closeRemoving = useCallback(() => setRemoving(null), []);
	const removeItem = useCallback((item: LaneItem) => {
		setRemoving(item);
		setPickedItem(null);
	}, []);
	// keepRow: held above the rows (the picked strip's band over the sound), so up and down mean nothing.
	const startItemDrag = (e: PointerEvent<HTMLElement>, b: LaneItem, resize: false | "start" | "end", keepRow = false) => {
		e.stopPropagation();
		e.preventDefault();
		// Shift+click on a strip's body: in or out of the group, nothing opens (coach 3 Dec).
		if (e.shiftKey && !resize && !keepRow) {
			const base = multi.length ? multi : pickedItem ? [pickedItem] : [];
			const next = base.includes(b.id) ? base.filter((id) => id !== b.id) : [...base, b.id];
			setMulti(next.length > 1 ? next : []);
			setPickedItem(next.length > 1 ? null : (next[0] ?? null));
			setSelection(null);
			return;
		}
		if (!resize && !keepRow && multi.length > 1 && multi.includes(b.id)) return startGroupDrag(e);
		const outAt = (clientX: number) => toOutSeconds(timeAt(xAt(clientX)), segments);
		const grab = outAt(e.clientX) - b.start;
		const seconds = b.end - b.start;
		const startX = e.clientX;
		const startY = e.clientY;
		let moved = false;
		let lastX = e.clientX;
		let last = "";
		const group = GROUP_OF[b.kind];
		let cur = { start: b.start, end: b.end }; // where it is now: b is as it was when the drag began
		// Dragged up or down (coach, 17 Nov): into another row of its own kind, or a new one under them, only if that
		// row is free for its whole time. Nothing already in a row ever moves (lib/lane-rows.ts).
		const changeRow = (clientY: number) => {
			const el = scrollRef.current;
			const me = rowMemo.get(b.id);
			if (resize || keepRow || !el || !me) return;
			const y = clientY - el.getBoundingClientRect().top + el.scrollTop - height;
			const row = Math.max(0, Math.min(lane.rowCount[group], Math.floor(y / LANE_ROW) - lane.firstRow[group]));
			if (row === me.row || !rowIsFree(rowMemo, b.id, group, row, cur)) return;
			rowMemo.set(b.id, { ...me, row });
			setRowsVersion((v) => v + 1);
		};
		// A clip's edges trim it (coach 19 Nov): its start edge moves the second of the clip it plays from along with it,
		// so what stays keeps its place; neither edge goes past the clip's real start or end. A clip already shown longer
		// than it lasts (its last picture held, before Trim) keeps that length.
		const clip = b.clip;
		const length = clip ? clipLengths[clip.file] : undefined;
		const earliest = clip ? b.start - clip.from : -Infinity;
		const latest = clip && length ? Math.max(b.end, b.start + length - clip.from) : Infinity;
		// The start edge never passes the clip's last picture (agent review 19 Nov: past it, the final video had no picture).
		const startMost = clip && length ? b.start + length - CLIP_LAST - clip.from : Infinity;
		const round2 = (n: number) => Math.round(n * 100) / 100;
		// Along the timeline: it stops at the strip next to it in its row, never over it.
		const place = (clientX: number) => {
			const at = outAt(clientX);
			const want =
				resize === "end"
					? { end: Math.min(at, latest) }
					: resize === "start"
						? { start: Math.min(Math.max(at, earliest), startMost) }
						: { start: Math.max(0, at - grab), end: Math.max(0, at - grab) + seconds };
			const patch: ItemPatch = fitInRow(rowMemo, b.id, cur, want, total);
			// fitInRow rounds to tenths: a start rounded to before the clip's first second is put back on it (agent review 19 Nov).
			if (clip && resize === "start" && patch.start !== undefined && patch.start < earliest) patch.start = earliest;
			if (clip && resize === "start" && patch.start !== undefined) patch.clipFrom = Math.max(0, round2(clip.from + patch.start - b.start));
			const key = JSON.stringify(patch);
			if (key === last) return; // nothing new: no save, no Undo step
			last = key;
			cur = { ...cur, ...patch };
			// Only the strip and this note move while dragging: the preview's clip stays where it is (start and clipFrom
			// move together), so nothing is decoded until the drag ends (coach 19 Nov: no stutter).
			if (clip && resize) setTrimNote({ id: b.id, side: resize, at: resize === "start" ? (patch.clipFrom ?? clip.from) : clip.from + cur.end - cur.start });
			changeItem(b, patch);
		};
		const move = (ev: globalThis.PointerEvent) => {
			lastX = ev.clientX;
			if (!moved && Math.hypot(ev.clientX - startX, ev.clientY - startY) < DRAG_PX) return;
			moved = true;
			changeRow(ev.clientY);
			place(ev.clientX);
		};
		// Held near an edge of the timeline, it scrolls on by itself, so a strip can be dragged further than the
		// screen shows (coach, 17 Nov: long drags could not be done).
		follow.current = false;
		let frame = 0;
		const edgeScroll = () => {
			const el = scrollRef.current;
			if (el && moved) {
				const box = el.getBoundingClientRect();
				const step = lastX < box.left + SCROLL_EDGE_PX ? -1 : lastX > box.right - SCROLL_EDGE_PX ? 1 : 0;
				if (step) {
					const before = el.scrollLeft;
					el.scrollLeft += step * SCROLL_SPEED_PX;
					if (el.scrollLeft !== before) place(lastX);
				}
			}
			frame = requestAnimationFrame(edgeScroll);
		};
		frame = requestAnimationFrame(edgeScroll);
		const stop = () => {
			cancelAnimationFrame(frame);
			follow.current = true;
			window.removeEventListener("pointermove", move);
			window.removeEventListener("pointerup", stop);
			window.removeEventListener("pointercancel", stop);
			setTrimNote(null);
			setPickedItem(b.id);
			setMulti([]);
			setSelection(null);
			if (moved) return;
			if (b.kind === "banner") onOpenBanners(b.id);
			else if (b.kind === "graphic") onOpenGraphics(b.id);
			else if (b.kind === "frame") onOpenFrame(b.id);
			else if (b.kind === "layout") onOpenLayout(b.id);
			else onOpenCutout(b.id);
			// Into it, not at its very start where it is still fading in (coach, 17 Nov), and not moved at all if the
			// playhead is already well inside it.
			onSeek(toSource(spotInside(b.start, b.end, toOutSeconds(timeRef.current ?? 0, segments))));
		};
		window.addEventListener("pointermove", move);
		window.addEventListener("pointerup", stop);
		window.addEventListener("pointercancel", stop);
	};
	// The group dragged by one of its strips: all slide by the same time, as far as every one of them is free (never into a
	// strip that is not in the group, never past the video's ends). Rows stay as they are.
	const startGroupDrag = (e: PointerEvent<HTMLElement>) => {
		const ids = new Set(multi);
		const members = lane.placed.map((p) => p.item).filter((i) => ids.has(i.id));
		const free = (m: LaneItem) => {
			const me = rowMemo.get(m.id);
			let from = 0;
			let to = total;
			if (!me) return { from, to };
			for (const [other, o] of rowMemo) {
				if (ids.has(other) || o.group !== me.group || o.row !== me.row) continue;
				if (o.end <= m.start + 1e-6) from = Math.max(from, o.end);
				else if (o.start >= m.end - 1e-6) to = Math.min(to, o.start);
			}
			return { from, to };
		};
		const gaps = members.map((m) => [m, free(m)] as const);
		const lo = Math.max(...gaps.map(([m, g]) => g.from - m.start));
		const hi = Math.min(...gaps.map(([m, g]) => g.to - m.end));
		const outAt = (clientX: number) => toOutSeconds(timeAt(xAt(clientX)), segments);
		const grab = outAt(e.clientX);
		const startX = e.clientX;
		let moved = false;
		let last = 0;
		const move = (ev: globalThis.PointerEvent) => {
			if (!moved && Math.abs(ev.clientX - startX) < DRAG_PX) return;
			moved = true;
			const d = lo > hi ? 0 : Math.round(Math.min(hi, Math.max(lo, outAt(ev.clientX) - grab)) * 10) / 10;
			if (d === last) return;
			last = d;
			changeMany(members.map((m) => [m, { start: Math.round((m.start + d) * 10) / 10, end: Math.round((m.end + d) * 10) / 10 }]));
		};
		const stop = () => {
			window.removeEventListener("pointermove", move);
			window.removeEventListener("pointerup", stop);
			window.removeEventListener("pointercancel", stop);
		};
		window.addEventListener("pointermove", move);
		window.addEventListener("pointerup", stop);
		window.addEventListener("pointercancel", stop);
	};
	// The buttons at the waveform's sides: to the start and to the end.
	const pieceStarts = useMemo(() => segments.map((s) => s.trim / FPS), [segments]);
	const lastSegment = segments[segments.length - 1];
	// To the start / to the end also bring the view there: paused, the view only follows the playhead while playing,
	// so the playhead went off the screen and the buttons looked dead (coach, 14 Nov).
	const showAt = (t: number) => {
		const el = scrollRef.current;
		const x = xOf(t);
		if (el && (x < el.scrollLeft || x > el.scrollLeft + el.clientWidth - 40)) el.scrollLeft = Math.max(0, x - el.clientWidth / 2);
	};
	const goTo = {
		start: () => {
			onSeek(pieceStarts[0] ?? 0);
			if (scrollRef.current) scrollRef.current.scrollLeft = 0;
		},
		end: () => {
			if (!lastSegment) return;
			const t = Math.max(0, (lastSegment.trim + lastSegment.frames) / FPS - 0.05);
			onSeek(t);
			showAt(t);
		},
	};
	// One press divides the sound and the words here. Inside a word it moves to that word's nearer edge, so no
	// word is cut in two. Pressed again on the same spot, the split goes away.
	// With a stretch picked (a sentence double-clicked, a drag, Shift+click), one press splits at both its ends, so it is a
	// piece of its own at once (coach 20 Nov: it took several presses). Never takes a Split away then.
	const wordEdge = (t: number) => {
		const word = words.find((w) => t > w.start && t < w.end);
		return Math.round((word ? (t - word.start < word.end - t ? word.start : word.end) : t) * 1000) / 1000;
	};
	// A Split dragged sideways (coach 20 Nov): shown where it goes while held, then put on the nearest word edge. A piece's
	// own subtitle height (spot) that ended or started at it moves with it. Never past the Splits beside it.
	const [splitDrag, setSplitDrag] = useState<{ from: number; to: number } | null>(null);
	const dropSplit = () => {
		const d = splitDrag;
		setSplitDrag(null);
		// Only pressed, not dragged (a double-click removes it): it stays where it is.
		if (!d || Math.abs(d.to - d.from) < 0.005) return;
		const to = wordEdge(d.to);
		if (Math.abs(to - d.from) < 0.005 || splits.some((s) => s !== d.from && Math.abs(s - to) < MIN_PICK)) return;
		const near = (a: number) => Math.abs(a - d.from) < 0.002;
		const moved = spots.map((sp) => ({ ...sp, start: near(sp.start) ? to : sp.start, end: near(sp.end) ? to : sp.end })).filter((sp) => sp.end > sp.start);
		onSplitsChange(splits.map((s) => (s === d.from ? to : s)).sort((a, b) => a - b), moved);
	};
	// A Split taken away (double-click it, or Split again on the same spot). A subtitle height that ended or began there
	// goes with it, or it would read as running on over what comes after (coach 2 Dec); with one on each side, the two
	// become one, as the first.
	const removeSplit = (at: number) => {
		const ends = spots.find((sp) => Math.abs(sp.end - at) < MIN_PICK);
		const begins = spots.find((sp) => Math.abs(sp.start - at) < MIN_PICK);
		const rest = spots.filter((sp) => sp !== ends && sp !== begins);
		onSplitsChange(splits.filter((x) => x !== at), ends && begins ? [...rest, { ...ends, end: begins.end }] : rest);
	};
	const split = () => {
		// A whole piece picked (a click, once Split) adds nothing: then it splits at the playhead, as before.
		const both = selection && addSplits(splits, [wordEdge(selection.start), selection.end < duration - MIN_PICK ? wordEdge(selection.end) : 0], MIN_PICK);
		if (both && both.length > splits.length) {
			setSelection(null);
			return onSplitsChange(both);
		}
		const t = timeRef.current ?? 0;
		const at = wordEdge(t);
		setSelection(null);
		const near = splits.find((s) => Math.abs(s - at) < MIN_PICK);
		if (near !== undefined) return removeSplit(near);
		onSplitsChange([...splits, at].sort((a, b) => a - b));
	};

	const chips = useMemo(() => makeChips(words, scriptWords, gone), [words, scriptWords, gone]);
	const zoomOn = zoomEditing; // parts can zoom even when the whole video doesn't
	const zoomAmount = zoomStyle.zoomAmount;
	const zoomAt = useMemo(() => zoomTrack(segments, noZoom, zoomStyle, zoomParts), [segments, noZoom, zoomStyle, zoomParts]);
	// The cut parts of the source, merged (for shading with Show cuts on).
	const cutSpans = useMemo(() => {
		const spans: [number, number][] = [];
		let pos = 0;
		for (const s of segments) {
			if (s.trim / FPS > pos + 0.01) spans.push([pos, s.trim / FPS]);
			pos = (s.trim + s.frames) / FPS;
		}
		if (duration > pos + 0.01) spans.push([pos, duration]);
		return spans;
	}, [segments, duration]);

	// The waveform, loaded once per video in the background.
	useEffect(() => {
		if (!audioUrl) return;
		const abort = new AbortController();
		let version = 0;
		loadPeaks(
			audioUrl,
			(data, loaded) => {
				setPeaks({ data, version: ++version });
				// All in: nothing more is coming, even where the sound ends a little before the video does.
				onPeaks?.(data, loaded >= data.length ? Infinity : loaded / PEAKS_PER_SECOND);
			},
			abort.signal,
		).catch(() => {});
		return () => abort.abort();
	}, [audioUrl, onPeaks]);

	useEffect(() => {
		const el = scrollRef.current;
		if (!el) return;
		const observer = new ResizeObserver(() => setViewWidth(el.clientWidth));
		observer.observe(el);
		return () => observer.disconnect();
	}, []);

	// Draw what is in view: ruler, waveform, shaded cuts (only the visible part, so long videos stay fast).
	const draw = useCallback(() => {
		const canvas = canvasRef.current;
		const el = scrollRef.current;
		if (!canvas || !el) return;
		const dpr = window.devicePixelRatio || 1;
		const w = el.clientWidth;
		if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(height * dpr)) {
			canvas.width = Math.round(w * dpr);
			canvas.height = Math.round(height * dpr);
			canvas.style.width = `${w}px`;
		}
		const ctx = canvas.getContext("2d");
		if (!ctx) return;
		ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
		ctx.clearRect(0, 0, w, height);
		const left = el.scrollLeft;
		const ink = getComputedStyle(canvas).color;

		// Ruler: a label every `step` seconds, at least ~70 px apart, small ticks between.
		const step = TICK_STEPS.find((s) => s * scale >= 70) ?? TICK_STEPS[TICK_STEPS.length - 1];
		const minor = step / (step >= 10 && step % 3 === 0 ? 3 : 5);
		const rulerSeconds = (x: number) => x / scale; // seconds of whichever timeline is showing
		ctx.fillStyle = ink;
		ctx.font = "10px ui-sans-serif, system-ui, sans-serif";
		ctx.textBaseline = "top";
		// Counted in whole ticks: adding up 0.4 + 0.4 + ... drifts and labels 4 s as "0:03".
		const perMajor = Math.round(step / minor);
		for (let k = Math.floor(rulerSeconds(left) / minor); k * minor * scale - left < w; k++) {
			const s = Math.round(k * minor * 1000) / 1000;
			const x = Math.round(s * scale - left) + 0.5;
			const major = k % perMajor === 0;
			ctx.globalAlpha = major ? 0.5 : 0.25;
			ctx.fillRect(x, RULER - (major ? 9 : 4), 1, major ? 9 : 4);
			if (major) {
				ctx.globalAlpha = 0.6;
				ctx.fillText(step < 1 ? clockTenths(s) : clock(s), x + 3, 2);
			}
		}
		ctx.globalAlpha = 1;

		// Shaded cuts, behind the chips and the waveform.
		if (showCuts) {
			ctx.fillStyle = "rgba(239, 68, 68, 0.14)";
			for (const [a, b] of cutSpans) {
				const x0 = a * scale - left;
				const x1 = b * scale - left;
				if (x1 < 0 || x0 > w) continue;
				ctx.fillRect(x0, CHIPS_TOP - 2, Math.max(1, x1 - x0), height - CHIPS_TOP);
			}
			// Cuts changed by hand: a thin amber bar along the bottom.
			ctx.fillStyle = "rgba(245, 158, 11, 0.9)";
			for (const h of handSpans) {
				const x0 = h.start * scale - left;
				const x1 = h.end * scale - left;
				if (x1 < 0 || x0 > w) continue;
				ctx.fillRect(x0, height - 3, Math.max(2, x1 - x0), 3);
			}
		} else {
			// The joins between kept pieces.
			ctx.fillStyle = ink;
			ctx.globalAlpha = 0.25;
			for (const s of segments) {
				const x = (s.from / FPS) * scale - left;
				if (x > 0 && x < w) ctx.fillRect(Math.round(x), WAVE_TOP, 1, wave);
			}
			ctx.globalAlpha = 1;
		}

		// Waveform: one bar per pixel, the loudest moment under it, mirrored around the middle.
		const data = peaks?.data;
		if (data) {
			let loudest = 0.05;
			for (let i = 0; i < data.length; i += 7) loudest = Math.max(loudest, data[i]);
			const mid = WAVE_TOP + wave / 2;
			const keptAt = (t: number) => segments.some((s) => t * FPS >= s.trim && t * FPS < s.trim + s.frames);
			for (let px = 0; px < w; px++) {
				const t0 = timeAt(left + px);
				const t1 = timeAt(left + px + 1);
				const a = Math.floor(Math.min(t0, t1) * PEAKS_PER_SECOND);
				const b = Math.max(a + 1, Math.floor(Math.max(t0, t1) * PEAKS_PER_SECOND));
				let v = 0;
				for (let i = a; i < b && i < data.length; i++) v = Math.max(v, data[i]);
				const h = Math.max(1, Math.min(1, v / loudest) * (wave / 2 - 2));
				ctx.fillStyle = showCuts && !keptAt(t0) ? "rgba(239, 68, 68, 0.45)" : "rgba(37, 99, 235, 0.75)";
				ctx.fillRect(px, mid - h, 1, h * 2);
			}
		} else {
			ctx.fillStyle = ink;
			ctx.globalAlpha = 0.08;
			ctx.fillRect(0, WAVE_TOP, w, wave);
			ctx.globalAlpha = 1;
		}

		// Zoom strip: sky blue as strong as the zoom at that moment, grey where zoom was turned off.
		if (zoomOn) {
			for (let px = 0; px < w; px++) {
				const t = timeAt(left + px);
				if (!segments.some((s) => t * FPS >= s.trim && t * FPS < s.trim + s.frames)) continue;
				if (noZoom.some((n) => t >= n.start && t < n.end)) ctx.fillStyle = "rgba(127, 127, 127, 0.4)";
				else ctx.fillStyle = `rgba(3, 105, 161, ${0.15 + (0.85 * (zoomAt(Math.round(toOutSeconds(t, segments) * FPS)) - 1)) / Math.max(0.01, zoomAmount - 1)})`;
				ctx.fillRect(px, ZOOM_TOP, 1, ZOOM_STRIP);
			}
		}
	}, [scale, showCuts, cutSpans, segments, peaks, timeAt, handSpans, zoomOn, zoomAmount, zoomAt, noZoom, wave, height]);

	// Zooming keeps the moment under the mouse (or the playhead) where it was.
	useLayoutEffect(() => {
		const el = scrollRef.current;
		if (el && anchor.current) {
			el.scrollLeft = xOf(anchor.current.time) - anchor.current.at;
			anchor.current = null;
		}
		draw();
	}, [draw, xOf, width]);

	const zoomTo = useCallback(
		(next: number, atX?: number) => {
			const el = scrollRef.current;
			if (!el) return;
			const at = atX ?? Math.min(el.clientWidth / 2, Math.max(0, xOf(timeRef.current ?? 0) - el.scrollLeft));
			anchor.current = { time: timeAt(el.scrollLeft + at), at };
			setPps(Math.max(fit, Math.min(MAX_PPS, next)));
		},
		[fit, xOf, timeAt, timeRef],
	);

	// The mouse wheel scrolls sideways; Ctrl (⌘) + wheel zooms.
	useEffect(() => {
		const el = scrollRef.current;
		if (!el) return;
		const onWheel = (e: WheelEvent) => {
			if (e.ctrlKey || e.metaKey) {
				e.preventDefault();
				zoomTo(scale * Math.exp(-e.deltaY / 300), e.clientX - el.getBoundingClientRect().left);
			} else if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
				e.preventDefault();
				// Over the rows of strips, when some are scrolled away: up and down through them.
				const overRows = e.clientY - el.getBoundingClientRect().top >= height && el.scrollHeight > el.clientHeight;
				if (overRows) el.scrollTop += e.deltaY;
				else el.scrollLeft += e.deltaY;
			}
		};
		el.addEventListener("wheel", onWheel, { passive: false });
		return () => el.removeEventListener("wheel", onWheel);
	}, [scale, zoomTo, height]);

	// The piece the playhead is in, once the video is Split: outlined, as the one a subtitle drag moves (coach 20 Nov).
	const [headPiece, setHeadPiece] = useState(0);
	// The playhead and the clock follow the player every frame, without redrawing React (follow: declared at the top).
	useEffect(() => {
		let frame = 0;
		const tick = () => {
			const t = timeRef.current ?? 0;
			if (splits.length) {
				const n = splits.filter((s) => s <= t).length;
				setHeadPiece((was) => (was === n ? was : n));
			}
			const x = xOf(t);
			if (headRef.current) headRef.current.style.transform = `translateX(${x}px)`;
			if (headLaneRef.current) headLaneRef.current.style.transform = `translateX(${x}px)`;
			if (timeTextRef.current) timeTextRef.current.textContent = clockTenths(showCuts ? t : toOutSeconds(t, segments));
			const el = scrollRef.current;
			if (el && playing && follow.current && (x < el.scrollLeft || x > el.scrollLeft + el.clientWidth - 40)) el.scrollLeft = x - 40;
			frame = requestAnimationFrame(tick);
		};
		frame = requestAnimationFrame(tick);
		return () => cancelAnimationFrame(frame);
	}, [xOf, showCuts, segments, playing, timeRef, splits]);

	// A strip picked in a box: scrolled into view when it is off the screen (only once per ask, so the timeline
	// can be scrolled away again).
	const revealAsk = revealed?.n;
	useEffect(() => {
		const el = scrollRef.current;
		const item = lane.placed.find((l) => l.item.id === revealed?.id)?.item;
		if (!el || !item) return;
		const x = xOf(toSource(item.start));
		if (x < el.scrollLeft || x > el.scrollLeft + el.clientWidth - 40) el.scrollLeft = Math.max(0, x - 40);
		const row = lane.placed.find((l) => l.item.id === revealed?.id)?.row ?? 0;
		const top = row * LANE_ROW;
		const room = el.clientHeight - height;
		if (top < el.scrollTop || top + LANE_ROW > el.scrollTop + room) el.scrollTop = Math.max(0, top - Math.max(0, room - LANE_ROW) / 2);
		// eslint-disable-next-line react-hooks/exhaustive-deps -- only a new ask scrolls, not every change of the lane
	}, [revealAsk]);

	// Pressing on the ruler moves the playhead (drag to scrub). Anywhere else: a click moves the
	// playhead (or, in a red cut, picks that cut), a drag picks a stretch, and an edge of the picked
	// stretch can be dragged to fine-tune it. A click on the zoom strip turns zoom off (or back on) for that piece.
	type Press = { kind: "scrub" | "pick" | "start" | "end" | "cut"; x: number; at: number; moved: boolean; cut?: [number, number]; side?: "start" | "end"; strip?: boolean; chip?: boolean; shift?: boolean };
	const press = useRef<Press | null>(null);
	const touchTap = useRef<{ x: number; y: number } | null>(null); // a finger down off every strip, not yet moved
	const xAt = (clientX: number) => {
		const el = scrollRef.current;
		return el ? clientX - el.getBoundingClientRect().left + el.scrollLeft : 0;
	};
	const nearEdge = (x: number) =>
		!selection ? null : Math.abs(x - xOf(selection.start)) <= EDGE_PX ? "start" : Math.abs(x - xOf(selection.end)) <= EDGE_PX ? "end" : null;
	// The edge of a cut under x (Show cuts on): drag it to cut a little more or less than the automatic cut.
	const cutEdgeAt = (x: number) => {
		if (!showCuts) return null;
		for (const cut of cutSpans) {
			if (Math.abs(x - cut[0] * scale) <= EDGE_PX && cut[0] > 0) return { cut, side: "start" as const };
			if (Math.abs(x - cut[1] * scale) <= EDGE_PX && cut[1] < duration) return { cut, side: "end" as const };
		}
		return null;
	};
	const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
		if ((e.target as HTMLElement).closest("button")) return;
		const el = scrollRef.current;
		if (!el) return;
		// A strip takes its own press (startItemDrag), so this one is on no strip. Not the scrollbar; a finger counts when it
		// lifts without having moved (a swipe scrolls the timeline).
		const box = el.getBoundingClientRect();
		const onBar = e.clientY - box.top >= el.clientHeight || e.clientX - box.left >= el.clientWidth;
		touchTap.current = e.pointerType === "touch" && !onBar ? { x: e.clientX, y: e.clientY } : null;
		if (e.pointerType !== "touch" && !onBar) onLeaveItem?.();
		// A press in the rows of banners, frames and layouts that misses a strip does nothing but let the strip go
		// (coach, 17 Nov: just missing a strip picked a stretch of the video, and Make this part came up instead).
		if (e.clientY - el.getBoundingClientRect().top >= height) {
			setPickedItem(null);
			// A drag over the rows rings the strips it touches (coach 3 Dec); with Shift, on top of the ones already ringed.
			marq.current = { x: xAt(e.clientX), y: e.clientY - box.top + el.scrollTop, moved: false, base: e.shiftKey ? multi : [] };
			if (!e.shiftKey) setMulti([]);
			try {
				e.currentTarget.setPointerCapture(e.pointerId);
			} catch {
				// the press still works while it stays over the timeline
			}
			return;
		}
		follow.current = false;
		try {
			e.currentTarget.setPointerCapture(e.pointerId);
		} catch {
			// the pointer is already gone: the press still works while it stays over the timeline
		}
		setPickedItem(null);
		const x = xAt(e.clientX);
		const y = e.clientY - el.getBoundingClientRect().top;
		const onRuler = y < RULER + 2;
		const grab = onRuler || nearEdge(x) ? null : cutEdgeAt(x);
		const kind = onRuler ? "scrub" : (nearEdge(x) ?? (grab ? "cut" : "pick"));
		press.current = { kind, x, at: timeAt(x), moved: false, cut: grab?.cut, side: grab?.side, strip: zoomOn && y >= ZOOM_TOP - 1 && y <= ZOOM_TOP + ZOOM_STRIP + 1, chip: y >= CHIPS_TOP && y < CHIPS_TOP + CHIPS, shift: e.shiftKey };
		if (kind === "scrub") onSeek(timeAt(x));
	};
	const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
		const m = marq.current;
		const bar = scrollRef.current;
		if (m && bar) {
			const x = xAt(e.clientX);
			const y = e.clientY - bar.getBoundingClientRect().top + bar.scrollTop;
			if (!m.moved && Math.hypot(x - m.x, y - m.y) < DRAG_PX) return;
			m.moved = true;
			const rect = { x0: Math.min(m.x, x), y0: Math.min(m.y, y), x1: Math.max(m.x, x), y1: Math.max(m.y, y) };
			setMarquee(rect);
			const hit = lane.placed
				.filter(({ item, row }) => {
					const left = xOf(toSource(item.start));
					const right = Math.max(left + 36, xOf(toSource(item.end)));
					const top = height + row * LANE_ROW;
					return left < rect.x1 && right > rect.x0 && top < rect.y1 && top + LANE_ROW - 2 > rect.y0;
				})
				.map((l) => l.item.id);
			setMulti([...new Set([...m.base, ...hit])]);
			return;
		}
		const p = press.current;
		const x = xAt(e.clientX);
		if (!p) {
			const y = e.clientY - e.currentTarget.getBoundingClientRect().top;
			e.currentTarget.style.cursor = y < RULER + 2 ? "default" : nearEdge(x) || cutEdgeAt(x) ? "ew-resize" : "";
			setOverWave(y >= WAVE_TOP && y <= WAVE_TOP + wave);
			return;
		}
		if (!p.moved && Math.abs(x - p.x) < DRAG_PX) return;
		p.moved = true;
		const t = timeAt(x);
		if (p.kind === "scrub") onSeek(t);
		else if (p.kind === "cut" && p.cut && p.side) {
			// An edge never crosses the other edge of its cut.
			const to = p.side === "start" ? Math.min(t, p.cut[1] - MIN_PICK) : Math.max(t, p.cut[0] + MIN_PICK);
			setEdge({ cut: p.cut, side: p.side, to });
		} else if (p.kind === "pick") setSelection({ start: Math.min(p.at, t), end: Math.max(p.at, t) });
		else if (selection) {
			const other = p.kind === "start" ? selection.end : selection.start;
			setSelection({ start: Math.min(other, t), end: Math.max(other, t) });
		}
	};
	const onPointerUp = (e: PointerEvent<HTMLDivElement>) => {
		const tap = touchTap.current;
		touchTap.current = null;
		if (tap && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < DRAG_PX) onLeaveItem?.();
		const m = marq.current;
		if (m) {
			marq.current = null;
			setMarquee(null);
			// One touched: it is simply picked (its box opens only when it is clicked). None: nothing is picked.
			if (multi.length === 1) {
				setPickedItem(multi[0]);
				setMulti([]);
			}
			return;
		}
		const p = press.current;
		press.current = null;
		follow.current = true;
		if (!p) return;
		if (p.kind === "cut" && p.moved) {
			if (edge) moveEdge(edge);
			setEdge(null);
			return;
		}
		if (p.moved) return setSelection((s) => (s && s.end - s.start >= MIN_PICK ? s : null));
		if (p.kind === "scrub") return;
		// Shift+click (coach, 14 Nov: dragging was hard): picks from where the playhead is (put there by the last click)
		// to here, then its edges can be dragged to adjust it.
		if (p.shift && p.kind === "pick") {
			const from = timeRef.current ?? 0;
			if (Math.abs(p.at - from) >= MIN_PICK) return setSelection({ start: Math.min(from, p.at), end: Math.max(from, p.at) });
		}
		// The zoom strip: pick the zoom part under the click (or that kept piece), then choose how it zooms.
		if (p.strip && p.kind === "pick") {
			const part = zoomParts.find((z) => p.at >= z.start && p.at < z.end) ?? noZoom.find((z) => p.at >= z.start && p.at < z.end);
			const piece = segments.find((s) => p.at * FPS >= s.trim && p.at * FPS < s.trim + s.frames);
			if (part) return setSelection({ start: part.start, end: part.end });
			if (piece) return setSelection({ start: piece.trim / FPS, end: (piece.trim + piece.frames) / FPS });
		}
		if (p.chip && chips.some((c) => !c.gone && p.at >= c.start && p.at <= c.end)) onOpenSubtitles();
		const cut = showCuts ? cutSpans.find(([a, b]) => p.at >= a && p.at < b) : undefined;
		if (cut) setSelection({ start: cut[0], end: cut[1] });
		else {
			// Once there are Splits, a click picks the whole piece, ready to Cut.
			const piece = splits.length ? pieceAt(splits, p.at, duration) : null;
			setSelection(piece ? { start: piece[0], end: piece[1] } : null);
			onSeek(p.at);
		}
	};

	// A cut edge let go: the stretch between where it was and where it is now is kept (cut shrunk)
	// or cut (cut grown). Then play across the new join, so it can be heard right away.
	const moveEdge = ({ cut: [a, b], side, to }: { cut: [number, number]; side: "start" | "end"; to: number }) => {
		const from = side === "start" ? a : b;
		if (Math.abs(to - from) < 0.01) return;
		const shrinks = side === "start" ? to > from : to < from;
		if (shrinks) onKeep(Math.min(from, to), Math.max(from, to));
		else onCut(Math.min(from, to), Math.max(from, to));
		onPlayFrom(Math.max(0, (side === "start" ? to : a) - 1.5));
	};

	// What the picked stretch holds: any of it still in the video? any of it cut?
	const picked = useMemo(() => {
		if (!selection) return null;
		const f0 = selection.start * FPS;
		const f1 = selection.end * FPS;
		let kept = 0;
		for (const s of segments) kept += Math.max(0, Math.min(f1, s.trim + s.frames) - Math.max(f0, s.trim));
		const hand = handSpans.some((h) => h.end > selection.start && h.start < selection.end);
		// How it zooms now, if all of it zooms the same way by its own choice ("off", a kind), else null.
		const own = (spans: { start: number; end: number }[]) => spans.some((n) => n.start <= selection.start + 0.001 && n.end >= selection.end - 0.001);
		const zoom: PartZoom | "off" | null = own(noZoom) ? "off" : (PART_ZOOMS.find((z) => own(zoomParts.filter((n) => n.zoom === z))) ?? null);
		const zoomOwn = [...noZoom, ...zoomParts].some((n) => n.end > selection.start && n.start < selection.end);
		return { kept: kept > 1, keptSeconds: kept / FPS, cut: f1 - f0 - kept > 1, hand, zoom, zoomOwn, seconds: selection.end - selection.start };
	}, [selection, segments, handSpans, noZoom, zoomParts]);
	const cutPicked = useCallback(() => {
		if (!selection) return;
		onCut(selection.start, selection.end);
		setSelection(null);
	}, [selection, onCut]);
	const keepPicked = () => {
		if (!selection) return;
		onKeep(selection.start, selection.end);
		setSelection(null);
	};

	// Delete / Backspace removes the picked strip, Ctrl+D (⌘D) duplicates it, Ctrl+C (⌘C) copies it, Esc lets it go.
	useEffect(() => {
		if (!pickedItem) return;
		const onKey = (e: KeyboardEvent) => {
			if ((e.target as HTMLElement | null)?.closest("input, textarea, select, [contenteditable='true']")) return;
			const item = lane.placed.find((l) => l.item.id === pickedItem)?.item;
			if (e.key === "Escape" || !item) setPickedItem(null);
			else if ((e.key === "Delete" || e.key === "Backspace") && window.getSelection()?.isCollapsed !== false) {
				e.preventDefault();
				removeItem(item);
			} else if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "d") {
				e.preventDefault(); // not the browser's bookmark
				duplicateItem(item);
			} else if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "c" && window.getSelection()?.isCollapsed !== false) {
				// Not while words are highlighted: then Ctrl+C copies the words, as always.
				e.preventDefault();
				copyItem(item);
			}
		};
		document.addEventListener("keydown", onKey);
		return () => document.removeEventListener("keydown", onKey);
	}, [pickedItem, lane, removeItem, duplicateItem, copyItem]);
	// With a group ringed: Delete asks once for all of them, Esc lets them go.
	useEffect(() => {
		if (multi.length < 2) return;
		const onKey = (e: KeyboardEvent) => {
			if ((e.target as HTMLElement | null)?.closest("input, textarea, select, [contenteditable='true']")) return;
			if (e.key === "Escape") setMulti([]);
			else if ((e.key === "Delete" || e.key === "Backspace") && window.getSelection()?.isCollapsed !== false) {
				e.preventDefault();
				setRemovingMany(lane.placed.map((p) => p.item).filter((i) => multi.includes(i.id)));
			}
		};
		document.addEventListener("keydown", onKey);
		return () => document.removeEventListener("keydown", onKey);
	}, [multi, lane]);
	// Ctrl+V (⌘V): what was copied, where the playhead is. Not while typing in a box: there it pastes text, as always.
	useEffect(() => {
		if (!copied) return;
		const onKey = (e: KeyboardEvent) => {
			if ((e.target as HTMLElement | null)?.closest("input, textarea, select, [contenteditable='true']")) return;
			if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "v") {
				e.preventDefault();
				pasteCopied();
			}
		};
		document.addEventListener("keydown", onKey);
		return () => document.removeEventListener("keydown", onKey);
	}, [copied, pasteCopied]);

	// Delete / Backspace cuts the picked stretch, Esc lets it go (not while typing or with script words highlighted).
	useEffect(() => {
		if (!selection) return;
		const onKey = (e: KeyboardEvent) => {
			if ((e.target as HTMLElement | null)?.closest("input, textarea, select, [contenteditable='true']")) return;
			if (e.key === "Escape") setSelection(null);
			else if ((e.key === "Delete" || e.key === "Backspace") && window.getSelection()?.isCollapsed !== false) {
				e.preventDefault();
				cutPicked();
			}
		};
		document.addEventListener("keydown", onKey);
		return () => document.removeEventListener("keydown", onKey);
	}, [selection, cutPicked]);

	// Shift+S or ← (coach 2 Dec): the blue line goes 2 s before the strip being worked on (or the picked stretch, or
	// where it is now), so Space plays the result at once, without dragging the tool box out of the way. Shift+S by the
	// key's place (e.code), so it works with a Thai keyboard too. ← is left to sliders, lists and the like while one is
	// in use. Afterwards nothing keeps the keyboard, or Space would press the button last used instead of playing.
	useEffect(() => {
		const onKey = (e: KeyboardEvent) => {
			if (e.ctrlKey || e.metaKey || e.altKey) return;
			const shiftS = e.shiftKey && e.code === "KeyS";
			const left = !e.shiftKey && e.key === "ArrowLeft";
			if (!shiftS && !left) return;
			const target = e.target as HTMLElement | null;
			if (target?.closest("textarea, select, [contenteditable='true'], input:not([type='range']):not([type='checkbox']):not([type='radio'])")) return;
			if (left && target?.closest("input, [role='separator'], [role='slider'], [role='radio']")) return;
			if (document.querySelector("[role='dialog'][aria-modal='true'], [role='alertdialog']")) return;
			e.preventDefault();
			const item = lane.placed.find((l) => l.item.id === pickedItem)?.item;
			const from = item ? item.start : toOutSeconds(selection ? selection.start : (timeRef.current ?? 0), segments);
			const to = toSource(Math.max(0, from - BEFORE));
			(document.activeElement as HTMLElement | null)?.blur();
			onSeek(to);
			showAt(to);
		};
		document.addEventListener("keydown", onKey);
		return () => document.removeEventListener("keydown", onKey);
	});

	// Slider position 0..100 ↔ zoom (pixels per second), on a log scale.
	const sliderMax = Math.max(fit * 1.001, MAX_PPS);
	const toSlider = (v: number) => (Math.log(v / fit) / Math.log(sliderMax / fit)) * 100;
	const fromSlider = (n: number) => fit * Math.pow(sliderMax / fit, n / 100);

	const textOf = (from: number, to: number, max = 70) => {
		const text = scriptWords
			.filter((it) => it.index >= from && it.last <= to)
			.map((it, k) => (k > 0 && it.space ? " " : "") + it.text)
			.join("");
		return text.length > max ? text.slice(0, max) + "…" : text;
	};
	const isKept = (t: { from: number; to: number }) => !gone.has(t.from) && !gone.has(t.to);
	const group = openGroup !== null ? groups[openGroup] : null;
	// The strip being worked on, shown over the sentences and the sound too (below).
	const held = selection ? undefined : lane.placed.find((l) => l.item.id === pickedItem)?.item;
	const scrollLeft = scrollRef.current?.scrollLeft ?? 0;

	useEffect(() => {
		if (openGroup === null) return;
		const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpenGroup(null);
		document.addEventListener("keydown", onKey);
		return () => document.removeEventListener("keydown", onKey);
	}, [openGroup]);

	return (
		<div className="g-time relative flex flex-col gap-1 rounded-lg border border-foreground/15 bg-background p-2 shadow-[0_-4px_16px_rgba(0,0,0,0.08)]">
			<div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-1 text-sm">
				<button
					onClick={onTogglePlay}
					className="flex h-8 w-8 items-center justify-center rounded-full bg-foreground text-background hover:opacity-80"
					aria-label={playing ? "Pause" : "Play"}
					title="Play / Pause (Space)"
				>
					{playing ? <Pause className="h-3.5 w-3.5 fill-current" aria-hidden /> : <Play className="h-3.5 w-3.5 fill-current" aria-hidden />}
				</button>
				<span className="tabular-nums text-foreground/80">
					<span ref={timeTextRef}>0:00.0</span>
					<span className="text-foreground/40"> / {clockTenths(showCuts ? duration : total)}</span>
				</span>
				<label className="flex cursor-pointer items-center gap-2 select-none" title="Show the parts that will be cut">
					<span className={`g-toggle relative inline-block h-5 w-9 rounded-full transition-colors ${showCuts ? "bg-blue-600" : "bg-foreground/25"}`}>
						<input type="checkbox" checked={showCuts} onChange={(e) => toggleCuts(e.target.checked)} className="peer sr-only" />
						<span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all ${showCuts ? "left-[18px]" : "left-0.5"}`} />
					</span>
					Show cuts
				</label>
				<button
					onClick={split}
					title="Divide the sound and words here (or at both ends of what is picked: double-click a sentence first). The outlined piece is the one whose subtitles move when you drag them."
					className="inline-flex items-center gap-1 rounded-md border border-foreground/25 px-2 py-0.5 text-xs font-medium hover:bg-foreground/5"
				>
					<Scissors className="h-3 w-3 shrink-0" aria-hidden />
					Split
				</button>
				{copyNote && (
					<span role="status" className="rounded-md bg-blue-600/10 px-2 py-0.5 text-xs text-foreground/80">
						{copyNote}
					</span>
				)}
				{multi.length > 1 && (
					<span role="status" className="rounded-md bg-blue-600/10 px-2 py-0.5 text-xs text-foreground/80">
						{multi.length} strips picked: drag one to move them all, Delete removes them, Esc lets go.
					</span>
				)}
				{selection && picked ? (
					<span className="flex items-center gap-1.5">
						<span className="text-xs tabular-nums text-foreground/60">{picked.seconds.toFixed(1)}s picked</span>
						{picked.kept && (
							<button
								onClick={cutPicked}
								className="inline-flex items-center gap-1 rounded-md bg-red-600 px-2 py-0.5 text-xs font-medium text-white hover:bg-red-700"
								title="Cut this part out of the video (Delete)"
							>
								<Scissors className="h-3 w-3 shrink-0" aria-hidden />
								Cut
							</button>
						)}
						{picked.cut && (
							<button
								onClick={keepPicked}
								className="inline-flex items-center gap-1 rounded-md border border-foreground/25 px-2 py-0.5 text-xs font-medium hover:bg-foreground/5"
								title="Put this part back in the video"
							>
								<Undo2 className="h-3 w-3 shrink-0" aria-hidden />
								Keep
							</button>
						)}
						{/* Make this part (coach, 14 Nov): a quick look at only this stretch, as the final video makes it. */}
						{onMakePart && picked.keptSeconds >= 1 && (
							<button
								onClick={() => {
									// Asked first (coach, 14 Nov): it takes a while, and the edges can still be dragged before.
									const seconds = Math.round(picked.keptSeconds * 10) / 10;
									// Always a video (MP4), whatever Make video is set to (coach 4 Dec: it is a quick look at the picture), said here.
									if (!window.confirm(`Make this part as a video (MP4, ${seconds} seconds)?

It is always a video, to check how this part looks. It takes a little while. You can keep editing meanwhile, and the whole video you made before stays.`)) return;
									onMakePart(selection.start, selection.end);
									setSelection(null);
								}}
								className="inline-flex items-center gap-1 rounded-md bg-blue-600 px-2 py-0.5 text-xs font-medium text-white hover:bg-blue-700"
								title="Make only this part as a video (MP4), to check it quickly. The whole video made before stays."
							>
								<Clapperboard className="h-3 w-3 shrink-0" aria-hidden />
								Make this part (MP4)
							</button>
						)}
						{picked.hand && (
							<button
								onClick={() => {
									onAuto(selection.start, selection.end);
									setSelection(null);
								}}
								className="inline-flex items-center gap-1 rounded-md border border-foreground/25 px-2 py-0.5 text-xs font-medium hover:bg-foreground/5"
								title="Undo the hand changes here and go back to the automatic cuts"
							>
								<RotateCcw className="h-3 w-3 shrink-0" aria-hidden />
								Auto
							</button>
						)}
						{/* How this part zooms (coach, 6 Nov: one kind for the whole video wasn't enough). */}
						{zoomOn && picked.kept && (
							<span className="flex flex-wrap items-center gap-1 rounded-md bg-sky-500/15 px-1 py-0.5" role="radiogroup" aria-label="How this part zooms">
								<ZoomIn className="h-3 w-3 shrink-0 text-sky-600" aria-hidden />
								{([...PART_ZOOMS, "off"] as const).map((z) => (
									<button
										key={z}
										role="radio"
										aria-checked={picked.zoom === z}
										onClick={() => {
											onZoomRange(selection.start, selection.end, z);
											setSelection(null);
										}}
										className={`rounded px-1.5 py-0.5 text-xs font-medium ${picked.zoom === z ? "bg-sky-700 text-white" : "hover:bg-sky-500/25"}`}
									>
										{z === "off" ? "No zoom" : ZOOM_NAMES[z]}
									</button>
								))}
								{picked.zoomOwn && (
									<button
										onClick={() => {
											onZoomRange(selection.start, selection.end, null);
											setSelection(null);
										}}
										title="Zoom here like the rest of the video"
										className="rounded px-1.5 py-0.5 text-xs hover:bg-sky-500/25"
									>
										<RotateCcw className="inline h-3 w-3" aria-hidden /> Reset
									</button>
								)}
							</span>
						)}
						<button onClick={() => setSelection(null)} className="px-1 text-foreground/50 hover:text-foreground" aria-label="Clear the selection" title="Esc">
							<X className="h-3 w-3 shrink-0" aria-hidden />
						</button>
					</span>
				) : (
					<span className="text-xs text-foreground/50" title="Drag across the timeline to cut or keep any part. Drag the edge of a red cut to cut a little more or less (to keep the end of a word). Click a red cut to pick it.">
						{cutSpans.length} cuts
						{groups.length > 0 && ` · ${groups.length} repeated ${groups.length === 1 ? "take" : "takes"}`}
					</span>
				)}
				<div className="ml-auto flex items-center gap-2">
					<button onClick={() => zoomTo(scale / 1.5)} className="rounded px-1.5 text-lg leading-none text-foreground/70 hover:text-foreground" aria-label="Zoom out">
						−
					</button>
					<input
						type="range"
						min={0}
						max={100}
						step={0.5}
						value={toSlider(scale)}
						onChange={(e) => zoomTo(fromSlider(Number(e.target.value)))}
						aria-label="Zoom"
						className="hidden w-28 accent-blue-600 sm:block"
					/>
					<button onClick={() => zoomTo(scale * 1.5)} className="rounded px-1.5 text-lg leading-none text-foreground/70 hover:text-foreground" aria-label="Zoom in">
						+
					</button>
					<button onClick={() => zoomTo(fit)} className="rounded border border-foreground/20 px-2 py-0.5 text-xs hover:bg-foreground/5" title="See the whole video">
						Fit
					</button>
					{onOriginal && (
						// In the Original it says how to get back, so it doesn't look like the edits are gone (coach, 6 Nov).
						<button
							onClick={onOriginal}
							aria-pressed={original}
							aria-label={original ? "Back to editing" : "Original"}
							title={original ? "Back to the edited video: nothing was lost" : "Original: the video before any cuts"}
							className={`inline-flex items-center gap-1 rounded p-1 text-xs ${original ? "bg-blue-600 px-2 font-medium text-white" : "text-foreground/50 hover:bg-foreground/5 hover:text-foreground"}`}
						>
							{original ? <Undo2 className="h-3.5 w-3.5" aria-hidden /> : <Film className="h-3.5 w-3.5" aria-hidden />}
							{original && "Back to editing"}
						</button>
					)}
					<button
						onClick={toggleWave}
						aria-pressed={!smallWave}
						aria-label={smallWave ? "Show the sound wave" : "Fold the sound wave"}
						title={smallWave ? "Show the sound wave" : "Fold the sound wave away: more room for the script"}
						className={`rounded p-1 ${smallWave ? "text-foreground/50 hover:bg-foreground/5 hover:text-foreground" : "bg-foreground/10 text-foreground"}`}
					>
						<AudioWaveform className="h-3.5 w-3.5" aria-hidden />
					</button>
					<button
						onClick={toggleRows}
						aria-pressed={!oneRow}
						aria-label={oneRow ? "Show more rows of strips" : "Fold the rows of strips to one"}
						title={oneRow ? "Show more rows of strips" : "Fold the rows of strips to one: more room for the script"}
						className={`rounded p-1 ${oneRow ? "text-foreground/50 hover:bg-foreground/5 hover:text-foreground" : "bg-foreground/10 text-foreground"}`}
					>
						<Rows3 className="h-3.5 w-3.5" aria-hidden />
					</button>
				</div>
			</div>

			<div className="relative">
			{/* To the start / to the end at the timeline's two sides (coach, 14 Nov: the four arrows in the middle of the
			    waveform were in the way of picking). Only while the mouse is over the waveform; always on a phone.
			    z-[5], as the Zoom button: the timeline's pinned top (sticky, z-[3], solid since 17 Nov) came later and hid them (coach 20 Nov). */}
			{!smallWave &&
				(
					[
						[SkipBack, "To the start", goTo.start, "left-8"],
						[SkipForward, "To the end", goTo.end, "right-1"],
					] as const
				).map(([Icon, name, go, side]) => (
					<button
						key={name}
						onClick={go}
						onPointerEnter={() => setOverWave(true)}
						onPointerLeave={() => setOverWave(false)}
						aria-label={name}
						title={name}
						className={`absolute ${side} z-[5] h-7 w-7 items-center justify-center rounded-full border border-foreground/15 bg-background/95 text-foreground/70 shadow hover:text-foreground max-sm:flex [@media(hover:none)]:flex ${overWave ? "flex" : "hidden"}`}
						style={{ top: WAVE_TOP + wave / 2 - 14 }}
					>
						<Icon className="h-3.5 w-3.5" aria-hidden />
					</button>
				))}
			{!smallWave && (
			<button
				onClick={onOpenZoom}
				title="Zoom"
				aria-label="Zoom"
				aria-pressed={zoomEditing}
				className={`absolute left-1 z-[5] flex h-6 w-6 items-center justify-center rounded-full text-xs shadow transition-opacity ${
					zoomEditing ? "bg-sky-700 text-white" : "bg-background/90 opacity-60 hover:opacity-100"
				}`}
				style={{ top: WAVE_TOP + wave - 26 }}
			>
				<ZoomIn className="h-3 w-3 shrink-0" aria-hidden />
			</button>
			)}
			<div
				ref={scrollRef}
				onScroll={() => {
					draw();
					if (openGroup !== null) setOpenGroup(null);
				}}
				onPointerDown={onPointerDown}
				onPointerMove={onPointerMove}
				onPointerUp={onPointerUp}
				onPointerCancel={onPointerUp}
				onPointerLeave={() => setOverWave(false)}
				onDoubleClick={(e) => {
					// Double-click a sentence to pick it.
					const t = timeAt(xAt(e.clientX));
					const chip = chips.find((c) => t >= c.start && t <= c.end && (showCuts || !c.gone));
					if (chip) setSelection({ start: chip.start, end: chip.end });
				}}
				className="relative cursor-text overflow-x-auto overflow-y-auto text-foreground select-none"
				// Room under the last row for the scrollbar and a gap, so the strips' bottom edge shows (coach, 17 Nov: was 12, too tight).
				style={{ height: height + laneShown + 24, touchAction: "pan-x" }}
			>
				<div className="relative" style={{ width, height: height + laneHeight }}>
					{/* The rows of strips in turns of two shades, so each row is easy to follow (coach 19 Nov): on the light theme
					    a smoky white and a step darker, never pure white; on the dark one the page's black and about 20% lighter. Made from the
					    theme's own ink (foreground), so they follow the Theme switch: Tailwind's dark: only follows the computer. */}
					{Array.from({ length: laneRows }, (_, r) => (
						<div
							key={`row-${r}`}
							aria-hidden
							className={`pointer-events-none absolute left-0 ${r % 2 ? "bg-foreground/[0.10]" : "bg-foreground/[0.04]"}`}
							style={{ top: height + r * LANE_ROW, width, height: LANE_ROW }}
						/>
					))}
					{/* The ruler, the script and the waveform stay put; only the rows of strips under them scroll up and down once
					    there are more than LANE_MAX_ROWS (coach, 17 Nov). Opaque, so strips scrolled up go under it. */}
					<div className="sticky top-0 z-[3] bg-background" style={{ height }}>
						<canvas ref={canvasRef} className="sticky left-0 block" style={{ height: height }} />
						{chips.map((c, i) => {
							if (c.gone && !showCuts) return null;
							const x0 = xOf(c.start);
							const x1 = xOf(c.end);
							if (x1 - x0 < 2) return null;
							return (
								<div
									key={i}
									title={c.text}
									className={`absolute truncate rounded px-1.5 text-xs leading-[26px] ${
										c.gone ? "bg-red-500/15 text-red-600/70 line-through" : "bg-emerald-300/35 text-foreground"
									}`}
									style={{ left: x0, width: x1 - x0 - 1, top: CHIPS_TOP, height: CHIPS }}
								>
									{c.text}
								</div>
							);
						})}
						{zoomOn &&
							zoomParts.map((z, i) => {
								const x0 = xOf(z.start);
								const x1 = xOf(z.end);
								if (x1 - x0 < 3) return null;
								return (
									<div
										key={`zoom${i}`}
										title={`${ZOOM_NAMES[z.zoom]}: click to change it`}
										className="pointer-events-none absolute z-[1] truncate rounded-sm border border-sky-900/70 px-1 text-[9px] leading-[14px] font-medium text-white"
										style={{ left: x0, width: x1 - x0, top: ZOOM_TOP, height: ZOOM_STRIP }}
									>
										{x1 - x0 > 28 ? ZOOM_NAMES[z.zoom] : ""}
									</div>
								);
							})}
						{/* Once Split: each piece a block over its sentences and its sound, together (coach 20 Nov), the playhead's one
						    outlined: dragging the subtitles moves that piece's only. Its subtitles' height at its foot. */}
						{splits.length > 0 &&
							[0, ...splits].map((a, i) => {
								const b = splits[i] ?? duration;
								const [x0, x1] = [xOf(a), xOf(b)];
								if (x1 - x0 < 2) return null;
								const own = spots.find((s) => a + 0.01 >= s.start && a + 0.01 < s.end)?.position;
								// Only while nothing else is picked or being edited (coach 20 Nov: a zoom part picked and the piece outlined too).
								const here = i === headPiece && !selection && !pickedItem && !zoomEditing;
								return (
									<div
										key={`piece${a}`}
										aria-hidden
										className={`pointer-events-none absolute top-0 rounded-sm ${here ? "z-[1] border-2 border-amber-500 bg-amber-400/10" : `border border-foreground/20 ${i % 2 ? "bg-foreground/[0.05]" : ""}`}`}
										style={{ left: x0, width: x1 - x0, height }}
									>
										{x1 - x0 > 60 && (
											<span className={`absolute bottom-0.5 left-1 truncate rounded px-1 text-[10px] leading-[14px] ${own !== undefined ? "bg-amber-500 font-medium text-black" : "bg-background/80 text-foreground/60"}`} style={{ maxWidth: x1 - x0 - 8 }}>
												Subtitles {own !== undefined ? `${Math.round(own * 100)}%` : subtitlePosition !== undefined ? `${Math.round(subtitlePosition * 100)}% (as the rest)` : "as the rest"}
											</span>
										)}
									</div>
								);
							})}
						{splits.map((s, i) => (
							<div key={s} className="pointer-events-none absolute top-0 z-[1] w-0.5 bg-amber-500" style={{ left: xOf(splitDrag?.from === s ? splitDrag.to : s), height }}>
								{/* Grab the line to move the Split (dropSplit); double-click it to remove it. No × on it (coach 2 Dec:
								    pressed by mistake, and a height then seemed to run on to the end). */}
								<div
									title="A Split: drag to move it, double-click to remove it"
									className="group pointer-events-auto absolute top-0 bottom-0 -left-2 flex w-[18px] cursor-ew-resize touch-none justify-center"
									onPointerDown={(e) => {
										e.stopPropagation();
										e.currentTarget.setPointerCapture(e.pointerId);
										follow.current = false;
										setSplitDrag({ from: s, to: s });
									}}
									onPointerMove={(e) => {
										e.stopPropagation();
										if (splitDrag?.from !== s) return;
										const [lo, hi] = [(splits[i - 1] ?? 0) + MIN_PICK, (splits[i + 1] ?? duration) - MIN_PICK];
										setSplitDrag({ from: s, to: Math.min(hi, Math.max(lo, timeAt(xAt(e.clientX)))) });
									}}
									onPointerUp={(e) => {
										e.stopPropagation();
										follow.current = true;
										dropSplit();
									}}
									onPointerCancel={() => setSplitDrag(null)}
									onDoubleClick={(e) => {
										e.stopPropagation();
										removeSplit(s);
									}}
								>
									<span aria-hidden className="mt-px flex h-4 w-3.5 items-center justify-center rounded-sm bg-amber-500 text-black group-hover:bg-amber-400">
										<GripVertical className="h-3 w-3" />
									</span>
								</div>
							</div>
						))}
						{/* The strip being worked on, over the sentences and the sound as well (coach 2 Dec: easier to see, hold and
						    move): its stretch tinted, a wide grip at each end, and a tab at the top that moves it. */}
						{held &&
							(() => {
								const x0 = xOf(toSource(held.start));
								const x1 = Math.max(x0 + 24, xOf(toSource(held.end)));
								const look = lookOf(held);
								return (
									<div className={`pointer-events-none absolute z-[1] rounded-sm ring-2 ${look.ring}`} style={{ left: x0, width: x1 - x0, top: CHIPS_TOP - 3, height: height - CHIPS_TOP + 2 }}>
										<span aria-hidden className={`absolute inset-0 opacity-20 ${look.edge}`} />
										<button
											onPointerDown={(e) => startItemDrag(e, held, false, true)}
											title={`Drag to move ${held.label}`}
											aria-label={`Move ${held.label}`}
											className="pointer-events-auto absolute bottom-0.5 left-1/2 flex max-w-[calc(100%-1.5rem)] -translate-x-1/2 cursor-grab touch-none items-center gap-1 rounded bg-foreground px-1.5 text-[10px] leading-4 whitespace-nowrap text-background active:cursor-grabbing"
										>
											<GripVertical className="h-3 w-3 shrink-0" aria-hidden />
											<span className="truncate">{held.subAt !== undefined ? `Subtitles here ${Math.round(held.subAt * 100)}%` : held.label}</span>
										</button>
										{(["start", "end"] as const).map((side) => (
											<button
												key={side}
												onPointerDown={(e) => startItemDrag(e, held, side, true)}
												title={`Drag the ${side} of ${held.label}`}
												aria-label={`Drag the ${side} of ${held.label}`}
												className={`pointer-events-auto absolute top-1/2 flex h-9 w-3 -translate-y-1/2 cursor-ew-resize touch-none items-center justify-center rounded ${look.edge} shadow ring-1 ring-white/70`}
												style={side === "start" ? { left: -7 } : { right: -7 }}
											>
												<span className="h-4 w-px bg-white" aria-hidden />
											</button>
										))}
									</div>
								);
							})()}
						{groups.map((g, i) => {
							const kept = g.takes.find(isKept) ?? g.takes[g.takes.length - 1];
							const x = xOf(words[kept.from].start);
							return (
								<button
									key={i}
									onClick={() => setOpenGroup(openGroup === i ? null : i)}
									title={`This was said ${g.takes.length} times. Click to pick the take to keep.`}
									className={`absolute z-[1] flex h-5 w-5 -translate-x-1/2 items-center justify-center rounded-full text-[11px] shadow ${
										openGroup === i ? "bg-amber-500 text-white" : "bg-amber-400 text-black hover:bg-amber-500"
									}`}
									style={{ left: Math.max(10, x), top: 1 }}
								>
									<Repeat2 className="h-3 w-3 shrink-0" aria-hidden />
								</button>
							);
						})}
						{edge && (
							<div
								className={`pointer-events-none absolute z-[1] border-blue-600 ${
									(edge.side === "start" ? edge.to > edge.cut[0] : edge.to < edge.cut[1]) ? "bg-emerald-500/30" : "bg-red-500/35"
								} ${edge.side === "start" ? "border-l-2" : "border-r-2"}`}
								style={{
									left: Math.min(edge.to, edge.side === "start" ? edge.cut[0] : edge.cut[1]) * scale,
									width: Math.max(2, Math.abs(edge.to - (edge.side === "start" ? edge.cut[0] : edge.cut[1])) * scale),
									top: CHIPS_TOP - 3,
									height: height - CHIPS_TOP + 3,
								}}
							/>
						)}
						{selection && (
							<div
								className="pointer-events-none absolute z-[1] rounded-sm border-x-2 border-blue-600 bg-blue-500/20"
								style={{
									left: xOf(selection.start),
									width: Math.max(2, xOf(selection.end) - xOf(selection.start)),
									top: CHIPS_TOP - 3,
									height: height - CHIPS_TOP + 3,
								}}
							>
								{/* Handles at its edges, so it is plain they can be dragged to adjust it (nearEdge grabs them). */}
								{[-1, 1].map((side) => (
									<span
										key={side}
										className="absolute top-1/2 h-6 w-2 -translate-y-1/2 rounded-sm bg-blue-600"
										style={side < 0 ? { left: -5 } : { right: -5 }}
									/>
								))}
							</div>
						)}
						<div ref={headRef} className="pointer-events-none absolute top-0 left-0 z-[2]" style={{ height: height }}>
							<div className="absolute -left-[5px] top-0 h-0 w-0 border-x-[5px] border-t-[7px] border-x-transparent border-t-blue-600" />
							<div className="absolute -left-px top-0 h-full w-0.5 bg-blue-600" />
						</div>
					</div>
					{lane.placed.map(({ item: b, row }) => {
						const x0 = xOf(toSource(b.start));
						const x1 = Math.max(x0 + 36, xOf(toSource(b.end))); // room for both ends and a bit to grab
						const picked = pickedItem === b.id;
						const ringed = picked || multi.includes(b.id);
						const look = lookOf(b);
						return (
							<div
								key={`${b.kind}-${b.id}`}
								className={`absolute ${trimNote?.id === b.id ? "z-[4]" : "z-[1]"} flex rounded ${ringed ? `ring-[3px] ${look.ring} ring-offset-1 ring-offset-background` : ""}`}
								style={{ left: x0, width: x1 - x0 - 1, top: height + row * LANE_ROW, height: LANE_ROW - 2 }}
							>
								{/* Ends 10 px wide with a grip line, so they can be found and held (coach, 17 Nov: 6 px was too fiddly). */}
								{/* While a clip's edge is dragged: the second of the clip at that edge (Trim, coach 19 Nov). */}
								{trimNote?.id === b.id && (
									<span
										className="pointer-events-none absolute -top-5 z-[3] rounded bg-foreground px-1 text-[10px] leading-4 whitespace-nowrap text-background tabular-nums"
										style={trimNote.side === "start" ? { left: 0 } : { right: 0 }}
									>
										Clip {trimNote.at.toFixed(2)} s
									</span>
								)}
								{/* "Drag to trim" / "Drag to move" (coach 19 Nov). On a clip the start edge trims its start too. */}
								<button onPointerDown={(e) => startItemDrag(e, b, "start")} aria-label={`Trim the start of ${b.label}`} title={b.clip ? "Drag to trim (the start of the clip)" : "Drag to trim"} className={`flex ${picked ? "w-3.5" : "w-2.5"} shrink-0 cursor-ew-resize touch-none items-center justify-center rounded-l ${look.edge}`}>
									<span className="h-3 w-px bg-white/80" aria-hidden />
								</button>
								<button
									onPointerDown={(e) => startItemDrag(e, b, false)}
									title={`Drag to move. ${b.label} (${look.name}): click to pick it (Delete removes it, Ctrl+D duplicates it, Ctrl+C copies it)`}
									className={`min-w-0 flex-1 cursor-grab touch-none truncate px-1.5 text-left text-xs leading-[26px] ${look.ink ?? "text-foreground"} active:cursor-grabbing ${picked ? look.picked : look.body}`}
								>
									{b.subAt !== undefined && <span className="mr-1 rounded-sm bg-background/85 px-1 text-[9px] font-medium text-foreground" title="This has its own subtitle height">Sub {Math.round(b.subAt * 100)}%</span>}
									{b.label}
								</button>
								{picked && (
									<button
										onPointerDown={(e) => e.stopPropagation()}
										onClick={() => duplicateItem(b)}
										aria-label={`Duplicate ${b.label}`}
										title={`Duplicate this ${look.name} (Ctrl+D)`}
										className="flex w-4 shrink-0 items-center justify-center bg-blue-600 text-white hover:bg-blue-700"
									>
										<Copy className="h-2.5 w-2.5" aria-hidden />
									</button>
								)}
								{picked && (
									<button
										onPointerDown={(e) => e.stopPropagation()}
										onClick={() => removeItem(b)}
										aria-label={`Remove ${b.label}`}
										title={`Remove this ${look.name} (Delete)`}
										className="flex w-4 shrink-0 items-center justify-center bg-red-600 text-white hover:bg-red-700"
									>
										<X className="h-2.5 w-2.5" aria-hidden />
									</button>
								)}
								<button onPointerDown={(e) => startItemDrag(e, b, "end")} aria-label={`Trim the end of ${b.label}`} title={b.clip ? "Drag to trim (the end of the clip)" : "Drag to trim"} className={`flex ${picked ? "w-3.5" : "w-2.5"} shrink-0 cursor-ew-resize touch-none items-center justify-center rounded-r ${look.edge}`}>
									<span className="h-3 w-px bg-white/80" aria-hidden />
								</button>
							</div>
						);
					})}
					{marquee && <div aria-hidden className="pointer-events-none absolute z-[5] border border-blue-600 bg-blue-600/15" style={{ left: marquee.x0, top: marquee.y0, width: marquee.x1 - marquee.x0, height: marquee.y1 - marquee.y0 }} />}
					{/* The playhead and the picked stretch's edges carried on down through every row of strips, so a strip's
					    edge can be lined up with them (coach 20 Nov). */}
					{laneRows > 0 && (
						<div ref={headLaneRef} aria-hidden className="pointer-events-none absolute left-0 z-[2] -ml-px w-0.5 bg-blue-600/70" style={{ top: height, height: laneHeight }} />
					)}
					{laneRows > 0 &&
						(selection ? [selection.start, selection.end] : held ? [toSource(held.start), toSource(held.end)] : []).map((t, k) => (
							<div key={`edge${k}`} aria-hidden className="pointer-events-none absolute z-[2] border-l border-dashed border-blue-600/80" style={{ left: xOf(t), top: height, height: laneHeight }} />
						))}
				</div>
			</div>
			</div>

			{laneRows > 1 && (
				<span
					role="separator"
					aria-orientation="horizontal"
					aria-label="Drag to show more or fewer rows of strips"
					title="Drag down to see more rows at once, up for fewer"
					onPointerDown={startRowsDrag}
					className="absolute right-0.5 bottom-0.5 z-[6] flex h-4 w-4 cursor-ns-resize touch-none items-end justify-end text-foreground/50 hover:text-foreground"
				>
					<svg viewBox="0 0 10 10" className="h-3 w-3" aria-hidden>
						<path d="M9 2 2 9M9 6 6 9" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" fill="none" />
					</svg>
				</span>
			)}
			{group && openGroup !== null && (
				<div
					className="absolute bottom-full z-10 mb-2 w-[min(28rem,calc(100%-1rem))] rounded-lg border border-foreground/15 bg-background p-3 shadow-xl"
					style={{ left: Math.max(8, Math.min(viewWidth - 300, xOf(words[group.takes[0].from].start) - scrollLeft)) }}
				>
					<div className="mb-2 flex items-center gap-2">
						<p className="flex-1 text-sm font-medium">Said {group.takes.length} times. Which take do you keep?</p>
						<button onClick={() => setOpenGroup(null)} className="text-foreground/50 hover:text-foreground" aria-label="Close">
							<X className="h-3 w-3 shrink-0" aria-hidden />
						</button>
					</div>
					<ul className="flex flex-col gap-1">
						{group.takes.map((t, k) => {
							const kept = isKept(t);
							return (
								<li key={k} className={`flex items-center gap-2 rounded-md p-1.5 text-sm ${kept ? "bg-emerald-500/15" : ""}`}>
									<button
										onClick={() => onListen(t.from, t.to)}
										className="shrink-0 rounded-full border border-foreground/20 px-2 py-0.5 text-xs hover:bg-foreground/5"
										title="Listen to this take"
									>
										▶
									</button>
									<span className="shrink-0 text-xs font-medium text-foreground/60">Take {k + 1}</span>
									<span className={`min-w-0 flex-1 truncate ${kept ? "" : "text-foreground/50"}`} title={textOf(t.from, t.to, 500)}>
										{textOf(t.from, t.to)}
									</span>
									{kept ? (
										<span className="shrink-0 text-xs font-medium text-(--ok)">Keeping</span>
									) : (
										<button
											onClick={() => onPickTake(group, k)}
											className="shrink-0 rounded-md bg-blue-600 px-2 py-0.5 text-xs font-medium text-white hover:bg-blue-700"
										>
											Use this
										</button>
									)}
								</li>
							);
						})}
					</ul>
					<p className="mt-2 text-xs text-foreground/50">The takes you don&apos;t keep are cut. Ctrl+Z undoes.</p>
				</div>
			)}
			{removingMany && (
				<ConfirmDelete
					name={`these ${removingMany.length} strips`}
					onCancel={() => setRemovingMany(null)}
					onConfirm={() => {
						changeMany(removingMany.map((i) => [i, null]));
						setRemovingMany(null);
						setMulti([]);
					}}
				/>
			)}
			{removing && (
				<ConfirmDelete
					name={`"${removing.label}"`}
					onCancel={closeRemoving}
					onConfirm={() => {
						changeItem(removing, null);
						closeRemoving();
					}}
				/>
			)}
		</div>
	);
}
