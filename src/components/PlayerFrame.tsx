"use client";

import { Pause, Play, RotateCw } from "lucide-react";
import { Anton, Bebas_Neue, Chakra_Petch, Fira_Sans, Kanit, Mitr, Poppins, Prompt, Sarabun, Itim, Sriracha, Pattaya, Chonburi, Charm, Mali, Bai_Jamjuree, K2D, Krub, Kodchasan, Trirong, Maitree, Bangers, Pacifico, Lobster, Abril_Fatface, Alfa_Slab_One, Righteous, Archivo_Black, Titan_One } from "next/font/google";
import { type CSSProperties, Fragment, type DragEvent as ReactDragEvent, type PointerEvent as ReactPointerEvent, type ReactNode, type RefObject, useContext, useEffect, useRef, useState } from "react";
import { SLANT_FONT, slantParts } from "@/lib/slant";
import { BANNER_ANIMS, BANNER_FILE, BANNER_SCALE, BANNER_TOP, type Banner, bannerFileSrc, bannerFit, bannerInk, bannerMotion, bannerPad, bannerReveal, bannerRoll, bannerRows, bannerStrokeShadow, bannerTall, UNROLL } from "@/lib/banners";
import type { Graphic } from "@/lib/graphics";
import { FrontOutline } from "./FrontOutline";
import { GraphicLayer } from "./GraphicLayer";
import { TopicsLayer } from "./TopicsLayer";
import { type TopicsGraphic, topicsFont } from "@/lib/topics";
import { backdropShown, BEHIND_BAR, behindMotion, UNROLL_TEXT, type BehindText, type CutoutLayers, frontLook, INSERT, type Insert, insertShown, picMoved, picturePlace, pictureWindow, runText, SPEAKER_LOST, speakerDragged, speakerLayer, speakerOnScreen, speakerTransform } from "@/lib/behind";
import { BgMove, type Placed } from "./BgMove";
import { clipGain, soundOf } from "@/lib/clip-sound";
import { type FrameMe, FRAME, frameAt, frameBackMoved, frameBackPlace, frameBackWindow, frameShown, framePicture, frameRect, shapeMask, shapePolygon } from "@/lib/frame-me";
import { LAYOUT, LAYOUT_DRAG, type LayoutDrop, layoutAlpha, layoutAt, layoutFileWindow, layoutFilePlace, layoutFlash, layoutPose, layoutProgress, type VideoLayout } from "@/lib/layout";
import { projectFileSrc } from "@/lib/media-library";
import { logoPictureName, logoPictureUrl } from "@/lib/logo";
import { myFileUrl } from "@/lib/my-files";
import { LOGO_MOTION, logoLook } from "@/lib/logo-motion";
import type { OwnFont } from "@/lib/font-info";
import { BOX_PAD_Y, CYRILLIC_FONT, FONTS, type FontId, fontMetrics, hasCyrillic, LIMITS, outputSize, type SubtitleStyle } from "@/lib/subtitle-style";
import { FONT_CHANGED, type FontChange } from "@/lib/use-my-fonts";
import { BOUNCE_WORD_GAP, motionScale } from "@/lib/motion";
import { type Fit, FPS, type Line, setSpot, ZOOM_ORIGIN } from "@/lib/timeline";
import { WATERMARK, watermarkAt } from "@/lib/watermark";
import { WatermarkSeed } from "@/components/WatermarkContext";

// Same fonts and weights as the final video (FONTS in modal_app/render.py), side margins 80px.
// latin-ext: the letters of Polish, Norwegian and the like. Only downloaded when a page uses them.
const kanit = Kanit({ weight: "500", subsets: ["thai", "latin", "latin-ext"] });
const prompt = Prompt({ weight: "500", subsets: ["thai", "latin", "latin-ext"] });
const mitr = Mitr({ weight: "500", subsets: ["thai", "latin", "latin-ext"] });
const sarabun = Sarabun({ weight: "600", subsets: ["thai", "latin", "latin-ext"] });
const chakra = Chakra_Petch({ weight: "600", subsets: ["thai", "latin", "latin-ext"] });
const poppins = Poppins({ weight: "600", subsets: ["latin", "latin-ext"] });
const anton = Anton({ weight: "400", subsets: ["latin", "latin-ext"] });
const bebas = Bebas_Neue({ weight: "400", subsets: ["latin", "latin-ext"] });
// Downloaded only when picked: 20 fonts on every page that has a player would be slow.
const itim = Itim({ weight: "400", subsets: ["thai", "latin", "latin-ext"], preload: false });
const sriracha = Sriracha({ weight: "400", subsets: ["thai", "latin", "latin-ext"], preload: false });
const pattaya = Pattaya({ weight: "400", subsets: ["thai", "latin", "latin-ext"], preload: false });
const chonburi = Chonburi({ weight: "400", subsets: ["thai", "latin", "latin-ext"], preload: false });
const charm = Charm({ weight: "700", subsets: ["thai", "latin", "latin-ext"], preload: false });
const mali = Mali({ weight: "600", subsets: ["thai", "latin", "latin-ext"], preload: false });
const baijam = Bai_Jamjuree({ weight: "600", subsets: ["thai", "latin", "latin-ext"], preload: false });
const k2d = K2D({ weight: "600", subsets: ["thai", "latin", "latin-ext"], preload: false });
const krub = Krub({ weight: "600", subsets: ["thai", "latin", "latin-ext"], preload: false });
const kodchasan = Kodchasan({ weight: "600", subsets: ["thai", "latin", "latin-ext"], preload: false });
const trirong = Trirong({ weight: "600", subsets: ["thai", "latin", "latin-ext"], preload: false });
// A banner's slanted words (lib/slant.ts; Trirong-Italic.ttf on the renderer).
const trirongSlant = Trirong({ weight: "400", style: "italic", subsets: ["thai", "latin", "latin-ext"], preload: false });
const maitree = Maitree({ weight: "600", subsets: ["thai", "latin", "latin-ext"], preload: false });
const bangers = Bangers({ weight: "400", subsets: ["latin", "latin-ext"], preload: false });
const pacifico = Pacifico({ weight: "400", subsets: ["latin", "latin-ext"], preload: false });
const lobster = Lobster({ weight: "400", subsets: ["latin", "latin-ext"], preload: false });
const abril = Abril_Fatface({ weight: "400", subsets: ["latin", "latin-ext"], preload: false });
const alfaslab = Alfa_Slab_One({ weight: "400", subsets: ["latin", "latin-ext"], preload: false });
const righteous = Righteous({ weight: "400", subsets: ["latin", "latin-ext"], preload: false });
const archivo = Archivo_Black({ weight: "400", subsets: ["latin", "latin-ext"], preload: false });
const titan = Titan_One({ weight: "400", subsets: ["latin", "latin-ext"], preload: false });
const fira = Fira_Sans({ weight: "500", subsets: ["cyrillic", "latin", "latin-ext"] }); // for Russian and the like (CYRILLIC_FONT)
const FONT_FACES: Record<FontId, { family: string; weight: number }> = {
	kanit: { family: kanit.style.fontFamily, weight: 500 },
	prompt: { family: prompt.style.fontFamily, weight: 500 },
	mitr: { family: mitr.style.fontFamily, weight: 500 },
	sarabun: { family: sarabun.style.fontFamily, weight: 600 },
	chakra: { family: chakra.style.fontFamily, weight: 600 },
	poppins: { family: poppins.style.fontFamily, weight: 600 },
	anton: { family: anton.style.fontFamily, weight: 400 },
	bebas: { family: bebas.style.fontFamily, weight: 400 },
	itim: { family: itim.style.fontFamily, weight: 400 },
	sriracha: { family: sriracha.style.fontFamily, weight: 400 },
	pattaya: { family: pattaya.style.fontFamily, weight: 400 },
	chonburi: { family: chonburi.style.fontFamily, weight: 400 },
	charm: { family: charm.style.fontFamily, weight: 700 },
	mali: { family: mali.style.fontFamily, weight: 600 },
	baijam: { family: baijam.style.fontFamily, weight: 600 },
	k2d: { family: k2d.style.fontFamily, weight: 600 },
	krub: { family: krub.style.fontFamily, weight: 600 },
	kodchasan: { family: kodchasan.style.fontFamily, weight: 600 },
	trirong: { family: trirong.style.fontFamily, weight: 600 },
	maitree: { family: maitree.style.fontFamily, weight: 600 },
	bangers: { family: bangers.style.fontFamily, weight: 400 },
	pacifico: { family: pacifico.style.fontFamily, weight: 400 },
	lobster: { family: lobster.style.fontFamily, weight: 400 },
	abril: { family: abril.style.fontFamily, weight: 400 },
	alfaslab: { family: alfaslab.style.fontFamily, weight: 400 },
	righteous: { family: righteous.style.fontFamily, weight: 400 },
	archivo: { family: archivo.style.fontFamily, weight: 400 },
	titan: { family: titan.style.fontFamily, weight: 400 },
};
// The user's own fonts, each loaded once under a name of its own: one from My files by its id (the very font this project
// was given, lib/my-files.ts), one from before by its upload (version, /api/font, which always sends the account's one
// font as the final video gets it). Every own font in use is loaded, so two banners with two fonts both show.
const ownName = (font: OwnFont) => (font.file ? `komoray-own-${font.file.slice(0, 16)}` : `komoray-own-${font.version}`);
const ownSource = (font: OwnFont) => (font.file ? myFileUrl(font.file) : `/api/font?file=1&v=${font.version}`);
const ownFamily = (font: OwnFont) => `"${ownName(font)}", ${kanit.style.fontFamily}`;
// An own font is drawn only once it has loaded and while My files still has it: a deleted one stays in the browser's
// cache. Until then, and after, it is Kanit at Kanit's size, as the final video draws it (api/render, own_font_path).
const ownLoads = new Map<string, Promise<boolean>>();
const ownReady = new Set<string>();
const ownGone = new Set<string>(); // My files ids
// Loads an own font once; true when it can be drawn with.
function loadOwnFont(font: OwnFont) {
	const name = ownName(font);
	let load = ownLoads.get(name);
	if (!load) {
		load = new FontFace(name, `url(${ownSource(font)})`).load().then(
			(loaded) => {
				document.fonts.add(loaded);
				ownReady.add(name);
				return true;
			},
			() => {
				ownLoads.delete(name); // asked for again next time
				return false;
			},
		);
		ownLoads.set(name, load);
	}
	return load;
}
// Returns how to draw an own font now: its family, weight, and height in ems (see FONTS[].height).
function useOwnFonts(fonts: (OwnFont | undefined)[]) {
	const [, setSeen] = useState(0);
	const wanted = fonts.filter((f): f is OwnFont => !!f);
	const names = [...new Set(wanted.map(ownName))].join(" ");
	useEffect(() => {
		const redraw = () => setSeen((n) => n + 1);
		const changed = (e: Event) => {
			const { id, gone } = (e as CustomEvent<FontChange>).detail;
			if (gone) ownGone.add(id);
			else ownGone.delete(id);
			redraw();
		};
		window.addEventListener(FONT_CHANGED, changed);
		if (typeof FontFace !== "undefined") {
			for (const font of wanted) void loadOwnFont(font).then((ok) => ok && redraw());
		}
		// Which of these My files still has. No answer: nothing changes (not sure is not deleted).
		const kept = wanted.flatMap((f) => (f.file ? [f.file] : []));
		if (kept.length) {
			void fetch("/api/files?kind=font", { cache: "no-store" })
				.then(async (res) => (res.ok ? ((await res.json()) as { files?: { id: string }[] }).files : undefined))
				.then((files) => {
					if (!files) return;
					const there = new Set(files.map((f) => f.id));
					for (const id of kept) {
						if (there.has(id)) ownGone.delete(id);
						else ownGone.add(id);
					}
					redraw();
				})
				.catch(() => {});
		}
		return () => window.removeEventListener(FONT_CHANGED, changed);
		// eslint-disable-next-line react-hooks/exhaustive-deps -- names says which fonts these are
	}, [names]);
	return (font: OwnFont | undefined) =>
		font && ownReady.has(ownName(font)) && !(font.file && ownGone.has(font.file)) ? { family: ownFamily(font), weight: 400, em: font.height } : { ...FONT_FACES.kanit, em: FONTS.kanit.height };
}

