"use client";

import { AlignCenter, AlignLeft, AlignRight, ArrowDown, ArrowLeft, ArrowUp, ChevronRight, Copy, Droplets, ImagePlus, Moon, Trash2, Type, User } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { BACKDROP, BEHIND, BEHIND_BAR, BEHIND_FX, type BehindFront, type BehindFx, type BehindSpeed, type BehindText, canBeInsert, cleanBehindText, cleanInsertName, covered, type CutoutLayers, FRONT, INSERT, type Insert, insertName, keptWindows } from "@/lib/behind";
import { clock, CUTOUT_ON, type CutoutTier, newSeconds, slowSeconds, type Window } from "@/lib/cutout";
import { EDGE_COLORS, FONTS, type FontId, type Format, outputSize, TEXT_COLORS } from "@/lib/subtitle-style";
import { useMediaRatio } from "@/lib/use-media-ratio";
import type { Segment } from "@/lib/timeline";
import { type useCutout, waitLabel } from "@/lib/use-cutout";
import { Confirm, ConfirmDelete } from "./ConfirmDelete";
import { startMotion } from "@/lib/bg-motion";
import { BgMotionControl } from "./BgMotionControl";
import { ClipSound } from "./ClipSound";
import { ClipTrim } from "./ClipTrim";
import { TransitionCard } from "./FadeSwitches";
import { AppearanceCard } from "./AppearanceCard";
import { TextSample } from "./AppearanceSamples";
import { SubtitlesCard, type SubtitlesHere } from "./SubtitlesCard";
import { FontField } from "./FontField";
import { fontChoice, ownValue, useMyFonts } from "@/lib/use-my-fonts";
import { newClipSound } from "@/lib/clip-sound";
import { FinePart, FineTune, TabGroup, ToolGroup } from "./ToolGroup";
import { type Clock, FINAL_CLOCK, ON_TIMELINE, rangeText, TimeRange } from "./TimeField";
import { ViewSwitch, useListView } from "./ViewSwitch";
import { addToLibrary, clipLength, hasClearParts, type LibraryItem } from "@/lib/media-library";
import { FilePicker, PickedFile, useLibrary } from "./FilePicker";
import { duplicateOf, layerPlace, moveLayer } from "@/lib/layers";

type Props = {
	focus: string | null; // the layer just clicked on the timeline: open it here
	fresh: number; // goes up when the box should show its main view again
	layers: CutoutLayers;
	onChange: (layers: CutoutLayers) => void;
	cutout: ReturnType<typeof useCutout>;
	segments: Segment[];
	now: () => number; // where the preview is, seconds of the final video
	total: number; // length of the final video, seconds
	videoUrl: string | null; // the preview copy, which Fast and Balanced read on this device
	thai: boolean; // Thai video: only fonts with Thai letters
	onReveal?: (id: string, start: number) => void; // show it: the blue line to its start, its strip picked on the timeline
	ruler?: Clock; // the timeline ruler's clock, for the times shown here
	onPickImported?: (item: LibraryItem) => void; // a file already in Import, into Pic/Clip without uploading it again (coach 15 Nov)
	onUploading?: (busy: boolean, added?: boolean) => void; // the Import button's dot (ScriptView), as the Import box's uploads
	subtitles?: SubtitlesHere; // the subtitles' height while a text or picture shows (SubtitlesCard)
	format?: Format; // the video's shape: a picture's Size goes up to just filling the screen
};

const round = (n: number) => Math.round(n * 10) / 10;
const INSERT_ACCEPT = "image/jpeg,image/png,image/webp,image/gif,video/mp4,video/quicktime";

// Chosen before cutting out (coach, 9 Nov): Fast and Normal run on the customer's device and cost no GPU, Slow on ours.
// In the code they stay fast, balanced and best; people see these names.
const oneQuality = CUTOUT_ON.length === 1; // nothing to choose: no cards, no Change quality
const TIERS: Record<CutoutTier, { name: string; card: string; note: string }> = {
	fast: { name: "Fast", card: "Fast", note: "Ready in about the length of the video" },
	balanced: { name: "Normal", card: "Normal", note: "Cleaner edges. A few minutes for each minute" },
	best: { name: "Slow", card: "Slow (High Quality)", note: "Finest hair and edges. Close the page if you like" },
};
// The ways a text arrives, as the Appearance card names them (BEHIND_FX's ids).
const FX_BUTTONS: Record<BehindFx, { name: string; note: string }> = {
	fade: { name: "Rise", note: "Rises into place" },
	burst: { name: "Burst", note: "Bursts out from behind you" },
	drop: { name: "Drop", note: "Drops in and slams down" },
	pulse: { name: "Heartbeat", note: "Beats while it shows" },
	slide: { name: "Slide in", note: "Slides in fast and stops; the words follow a bar" },
	unroll: { name: "Unroll", note: "Opens from the left, like a scroll" },
	runLeft: { name: "Run left", note: "Runs from right to left all the time it shows" },
	runRight: { name: "Run right", note: "Runs from left to right all the time it shows" },
};
const ALIGNS = [
	[undefined, AlignCenter, "Center"],
	["left", AlignLeft, "Left"],
	["right", AlignRight, "Right"],
] as const;
const FRONT_CHOICES: [BehindFront | undefined, string][] = [
	[undefined, "Off"],
	["ghost", "See-through"],
	["outline", "Outline"],
];
const SPEEDS: [BehindSpeed, string][] = [
	["fast", "Fast"],
	["normal", "Normal"],
	["slow", "Slow"],
];

// The editor's Cutout box: big text behind the speaker, and pictures or clips behind a smaller speaker.
// The speaker is cut out on a GPU only for the parts these cover, once they are where they should be
// (Cut out the speaker); moving one outside those parts asks for it again.
// A text with no words: a Topics list's Make room, the speaker made smaller while the list shows (TopicsControls).
const ROOM_NAME = "You smaller for a Topics list";

