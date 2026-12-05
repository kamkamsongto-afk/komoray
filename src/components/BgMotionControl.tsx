"use client";

import type { ReactNode } from "react";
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
	// The box's own Size slider, drawn here under the label this movement gives it (coach 4 Dec: Size and Amount side by side
	// read as one thing). size: Size as a share more than all of it just fitting (0 = just fits), null = Fill or not known yet.
	sizeRow?: (label: string) => ReactNode;
	size?: number | null;
};

// Coach 4 Dec ("I use it myself and still get lost"): the two sliders say what they do. Zoom in: Start size (the box's Size) and
// End size (Amount, shown as the size it ends at). Zoom out goes the other way: Start size (Amount) and End size (Size). Pan and
// tilt keep one size and an Extra zoom (Amount: blown up so there is room to slide). Still: Size alone. Same numbers as before.
const signed = (n: number) => `${n > 0.004 ? "+" : ""}${Math.round(n * 100)}%`;

export function BgMotionControl({ motion, amount, speed, onMotion, onAmount, onSpeed, tone = "#0ABAB5", sizeRow, size = null }: Props) {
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
			{!zooms && sizeRow?.("Size")}
			{zooms && (() => {
				// The size the zoom reaches (in) or starts from (out): Size made Amount bigger, in Size's own numbers. Fill: said so.
				const far = size === null ? `Fill +${Math.round(a * 100)}%` : signed((1 + size) * (1 + a) - 1);
				// On the same scale as Size (from -100%), so the two knobs compare at a glance, up to as far as Amount (5% .. 120%, in 5%
				// steps) can take it from this Size (agent review 4 Dec: capped at +120% it stuck when Size was big).
				const amountRow = (label: string) =>
					size === null
						? slider(label, place, 0, Math.round(BG_MOTION.amount.max * 20) - 1, 1, far, (p) => onAmount(amountAt(p)), false, Math.round(BG_MOTION.amount.start * 20) - 1)
						: slider(label, (1 + size) * (1 + a) - 1, -1, Math.max(1.2, (1 + size) * (1 + BG_MOTION.amount.max) - 1), 0.01, far, (v) => onAmount(Math.min(BG_MOTION.amount.max, Math.max(0.05, Math.round(((1 + v) / Math.max(0.01, 1 + size) - 1) * 20) / 20))));
				return motion === "in" ? (
					<>
						{sizeRow?.("Start size")}
						{amountRow("End size")}
					</>
				) : (
					<>
						{amountRow("Start size")}
						{sizeRow?.("End size")}
					</>
				);
			})()}
			{motion && !zooms && slider("Extra zoom", pan, 0.05, BG_MOTION.amount.max, 0.05, `${Math.round(pan * 100)}%`, onAmount, false, BG_MOTION.amount.start)}
			{motion && slider("Speed", s, BG_MOTION.speed.min, BG_MOTION.speed.max, 0.1, `${s.toFixed(1)}×`, onSpeed, entire, BG_MOTION.speed.start)}
			{motion && (
				<label className="flex items-center gap-2 text-xs text-foreground/70" title="Ticked: moves evenly from the start of this part to its end. Not ticked: the Speed above.">
					<input type="checkbox" checked={entire} onChange={(e) => onSpeed(e.target.checked ? 1 : BG_MOTION.speed.quick)} className="accent-blue-600" />
					Entire part
				</label>
			)}
		</div>
	);
}
