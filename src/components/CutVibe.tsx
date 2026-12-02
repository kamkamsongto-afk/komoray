"use client";

import { useRef, useState } from "react";
import { type Pace, PACES, paceSettings } from "@/lib/silences";

// Cut Vibe (coach 2 Dec; it was the Pace list in the Cuts menu): how short a pause has to be to stay in the video, on one
// slider. Its three stops are Tight (left), Natural (the middle) and Relaxed (right); it can rest anywhere between.
// The track is not even: each half covers its own stretch of seconds, so Natural sits in the middle.
const HALF = 20; // steps in each half: 0.01 s each from Tight to Natural, 0.02 s each from Natural to Relaxed
const SNAP = 1; // steps: this close to a stop counts as on it
const STOPS = [
	{ at: 0, name: "Tight", id: "tight" as const },
	{ at: HALF, name: "Natural", id: "natural" as const },
	{ at: HALF * 2, name: "Relaxed", id: "relaxed" as const },
];
const { tight, natural, relaxed } = PACES;

const secondsAt = (at: number) => {
	const [from, to, share] = at <= HALF ? [tight.minSilence, natural.minSilence, at / HALF] : [natural.minSilence, relaxed.minSilence, (at - HALF) / HALF];
	return Math.round((from + (to - from) * share) * 100) / 100;
};
const stepOf = (seconds: number) =>
	Math.round(
		seconds <= natural.minSilence
			? ((seconds - tight.minSilence) / (natural.minSilence - tight.minSilence)) * HALF
			: HALF + ((seconds - natural.minSilence) / (relaxed.minSilence - natural.minSilence)) * HALF,
	);
const snapped = (at: number) => STOPS.find((s) => Math.abs(s.at - at) <= SNAP)?.at ?? at;
const says = (at: number) => {
	const stop = STOPS.find((s) => s.at === at);
	return `${stop ? `${stop.name}${stop.id === "natural" ? " (default)" : ""} · ` : ""}cuts pauses over ${secondsAt(at)} s`;
};

export function CutVibe({ pace, busy, onChange }: { pace: Pace; busy: boolean; onChange: (pace: Pace) => void }) {
	const saved = stepOf(paceSettings(pace).minSilence);
	// While it is held, the slider shows where it is; the silences are found again when it is let go.
	const [held, setHeld] = useState<number | null>(null);
	// Read when it is let go: pointer up and the blur that follows both ask, and the silences are found once.
	const holding = useRef<number | null>(null);
	const [tip, setTip] = useState<number | null>(null); // the place under the mouse
	const at = held ?? saved;
	const release = () => {
		const to = holding.current;
		if (to === null) return;
		holding.current = null;
		setHeld(null);
		if (to === saved) return;
		onChange(STOPS.find((s) => s.at === to)?.id ?? secondsAt(to));
	};
	const shown = held ?? tip;
	return (
		<div className="g-vibe flex w-64 max-w-full flex-col" title="">
			<span className="text-[11px] font-semibold text-foreground/70">
				Cut Vibe {busy && <span className="font-normal">· finding silences…</span>}
			</span>
			<div
				className="relative"
				onPointerMove={(e) => {
					const box = e.currentTarget.getBoundingClientRect();
					setTip(snapped(Math.round(Math.min(1, Math.max(0, (e.clientX - box.left) / box.width)) * HALF * 2)));
				}}
				onPointerLeave={() => setTip(null)}
			>
				<input
					type="range"
					min={0}
					max={HALF * 2}
					step={1}
					value={at}
					disabled={busy}
					onChange={(e) => {
						holding.current = snapped(Number(e.target.value));
						setHeld(holding.current);
					}}
					onPointerUp={(e) => {
						release();
						e.currentTarget.blur(); // so ← and Space work the video again (the timeline's shortcuts)
					}}
					onKeyUp={release}
					onBlur={release}
					aria-label="Cut Vibe: how short a pause has to be to stay in the video"
					aria-valuetext={says(at)}
					className="block w-full accent-blue-600 disabled:opacity-50"
				/>
				{/* The three stops, marked on the track. */}
				<span aria-hidden className="pointer-events-none absolute inset-x-[7px] top-1/2">
					{STOPS.map((s) => (
						<span key={s.at} className="absolute h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-foreground/50 bg-background" style={{ left: `${(s.at / (HALF * 2)) * 100}%`, visibility: s.at === at ? "hidden" : "visible" }} />
					))}
				</span>
				{shown !== null && (
					<span role="tooltip" className="pointer-events-none absolute top-full z-50 mt-5 -translate-x-1/2 rounded-md bg-foreground px-2 py-1 text-[11px] whitespace-nowrap text-background shadow-lg" style={{ left: `${(shown / (HALF * 2)) * 100}%` }}>
						{says(shown)}
					</span>
				)}
			</div>
			<span className="flex justify-between text-[10px] leading-3 text-foreground/60">
				<span>Tight</span>
				<span>Natural</span>
				<span>Relaxed</span>
			</span>
		</div>
	);
}
