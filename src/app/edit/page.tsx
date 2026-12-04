"use client";

import { Check, Download, Redo2, Sparkles, Undo2 } from "lucide-react";
import Link from "next/link";
import { HomeLogo } from "@/components/HomeLogo";
import { useCallback, useEffect, useRef, useState } from "react";
import { SignInCard, useUser } from "@/components/Account";
import type { BadTake } from "@/lib/bad-takes";
import { CutVibe } from "@/components/CutVibe";
import { HistoryBox } from "@/components/HistoryBox";
import { type MakeKind, MakeButtons } from "@/components/MakeButtons";
import { type Notice, NoticeBox } from "@/components/NoticeBox";
import { RenderStatus } from "@/components/RenderStatus";
import { ScriptView } from "@/components/ScriptView";
import { RangeFill } from "@/components/RangeFill";
import { SliderReset } from "@/components/SliderReset";
import { ShapeButtons } from "@/components/ShapeButtons";
import { TemplatesButton } from "@/components/TemplatesBox";
import { VideoReady } from "@/components/VideoReady";
import { WatermarkSeed } from "@/components/WatermarkContext";
import type { StudioMedia } from "@/components/StudioPlayer";
import type { Banner } from "@/lib/banners";
import { pageHeld } from "@/lib/keep-page";
import type { Graphic } from "@/lib/graphics";
import { type CutoutLayers, keptWindows, NO_LAYERS } from "@/lib/behind";
import type { FrameMe } from "@/lib/frame-me";
import { layoutSubItems, type VideoLayout } from "@/lib/layout";
import type { RenderPart } from "@/lib/render-part";
import { useCutout } from "@/lib/use-cutout";
import { roomFrames } from "@/lib/topics";
import { type ExportSettings, exportChanged, readExport } from "@/lib/export-settings";

const EXPORT_KEY = "komoray-export"; // Make video's Settings, in this browser
import type { Faces } from "@/lib/framing";
import { type Pace, PADDING } from "@/lib/silences";
import { ding } from "@/lib/ding";
import { allCuts, cutSeconds, type Fix, fixedWords, type HandEdits, subtractSpans, type WordFix } from "@/lib/edit";
import { fixesNeedThaiCut, loadThaiCut } from "@/lib/thai-cut";
import { LANGUAGES, NOT_A_TRANSLATION, TRANSLATIONS } from "@/lib/languages";
import { reportError } from "@/lib/report";
import { readStyle, type SubtitleStyle, withLogo } from "@/lib/subtitle-style";
import { ALL_PARTS, leftOutText, type LeftOut, putTemplateOn, type TemplateLook, type TemplateParts } from "@/lib/templates";
import { subtitleFit } from "@/components/PlayerFrame";
import { FPS, keepSegments, linePlan, subtitleLines, toSrt, totalFrames, withItemSpots } from "@/lib/timeline";
import type { UploadOptions } from "@/lib/upload-options";
import { watermarkSeed } from "@/lib/watermark";
import type { ZoomPart } from "@/lib/zoom";
import { shownName } from "@/lib/upload-name";
import { supabaseBrowser } from "@/lib/supabase/browser";

type Cut = { start: number; end: number };
type Analysis = {
	duration: number;
	cuts: Cut[];
	words: { text: string; start: number; end: number }[];
	deleted?: number[];
	fixes?: Fix[];
	dictionaryApplied?: boolean; // the personal dictionary already ran on this video once
	spellingWanted?: boolean; // uploaded since the AI fixes spelling (api/spelling): it does, once
	language?: string; // what it was listened in (from 13 Nov): Komoray's word list is kept per language
	spellingApplied?: boolean; // the AI's spelling fixes were put on
	takesApplied?: boolean; // repeated takes were already looked for on this video once
	options?: UploadOptions; // what was asked for when uploading (none on videos from before)
	badTakesApplied?: boolean; // the AI's bad takes were cut once, as asked when uploading
	cutoutApplied?: boolean; // Cut person was started once, as asked when uploading
	style?: unknown;
	banners?: Banner[];
	graphics?: Graphic[]; // motion graphics, the arrows (lib/graphics.ts)
	cutout?: CutoutLayers; // text behind the speaker, pictures and clips behind them (lib/behind.ts)
	frames?: FrameMe[]; // Frame Me: the speaker inside a shape over a background (lib/frame-me.ts)
	layouts?: VideoLayout[]; // Layout: the screen split, the speaker and a picture or clip (lib/layout.ts)
	manual?: Cut[]; // cut by hand on the timeline
	keep?: Cut[]; // silences kept by hand on the timeline
	noZoom?: Cut[]; // parts with Auto zoom turned off on the timeline
	zoomParts?: ZoomPart[]; // parts with their own kind of zoom (the timeline, or the AI's key moments)
	zoomMomentsApplied?: boolean; // the AI's key moments were put in once, as Auto zoom asks when uploading
	pace?: Pace;
	faces?: Faces | null; // where the speaker's face is (found by Modal after the preview copy)
	facesPending?: boolean;
	cleanPending?: boolean; // the preview plays, its optimized sound is still being made (lib/proxy.ts previewFiles)
	videoUrl: string; // the small preview copy once it exists, else the original
	studio?: StudioMedia | null; // the preview copy and its sound, for the editor's own player
	proxy?: "done" | "processing" | "failed" | "none";
	aiStamp?: string; // when an AI connected to Komoray last changed it (lib/ai-edit.ts)
};
type RenderState = {
	percent?: number; // how far Modal is, while status is processing (not there until the machine has started)
	status: "none" | "processing" | "done" | "failed";
	videoUrl?: string;
	downloadUrl?: string;
	stopped?: boolean; // Stop was pressed (api/render DELETE): said in grey, not as an error
	error?: string;
	part?: RenderPart; // Make this part: only this stretch of the final video (lib/render-part.ts)
	sound?: boolean; // the sound only, an MP3 (Make video's settings)
	wholeUrl?: string; // with a part: the whole video made before, if there is one
	wholeDownloadUrl?: string;
};

const POLL_MS = 5000;
const PROXY_POLL_MS = 10000;
const STYLE_SAVE_DELAY_MS = 600; // dragging a slider changes the style many times a second
const UNDO_STEPS = 100;
const BURST_MS = 1000;
const SAVE_TRIES = 3;
const TRANSLATE_TRIES = 3; // tries for one batch of lines; each batch that works starts the count again
const PAGE_TITLE = "Komoray — AI Studio for Talking Heads";
// Seeing an AI's change (lib/ai-edit.ts): asked every 4 s while the tab shows but the person is in another window, for
// the first 10 minutes after they left it (`away`: each ask reads edit.json, agent review 4 Dec: a tab left open all
// day asked 7,200 times), and on coming back; the page loads again by itself at most once a minute (storage: when it
// last did, in this tab).
const AI_RELOAD = { every: 4000, away: 10 * 60_000, gap: 60_000, storage: "komoray.aiReloadAt" };
const NOTIFY_PREF = "komoray.desktopNotify"; // remembers the checkbox in this browser

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;

// Let people work in another tab while the video renders: play a sound, flag the browser tab,
// and pop up a desktop notification only if they ticked the box.
function announce(state: RenderState, audio: AudioContext | null, desktop: boolean) {
	const made = state.sound ? "MP3" : "video";
	const text = state.status === "done" ? `✅ Your ${made} is ready!` : `❌ Your ${made} could not be made`;
	ding(audio);
	if (document.hidden) document.title = `${state.status === "done" ? "✅ Ready" : "❌ Failed"} · Komoray`;
	if (desktop && "Notification" in window && Notification.permission === "granted") {
		const note = new Notification("Komoray", { body: text, icon: "/favicon.svg" });
		note.onclick = () => window.focus();
	}
}

function readNotifyPref() {
	try {
		return localStorage.getItem(NOTIFY_PREF) === "1";
	} catch {
		return false;
	}
}

function saveNotifyPref(on: boolean) {
	try {
		localStorage.setItem(NOTIFY_PREF, on ? "1" : "0");
	} catch {
		// private window etc. — the checkbox just won't be remembered
	}
}

// A word and the room around it (up to its neighbours, at most PADDING): what comes back with it.
function wordRoom(words: { start: number; end: number }[], i: number) {
	const prev = words[i - 1];
	const next = words[i + 1];
	return { start: Math.max(prev ? prev.end : 0, words[i].start - PADDING), end: Math.min(next ? next.start : Infinity, words[i].end + PADDING) };
}

