"use client";

import { useEffect, useRef } from "react";
import { fxOff } from "@/lib/home-fx";

// The AI studio as a 3D panel on the home page (coach 5 Dec: drag it and it turns, catching the brand teal light).
// The picture is the real studio (Dark, teal, 5 Dec) with the coach's own clip; its parts float at their own depths,
// so turning it shows them in layers. Glass (coach 5 Dec): in base, timeline, box and rail the empty dark panel (brightest
// channel under 34) is 70% opaque and tinted deep teal (6,46,48 at 45%), solid from 60 up, so the ray behind shows through;
// the video and Make video stay solid. Made from the 5 Dec pictures with Pillow.
// Drag turns it and it eases back; a mouse over it tilts it a little and moves
// the light; it sways slowly by itself while on screen. Reduced motion: it stays still, tilted a little.
const LAYERS: { name: string; left: number; top: number; width: number; z: number; alt: string }[] = [
	{ name: "timeline", left: 1.27, top: 41.22, width: 64.762, z: 20, alt: "" },
	{ name: "video", left: 67.143, top: 20, width: 26.032, z: 34, alt: "" },
	{ name: "rail", left: 93.333, top: 19.634, width: 6.19, z: 52, alt: "" },
	{ name: "box", left: 33.254, top: 20.122, width: 33.492, z: 70, alt: "" },
	{ name: "make", left: 85.794, top: 0.854, width: 13.889, z: 90, alt: "" },
];
const REST = { x: 8, y: -14 }; // degrees: a little from above and from the left, at rest
const MAX = { x: 28, y: 40 };

export function StudioPanel3D() {
	const wrap = useRef<HTMLDivElement>(null);
	const stage = useRef<HTMLDivElement>(null);

	useEffect(() => {
		const box = wrap.current;
		const el = stage.current;
		if (!box || !el) return;
		const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
		const put = (x: number, y: number, lx: number, ly: number) => {
			el.style.setProperty("--rx", `${x.toFixed(2)}deg`);
			el.style.setProperty("--ry", `${y.toFixed(2)}deg`);
			el.style.setProperty("--lx", `${lx.toFixed(1)}%`);
			el.style.setProperty("--ly", `${ly.toFixed(1)}%`);
		};
		put(REST.x, REST.y, 30, 20);
		if (still || fxOff("panel")) return; // fxOff: TEMPORARY, lib/home-fx.ts

		let rx = REST.x;
		let ry = REST.y;
		let vx = 0;
		let vy = 0;
		let hoverX = 0;
		let hoverY = 0;
		let lx = 30;
		let ly = 20;
		let drag: { x: number; y: number; t: number } | null = null;
		let shown = false;
		let frame = 0;
		const start = performance.now();

		const tick = (now: number) => {
			frame = 0;
			if (!shown) return;
			if (!drag) {
				// spin from a flick, slowing down, then back toward rest plus a slow sway and the hover tilt
				rx += vx;
				ry += vy;
				vx *= 0.92;
				vy *= 0.92;
				const t = (now - start) / 1000;
				const goalX = REST.x + Math.sin(t * 0.5) * 2.5 + hoverY * -10;
				const goalY = REST.y + Math.sin(t * 0.35) * 5 + hoverX * 16;
				rx += (goalX - rx) * 0.045;
				ry += (goalY - ry) * 0.045;
			}
			rx = Math.max(-MAX.x, Math.min(MAX.x, rx));
			ry = Math.max(-MAX.y, Math.min(MAX.y, ry));
			// the light sits opposite the turn, as if it came from one lamp in front
			const glx = 50 - ry * 1.6;
			const gly = 40 + rx * 1.8;
			lx += (glx - lx) * 0.12;
			ly += (gly - ly) * 0.12;
			put(rx, ry, lx, ly);
			frame = requestAnimationFrame(tick);
		};
		const wake = () => {
			if (!frame && shown) frame = requestAnimationFrame(tick);
		};

		const down = (e: PointerEvent) => {
			drag = { x: e.clientX, y: e.clientY, t: performance.now() };
			vx = 0;
			vy = 0;
			box.setPointerCapture(e.pointerId);
			box.classList.add("s3-grab");
		};
		const move = (e: PointerEvent) => {
			const r = box.getBoundingClientRect();
			hoverX = (e.clientX - r.left) / r.width - 0.5;
			hoverY = (e.clientY - r.top) / r.height - 0.5;
			if (!drag) return;
			const dx = e.clientX - drag.x;
			const dy = e.clientY - drag.y;
			const dt = Math.max(1, performance.now() - drag.t);
			ry += dx * 0.18;
			rx -= dy * 0.14;
			vy = ((dx * 0.18) / dt) * 16;
			vx = ((-dy * 0.14) / dt) * 16;
			drag = { x: e.clientX, y: e.clientY, t: performance.now() };
		};
		const up = () => {
			drag = null;
			box.classList.remove("s3-grab");
		};
		const leave = () => {
			hoverX = 0;
			hoverY = 0;
		};
		box.addEventListener("pointerdown", down);
		box.addEventListener("pointermove", move);
		box.addEventListener("pointerup", up);
		box.addEventListener("pointercancel", up);
		box.addEventListener("pointerleave", leave);
		const seen = new IntersectionObserver(([entry]) => {
			shown = entry.isIntersecting;
			wake();
		});
		seen.observe(box);
		return () => {
			seen.disconnect();
			cancelAnimationFrame(frame);
			box.removeEventListener("pointerdown", down);
			box.removeEventListener("pointermove", move);
			box.removeEventListener("pointerup", up);
			box.removeEventListener("pointercancel", up);
			box.removeEventListener("pointerleave", leave);
		};
	}, []);

	return (
		<div ref={wrap} className="s3-wrap">
			<div ref={stage} className="s3-stage">
				{/* eslint-disable-next-line @next/next/no-img-element -- plain layers: next/image wraps them, which breaks the 3D */}
				<img className="s3-base" src="/landing/studio-3d/base.webp" alt="The Komoray AI studio: the script, the Timeline, the video and the tool menu, in the brand teal" width={1800} height={1171} draggable={false} />
				{LAYERS.map((l) => (
					// eslint-disable-next-line @next/next/no-img-element -- as above
					<img
						key={l.name}
						className="s3-layer"
						src={`/landing/studio-3d/${l.name}.webp`}
						alt={l.alt}
						draggable={false}
						style={{ left: `${l.left}%`, top: `${l.top}%`, width: `${l.width}%`, transform: `translateZ(${l.z}px)` }}
					/>
				))}
				<div className="s3-glare" aria-hidden />
				<div className="s3-rim" aria-hidden />
			</div>
			<div className="s3-floor" aria-hidden />
		</div>
	);
}
