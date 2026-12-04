"use client";

import type { ReactNode } from "react";
import { LIMITS } from "@/lib/subtitle-style";
import { ToolGroup } from "./ToolGroup";

type Stretch = { id: string; start: number; end: number; subAt?: number }; // seconds of the final video

// The subtitles' own height while one thing shows, kept on that thing (subAt, lib/timeline.ts withItemSpots).
// at: the height set there, or null = as the rest.
export type SubtitlesHere = {
	at: (item: Stretch) => number | null;
	normal: number;
	set: (item: Stretch, position: number | null) => void;
};

// The "Subtitles here" card, the same in the Layout, Frame Me, Cutout and Banners boxes (coach 20 and 26 Nov): what is
// shown often sits where the subtitles are. children: buttons of the box's own. No "Same as the rest" button (coach 4 Dec:
// a height here only ever counts while this shows, so it isn't needed): clicking "Height" puts it back quietly.
export function SubtitlesCard({ item, subtitles, tone, children }: { item: Stretch; subtitles: SubtitlesHere; tone: 1 | 2 | 3; children?: ReactNode }) {
	const own = subtitles.at(item);
	return (
		<ToolGroup tone={tone} title="Subtitles here">
			<label className="flex items-center gap-2 text-xs text-foreground/70">
				<span className={`w-16 shrink-0 ${own !== null ? "cursor-pointer hover:text-foreground" : ""}`} title={own !== null ? "Click: back to the height of the rest" : undefined} onClick={own !== null ? () => subtitles.set(item, null) : undefined}>
					Height
				</span>
				<input type="range" min={LIMITS.position.min} max={LIMITS.position.max} step={0.01} value={own ?? subtitles.normal} onChange={(e) => subtitles.set(item, Math.round(Number(e.target.value) * 1000) / 1000)} className="min-w-0 flex-1 accent-blue-600" />
				<span className="w-12 tabular-nums">{own === null ? "As the rest" : `${Math.round(own * 100)}%`}</span>
			</label>
			{own !== null && <p className="text-[11px] text-foreground/55">Subtitles of this part are separate from other parts.</p>}
			{children && (
				<div className="flex flex-wrap gap-1" title="Only while this shows: it moves with this on the timeline. Once set, you can also drag the subtitles on the video while it shows.">
					{children}
				</div>
			)}
		</ToolGroup>
	);
}
