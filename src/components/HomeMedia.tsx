"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { signInWithGoogle } from "@/components/Account";
import { fxOff } from "@/lib/home-fx";
import { keepPending } from "@/lib/pending-upload";
import { supabaseBrowser } from "@/lib/supabase/browser";

// The home page's own clips, all filmed by the coach (20 Nov: no AI-made pictures). They come through /api/home-video
// because iPhones and iPads need HTTP Range, which static files here don't answer. Each loads only when it comes
// near the screen and stops when it leaves, so the page stays light; reduced motion keeps the still picture.
export type HomeClip = "before" | "after" | "words" | "frame" | "cutout" | "layout" | "zoo" | "zoom" | "banner" | FeatureClip;
// The coach's finished clips of each feature, as Komoray made them (5 Dec).
type FeatureClip = "fframe" | "fcutout" | "fcutwide" | "flayout" | "fside" | "fdrop" | "fbanner" | "fhighlight" | "fpointer" | "ftopics";

const still = (name: HomeClip) => `/landing/${name}-poster.webp`;
// A clip that was replaced gets a new number here as well as its new file name (api/home-video): browsers keep what
// an address gave them for a week.
const CLIP_REV: Partial<Record<HomeClip, number>> = { after: 4, zoom: 2 };
const WITHOUT_WRITING: Partial<Record<HomeClip, HomeClip>> = { fframe: "frame", flayout: "fside" }; // TEMPORARY ?fx=write (lib/home-fx.ts)
const clipSrc = (asked: HomeClip) => {
	const writing = asked === "fframe" || asked === "flayout";
	const blended = writing && fxOff("smooth3") ? `${asked}3` : writing && fxOff("smooth2") ? `${asked}2` : null;
	const name = blended ?? ((fxOff("write") && WITHOUT_WRITING[asked]) || asked);
	return `/api/home-video?name=${name}${CLIP_REV[name as HomeClip] ? `&v=${CLIP_REV[name as HomeClip]}` : ""}`;
};

const WHOLE = 0.9; // share of a clip that must be on the screen for it to play
// At most this many clips play at once, those nearest the middle of the screen; the others wait on their picture (coach 5 Dec:
// the page still stuttered, a short freeze every second or two while three clips played together in a window 824px tall;
// the coach's computer also slowed in the AI studio as soon as two videos played at once).
const MAX_PLAYING = 2;
const wanting = new Map<HTMLVideoElement, (v: HTMLVideoElement) => void>(); // whole on screen, with how to start it
let sharing = 0;
function share() {
	sharing = 0;
	const middle = window.innerHeight / 2;
	const near = [...wanting.keys()]
		.map((v) => ({ v, d: Math.abs(v.getBoundingClientRect().top + v.getBoundingClientRect().height / 2 - middle) }))
		.sort((a, b) => a.d - b.d);
	near.forEach(({ v }, i) => {
		if (i >= MAX_PLAYING) v.pause();
		else if (v.paused) wanting.get(v)?.(v);
	});
}
const shareSoon = () => {
	if (!sharing) sharing = requestAnimationFrame(share);
};
if (typeof window !== "undefined") window.addEventListener("scroll", () => wanting.size > MAX_PLAYING && shareSoon(), { passive: true });

