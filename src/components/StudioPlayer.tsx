"use client";

import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import { type BehindText, type CutoutLayers, type Insert, insertShown } from "@/lib/behind";
import { createDebugLog, type DebugLog } from "@/lib/debug-log";
import { StudioEngine, type StudioMedia } from "@/lib/player/engine";
import { focusFor, framePiece } from "@/lib/framing";
import { outputSize } from "@/lib/subtitle-style";
import { FPS } from "@/lib/timeline";
import { zoomTrack } from "@/lib/zoom";
import { PlayerFrame } from "./PlayerFrame";
import { type PreviewHandle, type PreviewProps, toPieces } from "./PreviewPlayer";

export type { StudioMedia };

type Props = Omit<PreviewProps, "src"> & {
	media: StudioMedia;
	onFail: (error: Error) => void; // can't play here: the page switches to the <video> player
	// Cutout layers (lib/behind.ts) and links to their pictures and clips. The speaker is only cut out
	// when media is the stacked preview copy (proxy-cutout.mp4).
	cutout?: { layers: CutoutLayers; files: Record<string, string>; onInsert?: (id: string, patch: Partial<Insert>) => void; onText?: (id: string, patch: Partial<BehindText>) => void };
	// Kept by the page, not here: the player is made again after the Original, and the speed went back to 1x (coach 15 Nov).
	speed: number;
	onSpeedChange: (speed: number) => void;
};

const SAMPLE_MS = 250; // debug mode: how often the engine's state is written down