const SIDE_MARGIN = 80;

// How wide subtitle words are in the final video (lib/timeline.ts Fit), measured with the very fonts the preview draws
// them in, once those have loaded. The lines made with it are the lines the final video draws (linePlan).
export async function subtitleFit(subtitle: SubtitleStyle): Promise<Fit> {
	const own = subtitle.font === "own" ? subtitle.ownFont : undefined;
	const ownThere = own ? (await loadOwnFont(own)) && !(own.file && ownGone.has(own.file)) : false;
	// As PlayerFrame picks them: an own font that isn't there is Kanit at Kanit's size.
	const face =
		subtitle.font === "own"
			? own && ownThere ? { family: ownFamily(own), weight: 400, em: own.height } : { ...FONT_FACES.kanit, em: FONTS.kanit.height }
			: { ...(FONT_FACES[subtitle.font as FontId] ?? FONT_FACES.kanit), em: fontMetrics(subtitle).height };
	const russian = { family: fira.style.fontFamily, weight: 500, em: CYRILLIC_FONT.height };
	// Each font file loads only when its letters are asked for. Every family of a list is waited for on its own: asked for
	// together, a stand-in that isn't on the device (Arial on Android or Linux) failed the lot at once, and words were
	// measured before the real font had come (review, 29 Nov). One that fails: measured in what the browser shows.
	await Promise.allSettled([face, russian].flatMap((f) => f.family.split(",").map((family) => document.fonts.load(`${f.weight} 100px ${family.trim()}`, f === russian ? "Жя" : "กิ้Aaéż"))));
	const pen = document.createElement("canvas").getContext("2d");
	const seen = new Map<string, number>();
	// Letters as spacing counts them. A browser without Intl.Segmenter (Firefox before 125): by character.
	const letters = subtitle.letterSpacing && typeof Intl.Segmenter === "function" ? new Intl.Segmenter() : null;
	const boxed = subtitle.look === "box";
	return {
		measure: (text, line = text) => {
			// A line with Russian letters anywhere is drawn in the Russian font, both rows of it (font_tag in render.py).
			const f = subtitle.font !== "own" && hasCyrillic(line) ? russian : face;
			const key = f === russian ? `ru ${text}` : text;
			let width = seen.get(key);
			if (width === undefined) {
				if (pen) pen.font = `${f.weight} ${subtitle.size / f.em}px ${f.family}`;
				// No canvas to measure with: half the size a letter, so lines still stay short.
				const drawn = pen ? pen.measureText(text).width : text.length * subtitle.size * 0.5;
				width = drawn + (subtitle.letterSpacing ? subtitle.letterSpacing * (letters ? [...letters.segment(text)] : [...text]).length : 0);
				seen.set(key, width);
			}
			return width;
		},
		room: outputSize(subtitle).width - 2 * SIDE_MARGIN - (boxed ? 2 * BOX_PADDING : 0),
		wordGap: subtitle.motion === "bounce" ? subtitle.size * BOUNCE_WORD_GAP : 0,
	};
}

// subtitleFit for what is on screen: worked out again when the font, size, spacing, look, motion or shape changes, or a
// font is deleted or comes back. Until the first one is ready, nothing (the letter limits alone).
export function useSubtitleFit(subtitle: SubtitleStyle): Fit | undefined {
	const [fit, setFit] = useState<Fit>();
	const [fontNews, setFontNews] = useState(0);
	useEffect(() => {
		const news = () => setFontNews((n) => n + 1);
		window.addEventListener(FONT_CHANGED, news);
		return () => window.removeEventListener(FONT_CHANGED, news);
	}, []);
	const asked = [subtitle.font, subtitle.ownFont?.file, subtitle.ownFont?.version, subtitle.size, subtitle.letterSpacing, subtitle.look, subtitle.motion, subtitle.format].join(" ");
	useEffect(() => {
		let wanted = true;
		void subtitleFit(subtitle).then((next) => wanted && setFit(next));
		return () => {
			wanted = false;
		};
		// eslint-disable-next-line react-hooks/exhaustive-deps -- asked says what of the style matters here
	}, [asked, fontNews]);
	return fit;
}
const BOX_PADDING = 20; // the Box look: space around the letters (Outline of the box in render.py)
// The channel name in a corner (the Logo style in render.py).
const LOGO = { size: 52, outline: 4, side: 40, top: 40 }; // the same small gap from both edges of a corner (coach, 10 Nov). Same in render.py

// A black outline with round corners, like the final video's (a text stroke gives sharp spikes at
// thick sizes): copies of the letters shifted in a circle, plus the soft shadow under them.
function roundOutline(width: number, colour: string) {
	const shadows: string[] = [];
	for (const r of width > 2 ? [width, width / 2] : width ? [width] : []) {
		const steps = Math.max(8, Math.ceil((2 * Math.PI * r) / 3));
		for (let i = 0; i < steps; i++) {
			const a = (2 * Math.PI * i) / steps;
			shadows.push(`${(r * Math.cos(a)).toFixed(1)}px ${(r * Math.sin(a)).toFixed(1)}px 0 ${colour}`);
		}
	}
	shadows.push("2px 2px 0 rgba(0,0,0,0.4)");
	return shadows.join(",");
}

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const solid = (opacity: number) => Math.round(opacity * 255).toString(16).padStart(2, "0"); // as the end of a #RRGGBBAA colour
const SPEEDS = [1, 1.25, 1.5, 2]; // for skimming while fixing words; the final video is not affected

type Props = {
	children: ReactNode; // the picture: <video> elements or a <canvas>, filling the 9:16 box
	playing: boolean;
	outTime: number; // seconds into the final video
	logoTime?: number; // the logo's own clock (Brand Kit page: a loop so its effect shows), else outTime
	total: number;
	line: Line | null; // the subtitle being said now
	subtitle: SubtitleStyle;
	onSubtitleChange: (style: SubtitleStyle) => void;
	onToggle: () => void;
	onScrub: (outSeconds: number) => void;
	debugCount: number | null; // debug mode: events recorded so far
	busy?: boolean; // waiting for the picture or sound to load
	bare?: boolean; // a still sample (Brand Kit page): no play button or time bar
	zoom?: number; // Auto zoom for pictures that don't zoom themselves (the <video> player)
	banners?: Banner[];
	onBannersChange?: (banners: Banner[]) => void; // dragged or resized on the video (while paused)
	graphics?: Graphic[]; // motion graphics (lib/graphics.ts)
	onGraphicsChange?: (graphics: Graphic[]) => void; // dragged on the video (while paused)
	speed?: number;
	onSpeedChange?: (speed: number) => void; // left out: this player can't change speed
	// Cutout (lib/behind.ts): text behind the speaker, pictures and clips behind a smaller speaker.
	// person: the canvas the cut-out speaker is drawn on; files: a link to each inserted picture or clip.
	// onInsert: the speaker dragged or resized on the video, while paused.
	cutout?: { layers: CutoutLayers; files: Record<string, string>; person: ReactNode; onInsert?: (id: string, patch: Partial<Insert>) => void; onText?: (id: string, patch: Partial<BehindText>) => void };
	// Frame Me (lib/frame-me.ts): the picture and the cutout layers inside a shape, over a background.
	// onFrameChange: the frame dragged or resized on the video, while paused (left out: it can't be moved here).
	frames?: FrameMe[];
	onFrameChange?: (id: string, patch: Partial<FrameMe>) => void;
	// Layout (lib/layout.ts): the screen split, the speaker in one part and a picture, clip or colour in the other.
	// onLayoutChange: the speaker dragged inside their part, while paused (left out: they can't be moved here).
	layouts?: VideoLayout[];
	onLayoutChange?: (id: string, patch: Partial<VideoLayout>) => void;
	// A picture or clip dropped on the video (from the computer, or from the Layout box): into the other part of the
	// layout showing now (its id), or a new layout here (null). Left out: nothing can be dropped here.
	onLayoutDrop?: (drop: LayoutDrop, id: string | null) => void;
};

// Frame Me's Blur background: the picture as it is drawn now, copied small on every screen refresh and blurred by CSS
// (Safari's canvas has no blur of its own). Blown up a little, so the blur's see-through edge stays off the screen,
// as gblur in frame_filters (render.py) keeps its edges. dim: black laid over it, as drawbox does there.
// ratio: the video's width / height. The copy has the same shape, so 1:1 and 16:9 aren't stretched (Codex review 12 Nov).
// side: the copy's longer side, px (blurred, a small copy is enough; the plain copy under a fading frame is sharper).
function BlurBack({ source, blur, dim, ratio, side = 320 }: { source: RefObject<HTMLDivElement | null>; blur: number; dim: number; ratio: number; side?: number }) {
	const ref = useRef<HTMLCanvasElement>(null);
	useEffect(() => {
		let next = 0;
		const draw = () => {
			const out = ref.current;
			const box = source.current;
			// The engine's canvas, or (the <video> player) the video on screen.
			const videos = [...(box?.querySelectorAll("video") ?? [])];
			const from = box?.querySelector("canvas") ?? videos.find((v) => v.style.zIndex === "1") ?? videos[0];
			const pen = out?.getContext("2d");
			if (out && from && pen) {
				try {
					pen.drawImage(from, 0, 0, out.width, out.height);
				} catch {
					// nothing to draw yet (a video still loading): try again next time
				}
			}
			next = requestAnimationFrame(draw);
		};
		draw();
		return () => cancelAnimationFrame(next);
	}, [source]);
	const grow = 1 + (4 * blur) / 100; // blur is screen px here: about two blur widths more on each side of a ~300px box
	return (
		<>
			<canvas ref={ref} width={Math.round(side * Math.min(1, ratio))} height={Math.round(side * Math.min(1, 1 / ratio))} className="absolute inset-0 h-full w-full" style={{ filter: blur ? `blur(${blur}px)` : undefined, transform: `scale(${grow})` }} />
			{dim > 0 && <div className="absolute inset-0" style={{ background: `rgba(0,0,0,${dim})` }} />}
		</>
	);
}

// An inserted clip, kept at the final video's time: it plays with the preview, and jumps when it is far off.
// volume / length: its own sound, faded at the edges of the time it shows (clipGain, same as mix_clip_sounds in render.py).
// A clip is made ready this long before it shows, unseen and paused on its first picture (coach 19 Nov: an inserted
// clip took a while to appear): its file, the jump to its Trim and the first picture are done by the time it shows.
// Kept until its end, so it isn't made again at its fade-in. Frame Me and Layout show one at a time, so theirs are
// warmed up by a hidden player (ClipWarmup) that loads the same file.
const CLIP_PRELOAD = 3;
const clipSoon = (c: { start: number; end: number }, t: number) => t >= c.start - CLIP_PRELOAD && t <= c.end;

// Loads a clip that will show soon, unseen, so the player that shows it finds the file (and the second it starts at)
// already in the browser. The link is kept by the browser for an hour (api/library), so both ask for the same file.
function ClipWarmup({ src, from = 0 }: { src: string; from?: number }) {
	return (
		<video
			src={src}
			muted
			playsInline
			preload="auto"
			aria-hidden
			onLoadedMetadata={(e) => {
				if (from > 0) e.currentTarget.currentTime = from;
			}}
			style={{ position: "absolute", width: 2, height: 2, opacity: 0, pointerEvents: "none" }}
		/>
	);
}

