"use client";

import { ChevronDown, ChevronRight, Play } from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import { PICKED, ToolGroup } from "./ToolGroup";

export type AppearanceChoice<T extends string> = {
	id: T;
	name: string;
	note: string;
	sample: (run: number) => ReactNode; // a small moving picture of it: still until run changes, then played once
};

// The seconds into a sample that is playing, or `rest` (arrived) while it stands still. run: goes up to play it again.
export function useSampleClock(run: number, long: number, rest: number) {
	const [at, setAt] = useState(rest);
	useEffect(() => {
		if (!run) return;
		let frame = 0;
		const began = performance.now();
		const tick = (t: number) => {
			const seconds = (t - began) / 1000;
			setAt(seconds < long ? seconds : rest);
			if (seconds < long) frame = requestAnimationFrame(tick);
		};
		frame = requestAnimationFrame(tick);
		return () => cancelAnimationFrame(frame);
	}, [run, long, rest]);
	return at;
}

// The Appearance card, the same in every box (coach 30 Nov): how the item shows, folded to the one picked; open, every
// way with a small sample. All of them play once as the card opens (standing still they look alike), and one plays
// again when it is pressed. New ways are one more entry. children: that item's other settings about how it appears
// (speed, rounds), under the choices.
export function AppearanceCard<T extends string>({ choices, value, onPick, children }: { choices: AppearanceChoice<T>[]; value: T; onPick: (id: T) => void; children?: ReactNode }) {
	const [open, setOpen] = useState(false);
	const [run, setRun] = useState<Partial<Record<string, number>>>({});
	const picked = choices.find((c) => c.id === value) ?? choices[0];
	const again = (ids: T[]) => setRun((r) => ({ ...r, ...Object.fromEntries(ids.map((id) => [id, (r[id] ?? 0) + 1])) }));
	return (
		<ToolGroup tone={2} title="Appearance">
			<button
				type="button"
				onClick={() => {
					setOpen(!open);
					if (!open) again(choices.map((c) => c.id));
				}}
				aria-expanded={open}
				className="flex items-center gap-2 rounded-md border border-foreground/20 bg-background px-2 py-1 text-sm"
			>
				{open ? <ChevronDown className="h-3.5 w-3.5" aria-hidden /> : <ChevronRight className="h-3.5 w-3.5" aria-hidden />}
				<span className="w-8" aria-hidden>
					{picked.sample(0)}
				</span>
				{picked.name}
			</button>
			{open && (
				<div role="radiogroup" aria-label="How it appears" className="grid grid-cols-4 gap-1">
					{choices.map((c) => (
						<button
							key={c.id}
							type="button"
							role="radio"
							aria-checked={value === c.id}
							title={c.note}
							onClick={() => {
								if (value !== c.id) onPick(c.id);
								again([c.id]);
							}}
							className={`relative flex min-w-0 flex-col items-center rounded-lg border bg-background px-0.5 py-1 text-center text-[10px] leading-tight ${value === c.id ? PICKED : "border-foreground/20"}`}
						>
							{/* The same play mark as on the arrow styles: pressing shows it moving. */}
							<Play className="absolute top-0.5 right-0.5 h-2.5 w-2.5 text-foreground/60" aria-hidden />
							<span className="w-8" aria-hidden>
								{c.sample(run[c.id] ?? 0)}
							</span>
							{c.name}
						</button>
					))}
				</div>
			)}
			{children}
		</ToolGroup>
	);
}
