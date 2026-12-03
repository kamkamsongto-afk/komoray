"use client";

import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { bgStyle } from "@/lib/bg-motion";

type Window = { s: number; x: number; y: number };
const TRANSFORM = (w: Window) => `scale(${w.s}) translate(${-w.x * 100}%, ${-w.y * 100}%)`;
const LOOK_PER_SECOND = 30; // how often the move is written down; the browser draws between them in a straight line
const RESYNC = 0.09; // seconds the move may be off the player's time before it is put right

// A picture or clip's zoom, pan or tilt (bgWindow, lib/bg-motion.ts), on the browser's own animation clock (coach 3 Dec: Frame Me's
// clip shook while zooming in). The player's time arrives about 30 times a second and not evenly, while a clip changes its
// picture 29.97 times a second on its own clock: two sets of steps on a 60 Hz screen, which shows as shaking (the page itself
// was smooth: 60 screen refreshes a second, no clip pictures dropped, measured on the coach's machine). Here the whole move is
// handed to the browser once, it draws it at the screen's own rate, and the player's time only sets where it is when someone jumps
// or presses play or pause. Same positions as bgStyle at every moment, so the final video (render.py) still agrees.
export function BgMove({ windowAt, start, end, outTime, playing, rate, className, children }: { windowAt: (t: number) => Window; start: number; end: number; outTime: number; playing: boolean; rate: number; className?: string; children: ReactNode }) {
	const box = useRef<HTMLDivElement>(null);
	const move = useRef<Animation | null>(null);
	const [first] = useState(() => bgStyle(windowAt(outTime)));
	const seconds = Math.max(0.05, end - start);
	// The move as a few numbers: when they change (a new Amount, Speed or kind of movement) the animation is made again.
	const sig = [0, 0.1, 0.25, 0.5, 0.75, 0.9, 1].map((p) => TRANSFORM(windowAt(start + seconds * p))).join("|");
	const frames = useMemo(() => {
		const count = Math.min(900, Math.ceil(seconds * LOOK_PER_SECOND) + 1);
		return Array.from({ length: count }, (_, i) => ({ transform: TRANSFORM(windowAt(start + (seconds * i) / (count - 1))) }));
		// windowAt is a new function every time: sig says whether what it draws has changed
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [sig, start, seconds]);
	const still = frames.every((f) => f.transform === frames[0].transform);

	useEffect(() => {
		const el = box.current;
		if (!el || still || typeof el.animate !== "function") return;
		const made = el.animate(frames, { duration: seconds * 1000, fill: "both", easing: "linear" });
		made.pause();
		move.current = made;
		return () => {
			made.cancel();
			move.current = null;
		};
	}, [frames, seconds, still]);

	useEffect(() => {
		const made = move.current;
		if (!made) {
			// A browser with no animations: the position goes in the style, tick by tick, as before.
			if (box.current && !still && typeof box.current.animate !== "function") box.current.style.transform = TRANSFORM(windowAt(outTime));
			return;
		}
		const at = Math.min(seconds, Math.max(0, outTime - start)) * 1000;
		if (!playing) {
			if (made.playState !== "paused") made.pause();
			made.currentTime = at;
			return;
		}
		const off = Math.abs(Number(made.currentTime ?? 0) - at) > RESYNC * 1000;
		if (off || made.playState !== "running" || made.playbackRate !== rate) {
			made.currentTime = at;
			made.playbackRate = rate;
			made.play();
		}
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [outTime, playing, rate, start, seconds, frames, still]);

	return (
		<div ref={box} className={className} style={still ? bgStyle(windowAt(outTime)) : { ...first, transformOrigin: "0 0" }}>
			{children}
		</div>
	);
}
