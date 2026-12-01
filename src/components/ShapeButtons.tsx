"use client";

import { type Format, FORMATS, type SubtitleStyle } from "@/lib/subtitle-style";

const LONG = 14; // px, the longer side of the little picture

// The video's shape, small, in the header's second row beside Cut Vibe (coach 30 Nov and 2 Dec; it was a box of its own
// in the side menu): choices about the whole video, near the button that makes it.
export function ShapeButtons({ style, onChange }: { style: SubtitleStyle; onChange: (style: SubtitleStyle) => void }) {
	return (
		<div className="flex gap-1" role="radiogroup" aria-label="Video shape">
			{(Object.keys(FORMATS) as Format[]).map((f) => {
				const { width, height } = FORMATS[f];
				const picked = style.format === f;
				return (
					<button
						key={f}
						type="button"
						role="radio"
						aria-checked={picked}
						title={`${f}: best for ${FORMATS[f].for}`}
						// Pressing the shape already in use changes nothing: it would put the subtitles back to the shape's own height.
						onClick={() => !picked && onChange({ ...style, format: f, position: FORMATS[f].position })}
						className={`flex items-center gap-1 rounded-md border px-1.5 py-1 text-[11px] tabular-nums ${picked ? "border-blue-600 bg-blue-600/10 font-semibold text-foreground" : "border-foreground/20 text-foreground/70 hover:bg-foreground/5"}`}
					>
						<span className="flex h-3.5 w-3.5 items-center justify-center" aria-hidden>
							<span className={`block rounded-[2px] border-[1.5px] ${picked ? "border-blue-600" : "border-current"}`} style={{ width: (LONG * width) / Math.max(width, height), height: (LONG * height) / Math.max(width, height) }} />
						</span>
						{f}
					</button>
				);
			})}
		</div>
	);
}
