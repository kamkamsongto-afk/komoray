"use client";

import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, Copy, Play, Plus, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { type Graphic, GRAPHIC, GRAPHIC_SECONDS, isLine, LINE, type LineGraphic, lineOutline, lineState, MAX_GRAPHICS, momentToSee, newLine } from "@/lib/graphics";
import { GRAPHIC_GAP, GRAPHIC_SHOW, GRAPHIC_TIMES, type GraphicTiming } from "@/lib/graphic-timing";
import { svgPath } from "@/lib/graphic-shapes";
import { duplicateOf, layerPlace, moveLayer } from "@/lib/layers";
import { LINE_MOTIONS, LINE_STYLES, type LineMotion, type LineStyle } from "@/lib/line-shapes";
import { TEXT_COLORS } from "@/lib/subtitle-style";
import { AngleDial } from "./AngleDial";
import { ConfirmDelete } from "./ConfirmDelete";
import { FadeSwitches } from "./FadeSwitches";
import { PICKED, ToolGroup } from "./ToolGroup";

type Props = {
	graphics: Graphic[]; // arrows and lines together (their order is their layers); this box shows the lines
	onChange: (graphics: Graphic[]) => void;
	now: () => number; // where the preview is, in seconds of the final video
	total: number; // length of the final video, seconds
	focus: string | null; // the one just clicked on the timeline: open it here
	fresh: number; // goes up when the box should show its main view again
	onReveal?: (id: string, start: number) => void; // show it: the blue line to its start, its strip picked on the timeline
	onShow?: (seconds: number) => void; // put the (still) video at this second of the final video
};

const round = (n: number) => Math.round(n * 10) / 10;
const MOTION_NOTES: Record<LineMotion, string> = {
	ltr: "Drawn from its left end",
	rtl: "Drawn from its right end",
	fade: "The whole line comes in slowly",
	scribble: "Scribbled over and back",
	zigzag: "Drawn as a zigzag",
	wave: "Drawn as an even wave",
};

// A small moving sample: the line on a square stage, appearing as `anim` does for as long as `run` keeps changing.
function Sample({ style, anim, run }: { style: LineStyle; anim: LineMotion; run: number }) {
	const rest = 1.2; // seconds into the sample: wholly there
	const [at, setAt] = useState(rest);
	useEffect(() => {
		if (!run) return;
		let frame = 0;
		const began = performance.now();
		const tick = (t: number) => {
			const seconds = (t - began) / 1000;
			setAt(seconds < 1.4 ? seconds : rest);
			if (seconds < 1.4) frame = requestAnimationFrame(tick);
		};
		frame = requestAnimationFrame(tick);
		return () => cancelAnimationFrame(frame);
	}, [run]);
	const g: LineGraphic = { ...newLine(0, 3), style, anim, size: 0.84, thick: 9, opacity: 1, timing: { mode: "times", times: 1, show: 3, gap: 0 } };
	const state = lineState(g, at);
	return (
		<svg viewBox="-50 -50 100 100" className="aspect-square w-full max-w-[29px]" aria-hidden>
			{state && <path d={svgPath(lineOutline(g, 100, state.drawn))} fill="currentColor" opacity={state.opacity} />}
		</svg>
	);
}

