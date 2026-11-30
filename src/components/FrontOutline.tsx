"use client";

import { useEffect, useId, useState } from "react";
import { type BehindText, type Pose, rowShifts } from "@/lib/behind";

let measurer: CanvasRenderingContext2D | null = null; // one for all: asked on every frame the preview draws
function measuringPen() {
	if (typeof document !== "undefined") measurer ??= document.createElement("canvas").getContext("2d");
	return measurer;
}

// How far below a line's middle the browser puts its baseline, px: half of what the font reaches up less what it
// reaches down, as CSS places text in a line of any height. The filled words are drawn by CSS, so the line must sit
// on the same baseline. Asked again once the font has come.
function useBaseline(family: string, weight: number, size: number) {
	const [, setLoaded] = useState(0);
	useEffect(() => {
		let wanted = true;
		void Promise.allSettled(family.split(",").map((one) => document.fonts.load(`${weight} 100px ${one.trim()}`, "กิ้Aaéż"))).then(() => wanted && setLoaded((n) => n + 1));
		return () => {
			wanted = false;
		};
	}, [family, weight]);
	const pen = measuringPen();
	if (!pen) return size * 0.35;
	pen.font = `${weight} ${size}px ${family}`;
	const { fontBoundingBoxAscent: up, fontBoundingBoxDescent: down } = pen.measureText("x");
	return (up - down) / 2;
}

// The outline a Cutout text gets in front of the speaker (frontLook in lib/behind.ts): a line round each letter with
// nothing inside, as libass draws \bord with clear letters in the final video (build_behind in render.py). CSS can't
// make one (a text stroke runs over the letters and has sharp corners), so it is drawn in SVG: a round stroke twice
// as wide, with the letters themselves cut out of it. Each row on its own, as each is its own line in the final video.
// size: the CSS font size. Everything in px of the 1080-wide video; the whole screen is the canvas.
export function FrontOutline({ rows, align, step, family, weight, size, color, line, opacity, pose, width, height }: { rows: string[]; align?: BehindText["align"]; step: number; family: string; weight: number; size: number; color: string; line: number; opacity: number; pose: Pose; width: number; height: number }) {
	const id = useId().replace(/[^a-zA-Z0-9]/g, "");
	const baseline = useBaseline(family, weight, size);
	const place = `translate(${pose.x} ${pose.y}) scale(${pose.sx} ${pose.sy})`;
	const anchor = pose.align === "center" ? "middle" : pose.align === "right" ? "end" : "start";
	// Align left / right: each row moved from the middle by its width, to where CSS puts the filled words.
	const pen = align && rows.length > 1 ? measuringPen() : null;
	if (pen) pen.font = `${weight} ${size}px ${family}`;
	const shifts = rowShifts(align, rows.map((row) => pen?.measureText(row).width ?? 0));
	return (
		<svg className="pointer-events-none absolute top-0 left-0" width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
			{rows.map((row, r) => {
				const letters = { x: shifts[r], y: (r - (rows.length - 1) / 2) * step + baseline, textAnchor: anchor, style: { fontFamily: family, fontWeight: weight, fontSize: size, whiteSpace: "pre" } } as const;
				const mask = `front-${id}-${r}`;
				return (
					<g key={r} opacity={opacity}>
						<mask id={mask} maskUnits="userSpaceOnUse" x={0} y={0} width={width} height={height}>
							<rect width={width} height={height} fill="white" />
							<g transform={place}>
								<text {...letters} xmlSpace="preserve" fill="black">
									{row}
								</text>
							</g>
						</mask>
						<g mask={`url(#${mask})`}>
							<g transform={place}>
								<text {...letters} xmlSpace="preserve" fill="none" stroke={color} strokeWidth={2 * line} strokeLinejoin="round" strokeLinecap="round">
									{row}
								</text>
							</g>
						</g>
					</g>
				);
			})}
		</svg>
	);
}