// from: Trim, the second of the clip it starts at (clipFrom, lib/clip-sound.ts; clip_seek in render.py). A trim dragged on
// the timeline moves its start and from together, so `at + from` stays put and the clip isn't asked to jump while dragging.
// rate: the preview's speed (1.5 = one and a half times as fast), so the clip keeps up with it instead of jumping.
//
// WHY IT DOESN'T JUMP AT ONCE WHILE PLAYING (coach 5 Dec: the preview stuck on "Getting the video ready" over a Frame Me
// clip). Measured on that clip (1080x1920, a keyframe only every 5 s): a jump took up to 0.8 s, so the old rule (jump
// whenever 0.25 s off) jumped again before the last one was done, 8 jumps in 4.5 s, only 2 of them finished, the clip
// still 59-63% of the time, and the coach's log showed it never playing while the main picture fell behind. Now: no
// new jump while one is going on; up to FOLLOW_JUMP off, it plays a little faster or slower till it is back (83% playing,
// 1 jump); further off, it jumps to where the preview will be once the jump is done (the last jump's time). Paused: as before.
const FOLLOW_JUMP = 1; // seconds off before a playing clip jumps
const FOLLOW_CLOSE = 0.04; // seconds off that count as in step
function InsertClip({ src, at, from = 0, playing, rate = 1, style, onRatio, volume, length }: { src: string; at: number; from?: number; playing: boolean; rate?: number; style: CSSProperties; onRatio: (ratio: number) => void; volume?: number; length: number }) {
	const ref = useRef<HTMLVideoElement>(null);
	const jump = useRef({ started: 0, took: 0.15 }); // the last jump: when it started (performance.now) and how long it took (s)
	useEffect(() => {
		const video = ref.current;
		if (!video) return;
		const last = Math.max(0, (video.duration || at + from + 1) - 0.05); // past its end: its last picture
		const want = Math.min(at + from, last);
		const off = video.currentTime - want; // ahead > 0, behind < 0
		if (!playing) {
			video.playbackRate = 1;
			if (Math.abs(off) > 0.25) video.currentTime = want;
		} else if (!video.seeking) {
			if (Math.abs(off) > FOLLOW_JUMP) {
				video.playbackRate = rate;
				jump.current.started = performance.now();
				video.currentTime = Math.min(last, want + jump.current.took * rate);
			} else video.playbackRate = Math.abs(off) < FOLLOW_CLOSE ? rate : rate * Math.min(1.5, Math.max(0.5, 1 - off * 1.5));
		}
		const gain = clipGain(volume, at, length);
		video.muted = gain <= 0;
		video.volume = Math.min(1, gain); // iPhone and iPad ignore this: there a clip with sound plays at full volume
		if (playing && want < (video.duration || Infinity) - 0.05)
			void video.play().catch(() => {
				// A browser that won't play sound without a tap: the picture still plays, silent.
				video.muted = true;
				void video.play().catch(() => {});
			});
		else video.pause();
	}, [at, from, playing, rate, volume, length]);
	return (
		<video
			ref={ref}
			src={src}
			muted
			playsInline
			preload="auto"
			style={style}
			onLoadedMetadata={(e) => e.currentTarget.videoHeight && onRatio(e.currentTarget.videoWidth / e.currentTarget.videoHeight)}
			onSeeked={() => {
				if (jump.current.started) jump.current = { started: 0, took: Math.min(1, (performance.now() - jump.current.started) / 1000) };
			}}
		/>
	);
}

// Frame Me's border, as thick on both sides of the shape's edge as frame_filters draws it (render.py), and, while paused
// with its box open (onChange), the handles: drag the frame to move it, its corner to resize it, the dot in its middle
// to move the speaker inside it. W x H: the final video, laid out at full size and shrunk by scale.
function FrameEdge({ f, W, H, scale, box, onChange }: { f: FrameMe; W: number; H: number; scale: number; box: RefObject<HTMLDivElement | null>; onChange?: (id: string, patch: Partial<FrameMe>) => void }) {
	const drag = useRef<{ mode: "move" | "size" | "me"; x: number; y: number; from: FrameMe; reach: number } | null>(null);
	const moved = useRef(false); // a drag that ends on the frame must not also press play
	const r = frameRect(f, W, H);
	const [x, y, w, h] = [r.x * scale, r.y * scale, r.w * scale, r.h * scale];
	const middleOf = (g: FrameMe) => {
		const rect = box.current?.getBoundingClientRect();
		return { x: (rect?.left ?? 0) + g.x * W * scale, y: (rect?.top ?? 0) + g.y * H * scale };
	};
	const start = (e: ReactPointerEvent<HTMLElement>, mode: "move" | "size" | "me") => {
		e.stopPropagation();
		e.preventDefault();
		e.currentTarget.setPointerCapture(e.pointerId);
		const middle = middleOf(f);
		drag.current = { mode, x: e.clientX, y: e.clientY, from: f, reach: Math.max(8, Math.hypot(e.clientX - middle.x, e.clientY - middle.y)) };
		moved.current = false;
	};
	const move = (e: ReactPointerEvent<HTMLElement>) => {
		const d = drag.current;
		if (!d || !onChange) return;
		e.stopPropagation();
		moved.current = true;
		const dx = (e.clientX - d.x) / (W * scale);
		const dy = (e.clientY - d.y) / (H * scale);
		const clamp = (n: number, lo: number, hi: number) => Math.round(Math.min(hi, Math.max(lo, n)) * 1000) / 1000;
		if (d.mode === "move") onChange(f.id, { x: clamp(d.from.x + dx, FRAME.move.min, FRAME.move.max), y: clamp(d.from.y + dy, FRAME.move.min, FRAME.move.max) });
		// The point of the speaker in the frame's middle: dragging right brings a point further left there.
		else if (d.mode === "me") onChange(f.id, { meX: clamp(d.from.meX - dx / d.from.zoom, FRAME.meRange.min, FRAME.meRange.max), meY: clamp(d.from.meY - dy / d.from.zoom, FRAME.meRange.min, FRAME.meRange.max) });
		else {
			// The shape and the picture in it grow together (coach, 15 Nov), so the same part of the speaker stays in the
			// shape; Size and Zoom in the box still set them one at a time. The growth stops where either one hits its limit.
			const middle = middleOf(d.from);
			const lo = Math.max(FRAME.size.min / d.from.size, FRAME.zoom.min / d.from.zoom);
			const hi = Math.min(FRAME.size.max / d.from.size, FRAME.zoom.max / d.from.zoom);
			const grow = Math.min(hi, Math.max(lo, Math.hypot(e.clientX - middle.x, e.clientY - middle.y) / d.reach));
			onChange(f.id, { size: clamp(d.from.size * grow, FRAME.size.min, FRAME.size.max), zoom: clamp(d.from.zoom * grow, FRAME.zoom.min, FRAME.zoom.max) });
		}
	};
	const stop = () => (drag.current = null);
	const handle = { onPointerMove: move, onPointerUp: stop, onPointerCancel: stop };
	return (
		<>
			{f.border > 0 && (
				<svg className="pointer-events-none absolute overflow-visible" style={{ left: x, top: y, width: w, height: h }} viewBox={`0 0 ${w} ${h}`}>
					<polygon points={shapePolygon(f.shape, w, h, f.round)} fill="none" stroke={f.borderColor} strokeWidth={f.border * scale} strokeLinejoin="round" />
				</svg>
			)}
			{onChange && (
				<div
					title="Drag to move the frame. Drag the corner to resize it with you inside. Drag the dot to move yourself inside it."
					onClick={(e) => moved.current && e.stopPropagation()}
					onPointerDown={(e) => start(e, "move")}
					{...handle}
					className="absolute cursor-move outline-2 outline-blue-400 outline-dashed"
					style={{ left: x, top: y, width: w, height: h, touchAction: "none" }}
				>
					<span onPointerDown={(e) => start(e, "size")} {...handle} className="absolute -right-2 -bottom-2 h-4 w-4 cursor-nwse-resize rounded-sm bg-blue-400" />
					<span
						title="Drag to move yourself inside the frame"
						onPointerDown={(e) => start(e, "me")}
						{...handle}
						className="absolute top-1/2 left-1/2 h-5 w-5 -translate-x-1/2 -translate-y-1/2 cursor-grab rounded-full border-2 border-white bg-blue-500/80"
					/>
				</div>
			)}
		</>
	);
}

// Layout, while paused with its box open: drag yourself inside your part (meX side by side, meY top / bottom).
// box: the speaker's part on the full-size video; W x H: the final video, shrunk by scale.
function LayoutHandle({ l, box, W, H, scale, onChange }: { l: VideoLayout; box: { x: number; y: number; w: number; h: number }; W: number; H: number; scale: number; onChange: (id: string, patch: Partial<VideoLayout>) => void }) {
	const drag = useRef<{ x: number; y: number; meX: number; meY: number } | null>(null);
	const moved = useRef(false); // a drag that ends on it must not also press play
const free = l.meZoom !== undefined; // You at a size of your own: both ways, past your own edge, as big as you are
return (
<div
title="Drag to move yourself inside your part"
			onClick={(e) => moved.current && e.stopPropagation()}
			onPointerDown={(e) => {
				e.stopPropagation();
				e.currentTarget.setPointerCapture(e.pointerId);
				moved.current = false;
				drag.current = { x: e.clientX, y: e.clientY, meX: l.meX, meY: l.meY };
			}}
			onPointerMove={(e) => {
				const d = drag.current;
				if (!d) return;
				moved.current = true;
				// Dragging right brings a point further left into the middle of the part.
				const [lo, hi] = free ? [LAYOUT.meRange.min, LAYOUT.meRange.max] : [0, 1];
const clamp = (n: number) => Math.round(Math.min(hi, Math.max(lo, n)) * 1000) / 1000;
if (free) onChange(l.id, { meX: clamp(d.meX - (e.clientX - d.x) / (W * scale * (l.meZoom as number))), meY: clamp(d.meY - (e.clientY - d.y) / (H * scale * (l.meZoom as number))) });
else if (l.kind === "side") onChange(l.id, { meX: clamp(d.meX - (e.clientX - d.x) / (W * scale)) });
				else onChange(l.id, { meY: clamp(d.meY - (e.clientY - d.y) / (H * scale)) });
			}}
			onPointerUp={() => (drag.current = null)}
			className={`absolute outline-2 -outline-offset-2 outline-blue-400 outline-dashed ${free ? "cursor-move" : l.kind === "side" ? "cursor-ew-resize" : "cursor-ns-resize"}`}
			style={{ left: box.x * scale, top: box.y * scale, width: box.w * scale, height: box.h * scale, touchAction: "none" }}
		/>
	);
}

// A picture placed by picturePlace / frameBackPlace (middle at left / top, width / height, then turned and scaled around its
// middle) as BgMove draws it on its canvas: shares of the screen.
function placedOf(p: { left: string; top: string; width: string; height: string; transform: string }, turn: number | undefined): Placed {
	const grow = Number(/scale\(([-\d.e]+)\)/.exec(p.transform)?.[1] ?? 1);
	return { cx: parseFloat(p.left) / 100, cy: parseFloat(p.top) / 100, w: (parseFloat(p.width) / 100) * grow, h: (parseFloat(p.height) / 100) * grow, turn: turn ?? 0 };
}

