"use client";

import { useEffect } from "react";

// The home page's moving touches (4 Dec, coach: make it "wow"). Nothing is hidden for people without JavaScript:
// the page only hides what comes in on scroll after this has run and added f-ready.
//  · .f-reveal fades up the first time it is on screen, and its doodles draw themselves.
//  · [data-scramble] letters shuffle into place the first time they are on screen.
//  · [data-ticker] steps through the studio's real first-cut steps, with a bar made of characters.
const GLYPHS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789#%&*+=-/";
const STEPS = ["Finding silences", "Marking repeated takes", "Writing your script", "Placing subtitles", "First cut ready"];
const BAR = 16;

function scramble(el: HTMLElement) {
	const text = el.dataset.scramble || el.textContent || "";
	let frame = 0;
	const total = 18;
	const timer = setInterval(() => {
		frame++;
		const shown = Math.floor((frame / total) * text.length);
		el.textContent = [...text].map((c, i) => (i < shown || c === " " ? c : GLYPHS[Math.floor(Math.random() * GLYPHS.length)])).join("");
		if (frame >= total) {
			clearInterval(timer);
			el.textContent = text;
		}
	}, 40);
}

export function HomeMotion() {
	useEffect(() => {
		const root = document.querySelector<HTMLElement>(".k-root");
		if (!root || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
		root.classList.add("f-ready");

		const seen = new IntersectionObserver(
			(entries) => {
				for (const entry of entries) {
					if (!entry.isIntersecting) continue;
					const el = entry.target as HTMLElement;
					seen.unobserve(el);
					if (el.dataset.scramble !== undefined) scramble(el);
					else el.classList.add("f-in");
				}
			},
			{ rootMargin: "0px 0px -12% 0px" },
		);
		root.querySelectorAll<HTMLElement>(".f-reveal, [data-scramble]").forEach((el) => {
			if (el.dataset.scramble === "") el.dataset.scramble = el.textContent || "";
			seen.observe(el);
		});

		const tickers = [...root.querySelectorAll<HTMLElement>("[data-ticker]")];
		let step = 0;
		let fill = 0;
		const draw = () => {
			const bar = "=".repeat(fill) + "-".repeat(BAR - fill);
			for (const el of tickers) el.textContent = `[${bar}] ${STEPS[step]}`;
		};
		draw();
		const timer = setInterval(() => {
			fill = Math.min(BAR, fill + 2);
			if (fill === BAR && step < STEPS.length - 1) {
				step++;
				fill = 0;
			} else if (fill === BAR) {
				step = 0;
				fill = 0;
			}
			draw();
		}, 160);

		return () => {
			seen.disconnect();
			clearInterval(timer);
			root.classList.remove("f-ready");
		};
	}, []);
	return null;
}

// Hand-drawn marks in the brand teal, drawn for Komoray (not taken from anyone's art).
export function Doodle({ kind, className = "" }: { kind: "underline" | "spark" | "arrow" | "loop" | "circle"; className?: string }) {
	const paths: Record<typeof kind, { box: string; d: string[] }> = {
		underline: { box: "0 0 300 30", d: ["M4 18 C 60 6, 120 26, 180 14 S 270 8, 296 16"] },
		spark: { box: "0 0 60 60", d: ["M30 4 L 34 24 L 56 30 L 34 36 L 30 56 L 26 36 L 4 30 L 26 24 Z"] },
		arrow: { box: "0 0 120 90", d: ["M6 10 C 40 4, 86 20, 100 70", "M84 58 L 101 74 L 112 52"] },
		loop: { box: "0 0 160 60", d: ["M4 44 C 30 44, 46 8, 70 12 C 96 16, 74 54, 58 40 C 44 28, 96 10, 156 30"] },
		circle: { box: "0 0 220 90", d: ["M120 8 C 50 4, 6 22, 10 48 C 14 76, 120 86, 186 66 C 230 52, 210 14, 150 10 C 110 8, 80 14, 66 20"] },
	};
	const { box, d } = paths[kind];
	return (
		<svg className={`f-doodle f-doodle-${kind} ${className}`} viewBox={box} fill="none" aria-hidden>
			{d.map((path) => (
				<path key={path} d={path} pathLength={1} stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
			))}
		</svg>
	);
}
