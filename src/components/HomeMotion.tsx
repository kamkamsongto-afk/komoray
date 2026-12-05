"use client";

import { useEffect } from "react";
import { fxOff, fxOffList } from "@/lib/home-fx";

// The home page's moving touches (coach 4 Dec: things move as you scroll, and react to the mouse).
// Nothing is hidden for people without JavaScript: CSS reads --p with a resting default, and the page only hides
// what comes in on scroll after this has run and added f-ready. Nothing moves for people who asked for less motion.
//  · [data-scroll] parts get --p: 0 as they come in at the bottom of the screen, 1 when they leave at the top
//    (the pinned Effects row and the hero use their own measure, below).
//  · .f-reveal fades up the first time it is on screen; [data-scramble] letters shuffle into place.
//  · [data-ticker] steps through the studio's real first-cut steps, with a bar made of characters.
//  · With a mouse: the grid lights up under the cursor, a teal ring follows it, the big letters lift near it,
//    the hero clips lean with it, and the main buttons lean toward it.
const GLYPHS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789#%&*+=-/";
const STEPS = ["Finding silences", "Marking repeated takes", "Writing your script", "Placing subtitles", "First cut ready"];
const BAR = 16;
const clamp = (n: number) => Math.min(1, Math.max(0, n));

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
		// TEMPORARY (lib/home-fx.ts): the effects turned off by ?fx=, as classes for the CSS ones, and a note on the screen.
		const offList = fxOffList();
		for (const n of offList) root.classList.add(`fx-no-${n}`);
		const note = offList.length ? document.createElement("div") : null;
		if (note) {
			note.className = "fx-note";
			note.textContent = `Effects off: ${offList.join(", ")}`;
			root.appendChild(note);
		}
		const mouse = window.matchMedia("(hover: hover) and (pointer: fine)").matches && !fxOff("mouse");
		if (mouse) root.classList.add("f-mouse");

		// Fade-ups and shuffled letters, once each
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

		// The first-cut ticker
		const tickers = [...root.querySelectorAll<HTMLElement>("[data-ticker]")];
		let step = 0;
		let fill = 0;
		const draw = () => {
			const bar = "=".repeat(fill) + "-".repeat(BAR - fill);
			for (const el of tickers) el.textContent = `[${bar}] ${STEPS[step]}`;
		};
		draw();
		const ticker = fxOff("ticker") ? undefined : setInterval(() => {
			fill = Math.min(BAR, fill + 2);
			if (fill === BAR) {
				step = (step + 1) % STEPS.length;
				fill = 0;
			}
			draw();
		}, 160);

		// Scroll: every [data-scroll] part, measured each frame something changed
		const parts = [...root.querySelectorAll<HTMLElement>("[data-scroll]")];
		const studioCards = [...root.querySelectorAll<HTMLElement>("#studio .k-card")];
		studioCards.forEach((card, i) => card.style.setProperty("--i", String(i % 3)));
		const pin = root.querySelector<HTMLElement>("[data-scroll='pin']");
		const pinTrack = pin?.querySelector<HTMLElement>(".f-pintrack");
		const pinStage = pin?.querySelector<HTMLElement>(".f-pinstage");
		const fitPin = () => {
			if (!pin || !pinTrack || !pinStage) return;
			const pinned = getComputedStyle(pinStage).position === "sticky";
			const distance = pinned ? Math.max(0, pinTrack.scrollWidth - pinTrack.clientWidth) : 0;
			pin.style.setProperty("--dist", `${distance}px`);
		};
		fitPin();

		const update = () => {
			const h = window.innerHeight;
			const rects = parts.map((el) => el.getBoundingClientRect());
			parts.forEach((el, i) => {
				const r = rects[i];
				if (fxOff(el.dataset.scroll === "pin" ? "pin" : "scroll")) return;
				let p: number;
				if (el.dataset.scroll === "hero") p = clamp(-r.top / Math.max(1, r.height));
				else if (el.dataset.scroll === "pin") p = clamp(-r.top / Math.max(1, r.height - h));
				else if (el.dataset.scroll === "word") p = clamp((h - r.top) / Math.max(1, r.height));
				else p = clamp((h - r.top) / (h + r.height));
				el.style.setProperty("--p", p.toFixed(4));
			});
		};

		// Mouse: smoothed cursor position
		let cx = -999;
		let cy = -999;
		let tx = -999;
		let ty = -999;
		let hot = false;
		const ring = mouse && !fxOff("ring") ? document.createElement("div") : null;
		if (ring) {
			ring.className = "f-cursor";
			ring.setAttribute("aria-hidden", "true");
			root.appendChild(ring);
		}
		// The column lines' glow: a layer of its own that alone gets the cursor's place.
		const glow = mouse && !fxOff("glow") ? document.createElement("div") : null;
		if (glow) {
			glow.className = "f-glow";
			glow.setAttribute("aria-hidden", "true");
			root.appendChild(glow);
		}
		const bigLetters = [...root.querySelectorAll<HTMLElement>(".f-big .f-ch")];
		const magnets = [...root.querySelectorAll<HTMLElement>(".k-pill, .k-cta")];
		const hero = root.querySelector<HTMLElement>(".f-hero");

		// WHY SO CAREFUL (coach 5 Dec: the page stuttered, worst where clips play). Measured with the mouse moving: the cursor's
		// place set on the whole page (.k-root) every frame made the browser work out every element's style again, 565 ms of
		// each second (26 without the mouse, 93 on the page before). Now each value goes only to the element that uses it
		// (the glow, the hero), and only when it changed; and all places are read before anything is written, as a read after
		// a write makes the browser work the styles out again, once per letter.
		const written = new WeakMap<HTMLElement, Record<string, string>>();
		const put = (el: HTMLElement, name: string, value: string) => {
			const was = written.get(el) ?? {};
			if (was[name] === value) return;
			written.set(el, { ...was, [name]: value });
			if (name === "transform") el.style.transform = value;
			else el.style.setProperty(name, value);
		};
		const follow = () => {
			cx += (tx - cx) * 0.2;
			cy += (ty - cy) * 0.2;
			const heroBox = hero?.getBoundingClientRect();
			const letterBoxes = bigLetters.map((el) => el.getBoundingClientRect());
			const magnetBoxes = magnets.map((el) => el.getBoundingClientRect());
			if (glow) {
				put(glow, "--cx", `${cx.toFixed(1)}px`);
				put(glow, "--cy", `${cy.toFixed(1)}px`);
			}
			if (ring) {
				ring.style.transform = `translate(${cx}px, ${cy}px)`;
				ring.classList.toggle("f-cursor-hot", hot);
			}
			// The hero's clips, spark and light follow the mouse while it is on the screen.
			if (hero && heroBox && heroBox.bottom > 0) {
				put(hero, "--mx", ((tx / window.innerWidth) * 2 - 1).toFixed(3));
				put(hero, "--my", ((ty / window.innerHeight) * 2 - 1).toFixed(3));
				put(hero, "--sx", `${(tx - heroBox.left).toFixed(0)}px`);
				put(hero, "--sy", `${(ty - heroBox.top).toFixed(0)}px`);
			}
			bigLetters.forEach((el, i) => {
				const r = letterBoxes[i];
				const d = Math.hypot(tx - (r.left + r.width / 2), ty - (r.top + r.height / 2));
				put(el, "--near", clamp(1 - d / 220).toFixed(2));
			});
			magnets.forEach((el, i) => {
				const r = magnetBoxes[i];
				const dx = tx - (r.left + r.width / 2);
				const dy = ty - (r.top + r.height / 2);
				const reach = Math.max(r.width, r.height) / 2 + 70;
				const pull = clamp(1 - Math.hypot(dx, dy) / reach);
				put(el, "transform", pull ? `translate(${(dx * pull * 0.25).toFixed(1)}px, ${(dy * pull * 0.25).toFixed(1)}px)` : "");
			});
			return Math.abs(tx - cx) + Math.abs(ty - cy) > 0.5;
		};

		let frame = 0;
		let scrolled = true;
		let moved = false;
		const loop = () => {
			frame = 0;
			if (scrolled) update();
			const again = moved && follow();
			scrolled = false;
			moved = again;
			if (again) frame = requestAnimationFrame(loop);
		};
		const wake = () => {
			if (!frame) frame = requestAnimationFrame(loop);
		};
		const onScroll = () => {
			scrolled = true;
			if (mouse) moved = true;
			wake();
		};
		const onMove = (e: PointerEvent) => {
			if (e.pointerType !== "mouse") return;
			if (cx < -900) {
				cx = e.clientX;
				cy = e.clientY;
			}
			tx = e.clientX;
			ty = e.clientY;
			hot = !!(e.target as Element | null)?.closest?.("a, button, label, input, [role='button']");
			moved = true;
			wake();
		};
		const onResize = () => {
			fitPin();
			onScroll();
		};
		window.addEventListener("scroll", onScroll, { passive: true });
		window.addEventListener("resize", onResize);
		if (mouse) window.addEventListener("pointermove", onMove, { passive: true });
		wake();

		return () => {
			seen.disconnect();
			clearInterval(ticker);
			cancelAnimationFrame(frame);
			window.removeEventListener("scroll", onScroll);
			window.removeEventListener("resize", onResize);
			window.removeEventListener("pointermove", onMove);
			ring?.remove();
			note?.remove();
			glow?.remove();
			root.classList.remove("f-ready", "f-mouse");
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
