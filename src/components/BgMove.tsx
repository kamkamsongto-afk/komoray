"use client";

import { type CSSProperties, type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { bgStyle } from "@/lib/bg-motion";

type Window = { s: number; x: number; y: number };
// A picture with a size and place of its own (Whole picture, moved, turned): its middle (cx, cy) and size (w, h) as shares of
// the box, turned `turn` degrees around (rx, ry) (shares of the box; left out: its own middle). Drawn so on the canvas as the
// browser would place the element (coach 4 Dec: whole pictures went the CSS way, and zoomed unevenly again).
export type Placed = { cx: number; cy: number; w: number; h: number; turn?: number; rx?: number; ry?: number };
const TRANSFORM = (w: Window) => `scale(${w.s}) translate(${-w.x * 100}%, ${-w.y * 100}%)`;
const LOOK_PER_SECOND = 30; // how often the move is written down; the browser draws between them in a straight line
const RESYNC = 0.09; // seconds the move may be off the player's time before it is put right

// A picture or clip's zoom, pan or tilt (bgWindow, lib/bg-motion.ts) in the preview.
//
// WHY A CANVAS (coach 3 Dec: Frame Me's clip shook while zooming in, three tries). Measured, not guessed: the page itself was smooth
// (60 screen refreshes a second, no clip pictures dropped, on the coach's machine), and a CSS zoom of a <video> or <img> moves
// unevenly however it is written (plain, will-change, translate3d, on the element itself): a picture zoomed 0.02% a step stood
// almost still, then jumped 6.4 times as far. Drawing the same picture on a canvas with the same maths moved evenly (1.0 times).
// The canvas smooths the picture a little, which is the price (as it was the last time this showed). A clip is drawn when it
// shows a new picture (requestVideoFrameCallback, at that picture's own time); a picture on every screen refresh while playing.
//
// canvas: the picture fills the box (object-fit: cover) and nothing else is done to it, so the canvas can draw it. Not that
// (moved, turned, blurred), or a browser without the pieces it needs: the move is handed to the browser as an animation, or
// set in the style. follow: a clip's move (the second it starts at, clipFrom). Same positions as bgStyle at every moment, so
// the final video (render.py) still agrees. If this is replaced by CSS again, the unevenness comes back (docs/bugs.md).
// canvasLook: a still look put on the canvas itself (Layout's Blur: a CSS blur and a little bigger), as the picture under it
// had; a fixed filter doesn't bring the unevenness back, only a moving zoom does (agent review 3 Dec).
export function BgMove({ windowAt, start, end, outTime, playing, rate, canvas, canvasLook, placed, follow, className, children }: { windowAt: (t: number) => Window; start: number; end: number; outTime: number; playing: boolean; rate: number; canvas?: boolean; canvasLook?: CSSProperties; placed?: Placed; follow?: number; className?: string; children: ReactNode }) {
	const box = useRef<HTMLDivElement>(null);
	const paint = useRef<HTMLCanvasElement>(null);
	const move = useRef<Animation | null>(null);
	const anchor = useRef({ out: outTime, at: 0 }); // the player's time and when it was seen, to run on from between its ticks
	const latest = useRef({ windowAt, outTime, start, end, playing, rate, placed });
	useEffect(() => {
		latest.current = { windowAt, outTime, start, end, playing, rate, placed };
	});
	const redraw = useRef<(() => void) | null>(null); // a paused clip draws only on a new picture: a new size or place redraws it
	const placedKey = placed ? JSON.stringify(placed) : "";
	const [drawn, setDrawn] = useState(false); // the canvas is drawing it
	const [first] = useState(() => bgStyle(windowAt(outTime)));
	const seconds = Math.max(0.05, end - start);
	// The move as a few numbers: when they change (a new Amount, Speed or kind of movement) it is made again.
	const sig = [0, 0.1, 0.25, 0.5, 0.75, 0.9, 1].map((p) => TRANSFORM(windowAt(start + seconds * p))).join("|");
	const frames = useMemo(() => {
		const count = Math.min(900, Math.ceil(seconds * LOOK_PER_SECOND) + 1);
		return Array.from({ length: count }, (_, i) => ({ transform: TRANSFORM(windowAt(start + (seconds * i) / (count - 1))) }));
		// windowAt is a new function every time: sig says whether what it draws has changed
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [sig, start, seconds]);
	const still = frames.every((f) => f.transform === frames[0].transform);

	// The canvas: the picture of the clip or image inside, drawn through the window at time t.
	useEffect(() => {
		const el = box.current;
		const cv = paint.current;
		const source = el?.querySelector<HTMLVideoElement | HTMLImageElement>("video, img");
		const ctx = cv?.getContext("2d");
		if (!el || !cv || !ctx || !source || !canvas || still) return;
		const isClip = source instanceof HTMLVideoElement;
		if (isClip && (typeof source.requestVideoFrameCallback !== "function" || follow === undefined)) return;
		let stop = false;
		let frame = 0;
		let lastKey = "";
		const draw = (t: number) => {
			const [w, h] = [el.clientWidth, el.clientHeight];
			const [sw, sh] = isClip ? [source.videoWidth, source.videoHeight] : [(source as HTMLImageElement).naturalWidth, (source as HTMLImageElement).naturalHeight];
			if (!w || !h || !sw || !sh) return;
			const dpr = window.devicePixelRatio || 1;
			if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
				cv.width = Math.round(w * dpr);
				cv.height = Math.round(h * dpr);
			}
			// Nothing new to draw (paused, same picture, same size): leave it, a still picture would be drawn 60 times a second.
			const where = latest.current.placed;
			const key = `${t.toFixed(4)}|${w}|${h}|${dpr}|${sw}|${where ? JSON.stringify(where) : ""}`;
			if (key === lastKey && !isClip) return;
			lastKey = key;
			const now = latest.current;
			const v = now.windowAt(Math.min(now.end, Math.max(now.start, t)));
			ctx.setTransform(1, 0, 0, 1, 0, 0);
			ctx.clearRect(0, 0, cv.width, cv.height);
			// scale(s) translate(-x, -y) from the top left corner, as TRANSFORM says, then the picture covering the box.
			ctx.setTransform(dpr * v.s, 0, 0, dpr * v.s, -dpr * v.s * v.x * w, -dpr * v.s * v.y * h);
			ctx.imageSmoothingEnabled = true;
			ctx.imageSmoothingQuality = "high";
			if (where) {
				// Its own size and place, turned around (rx, ry), as the element's own transform does under the box's.
				const [rx, ry] = [(where.rx ?? where.cx) * w, (where.ry ?? where.cy) * h];
				ctx.translate(rx, ry);
				ctx.rotate(((where.turn ?? 0) * Math.PI) / 180);
				ctx.translate(-rx, -ry);
				ctx.drawImage(source, (where.cx - where.w / 2) * w, (where.cy - where.h / 2) * h, where.w * w, where.h * h);
				return;
			}
			const k = Math.max(w / sw, h / sh);
			ctx.drawImage(source, (w - sw * k) / 2, (h - sh * k) / 2, sw * k, sh * k);
		};
		redraw.current = () => {
			lastKey = "";
			draw(latest.current.outTime);
		};
		if (isClip) {
			const next = (_: number, meta: { mediaTime: number }) => {
				if (stop) return;
				draw(latest.current.start + meta.mediaTime - (follow ?? 0));
				frame = source.requestVideoFrameCallback(next);
			};
			frame = source.requestVideoFrameCallback(next);
		} else {
			const next = (now: number) => {
				if (stop) return;
				const l = latest.current;
				if (l.playing) {
					const ahead = anchor.current.out + ((now - anchor.current.at) / 1000) * l.rate;
					// the player's own time wins when the two are too far apart (a jump, a speed change)
					if (Math.abs(ahead - l.outTime) > RESYNC) anchor.current = { out: l.outTime, at: now };
					draw(anchor.current.out + ((now - anchor.current.at) / 1000) * l.rate);
				} else {
					anchor.current = { out: l.outTime, at: now };
					draw(l.outTime);
				}
				frame = requestAnimationFrame(next);
			};
			frame = requestAnimationFrame(next);
		}
		source.style.opacity = "0"; // the canvas shows it; the element stays, it is what plays
		setDrawn(true);
		return () => {
			stop = true;
			redraw.current = null;
			if (isClip) source.cancelVideoFrameCallback(frame);
			else cancelAnimationFrame(frame);
			source.style.opacity = "";
			setDrawn(false);
		};
		// windowAt and the times are read from `latest`; sig says whether the move itself changed
	}, [canvas, follow, still, sig, start, end]);

	// Dragged or resized while paused: drawn again at once (a picture is also redrawn by its loop; a paused clip has none).
	useEffect(() => {
		if (!latest.current.playing) redraw.current?.();
	}, [placedKey]);

	// Not on a canvas: the move handed to the browser as an animation, started and stopped by the player's time.
	useEffect(() => {
		const el = box.current;
		if (!el || still || drawn || typeof el.animate !== "function") return;
		const made = el.animate(frames, { duration: seconds * 1000, fill: "both", easing: "linear" });
		made.pause();
		move.current = made;
		return () => {
			made.cancel();
			move.current = null;
		};
	}, [frames, seconds, still, drawn]);

	useEffect(() => {
		const made = move.current;
		if (!made) {
			// A browser with no animations: the position goes in the style, tick by tick, as before.
			if (box.current && !still && !drawn && typeof box.current.animate !== "function") box.current.style.transform = TRANSFORM(windowAt(outTime));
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
	}, [outTime, playing, rate, start, seconds, frames, still, drawn]);

	return (
		<div ref={box} className={className} style={drawn ? undefined : still ? bgStyle(windowAt(outTime)) : { ...first, transformOrigin: "0 0" }}>
			{children}
			{canvas && !still && <canvas ref={paint} className="pointer-events-none absolute inset-0 h-full w-full" style={canvasLook} />}
		</div>
	);
}
