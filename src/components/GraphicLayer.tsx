"use client";

import { type PointerEvent as ReactPointerEvent, useEffect, useId, useMemo, useRef } from "react";
import { type ArrowGraphic, drawOutline, drawState, type Graphic, graphicOutline, graphicPose, graphicShine, type LineGraphic, lineOutline, lineState, shineColor } from "@/lib/graphics";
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

	// Topics are drawn by TopicsLayer, under these (as in the final video: TOPICS_LAYER in render.py).
	const shown = graphics.filter((g): g is ArrowGraphic | LineGraphic => g.kind !== "topics");
	if (!shown.length) return null;
	return (
		<svg viewBox={`0 0 ${width} ${height}`} width={width} height={height} style={{ position: "absolute", left: 0, top: 0, pointerEvents: "none", overflow: "hidden" }}>
			{shown.map((g) => {
				const line = g.kind === "line" ? lineState(g, time) : null;
				const pose = g.kind === "line" ? line && { opacity: line.opacity, x: g.x * width, y: g.y * height } : graphicPose(g, time, width, height);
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
						{g.kind === "line" ? <Line graphic={g} width={width} drawn={line?.drawn ?? 1} grab={Boolean(onChange)} /> : g.anim === "draw" ? <DrawnArrow graphic={g} width={width} drawn={drawState(g, time)?.drawn ?? 1} /> : <Arrow graphic={g} width={width} shine={graphicShine(g, time, width)} />}
					</g>
				);
			})}
		</svg>
	);
}

// A Highlight line round its middle, as much of it as is drawn (lineOutline). grab: also an unseen band along the whole
// line, wide enough to take hold of a thin one, with a finger too.
function Line({ graphic, width, drawn, grab }: { graphic: LineGraphic; width: number; drawn: number; grab: boolean }) {
	const { style, anim, angle, size, thick } = graphic;
	// To a tenth of a px: the full decimals made paths long enough to stutter with many dashed lines drawing at once.
	const path = useMemo(() => svgPath(lineOutline({ style, anim, angle, size, thick }, width, drawn).map((polygon) => polygon.map(([x, y]): [number, number] => [Math.round(x * 10) / 10, Math.round(y * 10) / 10]))), [style, anim, angle, size, thick, width, drawn]);
	const long = size * width;
	const high = Math.max(60, thick * 3);
	return (
		<>
			<path d={path} fill={graphic.color} />
			{grab && <rect x={-long / 2} y={-high / 2} width={long} height={high} transform={`rotate(${angle})`} fill="transparent" style={{ pointerEvents: "all" }} />}
		</>
	);
}

// A Draw arrow with the pen that far (drawOutline): the arrow as it fills in, the pen's trace over it, the marks on top.
export function DrawnArrow({ graphic, width, drawn }: { graphic: ArrowGraphic; width: number; drawn: number }) {
	const { style, angle, size } = graphic;
	const parts = useMemo(() => {
		const outline = drawOutline({ style, angle, size }, width, drawn);
		return { pen: svgPath(outline.pen), fill: svgPath(outline.fill), marks: svgPath(outline.marks), solid: outline.solid };
	}, [style, angle, size, width, drawn]);
	return (
		<>
			{parts.fill && <path d={parts.fill} fill={graphic.color} stroke={graphic.edge ? graphic.edgeColor : "none"} strokeWidth={graphic.edge * 2} strokeLinejoin="round" style={{ paintOrder: "stroke" }} opacity={parts.solid} />}
			{parts.pen && <path d={parts.pen} fill={graphic.color} />}
			{parts.marks && <path d={parts.marks} fill={graphic.edgeColor} opacity={parts.solid} />}
		</>
	);
}

// An arrow's shapes round its middle: fill over its outline, the passing light (Reflect), the finger lines on top.
export function Arrow({ graphic, width, shine }: { graphic: ArrowGraphic; width: number; shine: number[][] | null }) {
	const clip = useId();
	const { style, angle, size } = graphic;
	const paths = useMemo(() => {
		const outline = graphicOutline({ style, angle, size }, width);
		return { fill: svgPath(outline.fill), marks: svgPath(outline.marks) };
	}, [style, angle, size, width]);
	return (
		<>
			{/* The outline lies behind the fill, as the final video's does: only its outer half shows. */}
			<path d={paths.fill} fill={graphic.color} stroke={graphic.edge ? graphic.edgeColor : "none"} strokeWidth={graphic.edge * 2} strokeLinejoin="round" style={{ paintOrder: "stroke" }} />
			{shine?.map(([left, right, solid], n) => (
				<g key={n}>
					<clipPath id={`${clip}-${n}`}>
						<rect x={left} y={-width * 2} width={right - left} height={width * 4} />
					</clipPath>
					<path d={paths.fill} fill={shineColor(graphic.color)} fillOpacity={solid} clipPath={`url(#${clip}-${n})`} />
				</g>
			))}
			{paths.marks && <path d={paths.marks} fill={graphic.edgeColor} />}
		</>
	);
}
