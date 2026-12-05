"use client";

import { useEffect, useRef } from "react";
import { rayPoint, rayTail } from "@/lib/ray-wing";

// Connect your AI, as a picture (coach 5 Dec): the AIs people already use sit above, each a plain shape of light with no
// name or logo; their ideas fall as rays to Komoray, a teal wing that glides like a ray (the fish the name comes from),
// and Komoray lays the work onto the video below, piece by piece. Drawn on a canvas in 3D, so it turns when dragged.
// Reduced motion: one still frame. It only draws while on screen.
type V = [number, number, number];
const TEAL = "10,186,181";
const BRIGHT = "95,240,234";
const WHITE = "234,236,240";

function sphere(n: number, r: number): V[] {
	const out: V[] = [];
	const g = Math.PI * (3 - Math.sqrt(5));
	for (let i = 0; i < n; i++) {
		const y = 1 - (i / (n - 1)) * 2;
		const ring = Math.sqrt(1 - y * y);
		out.push([Math.cos(g * i) * ring * r, y * r, Math.sin(g * i) * ring * r]);
	}
	return out;
}
function torus(R: number, r: number): V[] {
	const out: V[] = [];
	for (let i = 0; i < 40; i++)
		for (let j = 0; j < 7; j++) {
			const a = (i / 40) * Math.PI * 2;
			const b = (j / 7) * Math.PI * 2 + i * 0.25;
			out.push([(R + r * Math.cos(b)) * Math.cos(a), r * Math.sin(b), (R + r * Math.cos(b)) * Math.sin(a)]);
		}
	return out;
}
// An icosahedron: its corners and the edges between neighbours
const PHI = (1 + Math.sqrt(5)) / 2;
const ICO: V[] = [
	[-1, PHI, 0], [1, PHI, 0], [-1, -PHI, 0], [1, -PHI, 0],
	[0, -1, PHI], [0, 1, PHI], [0, -1, -PHI], [0, 1, -PHI],
	[PHI, 0, -1], [PHI, 0, 1], [-PHI, 0, -1], [-PHI, 0, 1],
].map(([x, y, z]) => [x * 0.22, y * 0.22, z * 0.22] as V);
const ICO_EDGES: [number, number][] = [];
for (let i = 0; i < ICO.length; i++)
	for (let j = i + 1; j < ICO.length; j++) {
		const d = Math.hypot(ICO[i][0] - ICO[j][0], ICO[i][1] - ICO[j][1], ICO[i][2] - ICO[j][2]);
		if (d < 0.45) ICO_EDGES.push([i, j]);
	}

const rotY = ([x, y, z]: V, a: number): V => [x * Math.cos(a) + z * Math.sin(a), y, -x * Math.sin(a) + z * Math.cos(a)];
const rotX = ([x, y, z]: V, a: number): V => [x, y * Math.cos(a) - z * Math.sin(a), y * Math.sin(a) + z * Math.cos(a)];
const add = (a: V, b: V): V => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];

const MINDS: { at: V; shape: V[]; spin: number }[] = [
	{ at: [-1.75, 1.5, 0], shape: sphere(180, 0.4), spin: 0.35 },
	{ at: [0, 1.78, -0.35], shape: torus(0.34, 0.1), spin: -0.5 },
	{ at: [1.75, 1.5, 0], shape: ICO, spin: 0.42 },
];
const CORE: V = [0, 0.15, 0];
const PLANE_Y = -1.5;
// The pieces Komoray lays on the video: [start x, end x] along the timeline
const BLOCKS: [number, number][] = [[-1.7, -1.25], [-1.15, -0.85], [-0.75, -0.2], [-0.1, 0.25], [0.35, 0.95], [1.05, 1.3], [1.4, 1.7]];
const blockAt = (k: number): V => [(BLOCKS[k][0] + BLOCKS[k][1]) / 2, PLANE_Y, 0.05];

// The wing: the shared ray shape (lib/ray-wing.ts), tilted toward the viewer and bobbing a little
const place = (p: V, t: number): V => add(rotX(p, 0.62), [CORE[0], CORE[1] + Math.sin(t * 0.8) * 0.05, CORE[2]]);
const wingPoint = (u: number, v: number, t: number): V => place(rayPoint(u, v, t), t);