// The final video, played by our own engine (lib/player/engine.ts) on a canvas: smooth cuts on
// every browser, including Safari on iPhone, iPad and Mac. Same controls and subtitles as PreviewPlayer.
export const StudioPlayer = forwardRef<PreviewHandle, Props>(function StudioPlayer(
	{ media, segments, lines, subtitle, onSubtitleChange, onTime, onPlayingChange, onFail, banners, onBannersChange, graphics, onGraphicsChange, frames, onFrameChange, layouts, onLayoutChange, onLayoutDrop, faces, noZoom, zoomParts, cutout, speed, onSpeedChange },
	ref,
) {
	const pieces = useMemo(() => toPieces(segments), [segments]);
	const last = pieces[pieces.length - 1];
	const total = last ? last.out + last.end - last.start : 0;
	const canvasRef = useRef<HTMLCanvasElement>(null);
	const personRef = useRef<HTMLCanvasElement>(null);
	const engineRef = useRef<StudioEngine | null>(null);
	const debugRef = useRef<DebugLog | null>(null);
	const startAt = useRef(0); // a jump asked for before the engine was ready (source seconds)
	const [loaded, setLoaded] = useState(false);
	const [playing, setPlaying] = useState(false);
	const [busy, setBusy] = useState(false);
	const [outTime, setOutTime] = useState(0);
	const [debugCount, setDebugCount] = useState<number | null>(null);
	const speedRef = useRef(speed);
	useEffect(() => {
		speedRef.current = speed;
		engineRef.current?.setRate(speed);
	}, [speed]);
	// Keep the latest callbacks without restarting the engine when they change.
	const piecesRef = useRef(pieces);
	const onTimeRef = useRef(onTime);
	const onFailRef = useRef(onFail);
	useEffect(() => {
		onTimeRef.current = onTime;
		onFailRef.current = onFail;
	});
	// Audio optimization: how much of the optimized sound to hear. Changes right away, also while playing.
	const sound = subtitle.audio ? subtitle.audioAmount : 0;
	const soundRef = useRef(sound);
	useEffect(() => {
		soundRef.current = sound;
		engineRef.current?.setSound(sound);
	}, [sound]);

	useEffect(() => {
		const canvas = canvasRef.current;
		if (!canvas) return;
		const debug = createDebugLog({ engine: "studio", pieces: piecesRef.current.length });
		debugRef.current = debug.on ? debug : null;
		let failed = false;
		const engine = new StudioEngine(media, canvas, {
			onTime: (out) => {
				setOutTime(out);
				onTimeRef.current(engine.toSource(out));
			},
			onState: (s) => {
				setPlaying(s.playing);
				setBusy(s.busy);
			},
			onError: (error) => {
				if (failed) return;
				failed = true;
				debug.log("error", { message: error.message });
				debug.send("error");
				onFailRef.current(error);
			},
			log: (what, detail) => debug.log(what, detail),
		});
		engine.setSound(soundRef.current);
		engine.setRate(speedRef.current);
		engineRef.current = engine;
		if (media.stacked) engine.setPerson(personRef.current);
		engine
			.load(piecesRef.current, engine.toOut(startAt.current, piecesRef.current))
			.then(() => setLoaded(true))
			.catch((error: Error) => {
				debug.log("loadFailed", { message: error.message });
				debug.send("loadFailed");
				onFailRef.current(error);
			});
		const sampler = debug.on
			? setInterval(() => {
					debug.log("sample", engine.stats());
					setDebugCount(debug.count());
				}, SAMPLE_MS)
			: undefined;
		// How smooth the page itself is, once a second (coach 3 Dec: Frame Me's clip shook while zooming in and a test page could
		// not make it do so): the longest wait between two screen refreshes, how many were over 40 ms (a refresh is 16.7 ms),
		// and, for every clip playing on the page, the pictures the browser dropped and where it is.
		let gaps = { last: 0, max: 0, slow: 0, count: 0 };
		let watching = 0;
		const clipDrops = new Map<HTMLVideoElement, number>();
		const beat = (now: number) => {
			if (gaps.last) {
				const gap = now - gaps.last;
				gaps = { last: now, max: Math.max(gaps.max, gap), slow: gaps.slow + (gap > 40 ? 1 : 0), count: gaps.count + 1 };
			} else gaps.last = now;
			watching = requestAnimationFrame(beat);
		};
		const smooth = debug.on
			? setInterval(() => {
					const clips = [...document.querySelectorAll<HTMLVideoElement>("video")]
						// Playing, or meant to and still waiting for its picture (ready < 2) or jumping (seeking): the 5 Dec log left out
						// a clip that was jumping all the time, so it looked as if none was playing.
						.filter((v) => !v.paused)
						.map((v) => {
							const q = v.getVideoPlaybackQuality();
							const before = clipDrops.get(v) ?? 0;
							clipDrops.set(v, q.droppedVideoFrames);
							return { file: v.currentSrc.split("?")[0].slice(-24), at: Math.round(v.currentTime * 100) / 100, dropped: q.droppedVideoFrames - before, size: `${v.videoWidth}x${v.videoHeight}`, ready: v.readyState, seeking: v.seeking, speed: v.playbackRate };
						});
					debug.log("smooth", { refreshes: gaps.count, slow: gaps.slow, longest: Math.round(gaps.max), clips });
					gaps = { last: gaps.last, max: 0, slow: 0, count: 0 };
				}, 1000)
			: undefined;
		if (debug.on) watching = requestAnimationFrame(beat);
		return () => {
			clearInterval(sampler);
			clearInterval(smooth);
			cancelAnimationFrame(watching);
			engine.destroy();
			engineRef.current = null;
			debug.close();
		};
		// media is the key of this component (ScriptView), so it never changes here
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []);

	// The optimized sound arrived after the player started (lib/proxy.ts previewFiles).
	useEffect(() => {
		if (media.cleanAudioUrl) engineRef.current?.setCleanAudio(media.cleanAudioUrl);
	}, [media.cleanAudioUrl, loaded]);

	// Words deleted or restored.
	useEffect(() => {
		if (piecesRef.current === pieces) return;
		piecesRef.current = pieces;
		if (loaded) engineRef.current?.setPieces(pieces);
	}, [pieces, loaded]);

	useEffect(() => onPlayingChange(playing), [playing, onPlayingChange]);

	// Face crop and Auto zoom are drawn by the engine, frame by frame, so they change exactly at each cut.
	const focuses = useMemo(() => pieces.map((p) => focusFor(faces ?? null, p.start, p.end)), [pieces, faces]);
	const size = outputSize(subtitle);
	const zoomAt = useMemo(() => zoomTrack(segments, noZoom ?? [], subtitle, zoomParts), [segments, noZoom, subtitle, zoomParts]);
	useEffect(
		() => engineRef.current?.setFraming((piece, aspect, out) => framePiece(aspect, focuses[piece] ?? null, zoomAt(Math.round(out * FPS)), size), size.width),
		[focuses, zoomAt, size, loaded],
	);

	// The speaker is only drawn apart while a layer is showing: every other frame costs nothing extra.
	const layers = cutout?.layers;
	useEffect(() => {
		engineRef.current?.setPersonWanted((out) => Boolean(layers && (layers.texts.some((t) => out >= t.start && out < t.end) || layers.inserts.some((i) => insertShown(i, out) > 0))));
	}, [layers, loaded]);

	useImperativeHandle(
		ref,
		() => ({
			seek: (source: number) => {
				const engine = engineRef.current;
				if (!engine || !loaded) {
					startAt.current = source;
					return;
				}
				engine.seek(engine.toOut(source));
			},
			play: () => engineRef.current?.play(),
			pause: () => engineRef.current?.pause(),
		}),
		[loaded],
	);

	const line = lines.find((l) => outTime * FPS >= l.from && outTime * FPS < l.to);
	const toggle = () => {
		const engine = engineRef.current;
		if (!engine || !loaded) return;
		debugRef.current?.send(playing ? "userPause" : "userPlay");
		if (playing) engine.pause();
		else engine.play();
	};

	return (
		<PlayerFrame
			playing={playing}
			outTime={outTime}
			total={total}
			line={line ?? null}
			banners={banners}
			onBannersChange={onBannersChange}
			graphics={graphics}
			onGraphicsChange={onGraphicsChange}
			frames={frames}
			onFrameChange={onFrameChange}
			layouts={layouts}
			onLayoutChange={onLayoutChange}
			onLayoutDrop={onLayoutDrop}
			subtitle={subtitle}
			onSubtitleChange={onSubtitleChange}
			onToggle={toggle}
			onScrub={(out) => engineRef.current?.seek(out)}
			debugCount={debugCount}
			busy={!loaded || busy}
			speed={speed}
			onSpeedChange={onSpeedChange}
			cutout={cutout && (media.stacked || cutout.layers.texts.length || cutout.layers.inserts.length) ? { ...cutout, person: media.stacked ? <canvas ref={personRef} className="absolute inset-0 h-full w-full" /> : null } : undefined}
		>
			<canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />
		</PlayerFrame>
	);
});