// Plays while whole on screen (and among the MAX_PLAYING nearest the middle). play: how to start it (the After clip starts with sound).
function useOnScreen(ref: React.RefObject<HTMLVideoElement | null>, name: HomeClip, play: (v: HTMLVideoElement) => void) {
	useEffect(() => {
		const v = ref.current;
		if (!v || window.matchMedia("(prefers-reduced-motion: reduce)").matches || fxOff("clips")) return; // fxOff: TEMPORARY, lib/home-fx.ts
		// Loaded once it comes near the screen, so it is ready; played only once it is (nearly) whole on the screen, and
		// paused as soon as part of it leaves (coach 5 Dec: the page lagged, every clip at the screen's edges playing at once).
		// A clip taller than the screen counts as whole when it fills most of the screen's height.
		const near = new IntersectionObserver(
			([entry]) => {
				if (entry.isIntersecting && !v.src) v.src = clipSrc(name);
			},
			{ rootMargin: "300px" },
		);
		const whole = new IntersectionObserver(
			([entry]) => {
				const screen = entry.rootBounds?.height ?? window.innerHeight;
				if (entry.intersectionRatio >= WHOLE || entry.intersectionRect.height >= WHOLE * screen) {
					if (!v.src) v.src = clipSrc(name);
					wanting.set(v, play);
				} else {
					wanting.delete(v);
					v.pause();
				}
				shareSoon();
			},
			{ threshold: [0, 0.25, 0.5, 0.75, WHOLE, 1] },
		);
		near.observe(v);
		whole.observe(v);
		return () => {
			near.disconnect();
			whole.disconnect();
			wanting.delete(v);
		};
	}, [ref, name, play]);
}

const playMuted = (v: HTMLVideoElement) => {
	v.muted = true; // as a property too: iPhones check it before they allow autoplay
	v.play().catch(() => {});
};

// A silent clip that loops.
export function LoopVideo({ name, className, poster = true }: { name: Exclude<HomeClip, "cutout">; className?: string; poster?: boolean }) {
	const ref = useRef<HTMLVideoElement>(null);
	useOnScreen(ref, name, playMuted);
	return <video ref={ref} className={className} poster={poster ? still(name) : undefined} muted loop playsInline preload="none" aria-hidden />;
}

// The After clip, with its sound (coach 20 Nov). Browsers only allow sound after someone has touched the page, so
// it starts silent if it must, and the first tap anywhere (or the button) turns the sound on.
export function AfterVideo() {
	const ref = useRef<HTMLVideoElement>(null);
	const [muted, setMuted] = useState(true);
	const chose = useRef(false); // they pressed the sound button: leave it as they set it

	const start = useCallback((v: HTMLVideoElement) => {
		v.muted = chose.current ? v.muted : false;
		v.play()
			.then(() => setMuted(v.muted))
			.catch(() => {
				v.muted = true;
				setMuted(true);
				v.play().catch(() => {});
			});
	}, []);
	useOnScreen(ref, "after", start);

	useEffect(() => {
		const unmute = () => {
			const v = ref.current;
			if (!v || chose.current || !v.muted || v.paused) return;
			v.muted = false;
			setMuted(false);
		};
		window.addEventListener("pointerdown", unmute, { once: true });
		window.addEventListener("keydown", unmute, { once: true });
		return () => {
			window.removeEventListener("pointerdown", unmute);
			window.removeEventListener("keydown", unmute);
		};
	}, []);

	return (
		<>
			<video ref={ref} poster={still("after")} loop playsInline preload="none" muted />
			<button
				type="button"
				className="k-sound"
				aria-label={muted ? "Turn the sound on" : "Turn the sound off"}
				onClick={() => {
					const v = ref.current;
					if (!v) return;
					chose.current = true;
					v.muted = !v.muted;
					setMuted(v.muted);
					if (v.paused) v.play().catch(() => {});
				}}
			>
				<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
					<path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor" />
					{muted ? <path d="M17 9l5 6M22 9l-5 6" /> : <path d="M17 8.5a5 5 0 0 1 0 7M19.5 6a8.5 8.5 0 0 1 0 12" />}
				</svg>
				{muted ? "Sound on" : "Sound off"}
			</button>
		</>
	);
}