export function CutoutControls({ layers, onChange, cutout, segments, now, total, videoUrl, thai, focus, fresh, onReveal, onPickImported, onUploading, ruler = FINAL_CLOCK, subtitles, format }: Props) {
	const [open, setOpen] = useState<string | null>(focus);
	// A new layer clicked on the timeline opens here (set while drawing, not in an effect).
	const [focused, setFocused] = useState(focus);
	// Two lists instead of one long mixed one (coach, 9 Nov).
	const [tab, setTab] = useState<"text" | "inserts">(layers.inserts.some((i) => i.id === focus) || (!layers.texts.length && layers.inserts.length) ? "inserts" : "text");
	// Pic & Clip lists what is on the video, as the other boxes do; the list makes way while the choices to add one are
	// open (coach 15 Nov: one thing at a time).
	const [adding, setAdding] = useState(false);
	const [pane, setPane] = useState<"text" | "you">("text"); // an open text's settings: the words themselves, or you (and what is behind)
	if (focus !== focused) {
		setFocused(focus);
		setOpen(focus);
		if (layers.inserts.some((i) => i.id === focus)) {
			setTab("inserts");
			setAdding(false);
		}
		else if (layers.texts.some((t) => t.id === focus)) setTab("text");
	}
	const [removing, setRemoving] = useState<{ name: string; remove: () => void } | null>(null);
	const myFonts = useMyFonts(); // own fonts for the words, as banners have
	const closeRemoving = useCallback(() => setRemoving(null), []);
	const [askSlow, setAskSlow] = useState(false);
	const closeAskSlow = useCallback(() => setAskSlow(false), []);
	const [changing, setChanging] = useState(false); // once cut out, the three qualities fold away until asked for
	const [uploading, setUploading] = useState<number | null>(null); // percent sent, null: not uploading
	const [notice, setNotice] = useState("");
	// The choices to add one: asked for again each time they are opened (a file may have just gone in).
	const [library, reloadLibrary] = useLibrary();
	const choices = library && library.filter((i) => canBeInsert(i.file));
	const toggleAdd = () => {
		if (!adding) reloadLibrary();
		setAdding(!adding);
	};

	const [choice, setPicked] = useState<CutoutTier>(CUTOUT_ON[0]);
	// A quality this device can't run is never the one picked.
	const canRun = (id: CutoutTier) => CUTOUT_ON.includes(id) && (id === "best" || cutout.support[id]);
	const picked: CutoutTier = canRun(choice) ? choice : (CUTOUT_ON.find(canRun) ?? CUTOUT_ON[0]);
	const whole: Window[] = keptWindows(segments);
	const cutOut = cutout.status === "done";
	const ready = cutOut && covered(whole, cutout.windows);
	// covered, not newSeconds === 0: the kept video runs a tenth of a second past the end, the server's windows stop at it.
	const slowWindows = cutout.saved.best ?? [];
	const bestCost = covered(whole, slowWindows) ? 0 : newSeconds(whole, slowWindows);
	// Already made for this video and not the one in use: switching is a moment, and free.
	const isSaved = (id: CutoutTier) => whole.length > 0 && !(cutOut && cutout.tier === id) && covered(whole, cutout.saved[id] ?? []);
	const pickedSaved = isSaved(picked);
	const bestLeft = Math.max(0, cutout.best.limit - cutout.best.used);
	const tooMuch = picked === "best" && !cutout.best.unlimited && bestCost > bestLeft + 0.05;
	const same = cutOut && ready && picked === cutout.tier; // the same quality over the same video gives the same result
	const wait = waitLabel(cutout);
	const go = () => {
		setChanging(false);
		cutout.start(whole, picked, videoUrl);
	};
	const slowPart = cutout.timeLeft !== null ? Math.min(0.95, Math.max(0, 1 - cutout.timeLeft / slowSeconds(cutout.windows))) : 0;

	const setTexts = (texts: BehindText[]) => onChange({ ...layers, texts });
	const setInserts = (inserts: Insert[]) => onChange({ ...layers, inserts });
	const updateText = (id: string, patch: Partial<BehindText>) => setTexts(layers.texts.map((t) => (t.id === id ? { ...t, ...patch } : t)));
	const updateInsert = (id: string, patch: Partial<Insert>) => setInserts(layers.inserts.map((i) => (i.id === id ? { ...i, ...patch } : i)));
	// The first time you are made smaller over the video itself, it is blurred and darkened for you: at full strength you
	// would be seen twice. The sliders beside it change that.
	const SHRUNK_DIM = 0.35; // darker than Blur background's own: the full-size you behind has to step back
	const softened = (layer: { dim?: number; blur?: number; speakerScale?: number }, scale: number) =>
		scale !== 1 && (layer.speakerScale ?? 1) === 1 && layer.dim === undefined && layer.blur === undefined ? { blur: BACKDROP.blurry.blur, dim: SHRUNK_DIM } : {};
	const startAt = () => round(Math.min(now(), Math.max(0, total - 1)));

	// look: a template, Darken background or Blur background (coach, 12 Nov). It is a text like any other, with its backdrop set.
	function addText(look: Partial<BehindText> = {}) {
		const start = startAt();
		const text: BehindText = {
			id: crypto.randomUUID(),
			text: "HELLO", // every sample in English (coach 2 Dec)
			start,
			end: round(Math.min(total, start + BEHIND.seconds)),
			font: thai ? "kanit" : "anton",
			size: BEHIND.size.start,
			color: "#FFFFFF",
			stroke: 8,
			strokeColor: "#000000",
			fx: "burst",
			speed: "normal",
			y: BEHIND.y,
			...look,
		};
		setOpen(text.id);
		setTexts([...layers.texts, text]); // on top of the others (lib/layers.ts)
		onReveal?.(text.id, text.start);
	}

	// Change (coach 26 Nov): another picture or clip in the same place. When it shows, its layer, and the picture's size
	// and place stay; a clip starts from its first second again.
	const [changingFile, setChangingFile] = useState<string | null>(null); // the picture or clip whose choices are open
	const [swapping, setSwapping] = useState<number | null>(null); // percent sent of a file uploaded to take its place
	// Back to the main view (ScriptView's startFresh), set while drawing, as for focus.
	const [seenFresh, setSeenFresh] = useState(fresh);
	if (fresh !== seenFresh) {
		setSeenFresh(fresh);
		setOpen(null);
		setAdding(false);
		setChangingFile(null);
		setChanging(false);
	}
	function changeFile(list: Insert[], put: (inserts: Insert[]) => void, id: string, item: LibraryItem) {
		const old = list.find((i) => i.id === id);
		if (!old || old.file === item.file) return;
		// A name the person typed stays; one that came from the old file follows the new file.
		const bare = (name: string) => cleanInsertName(name.replace(/\.[^.]+$/, ""));
		const was = library?.find((i) => i.file === old.file)?.name;
		const typed = old.name && !(was && bare(old.name) === bare(was));
		const clear = item.media === "image" && Boolean(item.clear);
		// Another file starts as all of it, in the middle (picFit, coach 4 Dec), as a new one does.
		const next: Insert = { ...old, kind: item.media, file: item.file, clipFrom: undefined, seeThrough: clear, picFit: true, picScale: 1, picX: 0, picY: 0, picRotate: 0, name: typed ? old.name : bare(item.name) || undefined };
		// With or without see-through parts, "hidden" and the speaker's place mean something else: as for a new one.
		if (clear !== Boolean(old.seeThrough)) Object.assign(next, { hidden: false, speakerScale: clear ? 1 : INSERT.scale.start, speakerX: clear ? 0.5 : 0.25, speakerLift: 0 });
		if (item.media === "image") Object.assign(next, { volume: undefined, muted: undefined });
		else if (old.kind !== "video") Object.assign(next, newClipSound("video"));
		put(list.map((i) => (i.id === id ? next : i)));
	}
	// A file just uploaded, added to the video where the preview is.
	function placeInsert(item: LibraryItem, clipSeconds: number | null, seeThrough: boolean, fileName: string) {
		if (layers.inserts.length >= BEHIND.maxItems) return setNotice(`That's the most pictures and clips one video can have. ${fileName} is in My files.`);
		const start = startAt();
		const seconds = Math.min(clipSeconds ?? BEHIND.seconds, total - start);
		const insert: Insert = { ...newClipSound(item.media), id: crypto.randomUUID(), kind: item.media, file: item.file, start, end: round(start + Math.max(0.5, seconds)), speakerScale: seeThrough ? 1 : INSERT.scale.start, speakerX: seeThrough ? 0.5 : 0.25, hidden: false, seeThrough, picFit: true, name: cleanInsertName(fileName.replace(/\.[^.]+$/, "")) || undefined }; // picFit: all of it (coach 4 Dec)
		setOpen(insert.id);
		setTab("inserts");
		setAdding(false);
		setInserts([...layers.inserts, insert]);
		onReveal?.(insert.id, insert.start);
	}
	// An upload takes a while, so it goes into the pictures as they are by then; with the box closed meanwhile it only goes
	// into My files. Both ways of uploading (a new one, and Change) go through here, else edits made meanwhile are lost.
	const latest = useRef<{ list: Insert[]; put: (inserts: Insert[]) => void; change: typeof changeFile; add: typeof placeInsert } | null>(null);
	useEffect(() => {
		latest.current = { list: layers.inserts, put: (inserts) => onChange({ ...layers, inserts }), change: changeFile, add: placeInsert };
		return () => {
			latest.current = null;
		};
	});
	async function uploadInstead(file: File, id: string) {
		setNotice("");
		setSwapping(0);
		onUploading?.(true);
		const sent = await addToLibrary("", file, setSwapping);
		setSwapping(null);
		onUploading?.(false, !("error" in sent));
		if ("error" in sent) return setNotice(sent.error);
		reloadLibrary();
		const now = latest.current;
		if (!now) return;
		now.change(now.list, now.put, id, sent.item);
		setChangingFile(null);
	}

	async function addInsert(file: File) {
		setNotice("");
		// Too big: said at once, before anything else (coach 16 Nov: a 150 MB+ clip sat there with no word). The server
		// checks again (api/cutout/insert).
		const kind = file.type.startsWith("video/") ? "video" : "image";
		if (file.size > INSERT.maxBytes[kind]) {
			return setNotice(`${file.name} is ${Math.round(file.size / 1_000_000)} MB. ${kind === "video" ? "Clips" : "Pictures"} can be up to ${Math.round(INSERT.maxBytes[kind] / 1_000_000)} MB.`);
		}
		setUploading(0);
		onUploading?.(true);
		// A clip shows for as long as it plays (within what may be cut out); a picture for a few seconds.
		const clipSeconds = kind === "video" ? await clipLength(file) : null;
		const seeThrough = await hasClearParts(file);
		// Into My files, shown from there by reference (coach 21 Nov: every new file is kept once, in one place).
		const sent = await addToLibrary(new URLSearchParams(window.location.search).get("key") ?? "", file, (percent) => setUploading(percent)); // the % as it goes up (agent review 22 Nov)
		setUploading(null);
		onUploading?.(false, !("error" in sent));
		if ("error" in sent) return setNotice(sent.error);
		reloadLibrary(); // so Change lists it too (review 26 Nov)
		latest.current?.add(sent.item, clipSeconds, seeThrough, file.name);
	}

	// One thing at a time: the list, or the one picked with only its settings (coach, 12 Nov: with texts and pictures
	// all in one box, it was hard to see what belonged to what).
	const [view, setView] = useListView("komoray.cutoutView");
	const [insertTab, setInsertTab] = useState<"you" | "picture">("you"); // the picture's box: You or the picture (coach 23 Nov)
	const pick = (item: { id: string; start: number }) => {
		setOpen(item.id);
		onReveal?.(item.id, item.start);
	};
	const openText = layers.texts.find((t) => t.id === open && tab === "text");
	const openInsert = layers.inserts.find((i) => i.id === open && tab === "inserts");
	// Its shape: Size then goes up to just filling the screen when that is past +120% (agent review 4 Dec: a 16:9 picture on a
	// 9:16 video needs about +216%, and Fill is gone).
	const openRatio = useMediaRatio(openInsert?.file, openInsert?.kind);
	const screen = outputSize({ format });
	const fillTop = openRatio ? Math.min(INSERT.picture.fit.max, Math.max(INSERT.picture.fit.slider, Math.max(openRatio / (screen.width / screen.height), screen.width / screen.height / openRatio))) : INSERT.picture.fit.slider;
	const byTime = <T extends { start: number }>(list: T[]) => [...list].sort((a, b) => a.start - b.start);

	const row = (label: React.ReactNode, control: React.ReactNode, middle?: () => void) => (
		// Click the name: back to the middle (coach 23 Nov was a double-click, 3 Dec one click), as in Layout and Frame Me.
		<label onClick={(e) => middle && !(e.target as HTMLElement).closest("input, button") && (e.preventDefault(), middle())} title={middle ? "Click the name: back to the middle" : undefined} className="flex items-center gap-2 text-xs text-foreground/70">
			<span className="w-16 shrink-0">{label}</span>
			{control}
		</label>
	);
	// A row of choices. Not in a <label>: a click on its name would press the first button (review, 30 Nov: "Show"
	// switched the words in front off).
	const choiceRow = (label: string, control: React.ReactNode) => (
		<div className="flex items-center gap-2 text-xs text-foreground/70">
			<span className="w-16 shrink-0">{label}</span>
			{control}
		</div>
	);
	const range = (value: number, min: number, max: number, step: number, show: string, set: (n: number) => void, normal?: number) => (
		<>
			<input type="range" min={min} max={max} step={step} value={value} data-default={normal} onChange={(e) => set(Number(e.target.value))} className="min-w-0 flex-1 accent-blue-600" />
			<span className="w-12 tabular-nums">{show}</span>
		</>
	);
	const swatches = (colours: string[], value: string, set: (c: string) => void, label: string) => (
		<div className="flex flex-wrap items-center gap-1">
			{colours.map((c) => (
				<button key={c} onClick={() => set(c)} aria-label={`${label} ${c}`} className={`h-5 w-5 rounded-full border-2 ${value === c ? "border-blue-600" : "border-foreground/20"}`} style={{ background: c }} />
			))}
			<input type="color" value={value} onChange={(e) => set(e.target.value.toUpperCase())} aria-label={`Any ${label.toLowerCase()}`} className="h-5 w-7 cursor-pointer rounded border border-foreground/20 bg-transparent" />
		</div>
	);
	const times = (item: { id: string; start: number; end: number }, set: (patch: { start?: number; end?: number }) => void) =>
		row(
			ON_TIMELINE,
			<TimeRange id={item.id} start={item.start} end={item.end} total={total} clock={ruler} onChange={set} />,
		);

	const listing = !openText && !openInsert;
	const trash = (name: string, remove: () => void) => (
		<button onClick={() => setRemoving({ name, remove })} aria-label={`Delete ${name}`} title="Delete" className="rounded p-1 text-foreground/50 hover:bg-red-500/10 hover:text-red-600">
			<Trash2 className="h-3.5 w-3.5" aria-hidden />
		</button>
	);
	// The top of one open thing: back to the list, what it is, duplicate, delete. copy: a duplicate right after it,
	// opened (coach, 14 Nov: the same in every box); left out at the most there can be.
	const header = (back: string, icon: React.ReactNode, title: string, name: string, remove: () => void, copy?: () => void, layer?: { up: () => void; down: () => void; place: { at: number; of: number } | null }) => (
		<div className="flex flex-col gap-1">
			<button onClick={() => setOpen(null)} className="inline-flex items-center gap-1 self-start rounded-md px-1 py-0.5 text-xs text-foreground/70 hover:bg-foreground/5 hover:text-foreground">
				<ArrowLeft className="h-3.5 w-3.5" aria-hidden /> {back}
			</button>
			<div className="flex items-center gap-1.5">
				{icon}
				<span className="min-w-0 flex-1 truncate text-sm font-medium">{title}</span>
				{layer && (
					<>
						<span className="shrink-0 text-[11px] text-foreground/60" title="Its layer among the things showing with it">{layer.place ? `${layer.place.at}/${layer.place.of}` : "1/1"}</span>
						<button onClick={layer.up} disabled={!layer.place || layer.place.at === layer.place.of} title={layer.place ? "Bring it in front of the one over it" : "Nothing else shows at the same time"} aria-label="Bring forward" className="rounded p-1 text-foreground/50 hover:bg-foreground/5 hover:text-foreground disabled:opacity-30"><ArrowUp className="h-3.5 w-3.5" aria-hidden /></button>
						<button onClick={layer.down} disabled={!layer.place || layer.place.at === 1} title={layer.place ? "Send it behind the one under it" : "Nothing else shows at the same time"} aria-label="Send backward" className="rounded p-1 text-foreground/50 hover:bg-foreground/5 hover:text-foreground disabled:opacity-30"><ArrowDown className="h-3.5 w-3.5" aria-hidden /></button>
					</>
				)}
				<button onClick={copy} disabled={!copy} aria-label="Duplicate" title="Duplicate: a copy right after it (Ctrl+D on the timeline)" className="rounded p-1 text-foreground/50 hover:bg-foreground/5 hover:text-foreground disabled:opacity-30">
					<Copy className="h-3.5 w-3.5" aria-hidden />
				</button>
				{trash(name, () => {
					remove();
					setOpen(null);
				})}
			</div>
		</div>
	);
	// The list hides the cutout's state while one thing is open: say so when it matters.
	const notCutYet = !ready && (
		<p className="rounded-md border border-blue-600/40 bg-blue-600/10 px-2 py-1 text-xs text-foreground/80">
			{cutout.status === "processing" || cutout.local ? "Still cutting you out. It goes behind you when that finishes." : "You aren't cut out yet: go back and press Cut me out. Until then it shows in front of you."}
		</p>
	);

	if (!cutout.on) {
		return <p className="p-3 text-sm text-foreground/70">Cutout isn&apos;t turned on for your account yet. Email info@komoray.com to try it.</p>;
	}

	return (
		<div className="flex flex-col gap-2 p-3 pt-1">
			{!openText && !openInsert && <>
			<p className="text-xs text-foreground/60">Put big text behind you, or a picture or clip behind a smaller you.</p>
			<div className={`flex flex-col gap-2 rounded-lg border p-2 text-xs ${cutOut ? "border-green-600/40 bg-green-600/10" : "border-blue-600/40 bg-blue-600/10"}`}>
				{cutout.restoring ? (
					<span>Switching to {TIERS[cutout.restoring].name}…</span>
				) : cutout.local ? (
					<>
						<span className="flex items-baseline justify-between gap-2">
							<span>{cutout.local.phase === "sending" ? "Saving your cutout…" : `Cutting you out… ${Math.round(cutout.local.part * 100)}%`}</span>
							<span className="shrink-0 font-medium tabular-nums">{wait}</span>
						</span>
						<div className="h-1.5 overflow-hidden rounded-full bg-foreground/10">
							<div className="h-full bg-blue-600 transition-[width]" style={{ width: `${Math.round(cutout.local.part * 100)}%` }} />
						</div>
						<span className="text-foreground/70">Keep this page open. Your text moves behind you when this finishes.</span>
						{cutout.local.phase === "cutting" && (
							<button onClick={cutout.cancel} className="self-start rounded-md border border-foreground/20 px-2 py-0.5 hover:bg-foreground/5">
								Cancel
							</button>
						)}
					</>
				) : cutout.status === "processing" ? (
					cutout.tier === "best" ? (
						<>
							<span className="flex items-baseline justify-between gap-2">
								<span>Slow is cutting you out…</span>
								<span className="shrink-0 font-medium tabular-nums">{wait}</span>
							</span>
							<div className="h-1.5 overflow-hidden rounded-full bg-foreground/10">
								<div className="h-full bg-blue-600 transition-[width]" style={{ width: `${Math.round(slowPart * 100)}%` }} />
							</div>
							<span className="text-foreground/70">You can keep editing or close this page. Your text moves behind you when this finishes.</span>
						</>
					) : (
						<span className="flex items-baseline justify-between gap-2">
							<span>Almost done, putting your cutout together…</span>
							{wait && wait !== "Almost done…" && <span className="shrink-0 font-medium tabular-nums">{wait}</span>}
						</span>
					)
				) : cutOut && ready && !changing ? (
					<span className="flex items-center justify-between gap-2">
						<span>{oneQuality ? "You're cut out." : `You're cut out with ${TIERS[cutout.tier ?? "best"].name}.`} Your text and pictures go behind you.</span>
						{!oneQuality && (
							<button onClick={() => setChanging(true)} className="shrink-0 rounded-md border border-foreground/20 px-2 py-0.5 hover:bg-foreground/5">
								Change quality
							</button>
						)}
					</span>
				) : (
					<>
						<span>
							{cutOut && ready
								? `You're cut out with ${TIERS[cutout.tier ?? "best"].name}. Choose another quality to cut again.`
								: cutOut
									? "Part of your video has changed since you were cut out. Cut me out again to cover it."
									: cutout.status === "failed"
										? (cutout.error ?? "The cutout failed. Please try again.")
										: `${oneQuality ? "Press" : "Choose a quality, then press"} Cut me out. Your text stays in front of you until it finishes.`}
						</span>
						{!canRun(picked) && <span className="text-red-500">This device can&apos;t cut you out. Please use Chrome or Edge on a computer.</span>}
						{!oneQuality && <div className="grid gap-1 sm:grid-cols-3" role="radiogroup" aria-label="Cutout quality">
							{CUTOUT_ON.map((id) => {
								const off = !canRun(id);
								return (
									<button
										key={id}
										role="radio"
										aria-checked={picked === id}
										disabled={off}
										onClick={() => setPicked(id)}
										className={`rounded-md border p-1.5 text-left disabled:opacity-40 ${picked === id ? "border-blue-600 bg-blue-600/10" : "border-foreground/20 hover:bg-foreground/5"}`}
									>
										<span className="block text-sm font-medium">{TIERS[id].card}</span>
										<span className="block text-[11px] leading-4 text-foreground/60">{cutOut && cutout.tier === id ? "In use now" : isSaved(id) ? "Saved. Switches right away" : off ? "This device can't run it" : TIERS[id].note}</span>
									</button>
								);
							})}
						</div>}
						{pickedSaved &&<span className="text-foreground/70">Your {TIERS[picked].name} cutout is saved. It comes back right away{picked === "best" ? " and uses none of your minutes" : ""}.</span>}
						{picked === "best" && !pickedSaved && !same && !cutout.best.unlimited && (
							<span className="text-foreground/70">
								{tooMuch ? `Slow needs ${clock(bestCost)}, and you have ${clock(bestLeft)} left this month. Try Fast or Normal.` : `This will use ${clock(bestCost)} of your ${clock(bestLeft)} Slow left this month.`}
							</span>
						)}
						{picked !== "best" && !pickedSaved && !same && <span className="text-foreground/70">Runs on this device, so keep this page open until it finishes.</span>}
						{/* What a switch really does, read from /api/cutout: only one cutout is kept per video. */}
						{cutOut && ready && !same && (
							<span className="text-foreground/70">
								Your {TIERS[cutout.tier ?? "best"].name} cutout stays saved, so you can switch back any time.
								{picked === "best" && !pickedSaved ? " Your text shows in front of you again until Slow finishes." : ""}
							</span>
						)}
						<span className="flex items-center gap-2">
							<button
								// A second Slow on this video that has to make something new costs minutes again: ask first.
								onClick={() => (picked === "best" && (cutout.runs ?? 0) > 0 && bestCost > 0 ? setAskSlow(true) : go())}
								disabled={same || tooMuch || !canRun(picked) || !whole.length || (picked !== "best" && !videoUrl)}
								className="rounded-md bg-blue-600 px-2.5 py-1 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
							>
								{pickedSaved ? `Switch to ${TIERS[picked].name}` : cutOut && ready ? "Cut me out again" : "Cut me out"}
							</button>
							{cutOut && ready && (
								<button onClick={() => setChanging(false)} className="rounded-md border border-foreground/20 px-2 py-1 hover:bg-foreground/5">
									Keep this one
								</button>
							)}
						</span>
						{picked !== "best" && !videoUrl && <span className="text-foreground/60">Your preview is still being made. This will work in a moment.</span>}
					</>
				)}
			</div>

			{/* As the Banners box (coach 2 Dec): a tab shows what there is, the + on it adds one. */}
			<TabGroup
				tone={3}
				value={tab}
				onChange={setTab}
				tabs={[
					{
						id: "text",
						label: `Text behind${layers.texts.length ? ` ${layers.texts.length}` : ""}`,
						icon: <Type className="h-4 w-4" aria-hidden />,
						add: {
							label: "New text behind you, where the video is now",
							disabled: layers.texts.length >= BEHIND.maxItems,
							onClick: () => {
								setTab("text");
								addText();
							},
						},
					},
					{
						id: "inserts",
						label: `Pic & Clip${layers.inserts.length ? ` ${layers.inserts.length}` : ""}`,
						icon: <ImagePlus className="h-4 w-4" aria-hidden />,
						add: {
							label: uploading !== null ? `Uploading ${uploading}%` : "New picture or clip behind you",
							disabled: uploading !== null || (!adding && layers.inserts.length >= BEHIND.maxItems),
							busy: uploading !== null,
							onClick: () => {
								setTab("inserts");
								toggleAdd();
							},
						},
					},
				]}
			>
				{notice && <p className="text-xs text-red-500">{notice}</p>}
				{tab === "text" && (
					<span className="grid grid-cols-2 gap-1">
						{(
							[
								["Darken background", Moon, BACKDROP.darken],
								["Blur background", Droplets, BACKDROP.blurry],
							] as const
						).map(([name, Icon, look]) => (
							<button key={name} onClick={() => addText(look)} disabled={layers.texts.length >= BEHIND.maxItems} title="A new text, with the video behind you darkened or blurred" className="inline-flex items-center justify-center gap-1 rounded-md border border-foreground/20 px-2 py-1 text-xs hover:bg-foreground/5 disabled:opacity-40">
								<Icon className="h-3.5 w-3.5 shrink-0" aria-hidden /> {name}
							</button>
						))}
					</span>
				)}
				{tab === "text" && !layers.texts.length && <p className="text-xs text-foreground/60">Words behind you. Press + on the tab: it is added where the video is now.</p>}
				{tab === "inserts" && (
					<>
						{uploading !== null && <p className="text-xs text-foreground/60">Uploading {uploading}%</p>}
						{adding && (
							<FilePicker
								items={choices}
								disabled={layers.inserts.length >= BEHIND.maxItems}
								onPick={(item) => {
									setAdding(false);
									setTab("inserts");
									onPickImported?.(item);
								}}
								upload={{ accept: INSERT_ACCEPT, busy: uploading ?? false, onFile: (file) => void addInsert(file) }}
								footer={
									<span className="text-[11px] text-foreground/55">
										JPG, PNG, WebP, GIF up to {INSERT.maxBytes.image / 1_000_000} MB · MP4, MOV up to {INSERT.maxBytes.video / 1_000_000} MB
									</span>
								}
							/>
						)}
						{!adding && !layers.inserts.length && <p className="text-xs text-foreground/60">A picture or clip behind you. Press + on the tab to pick or upload one.</p>}
						{!adding && layers.inserts.length > 0 && <ViewSwitch view={view} onChange={setView} />}
					</>
				)}
			</TabGroup>
			</>}

			{listing && tab === "text" && byTime(layers.texts).map((t) => (
				<div key={t.id} className="flex items-center gap-1 rounded-lg border border-foreground/15 px-2 py-1">
					<button onClick={() => pick(t)} title="Open its settings" className="flex min-w-0 flex-1 items-center gap-1 text-left text-sm">
						<ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden />
						<Type className="h-3.5 w-3.5 shrink-0 text-foreground/50" aria-hidden />
						<span className="truncate">{t.text.replace(/\n/g, " ") || ROOM_NAME}</span>
						<span className="shrink-0 text-xs text-foreground/50 tabular-nums">
							{rangeText(t.start, t.end, ruler)}
						</span>
					</button>
					{trash(`"${t.text.replace(/\n/g, " ") || ROOM_NAME}"`, () => setTexts(layers.texts.filter((x) => x.id !== t.id)))}
				</div>
			))}

			{openText && [openText].map((t) => (
				<div key={t.id} className="flex flex-col gap-2">
					{header("All texts", <Type className="h-4 w-4 shrink-0 text-foreground/50" aria-hidden />, t.text.replace(/\n/g, " ") || ROOM_NAME, `"${t.text.replace(/\n/g, " ") || ROOM_NAME}"`, () => setTexts(layers.texts.filter((x) => x.id !== t.id)), layers.texts.length < BEHIND.maxItems ? () => {
						const copy = duplicateOf(t, total);
						setTexts([...layers.texts, copy]);
						pick(copy);
					} : undefined, { up: () => setTexts(moveLayer(layers.texts, t.id, true)), down: () => setTexts(moveLayer(layers.texts, t.id, false)), place: layerPlace(layers.texts, t.id) })}
					{notCutYet}
						<div role="tablist" aria-label="Text settings" className="flex gap-1 border-b border-foreground/15 pb-1">
							{([["text", "Text"], ["you", "You"]] as const).map(([id, name]) => (
								<button key={id} role="tab" aria-selected={pane === id} onClick={() => setPane(id)} className={`flex-1 rounded-t-md px-3 py-1 text-sm font-semibold ${pane === id ? "bg-blue-600 text-white" : "bg-foreground/5 text-foreground/70 hover:bg-foreground/10"}`}>
									{name}
								</button>
							))}
						</div>
						{pane === "text" && (
						<>
						<ToolGroup tone={1} title="Words">
							<textarea rows={BEHIND.maxLines} value={t.text} maxLength={BEHIND.maxText} onChange={(e) => updateText(t.id, { text: e.target.value.split("\n").slice(0, BEHIND.maxLines).join("\n") })} onBlur={(e) => updateText(t.id, { text: cleanBehindText(e.target.value) || t.text })} aria-label="Words" className="w-full resize-y rounded border border-foreground/20 bg-background px-1.5 py-0.5 text-sm" />
							<span className="text-[11px] text-foreground/55">Enter a new line, up to {BEHIND.maxLines} lines</span>
						</ToolGroup>
						<ToolGroup tone={3} title="Font">
							<FontField
								key={t.id}
								label="Text font"
								builtins={(Object.keys(FONTS) as FontId[]).filter((id) => !thai || FONTS[id].thai)}
								value={t.font === "own" ? ownValue(t.ownFont) : t.font}
								current={t.font === "own" ? t.ownFont : undefined}
								myFonts={myFonts}
								onPick={(value) => {
									const choice = fontChoice(value, t.ownFont, myFonts);
									if (choice) updateText(t.id, choice as Pick<BehindText, "font" | "ownFont">);
								}}
								onUploaded={(font) => updateText(t.id, { font: "own", ownFont: font })}
							/>
						</ToolGroup>
						<ToolGroup tone={1} title="Letters">
							{row("Size", range(t.size, BEHIND.size.min, BEHIND.size.max, 10, `${t.size}px`, (size) => updateText(t.id, { size }), BEHIND.size.start))}
							{row("Color", swatches(TEXT_COLORS, t.color, (color) => updateText(t.id, { color }), "Text color"))}
							{/* Words alone or on a bar (BehindText bar, coach 3 Dec): one bar behind every row, its own colour and solidity; the letters' solidity is their own. */}
							{t.fx !== "runLeft" && t.fx !== "runRight" &&
								choiceRow(
									"Behind words",
									<span className="flex gap-1">
										{([["Text only", false], ["With bar", true]] as const).map(([name, on]) => (
											<button key={name} onClick={() => (Boolean(t.bar) !== on) && updateText(t.id, on ? { bar: true, barColor: t.barColor ?? BEHIND_BAR.color, barOpacity: t.barOpacity ?? BEHIND_BAR.opacity.start } : { bar: undefined, barColor: undefined, barOpacity: undefined })} aria-pressed={Boolean(t.bar) === on} className={`rounded border px-1.5 py-0.5 ${Boolean(t.bar) === on ? "border-blue-600 bg-blue-600/10" : "border-foreground/20"}`}>
												{name}
											</button>
										))}
									</span>,
								)}
							{t.bar && t.fx !== "runLeft" && t.fx !== "runRight" && row("Bar color", swatches(EDGE_COLORS, t.barColor ?? BEHIND_BAR.color, (barColor) => updateText(t.id, { barColor }), "Bar color"))}
							{t.bar && t.fx !== "runLeft" && t.fx !== "runRight" && row("Bar corners", range(t.barRound ?? BEHIND_BAR.round.start, BEHIND_BAR.round.min, BEHIND_BAR.round.max, 0.02, (t.barRound ?? BEHIND_BAR.round.start) <= 0 ? "Square" : `${Math.round((t.barRound ?? BEHIND_BAR.round.start) * 100)}%`, (barRound) => updateText(t.id, { barRound }), BEHIND_BAR.round.start))}
						</ToolGroup>
						<AppearanceCard
							choices={(Object.keys(BEHIND_FX) as BehindFx[]).map((fx) => ({ id: fx, name: FX_BUTTONS[fx].name, note: FX_BUTTONS[fx].note, sample: (run: number) => <TextSample fx={fx} speed={t.speed} run={run} /> }))}
							value={t.fx}
							onPick={(fx) => updateText(t.id, { fx })}
						>
							{/* How fast the words move, nothing to do with the cutout's quality. Heartbeat has one speed. */}
							{t.fx !== "pulse" &&
								choiceRow(
									"Text speed",
									<span className="flex gap-1">
										{SPEEDS.map(([id, name]) => (
											<button key={id} onClick={() => updateText(t.id, { speed: id })} aria-pressed={t.speed === id} className={`rounded border px-1.5 py-0.5 ${t.speed === id ? "border-blue-600 bg-blue-600/10" : "border-foreground/20"}`}>
												{name}
											</button>
										))}
									</span>,
								)}
						</AppearanceCard>
						<TransitionCard item={t} onChange={(patch) => updateText(t.id, patch)} />
						{subtitles && <SubtitlesCard item={t} subtitles={subtitles} tone={1} />}
						<ToolGroup tone={1} title="When">
							{times(t, (patch) => updateText(t.id, patch))}
						</ToolGroup>
						<FineTune note="Position, line gap, align, see-through, outline">
						<FinePart title="Position">
							{/* Running text goes right across the screen: only its height can be set. */}
							{t.fx !== "runLeft" && t.fx !== "runRight" && row("Left / right", range(t.x ?? 0.5, 0, 1, 0.005, `${Math.round((t.x ?? 0.5) * 100)}%`, (x) => updateText(t.id, { x: x === 0.5 ? undefined : x })), () => updateText(t.id, { x: undefined }))}
							{row("Up / down", range(t.y, 0.03, 0.97, 0.005, `${Math.round(t.y * 100)}%`, (y) => updateText(t.id, { y: Math.round(y * 1000) / 1000 })), () => updateText(t.id, { y: 0.5 }))}
						</FinePart>
							<FinePart title="Letters">
							{t.text.includes("\n") && row("Line gap", range(t.lineGap ?? 0, BEHIND.lineGap.min, BEHIND.lineGap.max, 5, `${t.lineGap ?? 0}px`, (lineGap) => updateText(t.id, { lineGap }), 0))}
							{/* As a banner's Align: the rows within the widest one; one row has nothing to line up. */}
							{t.text.includes("\n") &&
								t.fx !== "runLeft" &&
								t.fx !== "runRight" &&
								choiceRow(
									"Align",
									<span className="flex gap-1">
										{ALIGNS.map(([align, Icon, name]) => (
											<button key={name} onClick={() => updateText(t.id, { align })} aria-pressed={t.align === align} title={name} aria-label={`Align ${name.toLowerCase()}`} className={`rounded border p-1 ${t.align === align ? "border-blue-600 bg-blue-600/10" : "border-foreground/20"}`}>
												<Icon className="h-3.5 w-3.5" aria-hidden />
											</button>
										))}
									</span>,
								)}
							{row("Text opacity", range(t.textOpacity ?? 1, BEHIND_BAR.text.min, BEHIND_BAR.text.max, 0.05, `${Math.round((t.textOpacity ?? 1) * 100)}%`, (textOpacity) => updateText(t.id, { textOpacity: textOpacity >= 1 ? undefined : textOpacity }), 1))}
							{t.bar && t.fx !== "runLeft" && t.fx !== "runRight" && row("Bar opacity", range(t.barOpacity ?? BEHIND_BAR.opacity.start, BEHIND_BAR.opacity.min, BEHIND_BAR.opacity.max, 0.05, `${Math.round((t.barOpacity ?? BEHIND_BAR.opacity.start) * 100)}%`, (barOpacity) => updateText(t.id, { barOpacity }), BEHIND_BAR.opacity.start))}
							</FinePart>
						<FinePart title="Stroke">
							{row("Outline", range(t.stroke, 0, BEHIND.stroke.max, 1, `${t.stroke}px`, (stroke) => updateText(t.id, { stroke }), 8))}
							{t.stroke > 0 && row("Outline color", swatches(EDGE_COLORS, t.strokeColor, (strokeColor) => updateText(t.id, { strokeColor }), "Outline color"))}
						</FinePart>
						</FineTune>
						</>
						)}
						{pane === "you" && (
						<>
						{/* Smaller over the video itself while this text shows (coach 29 Nov). */}
						<ToolGroup tone={2} title="You">
							{row("Your size", range(t.speakerScale ?? 1, INSERT.scale.min, INSERT.scale.max, 0.05, `${Math.round((t.speakerScale ?? 1) * 100)}%`, (speakerScale) => updateText(t.id, { speakerScale, ...softened(t, speakerScale) })), () => updateText(t.id, { speakerScale: undefined, speakerX: undefined, speakerLift: undefined, soft: undefined }))}
							<span className="text-xs text-foreground/60">Smaller, you stand in front of the video itself: move yourself, or darken or blur the video, in Fine-tune.</span>
						</ToolGroup>
						{/* The words once more over you, lightly (BehindText front, coach 29 Nov): readable where you cover them. */}
						<ToolGroup tone={1} title="In front of you">
							{choiceRow(
								"Show",
								<span className="flex gap-1">
									{FRONT_CHOICES.map(([id, name]) => (
										<button key={name} onClick={() => t.front !== id && updateText(t.id, { front: id, frontStrength: undefined, ...(id !== "outline" && { frontLine: undefined }) })} className={`rounded border px-1.5 py-0.5 ${t.front === id ? "border-blue-600 bg-blue-600/10" : "border-foreground/20"}`}>
											{name}
										</button>
									))}
								</span>,
							)}
							<span className="text-xs text-foreground/60">Your words show lightly over you too, so they can be read where you cover them.</span>
						</ToolGroup>
						<FineTune note="Where you stand, soft edges, background">
							<FinePart title="You">
							{row("Left / right", range(t.speakerX ?? 0.5, INSERT.stand.min, INSERT.stand.max, 0.01, `${Math.round((t.speakerX ?? 0.5) * 100)}%`, (speakerX) => updateText(t.id, { speakerX, speakerScale: t.speakerScale ?? 1 })), () => updateText(t.id, { speakerX: 0.5 }))}
							{row("Up / down", range(-(t.speakerLift ?? 0), -INSERT.lift.max, -INSERT.lift.min, 0.01, `${Math.round(-(t.speakerLift ?? 0) * 100)}%`, (down) => updateText(t.id, { speakerLift: down ? -down : 0, speakerScale: t.speakerScale ?? 1 })), () => updateText(t.id, { speakerLift: 0 }))}
							{t.speakerScale !== undefined && row("Soft edges", range(t.soft ?? INSERT.edgeFade, 0, INSERT.soft.max, 0.01, `${Math.round((t.soft ?? INSERT.edgeFade) * 100)}%`, (soft) => updateText(t.id, { soft }), INSERT.edgeFade))}
							</FinePart>
							{t.front && (
								<FinePart title="In front of you">
							{t.front && row("Strength", range(t.frontStrength ?? FRONT.strength[t.front], FRONT.strength.min, FRONT.strength.max, 0.05, `${Math.round((t.frontStrength ?? FRONT.strength[t.front]) * 100)}%`, (frontStrength) => updateText(t.id, { frontStrength }), t.front ? FRONT.strength[t.front] : undefined))}
							{t.front === "outline" && row("Line", range(t.frontLine ?? FRONT.line.start, FRONT.line.min, FRONT.line.max, 1, `${t.frontLine ?? FRONT.line.start}px`, (frontLine) => updateText(t.id, { frontLine }), FRONT.line.start))}
								</FinePart>
							)}
						{/* Everything but you, while this text shows (BehindText dim / blur). */}
						<FinePart title="Background">
							{row("Darken", range(t.dim ?? 0, 0, BACKDROP.dim.max, 0.05, `${Math.round((t.dim ?? 0) * 100)}%`, (dim) => updateText(t.id, { dim: dim || undefined }), 0))}
							{row("Blur", range(t.blur ?? 0, 0, BACKDROP.blur.max, 1, `${t.blur ?? 0}px`, (blur) => updateText(t.id, { blur: blur || undefined }), 0))}
						</FinePart>
						</FineTune>
						</>
						)}
				</div>
			))}

			{listing && tab === "inserts" && !adding && layers.inserts.length > 0 && (
				<div className={view === "grid" ? "grid grid-cols-3 gap-1.5" : "flex flex-col gap-1"}>
					{byTime(layers.inserts).map((i) => {
						const url = cutout.files[i.file];
						const picture = (box: string) => (
							<span className={`flex shrink-0 items-center justify-center overflow-hidden bg-black/80 ${box}`}>
								{!url ? (
									<ImagePlus className="h-5 w-5 text-white/50" aria-hidden />
								) : i.kind === "video" ? (
									<video src={`${url}#t=0.1`} muted playsInline preload="metadata" className="h-full w-full object-cover" />
								) : (
									// eslint-disable-next-line @next/next/no-img-element -- a private link to the customer's own upload
									<img src={url} alt="" loading="lazy" className="h-full w-full object-cover" />
								)}
							</span>
						);
						const name = `"${insertName(i)}"`;
						const remove = () => setInserts(layers.inserts.filter((x) => x.id !== i.id));
						return view === "grid" ? (
							<div key={i.id} className="relative overflow-hidden rounded-md border border-foreground/15">
								<button onClick={() => pick(i)} aria-label={`${insertName(i)} at ${i.start} seconds`} title="Open its settings" className="block w-full text-left">
									{picture("aspect-square w-full")}
									<span className="block truncate px-1 py-0.5 text-[11px] text-foreground/60 tabular-nums">
										{insertName(i)} {rangeText(i.start, i.end, ruler)}
									</span>
								</button>
								<button onClick={() => setRemoving({ name, remove })} aria-label={`Delete ${insertName(i)}`} title="Delete" className="absolute top-0.5 right-0.5 rounded-full bg-black/70 p-1 text-white hover:bg-red-600">
									<Trash2 className="h-3 w-3" aria-hidden />
								</button>
							</div>
						) : (
							<div key={i.id} className="flex items-center gap-1 rounded-lg border border-foreground/15 py-1 pr-1 pl-1">
								<button onClick={() => pick(i)} title="Open its settings" className="flex min-w-0 flex-1 items-center gap-2 text-left text-sm">
									{picture("h-8 w-8 rounded")}
									<span className="truncate">{insertName(i)}</span>
									<span className="ml-auto shrink-0 text-xs text-foreground/50 tabular-nums">
										{rangeText(i.start, i.end, ruler)}
									</span>
								</button>
								{trash(name, remove)}
							</div>
						);
					})}
				</div>
			)}
			{openInsert && [openInsert].map((i) => (
						<div key={i.id} className="flex flex-col gap-2">
							{header("All pictures and clips", <ImagePlus className="h-4 w-4 shrink-0 text-foreground/50" aria-hidden />, insertName(i), `"${insertName(i)}"`, () => setInserts(layers.inserts.filter((x) => x.id !== i.id)), layers.inserts.length < BEHIND.maxItems ? () => {
								const copy = duplicateOf(i, total);
								setInserts([...layers.inserts, copy]);
								pick(copy);
							} : undefined, { up: () => setInserts(moveLayer(layers.inserts, i.id, true)), down: () => setInserts(moveLayer(layers.inserts, i.id, false)), place: layerPlace(layers.inserts, i.id) })}
							{notCutYet}
						<ToolGroup tone={3} title="Name">
							{row("Name", <input value={i.name ?? ""} maxLength={BEHIND.maxName} placeholder={i.kind === "video" ? "Clip" : "Picture"} onChange={(e) => updateInsert(i.id, { name: e.target.value })} onBlur={(e) => updateInsert(i.id, { name: cleanInsertName(e.target.value) || undefined })} className="min-w-0 flex-1 rounded border border-foreground/20 bg-background px-1.5 py-0.5 text-sm" />)}
						</ToolGroup>
												{/* You | The picture (coach 23 Nov): one tab at a time, as Frame Me and Layout. */}
						<TabGroup
							tone={3}
							value={insertTab}
							onChange={setInsertTab}
							tabs={[
								{ id: "you", label: "You", icon: <User className="h-5 w-5" aria-hidden /> },
								{ id: "picture", label: "Pic & Clip", icon: <ImagePlus className="h-5 w-5" aria-hidden /> },
							]}
						>
						{insertTab === "you" && (
							<>
									<label className="flex items-center gap-2 text-xs">
										<input type="checkbox" checked={i.hidden} onChange={(e) => updateInsert(i.id, { hidden: e.target.checked })} />
										{i.seeThrough ? "Put it in front of me" : "Hide me"}
									</label>
									{!i.hidden && row("Your size", range(i.speakerScale, INSERT.scale.min, INSERT.scale.max, 0.05, `${Math.round(i.speakerScale * 100)}%`, (speakerScale) => updateInsert(i.id, { speakerScale, ...(i.seeThrough && softened(i, speakerScale)) }), i.seeThrough ? 1 : INSERT.scale.start))}
									{!i.hidden && <span className="text-xs text-foreground/60">Or pause the video and drag yourself on it.</span>}
									{(!i.hidden || i.seeThrough) && (
										<FineTune note="Where you stand, soft edges, the video behind">
										{!i.hidden && (
											<FinePart title="You">
									{!i.hidden && row("Left / right", range(i.speakerX, INSERT.stand.min, INSERT.stand.max, 0.01, `${Math.round((i.speakerX) * 100)}%`, (speakerX) => updateInsert(i.id, { speakerX })), () => updateInsert(i.id, { speakerX: 0.5 }))}
									{!i.hidden && row("Up / down", range(-(i.speakerLift ?? 0), -INSERT.lift.max, -INSERT.lift.min, 0.01, `${Math.round(-(i.speakerLift ?? 0) * 100)}%`, (down) => updateInsert(i.id, { speakerLift: down ? -down : 0 })), () => updateInsert(i.id, { speakerLift: 0 }))}
									{!i.hidden && row("Soft edges", range(i.soft ?? INSERT.edgeFade, 0, INSERT.soft.max, 0.01, `${Math.round((i.soft ?? INSERT.edgeFade) * 100)}%`, (soft) => updateInsert(i.id, { soft }), INSERT.edgeFade))}
											</FinePart>
										)}
									{i.seeThrough && (
										<>
											<FinePart title="The video behind the picture">
											{row("Darken", range(i.dim ?? 0, 0, BACKDROP.dim.max, 0.05, `${Math.round((i.dim ?? 0) * 100)}%`, (dim) => updateInsert(i.id, { dim: dim || undefined }), 0))}
											{row("Blur", range(i.blur ?? 0, 0, BACKDROP.blur.max, 1, `${i.blur ?? 0}px`, (blur) => updateInsert(i.id, { blur: blur || undefined }), 0))}
											</FinePart>
										</>
									)}
										</FineTune>
									)}
							</>
						)}
						{insertTab === "picture" && (
							<>
							<div className="relative flex flex-col gap-1.5">
								<PickedFile file={i.file} media={i.kind} name={library?.find((x) => x.file === i.file)?.name ?? insertName(i)} open={changingFile === i.id} onToggle={() => setChangingFile(changingFile === i.id ? null : i.id)} />
								{changingFile === i.id && (
									<FilePicker
										floating
										items={choices}
										current={i.file}
										onPick={(item) => {
											changeFile(layers.inserts, setInserts, i.id, item);
											setChangingFile(null);
										}}
										upload={{ accept: INSERT_ACCEPT, busy: swapping ?? false, onFile: (file) => void uploadInstead(file, i.id) }}
										note={notice}
									/>
								)}
							</div>
							{/* Size counts from all of it just fitting the screen (picFit, coach 4 Dec): 0%, down to -100%, up to +120%. One filling
							    the screen (saved before, or Fill) shows Fill, and the first touch of the slider takes all of it to that size. A picture
							    has it in the movement's box, named by the movement (Start size / End size); a clip has it alone. */}
							{(() => {
							const sizeRow = (label: string) => row(
								label,
								range(
									i.picFit ? (i.picScale ?? 1) - 1 : 0,
									INSERT.picture.fit.min - 1,
									Math.max(fillTop, i.picFit ? (i.picScale ?? 1) : 0) - 1,
									0.01,
									i.picFit ? `${(i.picScale ?? 1) - 1 > 0.004 ? "+" : ""}${Math.round(((i.picScale ?? 1) - 1) * 100)}%` : "Fill",
									(v) => updateInsert(i.id, { picFit: true, picScale: Math.round((1 + v) * 100) / 100 }),
									0,
								),
								() => updateInsert(i.id, { picFit: true, picScale: 1 }),
							);
							return i.kind === "image" ? (
								<BgMotionControl
									motion={i.picMotion === "still" ? undefined : i.picMotion}
									amount={i.picZoom}
									speed={i.picSpeed}
									onMotion={(m) => updateInsert(i.id, { picMotion: m ?? "still", picSpeed: startMotion(m, i.picSpeed) })}
									onAmount={(picZoom) => updateInsert(i.id, { picZoom })}
									onSpeed={(picSpeed) => updateInsert(i.id, { picSpeed })}
									size={i.picFit ? (i.picScale ?? 1) - 1 : null}
									sizeRow={sizeRow}
								/>
							) : (
								sizeRow("Size")
							);
							})()}
								{/* Not in a <label>: Mute has its own. */}
								{i.kind === "video" && <div className="flex items-center gap-2 text-xs text-foreground/70"><span className="w-16 shrink-0">Sound</span><ClipSound sound={i} onChange={(patch) => updateInsert(i.id, patch)} /></div>}
								<FineTune note="Move, rotate">
							{row("Left / right", range(i.picX ?? 0, -INSERT.picture.move, INSERT.picture.move, 0.01, `${Math.round((i.picX ?? 0) * 100)}%`, (picX) => updateInsert(i.id, { picX })), () => updateInsert(i.id, { picX: 0 }))}
							{row("Up / down", range(i.picY ?? 0, -INSERT.picture.move, INSERT.picture.move, 0.01, `${Math.round((i.picY ?? 0) * 100)}%`, (picY) => updateInsert(i.id, { picY })), () => updateInsert(i.id, { picY: 0 }))}
							{row("Rotate", range(i.picRotate ?? 0, -INSERT.picture.rotate, INSERT.picture.rotate, 1, `${i.picRotate ?? 0}°`, (picRotate) => updateInsert(i.id, { picRotate })), () => updateInsert(i.id, { picRotate: 0 }))}
								</FineTune>
								{i.kind === "video" && <ClipTrim id={i.id} file={i.file} start={i.start} end={i.end} clipFrom={i.clipFrom} total={total} onChange={(patch) => updateInsert(i.id, patch)} />}
							</>
						)}
						</TabGroup>
						<TransitionCard item={i} onChange={(patch) => updateInsert(i.id, patch)} />
						{subtitles && <SubtitlesCard item={i} subtitles={subtitles} tone={2} />}
						<ToolGroup tone={1} title="When">
							{times(i, (patch) => updateInsert(i.id, patch))}
						</ToolGroup>
						</div>
					))}

			{askSlow && (
				<Confirm
					title="Use Slow again?"
					body={cutout.best.unlimited ? `Slow has to cut ${clock(bestCost)} of this video again.` : `Slow has to cut ${clock(bestCost)} of this video again. That uses ${clock(bestCost)} of your ${clock(bestLeft)} left this month.`}
					action="Cut with Slow"
					onCancel={closeAskSlow}
					onConfirm={() => {
						closeAskSlow();
						go();
					}}
				/>
			)}
			{removing && (
				<ConfirmDelete
					name={removing.name}
					onCancel={closeRemoving}
					onConfirm={() => {
						removing.remove();
						closeRemoving();
					}}
				/>
			)}
		</div>
	);
}

