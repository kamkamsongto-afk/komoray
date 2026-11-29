"use client";

import { Square } from "lucide-react";
import { useEffect, useRef } from "react";

type Props = {
	percent?: number; // how far along; left out until the machine has started
	part?: string; // "0:12–0:30" when only that stretch is being made (Make this part)
	stopping: boolean;
	onStop: () => void;
};

// A pill, so it is not taken for a button (coach 29 Nov). How far Make video has come, beside its button, where the eye already is (coach 29 Nov: a short, thick bar that shows
// at once, instead of a line across the whole page that made the wait look long). It moves the others in the header to
// the left while it is there.
export function RenderStatus({ percent, part, stopping, onStop }: Props) {
	const box = useRef<HTMLDivElement>(null);
	// Pressed on the timeline (Make this part), with the top of the page scrolled away: brought into view.
	useEffect(() => {
		box.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
	}, []);
	const done = Math.min(100, Math.max(0, percent ?? 0));
	const words = percent === undefined ? "Starting…" : `${part ? "Part" : "Video"} ${done}%`;
	const text = "absolute inset-0 flex items-center justify-center text-sm font-semibold tabular-nums whitespace-nowrap";
	return (
		<div ref={box} className="flex items-center gap-1.5">
			<button onClick={onStop} disabled={stopping} title="Stop making it. Closing the page doesn't stop it." className="inline-flex h-10 items-center gap-1 rounded-lg border border-orange-500/70 bg-orange-500/20 px-2 text-xs font-medium hover:bg-orange-500/35 disabled:opacity-60">
				<Square className="h-3 w-3 shrink-0 fill-orange-500 text-orange-500" aria-hidden />
				{stopping ? "Stopping…" : "Stop"}
			</button>
			<div
				role="progressbar"
				aria-label={part ? `Making your part ${part}` : "Making your video"}
				aria-valuemin={0}
				aria-valuemax={100}
				aria-valuenow={percent === undefined ? undefined : done}
				title={`${part ? `Making your part (${part})` : "Making your video"}. Keep editing or switch tabs, you'll hear a ding when it's ready.`}
				className="relative h-10 w-40 overflow-hidden rounded-full border-2 border-blue-600 bg-blue-600/10"
			>
				{percent === undefined && <div className="absolute inset-0 animate-pulse bg-blue-600/40" />}
				<div className="absolute inset-y-0 left-0 bg-blue-600 transition-[width] duration-500" style={{ width: `${done}%` }} />
				{/* The words twice: dark over the empty part, white over the filled part. */}
				<span className={`${text} text-foreground`}>{words}</span>
				<span className={`${text} text-white transition-[clip-path] duration-500`} style={{ clipPath: `inset(0 ${100 - done}% 0 0)` }} aria-hidden>
					{words}
				</span>
			</div>
		</div>
	);
}
