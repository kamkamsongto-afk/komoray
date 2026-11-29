"use client";

import { type PointerEvent as ReactPointerEvent, useEffect, useMemo, useRef } from "react";
import { type Graphic, graphicOutline, graphicPose } from "@/lib/graphics";
import { svgPath } from "@/lib/graphic-shapes";

type Props = {
	graphics: Graphic[];
	time: number; // seconds of the final video
	width: number; // the final video's px
	height: number;
	onChange?: (graphics: Graphic[]) => void; // dragged on the video; left out (or playing): they can't be moved
};

// The motion graphics over the preview, placed and moved as the final video draws them (graphic_events in render.py):
// over the banners and subtitles, under the channel name or logo, each over the one before it.
export function GraphicLayer({ graphics, time, width, height, onChange }: Props) {
	const latest = useRef(graphics);
	useEffect(() => {
		latest.current = graphics;
	});

	// Its middle follows the pointer. The screen shows the video smaller, so the pointer's way is measured on the box.
	function drag(e: ReactPointerEvent<SVGGElement>, g: Graphic) {
		const box = e.currentTarget.ownerSVGElement?.getBoundingClientRect();
		if (!box || !onChange || e.button !== 0) return;
		e.preventDefault();
		e.stopPropagation();
		const from = { x: e.clientX, y: e.clientY, gx: g.x, gy: g.y };
		const within = (n: number) => Math.round(Math.min(1, Math.max(0, n)) * 1000) / 1000;
		const move = (ev: PointerEvent) =>
			onChange(latest.current.map((x) => (x.id === g.id ? { ...x, x: within(from.gx + (ev.clientX - from.x) / box.width), y: within(from.gy + (ev.clientY - from.y) / box.height) } : x)));
		const stop = () => {
			window.removeEventListener("pointermove", move);
			window.removeEventListener("pointerup", stop);
			window.removeEventListener("pointercancel", stop);
		};
		window.addEventListener("pointermove", move);
		window.addEventListener("pointerup", stop);
		window.addEventListener("pointercancel", stop);
	}

	if (!graphics.length) return null;
	return (
		<svg viewBox={`0 0 ${width} ${height}`} width={width} height={height} style={{ position: "absolute", left: 0, top: 0, pointerEvents: "none", overflow: "hidden" }}>
			{graphics.map((g) => {
				const pose = graphicPose(g, time, width, height);
				if (!pose || pose.opacity <= 0.004) return null;
				return (
					<g
						key={g.id}
						transform={`translate(${pose.x} ${pose.y})`}
						opacity={pose.opacity}
						onPointerDown={(e) => drag(e, g)}
						onClick={(e) => onChange && e.stopPropagation()}
						style={onChange ? { pointerEvents: "visiblePainted", cursor: "move", touchAction: "none" } : undefined}
					>
						<Arrow graphic={g} width={width} />
					</g>
				);
			})}
		</svg>
	);
}

function Arrow({ graphic, width }: { graphic: Graphic; width: number }) {
	const { style, angle, size } = graphic;
	const paths = useMemo(() => {
		const outline = graphicOutline({ style, angle, size }, width);
		return { fill: svgPath(outline.fill), marks: svgPath(outline.marks) };
	}, [style, angle, size, width]);
	return (
		<>
			{/* The outline lies behind the fill, as the final video's does: only its outer half shows. */}
			<path d={paths.fill} fill={graphic.color} stroke={graphic.edge ? graphic.edgeColor : "none"} strokeWidth={graphic.edge * 2} strokeLinejoin="round" style={{ paintOrder: "stroke" }} />
			{paths.marks && <path d={paths.marks} fill={graphic.edgeColor} />}
		</>
	);
}
