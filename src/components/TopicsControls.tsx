"use client";

import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, Copy, ExternalLink, Pencil, Plus, Trash2, X } from "lucide-react";
import { useState } from "react";
import { svgPath } from "@/lib/graphic-shapes";
import { type Graphic, GRAPHIC_SECONDS, isTopics, MAX_GRAPHICS } from "@/lib/graphics";
import { duplicateOf, layerPlace, moveLayer } from "@/lib/layers";
import { EDGE_COLORS, TEXT_COLORS } from "@/lib/subtitle-style";
import { BACKDROP, BEHIND, type BehindText, type CutoutLayers, INSERT } from "@/lib/behind";
import { BORDER_COLORS, type FrameMe, FRAME, FRAME_SHAPES, NEW_FRAME } from "@/lib/frame-me";
import { fontChoice, ownValue, useMyFonts } from "@/lib/use-my-fonts";
import { cleanCue, cleanTopic, HEADING, headingParts, newTopics, roomId, TOPIC_LAYOUTS, TOPIC_MOTIONS, type TopicLayout, type TopicMotion, TOPICS, type TopicsGraphic, type TopicTiming, topicsFrame } from "@/lib/topics";
import { FontField } from "./FontField";
import { AppearanceCard, useSampleClock } from "./AppearanceCard";
import { ConfirmDelete } from "./ConfirmDelete";
import { Switch, TransitionCard } from "./FadeSwitches";
import { PICKED, PLAIN_BUTTON, ToolGroup } from "./ToolGroup";

type Props = {
	graphics: Graphic[]; // every graphic (their order is their layers); this box shows the Topics lists
	onChange: (graphics: Graphic[]) => void;
	now: () => number; // where the preview is, seconds of the final video
	total: number; // length of the final video, seconds
	focus: string | null;
	fresh: number;
	onReveal?: (id: string, start: number) => void;
	onShow?: (seconds: number) => void; // put the (still) video at this second of the final video
	heard: (g: TopicsGraphic) => (number | null)[]; // when each point's number is said in the video (topicHeard)
	// Make room adds a Frame Me item or a Cutout one (no words, the speaker smaller) carrying the list's id (roomId): its
	// strip on the timeline is the same item, so both places change the same values.
	frames: FrameMe[];
	onFramesChange: (frames: FrameMe[]) => void;
	cutout: CutoutLayers;
	onCutoutChange: (layers: CutoutLayers) => void;
	onOpenRoom?: (box: "frame" | "cutout", id: string) => void; // to the Frame Me or Cutout box, on this list's item
};

// Make room (coach 2 Dec): where the speaker goes, small, at the bottom, while the list shows big above.
const ROOM_SPOTS = [
	{ id: "left", name: "Left", x: 0.27 },
	{ id: "middle", name: "Middle", x: 0.5 },
	{ id: "right", name: "Right", x: 0.73 },
] as const;
const ROOM = { size: 0.44, y: 0.8, listY: 0.34, listSize: 0.92, cut: 0.5, dim: 0.35 };
// The shapes offered here (coach 2 Dec: triangle, star and heart left out for now; the Frame Me box still has them).
const ROOM_SHAPES = FRAME_SHAPES.filter((x) => x.id !== "triangle" && x.id !== "star" && x.id !== "heart");
type RoomKind = "frame" | "cutout";