// Layout, while paused with its box open: drag the picture or clip in the other part to show another bit of it.
// place: where it is in the part now (layoutFilePlace), video px.
function LayoutFileHandle({ l, box, place, scale, onChange }: { l: VideoLayout; box: { x: number; y: number; w: number; h: number }; place: { w: number; h: number }; scale: number; onChange: (id: string, patch: Partial<VideoLayout>) => void }) {
	const drag = useRef<{ x: number; y: number; fileX: number; fileY: number } | null>(null);
	const moved = useRef(false); // a drag that ends on it must not also press play
	return (
		<div
			title="Drag to move your picture inside its part"
			onClick={(e) => moved.current && e.stopPropagation()}
			onPointerDown={(e) => {
				e.stopPropagation();
				e.currentTarget.setPointerCapture(e.pointerId);
				moved.current = false;
				drag.current = { x: e.clientX, y: e.clientY, fileX: l.fileX ?? 0.5, fileY: l.fileY ?? 0.5 };
			}}
			onPointerMove={(e) => {
				const d = drag.current;
				if (!d) return;
				moved.current = true;
				// Dragging right brings a point further left into the middle; one that can't come further stays put. A turned
				// picture: the drag is turned back first, so it still follows the pointer.
				const clamp = (n: number) => Math.round(Math.min(1, Math.max(0, n)) * 1000) / 1000;
				const turn = ((l.fileRotate ?? 0) * Math.PI) / 180;
				const [sx, sy] = [e.clientX - d.x, e.clientY - d.y];
				const [mx, my] = [sx * Math.cos(turn) + sy * Math.sin(turn), -sx * Math.sin(turn) + sy * Math.cos(turn)];
				onChange(l.id, { fileX: clamp(d.fileX - mx / (place.w * scale)), fileY: clamp(d.fileY - my / (place.h * scale)) });
			}}
			onPointerUp={() => (drag.current = null)}
			className="absolute cursor-move outline-2 -outline-offset-2 outline-amber-400 outline-dashed"
			style={{ left: box.x * scale, top: box.y * scale, width: box.w * scale, height: box.h * scale, touchAction: "none" }}
		/>
	);
}

// Everything around the picture that both preview players share: the 9:16 box, the subtitle
// (drawn at full 1080x1920 and shrunk, so sizes match the final video; drag it to move it),
// the play button and the time bar.
// A Brand Kit's logo picture. Until it has loaded, a soft "Loading logo" box sits in its place instead of the picture
// before it (coach, 17 Nov: picking another Brand Kit kept the old channel's logo on for seconds, which looked wrong).
function LogoPicture({ src, place, opacity, look }: { src: string; place: CSSProperties; opacity: number; look: CSSProperties }) {
	const [ready, setReady] = useState(false);
	// No file of its own (lib/logo.ts): said on the video, as Make video stops for it too. Never another picture.
	const [missing, setMissing] = useState(false);
	if (missing) {
		return (
			<div
				style={{ ...place, aspectRatio: "3 / 1", borderRadius: 16, background: "rgba(220,38,38,0.9)", display: "flex", alignItems: "center", justifyContent: "center", textAlign: "center", color: "white", fontSize: 26, lineHeight: 1.2, fontFamily: "sans-serif", padding: 8 }}
			>
				Logo missing: upload it again in Logo
			</div>
		);
	}
	return (
		<>
			{/* eslint-disable-next-line @next/next/no-img-element */}
			<img src={src} alt="" onLoad={() => setReady(true)} onError={() => setMissing(true)} style={{ ...place, ...look, height: "auto", opacity: ready ? opacity : 0 }} />
			{!ready && (
				<div
					className="animate-pulse"
					style={{ ...place, aspectRatio: "3 / 1", borderRadius: 16, background: "rgba(255,255,255,0.35)", display: "flex", alignItems: "center", justifyContent: "center", color: "rgba(0,0,0,0.6)", fontSize: 28, fontFamily: "sans-serif" }}
				>
					Loading logo…
				</div>
			)}
		</>
	);
}

