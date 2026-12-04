"use client";

import { BG_MOTION, BG_MOTIONS, BG_SPEED_LEGACY, type BgMotion } from "@/lib/bg-motion";

// One control for a background picture or clip that moves while it shows (coach 23 Nov): pick one way (Still, Zoom in / out,
// Pan left / right, Tilt up / down), then Amount and Speed on sliders. Used by Layout, Frame Me and Cutout, so they all look
// and work the same. motion undefined = Still. The maths is in lib/bg-motion.ts.
// Entire part (coach 25 Nov) is Speed 1x, where the movement takes exactly the whole time the picture shows; unticked goes
// back to the usual speed. The Speed slider is faded then but still works: moving it unticks the box.
type Props = {
	motion: BgMotion | undefined;
	amount: number | undefined;
	speed: number | undefined;
	onMotion: (motion: BgMotion | undefined) => void;
	onAmount: (amount: number) => void;
	onSpeed: (speed: number) => void;
	tone?: string; // a colour for the picked choice (the box's blue)
};

export function BgMotionControl({ motion, amount, speed, onMotion, onAmount, onSpeed, tone = "#4D8DBA" }: Props) {
	const a = amount ?? BG_MOTION.amount.start;
	const s = speed ?? BG_SPEED_LEGACY;
	const entire = Math.abs(s - 1) < 0.001;
	// Amount (coach 25 Nov: at 0% nothing moved). A zoom's slider counts 5% steps from 5% (position 0). No longer below 0
	// (coach 4 Dec: a negative Amount turned Zoom in into a zoom out, which looked like a fault; Size makes it smaller now).
	// A video saved with one still plays it so: the slider then sits at its start until moved. A pan or tilt starts at 5%:
	// bgWindow treats anything less as 5%.
	const zooms = motion === "in" || motion === "out";
	const steps = Math.round(a * 20);
	const place = Math.max(0, steps - 1);
	const amountAt = (p: number) => ((Math.max(0, p) + 1) * 5) / 100;
	const pan = Math.max(a, 0.05);
	const slider = (label: string, value: number, min: number, max: number, step: number, show: string, set: (n: number) => void, faded = false, normal?: number) => (
		<label className={`flex items-center gap-2 text-xs text-foreground/70 ${faded ? "opacity-50" : ""}`}>
			<span className="w-16 shrink-0">{label}</span>
			<input type="range" min={min} max={max} step={step} value={value} data-default={normal} onChange={(e) => set(Number(e.target.value))} className="min-w-0 flex-1 accent-blue-600" />
			<span className="w-12 tabular-nums">{show}</span>
		</label>
	);
	return (
		<div className="flex flex-col gap-1.5">
			<div role="radiogroup" aria-label="Movement" className="grid grid-cols-4 gap-1">
				{BG_MOTIONS.map(([id, name]) => {
					const picked = (motion ?? "still") === id;
					return (
						<button
							key={id}
							role="radio"
							aria-checked={picked}
							onClick={() => { if (!picked) onMotion(id === "still" ? undefined : id); }}
							className={`rounded-md border px-1 py-1 text-[11px] leading-tight ${picked ? "font-medium" : "border-foreground/20 text-foreground/70 hover:bg-foreground/5"}`}
							style={picked ? { borderColor: tone, background: `${tone}33` } : undefined}
						>
							{name}
						</button>
					);
				})}
			</div>
			{zooms && slider("Amount", place, 0, Math.round(BG_MOTION.amount.max * 20) - 1, 1, `${Math.round(a * 100)}%`, (p) => onAmount(amountAt(p)), false, Math.round(BG_MOTION.amount.start * 20) - 1)}
			{motion && !zooms && slider("Amount", pan, 0.05, BG_MOTION.amount.max, 0.05, `${Math.round(pan * 100)}%`, onAmount, false, BG_MOTION.amount.start)}
			{motion && slider("Speed", s, BG_MOTION.speed.min, BG_MOTION.speed.max, 0.1, `${s.toFixed(1)}×`, onSpeed, entire, BG_MOTION.speed.start)}
			{motion && (
				<label className="flex items-center gap-2 text-xs text-foreground/70" title="Ticked: moves evenly from the start of this part to its end. Not ticked: the Speed above.">
					<input type="checkbox" checked={entire} onChange={(e) => onSpeed(e.target.checked ? 1 : BG_MOTION.speed.start)} className="accent-blue-600" />
					Entire part
				</label>
			)}
		</div>
	);
}