const round = (n: number) => Math.round(n * 10) / 10;
const clock = (s: number) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, "0")}`;

// A small still or moving picture of a list: the shapes alone, as the video draws them.
function Picture({ g, at, size = 54 }: { g: TopicsGraphic; at: number; size?: number }) {
	const frame = topicsFrame(g, at, 1000, 1000);
	return (
		<svg viewBox="0 0 1000 1000" width={size} height={size} aria-hidden className="rounded-md bg-neutral-800">
			{frame.shapes.map((s) => (
				<path key={s.id} d={svgPath([s.points])} fill={s.color} fillOpacity={s.opacity} />
			))}
		</svg>
	);
}
// A list of three made up for the samples, everything already in.
const sampleOf = (g: TopicsGraphic, patch: Partial<TopicsGraphic>, reveals = [0.2, 0.25, 0.3]): TopicsGraphic => ({ ...g, ...patch, start: 0, end: 10, x: 0.5, y: 0.5, size: 0.9, text: 60, topics: ["a", "b", "c"], reveals, fadeIn: false, fadeOut: false });
function MotionSample({ g, motion, run }: { g: TopicsGraphic; motion: TopicMotion; run: number }) {
	const at = useSampleClock(run, 1.4, 1.3);
	return <Picture g={sampleOf(g, { motion }, [0.05, 0.45, 0.85])} at={at} size={32} />;
}

// The Topics box (coach 2 Dec): a list of up to 10 points in one of six looks, each point coming in as its number is said.
export function TopicsControls({ graphics, onChange, now, total, focus, fresh, onReveal, onShow, heard, frames, onFramesChange, cutout, onCutoutChange, onOpenRoom }: Props) {
	const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);
	// Own fonts, as for a banner (lib/use-my-fonts.ts): a pick pins that very file in the list.
	const myFonts = useMyFonts();
	const lists = graphics.filter(isTopics);
	const [open, setOpen] = useState<string | null>(focus);
	const [removing, setRemoving] = useState<TopicsGraphic | null>(null);
	const [styleOpen, setStyleOpen] = useState(false);
	const [seenFresh, setSeenFresh] = useState(fresh);
	if (fresh !== seenFresh) {
		setSeenFresh(fresh);
		setOpen(null);
	}
	const [seenFocus, setSeenFocus] = useState(focus);
	if (focus !== seenFocus) {
		setSeenFocus(focus);
		setOpen(focus);
	}
	const update = (id: string, patch: Partial<TopicsGraphic>) => onChange(graphics.map((g) => (g.id === id && g.kind === "topics" ? { ...g, ...patch } : g)));
	const full = graphics.length >= MAX_GRAPHICS;
	const add = (g: Graphic) => {
		setOpen(g.id);
		onChange([...graphics, g]);
		onReveal?.(g.id, g.start);
	};
	const addList = () => {
		const start = round(Math.min(now(), Math.max(0, total - 1)));
		add(newTopics(start, round(Math.min(total, start + Math.max(GRAPHIC_SECONDS, 15)))));
	};
	// Make room (coach 2 Dec): Frame Me or Cut me out, one or the other, on the list's strip (roomFrames in lib/topics.ts).
	const roomFrame = (g: TopicsGraphic) => frames.find((f) => f.id === roomId(g));
	const roomCut = (g: TopicsGraphic) => cutout.texts.find((t) => t.id === roomId(g));
	const roomKind = (g: TopicsGraphic): RoomKind | null => (roomFrame(g) ? "frame" : roomCut(g) ? "cutout" : null);
	const roomX = (g: TopicsGraphic) => roomFrame(g)?.x ?? roomCut(g)?.speakerX ?? ROOM_SPOTS[2].x;
	const setRoomKind = (g: TopicsGraphic, kind: RoomKind | null) => {
		const id = roomId(g);
		const was = roomKind(g);
		if (was === kind) return;
		const x = roomX(g);
		if (was === "frame" || kind === "frame") {
			const others = frames.filter((f) => f.id !== id);
			onFramesChange(kind === "frame" ? [...others, { ...NEW_FRAME(g.start, g.end, "rounded"), id, x, y: ROOM.y, size: ROOM.size, zoom: ROOM.size, meX: FRAME.me.x, meY: FRAME.me.y }] : others);
		}
		if (was === "cutout" || kind === "cutout") {
			const others = cutout.texts.filter((t) => t.id !== id);
			const room: BehindText = { id, text: "", start: g.start, end: g.end, font: "kanit", size: BEHIND.size.start, color: "#FFFFFF", stroke: 0, strokeColor: "#000000", fx: "fade", speed: "normal", y: BEHIND.y, speakerScale: ROOM.cut, speakerX: x, speakerLift: 0, dim: ROOM.dim };
			onCutoutChange({ ...cutout, texts: kind === "cutout" ? [...others, room] : others });
		}
		// The list takes the room above, the first time.
		if (!was && kind) update(g.id, { y: ROOM.listY, size: Math.max(g.size, ROOM.listSize) });
	};
	const changeFrame = (g: TopicsGraphic, patch: Partial<FrameMe>) => onFramesChange(frames.map((f) => (f.id === roomId(g) ? { ...f, ...patch } : f)));
	const changeCut = (g: TopicsGraphic, patch: Partial<BehindText>) => onCutoutChange({ ...cutout, texts: cutout.texts.map((t) => (t.id === roomId(g) ? { ...t, ...patch } : t)) });
	const moveRoom = (g: TopicsGraphic, x: number) => (roomKind(g) === "frame" ? changeFrame(g, { x }) : changeCut(g, { speakerX: x }));
	// Where all of it shows: just after its last point has come in.
	const showAll = (g: TopicsGraphic) => {
		const last = g.reveals?.[g.reveals.length - 1] ?? g.start;
		onShow?.(Math.min(g.end - 0.05, last + TOPICS.enter + 0.1));
	};

	const range = (label: string, value: number, min: number, max: number, step: number, show: string, set: (n: number) => void, normal?: number) => (
		<label className="flex items-center gap-2 text-xs text-foreground/70">
			<span className="w-16 shrink-0">{label}</span>
			<input type="range" min={min} max={max} step={step} value={value} data-default={normal} onChange={(e) => set(Number(e.target.value))} className="min-w-0 flex-1 accent-blue-600" />
			<span className="w-12 tabular-nums">{show}</span>
		</label>
	);
	const swatches = (label: string, colors: string[], value: string, set: (c: string) => void) => (
		<div className="flex items-center gap-2 text-xs text-foreground/70">
			<span className="w-16 shrink-0">{label}</span>
			<div className="flex flex-wrap items-center gap-1">
				{colors.map((c) => (
					<button key={c} onClick={() => set(c)} aria-label={`${label} ${c}`} className={`h-5 w-5 rounded-full border-2 ${value === c ? "border-blue-600" : "border-foreground/20"}`} style={{ background: c }} />
				))}
				<input type="color" value={value} onChange={(e) => set(e.target.value.toUpperCase())} aria-label={`Any ${label.toLowerCase()} color`} className="h-5 w-7 cursor-pointer rounded border border-foreground/20 bg-transparent" />
			</div>
		</div>
	);

	const cards = (g: TopicsGraphic) => {
		const times = heard(g);
		const setTopic = (i: number, text: string) => update(g.id, { topics: g.topics.map((t, k) => (k === i ? cleanTopic(text) : t)) });
		// The heading changed: the video goes to where it has fully come in, so the change is seen at once.
		const setHeading = (patch: Partial<TopicsGraphic>) => {
			update(g.id, patch);
			onShow?.(Math.min(g.end - 0.05, g.start + HEADING.tag + HEADING.open + HEADING.fade + 0.1));
		};
		const slantFound = Boolean(g.slant?.trim()) && [g.title, g.tag].some((line) => headingParts(line?.trim() ?? "", g.slant).some((p) => p.slant));
		const example = !g.title?.trim() && !g.tag?.trim();
		const [sampleTitle, sampleTag, sampleSlant] = example ? ["The 6 Metrics That", "Matter For Views", "Views"] : [g.title?.trim() ?? "", g.tag?.trim() ?? "", g.slant];
		const titleSlants = headingParts(sampleTitle, sampleSlant).some((p) => p.slant);
		const sample = { title: headingParts(sampleTitle, sampleSlant), tag: headingParts(sampleTag, titleSlants ? "" : sampleSlant) };
		return (
			<div className="flex flex-col gap-2">
				<ToolGroup tone={1} title="Style">
					{/* Folded to the look picked (coach 3 Dec: the seven looks took the whole box); open, all of them. */}
					<button type="button" onClick={() => setStyleOpen(!styleOpen)} aria-expanded={styleOpen} className="flex items-center gap-2 rounded-md border border-foreground/20 bg-background px-2 py-1 text-sm">
						{styleOpen ? <ChevronDown className="h-3.5 w-3.5" aria-hidden /> : <ChevronRight className="h-3.5 w-3.5" aria-hidden />}
						<span aria-hidden>
							<Picture g={sampleOf(g, {})} at={5} size={32} />
						</span>
						{TOPIC_LAYOUTS[g.layout].name}
					</button>
					{styleOpen && (
						<div role="radiogroup" aria-label="Look" className="grid grid-cols-3 gap-1">
							{(Object.keys(TOPIC_LAYOUTS) as TopicLayout[]).map((layout) => {
								const look = TOPIC_LAYOUTS[layout];
								return (
									<button
										key={layout}
										role="radio"
										aria-checked={g.layout === layout}
										title={look.note}
										// A look comes with its own colours and movement (a template); both can be changed after.
										onClick={() => {
											update(g.id, { layout, color: look.color, ink: look.ink, accent: look.accent, motion: look.motion, round: look.round, numbers: look.numbers });
											showAll(g);
										}}
										className={`flex flex-col items-center gap-0.5 rounded-lg border bg-background px-0.5 pt-1.5 pb-1 text-[11px] leading-tight ${g.layout === layout ? PICKED : "border-foreground/20"}`}
									>
										<Picture g={sampleOf(g, { layout, color: look.color, ink: look.ink, accent: look.accent })} at={5} />
										{look.name}
									</button>
								);
							})}
						</div>
					)}
				</ToolGroup>

				<AppearanceCard
					choices={(Object.keys(TOPIC_MOTIONS) as TopicMotion[]).map((motion) => ({ id: motion, name: TOPIC_MOTIONS[motion].name, note: TOPIC_MOTIONS[motion].note, sample: (run: number) => <MotionSample g={g} motion={motion} run={run} /> }))}
					value={g.motion}
					onPick={(motion) => update(g.id, { motion })}
				>
					<span className="text-xs text-foreground/70">
						<Switch on={g.dim} label="The ones before fade back" onChange={(dim) => update(g.id, { dim })} />
						<Switch on={Boolean(g.glow)} label="Glow on the one being talked about" onChange={(glow) => update(g.id, { glow: glow ? true : undefined })} />
					</span>
				</AppearanceCard>

				<TransitionCard item={g} onChange={(patch) => update(g.id, patch)} />

				{/* Heading over the list (coach 3 Dec, like Kallaway's "The 6 Metrics That / Matter For Views"). Empty: none.
				    Coach 3 Dec, first try: three bare boxes said nothing, so a picture of what each box becomes, an example to fill
				    in, a line saying whether the slanted words were found, and the video put where the heading shows. */}
				<ToolGroup tone={2} title="Heading over the list">
					<p className="text-xs text-foreground/60">Up to two lines above your points, like a chapter title. Leave them empty for no heading.</p>
					{/* What the two lines become (the example while both are empty), slanted words as the video slants them. */}
					<div className="rounded-md bg-neutral-900 px-2 py-1.5 text-center leading-tight" aria-hidden>
						{sample.title.length > 0 && (
							<div className="text-sm font-semibold text-white">
								{sample.title.map((p, k) => (
									<span key={k} className={p.slant ? "font-serif font-normal italic" : undefined}>
										{p.text}
									</span>
								))}
							</div>
						)}
						{sample.tag.length > 0 && (
							<span className="mt-0.5 inline-block px-1.5 text-sm font-semibold" style={{ background: g.accent, color: g.ink }}>
								{sample.tag.map((p, k) => (
									<span key={k} className={p.slant ? "font-serif font-normal italic" : undefined}>
										{p.text}
									</span>
								))}
							</span>
						)}
					</div>
					<div className="flex flex-col gap-1">
						<label className="flex items-center gap-2 text-xs text-foreground/70">
							<span className="w-24 shrink-0">Line 1 (white)</span>
							<input value={g.title ?? ""} maxLength={TOPICS.maxText} placeholder="The 6 Metrics That" title="The white line on top. Empty: none" onChange={(e) => setHeading({ title: cleanTopic(e.target.value) || undefined })} className="min-w-0 flex-1 rounded-md border border-foreground/20 bg-background px-2 py-0.5 text-sm" />
						</label>
						<label className="flex items-center gap-2 text-xs text-foreground/70">
							<span className="w-24 shrink-0">Line 2 (box)</span>
							<input value={g.tag ?? ""} maxLength={TOPICS.maxText} placeholder="Matter For Views" title="The line under it, on a box in the Now color. Empty: none" onChange={(e) => setHeading({ tag: cleanTopic(e.target.value) || undefined })} className="min-w-0 flex-1 rounded-md border border-foreground/20 bg-background px-2 py-0.5 text-sm" />
						</label>
						<label className="flex items-center gap-2 text-xs text-foreground/70">
							<span className="w-24 shrink-0">Slanted word</span>
							<input value={g.slant ?? ""} maxLength={TOPICS.maxCue} placeholder="Views" title="Type a word from line 1 or 2, as it is written there: it is drawn slanted, in a magazine-style font" onChange={(e) => setHeading({ slant: cleanCue(e.target.value) || undefined })} className="min-w-0 flex-1 rounded-md border border-foreground/20 bg-background px-2 py-0.5 text-sm" />
						</label>
					</div>
					{g.slant?.trim() && (
						<p className={`text-xs ${slantFound ? "text-foreground/60" : "text-amber-600"}`}>{slantFound ? `"${g.slant.trim()}" is slanted.` : `"${g.slant.trim()}" is not in line 1 or 2, so nothing is slanted. Type it as it is written there.`}</p>
					)}
					{example && (
						<button type="button" onClick={() => setHeading({ title: "The 6 Metrics That", tag: "Matter For Views", slant: "Views" })} className={`${PLAIN_BUTTON} self-start text-xs`}>
							Try the example
						</button>
					)}
				</ToolGroup>

				<ToolGroup tone={3} title={`Points (${g.topics.length} of ${TOPICS.max})`}>
					{g.topics.map((t, i) => (
						<div key={i} className="flex items-center gap-1.5">
							<span className="w-5 shrink-0 text-right text-xs font-semibold tabular-nums text-foreground/60">{i + 1}</span>
							<input value={t} maxLength={TOPICS.maxText} onChange={(e) => setTopic(i, e.target.value)} aria-label={`Point ${i + 1}`} className="min-w-0 flex-1 rounded-md border border-foreground/20 bg-background px-2 py-0.5 text-sm" />
							<span className="w-14 shrink-0 text-[10px] leading-tight tabular-nums text-foreground/55" title={times[i] === null ? "Its number isn't said in this part: it comes in between the ones beside it" : "Comes in as its number is said"}>
								{g.when === "even" || g.when === "all" ? "" : times[i] === null ? "not said" : clock(times[i] as number)}
							</span>
							{g.cues && (g.when === "said" || g.when === "word") && (
								<input
									value={g.cues[i] ?? ""}
									maxLength={TOPICS.maxCue}
									placeholder={t.trim() || "What I say"}
									onChange={(e) => update(g.id, { cues: g.topics.map((_, k) => (k === i ? cleanCue(e.target.value) : (g.cues?.[k] ?? ""))) })}
									aria-label={`What you say for point ${i + 1}`}
									title="What you say for this point. Empty: the point's own words. Only these words bring it in"
									className="w-24 shrink-0 rounded-md border border-foreground/20 bg-background px-1.5 py-0.5 text-xs"
								/>
							)}
							<button onClick={() => update(g.id, { topics: g.topics.filter((_, k) => k !== i), ...(g.cues && { cues: g.cues.filter((_, k) => k !== i) }) })} disabled={g.topics.length <= 1} aria-label={`Remove point ${i + 1}`} className="rounded p-0.5 text-foreground/50 hover:bg-red-500/10 hover:text-red-600 disabled:opacity-30">
								<X className="h-3.5 w-3.5" aria-hidden />
							</button>
						</div>
					))}
					{g.topics.length < TOPICS.max && (
						<button onClick={() => update(g.id, { topics: [...g.topics, `Point ${g.topics.length + 1}`] })} className={`${PLAIN_BUTTON} self-start`}>
							<Plus className="h-3 w-3" aria-hidden /> Add a point
						</button>
					)}
				</ToolGroup>

				<ToolGroup tone={1} title="When each point shows">
					<fieldset className="flex flex-col gap-1 text-xs text-foreground/70">
						<legend className="sr-only">When each point shows</legend>
						{(
							[
								["all", "Still show all"],
								["said", "When I say its number"],
								["even", "Evenly over its strip"],
								["word", "When I say"],
							] as [TopicTiming, string][]
						).map(([when, name]) => (
							<label key={when} className="flex items-center gap-2">
								<input type="radio" name={`when-${g.id}`} checked={g.when === when} onChange={() => update(g.id, { when })} className="accent-blue-600" />
								{name}
								{when === "word" && (
									<input
										value={g.cue}
										maxLength={TOPICS.maxCue}
										placeholder="ข้อที่ / Number"
										onFocus={() => g.when !== "word" && update(g.id, { when: "word" })}
										onChange={(e) => update(g.id, { when: "word", cue: e.target.value.replace(/[\n\r\t{}\\]/g, " ") })}
										aria-label="The words said before each number"
										className="min-w-0 flex-1 rounded-md border border-foreground/20 bg-background px-2 py-0.5 text-sm"
									/>
								)}
							</label>
						))}
					</fieldset>
					{(g.when === "said" || g.when === "word") && (
						// Coach 2 Dec: someone says "First", then "Number two": each point's words can be typed in, for sure.
						<span className="text-xs text-foreground/70">
							<Switch on={Boolean(g.cues)} label="Type what I say for each point" onChange={(on) => update(g.id, { cues: on ? g.topics.map(() => "") : undefined })} />
						</span>
					)}
					<span className="text-[11px] text-foreground/55">
						{g.when === "all"
							? "Every point comes in at the start, one right after another, and they all stay."
							: g.when === "said"
								? `Say "ข้อ 1", "number one", "first", "two", "3"… (mixed is fine) while its strip runs. A number not said comes in between the ones beside it. Fix a misheard number in the script and it counts.`
								: g.when === "word"
									? "(Then a number: the AI shows the point with that number.) In the video's language, and numbers said in English count too."
									: "Drag its strip on the timeline to set when it starts and ends."}
					</span>
				</ToolGroup>

				<ToolGroup tone={2} title="Look">
					{range("Width", g.size, TOPICS.size.min, TOPICS.size.max, 0.01, `${Math.round(g.size * 100)}%`, (size) => update(g.id, { size }), 0.86)}
					{range("Text size", g.text, TOPICS.text.min, TOPICS.text.max, 1, `${g.text}px`, (text) => update(g.id, { text }), 60)}
					{(g.layout === "cards" || g.layout === "plain" || g.layout === "ranked") && range("Corners", g.round, 0, 1, 0.01, `${Math.round(g.round * 100)}%`, (r) => update(g.id, { round: r }), TOPIC_LAYOUTS[g.layout].round)}
					<span className="text-xs text-foreground/70">
						<Switch on={g.numbers} label="Numbers" onChange={(numbers) => update(g.id, { numbers })} />
					</span>
					{g.layout === "pyramid" && (
						<div role="radiogroup" aria-label="Where point 1 is" className="flex items-center gap-2 text-xs text-foreground/70">
							<span className="w-16 shrink-0">Point 1</span>
							{(
								[
									["top", "At the tip"],
									["bottom", "At the base"],
								] as const
							).map(([order, name]) => (
								<button key={order} role="radio" aria-checked={g.order === order} onClick={() => update(g.id, { order })} className={`rounded-md border px-2 py-0.5 ${g.order === order ? PICKED : "border-foreground/20"}`}>
									{name}
								</button>
							))}
						</div>
					)}
					<FontField
						key={g.id}
						label="List font"
						inherit="Kanit"
						value={g.font === "own" ? ownValue(g.ownFont) : (g.font ?? "")}
						current={g.font === "own" ? g.ownFont : undefined}
						myFonts={myFonts}
						onPick={(value) => {
							const choice = fontChoice(value, g.ownFont, myFonts);
							if (choice) update(g.id, { font: choice.font as TopicsGraphic["font"], ownFont: choice.ownFont });
						}}
						onUploaded={(font) => update(g.id, { font: "own", ownFont: font })}
					/>
					{swatches("Shapes", EDGE_COLORS, g.color, (color) => update(g.id, { color }))}
					{swatches("Letters", EDGE_COLORS, g.ink, (ink) => update(g.id, { ink }))}
					{swatches("Now", TEXT_COLORS, g.accent, (accent) => update(g.id, { accent }))}
				</ToolGroup>

				<ToolGroup tone={1} title="Make room">
					<span className="text-[11px] text-foreground/55">You get smaller while this list shows, so the list can be big. It also shows on the timeline as its own strip.</span>
					<div role="radiogroup" aria-label="How you get smaller" className="flex flex-wrap items-center gap-1 text-xs">
						{(
							[
								[null, "Off"],
								["frame", "Frame me"],
								["cutout", "Cut me out"],
							] as [RoomKind | null, string][]
						).map(([kind, name]) => (
							<button
								key={name}
								role="radio"
								aria-checked={roomKind(g) === kind}
								disabled={kind === "frame" && roomKind(g) !== "frame" && frames.length >= FRAME.maxItems}
								onClick={() => setRoomKind(g, kind)}
								className={`rounded-md border px-2 py-0.5 disabled:opacity-40 ${roomKind(g) === kind ? PICKED : "border-foreground/20"}`}
							>
								{name}
							</button>
						))}
					</div>
					{roomKind(g) && (
						<div role="radiogroup" aria-label="Where you go" className="flex flex-wrap items-center gap-1 text-xs text-foreground/70">
							<span className="w-16 shrink-0">Where</span>
							{ROOM_SPOTS.map((spot) => {
								const on = Math.abs(roomX(g) - spot.x) < 0.01;
								return (
									<button key={spot.id} role="radio" aria-checked={on} onClick={() => moveRoom(g, spot.x)} className={`rounded-md border px-2 py-0.5 ${on ? PICKED : "border-foreground/20"}`}>
										{spot.name}
									</button>
								);
							})}
						</div>
					)}
					{(() => {
						const f = roomFrame(g);
						if (!f) return null;
						return (
							<>
								{/* You and the frame grow and shrink together (coach 2 Dec), you staying where you are in it. */}
								{range("Size", f.size, FRAME.size.min, FRAME.size.max, 0.01, `${Math.round(f.size * 100)}%`, (size) => changeFrame(g, { size, zoom: Math.min(FRAME.zoom.max, Math.max(FRAME.zoom.min, Math.round(((f.zoom * size) / f.size) * 1000) / 1000)) }))}
								<div role="radiogroup" aria-label="Shape" className="flex flex-wrap items-center gap-1 text-xs text-foreground/70">
									<span className="w-16 shrink-0">Shape</span>
									{ROOM_SHAPES.map((shape) => (
										<button key={shape.id} role="radio" aria-checked={f.shape === shape.id} onClick={() => changeFrame(g, { shape: shape.id })} className={`rounded-md border px-2 py-0.5 ${f.shape === shape.id ? PICKED : "border-foreground/20"}`}>
											{shape.name}
										</button>
									))}
								</div>
								{f.shape === "rounded" && range("Corners", f.round ?? FRAME.round.start, FRAME.round.min, FRAME.round.max, 0.01, `${Math.round(((f.round ?? FRAME.round.start) / FRAME.round.max) * 100)}%`, (round) => changeFrame(g, { round }), FRAME.round.start)}
								{range("Border", f.border, 0, FRAME.border.max, 1, `${f.border}px`, (border) => changeFrame(g, { border }), FRAME.border.start)}
								{f.border > 0 && swatches("Border colour", BORDER_COLORS, f.borderColor, (borderColor) => changeFrame(g, { borderColor }))}
								{onOpenRoom && (
									<button onClick={() => onOpenRoom("frame", f.id)} className={`${PLAIN_BUTTON} self-start`}>
										<ExternalLink className="h-3 w-3" aria-hidden /> More in Frame Me
									</button>
								)}
							</>
						);
					})()}
					{(() => {
						const c = roomCut(g);
						if (!c) return null;
						return (
							<>
								{range("Size", c.speakerScale ?? ROOM.cut, INSERT.scale.min, INSERT.scale.max, 0.01, `${Math.round((c.speakerScale ?? ROOM.cut) * 100)}%`, (speakerScale) => changeCut(g, { speakerScale }))}
								{range("Darken", c.dim ?? 0, 0, BACKDROP.dim.max, 0.05, `${Math.round((c.dim ?? 0) * 100)}%`, (dim) => changeCut(g, { dim }), 0)}
								<span className="text-[11px] text-foreground/55">Press Cut me out in the Cutout box once, so you can be cut out here.</span>
								{onOpenRoom && (
									<button onClick={() => onOpenRoom("cutout", c.id)} className={`${PLAIN_BUTTON} self-start`}>
										<ExternalLink className="h-3 w-3" aria-hidden /> Open in Cutout
									</button>
								)}
							</>
						);
					})()}
				</ToolGroup>

				<ToolGroup tone={3} title="Position">
					{range("Left / right", g.x, 0, 1, 0.005, `${Math.round(g.x * 100)}%`, (x) => update(g.id, { x }))}
					{range("Up / down", g.y, 0, 1, 0.005, `${Math.round(g.y * 100)}%`, (y) => update(g.id, { y }))}
				</ToolGroup>
			</div>
		);
	};

	const header = (g: TopicsGraphic) => {
		const place = layerPlace(graphics, g.id);
		const isOpen = open === g.id;
		const icon = "rounded p-1 text-foreground/50 hover:bg-foreground/10 hover:text-foreground disabled:opacity-30";
		if (renaming?.id === g.id)
			return (
				<form
					className="flex items-center gap-1"
					onSubmit={(e) => {
						e.preventDefault();
						update(g.id, { name: renaming.name.replace(/[\n\r\t]/g, " ").trim().slice(0, 40) || undefined });
						setRenaming(null);
					}}
				>
					<input autoFocus value={renaming.name} maxLength={40} placeholder={`${TOPIC_LAYOUTS[g.layout].name}: ${g.topics[0] || "…"}`} onChange={(e) => setRenaming({ id: g.id, name: e.target.value })} onKeyDown={(e) => e.key === "Escape" && setRenaming(null)} aria-label="List name" className="min-w-0 flex-1 rounded-md border border-foreground/20 bg-background px-2 py-0.5 text-sm" />
					<button className={`${PLAIN_BUTTON}`}>Save</button>
				</form>
			);
		return (
			<div className="flex items-center gap-1">
				<button
					onClick={() => {
						setOpen(isOpen ? null : g.id);
						if (!isOpen) showAll(g);
					}}
					aria-expanded={isOpen}
					className="flex min-w-0 flex-1 items-center gap-1 rounded p-1 text-left text-sm font-medium hover:bg-foreground/5"
				>
					{isOpen ? <ChevronDown className="h-3.5 w-3.5 shrink-0" aria-hidden /> : <ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden />}
					<span className="truncate">{g.name?.trim() || `${TOPIC_LAYOUTS[g.layout].name}: ${g.topics[0] || "…"}`}</span>
				</button>
				<button onClick={() => setRenaming({ id: g.id, name: g.name ?? "" })} title="Rename" aria-label="Rename list" className={icon}>
					<Pencil className="h-3.5 w-3.5" aria-hidden />
				</button>
				<span className="shrink-0 text-[11px] text-foreground/60">{place ? `${place.at}/${place.of}` : "1/1"}</span>
				<button onClick={() => onChange(moveLayer(graphics, g.id, true))} disabled={!place || place.at === place.of} title="Bring forward" aria-label="Bring forward" className={icon}>
					<ArrowUp className="h-3.5 w-3.5" aria-hidden />
				</button>
				<button onClick={() => onChange(moveLayer(graphics, g.id, false))} disabled={!place || place.at === 1} title="Send backward" aria-label="Send backward" className={icon}>
					<ArrowDown className="h-3.5 w-3.5" aria-hidden />
				</button>
				<button onClick={() => add(duplicateOf(g, total))} disabled={full} title="Duplicate: a copy right after it" aria-label="Duplicate list" className={icon}>
					<Copy className="h-3.5 w-3.5" aria-hidden />
				</button>
				<button onClick={() => setRemoving(g)} title="Delete this list" aria-label="Remove list" className="rounded p-1 text-foreground/50 hover:bg-red-500/10 hover:text-red-600">
					<Trash2 className="h-3.5 w-3.5" aria-hidden />
				</button>
			</div>
		);
	};

	return (
		<div className="flex flex-col gap-2 p-3 pt-1">
			<button onClick={addList} disabled={full} className="inline-flex items-center justify-center gap-1 rounded-md border border-dashed border-foreground/30 px-2 py-1 text-sm hover:bg-foreground/5 disabled:opacity-40">
				<Plus className="h-3.5 w-3.5" aria-hidden /> Add a list
			</button>
			{!lists.length && <p className="text-xs text-foreground/60">Up to {TOPICS.max} points on the video, each coming in as you say its number. It is added where the video is now and shows on the timeline: stretch it over the part where you go through the points.</p>}
			{full && <p className="text-xs text-foreground/60">That&apos;s the most for one video: {MAX_GRAPHICS} pointers, lines and lists together.</p>}
			{[...lists]
				.sort((a, b) => a.start - b.start)
				.map((g) => (
					<div key={g.id} className={`flex flex-col gap-2 rounded-md bg-foreground/5 p-1.5 ${open === g.id ? "ring-1 ring-blue-400" : ""}`}>
						{header(g)}
						{open === g.id && cards(g)}
					</div>
				))}
			{removing && (
				<ConfirmDelete
					name={removing.name?.trim() ? `"${removing.name.trim()}"` : `this ${TOPIC_LAYOUTS[removing.layout].name} list`}
					onCancel={() => setRemoving(null)}
					onConfirm={() => {
						onChange(graphics.filter((g) => g.id !== removing.id));
						setRemoving(null);
					}}
				/>
			)}
		</div>
	);
}
