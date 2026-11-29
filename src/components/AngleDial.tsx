"use client";

import { type KeyboardEvent, type PointerEvent as ReactPointerEvent, useRef } from "react";

const SNAP = 45;
const NEAR = 4; // degrees: this close to a snap, the dial settles on it

// A direction picked by turning a round dial (coach 29 Nov: free to any angle, without a row of buttons).
// Degrees clockwise, 0 = pointing right.
export function AngleDial({ angle, onChange }: { angle: number; onChange: (angle: number) => void }) {
	const dial = useRef<SVGSVGElement>(null);
	function point(e: ReactPointerEvent) {
		const box = dial.current?.getBoundingClientRect();
		if (!box) return;
		const turned = (Math.round((Math.atan2(e.clientY - box.top - box.height / 2, e.clientX - box.left - box.width / 2) * 180) / Math.PI) + 360) % 360;
		const near = Math.round(turned / SNAP) * SNAP;
		onChange((Math.abs(turned - near) <= NEAR ? near : turned) % 360);
	}
	function key(e: KeyboardEvent) {
		const way = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
		if (!way) return;
		e.preventDefault();
		onChange((Math.round(angle) + way * (e.shiftKey ? SNAP : 1) + 360) % 360);
	}
	return (
		<div className="flex items-center gap-3">
			<svg
				ref={dial}
				viewBox="-60 -60 120 120"
				className="h-28 w-28 shrink-0 cursor-grab touch-none rounded-full text-foreground focus-visible:outline-2 focus-visible:outline-blue-500"
				tabIndex={0}
				role="slider"
				aria-label="Direction in degrees"
				aria-valuemin={0}
				aria-valuemax={359}
				aria-valuenow={Math.round(angle)}
				onKeyDown={key}
				onPointerDown={(e) => {
					e.currentTarget.setPointerCapture(e.pointerId);
					point(e);
				}}
				onPointerMove={(e) => e.currentTarget.hasPointerCapture(e.pointerId) && point(e)}
			>
				<circle r={54} fill="transparent" stroke="currentColor" strokeOpacity={0.2} strokeWidth={5} />
				{Array.from({ length: 360 / SNAP }, (_, i) => (
					<circle key={i} cx={54 * Math.cos((i * SNAP * Math.PI) / 180)} cy={54 * Math.sin((i * SNAP * Math.PI) / 180)} r={2.5} fill="currentColor" fillOpacity={0.5} />
				))}
				<g transform={`rotate(${angle})`}>
					<line x1={0} y1={0} x2={40} y2={0} stroke="#2B83D1" strokeWidth={5} strokeLinecap="round" />
					<circle cx={46} cy={0} r={11} fill="#2B83D1" />
				</g>
				<circle r={5} fill="currentColor" />
			</svg>
			<div className="flex flex-col gap-1">
				<output className="text-2xl font-semibold tabular-nums">{Math.round(angle)}°</output>
				<span className="text-[11px] text-foreground/55">Drag the dial. It settles every {SNAP}°.</span>
			</div>
		</div>
	);
}
