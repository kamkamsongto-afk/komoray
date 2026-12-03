"use client";

// The small moving pictures in the Appearance cards, moved by the very formulas the preview uses for the item.
import { BANNER_ANIMS, type Banner, type BannerAnim, bannerMotion, bannerReveal, bannerRoll } from "@/lib/banners";
import { type BehindFx, type BehindSpeed, behindMotion, type BehindText, runText } from "@/lib/behind";
import { LAYOUT, type LayoutEnter } from "@/lib/layout";
import { useSampleClock } from "./AppearanceCard";

const SECONDS = 1.8;

export function BannerSample({ anim, run }: { anim: BannerAnim; run: number }) {
	const at = useSampleClock(run, SECONDS, 1);
	const b = { start: 0, end: SECONDS, anim } as Banner;
	const move = bannerMotion(b, at);
	// A box 60 x 26 at rest in a 100 x 100 stage; bannerMotion's px are those of a 1080 wide video.
	const y = BANNER_ANIMS[anim].roll ? 37 + bannerRoll(b, at, 100, 37, 26) : 37 + move.y * 0.15;
	if (BANNER_ANIMS[anim].unroll) {
		// Opened from the left, a small roll at the cut (the sample holds a second, then starts again).
		const open = bannerReveal(b, at);
		return (
			<svg viewBox="0 0 100 100" className="aspect-square w-full">
				<defs>
					<clipPath id="unroll-sample">
						<rect x={20} y={20} width={60 * open} height={60} />
					</clipPath>
				</defs>
				<g transform="translate(50 50)" clipPath="url(#unroll-sample)">
					<g transform="translate(-50 -50)">
						<rect x={20} y={37} width={60} height={26} rx={6} fill="currentColor" opacity={0.25} />
						<rect x={30} y={47} width={40} height={6} rx={3} fill="currentColor" />
					</g>
				</g>
				{open < 1 && <rect x={20 + 60 * open - 1.5} y={35} width={3} height={30} rx={1.5} fill="currentColor" />}
			</svg>
		);
	}
	return (
		<svg viewBox="0 0 100 100" className="aspect-square w-full">
			<g transform={`translate(${50 + move.x * 0.15} ${y + 13}) scale(${move.scale})`} opacity={move.opacity}>
				<rect x={-30} y={-13} width={60} height={26} rx={6} fill="currentColor" opacity={0.25} />
				<rect x={-20} y={-3} width={40} height={6} rx={3} fill="currentColor" />
			</g>
		</svg>
	);
}

export function TextSample({ fx, speed, run }: { fx: BehindFx; speed: BehindSpeed; run: number }) {
	const running = fx === "runLeft" || fx === "runRight";
	const at = useSampleClock(run, SECONDS, running ? 0.35 : 1.5);
	const t: BehindText = { id: "s", text: "Aa", start: 0, end: SECONDS, font: "kanit", size: 520, color: "#000000", stroke: 0, strokeColor: "#000000", fx, speed, y: 0.5 };
	return (
		<svg viewBox="0 0 1080 1080" className="aspect-square w-full overflow-hidden">
			<defs>
				<clipPath id="text-unroll-sample">
					<rect x={200} y={200} width={680 * (behindMotion(t, at, 1080, 1080)[0]?.reveal ?? 1)} height={680} />
				</clipPath>
			</defs>
			{behindMotion(t, at, 1080, 1080).map((pose, k) => (
				<g key={k} clipPath={pose.reveal !== undefined ? "url(#text-unroll-sample)" : undefined}>
				<g transform={`translate(${pose.x} ${pose.y}) scale(${pose.sx} ${pose.sy})`} opacity={pose.opacity}>
					<text textAnchor={pose.align === "center" ? "middle" : pose.align === "right" ? "end" : "start"} dominantBaseline="central" fontSize={t.size} fontWeight={700} fill="currentColor" style={{ whiteSpace: "pre" }}>
						{running ? runText(t, 1080) : t.text}
					</text>
				</g>
				</g>
			))}
			{fx === "unroll" && (behindMotion(t, at, 1080, 1080)[0]?.reveal ?? 1) < 1 && <rect x={200 + 680 * (behindMotion(t, at, 1080, 1080)[0]?.reveal ?? 0) - 15} y={300} width={30} height={480} rx={15} fill="currentColor" />}
		</svg>
	);
}

// The screen split: your half above, the other half arriving below as the Layout does it.
export function LayoutSample({ enter, run }: { enter: LayoutEnter; run: number }) {
	const at = useSampleClock(run, 1.2, 1.1);
	const here = at >= 0.25;
	const p = Math.min(1, Math.max(0, (at - 0.25) / LAYOUT.slide));
	const slid = enter === "slide" ? 1 - p * p * (3 - 2 * p) : 0;
	const flash = enter === "flash" ? Math.max(0, 1 - Math.abs(at - 0.25) / 0.2) : 0;
	return (
		<svg viewBox="0 0 100 100" className="aspect-square w-full overflow-hidden">
			<rect x={18} y={6} width={64} height={here && enter !== "slide" ? 42 : 42 + 46 * slid} rx={5} fill="currentColor" opacity={0.25} />
			{(here || enter === "slide") && <rect x={18} y={52 + 52 * slid} width={64} height={42} rx={5} fill="currentColor" opacity={enter === "slide" && !here ? 0 : 0.85} />}
			<rect x={14} y={2} width={72} height={96} fill="currentColor" opacity={flash * 0.9} />
		</svg>
	);
}
