"use client";

import { svgPath } from "@/lib/graphic-shapes";
import type { Graphic } from "@/lib/graphics";
import { useLayoutEffect, useRef, useState } from "react";
import { GLOW_SIGMA, HEADING_SLANT, type HeadingLine, TOPICS, topicLetters, type TopicsGraphic, topicsFrame, typedCount, typedLetter } from "@/lib/topics";

type Face = { family: string; weight: number; em: number };

// The Topics lists over the preview (lib/topics.ts), as topics_events in render.py draws them: under the arrows and
// lines, over the banners; every list's shapes first, then every list's letters (two layers there). Letters as Cutout's
// text is drawn (a row as tall as its size, its middle on the place), so they sit where libass puts them (middle_shift);
// each list in its own font (face), stretched (sx, sy) and cut (clip, Unroll) as \fscx, \fscy and \clip do there.
// slant: the family a heading's slanted words are drawn in (HEADING_SLANT, Trirong Italic loaded by PlayerFrame).
export function TopicsLayer({ graphics, time, width, height, face, slant }: { graphics: Graphic[]; time: number; width: number; height: number; face: (g: TopicsGraphic) => Face; slant: string }) {
	const frames = graphics.filter((g): g is TopicsGraphic => g.kind === "topics").map((g) => ({ id: g.id, face: face(g), ...topicsFrame(g, time, width, height) }));
	if (!frames.some((f) => f.shapes.length || f.texts.length)) return null;
	return (
		<div style={{ position: "absolute", inset: 0, pointerEvents: "none" }}>
			<svg viewBox={`0 0 ${width} ${height}`} width={width} height={height} style={{ position: "absolute", left: 0, top: 0, overflow: "hidden" }}>
				{frames.flatMap((f) =>
					f.shapes.map((s) =>
						s.blur ? (
							// Glow: soft, as libass blurs it (\blur), the blur reaching well outside the shape.
							<g key={`${f.id}-${s.id}`}>
								<filter id={`tb-${f.id}-${s.id}`} x="-100%" y="-100%" width="300%" height="300%">
									<feGaussianBlur stdDeviation={s.blur * GLOW_SIGMA} />
								</filter>
								<path d={svgPath([s.points])} fill={s.color} fillOpacity={s.opacity} filter={`url(#tb-${f.id}-${s.id})`} />
							</g>
						) : (
							<path key={`${f.id}-${s.id}`} d={svgPath([s.points])} fill={s.color} fillOpacity={s.opacity} />
						),
					),
				)}
			</svg>
			{frames.flatMap((f) => (f.heading ?? []).map((h) => <Heading key={`${f.id}-h-${h.id}`} line={h} face={f.face} slant={slant} />))}
			{frames.flatMap((f) =>
				f.texts.map((t) => {
					const letters = (
						<div
							key={`${f.id}-${t.id}`}
							style={{
								position: "absolute",
								left: t.x,
								top: t.y,
								transform: `translate(${t.anchor === "center" ? "-50%" : "0"}, -50%) scale(${t.sx}, ${t.sy})`,
								transformOrigin: t.anchor === "center" ? "50% 50%" : "0 50%",
								whiteSpace: "pre",
								fontFamily: f.face.family,
								fontWeight: f.face.weight,
								fontSize: t.size / f.face.em,
								lineHeight: `${t.size}px`,
								color: t.color,
								opacity: t.opacity,
							}}
						>
							{/* Type in: every letter there from the start (so the row sits where it will), each showing as it is typed. */}
							{t.type ? <Typed text={t.text} type={t.type} size={t.size} color={t.color} /> : t.text}
						</div>
					);
					return t.clip ? (
						<div key={`${f.id}-${t.id}`} style={{ position: "absolute", inset: 0, clipPath: `inset(0px ${width - t.clip[1]}px 0px ${t.clip[0]}px)` }}>
							{letters}
						</div>
					) : (
						letters
					);
				}),
			)}
		</div>
	);
}

// A heading line (headingAt): centred on its place, its words in the list's font and the slanted ones in Trirong Italic,
// each as big as libass draws them (s: the font's full height); the tag's box round the letters (padX / padY of its size),
// opened from the left. render.py measures the letters to draw the same box (topics_events).
function Heading({ line, face, slant }: { line: HeadingLine; face: Face; slant: string }) {
	const { size, box } = line;
	// Wider than it may be (fit): the whole line drawn smaller about its middle, as render.py draws it (k there).
	const el = useRef<HTMLDivElement>(null);
	const [k, setK] = useState(1);
	const words = line.parts.map((p) => `${p.slant ? 1 : 0}${p.text}`).join("|");
	useLayoutEffect(() => {
		const measure = () => {
			const w = el.current?.offsetWidth ?? 0;
			setK(w > 0 ? Math.min(1, line.fit / w) : 1);
		};
		measure();
		document.fonts?.ready.then(measure); // again once the fonts are in, they change the width
	}, [words, size, line.fit, face.family, slant]);
	return (
		<div
			ref={el}
			style={{
				position: "absolute",
				left: line.x,
				top: line.y,
				transform: `translate(-50%, -50%) scale(${k})`,
				whiteSpace: "pre",
				fontFamily: face.family,
				fontWeight: face.weight,
				fontSize: size / face.em,
				lineHeight: `${size}px`,
				color: line.color,
				padding: box ? `${box.padY * size}px ${box.padX * size}px` : 0,
			}}
		>
			{box && <div style={{ position: "absolute", inset: 0, background: box.color, opacity: box.opacity, clipPath: `inset(0 ${(1 - box.open) * 100}% 0 0)` }} />}
			{line.parts.map((p, k) => (
				<span key={k} style={{ position: "relative", opacity: p.opacity, ...(p.slant && { fontFamily: slant, fontStyle: "italic", fontWeight: 400, fontSize: size / HEADING_SLANT.em }) }}>
					{p.text}
				</span>
			))}
		</div>
	);
}

// A text being typed in (Type in): every letter there from the start (so the row sits where it will), each showing as it is
// typed, and the cursor after the letters shown: as wide and tall as render.py's inline drawing, standing on the baseline.
function Typed({ text, type, size, color }: { text: string; type: [number, number, number]; size: number; color: string }) {
	const letters = topicLetters(text);
	const at = type[2] ? typedCount(type, letters.length) : -1;
	const cursor = <span key="cursor" style={{ display: "inline-block", width: size * TOPICS.type.caretWide, height: size * TOPICS.type.caretTall, background: color, verticalAlign: "baseline" }} />;
	return (
		<>
			{letters.map((c, k) => (
				<span key={k}>
					{k === at && cursor}
					<span style={{ opacity: typedLetter(type, k) }}>{c}</span>
				</span>
			))}
			{at === letters.length && cursor}
		</>
	);
}
