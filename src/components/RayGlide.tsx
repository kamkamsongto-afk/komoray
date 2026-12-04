"use client";

import { useEffect, useRef } from "react";
import { rayPoint, rayTail, type V3 } from "@/lib/ray-wing";

// Komoray's ray gliding behind the studio panel on the home page, seen from below (coach 5 Dec), its wings beating
// slowly. The same shape as in the Connect your AI picture (lib/ray-wing.ts). Only a backdrop: it takes no clicks.
// Reduced motion: one still frame. It only draws while on screen.
const TEAL = "10,186,181";
const BRIGHT = "95,240,234";

const rotX = ([x, y, z]: V3, a: number): V3 => [x, y * Math.cos(a) - z * Math.sin(a), y * Math.sin(a) + z * Math.cos(a)];
const rotZ = ([x, y, z]: V3, a: number): V3 => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a), z];

export function RayGlide() {
	const canvas = useRef<HTMLCanvasElement>(null);

	useEffect(() => {
		const cv = canvas.current;
		const ctx = cv?.getContext("2d");
		const box = cv?.parentElement;
		if (!cv || !ctx || !box) return;
		const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
		let w = 0;
		let h = 0;
		let dpr = 1;
		let mid = 0; // the middle of the studio panel: the ray glides behind it, seen through its glass, clear of the words above
		const fit = () => {
			const panel = box.querySelector<HTMLElement>(".s3-wrap");
			mid = panel ? panel.offsetTop + panel.offsetHeight * 0.42 : cv.clientHeight * 0.5;
			dpr = Math.min(2, window.devicePixelRatio || 1);
			w = cv.clientWidth;
			h = cv.clientHeight;
			cv.width = Math.round(w * dpr);
			cv.height = Math.round(h * dpr);
		};
		fit();

		const D = 6;
		// From below: the camera looks up at the belly, the nose toward the top of the screen
		const project = (p: V3, t: number): [number, number] => {
			const bank = Math.sin(t * 0.21) * 0.07;
			const q = rotX(rotZ(p, bank), -1.15);
			const f = Math.min(w * (w > 800 ? 0.37 : 0.42), h * 0.6); // the wing tips reach past the panel's sides
			const k = D / (D - q[2]);
			return [w / 2 + Math.sin(t * 0.13) * w * 0.02 + q[0] * f * k, mid + Math.sin(t * 0.27) * h * 0.012 - q[1] * f * k];
		};
		const path = (pts: V3[], t: number) => {
			ctx.beginPath();
			pts.forEach((p, i) => {
				const [x, y] = project(p, t);
				if (i) ctx.lineTo(x, y);
				else ctx.moveTo(x, y);
			});
		};
		const stroke = (pts: V3[], t: number, color: string, alpha: number, width: number) => {
			path(pts, t);
			ctx.strokeStyle = `rgba(${color},${alpha})`;
			ctx.lineWidth = width;
			ctx.stroke();
		};

		const FLAP = 1.6;
		const SPEED = 0.75; // slow, a big fish
		const point = (u: number, v: number, t: number) => rayPoint(u, v, t, FLAP, SPEED);
		const draw = (t: number) => {
			ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
			ctx.clearRect(0, 0, w, h);
			ctx.globalCompositeOperation = "lighter";
			ctx.lineCap = "round";
			ctx.lineJoin = "round";
			const U = 24;

			// the belly, lit faintly from the middle
			const outline: V3[] = [];
			for (let i = 0; i <= U; i++) outline.push(point(-1 + (2 * i) / U, 0, t));
			for (let i = U; i >= 0; i--) outline.push(point(-1 + (2 * i) / U, 1, t));
			path(outline, t);
			const [cx, cy] = project(point(0, 0.45, t), t);
			const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, w * 0.45);
			g.addColorStop(0, `rgba(${TEAL},0.4)`);
			g.addColorStop(1, `rgba(${TEAL},0.05)`);
			ctx.fillStyle = g;
			ctx.fill();

			// the lines of the wing
			[0, 0.2, 0.4, 0.6, 0.8, 1].forEach((v, r) => {
				const pts: V3[] = [];
				for (let i = 0; i <= U; i++) pts.push(point(-1 + (2 * i) / U, v, t));
				stroke(pts, t, r === 0 ? BRIGHT : TEAL, r === 0 ? 1 : 0.6, r === 0 ? 2.4 : 1.4);
			});
			for (let i = 0; i <= U; i += 2) {
				const u = -1 + (2 * i) / U;
				const pts: V3[] = [];
				for (let s = 0; s <= 8; s++) pts.push(point(u, s / 8, t));
				stroke(pts, t, TEAL, 0.45, 1.2);
			}
			// what you only see from below: the gill slits, five each side
			for (const side of [-1, 1])
				for (let k = 0; k < 5; k++) {
					const v = 0.3 + k * 0.07;
					stroke([point(side * 0.1, v, t), point(side * 0.2, v + 0.015, t)], t, BRIGHT, 0.7, 1.6);
				}
			// the two fins at the front, curling in, and the tail
			for (const side of [-1, 1]) {
				const base = point(side * 0.12, 0, t);
				stroke([base, [base[0] + side * 0.05, base[1], base[2] + 0.09], [base[0] + side * 0.015, base[1], base[2] + 0.14]], t, BRIGHT, 0.8, 1.8);
			}
			stroke(rayTail(t * SPEED / 1.6, 12, 1.5), t, TEAL, 0.6, 1.4);
			ctx.globalCompositeOperation = "source-over";
		};

		if (still) {
			draw(2);
			const onResize = () => {
				fit();
				draw(2);
			};
			window.addEventListener("resize", onResize);
			return () => window.removeEventListener("resize", onResize);
		}

		let frame = 0;
		let shown = false;
		const start = performance.now();
		const tick = (now: number) => {
			frame = 0;
			if (!shown || document.hidden) return;
			draw((now - start) / 1000);
			frame = requestAnimationFrame(tick);
		};
		const wake = () => {
			if (!frame && shown && !document.hidden) frame = requestAnimationFrame(tick);
		};
		document.addEventListener("visibilitychange", wake);
		const seen = new IntersectionObserver(([entry]) => {
			shown = entry.isIntersecting;
			wake();
		});
		seen.observe(cv);
		const sized = new ResizeObserver(fit);
		sized.observe(cv);
		return () => {
			seen.disconnect();
			sized.disconnect();
			cancelAnimationFrame(frame);
			document.removeEventListener("visibilitychange", wake);
		};
	}, []);

	return <canvas ref={canvas} className="f-ray" aria-hidden />;
}