export function PlayerFrame({
	children,
	playing,
	outTime,
	logoTime,
	total,
	line: saying,
	subtitle,
	onSubtitleChange,
	onToggle,
	onScrub,
	debugCount,
	busy,
	bare,
	zoom = 1,
	banners = [],
	onBannersChange,
	graphics = [],
	onGraphicsChange,
	speed = 1,
	onSpeedChange,
	cutout,
	frames,
	onFrameChange,
	layouts,
	onLayoutChange,
	onLayoutDrop,
}: Props) {
	const seed = useContext(WatermarkSeed);
	const line = subtitle.subtitles ? saying : null; // subtitles turned off: none drawn, like the final video (build_subtitles)
	const boxRef = useRef<HTMLDivElement>(null);

	// Move a banner (its middle follows the pointer) or resize it (by how far the pointer is from its
	// middle, compared with where the drag started). Changes are sent while dragging.
	// rolled: how far Roll up has the banner from where it rests, as a share of the video's height; a drag changes the resting place.
	function startBannerDrag(e: ReactPointerEvent<HTMLElement>, banner: Banner, mode: "move" | "size" | "rotate", rolled = 0) {
		const box = boxRef.current;
		const target = (mode === "size" || mode === "rotate" ? e.currentTarget.parentElement : e.currentTarget) as HTMLElement | null;
		if (!box || !target || !onBannersChange) return;
		e.stopPropagation();
		e.preventDefault();
		const frame = box.getBoundingClientRect();
		const rect = target.getBoundingClientRect();
		const middle = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
		const from = { x: (middle.x - frame.left) / frame.width, y: (middle.y - frame.top) / frame.height - rolled };
		const start = { x: e.clientX, y: e.clientY, reach: Math.max(8, Math.hypot(e.clientX - middle.x, e.clientY - middle.y)) };
		const scale0 = banner.scale ?? 1;
		const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
// Turning (coach 23 Nov): the angle the pointer makes round the banner's middle, from where it started; near upright or flat it settles there.
const turn0 = banner.rotate ?? 0;
const pointer0 = Math.atan2(e.clientY - middle.y, e.clientX - middle.x);
const move = (ev: globalThis.PointerEvent) => {
if (mode === "rotate") {
let deg = turn0 + ((Math.atan2(ev.clientY - middle.y, ev.clientX - middle.x) - pointer0) * 180) / Math.PI;
deg = ((((deg + 180) % 360) + 360) % 360) - 180;
for (const snap of [0, 90, -90, 180, -180]) if (Math.abs(deg - snap) < 3) deg = snap;
bannersRef.current = bannersRef.current.map((b) => (b.id === banner.id ? { ...b, rotate: Math.round(deg * 10) / 10 || undefined } : b));
onBannersChange(bannersRef.current);
return;
}
const patch =
mode === "move"
					? {
							x: Math.round(clamp(from.x + (ev.clientX - start.x) / frame.width, 0.05, 0.95) * 1000) / 1000,
							y: Math.round(clamp(from.y + (ev.clientY - start.y) / frame.height, 0.03, 0.97) * 1000) / 1000,
						}
					: {
							x: banner.x ?? Math.round(from.x * 1000) / 1000,
							y: banner.y ?? Math.round(from.y * 1000) / 1000,
							scale:
								Math.round(clamp((scale0 * Math.hypot(ev.clientX - middle.x, ev.clientY - middle.y)) / start.reach, BANNER_SCALE.min, BANNER_SCALE.max) * 100) /
								100,
						};
			bannersRef.current = bannersRef.current.map((b) => (b.id === banner.id ? { ...b, ...patch } : b));
			onBannersChange(bannersRef.current);
		};
		const stop = () => {
			window.removeEventListener("pointermove", move);
			window.removeEventListener("pointerup", stop);
			window.removeEventListener("pointercancel", stop);
		};
		window.addEventListener("pointermove", move);
		window.addEventListener("pointerup", stop);
		window.addEventListener("pointercancel", stop);
	}
	const bannersRef = useRef(banners);
	useEffect(() => {
		bannersRef.current = banners;
	}, [banners]);
	const [boxWidth, setBoxWidth] = useState(324);
	const [ratios, setRatios] = useState<Record<string, number>>({}); // each inserted picture or clip's width / height
	const dragRef = useRef<{ y: number; position: number; piece?: [number, number]; onMove?: (position: number) => void } | null>(null);
	const pictureRef = useRef<HTMLDivElement>(null); // the picture, for Frame Me's Blur background
	const speakerDrag = useRef<{ corner: boolean; x: number; y: number; ax: number; ay: number; from: number; scale: number; speakerX: number; lift: number } | null>(null);
	const speakerMoved = useRef(false); // a drag that ends on the speaker must not also press play
	// The final video's size (9:16, 1:1 or 16:9); everything on it is laid out at full size and shrunk.
	const { width: W, height: H } = outputSize(subtitle);
	const scale = boxWidth / W;

	useEffect(() => {
		const box = boxRef.current;
		if (!box) return;
		const observer = new ResizeObserver(() => setBoxWidth(box.clientWidth));
		observer.observe(box);
		return () => observer.disconnect();
	}, []);

	const ownLook = useOwnFonts([subtitle.font === "own" ? subtitle.ownFont : undefined, ...banners.map((b) => (b.font === "own" ? b.ownFont : undefined)), ...(cutout?.layers.texts ?? []).map((t) => (t.font === "own" ? t.ownFont : undefined)), ...(graphics ?? []).map((g) => (g.kind === "topics" && g.font === "own" ? g.ownFont : undefined))]);
	// A Topics list's letters: its own font where it has one and it loads, else Kanit (topics_events in render.py).
	const topicsFace = (g: TopicsGraphic) => {
		const f = topicsFont(g);
		return f === "own" ? ownLook(g.ownFont) : { ...FONT_FACES[f], em: FONTS[f].height };
	};
	// How the logo comes and goes at this moment of the final video (lib/logo-motion.ts, the same sums as render.py),
	// grown or shrunk from its own corner.
	const logoNow = logoLook(logoTime ?? outTime, subtitle.logoEffect, subtitle.logoSpeed, subtitle.logoEvery);
	const logoOrigin = `${subtitle.logoAt.startsWith("bottom") ? "bottom" : "top"} ${subtitle.logoAt.endsWith("right") ? "right" : "left"}`;
	const mine = subtitle.font === "own" ? ownLook(subtitle.ownFont) : null;
	const face = mine ?? FONT_FACES[subtitle.font as FontId] ?? FONT_FACES.kanit;
	// Letters as big as the final video draws them (see FONTS[].height), rows as far apart.
	const ownEm = mine ? mine.em : fontMetrics(subtitle).height;
	// Text in Russian and the like uses a font that has its letters, as the final video does (font_tag in render.py).
	const textFace = (value: string) =>
		subtitle.font !== "own" && hasCyrillic(value)
			? { family: fira.style.fontFamily, weight: 500, em: CYRILLIC_FONT.height }
			: { ...face, em: ownEm };
	// A banner with its own font (banner_events in render.py): Russian-style letters still use the font that has them,
	// except in the user's own font. Its own font that isn't there falls back to Kanit, on both sides.
	const bannerFace = (b: Banner, value: string) => {
		if (!b.font) return textFace(value);
		if (b.font === "own") return ownLook(b.ownFont);
		if (hasCyrillic(value)) return { family: fira.style.fontFamily, weight: 500, em: CYRILLIC_FONT.height };
		return { ...(FONT_FACES[b.font] ?? FONT_FACES.kanit), em: (FONTS[b.font] ?? FONTS.kanit).height };
	};
	const lineFace = textFace(line?.text ?? "");
	const em = lineFace.em;
	const rowGap = line?.row2 !== undefined ? subtitle.lineSpacing : 0; // only a line split in two rows has a gap
	const boxed = subtitle.look === "box";
	// Box: letters on a box. Every other look: letters with an outline.
	// The box is one row (lines hold what fits one): a block as tall as the line plus BOX_PAD_Y each side, whatever the
	// font, as draw_box in render.py draws it. An inline box took its height from the font and came out another size.
	const letters: CSSProperties = boxed
		? { display: "block", width: "max-content", margin: "0 auto", background: `${subtitle.boxColor}${solid(subtitle.boxOpacity)}`, borderRadius: subtitle.boxRadius, padding: `${BOX_PAD_Y}px ${BOX_PADDING}px` }
		: { textShadow: roundOutline(subtitle.outline, subtitle.outlineColor) };
	// Highlight: the word being said is in the brand colour until the next one starts.
	const frame = outTime * FPS;
	const now = line ? line.parts.findLastIndex((p) => p.from <= frame) : -1;
	const said = subtitle.look === "highlight" ? now : -1;
	// Motion (lib/motion.ts): the line pops in, every word jumps out. A jumping word grows around its own
	// middle and never pushes the others: pushing made the whole line shake, like a seizure. Same in
	// bounce_events in render.py.
	const motion = motionScale(
		subtitle.motion === "pop" && line?.afterPause === false ? "none" : subtitle.motion, // pops only after a pause (timeline.ts)
		FPS,
		line ? frame - line.from : 0,
		line ? line.parts.map((p) => p.from - line.from) : [],
	);
	const text = line
		? line.parts.map((p, k) => {
				if (subtitle.motion !== "bounce") {
					return (
						<span key={k}>
							{k === line.row2 && <br />}
							<span style={k === said ? { color: subtitle.color } : undefined}>{p.text}</span>
						</span>
					);
				}
				const word = p.text.trimStart();
				const { scale: wordScale, jumping } = motion.words[k];
				return (
					<span key={k}>
						{k === line.row2 && <br />}
						{p.text.slice(0, p.text.length - word.length)}
						<span
							style={{
								display: "inline-block",
								position: "relative",
								whiteSpace: "pre",
								marginLeft: k > 0 && k !== line.row2 ? subtitle.size * (line.shrink ?? 1) * BOUNCE_WORD_GAP : undefined,
								transform: `scale(${wordScale})`,
								zIndex: jumping ? 1 : undefined,
								color: k === said ? subtitle.color : undefined,
							}}
						>
							{word}
						</span>
					</span>
				);
			})
		: "Your subtitles";

	// One Cutout text at this moment: behind the speaker, or (front) the lighter second drawing over them (frontLook).
	// The same rows at the same places both times, as build_behind draws them in the final video.
	function behindWords(t: BehindText, front?: NonNullable<ReturnType<typeof frontLook>>) {
		// Its own font (build_behind in render.py), falling back to Kanit when it can't load, as there.
		const own = t.font === "own" ? ownLook(t.ownFont) : null;
		const face = own ?? FONT_FACES[t.font as FontId] ?? FONT_FACES.kanit;
		const em = own ? own.em : (FONTS[t.font as FontId]?.height ?? FONTS.kanit.height);
		const words = t.fx === "runLeft" || t.fx === "runRight" ? runText(t, W) : t.text;
		const rowStep = Math.max(0, t.size + (t.lineGap ?? 0)); // rows as far apart as build_behind in render.py puts them (never past each other)
		// Its rows as the final video has them: a line break just typed at the end makes none yet.
		const rows = words.replace(/\n$/, "").split("\n");
		// A see-through second drawing is faded row by row, as the final video's separate rows are: where rows overlap
		// (a negative Line gap) they add up there, so here too.
		const byRow = Boolean(front) && rows.length > 1;
		// The Letters card's bar (bar_of in render.py): one box round every row, the words keeping their own places. A left or right
		// edge of the words stays where it was, so the box reaches past it by its room.
		const bar = !front && t.bar ? { padX: BEHIND_BAR.padX * t.size, padY: BEHIND_BAR.padY * t.size, radius: (t.barRound ?? BEHIND_BAR.round.start) * t.size } : null;
		// Unroll: the words (or the bar) open from the left edge of one region (the bar's box, or the words' box with room above and
		// below), a margin more all round. unroll_clip in render.py. Not the outline drawing in front.
		const unroll = t.fx === "unroll" && front?.kind !== "outline";
		const cut = UNROLL_TEXT.margin + t.stroke;
		const opened = (reveal: number | undefined, ex: number, ey: number): CSSProperties =>
			unroll && reveal !== undefined && reveal < 1 ? { clipPath: `inset(${-ey}px calc(${100 * (1 - reveal)}% + ${ex * (1 - 2 * reveal)}px) ${-ey}px ${-ex}px)` } : {};
		const barRgb = bar ? [1, 3, 5].map((i) => parseInt((t.barColor ?? BEHIND_BAR.color).slice(i, i + 2), 16)).join(",") : "";
		return behindMotion(t, outTime, W, H).map((pose, k) => {
			const key = `${t.id}-${front ? "front-" : ""}${k}`;
			// The bar is its own box, arriving a moment before the words (pose.bar*, BAR_LEAD); only the text's first pose has one.
			const apart = bar !== null && pose.barX !== undefined;
			const barLook = bar
				? { background: `rgba(${barRgb},${t.barOpacity ?? BEHIND_BAR.opacity.start})`, padding: `${bar.padY}px ${bar.padX}px`, borderRadius: bar.radius, marginLeft: pose.align === "left" ? -bar.padX : pose.align === "right" ? bar.padX : undefined }
				: {};
			if (front?.kind === "outline")
				return <FrontOutline key={key} rows={rows} align={t.align} step={rowStep} family={face.family} weight={face.weight} size={t.size / em} color={t.color} line={front.line} opacity={pose.opacity * front.strength} pose={pose} width={W} height={H} />;
			const base: CSSProperties = {
				position: "absolute",
				left: pose.x,
				top: pose.y,
				transform: `translate(${pose.align === "center" ? "-50%" : pose.align === "right" ? "-100%" : "0"}, -50%) scale(${pose.sx}, ${pose.sy})`,
				transformOrigin: pose.align === "center" ? "50% 50%" : pose.align === "right" ? "100% 50%" : "0 50%",
				whiteSpace: "pre",
				textAlign: t.align ?? "center", // rows within the widest one, as row_shifts in render.py
				fontFamily: face.family,
				fontWeight: face.weight,
				fontSize: t.size / em,
				lineHeight: `${rowStep}px`,
				color: t.color,
				textShadow: front ? "none" : roundOutline(t.stroke, t.strokeColor),
				opacity: front ? (byRow ? 1 : pose.opacity * front.strength) : pose.opacity,
			};
			return (
				<Fragment key={key}>
					{apart && (
						// The same box as the words' (so the same size), with the words clear: only the bar shows.
						<div style={{ ...base, ...barLook, ...opened(pose.barReveal, cut, cut), left: pose.barX, top: pose.barY, transform: `translate(-50%, -50%) scale(${pose.barSx}, ${pose.barSy})`, transformOrigin: "50% 50%", marginLeft: undefined, opacity: pose.barOpacity, color: "transparent", textShadow: "none" }} aria-hidden>
							{words}
						</div>
					)}
					<div style={{ ...base, ...opened(pose.reveal, bar ? bar.padX + cut : cut, bar ? bar.padY + cut : cut + UNROLL_TEXT.rise * t.size) }}>
						{!front && t.textOpacity !== undefined ? (
							<div style={{ opacity: t.textOpacity }}>{words}</div>
						) : byRow ? (
							rows.map((row, r) => (
								<div key={r} style={{ height: rowStep, opacity: pose.opacity * (front?.strength ?? 1) }}>
									{row}
								</div>
							))
						) : (
							words
						)}
					</div>
				</Fragment>
			);
		});
	}

	// Under the subtitles, in this order: text behind the speaker, an inserted picture or clip (fading in
	// over the whole picture), then the cut-out speaker: full size over the text, or smaller in front of an
	// insert (or hidden), then the see-through words over all of these. Same order and sizes as the final video (render.py).
	function cutoutLayers({ layers, files, person, onInsert, onText }: NonNullable<Props["cutout"]>) {
		// Who places the speaker now: the picture on top, else a text that makes them smaller (speakerLayer), as the final
		// video does (speaker_places).
		const placed = speakerLayer(layers, outTime);
		const soft = (placed?.soft ?? 0) * 100;
		// Soft edges: melting at the left, right and bottom, clear towards the top. Same as cutout_filters in render.py.
		const edges = `linear-gradient(to right, transparent 0%, #000 ${soft}%, #000 ${100 - soft}%, transparent 100%), linear-gradient(to top, transparent 0%, #000 ${soft}%)`;
		const personStyle: CSSProperties = placed
			? {
					...(soft > 0 ? { maskImage: edges, WebkitMaskImage: edges, maskComposite: "intersect", WebkitMaskComposite: "source-in" } : {}),
					transformOrigin: "50% 100%",
					transform: speakerTransform(placed, boxWidth),
					opacity: placed.hidden ? 0 : placed.shown,
				}
			: {};
		// What a drag on the video changes: that picture's numbers, or that text's.
		const move = (patch: { speakerScale?: number; speakerX?: number; speakerLift?: number }) => {
			if (placed?.insert) onInsert?.(placed.insert.id, patch);
			else if (placed?.text) onText?.(placed.text.id, patch);
		};
		const movable = Boolean(placed && !placed.hidden && (placed.insert ? onInsert : onText));
		return (
			<>
				{/* Darken / Blur background while a text shows (BehindText dim, blur), under the text and the speaker. Blur in
				    screen px (the video's px times scale), as gblur's sigma in cutout_filters is the video's px. */}
				{[...layers.texts, ...layers.inserts.filter((i) => i.seeThrough)].map((t) => {
					const show = backdropShown(t, outTime);
					if (!show) return null;
					const blur = t.blur ? `blur(${(t.blur * scale).toFixed(2)}px)` : undefined;
					return <div key={`backdrop-${t.id}`} className="pointer-events-none absolute inset-0" style={{ zIndex: 1, opacity: show, background: t.dim ? `rgba(0,0,0,${t.dim})` : undefined, backdropFilter: blur, WebkitBackdropFilter: blur }} />;
				})}
				<div className="pointer-events-none absolute top-0 left-0" style={{ width: W, height: H, transform: `scale(${scale})`, transformOrigin: "top left", zIndex: 1 }}>
					{layers.texts.flatMap((t) => behindWords(t))}
				</div>
				{layers.inserts.map((i) => {
					const show = insertShown(i, outTime);
					const src = files[i.file];
					const early = i.kind === "video" && clipSoon(i, outTime); // made ready, unseen, before it shows
					if ((!show && !early) || !src) return null;
					const moved = picMoved(i);
					const ratio = ratios[i.file];
					const seen = (r: number) => setRatios((all) => (all[i.file] === r ? all : { ...all, [i.file]: r }));
					const fill: CSSProperties = moved && ratio ? { position: "absolute", maxWidth: "none", objectFit: "fill", ...picturePlace(i, ratio, W / H) } : { position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: i.picFit ? "contain" : "cover" };
					return (
						<div key={i.id} className="absolute inset-0 overflow-hidden" style={{ opacity: show, zIndex: 1, background: moved && !i.seeThrough ? "#000" : undefined }}>
							<BgMove className="absolute inset-0 overflow-hidden" windowAt={(t) => pictureWindow(i, t)} start={i.start} end={i.end} outTime={outTime} playing={playing} rate={speed} canvas={!moved || Boolean(ratio)} placed={moved && ratio ? placedOf(picturePlace(i, ratio, W / H), i.picRotate) : undefined}>
								{i.kind === "video" ? (
									<InsertClip src={src} at={Math.max(0, outTime - i.start)} from={i.clipFrom} playing={playing && outTime >= i.start} rate={speed} style={fill} onRatio={seen} volume={soundOf(i)} length={i.end - i.start} />
								) : (
									// eslint-disable-next-line @next/next/no-img-element
									<img src={src} alt="" style={fill} onLoad={(e) => e.currentTarget.naturalHeight && seen(e.currentTarget.naturalWidth / e.currentTarget.naturalHeight)} />
								)}
							</BgMove>
						</div>
					);
				})}
				<div className="pointer-events-none absolute inset-0" style={{ zIndex: 1, ...personStyle }}>
					{person}
				</div>
				{layers.texts.some((t) => frontLook(t)) && (
					<div className="pointer-events-none absolute top-0 left-0" style={{ width: W, height: H, transform: `scale(${scale})`, transformOrigin: "top left", zIndex: 1 }}>
						{layers.texts.flatMap((t) => {
							const front = frontLook(t);
							return front ? behindWords(t, front) : [];
						})}
					</div>
				)}
				{/* While paused: drag the speaker to move them, a top corner to resize them. Writes the same numbers as the sliders.
				    Only once they are cut out (person): before that an empty box could be dragged off the screen unseen. */}
				{placed && movable && person && !playing && (
					<div
						title="Drag to move yourself. Drag a corner to resize."
						onClick={(e) => speakerMoved.current && e.stopPropagation()}
						onPointerDown={(e) => {
							e.stopPropagation();
							e.currentTarget.setPointerCapture(e.pointerId);
							speakerMoved.current = false;
							const r = e.currentTarget.getBoundingClientRect();
							const corner = (e.target as HTMLElement).dataset.corner !== undefined;
							const ax = r.left + r.width / 2;
							speakerDrag.current = { corner, x: e.clientX, y: e.clientY, ax, ay: r.bottom, from: Math.hypot(e.clientX - ax, e.clientY - r.bottom), scale: placed.speakerScale, speakerX: placed.speakerX, lift: placed.speakerLift };
						}}
						onPointerMove={(e) => {
							const d = speakerDrag.current;
							const box = boxRef.current;
							if (!d || !box) return;
							speakerMoved.current = true;
							if (d.corner) {
								const scale = d.scale * (Math.hypot(e.clientX - d.ax, e.clientY - d.ay) / Math.max(1, d.from));
								const speakerScale = Math.round(Math.min(INSERT.scale.max, Math.max(INSERT.scale.min, scale)) * 100) / 100;
								const at = { speakerX: placed.speakerX, speakerLift: placed.speakerLift };
								// Made small out near an edge, they would leave the screen: brought along.
								move({ speakerScale, ...(speakerOnScreen({ speakerScale, ...at }) < SPEAKER_LOST && speakerDragged(at.speakerX, at.speakerLift, speakerScale)) });
							} else {
								move(speakerDragged(d.speakerX + (e.clientX - d.x) / box.clientWidth, d.lift - (e.clientY - d.y) / box.clientHeight, placed.speakerScale, { speakerX: d.speakerX, speakerLift: d.lift }));
							}
						}}
						onPointerUp={() => (speakerDrag.current = null)}
						className="absolute inset-0 cursor-move outline-2 -outline-offset-2 outline-blue-400 outline-dashed"
						style={{ zIndex: 1, touchAction: "none", transformOrigin: "50% 100%", transform: speakerTransform(placed, boxWidth) }}
					>
						{["top-0 left-0", "top-0 right-0"].map((at) => (
							<span key={at} data-corner="" className={`absolute ${at} h-4 w-4 cursor-nwse-resize rounded-sm bg-blue-400`} style={{ transform: `scale(${1 / placed.speakerScale})` }} />
						))}
					</div>
				)}
				{placed && movable && person && speakerOnScreen(placed) < SPEAKER_LOST && (
					<div className="pointer-events-none absolute inset-x-0 top-1/4 flex justify-center px-2" style={{ zIndex: 3 }}>
						<button
							type="button"
							onPointerDown={(e) => e.stopPropagation()}
							onClick={(e) => {
								e.stopPropagation(); // not also play
								move({ speakerX: placed.insert ? 0.25 : 0.5, speakerLift: 0 });
							}}
							className="pointer-events-auto rounded-full bg-blue-600 px-3 py-1.5 text-center text-xs font-medium text-white shadow-lg hover:bg-blue-700"
						>
							You&apos;re off the screen here · Put me back
						</button>
					</div>
				)}
			</>
		);
	}

	// Frame Me: the one showing now (the later one in the list when two overlap), laid out on the 1080-wide video
	// (frameRect, framePicture) and shrunk by scale, as frame_filters puts it on the final video (render.py).
	const framed = frameAt(frames, outTime);
	const fade = framed ? frameShown(framed, outTime) : 0;
	const frameMask = (f: FrameMe): CSSProperties => {
		const r = frameRect(f, W, H);
		const [image, size, at] = [shapeMask(f.shape, f.round), `${r.w * scale}px ${r.h * scale}px`, `${r.x * scale}px ${r.y * scale}px`];
		return { maskImage: image, maskSize: size, maskPosition: at, maskRepeat: "no-repeat", WebkitMaskImage: image, WebkitMaskSize: size, WebkitMaskPosition: at, WebkitMaskRepeat: "no-repeat" };
	};
	const framePlace = (f: FrameMe): CSSProperties => {
		const p = framePicture(f, W, H);
		return { transformOrigin: "0 0", transform: `translate(${p.x * scale}px, ${p.y * scale}px) scale(${p.scale})` };
	};
	// The wrapper a background moves in (bgStyle) clips what hangs over it, as the final video cuts the picture to the
	// screen or part before it zooms: shrunk by a negative Amount, a bigger picture showed its hidden edges here only.
	function frameBack(f: FrameMe) {
		const src = f.back === "file" && f.file ? projectFileSrc(f.file) : "";
		// Its own size and place (frameBackPlace, once its shape is known), with backColor around; else it fills the screen.
		const moved = Boolean(src) && frameBackMoved(f);
		const ratio = f.file ? ratios[f.file] : undefined;
		const seen = (r: number) => f.file && setRatios((all) => (all[f.file as string] === r ? all : { ...all, [f.file as string]: r }));
		const fill: CSSProperties = moved && ratio ? { position: "absolute", maxWidth: "none", objectFit: "fill", ...frameBackPlace(f, ratio, W / H) } : { position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" };
		return (
			<div className="pointer-events-none absolute inset-0 overflow-hidden" style={{ background: f.back === "color" || moved ? f.backColor : "#000" }}>
				{f.back === "blur" && <BlurBack source={pictureRef} blur={f.blur * scale} dim={f.dim} ratio={W / H} />}
				{src && (
<BgMove className="absolute inset-0 overflow-hidden" windowAt={(t) => frameBackWindow(f, t)} start={f.start} end={f.end} outTime={outTime} playing={playing} rate={speed} canvas={!moved || Boolean(ratio)} placed={moved && ratio ? placedOf(frameBackPlace(f, ratio, W / H), f.backRotate) : undefined} follow={f.media === "video" ? (f.clipFrom ?? 0) : undefined}>
{f.media === "video" ? (
<InsertClip src={src} at={outTime - f.start} from={f.clipFrom} playing={playing} rate={speed} style={fill} onRatio={seen} volume={soundOf(f)} length={f.end - f.start} />
) : (
// eslint-disable-next-line @next/next/no-img-element -- a private link to the customer's own upload
<img src={src} alt="" style={fill} onLoad={(e) => e.currentTarget.naturalHeight && seen(e.currentTarget.naturalWidth / e.currentTarget.naturalHeight)} />
)}
</BgMove>
)}
			</div>
		);
	}
	// Layout: the one showing now (the later one in the list when two overlap), laid out on the full-size video
	// (layoutPose) and shrunk by scale, as layout_filters puts it on the final video (render.py). Under Frame Me there,
	// so here it is inside Frame Me's shape: a frame over a split screen frames all of it.
	const split = layoutAt(layouts, outTime);
	const pose = split ? layoutPose(split, layoutProgress(split, outTime, layouts), W, H) : null;
	const flash = layoutFlash(layouts, outTime);
	const laid = split ? layoutAlpha(split, outTime, layouts) : 1; // a Fade layout coming or going
	const [dropping, setDropping] = useState(false); // a file is being dragged over the video
	const canDrop = (e: ReactDragEvent) => Boolean(onLayoutDrop) && (e.dataTransfer.types.includes("Files") || e.dataTransfer.types.includes(LAYOUT_DRAG));
	const dropProps = onLayoutDrop
		? {
				onDragOver: (e: ReactDragEvent) => {
					if (!canDrop(e)) return;
					e.preventDefault();
					e.dataTransfer.dropEffect = "copy";
					setDropping(true);
				},
				onDragLeave: (e: ReactDragEvent) => {
					if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropping(false);
				},
				onDrop: (e: ReactDragEvent) => {
					if (!canDrop(e)) return;
					e.preventDefault();
					setDropping(false);
					const file = e.dataTransfer.files[0];
					let item: LayoutDrop["item"];
					try {
						item = JSON.parse(e.dataTransfer.getData(LAYOUT_DRAG) || "null") ?? undefined;
					} catch {
						item = undefined;
					}
					if (file || item) onLayoutDrop?.({ file, item }, split?.id ?? null);
				},
			}
		: {};
	const at = (b: { x: number; y: number; w: number; h: number }): CSSProperties => ({ position: "absolute", left: b.x * scale, top: b.y * scale, width: b.w * scale, height: b.h * scale });
	// The other part: its picture or clip at its size and place (layoutFilePlace, once its shape is known), else its colour.
	function layoutOther(l: VideoLayout, box: { x: number; y: number; w: number; h: number }) {
		const src = l.file ? projectFileSrc(l.file) : "";
		const ratio = l.file ? ratios[l.file] : undefined;
		const seen = (r: number) => l.file && setRatios((all) => (all[l.file as string] === r ? all : { ...all, [l.file as string]: r }));
		const place = ratio ? layoutFilePlace(l, box.w, box.h, ratio) : null;
		const fill: CSSProperties = place
			? {
					position: "absolute",
					maxWidth: "none",
					left: place.x * scale,
					top: place.y * scale,
					width: place.w * scale,
					height: place.h * scale,
					// Turned around its part's middle, as layout_filters turns it.
					...(l.fileRotate && { transform: `rotate(${l.fileRotate}deg)`, transformOrigin: `${(box.w / 2 - place.x) * scale}px ${(box.h / 2 - place.y) * scale}px` }),
				}
			: { position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: l.fileSize === undefined ? "cover" : "contain" }; // until its shape is known
		// The picture as a background: blurred (blown up a little so the blur's soft edge stays outside, as layout_file_backdrop
		// in render.py does) and dimmed (black over it).
		const blur = (l.fileBlur ?? 0) * scale;
		const grow = blur > 0 ? 1 + (4 * blur) / Math.min(box.w * scale, box.h * scale) : 1;
		return (
			<div className="pointer-events-none overflow-hidden" style={{ ...at(box), background: l.color }}>
				{/* Zoom, pan or tilt (layoutFileWindow, lib/bg-motion.ts), as layout_file_zoom in render.py. */}
<BgMove className="absolute inset-0 overflow-hidden" windowAt={(t) => layoutFileWindow(l, t)} start={l.start} end={l.end} outTime={outTime} playing={playing} rate={speed} canvas={Boolean(place) || l.fileSize === undefined} placed={place ? { cx: (place.x + place.w / 2) / box.w, cy: (place.y + place.h / 2) / box.h, w: place.w / box.w, h: place.h / box.h, turn: l.fileRotate, rx: 0.5, ry: 0.5 } : undefined} canvasLook={blur > 0 ? { filter: `blur(${blur}px)`, transform: `scale(${grow})` } : undefined} follow={l.media === "video" ? (l.clipFrom ?? 0) : undefined}>
					<div className="absolute inset-0" style={blur > 0 ? { filter: `blur(${blur}px)`, transform: `scale(${grow})` } : undefined}>
					{src &&
						(l.media === "video" ? (
							<InsertClip src={src} at={outTime - l.start} from={l.clipFrom} playing={playing} rate={speed} style={fill} onRatio={seen} volume={soundOf(l)} length={l.end - l.start} />
						) : (
							// eslint-disable-next-line @next/next/no-img-element -- a private link to the customer's own upload
							<img src={src} alt="" style={fill} onLoad={(e) => e.currentTarget.naturalHeight && seen(e.currentTarget.naturalWidth / e.currentTarget.naturalHeight)} />
						))}
					</div>
					{src && l.fileDark ? <div className="absolute inset-0" style={{ background: `rgba(0,0,0,${l.fileDark})` }} /> : null}
				</BgMove>
			</div>
		);
	}
	return (
		// As wide as fits, but never taller than --player-h (ScriptView keeps it clear of the timeline), else ~70% of the screen.
		<div className="mx-auto flex w-full flex-col gap-2" style={{ maxWidth: `calc(var(--player-h, 70vh) * ${W} / ${H})` }}>
			<div
				ref={boxRef}
				onClick={onToggle}
				{...dropProps}
				className="relative w-full cursor-pointer overflow-hidden rounded-lg bg-black"
				style={{ aspectRatio: `${W} / ${H}` }}
			>
				{/* Fading in or out (frameShown): the plain picture, copied, under the framed one, as frame_filters fades the frame over it. */}
				{framed && fade < 1 && <BlurBack source={pictureRef} blur={0} dim={0} ratio={W / H} side={720} />}
				<div className="absolute inset-0" style={framed && fade < 1 ? { opacity: fade } : undefined}>
					{framed && frameBack(framed)}
					{/* Always the same elements, with or without a frame: a new canvas would lose the picture the engine draws on. */}
					<div className="absolute inset-0" style={framed ? frameMask(framed) : undefined}>
						<div className="absolute inset-0" style={framed ? framePlace(framed) : undefined}>
{/* A Fade layout coming or going: the plain picture, copied, under the split screen, which fades over it. */}
{laid < 1 && <BlurBack source={pictureRef} blur={0} dim={0} ratio={W / H} side={720} />}
{/* Always here, faded or not: a new canvas would lose the picture the engine draws on. */}
<div className="absolute inset-0" style={laid < 1 ? { opacity: laid } : undefined}>
{/* Layout with You at a size of its own (meZoom): what you don't cover shows a blurred, dimmed copy of the picture, as layout_filters. */}
{pose?.free && <BlurBack source={pictureRef} blur={LAYOUT.fill.blur * scale} dim={LAYOUT.fill.dim} ratio={W / H} />}
{/* Layout moves the speaker (and the Cutout layers with them) into their part: always this element, moved or not. */}
<div className="absolute inset-0" style={pose ? { transform: `translate(${pose.picture.x * scale}px, ${pose.picture.y * scale}px)${pose.free ? ` scale(${pose.scale})` : ""}`, transformOrigin: pose.free ? "0 0" : undefined } : undefined}>
								<div
									ref={pictureRef}
									className="absolute inset-0"
									style={zoom !== 1 ? { transform: `scale(${zoom})`, transformOrigin: `${ZOOM_ORIGIN.x * 100}% ${ZOOM_ORIGIN.y * 100}%` } : undefined}
								>
									{children}
								</div>
								{cutout && cutoutLayers(cutout)}
							</div>
							{split && pose && layoutOther(split, pose.other)}
							</div>
							{/* Flash: white over the picture at the edges of a Flash layout, as layout_flashes (render.py). */}
							{flash > 0 && <div className="pointer-events-none absolute inset-0 bg-white" style={{ opacity: flash }} />}
							{split && pose && onLayoutChange && !playing && <LayoutHandle l={split} box={pose.me} W={W} H={H} scale={scale} onChange={onLayoutChange} />}
							{split && pose && split.file && ratios[split.file] && onLayoutChange && !playing && (
								<LayoutFileHandle l={split} box={pose.other} place={layoutFilePlace(split, pose.other.w, pose.other.h, ratios[split.file])} scale={scale} onChange={onLayoutChange} />
							)}
						</div>
					</div>
					{framed && <FrameEdge f={framed} W={W} H={H} scale={scale} box={boxRef} onChange={playing ? undefined : onFrameChange} />}
					{/* Frame Me and Layout clips about to show: loaded unseen first (CLIP_PRELOAD). */}
					{(frames ?? []).map((f) => f.back === "file" && f.media === "video" && f.file && f.id !== framed?.id && outTime < f.start && clipSoon(f, outTime) && <ClipWarmup key={`w-${f.id}`} src={projectFileSrc(f.file)} from={f.clipFrom} />)}
					{(layouts ?? []).map((l) => l.media === "video" && l.file && l.id !== split?.id && outTime < l.start && clipSoon(l, outTime) && <ClipWarmup key={`w-${l.id}`} src={projectFileSrc(l.file)} from={l.clipFrom} />)}
				</div>
				<div
					className="pointer-events-none absolute top-0 left-0"
					style={{ width: W, height: H, transform: `scale(${scale})`, transformOrigin: "top left", zIndex: 2 }}
				>
					{/* Uploaded banners (a picture, GIF or clip): over the speaker, under the subtitles, word banners and logo.
					    Same place, size and fades as banner_file_filters in render.py. */}
					{banners.map((b) => {
						if (b.kind !== "file" || !b.file) return null;
						const move = bannerMotion(b, outTime);
						const opacity = move.opacity * (b.opacity ?? 1);
						const src = bannerFileSrc(b.file);
						const early = b.media === "video" && clipSoon(b, outTime); // made ready, unseen, before it shows
						if ((!opacity && !early) || !src) return null;
						const movable = Boolean(onBannersChange) && !playing && opacity > 0; // not while made ready unseen
						const fit: CSSProperties = { display: "block", width: "100%", height: "auto" };
						return (
							<div
								key={b.id}
								style={{ position: "absolute", left: (b.x ?? BANNER_FILE.x) * W, top: (b.y ?? BANNER_FILE.y) * H, width: W * BANNER_FILE.width * (b.scale ?? 1), transform: "translate(-50%, -50%)", opacity }}
							>
								<span
									className="relative block"
									onClick={(e) => movable && e.stopPropagation()}
									onPointerDown={(e) => movable && startBannerDrag(e, b, "move")}
									style={{
										// Arrives as picked, around its middle (banner_file_filters in render.py), turned by its Rotate.
										transform: `translate(${move.x}px, ${move.y}px) scale(${move.scale})${b.rotate ? ` rotate(${b.rotate}deg)` : ""}`,
										...(movable && { pointerEvents: "auto", cursor: "move", touchAction: "none", outline: "4px dashed rgba(255,255,255,0.8)", outlineOffset: 8 }),
									}}
									title={movable ? "Drag to move. Drag the corner to make it bigger or smaller." : undefined}
								>
									{b.media === "video" ? (
										<InsertClip src={src} at={Math.max(0, outTime - b.start)} from={b.clipFrom} playing={playing && outTime >= b.start} rate={speed} style={fit} onRatio={() => {}} volume={soundOf(b)} length={b.end - b.start} />
									) : (
										// eslint-disable-next-line @next/next/no-img-element -- a private link to the customer's own upload
										<img src={src} alt="" draggable={false} style={fit} />
									)}
									{movable && (
										<span
											onPointerDown={(e) => startBannerDrag(e, b, "rotate")}
											title="Drag round to turn it"
											aria-label="Turn the banner"
											className="absolute flex items-center justify-center rounded-full border-4 border-black bg-white"
											style={{ width: 44, height: 44, left: "50%", bottom: -74, marginLeft: -22, cursor: "grab", touchAction: "none" }}
										>
											<RotateCw className="h-6 w-6 text-black" aria-hidden />
										</span>
									)}
									{movable && (
										<span
											onPointerDown={(e) => startBannerDrag(e, b, "size")}
											className="absolute rounded-full border-4 border-black bg-white"
											style={{ width: 44, height: 44, right: -30, bottom: -30, cursor: "nwse-resize" }}
										/>
									)}
								</span>
							</div>
						);
					})}
					{(line || !playing) && (
						// Drag the subtitle up or down to move it. While paused with nothing being said,
						// a faded sample shows where subtitles will sit.
						<div
							onClick={(e) => e.stopPropagation()}
							onPointerDown={(e) => {
								e.stopPropagation();
								e.currentTarget.setPointerCapture(e.pointerId);
								dragRef.current = { y: e.clientY, position: line?.position ?? subtitle.position, piece: line?.piece, onMove: line?.onMove };
							}}
							onPointerMove={(e) => {
								const drag = dragRef.current;
								const box = boxRef.current;
								if (!drag || !box) return;
								const { min, max } = LIMITS.position;
								const moved = drag.position - (e.clientY - drag.y) / box.clientHeight;
								const position = Math.round(Math.min(max, Math.max(min, moved)) * 1000) / 1000;
								// While something with its own subtitle height shows, that height moves (coach 2 Dec). Else, once the video
								// is Split, a drag moves only the piece this line is in (coach, 10 Nov).
								if (drag.onMove) return drag.onMove(position);
								onSubtitleChange(drag.piece ? { ...subtitle, spots: setSpot(subtitle.spots, drag.piece[0], drag.piece[1], position) } : { ...subtitle, position });
							}}
							onPointerUp={() => (dragRef.current = null)}
							title="Drag to move the subtitles"
							style={{
								position: "absolute",
								// The whole width, so a line popping a little past its room stays centred, as in the final video. Its rows
								// never wrap: each holds only what fits (useSubtitleFit), as the final video draws them.
								left: 0,
								right: 0,
								whiteSpace: "nowrap",
								// The extra row gap goes half under the last row in a browser: the bottom row stays put, as in the final video.
								bottom: H * (line?.position ?? subtitle.position) - (boxed ? BOX_PAD_Y : rowGap / 2),
								textAlign: "center",
								fontFamily: lineFace.family,
								fontWeight: lineFace.weight,
								fontSize: ((subtitle.size * (line?.shrink ?? 1)) / em) * motion.line,
								lineHeight: em * (1 + rowGap / (subtitle.size * (line?.shrink ?? 1))),
								letterSpacing: subtitle.letterSpacing * (line?.shrink ?? 1), // an over-wide word shrinks, spacing and all
								color: subtitle.textColor,
								opacity: line ? 1 : 0.5,
								cursor: "ns-resize",
								pointerEvents: "auto",
								touchAction: "none",
								userSelect: "none",
							}}
						>
							<span style={letters}>{text}</span>
						</div>
					)}
					{banners.map((b) => {
						if (b.kind === "file") return null; // drawn under the subtitles, above
						const move = bannerMotion(b, outTime);
						const opacity = move.opacity;
						if (!opacity) return null;
						// Smaller by itself when its rows would not fit the screen (bannerFit); Size works on top of that. Same as banner_fit in render.py.
const size = (b.scale ?? 1) * bannerFit(b, H);
const pad = bannerPad(b);
const padY = (pad / 2) * size;
						const rows = bannerRows(b);
						// Roll up: where its box would rest (as banner_events places it), then how far the roll has it from there.
						const rolling = Boolean(BANNER_ANIMS[b.anim ?? "fade"].roll);
						const tall = bannerTall(b, size);
						const restTop = b.x !== undefined && b.y !== undefined ? b.y * H - tall / 2 : Math.round(BANNER_TOP[subtitle.format][b.place] * H) - padY;
						const rolled = rolling ? bannerRoll(b, outTime, H, restTop, tall) : 0;
						// Unroll: opened from its left edge to its right, evenly, behind a small roll at the cut (render.py's clip and roll).
						// The cut runs from a margin left of the box to a margin right of it, the margin grown by a line round the letters.
						const unrolling = Boolean(BANNER_ANIMS[b.anim ?? "fade"].unroll);
						const open = unrolling ? bannerReveal(b, outTime) : 1;
						const cutMargin = UNROLL.margin + (b.stroke ?? 0) * size;
						// One box around all its rows (coach, 11 Nov: two lines were two boxes), as banner_events draws it: rows
						// row-size tall, lineGap apart, inside the padding; never shorter than its tallest row. It arrives as one
						// piece, around the box's middle (render.py works that out frame by frame for the growing kinds).
						const box: CSSProperties = {
							display: "flex",
							flexDirection: "column",
							alignItems: b.align === "left" ? "flex-start" : b.align === "right" ? "flex-end" : "center", // row_shifts in render.py
							boxSizing: "content-box",
							minHeight: Math.max(...rows.map((row) => row.size)) * size,
							background: b.noBox ? "transparent" : `${b.color ?? subtitle.color}${solid(b.opacity ?? 1)}`,
							borderRadius: (b.radius ?? 0) * size,
							padding: `${padY}px ${pad * size}px`,
							transform: `translate(${move.x}px, ${move.y}px) scale(${move.scale})`,
						};
						const movable = Boolean(onBannersChange) && !playing;
						// Dragged somewhere: its middle sits there. Else its first row's letters start at the top of its place.
						const spot: CSSProperties =
							b.x !== undefined && b.y !== undefined
								? { left: b.x * W, top: b.y * H, width: W - 2 * SIDE_MARGIN, transform: "translate(-50%, -50%)" }
								: { left: SIDE_MARGIN, right: SIDE_MARGIN, top: Math.round(BANNER_TOP[subtitle.format][b.place] * H) - padY };
						return (
							<div
								key={b.id}
								style={{
									position: "absolute",
									...spot,
									display: "flex",
									flexDirection: "column",
									alignItems: "center",
									color: b.ink ?? bannerInk(b.color ?? subtitle.color),
									opacity,
								}}
							>
								<span
									className="relative flex flex-col items-center"
									onClick={(e) => movable && e.stopPropagation()}
									onPointerDown={(e) => movable && startBannerDrag(e, b, "move", rolled / H)}
									// Roll up moves the whole frame, so the box you grab goes where the letters are.
									style={{ ...(rolling ? { transform: `translateY(${rolled}px)` } : b.rotate && !unrolling ? { transform: `rotate(${b.rotate}deg)` } : {}), ...(open < 1 ? { clipPath: `inset(${-cutMargin}px calc(${100 * (1 - open)}% + ${cutMargin * (1 - 2 * open)}px) ${-cutMargin}px ${-cutMargin}px)` } : {}), ...(movable ? { pointerEvents: "auto", cursor: "move", touchAction: "none", outline: "4px dashed rgba(255,255,255,0.8)", outlineOffset: 8 } : {}) }}
									title={movable ? "Drag to move. Drag the corner to make it bigger or smaller." : undefined}
								>
									<span style={box}>
										{rows.map((row, r) => {
											const rowFace = bannerFace(b, row.text);
											return (
												<span
													key={r}
													style={{
														display: "block",
														whiteSpace: "pre",
														flexShrink: 0,
														marginTop: r ? (b.lineGap ?? 0) * size : 0,
														height: row.size * size,
														fontFamily: rowFace.family,
														fontWeight: rowFace.weight,
														fontSize: (row.size / rowFace.em) * size,
lineHeight: `${row.size * size}px`,
// A line round the letters, outside them with round corners like the ASS outline (bannerStrokeShadow).
...(b.stroke ? { textShadow: bannerStrokeShadow(b.stroke * size, b.strokeColor ?? "#000000") } : {}),
													}}
												>
													{/* Slanted words in Trirong Italic, as big as libass draws them (SLANT_FONT; banner_events). */}
													{slantParts(row.text, b.slant).map((p, k) =>
														p.slant ? (
															<span key={k} style={{ fontFamily: trirongSlant.style.fontFamily, fontStyle: "italic", fontWeight: 400, fontSize: (row.size / SLANT_FONT.em) * size }}>
																{p.text}
															</span>
														) : (
															p.text
														),
													)}
												</span>
											);
										})}
									</span>
									{open < 1 && (
										<span
											aria-hidden
											className="absolute"
											style={{ left: `calc(${100 * open}% + ${cutMargin * (2 * open - 1)}px)`, top: -tall * 0.05, width: Math.max(4, tall * 0.14), height: tall * 1.1, borderRadius: Math.max(4, tall * 0.14) / 2, transform: "translateX(-50%)", background: b.noBox ? (b.ink ?? bannerInk(b.color ?? subtitle.color)) : (b.color ?? subtitle.color) }}
										/>
									)}
									{movable && !rolling && !unrolling && (
										<span
											onPointerDown={(e) => startBannerDrag(e, b, "rotate")}
											title="Drag round to turn it"
											aria-label="Turn the banner"
											className="absolute flex items-center justify-center rounded-full border-4 border-black bg-white"
											style={{ width: 44, height: 44, left: "50%", bottom: -74, marginLeft: -22, cursor: "grab", touchAction: "none" }}
										>
											<RotateCw className="h-6 w-6 text-black" aria-hidden />
										</span>
									)}
									{movable && (
										<span
											onPointerDown={(e) => startBannerDrag(e, b, "size", rolled / H)}
											className="absolute rounded-full border-4 border-black bg-white"
											style={{ width: 44, height: 44, right: -30, bottom: -30, cursor: "nwse-resize" }}
										/>
									)}
								</span>
							</div>
						);
					})}
					{/* Topics, each list in its font, as topics_events in render.py writes them. */}
					<TopicsLayer graphics={graphics} time={outTime} width={W} height={H} face={topicsFace} />
					<GraphicLayer graphics={graphics} time={outTime} width={W} height={H} onChange={playing ? undefined : onGraphicsChange} />
					{subtitle.logoImage ? (
						// The logo picture, logoSize px wide, in its corner (the overlay in render.py). Keyed by the picture,
						// so another Brand Kit's logo starts out loading, never showing the last one (LogoPicture).
						<LogoPicture
							key={logoPictureName(subtitle.logoImage)}
							src={logoPictureUrl(subtitle.logoImage)}
							place={{
								position: "absolute",
								[subtitle.logoAt.startsWith("bottom") ? "bottom" : "top"]: LOGO.top,
								[subtitle.logoAt.endsWith("right") ? "right" : "left"]: LOGO.side,
								width: subtitle.logoSize,
							}}
							opacity={subtitle.logoOpacity * logoNow.opacity}
							look={{ transform: `scale(${logoNow.scale})`, transformOrigin: logoOrigin, filter: logoNow.bright !== 1 ? `brightness(${logoNow.bright})` : undefined }}
						/>
					) : subtitle.logo && (
						<div
							style={{
								position: "absolute",
								[subtitle.logoAt.startsWith("bottom") ? "bottom" : "top"]: LOGO.top,
								[subtitle.logoAt.endsWith("right") ? "right" : "left"]: LOGO.side,
								fontFamily: textFace(subtitle.logo).family,
								fontWeight: textFace(subtitle.logo).weight,
								fontSize: LOGO.size / textFace(subtitle.logo).em,
								lineHeight: textFace(subtitle.logo).em,
								color: "white",
								// Soft flash: a white outline and glow that settle to black (logo_text_events in render.py).
								WebkitTextStroke: `${LOGO.outline * 2}px ${logoNow.glow > 0 ? `rgb(${Math.round(255 * logoNow.glow)},${Math.round(255 * logoNow.glow)},${Math.round(255 * logoNow.glow)})` : "black"}`,
								textShadow: logoNow.glow > 0 ? `0 0 ${LOGO_MOTION.glow * 2 * logoNow.glow}px white` : undefined,
								paintOrder: "stroke fill",
								whiteSpace: "pre", // one line, its spaces as typed, as the final video draws it (NO_WRAP in render.py)
								opacity: logoNow.opacity,
								transform: `scale(${logoNow.scale})`,
								transformOrigin: logoOrigin,
							}}
						>
							{subtitle.logo}
						</div>
					)}
					{seed !== null &&
						(() => {
							// The Free plan's watermark, last so it is over everything (watermark_filters in render.py).
							// It drifts and fades by the time in the final video (watermarkAt), as in render.py.
							const mark = watermarkAt(seed, outTime, W, H);
							return (
								// eslint-disable-next-line @next/next/no-img-element -- our own small picture, drawn in the frame's pixels
								<img
									src={WATERMARK.file}
									alt=""
									style={{
										position: "absolute",
										left: mark.left,
										top: mark.top,
										width: mark.width,
										opacity: mark.opacity,
									}}
								/>
							);
						})()}
				</div>
				{dropping && (
					// Where it will go: the other part of the layout showing now, else a new layout here.
					<div className="pointer-events-none absolute z-[3] flex items-center justify-center bg-blue-500/30 text-center text-sm font-medium text-white outline-4 -outline-offset-4 outline-blue-400 outline-dashed" style={pose ? at(pose.other) : { inset: 0 }}>
						<span className="rounded bg-black/60 px-2 py-1">{pose ? "Drop to put it here" : "Drop to split the screen with it"}</span>
					</div>
				)}
				{debugCount !== null && (
					<span className="pointer-events-none absolute top-2 left-2 z-[2] rounded bg-red-600 px-2 py-0.5 text-xs text-white">
						Recording · {debugCount}
					</span>
				)}
				{busy ? (
					<span className="pointer-events-none absolute inset-0 z-[2] flex flex-col items-center justify-center gap-2">
						<span className="h-10 w-10 animate-spin rounded-full border-4 border-white/30 border-t-white" />
						{/* Said in words: a still picture with a spinner alone looked broken (coach 26 Nov). */}
						<span className="rounded-full bg-black/70 px-3 py-1 text-xs text-white">Getting the video ready…</span>
					</span>
				) : (
					!playing &&
					!bare && (
						<span className="pointer-events-none absolute inset-0 z-[2] flex items-center justify-center text-white/90 drop-shadow">
							<Play className="h-12 w-12 fill-current" aria-hidden />
						</span>
					)
				)}
			</div>
			<div className={`g-play flex items-center gap-2 text-xs text-foreground/70 ${bare ? "hidden" : ""}`}>
				<button onClick={onToggle} className="flex w-8 justify-center rounded border border-foreground/20 py-1 hover:bg-foreground/5" aria-label={playing ? "Pause" : "Play"}>
					{playing ? <Pause className="h-3 w-3 fill-current" aria-hidden /> : <Play className="h-3 w-3 fill-current" aria-hidden />}
				</button>
				<input
					type="range"
					min={0}
					max={total || 1}
					step={0.05}
					value={outTime}
					onChange={(e) => onScrub(Number(e.target.value))}
					className="flex-1"
					aria-label="Position in the final video"
				/>
				<span className="whitespace-nowrap tabular-nums">
					{clock(outTime)} / {clock(total)}
				</span>
				{onSpeedChange && (
					<select
						value={speed}
						onChange={(e) => onSpeedChange(Number(e.target.value))}
						aria-label="Preview speed"
						title="Preview speed. The final video is not affected."
						className="rounded border border-foreground/20 bg-background py-0.5 text-foreground"
					>
						{SPEEDS.map((s) => (
							<option key={s} value={s}>
								{s}x
							</option>
						))}
					</select>
				)}
			</div>
		</div>
	);
}