// Cutout: the clip holds the picture on top and the person's matte below (made with MODNet, the model behind Cutout
// Balanced), so here the person is drawn without the room, over whatever sits behind the canvas.
export function CutoutVideo({ className }: { className?: string }) {
	const ref = useRef<HTMLVideoElement>(null);
	const canvas = useRef<HTMLCanvasElement>(null);
	const [drawn, setDrawn] = useState(false); // till then (and with reduced motion) the still cut-out picture shows
	useOnScreen(ref, "cutout", playMuted);

	useEffect(() => {
		const v = ref.current;
		const out = canvas.current?.getContext("2d");
		if (!v || !out) return;
		const work = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
		if (!work) return;
		let stop = false;
		const draw = () => {
			const w = v.videoWidth;
			const h = v.videoHeight / 2;
			if (!w || !h) return;
			if (work.canvas.width !== w) [work.canvas.width, work.canvas.height, out.canvas.width, out.canvas.height] = [w, h * 2, w, h];
			work.drawImage(v, 0, 0);
			const all = work.getImageData(0, 0, w, h * 2).data;
			const pic = new ImageData(w, h);
			const n = w * h * 4;
			for (let i = 0; i < n; i += 4) {
				pic.data[i] = all[i];
				pic.data[i + 1] = all[i + 1];
				pic.data[i + 2] = all[i + 2];
				pic.data[i + 3] = all[n + i];
			}
			out.putImageData(pic, 0, 0);
			setDrawn(true);
		};
		type Frames = HTMLVideoElement & { requestVideoFrameCallback?: (cb: () => void) => number };
		const fv = v as Frames;
		const loop = () => {
			if (stop) return;
			if (!v.paused) draw();
			if (fv.requestVideoFrameCallback) fv.requestVideoFrameCallback(loop);
			else requestAnimationFrame(loop);
		};
		const first = () => draw();
		v.addEventListener("loadeddata", first);
		v.addEventListener("play", loop, { once: true });
		return () => {
			stop = true;
			v.removeEventListener("loadeddata", first);
		};
	}, []);

	return (
		<>
			{/* Unseen, not display: none: a hidden video never counts as on screen, so it was never loaded and the card
			    stayed a still picture (coach 25 Nov). */}
			<video ref={ref} muted loop playsInline preload="none" aria-hidden style={{ position: "absolute", left: 0, top: 0, width: 1, height: 1, opacity: 0, pointerEvents: "none" }} />
			<canvas ref={canvas} className={className} aria-hidden />
			{!drawn && <Image className={className} src={still("cutout")} alt="" width={480} height={854} unoptimized />}
		</>
	);
}

// The left of the banner: drop a video to try it (coach 20 Nov). It is kept in this browser while Google signs the
// person in, then the upload page takes it (lib/pending-upload.ts). Already signed in: straight there.
export function HeroDrop() {
	const [dragging, setDragging] = useState(false);
	const [busy, setBusy] = useState(false);
	const router = useRouter();

	const take = async (file: File | undefined) => {
		if (!file || busy) return;
		setBusy(true);
		await keepPending(file);
		const { data } = await supabaseBrowser().auth.getUser();
		if (data.user) router.push("/upload?pending=1");
		else void signInWithGoogle("/upload?pending=1");
	};

	return (
		<label
			className={`k-drop ${dragging ? "k-drop-on" : ""}`}
			onDragOver={(e) => {
				e.preventDefault();
				setDragging(true);
			}}
			onDragLeave={() => setDragging(false)}
			onDrop={(e) => {
				e.preventDefault();
				setDragging(false);
				void take(e.dataTransfer.files[0]);
			}}
		>
			<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
				<path d="M12 15V4M7.5 8.5 12 4l4.5 4.5M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" />
			</svg>
			<span className="k-droptitle">{busy ? "Opening Google sign-in…" : dragging ? "Release to try it" : "Drop your video here"}</span>
			<span className="k-dropnote">or click to choose a file · MP4 or MOV · then sign in with Google</span>
			<input
				type="file"
				accept="video/mp4,video/quicktime"
				disabled={busy}
				onChange={(e) => {
					void take(e.target.files?.[0]);
					e.target.value = "";
				}}
			/>
		</label>
	);
}