type Packet = { mind: number; t: number; block: number };
type Beam = { t: number; block: number };
const DUST: V[] = Array.from({ length: 70 }, (_, i) => {
	const r = (n: number) => {
		const s = Math.sin(i * 12.9898 + n * 78.233) * 43758.5453;
		return s - Math.floor(s);
	};
	return [(r(1) - 0.5) * 6, (r(2) - 0.5) * 4.6, (r(3) - 0.5) * 3];
});

const REST = { yaw: -0.38, pitch: 0.3 };

export function AiRelay() {
	const wrap = useRef<HTMLDivElement>(null);
	const canvas = useRef<HTMLCanvasElement>(null);

	useEffect(() => {
		const box = wrap.current;
		const cv = canvas.current;
		const ctx = cv?.getContext("2d");
		if (!box || !cv || !ctx) return;
		const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
		// Komoray named by its own logo, the new one (coach 5 Dec), under the wing
		const logo = new Image();
		logo.src = "/logo-white.svg";

		let w = 0;
		let h = 0;
		let dpr = 1;
		const fit = () => {
			dpr = Math.min(2, window.devicePixelRatio || 1);
			w = box.clientWidth;
			h = box.clientHeight;
			cv.width = Math.round(w * dpr);
			cv.height = Math.round(h * dpr);
		};
		fit();

		let yaw = REST.yaw;
		let pitch = REST.pitch;
		let vYaw = 0;
		let vPitch = 0;
		let hover = 0;
		let drag: { x: number; y: number } | null = null;

		const D = 7.5;
		const project = (p: V): [number, number, number] => {
			const q = rotX(rotY(p, yaw), pitch);
			const f = Math.min(w / 4.9, h / 4.6) * D;
			const k = f / (D - q[2]);
			return [w / 2 + q[0] * k, h * 0.5 - q[1] * k, k / (f / D)];
		};

		const packets: Packet[] = [];
		const beams: Beam[] = [];
		const lit = BLOCKS.map(() => 0);
		const stamped = BLOCKS.map(() => false);
		const pulse = MINDS.map(() => 0);
		let corePulse = 0;
		let nextMind = 0;
		let nextBlock = 0;
		let lastSpawn = -1;
		let resetAt = 0;

		const dot = (p: V, size: number, color: string, alpha: number) => {
			const [x, y, s] = project(p);
			ctx.fillStyle = `rgba(${color},${Math.max(0, Math.min(1, alpha * s)).toFixed(3)})`;
			ctx.beginPath();
			ctx.arc(x, y, Math.max(0.4, size * s), 0, Math.PI * 2);
			ctx.fill();
		};
		const line = (pts: V[], color: string, alpha: number, width: number) => {
			ctx.strokeStyle = `rgba(${color},${alpha.toFixed(3)})`;
			ctx.lineWidth = width;
			ctx.beginPath();
			pts.forEach((p, i) => {
				const [x, y] = project(p);
				if (i) ctx.lineTo(x, y);
				else ctx.moveTo(x, y);
			});
			ctx.stroke();
		};
		const glow = (p: V, radius: number, color: string, alpha: number) => {
			const [x, y, s] = project(p);
			const r = radius * s;
			const g = ctx.createRadialGradient(x, y, 0, x, y, r);
			g.addColorStop(0, `rgba(${color},${alpha.toFixed(3)})`);
			g.addColorStop(1, `rgba(${color},0)`);
			ctx.fillStyle = g;
			ctx.fillRect(x - r, y - r, r * 2, r * 2);
		};
		const label = (p: V, text: string, alpha: number) => {
			const [x, y] = project(p);
			ctx.font = `600 ${Math.max(10, Math.min(12, w / 80))}px ui-monospace, SFMono-Regular, Menlo, monospace`;
			ctx.textAlign = "center";
			ctx.fillStyle = `rgba(${WHITE},${alpha})`;
			ctx.fillText(text.split("").join(" "), x, y);
		};
		const bez = (a: V, c: V, b: V, t: number): V => {
			const m = 1 - t;
			return [m * m * a[0] + 2 * m * t * c[0] + t * t * b[0], m * m * a[1] + 2 * m * t * c[1] + t * t * b[1], m * m * a[2] + 2 * m * t * c[2] + t * t * b[2]];
		};
		const bend = (from: V): V => [from[0] * 0.35, from[1] - 0.1, 0.9];

		const step = (t: number, dt: number) => {
			// a new idea leaves one AI about every second; after all pieces are on, the video clears and it starts again
			if (resetAt && t > resetAt) {
				resetAt = 0;
				stamped.fill(false);
				nextBlock = 0;
			}
			if (!resetAt && nextBlock < BLOCKS.length && t - lastSpawn > 1.05) {
				lastSpawn = t;
				packets.push({ mind: nextMind, t: 0, block: nextBlock++ });
				pulse[nextMind] = 1;
				nextMind = (nextMind + 1) % MINDS.length;
			}
			for (let i = packets.length - 1; i >= 0; i--) {
				packets[i].t += dt / 1.3;
				if (packets[i].t >= 1) {
					corePulse = 1;
					beams.push({ t: 0, block: packets[i].block });
					packets.splice(i, 1);
				}
			}
			for (let i = beams.length - 1; i >= 0; i--) {
				beams[i].t += dt / 0.7;
				if (beams[i].t >= 1) {
					stamped[beams[i].block] = true;
					lit[beams[i].block] = 1.6;
					if (beams[i].block === BLOCKS.length - 1) resetAt = t + 2.2;
					beams.splice(i, 1);
				}
			}
			for (let k = 0; k < lit.length; k++) lit[k] += ((stamped[k] ? 1 : 0) - lit[k]) * Math.min(1, dt * 3);
			for (let i = 0; i < pulse.length; i++) pulse[i] *= Math.pow(0.15, dt);
			corePulse *= Math.pow(0.2, dt);
		};

		const draw = (t: number) => {
			ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
			ctx.clearRect(0, 0, w, h);
			ctx.globalCompositeOperation = "lighter";
			ctx.lineCap = "round";
			ctx.lineJoin = "round";

			for (const d of DUST) dot(add(d, [0, Math.sin(t * 0.3 + d[0]) * 0.08, 0]), 1.1, TEAL, 0.35);

			// The video: a timeline lying under the wing, with a playhead and the pieces Komoray lays on it
			const x0 = -1.85;
			const x1 = 1.85;
			const edge: V[] = [[x0, PLANE_Y, -0.55], [x1, PLANE_Y, -0.55], [x1, PLANE_Y, 0.65], [x0, PLANE_Y, 0.65], [x0, PLANE_Y, -0.55]];
			line(edge, WHITE, 0.22, 1);
			for (let x = -1.5; x <= 1.51; x += 0.5) line([[x, PLANE_Y, -0.55], [x, PLANE_Y, 0.65]], WHITE, 0.05, 1);
			line([[x0 + 0.15, PLANE_Y, 0.4], [x1 - 0.15, PLANE_Y, 0.4]], WHITE, 0.35, 5);
			BLOCKS.forEach(([a, b], k) => {
				const l = Math.min(1, lit[k]);
				const rect: V[] = [[a, PLANE_Y, -0.12], [b, PLANE_Y, -0.12], [b, PLANE_Y, 0.2], [a, PLANE_Y, 0.2], [a, PLANE_Y, -0.12]];
				ctx.fillStyle = `rgba(${TEAL},${(0.06 + 0.4 * l).toFixed(3)})`;
				ctx.beginPath();
				rect.forEach((p, i) => {
					const [x, y] = project(p);
					if (i) ctx.lineTo(x, y);
					else ctx.moveTo(x, y);
				});
				ctx.fill();
				line(rect, l > 0.05 ? BRIGHT : WHITE, 0.18 + 0.6 * l, 1);
				if (lit[k] > 1) glow(blockAt(k), 46, BRIGHT, (lit[k] - 1) * 0.9);
			});
			const head = x0 + 0.15 + (((t * 0.22) % 1) * (x1 - x0 - 0.3));
			line([[head, PLANE_Y, -0.35], [head, PLANE_Y, 0.5]], BRIGHT, 0.7, 1.5);

			// The AIs: plain shapes of light, turning; each brightens as it sends an idea
			MINDS.forEach((m, i) => {
				const a = t * m.spin;
				const at = add(m.at, [0, Math.sin(t * 0.7 + i * 2) * 0.06, 0]);
				const placed = m.shape.map((p) => add(rotX(rotY(p, a), 0.4), at));
				const tint = pulse[i] > 0.05 ? BRIGHT : WHITE;
				if (m.shape === ICO) for (const [p, q] of ICO_EDGES) line([placed[p], placed[q]], tint, 0.35 + 0.5 * pulse[i], 1);
				for (const p of placed) dot(p, 1.3, tint, 0.55 + 0.45 * pulse[i]);
				glow(at, 70, WHITE, 0.07 + 0.25 * pulse[i]);
			});

			// The rays: ideas falling from each AI to Komoray, white turning teal as they arrive
			for (const pk of packets) {
				const from = add(MINDS[pk.mind].at, [0, -0.1, 0]);
				const c = bend(from);
				const ease = pk.t * pk.t * (3 - 2 * pk.t);
				const trailPts: V[] = [];
				for (let s = 0; s <= 12; s++) trailPts.push(bez(from, c, CORE, Math.max(0, ease - 0.28 + (s / 12) * 0.28)));
				line(trailPts, WHITE, 0.25, 1.2);
				line(trailPts.slice(6), BRIGHT, 0.6, 2);
				const tip = bez(from, c, CORE, ease);
				dot(tip, 3, BRIGHT, 1);
				glow(tip, 26, BRIGHT, 0.5);
			}

			// Komoray: the teal wing
			const U = 16;
			const rows = [0, 0.25, 0.5, 0.75, 1];
			const lift = 0.45 + 0.4 * corePulse;
			rows.forEach((v, r) => {
				const pts: V[] = [];
				for (let i = 0; i <= U; i++) pts.push(wingPoint(-1 + (2 * i) / U, v, t));
				line(pts, r === 0 ? BRIGHT : TEAL, r === 0 ? 0.95 : lift, r === 0 ? 2 : 1.1);
			});
			for (let i = 0; i <= U; i += 2) {
				const u = -1 + (2 * i) / U;
				const pts: V[] = [];
				for (let s = 0; s <= 6; s++) pts.push(wingPoint(u, s / 6, t));
				line(pts, TEAL, lift * 0.8, 1);
			}
			// the two small fins at the front, and the long thin tail
			for (const side of [-1, 1]) {
				const base = wingPoint(side * 0.12, 0, t);
				line([base, add(base, [side * 0.06, 0.02, 0.16]), add(base, [side * 0.01, 0.04, 0.24])], BRIGHT, 0.8, 1.6);
			}
			const tail = rayTail(t).map((p) => place(p, t));
			line(tail, TEAL, 0.7, 1.2);
			glow(CORE, 110, TEAL, 0.22 + 0.45 * corePulse);
			glow(CORE, 34, BRIGHT, 0.35 + 0.6 * corePulse);

			// The work going down onto the video
			for (const bm of beams) {
				const to = blockAt(bm.block);
				const at: V = [CORE[0] + (to[0] - CORE[0]) * bm.t, CORE[1] + (to[1] - CORE[1]) * bm.t, CORE[2] + (to[2] - CORE[2]) * bm.t];
				line([CORE, at], TEAL, 0.35 * (1 - bm.t) + 0.1, 3);
				line([CORE, at], BRIGHT, 0.6, 1);
				dot(at, 3.2, BRIGHT, 1);
				glow(at, 30, BRIGHT, 0.6);
			}

			ctx.globalCompositeOperation = "source-over";
			label([0, 2.42, -0.35], "YOUR AI", 0.6);
			if (logo.complete && logo.naturalWidth) {
				const [x, y] = project([0, -0.5, 0.2]);
				const lw = Math.max(92, Math.min(150, w / 8));
				const lh = (lw * 70) / 322;
				ctx.drawImage(logo, x - lw / 2, y - lh * 0.8, lw, lh);
			}
			label([0, PLANE_Y - 0.08, 1.05], "YOUR VIDEO", 0.6);
		};

		if (still) {
			const t = 3;
			stamped.fill(true, 0, 4);
			lit.fill(1, 0, 4);
			draw(t);
			logo.onload = () => draw(t);
			const onResize = () => {
				fit();
				draw(t);
			};
			window.addEventListener("resize", onResize);
			return () => window.removeEventListener("resize", onResize);
		}

		let frame = 0;
		let shown = false;
		let last = performance.now();
		const start = last;
		const tick = (now: number) => {
			frame = 0;
			if (!shown || document.hidden) return;
			const dt = Math.min(0.05, (now - last) / 1000);
			last = now;
			const t = (now - start) / 1000;
			if (!drag) {
				yaw += vYaw;
				pitch += vPitch;
				vYaw *= 0.93;
				vPitch *= 0.93;
				const goal = REST.yaw + Math.sin(t * 0.18) * 0.32 + hover * 0.35;
				yaw += (goal - yaw) * 0.02;
				pitch += (REST.pitch - pitch) * 0.03;
			}
			pitch = Math.max(0.02, Math.min(0.75, pitch));
			step(t, dt);
			draw(t);
			frame = requestAnimationFrame(tick);
		};
		const wake = () => {
			if (!frame && shown && !document.hidden) {
				last = performance.now();
				frame = requestAnimationFrame(tick);
			}
		};

		const down = (e: PointerEvent) => {
			drag = { x: e.clientX, y: e.clientY };
			vYaw = 0;
			vPitch = 0;
			box.setPointerCapture(e.pointerId);
			box.classList.add("cursor-grabbing");
		};
		const move = (e: PointerEvent) => {
			const r = box.getBoundingClientRect();
			hover = (e.clientX - r.left) / r.width - 0.5;
			if (!drag) return;
			const dx = e.clientX - drag.x;
			const dy = e.clientY - drag.y;
			yaw += dx * 0.006;
			pitch += dy * 0.004;
			vYaw = dx * 0.006 * 0.6;
			vPitch = dy * 0.004 * 0.6;
			drag = { x: e.clientX, y: e.clientY };
		};
		const up = () => {
			drag = null;
			box.classList.remove("cursor-grabbing");
		};
		const leave = () => {
			hover = 0;
		};
		box.addEventListener("pointerdown", down);
		box.addEventListener("pointermove", move);
		box.addEventListener("pointerup", up);
		box.addEventListener("pointercancel", up);
		box.addEventListener("pointerleave", leave);
		document.addEventListener("visibilitychange", wake);
		const seen = new IntersectionObserver(([entry]) => {
			shown = entry.isIntersecting;
			wake();
		});
		seen.observe(box);
		const sized = new ResizeObserver(fit);
		sized.observe(box);
		return () => {
			seen.disconnect();
			sized.disconnect();
			cancelAnimationFrame(frame);
			document.removeEventListener("visibilitychange", wake);
			box.removeEventListener("pointerdown", down);
			box.removeEventListener("pointermove", move);
			box.removeEventListener("pointerup", up);
			box.removeEventListener("pointercancel", up);
			box.removeEventListener("pointerleave", leave);
		};
	}, []);

	return (
		<section
			aria-label="How Connect your AI works"
			className="relative left-1/2 w-[min(1100px,calc(100vw-2rem))] -translate-x-1/2 overflow-hidden rounded-3xl text-[#EAECF0] shadow-[0_0_0_1px_rgba(10,186,181,.3),0_40px_90px_-40px_rgba(10,186,181,.55)]"
			style={{ background: "radial-gradient(55% 45% at 50% 52%, rgba(10,186,181,.2), transparent 70%), radial-gradient(80% 60% at 50% 0%, rgba(234,236,240,.06), transparent 70%), #0B0909" }}
		>
			<div className="px-6 pt-7 text-center sm:pt-9">
				<p className="font-mono text-[11px] tracking-[0.25em] text-[#0ABAB5]">CONNECT YOUR AI</p>
				<h2 className="mt-2 text-2xl font-bold tracking-tight sm:text-4xl">
					Your AI thinks. <span className="text-[#5FF0EA]">Komoray does the work.</span>
				</h2>
			</div>
			<div ref={wrap} className="relative h-[clamp(340px,52vw,540px)] cursor-grab touch-pan-y select-none">
				<canvas
					ref={canvas}
					className="absolute inset-0 h-full w-full"
					role="img"
					aria-label="Three AIs send their ideas as rays of light to Komoray, a teal wing, which lays each piece onto a video timeline"
				/>
			</div>
			<ol className="grid grid-cols-1 gap-px border-t border-white/10 bg-white/10 text-sm sm:grid-cols-3">
				{[
					["01", "Ask the AI you already use", "Plan the hook, the banners, the Topics."],
					["02", "Komoray does the work", "It puts them on your video, in Komoray's looks."],
					["03", "You make the final call", "Change anything in the AI studio, then Make video."],
				].map(([n, title, text]) => (
					<li key={n} className="bg-[#0B0909] px-5 py-4">
						<span className="font-mono text-xs text-[#0ABAB5]">{n}</span>
						<b className="ml-2 font-semibold">{title}</b>
						<p className="mt-1 text-xs text-[#EAECF0]/60">{text}</p>
					</li>
				))}
			</ol>
		</section>
	);
}