// The editor, full width: script on the left, the final video preview on the right.
// Opened after Find silences, or from My projects (/edit?key=…).
export default function EditPage() {
	const user = useUser();
	const [key, setKey] = useState<string | null>(null);
	const [analysis, setAnalysis] = useState<Analysis | null>(null);
	const [subtitle, setSubtitle] = useState<SubtitleStyle>(readStyle(null));
	const [loadError, setLoadError] = useState("");
	const [saveError, setSaveError] = useState("");
	// An AI connected to Komoray (lib/ai-edit.ts) changed this video after the page loaded it: the page's banners and
	// graphics are older, so it asks to load again (api/edit refuses to save them over the AI's: 409).
	const aiSeen = useRef<string | null>(null);
	const [aiChanged, setAiChanged] = useState(false);
	const aiRefused = useRef(false); // a save was refused because an AI changed the video: Make video says to Load again
	const savesOpen = useRef(0); // saves sent and not answered yet: the page doesn't load again by itself under them
	// Whether the page may load again by itself when an AI changed the video (set below, each render): nothing of the
	// person's waiting to be saved, no save refused, no video being made. Else it asks (the notice), so nothing is lost.
	const mayReload = useRef<() => boolean>(() => false);
	const [translating, setTranslating] = useState<string | null>(null); // what the Translate menu shows while it works
	// Whether the plan has translating (lib/plans.ts). Hidden for everyone for now (coach, 18 Nov): a separate .srt to
	// upload by hand isn't worth its AI cost; the menu shows only once a plan turns it on. null: not known yet.
	const [translatePlan, setTranslatePlan] = useState<{ on: boolean } | null>(null);
	const [watermarked, setWatermarked] = useState(false); // the plan puts the watermark on (Free): shown in the preview too
	const [render, setRender] = useState<RenderState>({ status: "none" });
	const renderRun = useRef(0); // counts Make video presses: a slow answer about the last one mustn't set this one's percent
	// False from the press until the server has taken the job. Until then it still answers about the last video.
	const renderAccepted = useRef(true);
	// Stop pressed and on its way: the bar holds still and the button says so (it ran on 30% → 43% while Modal was told).
	const [stopping, setStopping] = useState(false);
	const stoppingRef = useRef(false);
	const [unchanged, setUnchanged] = useState(false); // the last press changed nothing: the video before came back (api/render)
	const [showReady, setShowReady] = useState(false); // the finished-video window: opens by itself when a render finishes
	const closeReady = useCallback(() => setShowReady(false), []);
	// Personal dictionary: loaded for a video it hasn't run on yet; what it fixed, to show and undo.
	const [dictionary, setDictionary] = useState<WordFix[] | null>(null);
	const [dictionaryFixed, setDictionaryFixed] = useState<{ count: number; before: Fix[] } | null>(null);
	// The AI's spelling fixes (api/spelling): read once on a new video, put on after the personal dictionary.
	const [spelling, setSpelling] = useState<{ status: "done" | "failed"; fixes: Fix[] } | null>(null);
	const [spellingFixed, setSpellingFixed] = useState<Fix[] | null>(null);
	const [spellingTry, setSpellingTry] = useState(0); // Try again after the AI could not be reached
	const [takesFound, setTakesFound] = useState<{ count: number; withoutTakes: number[] } | null>(null);
	// The AI's bad takes (api/bad-takes). Read by itself when Bad takes was ticked when uploading; otherwise
	// only when the creator presses Find bad takes (it costs us, so not for nothing).
	const [badTakes, setBadTakes] = useState<{ status: "checking" | "done" | "failed"; takes: BadTake[] }>({ status: "checking", takes: [] });
	const [findTakes, setFindTakes] = useState(false);
	const [desktopNotify, setDesktopNotify] = useState(false);
	// What Make video makes, picked behind its gear. Not remembered: every visit starts with a video.
	const [makeKind, setMakeKind] = useState<MakeKind>("video");
	// Make video's Settings (bitrate, frames per second, sample rate): kept in this browser for the next video.
	const [exportSettings, setExportSettings] = useState<ExportSettings>(() => {
		try {
			return typeof window === "undefined" ? {} : readExport(JSON.parse(localStorage.getItem(EXPORT_KEY) ?? "{}"));
		} catch {
			return {};
		}
	});
	const changeExport = (settings: ExportSettings) => {
		setExportSettings(settings);
		try {
			localStorage.setItem(EXPORT_KEY, JSON.stringify(settings));
		} catch {}
	};
	// Download both: the video was asked for and its MP3 comes next (`sound`), then History opens with both.
	const both = useRef<"video" | "sound" | null>(null);
	const makeRef = useRef<(part?: RenderPart, again?: boolean, sound?: boolean) => Promise<void>>(async () => {});
	const [showHistory, setShowHistory] = useState(false);
	const closeHistory = useCallback(() => setShowHistory(false), []);
	// Places in the header that ScriptView fills with its own buttons (My files, Brand kit, Original).
	const [panelSlot, setPanelSlot] = useState<HTMLElement | null>(null);
	const [notifyBlocked, setNotifyBlocked] = useState(false);
	// Browsers only allow sound after a click, so the Make video click creates this.
	const audioRef = useRef<AudioContext | null>(null);
	// The latest save; Make video waits for it so the render never uses old edits.
	const savingRef = useRef<Promise<boolean>>(Promise.resolve(true));
	const styleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

	useEffect(() => {
		const granted = "Notification" in window && Notification.permission === "granted";
		setDesktopNotify(granted && readNotifyPref());
	}, []);

	// Loads once per signed-in account, not per user object: Supabase hands out a new one each time the tab is shown again,
	// and loading again then put the last video's Download back over a Make video just pressed (coach 15 Nov).
	const userId = user?.id;
	useEffect(() => {
		const saved = new URLSearchParams(window.location.search).get("key");
		if (!userId) return;
		if (!saved) return void window.location.replace("/projects");
		void (async () => {
			const res = await fetch(`/api/analyze?key=${encodeURIComponent(saved)}`);
			const data = (await res.json()) as Analysis & { status?: string };
			if (!res.ok) return setLoadError("This project was not found. Videos are deleted after 14 days during the beta.");
			// No script yet: back to the upload page to find the silences first.
			if (data.status !== "done") return void window.location.replace(`/upload?key=${encodeURIComponent(saved)}`);
			setKey(saved);
			aiSeen.current = data.aiStamp ?? null;
			setAnalysis(data);
			setSubtitle(readStyle(data.style));
			// A video without its own look yet starts with the Brand Kit, then what was asked for when uploading
			// (saved, so Make video uses it too).
			if (!data.style) {
				const brand = (await (await fetch("/api/brand")).json().catch(() => ({}))) as { style?: SubtitleStyle | null; kits?: { id: string; style: SubtitleStyle }[] };
				// The Logo picked when uploading, else the starred one (coach 2 Dec: a Logo is the logo and nothing else, so the
				// video starts with the usual look and that logo).
				const kitStyle = brand.kits?.find((k) => k.id === data.options?.kit)?.style ?? brand.style ?? null;
				let style: SubtitleStyle | null = kitStyle ? withLogo(readStyle(null), kitStyle) : null;
				// The Template picked when uploading (api/templates), put on whole once the cuts are known. What was asked for
				// below (no zoom, no subtitles, no audio optimization) still wins over it.
				let started: { banners: Banner[]; frames: FrameMe[]; layouts: VideoLayout[]; graphics: Graphic[] } | null = null;
				if (data.options?.template) {
					const got = (await (await fetch(`/api/templates?id=${encodeURIComponent(data.options.template)}`)).json().catch(() => null)) as { template?: { name: string; seconds: number; look: TemplateLook }; left?: LeftOut } | null;
					if (got?.template && got.left) {
						const length = totalFrames(keepSegments(data.duration, allCuts(data))) / FPS;
						const thai = data.words.some((w) => /[\u0E00-\u0E7F]/.test(w.text));
						const empty: TemplateLook = { style: style ?? readStyle(null), banners: [], frames: [], layouts: [], graphics: [] };
						const put = putTemplateOn(empty, got.template.look, ALL_PARTS, got.template.seconds, length, thai);
						style = put.look.style;
						// What an AI connected to Komoray put on before this first open stays, the template's after it (agent review
						// 3 Dec: the template's lists replaced them).
						started = { banners: [...(data.banners ?? []), ...put.look.banners], frames: put.look.frames, layouts: put.look.layouts, graphics: [...(data.graphics ?? []), ...put.look.graphics] };
						setTemplateUsed({ note: `Template "${got.template.name}" is on this video. ${leftOutText(got.left, put.dropped)}`.trim(), before: { ...empty, banners: data.banners ?? [], graphics: data.graphics ?? [] }, cutout: undefined });
					}
				}
				const asked = data.options;
				if (asked && (!asked.zoom || !asked.subtitles || asked.audio === false)) {
					style = {
						...(style ?? readStyle(null)),
						...(!asked.zoom && { zoom: "off" as const }),
						...(!asked.subtitles && { subtitles: false }),
						...(asked.audio === false && { audio: false }),
					};
				}
				if (style) {
					setSubtitle(style);
					if (started) setAnalysis((a) => (a ? { ...a, ...started } : a));
					void fetch("/api/edit", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: saved, aiSeen: aiSeen.current, style, ...started }) });
				}
			}
			if (!data.dictionaryApplied) {
				const dict = (await (await fetch("/api/dictionary")).json().catch(() => ({}))) as { words?: (WordFix & { use?: string })[] };
				// Only pairs that can't be right as heard are put on every match; real words either way (สวน → ส่วน) go to the
				// spelling AI, which reads the sentence (api/spelling); the rest stay in the video they came from (lib/word-rules.ts).
				setDictionary((dict.words ?? []).filter((w) => (w.use ?? "always") === "always").map(({ heard, fixed }) => ({ heard, fixed })));
			}
			const run = renderRun.current;
			const rendered = (await (await fetch(`/api/render?key=${encodeURIComponent(saved)}`)).json()) as RenderState;
			// Make video pressed while this was on its way: the answer is about the video it is replacing.
			if (run === renderRun.current && rendered.status !== "none") setRender(rendered);
		})();
	}, [userId]);

	useEffect(() => {
		if (!userId) return;
		void fetch("/api/access")
			.then((r) => (r.ok ? (r.json() as Promise<{ perks?: { translate?: boolean; watermark?: boolean } }>) : null))
			.then((a) => {
				if (!a) return;
				setTranslatePlan({ on: a.perks?.translate === true });
				setWatermarked(a.perks?.watermark === true);
			})
			.catch(() => {});
	}, [userId]);

	// The name given in My projects (Rename, projects.filename). The key keeps the file's first name, so the title showed
	// the old one (coach, 27 Nov). Not found (someone else's video, as the admin): the key's name.
	const [named, setNamed] = useState<{ key: string; name: string } | null>(null);
	useEffect(() => {
		if (!userId || !key) return;
		void supabaseBrowser()
			.from("projects")
			.select("filename")
			.eq("video_key", key)
			.maybeSingle<{ filename: string }>()
			.then(({ data }) => data?.filename && setNamed({ key, name: data.filename }));
	}, [userId, key]);

	// The preview copy (or where the face is) is still being worked out: play the original / frame the
	// middle until it is ready, then switch.
	const proxyPending = analysis?.proxy === "processing" || Boolean(analysis?.facesPending) || Boolean(analysis?.cleanPending);
	useEffect(() => {
		if (!key || !proxyPending) return;
		const timer = setInterval(async () => {
			const res = await fetch(`/api/analyze?key=${encodeURIComponent(key)}`);
			const data = (await res.json().catch(() => ({}))) as Partial<Analysis>;
			if (!res.ok || data.proxy === "processing" || !data.videoUrl) return;
			setAnalysis((a) => {
				if (!a) return a;
				// Links already in use stay: new ones (new signatures) would restart the player.
				const media = a.proxy === "done" ? {} : { videoUrl: data.videoUrl!, studio: data.studio, proxy: data.proxy };
				// The optimized sound, once made, joins the links in use (the player takes it without starting again).
				const clean = a.proxy === "done" && a.studio && !a.studio.cleanAudioUrl && data.studio?.cleanAudioUrl ? { studio: { ...a.studio, cleanAudioUrl: data.studio.cleanAudioUrl } } : {};
				// The same faces again keep the object in use: a new one each time made the player redraw every poll.
				const faces = JSON.stringify(data.faces ?? null) === JSON.stringify(a.faces ?? null) ? a.faces : (data.faces ?? null);
				return { ...a, ...media, ...clean, faces, facesPending: data.facesPending, cleanPending: data.cleanPending };
			});
		}, PROXY_POLL_MS);
		return () => clearInterval(timer);
	}, [key, proxyPending]);

	// While Modal is working, ask the server every few seconds whether the video is ready.
	useEffect(() => {
		if (!key || render.status !== "processing") return;
		const timer = setInterval(async () => {
			if (!renderAccepted.current) return;
			const run = renderRun.current;
			const res = await fetch(`/api/render?key=${encodeURIComponent(key)}`);
			const data = (await res.json()) as RenderState;
			if (run !== renderRun.current || stoppingRef.current) return;
			if (data.status === "processing" && data.percent !== undefined) setRender((s) => (s.status === "processing" ? { ...s, percent: Math.max(s.percent ?? 0, data.percent ?? 0) } : s));
			if (data.status === "done" || data.status === "failed") {
				setRender(data);
				if (data.status === "done" && both.current === "video" && !data.sound && !data.part) {
					// Download both: the MP3 now; the window waits for it (History opens with both).
					both.current = "sound";
					void makeRef.current(undefined, false, true);
					return;
				}
				if (data.status === "done" && both.current === "sound" && data.sound) setShowHistory(true);
				else if (data.status === "done") setShowReady(true);
				both.current = null;
				announce(data, audioRef.current, desktopNotify);
			}
		}, POLL_MS);
		return () => clearInterval(timer);
	}, [key, render.status, desktopNotify]);

	// The newest makeVideo for the poll above (Download both starts the MP3 from there).
	useEffect(() => {
		makeRef.current = makeVideo;
	});

	// Did an AI change this video meanwhile? Asked when the person comes back to this tab, and every few seconds while it
	// shows (the AI's chat often sits beside it, so the tab never loses sight). Changed: the page loads again by itself
	// (coach 4 Dec: "when the AI is done, Komoray refreshes the page once"), unless something of the person's would be
	// lost (mayReload): then the notice asks. One reload a minute at most, so a fault can never make it loop.
	useEffect(() => {
		if (!key) return;
		let left = Date.now(); // when the person last went to another window
		let noticed = false; // a change was seen: nothing more to learn until the page loads again
		const check = () => {
			if (document.hidden || noticed) return;
			void fetch(`/api/edit?key=${encodeURIComponent(key)}`)
				.then((r) => (r.ok ? (r.json() as Promise<{ aiStamp?: string | null }>) : null))
				.then((d) => {
					if (!d || (d.aiStamp ?? null) === aiSeen.current) return;
					const last = Number(sessionStorage.getItem(AI_RELOAD.storage) ?? 0);
					if (mayReload.current() && Date.now() - last > AI_RELOAD.gap) {
						sessionStorage.setItem(AI_RELOAD.storage, String(Date.now()));
						window.location.reload();
					} else {
						noticed = true;
						setAiChanged(true);
					}
				})
				.catch(() => {});
		};
		// Only while the person is elsewhere (the AI's chat in another window) with this tab still showing: working here,
		// coming back (focus) is enough, so a page in use asks nothing every few seconds.
		const timer = setInterval(() => {
			if (!document.hasFocus() && Date.now() - left < AI_RELOAD.away) check();
		}, AI_RELOAD.every);
		const leave = () => (left = Date.now());
		document.addEventListener("visibilitychange", check);
		window.addEventListener("focus", check);
		window.addEventListener("blur", leave);
		return () => {
			clearInterval(timer);
			document.removeEventListener("visibilitychange", check);
			window.removeEventListener("focus", check);
			window.removeEventListener("blur", leave);
		};
	}, [key]);

	// Put the normal tab title back when the user returns to this tab.
	useEffect(() => {
		const restore = () => {
			if (!document.hidden) document.title = PAGE_TITLE;
		};
		document.addEventListener("visibilitychange", restore);
		return () => document.removeEventListener("visibilitychange", restore);
	}, []);

	// Save edits in the background, one after another so they land in order.
	const save = useCallback(
		(patch: {
			deleted?: number[];
			fixes?: Fix[];
			dictionaryApplied?: boolean;
			spellingApplied?: boolean;
			takesApplied?: boolean;
			badTakesApplied?: boolean;
			cutoutApplied?: boolean;
			style?: SubtitleStyle;
			banners?: Banner[];
			graphics?: Graphic[];
			manual?: Cut[];
			keep?: Cut[];
			noZoom?: Cut[];
			zoomParts?: ZoomPart[];
			zoomMomentsApplied?: boolean;
			cutout?: CutoutLayers;
			frames?: FrameMe[];
			layouts?: VideoLayout[];
		}) => {
			if (!key) return;
			setSaveError("");
			const previous = savingRef.current;
			savesOpen.current += 1;
			savingRef.current = (async () => {
				await previous;
				try {
					// The server sometimes hiccups (an error page instead of an answer): try a second time.
					for (let attempt = 1; ; attempt++) {
						try {
							const res = await fetch("/api/edit", {
								method: "PUT",
								headers: { "Content-Type": "application/json" },
								body: JSON.stringify({ key, aiSeen: aiSeen.current, ...patch }),
							});
							const data = (await res.json().catch(() => ({}))) as { error?: string; aiChanged?: boolean };
							// Not tried again: it would be refused again until the video is loaded again.
							if (res.status === 409 && data.aiChanged) {
								setAiChanged(true);
								aiRefused.current = true;
								return false;
							}
							if (!res.ok) throw new Error(data.error ?? `server error ${res.status}`);
							return true;
						} catch (err) {
							if (attempt >= SAVE_TRIES) throw err;
							await new Promise((r) => setTimeout(r, 1000 * attempt));
						}
					}
				} catch (err) {
					const error = err instanceof Error ? err.message : "Could not save";
					setSaveError(`Your last change was not saved (${error}). Please try again.`);
					reportError("save edit", error, { key });
					return false;
				} finally {
					savesOpen.current -= 1;
				}
			})();
		},
		[key],
	);

	// Undo / Redo for script and timeline edits (deleted and fixed words, hand cuts, zoom parts) and for
	// banners and Cutout layers: what they were before each change. Without banners in it, Undo after moving
	// a banner skipped back to the last fixed word and brought a wrong subtitle back (coach, 11 Nov).
	type Snapshot = { deleted: number[]; fixes: Fix[]; manual: Cut[]; keep: Cut[]; noZoom: Cut[]; zoomParts: ZoomPart[]; banners: Banner[]; graphics: Graphic[]; cutout: CutoutLayers; frames: FrameMe[]; layouts: VideoLayout[] };
	const analysisRef = useRef(analysis);
	useEffect(() => {
		analysisRef.current = analysis;
	});
	const cutout = useCutout(key, analysis?.duration ?? 0);
	// Cut person, ticked when uploading (coach, 27 Nov): started once, Fast, on this computer, as soon as it can be: the
	// preview copy is there, Cutout is on for them and this computer can run it (one that can't leaves it for one that
	// can). Marked as it starts, so Stop or a reload is the last word.
	const autoCut = useRef("");
	const startCut = cutout.start;
	const cutNow = Boolean(analysis?.options?.cutout && !analysis.cutoutApplied && cutout.on && cutout.support.fast && cutout.status === "none" && !cutout.local);
	const cutVideo = analysis?.studio?.videoUrl;
	useEffect(() => {
		if (!key || !cutNow || !cutVideo || autoCut.current === key) return;
		const timer = setTimeout(() => {
			const a = analysisRef.current;
			if (!a) return;
			autoCut.current = key;
			setAnalysis((now) => (now ? { ...now, cutoutApplied: true } : now));
			save({ cutoutApplied: true });
			startCut(keptWindows(keepSegments(a.duration, allCuts(a))), "fast", cutVideo);
		}, 0);
		return () => clearTimeout(timer);
	}, [key, cutNow, cutVideo, save, startCut]);
	const cutoutTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
	const bannersTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
	const graphicsTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
	const framesTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
	const layoutsTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
	const refreshCutoutRef = useRef(cutout.refresh);
	useEffect(() => {
		refreshCutoutRef.current = cutout.refresh;
	});
	// Loading again by itself is safe only with nothing of the person's in the air: a change waiting for its delay, a save
	// on its way or refused, an error shown, a video being made or stopped, a Cutout being made on this computer (lost on a
	// reload), lines being translated, an upload or an open word-fix box (pageHeld). Each timer is set back to null when it
	// fires, else one change would keep the page from ever loading again by itself (agent review 4 Dec).
	useEffect(() => {
		mayReload.current = () =>
			savesOpen.current === 0 &&
			!aiRefused.current &&
			![styleTimer, bannersTimer, graphicsTimer, cutoutTimer, framesTimer, layoutsTimer].some((t) => t.current) &&
			!saveError &&
			render.status !== "processing" &&
			!stopping &&
			!cutout.local &&
			!translating &&
			!pageHeld();
	});
	const history = useRef<{ past: Snapshot[]; future: Snapshot[] }>({ past: [], future: [] });
	const [historySize, setHistorySize] = useState({ past: 0, future: 0 });
	const snapshot = (): Snapshot => {
		const a = analysisRef.current;
		return { deleted: a?.deleted ?? [], fixes: a?.fixes ?? [], manual: a?.manual ?? [], keep: a?.keep ?? [], noZoom: a?.noZoom ?? [], zoomParts: a?.zoomParts ?? [], banners: a?.banners ?? [], graphics: a?.graphics ?? [], cutout: a?.cutout ?? NO_LAYERS, frames: a?.frames ?? [], layouts: a?.layouts ?? [] };
	};
	// Banners and Cutout layers change on every key typed and every step of a drag: changes from the same
	// place less than BURST_MS apart are one step to undo.
	const burst = useRef({ from: "", at: 0 });
	const remember = useCallback((from = "") => {
		const now = Date.now();
		const last = burst.current;
		burst.current = { from, at: now };
		if (from && last.from === from && now - last.at < BURST_MS) return;
		const h = history.current;
		h.past = [...h.past.slice(-(UNDO_STEPS - 1)), snapshot()];
		h.future = [];
		setHistorySize({ past: h.past.length, future: 0 });
	}, []);
	const restore = useCallback(
		(from: "past" | "future") => {
			const h = history.current;
			const snap = h[from].pop();
			if (!snap) return;
			h[from === "past" ? "future" : "past"].push(snapshot());
			setHistorySize({ past: h.past.length, future: h.future.length });
			burst.current = { from: "", at: 0 };
			// A banner or layer change still waiting to be saved would put back what was just undone.
			if (bannersTimer.current) clearTimeout(bannersTimer.current);
			if (graphicsTimer.current) clearTimeout(graphicsTimer.current);
			if (cutoutTimer.current) clearTimeout(cutoutTimer.current);
			if (framesTimer.current) clearTimeout(framesTimer.current);
			if (layoutsTimer.current) clearTimeout(layoutsTimer.current);
			setAnalysis((a) => (a ? { ...a, ...snap } : a));
			save(snap);
			void savingRef.current?.then(() => refreshCutoutRef.current());
		},
		[save],
	);

	// Ctrl+Z / Ctrl+Shift+Z (or Ctrl+Y), ⌘ on a Mac. Not while typing in a box: that has its own undo.
	useEffect(() => {
		const onKey = (e: KeyboardEvent) => {
			if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
			const target = e.target as HTMLElement | null;
			if (target?.closest("input, textarea, select, [contenteditable='true']")) return;
			const k = e.key.toLowerCase();
			if (k === "z" && !e.shiftKey) restore("past");
			else if ((k === "z" && e.shiftKey) || k === "y") restore("future");
			else return;
			e.preventDefault();
		};
		document.addEventListener("keydown", onKey);
		return () => document.removeEventListener("keydown", onKey);
	}, [restore]);

	// Words put back in the script also come back where they were cut by hand on the timeline, and
	// words deleted again are cut again even where an edge was dragged to keep them.
	const changeDeleted = useCallback(
		(deleted: number[]) => {
			const a = analysisRef.current;
			if (!a) return;
			remember();
			const now = new Set(deleted);
			const before = new Set(a.deleted ?? []);
			const back = [...before].filter((i) => !now.has(i));
			const gone = deleted.filter((i) => !before.has(i));
			const manual = a.manual?.length && back.length ? subtractSpans(a.manual, back.map((i) => wordRoom(a.words, i))) : a.manual;
			const keep =
				a.keep?.length && gone.length
					? subtractSpans(a.keep, gone.map((i) => ({ start: a.words[i - 1]?.end ?? 0, end: a.words[i + 1]?.start ?? a.duration })))
					: a.keep;
			setAnalysis((b) => (b ? { ...b, deleted, manual, keep } : b));
			save({ deleted, ...(manual !== a.manual && { manual }), ...(keep !== a.keep && { keep }) });
		},
		[save, remember],
	);

	// A cut or keep made on the timeline: deleted words and hand cuts change together.
	const changeTimeline = useCallback(
		(change: { deleted: number[] } & Required<HandEdits>) => {
			remember();
			setAnalysis((a) => (a ? { ...a, ...change } : a));
			save(change);
		},
		[save, remember],
	);

	// Zoom turned off, or given its own kind, for parts of the video (both change together).
	const changeZoom = useCallback(
		(change: { noZoom: Cut[]; zoomParts: ZoomPart[] }) => {
			remember();
			setAnalysis((a) => (a ? { ...a, ...change } : a));
			save(change);
		},
		[save, remember],
	);

	const changeFixes = useCallback(
		(fixes: Fix[]) => {
			remember();
			setAnalysis((a) => (a ? { ...a, fixes } : a));
			save({ fixes });
		},
		[save, remember],
	);

	const dictionaryApplied = useCallback(
		(count: number, before: Fix[]) => {
			setDictionary(null);
			setAnalysis((a) => (a ? { ...a, dictionaryApplied: true } : a));
			save({ dictionaryApplied: true });
			if (count) setDictionaryFixed({ count, before });
		},
		[save],
	);

	// Ask the AI for spelling fixes, one part at a time (saved, so only paid for once). Put on when the whole script
	// is read and the personal dictionary has run, where nothing is fixed already: it never undoes a hand fix.
	const wantSpelling = Boolean(analysis?.words?.length && analysis.spellingWanted && !analysis.spellingApplied);
	useEffect(() => {
		if (!key || !wantSpelling) return;
		let stopped = false;
		void (async () => {
			for (;;) {
				const res = await fetch("/api/spelling", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key }) }).catch(() => null);
				if (stopped) return;
				const data = res?.ok ? ((await res.json()) as { fixes: Fix[]; remaining: number; busy?: boolean }) : null;
				if (stopped) return;
				if (!data) return setSpelling({ status: "failed", fixes: [] });
				if (!data.remaining) return setSpelling({ status: "done", fixes: data.fixes });
				// Another tab is reading this part: wait for it instead of paying again.
				if (data.busy) await new Promise((resolve) => setTimeout(resolve, 3000));
			}
		})();
		return () => {
			stopped = true;
		};
	}, [key, wantSpelling, spellingTry]);
	const dictionaryDone = Boolean(analysis?.dictionaryApplied);
	useEffect(() => {
		if (spelling?.status !== "done" || !dictionaryDone) return;
		const a = analysisRef.current;
		if (!a || a.spellingApplied) return;
		const before = a.fixes ?? [];
		const added = spelling.fixes.filter((f) => f.to < a.words.length && !before.some((b) => b.from <= f.to && f.from <= b.to));
		if (added.length) {
			changeFixes([...before, ...added].sort((x, y) => x.from - y.from));
			setSpellingFixed(added);
		}
		setAnalysis((b) => (b ? { ...b, spellingApplied: true } : b));
		// Marked done only once its fixes are saved: if they weren't, the next visit puts them on again (Codex review 11 Nov).
		void savingRef.current.then((saved) => saved && save({ spellingApplied: true }));
		setSpelling(null);
	}, [spelling, dictionaryDone, changeFixes, save]);

	const takesApplied = useCallback(
		(count: number, withoutTakes: number[]) => {
			setAnalysis((a) => (a ? { ...a, takesApplied: true } : a));
			save({ takesApplied: true });
			if (count) setTakesFound({ count, withoutTakes });
		},
		[save],
	);

	// Ask the AI for bad takes once the script is here, one part at a time. It is saved, so it is only paid for once.
	const hasScript = Boolean(analysis?.words?.length);
	// Only if ticked when uploading: videos from before the upload window wait for Find bad takes too.
	const readTakes = analysis?.options?.badTakes === true || findTakes;
	const takeWords = (take: BadTake) => Array.from({ length: take.to - take.from + 1 }, (_, k) => take.from + k);
	// Ticked when uploading: cut them once, when the AI has read the whole script. Never again by itself,
	// so bringing them back sticks.
	const cutFirstTime = useCallback(
		(takes: BadTake[]) => {
			const a = analysisRef.current;
			if (a?.options?.badTakes !== true || a.badTakesApplied) return;
			const words = takes.flatMap((t) => Array.from({ length: t.to - t.from + 1 }, (_, k) => t.from + k));
			if (words.length) changeDeleted([...new Set([...(a.deleted ?? []), ...words])].sort((x, y) => x - y));
			setAnalysis((b) => (b ? { ...b, badTakesApplied: true } : b));
			save({ badTakesApplied: true });
		},
		[changeDeleted, save],
	);
	useEffect(() => {
		if (!key || !hasScript || !readTakes) return;
		let stopped = false;
		void (async () => {
			for (;;) {
				const res = await fetch("/api/bad-takes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key }) }).catch(() => null);
				if (stopped) return;
				const data = res?.ok ? ((await res.json()) as { takes: BadTake[]; remaining: number; busy?: boolean }) : null;
				if (stopped) return;
				if (!data) return setBadTakes((b) => ({ ...b, status: "failed" }));
				setBadTakes({ status: data.remaining ? "checking" : "done", takes: data.takes });
				if (!data.remaining) return cutFirstTime(data.takes);
				// Another tab is reading this part: wait for it instead of paying again.
				if (data.busy) await new Promise((resolve) => setTimeout(resolve, 3000));
			}
		})();
		return () => {
			stopped = true;
		};
	}, [key, hasScript, readTakes, cutFirstTime]);
	const badWords = badTakes.takes.flatMap(takeWords);
	// One button for all of them: cut every bad take, or bring every one back. Other cuts stay as they are.
	const badTakesCut = badWords.length > 0 && badWords.every((i) => (analysis?.deleted ?? []).includes(i));
	const toggleBadTakes = (cut: boolean) => {
		const words = new Set(badWords);
		const rest = (analysisRef.current?.deleted ?? []).filter((i) => !words.has(i));
		changeDeleted(cut ? [...rest, ...words].sort((a, b) => a - b) : rest);
	};

	// Every fix made in the script goes into the personal dictionary (in the background).
	const learn = useCallback(
		(heard: string, fixed: string | null) => {
			void fetch("/api/dictionary", {
				method: fixed ? "POST" : "DELETE",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ heard, fixed, language: analysisRef.current?.language }),
			})
				.then(async (res) => {
					if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error ?? `HTTP ${res.status}`);
				})
				.catch((err: Error) => reportError("dictionary", err.message, { key }));
		},
		[key],
	);

	const changeSubtitle = useCallback(
		(style: SubtitleStyle) => {
			setSubtitle(style);
			if (styleTimer.current) clearTimeout(styleTimer.current);
			styleTimer.current = setTimeout(() => {
				styleTimer.current = null;
				save({ style });
			}, STYLE_SAVE_DELAY_MS);
		},
		[save],
	);

	// A whole look put on the video at once (a template, or taking one back off): the subtitle style, banners, Frame Me
	// and Layout, saved in one go. Changes still waiting to be saved would put the old ones back, so they are dropped.
	// cutout: Cutout as it was, to put back with the look (a Make room Cutout item goes with the Topics list it belongs to).
	const [templateUsed, setTemplateUsed] = useState<{ note: string; before: TemplateLook; cutout: CutoutLayers | undefined } | null>(null);
	const putLook = useCallback(
		({ style, banners, frames, layouts, graphics }: TemplateLook, cutout?: CutoutLayers) => {
			remember();
			for (const timer of [styleTimer, bannersTimer, framesTimer, layoutsTimer, graphicsTimer, cutoutTimer]) if (timer.current) clearTimeout(timer.current);
			setSubtitle(style);
			setAnalysis((a) => (a ? { ...a, banners, frames, layouts, graphics, ...(cutout && { cutout }) } : a));
			save({ style, banners, frames, layouts, graphics, ...(cutout && { cutout }) });
		},
		[save, remember],
	);
	// from: how long the video the template came from runs, so what sat at its end goes to this one's end (putTemplateOn).
	// parts: which kinds come (coach 2 Dec); the others, and the script, cuts, Cutout, zoom and logo, stay as they are.
	function applyTemplate(name: string, look: TemplateLook, from: number, left: LeftOut, parts: TemplateParts) {
		if (!analysis) return;
		const length = totalFrames(keepSegments(analysis.duration, allCuts(analysis))) / FPS;
		const thai = analysis.words.some((w) => /[\u0E00-\u0E7F]/.test(w.text));
		const mine: TemplateLook = { style: subtitle, banners: analysis.banners ?? [], frames: analysis.frames ?? [], layouts: analysis.layouts ?? [], graphics: analysis.graphics ?? [] };
		const { look: next, dropped } = putTemplateOn(mine, look, parts, from, length, thai);
		// A Cutout Make room item whose Topics list went goes too (roomFrames).
		const texts = analysis.cutout ? roomFrames(analysis.cutout.texts, next.graphics) : null;
		putLook(next, texts && analysis.cutout ? { ...analysis.cutout, texts } : undefined);
		setTemplateUsed({ note: `Template "${name}" is on this video. ${leftOutText(left, dropped)}`.trim(), before: mine, cutout: analysis.cutout });
	}

	// Cutout layers: typed into and dragged like banners, so saved a moment after the last change. Then the
	// links to their pictures and clips are fetched again (a new one is shown from this computer meanwhile).
	const refreshCutout = cutout.refresh;
	const changeCutout = useCallback(
		(layers: CutoutLayers) => {
			remember("cutout");
			setAnalysis((a) => (a ? { ...a, cutout: layers } : a));
			if (cutoutTimer.current) clearTimeout(cutoutTimer.current);
			cutoutTimer.current = setTimeout(() => {
				cutoutTimer.current = null;
				save({ cutout: layers });
				void savingRef.current?.then(() => refreshCutout());
			}, STYLE_SAVE_DELAY_MS);
		},
		[save, refreshCutout, remember],
	);

	// Banners are typed into, so they are saved a moment after the last change too.
	const changeBanners = useCallback(
		(banners: Banner[]) => {
			remember("banners");
			setAnalysis((a) => (a ? { ...a, banners } : a));
			if (bannersTimer.current) clearTimeout(bannersTimer.current);
			bannersTimer.current = setTimeout(() => {
				bannersTimer.current = null;
				save({ banners });
			}, STYLE_SAVE_DELAY_MS);
		},
		[save, remember],
	);

	// Arrows: dragged and slid like banners, so saved a moment after the last change too.
	const changeGraphics = useCallback(
		(graphics: Graphic[]) => {
			remember("graphics");
			// A Topics list's Make room (a Frame Me item or a Cutout one) keeps to the list's strip, and goes with it (roomFrames).
			let frames: FrameMe[] | null = null;
			let cutout: CutoutLayers | null = null;
			setAnalysis((a) => {
				if (!a) return a;
				frames = roomFrames(a.frames ?? [], graphics);
				const texts = a.cutout ? roomFrames(a.cutout.texts, graphics) : null;
				cutout = texts && a.cutout ? { ...a.cutout, texts } : null;
				return { ...a, graphics, ...(frames && { frames }), ...(cutout && { cutout }) };
			});
			if (graphicsTimer.current) clearTimeout(graphicsTimer.current);
			graphicsTimer.current = setTimeout(() => {
				graphicsTimer.current = null;
				save({ graphics, ...(frames && { frames }), ...(cutout && { cutout }) });
			}, STYLE_SAVE_DELAY_MS);
		},
		[save, remember],
	);

	// Frame Me: dragged and slid like banners, so saved a moment after the last change too.
	const changeFrames = useCallback(
		(frames: FrameMe[]) => {
			remember("frames");
			setAnalysis((a) => (a ? { ...a, frames } : a));
			if (framesTimer.current) clearTimeout(framesTimer.current);
			framesTimer.current = setTimeout(() => {
				framesTimer.current = null;
				save({ frames });
			}, STYLE_SAVE_DELAY_MS);
		},
		[save, remember],
	);

	// Layout: dragged and slid like Frame Me, so saved a moment after the last change too.
	const changeLayouts = useCallback(
		(layouts: VideoLayout[]) => {
			remember("layouts");
			setAnalysis((a) => (a ? { ...a, layouts } : a));
			if (layoutsTimer.current) clearTimeout(layoutsTimer.current);
			layoutsTimer.current = setTimeout(() => {
				layoutsTimer.current = null;
				save({ layouts });
			}, STYLE_SAVE_DELAY_MS);
		},
		[save, remember],
	);

	// Key moments (api/zoom-moments): the AI picks where to zoom and how, instead of zooming every take
	// (coach, 6 Nov). Put in by itself once if Auto zoom was ticked when uploading, or with Find key moments.
	// They replace the zoom parts, and the rest of the video stops zooming. Saved, so only paid for once.
	const [moments, setMoments] = useState<"idle" | "finding" | "failed">("idle");
	const subtitleRef = useRef(subtitle);
	useEffect(() => {
		subtitleRef.current = subtitle;
	});
	const findMoments = useCallback(async () => {
		if (!key) return;
		setMoments("finding");
		for (;;) {
			const res = await fetch("/api/zoom-moments", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key }) }).catch(() => null);
			const data = res?.ok ? ((await res.json()) as { parts: ZoomPart[]; remaining: number }) : null;
			if (!data) return setMoments("failed");
			if (data.remaining) continue;
			const a = analysisRef.current;
			changeZoom({ noZoom: a?.noZoom ?? [], zoomParts: data.parts });
			changeSubtitle({ ...subtitleRef.current, zoom: "off" });
			save({ zoomMomentsApplied: true });
			setAnalysis((b) => (b ? { ...b, zoomMomentsApplied: true } : b));
			return setMoments("idle");
		}
	}, [key, changeZoom, changeSubtitle, save]);
	const autoMoments = useRef(false);
	useEffect(() => {
		const a = analysisRef.current;
		if (!key || !hasScript || autoMoments.current || a?.options?.zoom !== true || a.zoomMomentsApplied || a.zoomParts?.length) return;
		autoMoments.current = true;
		void findMoments();
	}, [key, hasScript, findMoments]);

	// Tighter or looser: the server finds the silences again in the words it has (a second or so).
	const [paceBusy, setPaceBusy] = useState(false);
	async function changePace(pace: Pace) {
		if (!key) return;
		setPaceBusy(true);
		setSaveError("");
		try {
			await savingRef.current;
			const res = await fetch("/api/edit", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key, pace }) });
			const data = (await res.json()) as { cuts?: Cut[]; error?: string };
			if (!res.ok || !data.cuts) throw new Error(data.error ?? "Could not change the pace");
			setAnalysis((a) => (a ? { ...a, pace, cuts: data.cuts! } : a));
		} catch (err) {
			const error = err instanceof Error ? err.message : "Could not change the pace";
			setSaveError(`${error}. Please try again.`);
			reportError("pace", error, { key });
		} finally {
			setPaceBusy(false);
		}
	}

	async function toggleDesktopNotify(on: boolean) {
		setNotifyBlocked(false);
		if (on && "Notification" in window) {
			const permission = Notification.permission === "default" ? await Notification.requestPermission() : Notification.permission;
			if (permission !== "granted") {
				setNotifyBlocked(true);
				on = false;
			}
		}
		setDesktopNotify(on);
		saveNotifyPref(on);
	}

	// part: only this stretch of the final video, seconds (Make this part on the timeline, coach 14 Nov).
	// again: Make it again anyway, after a press that changed nothing (it counts toward the limit, render-limit.ts).
	// sound: the sound only (MP3). A part is always a video.
	async function makeVideo(part?: RenderPart, again = false, sound = !part && makeKind === "sound") {
		setUnchanged(false);
		if (!key) return;
		if (!audioRef.current && "AudioContext" in window) audioRef.current = new AudioContext();
		void audioRef.current?.resume();
		// Save everything as it is on screen once more, so the render uses it even if an earlier save
		// failed (and a style change still waiting for its delay goes out now).
		if (styleTimer.current) clearTimeout(styleTimer.current);
		if (bannersTimer.current) clearTimeout(bannersTimer.current);
		if (graphicsTimer.current) clearTimeout(graphicsTimer.current);
		if (cutoutTimer.current) clearTimeout(cutoutTimer.current);
		if (framesTimer.current) clearTimeout(framesTimer.current);
		if (layoutsTimer.current) clearTimeout(layoutsTimer.current);
		styleTimer.current = graphicsTimer.current = bannersTimer.current = cutoutTimer.current = framesTimer.current = layoutsTimer.current = null;
		save({
			deleted: analysis?.deleted ?? [],
			fixes: analysis?.fixes ?? [],
			style: subtitle,
			banners: analysis?.banners ?? [],
			...(analysis?.graphics && { graphics: analysis.graphics }),
			manual: analysis?.manual ?? [],
			keep: analysis?.keep ?? [],
			noZoom: analysis?.noZoom ?? [],
			zoomParts: analysis?.zoomParts ?? [],
			...(analysis?.cutout && { cutout: analysis.cutout }),
			...(analysis?.frames && { frames: analysis.frames }),
			...(analysis?.layouts && { layouts: analysis.layouts }),
		});
		renderRun.current += 1;
		renderAccepted.current = false;
		setRender({ status: "processing", ...(part && { part }), ...(sound && { sound }) });
		try {
			// Trying again can't help when an AI changed the video meanwhile (api/edit answers 409 until it is loaded again).
			if (!(await savingRef.current))
				throw new Error(aiRefused.current ? "Your AI changed this video since you opened it. Press Load again, then make your video" : "Your edits could not be saved. Please try again.");
			// The preview's subtitle lines, made again from what was just saved: the video draws these, none of its own.
			const lines = !sound && analysis && subtitle.subtitles ? linePlan(await previewLines(analysis)) : undefined;
			const res = await fetch("/api/render", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ key, ...(part && { part }), ...(sound && { sound }), ...(again && { again }), ...(lines && { lines }), ...(exportChanged(exportSettings) && { export: exportSettings }) }),
			});
			const data = (await res.json()) as { error?: string; unchanged?: boolean };
			if (data.unchanged && both.current === "video" && !sound) {
				// The video is as it was: straight on to its MP3.
				both.current = "sound";
				return void makeVideo(undefined, false, true);
			}
			if (data.unchanged && both.current === "sound") {
				both.current = null;
				setShowHistory(true);
			} else if (data.unchanged) setUnchanged(true);
			if (!res.ok) throw new Error(data.error ?? "Could not start the render");
			renderAccepted.current = true;
		} catch (err) {
			const error = err instanceof Error ? err.message : "Could not start the render";
			both.current = null;
			setRender({ status: "failed", error });
			reportError("make video", error, { key });
		}
	}

	// The subtitle lines as the preview shows them (ScriptView): measured in the real font, with the Splits and spots.
	async function previewLines(of: NonNullable<typeof analysis>) {
		// Thai typed in is cut into words, as in the video (lib/thai-cut.ts).
		const cut = fixesNeedThaiCut(of.fixes) ? await loadThaiCut() : undefined;
		const segments = keepSegments(of.duration, allCuts(of));
		// With the subtitle heights kept on banners, frames, layouts and Cutout layers (as ScriptView and api/render).
		const layers = cutout.on ? of.cutout : undefined;
		const placed = withItemSpots(subtitle, [...(of.banners ?? []), ...(of.frames ?? []), ...layoutSubItems(of.layouts), ...(layers?.texts ?? []), ...(layers?.inserts ?? [])], segments);
		return subtitleLines(fixedWords(of.words, of.fixes ?? [], cut, of.deleted), segments, subtitle.look, subtitle.size, subtitle.letterSpacing, placed.splits, placed.spots, await subtitleFit(subtitle));
	}

	// Stop (coach 15 Nov: Make video pressed by mistake). Closing the page never stopped Modal.
	async function stopVideo() {
		if (!key || render.status !== "processing") return;
		const { part, sound } = render;
		renderRun.current += 1; // a status answer on its way is about the job being stopped
		stoppingRef.current = true;
		setStopping(true);
		const res = await fetch(`/api/render?key=${encodeURIComponent(key)}${sound ? "&sound=1" : part ? "&part=1" : ""}`, { method: "DELETE" }).catch(() => null);
		stoppingRef.current = false;
		setStopping(false);
		const data = (await res?.json().catch(() => null)) as { status?: string; error?: string } | null;
		// Never quiet: a Stop that didn't reach us looked like it had worked.
		if (!res?.ok || !data?.status) {
			const error = data?.error ?? `server error ${res?.status ?? "(no answer)"}`;
			setSaveError(`It could not be stopped (${error}). Please press Stop again.`);
			reportError("stop video", error, { key });
			return;
		}
		if (data.status === "stopped") return setRender({ status: "failed", stopped: true, error: "Stopped. Your edits are all here: press Make video when you're ready.", ...(part && { part }), ...(sound && { sound }) });
		// It had just finished (or failed) as Stop was pressed: show what it is now.
		const now = (await (await fetch(`/api/render?key=${encodeURIComponent(key)}`)).json().catch(() => null)) as RenderState | null;
		if (now) setRender(now);
	}

	if (user === undefined) return <main className="min-h-screen" />;
	if (user === null) {
		return (
			<main className="font-sans mx-auto flex min-h-screen max-w-md flex-col justify-center gap-6 p-4">
				<SignInCard title="Sign in to edit your video" />
			</main>
		);
	}
	if (loadError) {
		return (
			<main className="font-sans mx-auto flex min-h-screen max-w-md flex-col justify-center gap-4 p-4">
				<p>{loadError}</p>
				<Link href="/projects" className="text-blue-600 underline">
					Back to My projects
				</Link>
			</main>
		);
	}
	if (!analysis || !key) return <main className="font-sans p-8 text-sm text-foreground/60">Loading your video…</main>;

	const deleted = analysis.deleted ?? [];
	const fixes = analysis.fixes ?? [];
	const silentSeconds = cutSeconds(analysis.cuts);
	const finalSeconds = analysis.duration - cutSeconds(allCuts(analysis));
	const filename = named?.key === key ? named.name : shownName(key);

	// After something in History is deleted: what is the newest one now?
	async function askRender() {
		const run = renderRun.current;
		const data = (await (await fetch(`/api/render?key=${encodeURIComponent(key!)}`)).json().catch(() => null)) as RenderState | null;
		if (data && run === renderRun.current) setRender(data);
	}

	// The subtitles of the final video as a file, same lines and timing as the preview.
	async function downloadSrt() {
		if (!analysis) return;
		saveSrt(toSrt(await previewLines(analysis)), "");
	}

	function saveSrt(srt: string, suffix: string) {
		const link = document.createElement("a");
		link.href = URL.createObjectURL(new Blob([srt], { type: "application/x-subrip;charset=utf-8" }));
		link.download = filename.replace(/\.(mp4|mov)$/i, "") + suffix + ".srt"; // a name typed in may have dots of its own ("Ver 2.5")
		link.click();
		URL.revokeObjectURL(link.href);
	}

	// Translated subtitles as a file. Each call does one batch (api/translate), so keep asking until none are left.
	async function translateSrt(language: string) {
		setSaveError("");
		setTranslating("Translating…");
		try {
			for (let tries = 0; tries < TRANSLATE_TRIES; ) {
				const res = await fetch("/api/translate", {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({ key, language }),
				});
				const data = (await res.json().catch(() => ({}))) as { total?: number; remaining?: number; srt?: string; error?: string; locked?: boolean };
				if (data.locked) {
					setSaveError(data.error ?? "Translating isn't on your plan."); // the plan or the minutes: trying again won't help
					return;
				}
				if (!res.ok) {
					if (++tries === TRANSLATE_TRIES) throw new Error(data.error ?? `Translation failed (${res.status})`);
					continue;
				}
				tries = 0;
				if (data.srt !== undefined) return saveSrt(data.srt, `.${language}`);
				setTranslating(`Translating… ${data.total! - data.remaining!} of ${data.total} lines`);
			}
		} catch (e) {
			const error = e instanceof Error ? e.message : String(e);
			setSaveError(`${error}. Lines already translated are kept, so please try again.`);
			reportError("translate", error, { key });
		} finally {
			setTranslating(null);
		}
	}

	// Every notice of the page, for the box in the top row (NoticeBox): the newest last.
	const notices: Notice[] = [];
	if (notifyBlocked)
		notices.push({ id: "notify-blocked", tone: "warn", text: "Your browser is blocking notifications. Click the icon left of the address bar → Notifications → Allow, then tick the box again." });
	if (saveError) notices.push({ id: `save-${saveError}`, tone: "error", text: saveError });
	if (aiChanged)
		notices.push({
			id: "ai-changed",
			tone: "warn",
			text: "Your AI changed this video. Load it again to see its changes.",
			body: (
				<div className="flex flex-col gap-1">
					<p className="font-medium">Your AI changed this video.</p>
					<p>Load it again to see what it added. Changes to banners and lists made here since then can&apos;t be saved over it.</p>
					<button onClick={() => window.location.reload()} className="mt-1.5 self-start rounded-lg border border-foreground/20 px-3 py-0.5 text-xs hover:bg-foreground/5">
						Load again
					</button>
				</div>
			),
		});
	if (analysis.words.length === 0) {
		// Nothing heard, usually the wrong language picked: no script, subtitles or key moments, so say why (coach 26 Nov).
		const heard = `No words were heard${analysis.language ? ` in ${LANGUAGES.find((l) => l.code === analysis.language)?.english ?? analysis.language}` : ""}, so there are no subtitles or key moments.`;
		notices.push({
			id: "no-words",
			tone: "warn",
			text: heard,
			body: (
				<div className="flex flex-col gap-1">
					<p className="font-medium">{heard}</p>
					<p>
						If the video is in another language,{" "}
						<Link href={`/upload?key=${encodeURIComponent(key)}&again=1`} className="underline">
							listen again
						</Link>{" "}
						and pick the language spoken in it. {NOT_A_TRANSLATION}
					</p>
				</div>
			),
		});
	}
	const undoButton = (onClick: () => void, label = "Undo") => (
		<button onClick={onClick} className="mt-1.5 rounded-lg border border-foreground/20 px-3 py-0.5 text-xs hover:bg-foreground/5">
			{label}
		</button>
	);
	if (templateUsed)
		notices.push({
			id: `template-${templateUsed.note}`,
			tone: "good",
			text: templateUsed.note,
			body: (
				<div>
					<p>{templateUsed.note}</p>
					{undoButton(() => {
						putLook(templateUsed.before, templateUsed.cutout);
						setTemplateUsed(null);
					})}
				</div>
			),
			onClose: () => setTemplateUsed(null),
		});
	if (dictionaryFixed) {
		const text = `Your dictionary fixed ${dictionaryFixed.count} ${dictionaryFixed.count === 1 ? "word" : "words"} (underlined in green).`;
		notices.push({
			id: "dictionary-fixed",
			tone: "good",
			text,
			body: (
				<div>
					<p>{text}</p>
					{undoButton(() => {
						changeFixes(dictionaryFixed.before);
						setDictionaryFixed(null);
					})}
				</div>
			),
			onClose: () => setDictionaryFixed(null),
		});
	}
	if (wantSpelling && !spelling) notices.push({ id: "spelling-checking", text: "The AI is checking the spelling. You can edit meanwhile: it never changes a word you fixed." });
	if (wantSpelling && spelling?.status === "failed")
		notices.push({
			id: "spelling-failed",
			tone: "warn",
			text: "The AI could not check the spelling this time.",
			body: (
				<div>
					<p>The AI could not check the spelling this time.</p>
					{undoButton(() => {
						setSpelling(null);
						setSpellingTry((n) => n + 1);
					}, "Try again")}
				</div>
			),
		});
	if (spellingFixed) {
		const text = `The AI fixed ${spellingFixed.length} ${spellingFixed.length === 1 ? "word" : "words"} the speech-to-text got wrong (underlined in green). Click one to change it.`;
		notices.push({
			id: "spelling-fixed",
			tone: "good",
			text,
			body: (
				<div>
					<p>
						{text}{" "}
						<Link href="/words" className="underline text-foreground/70 hover:text-foreground">
							Help it get better for everyone
						</Link>
					</p>
					{undoButton(() => {
						// Only the AI's fixes come off: words fixed by hand since then stay.
						const ai = (f: Fix) => spellingFixed.some((s) => s.from === f.from && s.to === f.to && s.text === f.text);
						changeFixes((analysis.fixes ?? []).filter((f) => !ai(f)));
						setSpellingFixed(null);
					})}
				</div>
			),
			onClose: () => setSpellingFixed(null),
		});
	}
	// The plain rule's own notice is only for when the AI could not read the video: it mistakes lists for retries.
	if (takesFound && badTakes.status === "failed") {
		const text = `${takesFound.count === 1 ? "A sentence" : `${takesFound.count} sentences`} may have been said more than once. Nothing was cut. They are underlined in the script: check them, or pick a take with the repeat mark on the timeline.`;
		notices.push({
			id: "takes-found",
			tone: "warn",
			text,
			body: (
				<div>
					<p>{text}</p>
					{undoButton(() => {
						changeDeleted(takesFound.withoutTakes);
						setTakesFound(null);
					}, "Cut them all")}
				</div>
			),
			onClose: () => setTakesFound(null),
		});
	}
	if (render.status === "processing") notices.push({ id: "making", text: "Keep editing or switch tabs, you'll hear a ding when it's ready." });
	if (render.status === "failed") {
		const text = render.part ? `This part could not be made: ${render.error}` : render.sound && !render.stopped ? `The MP3 could not be made: ${render.error}` : (render.error ?? "");
		notices.push({
			id: `failed-${text}`,
			tone: render.stopped ? "info" : "error",
			text,
			body: (
				<p>
					{text}
					{(render.part || render.sound) && render.wholeUrl && (
						<>
							{" "}
							<a href={render.wholeUrl} target="_blank" rel="noreferrer" className="text-foreground/70 underline">
								Watch your whole video from before
							</a>
						</>
					)}
				</p>
			),
		});
	}
	// No card for what was made (coach 2 Dec): its window opens when it is ready, and History keeps every one. Only a
	// press that changed nothing says so, with the way to make it anyway.
	if (render.status === "done" && unchanged)
		notices.push({
			id: "unchanged",
			text: "Nothing changed since the last one, so it wasn't made again. It is in History.",
			body: (
				<div>
					<p>Nothing changed since the last one, so it wasn&apos;t made again. It is in History.</p>
					{undoButton(() => void makeVideo(render.part, true, Boolean(render.sound)), "Make it again anyway")}
				</div>
			),
		});


	return (
		<WatermarkSeed.Provider value={watermarked ? watermarkSeed(key.split("/")[1] ?? "") : null}>
		<main className="glass-ui font-sans mx-auto flex min-h-screen max-w-7xl flex-col gap-4 p-4 sm:px-6">
			<RangeFill />
			<SliderReset />
			{/* The top (coach 2 Dec, from a drawing): My files, Brand kit, Templates, bad takes and Make video in one row;
			    under them Original, Cut Vibe and the video's shape. */}
			<header className="flex flex-wrap items-start justify-between gap-3 border-b border-foreground/10 pb-3">
				<div className="flex min-w-0 flex-col">
					<div className="flex items-center gap-3">
						<HomeLogo />
						<Link href="/projects" className="text-xs text-foreground/60 hover:text-foreground">
							← My projects
						</Link>
					</div>
					<h1 className="max-w-[22rem] truncate text-lg font-semibold">{filename}</h1>
					<p className="max-w-[22rem] text-xs text-foreground/60">
						{clock(analysis.duration)} → {clock(finalSeconds)} · {analysis.cuts.length} silences ({silentSeconds.toFixed(1)}s)
						{deleted.length > 0 && ` · ${deleted.length} words deleted`}
						{fixes.length > 0 && ` · ${fixes.length} fixed`}
						{(analysis.manual?.length ?? 0) > 0 && ` · ${analysis.manual!.length} cut by hand`}
					</p>
				</div>
				<div className="flex flex-1 flex-col items-end gap-2">
					<div className="flex flex-wrap items-start justify-end gap-2">
						<div className="flex items-center">
							<button
								onClick={() => restore("past")}
								disabled={!historySize.past}
								title="Undo (Ctrl+Z)"
								aria-label="Undo"
								className="rounded-l-lg border border-foreground/20 p-2.5 hover:bg-foreground/5 disabled:opacity-30"
							>
								<Undo2 className="h-3.5 w-3.5" aria-hidden />
							</button>
							<button
								onClick={() => restore("future")}
								disabled={!historySize.future}
								title="Redo (Ctrl+Shift+Z)"
								aria-label="Redo"
								className="-ml-px rounded-r-lg border border-foreground/20 p-2.5 hover:bg-foreground/5 disabled:opacity-30"
							>
								<Redo2 className="h-3.5 w-3.5" aria-hidden />
							</button>
						</div>
						<span ref={setPanelSlot} className="contents" />
						<TemplatesButton
							look={{ style: subtitle, banners: analysis.banners ?? [], frames: analysis.frames ?? [], layouts: analysis.layouts ?? [], graphics: analysis.graphics ?? [] }}
							seconds={totalFrames(keepSegments(analysis.duration, allCuts(analysis))) / FPS}
							checkingTakes={readTakes && badTakes.status === "checking"}
							onUse={applyTemplate}
						/>
						{render.status === "processing" && (
							<RenderStatus percent={render.percent} part={render.part && `${clock(render.part.start)}–${clock(render.part.end)}`} stopping={stopping} onStop={() => void stopVideo()} />
						)}
						<MakeButtons
							kind={makeKind}
							onKind={setMakeKind}
							busy={render.status === "processing"}
							label={
								render.status === "processing"
									? "Making…"
									: makeKind === "sound"
										? "Make MP3"
										: makeKind === "both"
											? "Make video + MP3"
										: render.status === "done" && !render.part && !render.sound
											? "Make video again"
											: "Make video"
							}
							onMake={() => {
								both.current = makeKind === "both" ? "video" : null;
								void makeVideo();
							}}
							onHistory={() => setShowHistory(true)}
							settings={exportSettings}
							onSettings={changeExport}
						>
							<div className="flex flex-col gap-2 border-t border-foreground/10 pt-2">
								<button onClick={() => void downloadSrt()} className="inline-flex items-center gap-1 self-start rounded border border-foreground/20 px-2 py-1 hover:bg-foreground/5">
									<Download className="h-3 w-3 shrink-0" aria-hidden />
									Subtitles file (.srt)
								</button>
								{translatePlan?.on && (
									<select
										value=""
										onChange={(e) => void translateSrt(e.target.value)}
										disabled={translating !== null}
										aria-label="Translate subtitles"
										className="rounded-md border border-foreground/20 bg-background px-1.5 py-1 text-foreground/80 disabled:opacity-60"
									>
										<option value="" disabled>
											{translating ?? "Translate subtitles (.srt)…"}
										</option>
										{TRANSLATIONS.map((l) => (
											<option key={l.code} value={l.code}>
												{l.name}
											</option>
										))}
									</select>
								)}
								<label className="flex items-center gap-2 text-foreground/80">
									<input type="checkbox" checked={desktopNotify} onChange={(e) => void toggleDesktopNotify(e.target.checked)} />
									Notify me on my desktop
								</label>
							</div>
						</MakeButtons>
					</div>
					{/* Coach 2 Dec (later): the notices in one box in front of Bad takes, Bad takes in front of Cut Vibe and quieter than
					    Make video, a little room before the shapes; Original went to the timeline. */}
					<div className="flex w-full flex-wrap items-start justify-end gap-x-4 gap-y-2">
						<NoticeBox notices={notices} />
						<div className="flex flex-col items-center gap-1">
							<button
								onClick={() => (!readTakes ? setFindTakes(true) : toggleBadTakes(!badTakesCut))}
								disabled={badTakes.status === "failed" || (readTakes && (badTakes.status === "checking" || !badTakes.takes.length))}
								aria-pressed={badTakesCut}
								title={
									badTakes.status === "failed"
										? "The AI could not look for bad takes this time"
										: !readTakes
											? "Let the AI look for sentences said badly and said again"
											: badTakesCut
												? "Bring every bad take back"
												: "Cut every bad take the AI found. Press again to bring them back"
								}
								className="g-link inline-flex items-center gap-1.5 rounded-lg px-1 py-1 text-xs text-foreground/60 hover:text-foreground disabled:opacity-50"
							>
								{badTakesCut ? <Check className="h-3.5 w-3.5 shrink-0" aria-hidden /> : <Sparkles className={`h-3.5 w-3.5 shrink-0 ${readTakes && badTakes.status === "checking" ? "animate-pulse" : ""}`} aria-hidden />}
								{badTakes.status === "failed"
									? "Bad takes"
									: !readTakes
										? "Find bad takes"
										: badTakes.status === "checking"
											? "Looking…"
											: !badTakes.takes.length
												? "No bad takes"
												: badTakesCut
													? `Bad takes cut (${badTakes.takes.length})`
													: `Cut bad takes (${badTakes.takes.length})`}
							</button>
							<Link href={`/upload?key=${encodeURIComponent(key)}&again=1`} className="text-xs text-foreground/70 underline hover:text-foreground" title="Listen to this video again in another language">
								Wrong language?
							</Link>
						</div>
						{/* As far from Cut Vibe as Cut Vibe is from the shapes (coach 2 Dec). */}
						<span aria-hidden className="mx-2 hidden h-8 w-px self-center bg-foreground/15 sm:block" />
						<div className="pt-1">
							<CutVibe pace={analysis.pace ?? "natural"} busy={paceBusy} onChange={(pace) => void changePace(pace)} />
						</div>
						<span aria-hidden className="mx-2 hidden h-8 w-px self-center bg-foreground/15 sm:block" />
						<ShapeButtons style={subtitle} onChange={changeSubtitle} />
					</div>
				</div>
			</header>

			{showHistory && <HistoryBox videoKey={key} onClose={closeHistory} onDeleted={() => void askRender()} />}

			{showReady && render.status === "done" && render.videoUrl && <VideoReady videoUrl={render.videoUrl} downloadUrl={render.downloadUrl} videoKey={key} onClose={closeReady} part={render.part && `${clock(render.part.start)}–${clock(render.part.end)}`} sound={render.sound} />}

			<ScriptView
				videoKey={key}
				startKit={analysis.options?.kit}
				videoUrl={analysis.videoUrl}
				studio={analysis.studio ?? null}
				duration={analysis.duration}
				words={analysis.words}
				cuts={analysis.cuts}
				deleted={deleted}
				onChange={changeDeleted}
				manual={analysis.manual ?? []}
				keep={analysis.keep ?? []}
				onTimelineChange={changeTimeline}
				noZoom={analysis.noZoom ?? []}
				zoomParts={analysis.zoomParts ?? []}
				onZoomChange={changeZoom}
				moments={moments}
				onFindMoments={() => void findMoments()}
				fixes={fixes}
				onFixesChange={changeFixes}
				dictionary={dictionary}
				onDictionaryApplied={dictionaryApplied}
				onLearn={learn}
				subtitle={subtitle}
				onSubtitleChange={changeSubtitle}
				banners={analysis.banners ?? []}
				onBannersChange={changeBanners}
				graphics={analysis.graphics ?? []}
				onGraphicsChange={changeGraphics}
				cutoutLayers={analysis.cutout ?? NO_LAYERS}
				onCutoutChange={changeCutout}
				frames={analysis.frames ?? []}
				onFramesChange={changeFrames}
				layouts={analysis.layouts ?? []}
				onLayoutsChange={changeLayouts}
				onMakePart={render.status === "processing" ? undefined : (part) => void makeVideo(part)}
				cutout={cutout}
				faces={analysis.faces ?? null}
				takesApplied={analysis.takesApplied ?? false}
				onTakesApplied={takesApplied}
				suggested={badTakes.status === "failed" ? null : new Set(readTakes ? badWords : [])}
				panelSlot={panelSlot}
				language={analysis.language}
			/>
		</main>
		</WatermarkSeed.Provider>
	);
}