// The Highlight box (coach 29-30 Nov): lines under or over what matters, each with its style, direction, look and when it
// shows. The Pointer box's twin (GraphicControls).
export function LineControls({ graphics, onChange, now, total, focus, fresh, onReveal, onShow }: Props) {
	const lines = graphics.filter(isLine);
	const [open, setOpen] = useState<string | null>(focus);
	const [styles, setStyles] = useState(false); // the style shelf, folded
	const [appearing, setAppearing] = useState(false); // the Appearance card's choices, folded
	const [run, setRun] = useState<Partial<Record<string, number>>>({});
	const [removing, setRemoving] = useState<LineGraphic | null>(null);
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
	// Whatever is opened or changed here is brought into view on the video (momentToSee).
	const see = (g: Graphic) => {
		const at = momentToSee(g, now());
		if (at !== null) onShow?.(at);
	};
	const update = (id: string, patch: Partial<LineGraphic>) => {
		onChange(graphics.map((g) => (g.id === id && g.kind === "line" ? { ...g, ...patch } : g)));
		const changed = lines.find((g) => g.id === id);
		if (changed) see({ ...changed, ...patch });
	};
	const full = graphics.length >= MAX_GRAPHICS;
	const add = (g: Graphic) => {
		setOpen(g.id);
		onChange([...graphics, g]);
		onReveal?.(g.id, g.start);
	};
	const addLine = () => {
		const start = round(Math.min(now(), Math.max(0, total - 1)));
		add(newLine(start, round(Math.min(total, start + GRAPHIC_SECONDS))));
	};
	const play = (key: string) => setRun((r) => ({ ...r, [key]: (r[key] ?? 0) + 1 }));

	const range = (label: string, value: number, min: number, max: number, step: number, show: string, set: (n: number) => void) => (
		<label className="flex items-center gap-2 text-xs text-foreground/70">
			<span className="w-16 shrink-0">{label}</span>
			<input type="range" min={min} max={max} step={step} value={value} onChange={(e) => set(Number(e.target.value))} className="min-w-0 flex-1 accent-blue-600" />
			<span className="w-12 tabular-nums">{show}</span>
		</label>
	);

	const cards = (g: LineGraphic) => {
		const timing = g.timing;
		const setTiming = (patch: Partial<GraphicTiming>) => update(g.id, { timing: { ...timing, ...patch } });
		return (
			<div className="flex flex-col gap-2">
				<ToolGroup tone={1} title="Style">
					<button onClick={() => setStyles(!styles)} aria-expanded={styles} className="flex items-center gap-2 rounded-md border border-foreground/20 bg-background px-2 py-1 text-sm">
						{styles ? <ChevronDown className="h-3.5 w-3.5" aria-hidden /> : <ChevronRight className="h-3.5 w-3.5" aria-hidden />}
						<span className="w-8">
							<Sample style={g.style} anim={g.anim} run={0} />
						</span>
						{LINE_STYLES[g.style].name}
					</button>
					{styles && (
						<div role="radiogroup" aria-label="Line style" className="grid grid-cols-4 gap-1">
							{(Object.keys(LINE_STYLES) as LineStyle[]).map((style) => (
								<div key={style} className="relative min-w-0">
									<button
										role="radio"
										aria-checked={g.style === style}
										onClick={() => update(g.id, { style })}
										className={`flex h-full w-full flex-col items-center rounded-lg border bg-background px-0.5 pt-1.5 pb-0.5 text-[10px] leading-tight ${g.style === style ? PICKED : "border-foreground/20"}`}
									>
										<Sample style={style} anim={g.anim} run={run[style] ?? 0} />
										{LINE_STYLES[style].name}
									</button>
									<button
										onClick={() => {
											update(g.id, { style });
											play(style);
										}}
										title="Pick it and play a sample"
										aria-label={`Play a sample of ${LINE_STYLES[style].name}`}
										className="absolute top-0 right-0 rounded p-0.5 text-foreground/60 hover:bg-foreground/10"
									>
										<Play className="h-2.5 w-2.5" aria-hidden />
									</button>
								</div>
							))}
						</div>
					)}
				</ToolGroup>

				<ToolGroup tone={2} title="Direction">
					<AngleDial angle={g.angle} onChange={(angle) => update(g.id, { angle })} />
				</ToolGroup>

				<ToolGroup tone={3} title="Line">
					{range("Length", g.size, GRAPHIC.size.min, GRAPHIC.size.max, 0.01, `${Math.round(g.size * 100)}%`, (size) => update(g.id, { size }))}
					{range("Thickness", g.thick, LINE.thick.min, LINE.thick.max, 1, `${g.thick}px`, (thick) => update(g.id, { thick }))}
					<div className="flex items-center gap-2 text-xs text-foreground/70">
						<span className="w-16 shrink-0">Color</span>
						<div className="flex flex-wrap items-center gap-1">
							{TEXT_COLORS.map((c) => (
								<button key={c} onClick={() => update(g.id, { color: c })} aria-label={`Color ${c}`} className={`h-5 w-5 rounded-full border-2 ${g.color === c ? "border-blue-600" : "border-foreground/20"}`} style={{ background: c }} />
							))}
							<input type="color" value={g.color} onChange={(e) => update(g.id, { color: e.target.value.toUpperCase() })} aria-label="Any color" className="h-5 w-7 cursor-pointer rounded border border-foreground/20 bg-transparent" />
						</div>
					</div>
					{range("Strength", g.opacity, LINE.opacity.min, LINE.opacity.max, 0.05, `${Math.round(g.opacity * 100)}%`, (opacity) => update(g.id, { opacity }))}
				</ToolGroup>

				<ToolGroup tone={1} title="Position">
					{range("Across", g.x, 0, 1, 0.005, `${Math.round(g.x * 100)}%`, (x) => update(g.id, { x }))}
					{range("Down", g.y, 0, 1, 0.005, `${Math.round(g.y * 100)}%`, (y) => update(g.id, { y }))}
					<span className="text-[11px] text-foreground/55">Or pause the video while it shows and drag it.</span>
				</ToolGroup>

				<ToolGroup tone={2} title="Appearance">
					<button onClick={() => setAppearing(!appearing)} aria-expanded={appearing} className="flex items-center gap-2 rounded-md border border-foreground/20 bg-background px-2 py-1 text-sm">
						{appearing ? <ChevronDown className="h-3.5 w-3.5" aria-hidden /> : <ChevronRight className="h-3.5 w-3.5" aria-hidden />}
						{LINE_MOTIONS[g.anim].name}
					</button>
					{appearing && (
						<div role="radiogroup" aria-label="How it appears" className="grid grid-cols-3 gap-1">
							{(Object.keys(LINE_MOTIONS) as LineMotion[]).map((anim) => (
								<button
									key={anim}
									role="radio"
									aria-checked={g.anim === anim}
									onClick={() => {
										update(g.id, { anim });
										play(`anim-${anim}`);
									}}
									title={MOTION_NOTES[anim]}
									className={`flex min-w-0 flex-col items-center rounded-lg border bg-background px-0.5 py-1 text-[10px] leading-tight ${g.anim === anim ? PICKED : "border-foreground/20"}`}
								>
									<Sample style={g.style} anim={anim} run={run[`anim-${anim}`] ?? 0} />
									{LINE_MOTIONS[anim].name}
								</button>
							))}
						</div>
					)}
					<FadeSwitches item={g} onChange={(patch) => update(g.id, patch)} />
					<fieldset className="flex flex-col gap-1 text-xs text-foreground/70">
						<legend className="sr-only">How often it appears</legend>
						<label className="flex items-center gap-2">
							<input type="radio" name={`repeat-${g.id}`} checked={timing.mode === "to-end"} onChange={() => setTiming({ mode: "to-end" })} className="accent-blue-600" />
							Again and again, to the end of its strip
						</label>
						<label className="flex items-center gap-2">
							<input type="radio" name={`repeat-${g.id}`} checked={timing.mode === "times"} onChange={() => setTiming({ mode: "times" })} className="accent-blue-600" />
							<input
								type="number"
								min={GRAPHIC_TIMES.min}
								max={GRAPHIC_TIMES.max}
								value={timing.times}
								onChange={(e) => setTiming({ mode: "times", times: Math.round(Math.min(GRAPHIC_TIMES.max, Math.max(GRAPHIC_TIMES.min, Number(e.target.value) || 1))) })}
								aria-label="Number of times"
								className="w-14 rounded border border-foreground/20 bg-background px-1 py-0.5 text-sm"
							/>
							times
						</label>
					</fieldset>
					{range("Show for", timing.show, GRAPHIC_SHOW.min, 30, GRAPHIC_SHOW.step, `${timing.show}s`, (show) => setTiming({ show: round(show) }))}
					{!(timing.mode === "times" && timing.times === 1) && range("Gap", timing.gap, GRAPHIC_GAP.min, 30, GRAPHIC_GAP.step, `${timing.gap}s`, (gap) => setTiming({ gap }))}
					<span className="text-[11px] text-foreground/55">Drag its strip on the timeline to set when it starts and ends.</span>
				</ToolGroup>
			</div>
		);
	};

	const header = (g: LineGraphic) => {
		const place = layerPlace(graphics, g.id);
		const isOpen = open === g.id;
		const icon = "rounded p-1 text-foreground/50 hover:bg-foreground/10 hover:text-foreground disabled:opacity-30";
		return (
			<div className="flex items-center gap-1">
				<button
					onClick={() => {
						setOpen(isOpen ? null : g.id);
						if (!isOpen) see(g);
					}}
					aria-expanded={isOpen}
					className="flex min-w-0 flex-1 items-center gap-1 rounded p-1 text-left text-sm font-medium hover:bg-foreground/5"
				>
					{isOpen ? <ChevronDown className="h-3.5 w-3.5 shrink-0" aria-hidden /> : <ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden />}
					<span className="truncate">{LINE_STYLES[g.style].name} line</span>
				</button>
				<span className="shrink-0 text-[11px] text-foreground/60" title="Its layer among the lines and arrows showing with it">
					{place ? `${place.at}/${place.of}` : "1/1"}
				</span>
				<button onClick={() => onChange(moveLayer(graphics, g.id, true))} disabled={!place || place.at === place.of} title="Bring forward" aria-label="Bring forward" className={icon}>
					<ArrowUp className="h-3.5 w-3.5" aria-hidden />
				</button>
				<button onClick={() => onChange(moveLayer(graphics, g.id, false))} disabled={!place || place.at === 1} title="Send backward" aria-label="Send backward" className={icon}>
					<ArrowDown className="h-3.5 w-3.5" aria-hidden />
				</button>
				<button onClick={() => add(duplicateOf(g, total))} disabled={full} title="Duplicate: a copy right after it" aria-label="Duplicate line" className={icon}>
					<Copy className="h-3.5 w-3.5" aria-hidden />
				</button>
				<button onClick={() => setRemoving(g)} title="Delete this line" aria-label="Remove line" className="rounded p-1 text-foreground/50 hover:bg-red-500/10 hover:text-red-600">
					<Trash2 className="h-3.5 w-3.5" aria-hidden />
				</button>
			</div>
		);
	};

	return (
		<div className="flex flex-col gap-2 p-3 pt-1">
			<button onClick={addLine} disabled={full} className="inline-flex items-center justify-center gap-1 rounded-md border border-dashed border-foreground/30 px-2 py-1 text-sm hover:bg-foreground/5 disabled:opacity-40">
				<Plus className="h-3.5 w-3.5" aria-hidden /> Add a line
			</button>
			{!lines.length && <p className="text-xs text-foreground/60">Underline what matters. A line is added where the video is now and shows on the timeline.</p>}
			{full && <p className="text-xs text-foreground/60">That&apos;s the most for one video: {MAX_GRAPHICS} pointers and lines together.</p>}
			{[...lines]
				.sort((a, b) => a.start - b.start)
				.map((g) => (
					<div key={g.id} className={`flex flex-col gap-2 rounded-md bg-foreground/5 p-1.5 ${open === g.id ? "ring-1 ring-blue-400" : ""}`}>
						{header(g)}
						{open === g.id && cards(g)}
					</div>
				))}
			{removing && (
				<ConfirmDelete
					name={`this ${LINE_STYLES[removing.style].name} line`}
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
