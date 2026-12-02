"use client";

import { Upload } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { AccountBar, FeedbackLink, SignInCard, useUser } from "@/components/Account";
import { BetaWelcome } from "@/components/BetaWelcome";
import { Confirm } from "@/components/ConfirmDelete";
import { LanguagePicker } from "@/components/LanguagePicker";
import { PhoneUpload } from "@/components/PhoneUpload";
import { UploadOptions } from "@/components/UploadOptions";
import { UploadWorking } from "@/components/UploadWorking";
import { WaitingForInvite } from "@/components/WaitingForInvite";
import type { AccessStatus } from "@/lib/access";
import { browserLanguage, isLanguage, LANGUAGES, NOT_A_TRANSLATION } from "@/lib/languages";
import { MAX_FILE_GB } from "@/lib/limits";
import { shortDate } from "@/lib/plans";
import { takePending } from "@/lib/pending-upload";
import { putWithProgress } from "@/lib/put-file";
import { reportError } from "@/lib/report";
import { ding } from "@/lib/ding";
import { DEFAULT_OPTIONS, type UploadOptions as Options } from "@/lib/upload-options";
import { shownName } from "@/lib/upload-name";

type Status = "idle" | "uploading" | "done" | "error";
type Access = AccessStatus & { email: string };

const ANALYZE_POLL_MS = 3000;
const ANALYZE_GIVE_UP_MS = 30 * 60 * 1000;
const DING_MS = 700; // the ding's two tones, before the AI studio opens
const PREVIEW_WAIT_MS = 3 * 60 * 1000; // the longest the preview is waited for before the AI studio opens anyway
const LANGUAGE_KEY = "komoray-language"; // the spoken language picked last time (this browser only)
const KIT_KEY = "komoray-brand-kit"; // the Logo picked last on this computer
const TEMPLATE_KEY = "komoray-upload-template"; // the Template picked last on this computer

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// The file's length in whole minutes, as the browser reads it. null = this browser can't tell.
function minutesIn(file: File) {
	return new Promise<number | null>((resolve) => {
		const video = document.createElement("video");
		const url = URL.createObjectURL(file);
		const finish = (minutes: number | null) => {
			URL.revokeObjectURL(url);
			resolve(minutes);
		};
		video.preload = "metadata";
		video.onloadedmetadata = () => finish(Number.isFinite(video.duration) ? Math.ceil(video.duration / 60) : null);
		video.onerror = () => finish(null);
		video.src = url;
	});
}

function tooLongFor(minutes: number | null, access: Access) {
	if (minutes === null) return null;
	if (minutes > access.perVideo) return `This video is ${minutes} minutes long. During the beta, each video can be up to ${access.perVideo} minutes.`;
	if (minutes > access.left) return `This video needs ${minutes} minutes and you have ${access.left} of your beta minutes left.`;
	return null;
}

export default function UploadPage() {
	const user = useUser();
	const [status, setStatus] = useState<Status>("idle");
	const [progress, setProgress] = useState(0);
	const [message, setMessage] = useState("");
	const [key, setKey] = useState<string | null>(null);

	const [language, setLanguageState] = useState("en");
	// Deepgram can't tell Thai by itself (tried: a Thai clip came back as English, empty), so the
	// language stays a choice: remembered from last time, else the browser's language.
	useEffect(() => {
		let saved: string | null = null;
		try {
			saved = localStorage.getItem(LANGUAGE_KEY);
		} catch {}
		setLanguageState(isLanguage(saved) ? saved : browserLanguage(navigator.language));
	}, []);
	const setLanguage = (value: string) => {
		setLanguageState(value);
		try {
			localStorage.setItem(LANGUAGE_KEY, value);
		} catch {}
	};
	// The default set with the star (api/prefs, the same on every device) wins over the last one picked here.
	const [defaultLanguage, setDefaultLanguageState] = useState<string | null>(null);
	useEffect(() => {
		if (!user) return;
		void (async () => {
			const res = await fetch("/api/prefs").catch(() => null);
			const data = res?.ok ? ((await res.json()) as { language?: string | null }) : null;
			if (!data?.language) return;
			setDefaultLanguageState(data.language);
			setLanguageState(data.language);
		})();
	}, [user]);
	const setDefaultLanguage = (code: string | null) => {
		setDefaultLanguageState(code);
		if (code) setLanguage(code);
		void fetch("/api/prefs", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ language: code }) }).catch(() => {});
	};

	// What to do with the video (components/UploadOptions.tsx). The window opens when a video arrives.
	const [options, setOptions] = useState<Options>(DEFAULT_OPTIONS);
	const [showOptions, setShowOptions] = useState(false);
	const [queued, setQueued] = useState(false); // Start was pressed before the upload finished
	const queuedRef = useRef(false);
	// Read when Find silences starts, which can be after the upload that was running when Start was pressed.
	const choice = useRef({ language, options });
	useEffect(() => {
		choice.current = { language, options };
	});
	// Their Logos (api/brand): with two or more, the window asks which one; the one picked last time on this
	// computer comes first, else the starred one.
	const [kits, setKits] = useState<{ id: string; name: string }[]>([]);
	useEffect(() => {
		if (!user) return;
		void (async () => {
			const res = await fetch("/api/brand").catch(() => null);
			const data = res?.ok ? ((await res.json()) as { kits?: { id: string; name: string }[]; defaultId?: string | null }) : null;
			const list = (data?.kits ?? []).map(({ id, name }) => ({ id, name }));
			if (list.length < 2) return;
			let last: string | null = null;
			try {
				last = localStorage.getItem(KIT_KEY);
			} catch {}
			const kit = list.find((k) => k.id === last)?.id ?? data?.defaultId ?? list[0].id;
			setKits(list);
			setOptions((o) => ({ ...o, kit }));
		})();
	}, [user]);
	// Their Templates (api/templates, coach 2 Dec): the window offers the ones their plan lets them use; the one picked last
	// time on this computer starts picked (a template can be taken off in the AI studio).
	const [templates, setTemplates] = useState<{ id: string; name: string }[]>([]);
	useEffect(() => {
		if (!user) return;
		void (async () => {
			const res = await fetch("/api/templates").catch(() => null);
			const data = res?.ok ? ((await res.json()) as { templates?: { id: string; name: string; locked: boolean }[] }) : null;
			const list = (data?.templates ?? []).filter((t) => !t.locked).map(({ id, name }) => ({ id, name }));
			if (!list.length) return;
			let last: string | null = null;
			try {
				last = localStorage.getItem(TEMPLATE_KEY);
			} catch {}
			setTemplates(list);
			const template = list.find((t) => t.id === last)?.id;
			if (template) setOptions((o) => ({ ...o, template }));
		})();
	}, [user]);
	const changeOptions = (next: Options) => {
		setOptions(next);
		if (next.kit)
			try {
				localStorage.setItem(KIT_KEY, next.kit);
			} catch {}
		try {
			if (next.template) localStorage.setItem(TEMPLATE_KEY, next.template);
			else localStorage.removeItem(TEMPLATE_KEY);
		} catch {}
	};
	const queue = (on: boolean) => {
		queuedRef.current = on;
		setQueued(on);
	};
	const [analyzing, setAnalyzing] = useState(false);
	const [opening, setOpening] = useState(false); // the script is ready and the AI studio is loading
	const [preparing, setPreparing] = useState(false);
	const [prepared, setPrepared] = useState(0); // how far the preview is, 0-100 (api/analyze preparing): the bar after the upload // listened: waiting for the preview so the AI studio opens ready
	const [analysisError, setAnalysisError] = useState("");
	const [dragging, setDragging] = useState(false);
	const [again, setAgain] = useState(false); // from the editor: listen to this video again, in another language
	const [askAgain, setAskAgain] = useState(false); // asking before the script is written over (coach 26 Nov)
	const [access, setAccess] = useState<Access | null>(null);

	const loadAccess = useCallback(async () => {
		const res = await fetch("/api/access").catch(() => null);
		if (res?.ok) setAccess((await res.json()) as Access);
	}, []);
	useEffect(() => {
		if (user) void loadAccess();
	}, [user, loadAccess]);

	// A video dropped on the home page before signing in (lib/pending-upload.ts): upload it now. Taken once, so a
	// refresh doesn't upload it twice; someone not let in yet doesn't keep it in their browser either.
	const tookPending = useRef(false);
	useEffect(() => {
		if (!user || !access || tookPending.current || !new URLSearchParams(window.location.search).has("pending")) return;
		tookPending.current = true;
		window.history.replaceState(null, "", "/upload");
		void takePending().then((file) => {
			if (file && access.allowed) void handleFile(file);
		});
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [user, access]);

	// Opened from My projects (/upload?key=…): pick up where that video left off.
	useEffect(() => {
		const saved = new URLSearchParams(window.location.search).get("key");
		if (!user || !saved) return;
		void (async () => {
			const res = await fetch(`/api/analyze?key=${encodeURIComponent(saved)}`);
			const data = (await res.json()) as { status?: string; error?: string };
			if (!res.ok) {
				setStatus("error");
				setMessage("This project was not found. Videos are deleted after 14 days during the beta.");
				return;
			}
			const listenAgain = new URLSearchParams(window.location.search).has("again");
			if (data.status === "done" && !listenAgain) return openEditor(saved);
			setAgain(listenAgain && data.status === "done");
			setKey(saved);
			setStatus("done");
			setProgress(100);
			setMessage(shownName(saved));
			if (data.status === "failed") setAnalysisError(data.error ?? "Analysis failed");
			if (data.status === "processing") void findSilences(saved, false);
		})();
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [user]);

	// A file dropped outside the drop zone would make the browser open it and leave the page.
	useEffect(() => {
		const stop = (e: DragEvent) => e.preventDefault();
		window.addEventListener("dragover", stop);
		window.addEventListener("drop", stop);
		return () => {
			window.removeEventListener("dragover", stop);
			window.removeEventListener("drop", stop);
		};
	}, []);

	// The ding when the AI studio is ready (coach 16 Nov: people wait in another tab). Browsers only allow sound after a
	// click, so it is made on the one that picks the file (or presses Find silences) and kept until then.
	const soundRef = useRef<AudioContext | null>(null);
	const wakeSound = () => {
		if (!soundRef.current && "AudioContext" in window) soundRef.current = new AudioContext();
		void soundRef.current?.resume().catch(() => {});
	};

	// The script is ready: on to the full-screen editor.
	function openEditor(videoKey: string) {
		window.location.assign(`/edit?key=${encodeURIComponent(videoKey)}`);
	}

	async function handleFile(file: File) {
		wakeSound();
		setAgain(false);
		setStatus("uploading");
		setProgress(0);
		setMessage(file.name);
		setKey(null);
		setAnalysisError("");
		queue(false);

		// Say so now instead of after a long upload. The server checks again before anything is paid for.
		const tooLong = access && !access.unlimited ? tooLongFor(await minutesIn(file), access) : null;
		if (tooLong) {
			setStatus("error");
			setMessage(tooLong);
			return;
		}
		setShowOptions(true);

		try {
			// 1) Ask our server for a short-lived upload link.
			const res = await fetch("/api/upload-url", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ filename: file.name, contentType: file.type, size: file.size }),
			});
			const data = (await res.json()) as { uploadUrl?: string; key?: string; error?: string };
			if (!res.ok || !data.uploadUrl || !data.key) throw new Error(data.error ?? "Could not start upload");

			// 2) Send the file straight to R2 with that link.
			await putWithProgress(data.uploadUrl, file, setProgress);

			setStatus("done");
			setMessage(file.name);
			setKey(data.key);
			// Put the project in the address bar so a refresh (or a bookmark) comes back to it.
			window.history.replaceState(null, "", `/upload?key=${encodeURIComponent(data.key)}`);
			if (queuedRef.current) {
				queue(false);
				setShowOptions(false);
				void findSilences(data.key);
			}
		} catch (err) {
			const error = err instanceof Error ? err.message : "Something went wrong";
			queue(false);
			setStatus("error");
			setMessage(error);
			reportError("upload", error, { filename: file.name, size: file.size });
		}
	}

	// A video sent from the phone (QR code) is ready: same as an upload made here.
	const phoneArrived = useCallback((videoKey: string, filename: string) => {
		setAgain(false);
		setStatus("done");
		setProgress(100);
		setMessage(filename);
		setKey(videoKey);
		window.history.replaceState(null, "", `/upload?key=${encodeURIComponent(videoKey)}`);
		setShowOptions(true);
	}, []);

	// start=false: it is already running (e.g. reopened from My projects), just wait for the result.
	async function findSilences(videoKey = key, start = true) {
		if (!videoKey) return;
		if (start) wakeSound();
		setAnalyzing(true);
		setAnalysisError("");
		try {
			if (start) {
				const res = await fetch("/api/analyze", {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					// Listen again keeps the choices made for this video the first time (the server has them).
					body: JSON.stringify({ key: videoKey, language: choice.current.language, ...(!again && { options: choice.current.options }) }),
				});
				const started = (await res.json()) as { error?: string };
				if (!res.ok) throw new Error(started.error ?? "Analysis failed");
				void loadAccess();
			}

			// Long videos take Deepgram a few minutes, so keep asking until the cut list is saved.
			const giveUpAt = Date.now() + ANALYZE_GIVE_UP_MS;
			while (Date.now() < giveUpAt) {
				await wait(ANALYZE_POLL_MS);
				const poll = await fetch(`/api/analyze?key=${encodeURIComponent(videoKey)}`);
				const data = (await poll.json()) as { status?: string; error?: string; preparing?: number };
				setPrepared((p) => Math.max(p, data.preparing ?? 0));
				if (data.status === "done") {
					// Wait for the preview too, so the AI studio opens ready to play, with the wave and the speed (coach 16 Nov:
					// it opened after listening, then made you wait about a minute more). Never stuck here: a failed preview
					// or a long wait opens it anyway, and the AI studio waits for the preview by itself as before.
					setPreparing(true);
					const readyBy = Date.now() + PREVIEW_WAIT_MS;
					let preview = data as { studio?: unknown; proxy?: string; preparing?: number };
					while (!preview.studio && preview.proxy !== "failed" && Date.now() < readyBy) {
						await wait(ANALYZE_POLL_MS);
						preview = (await (await fetch(`/api/analyze?key=${encodeURIComponent(videoKey)}`)).json().catch(() => ({}))) as typeof preview;
						setPrepared((p) => Math.max(p, preview.preparing ?? 0));
					}
					setPrepared(100);
					setOpening(true); // keeps the waiting screen up until the next page has loaded
					ding(soundRef.current);
					if (document.hidden) document.title = "✅ Ready · Komoray";
					await wait(DING_MS); // the next page would cut the sound off
					return openEditor(videoKey);
				}
				if (data.status === "failed") throw new Error(data.error ?? "Analysis failed");
			}
			throw new Error("This is taking too long. Please try again.");
		} catch (err) {
			const error = err instanceof Error ? err.message : "Analysis failed";
			setAnalysisError(error);
			reportError("find silences", error, { key: videoKey });
		} finally {
			setAnalyzing(false);
		}
	}

	const busy = status === "uploading" || analyzing;

	if (user === undefined) return <main className="min-h-screen" />;
	if (user === null) {
		return (
			<main className="font-sans mx-auto flex min-h-screen max-w-md flex-col justify-center gap-6 p-4">
				<SignInCard title="Sign in to upload a video" />
			</main>
		);
	}

	if (access && !access.allowed) return <WaitingForInvite user={user} />;

	return (
		// The studio's look (coach 2 Dec: "ช่วยปรับ UI หน้า upload ด้วย"), as My projects and the other pages (glass.css).
		<main className="glass-ui g-page font-sans mx-auto flex min-h-screen max-w-xl flex-col justify-center gap-6 p-4 sm:p-8">
			<AccountBar user={user} short />
			<h1 className="text-3xl font-bold tracking-tight">Upload a video</h1>
			<p className="rounded-2xl border border-foreground/15 px-4 py-3 text-sm text-foreground/70">
				MP4 or MOV, up to {access?.maxGb ?? MAX_FILE_GB} GB{access && !access.unlimited && ` and ${access.perVideo} minutes`}.
				{access && !access.unlimited && (
					<span className="mt-1 block font-medium text-foreground">
						{/* A plan's minutes bar (pricing doc 8.): "212 of 300 minutes left · resets Dec 14", Extra minutes beside it. */}
						{access.monthly
							? `${access.monthly.left} of ${access.monthly.limit} minutes left${access.monthly.last ? "" : access.monthly.waiting ? " · new minutes open once your payment is confirmed" : ` · resets ${shortDate(access.monthly.resetsAt)}`}${access.extra?.left ? ` · ${access.extra.left} Extra minutes` : ""}`
							: `${access.left} of ${access.limit} beta minutes left`}
					</span>
				)}
			</p>
			{access && access.plan === "beta" && !showOptions && <BetaWelcome access={access} />}
			{showOptions && status !== "idle" && (
				<UploadOptions
					fileName={message}
					options={options}
					onOptionsChange={changeOptions}
					kits={kits}
					templates={templates}
					canCut={access?.features.cutout.on === true}
					language={language}
					onLanguageChange={setLanguage}
					defaultLanguage={defaultLanguage}
					onSetDefaultLanguage={setDefaultLanguage}
					upload={{ status: status === "done" ? "done" : status === "error" ? "error" : "uploading", progress }}
					onStart={() => {
						setShowOptions(false);
						if (status === "done" && key) void findSilences(key);
						else queue(true);
					}}
					onClose={() => {
						queue(false);
						setShowOptions(false);
					}}
				/>
			)}
			{(analyzing || queued || opening) && (
				<UploadWorking
					stage={status === "uploading" ? "upload" : opening ? "open" : preparing ? "prepare" : "listen"}
					progress={progress}
					// One number from start to end (coach 16 Nov: a bar that only ran for a minute looked hung): the upload is the
					// first 60%, the preview being made the rest. Still listening holds it below 100.
					percent={status === "uploading" ? Math.round(progress * 0.6) : Math.min(opening ? 100 : preparing ? 99 : 98, 60 + Math.round(prepared * 0.4))}
					fileName={message}
					onCancel={queued ? () => queue(false) : undefined}
				/>
			)}

			<label
				onDragOver={(e) => {
					e.preventDefault();
					if (!busy) setDragging(true);
				}}
				onDragLeave={() => setDragging(false)}
				onDrop={(e) => {
					e.preventDefault();
					setDragging(false);
					const file = e.dataTransfer.files[0];
					if (file && !busy) handleFile(file);
				}}
				data-over={dragging}
				className={`g-drop flex cursor-pointer flex-col items-center gap-3 rounded-2xl border-2 border-dashed px-10 py-12 text-center transition-colors ${
					dragging ? "border-blue-600 bg-blue-600/10" : "border-foreground/20 hover:border-foreground/40"
				}`}
			>
				{/* pointer-events-none: hovering the text must not count as leaving the drop zone */}
				<span className="g-drop-icon pointer-events-none flex h-14 w-14 items-center justify-center rounded-full">
					<Upload className="h-6 w-6" aria-hidden />
				</span>
				<span className="pointer-events-none text-lg font-medium">{dragging ? "Release to upload" : "Drop your video here"}</span>
				<span className="pointer-events-none text-sm text-foreground/60">or click to choose a file</span>
				<input
					type="file"
					accept="video/mp4,video/quicktime"
					className="hidden"
					disabled={busy}
					onChange={(e) => {
						const file = e.target.files?.[0];
						if (file) handleFile(file);
						e.target.value = "";
					}}
				/>
			</label>

			{!key && <PhoneUpload onArrived={phoneArrived} disabled={busy} />}

			{/* Not on Listen again: a full blue bar there looked like something already running (coach 26 Nov). */}
			{status !== "idle" && !again && (
				<div className="flex flex-col gap-2">
					<div className="g-groove h-3 w-full overflow-hidden rounded-full bg-foreground/10">
						<div
							className={`h-full transition-all ${status === "error" ? "bg-red-500" : "bg-blue-600"}`}
							style={{ width: `${status === "error" ? 100 : progress}%` }}
						/>
					</div>
					<p className="text-sm break-all text-foreground/70">
						{status === "uploading" && `Uploading ${message}… ${progress}%`}
						{status === "done" && `Uploaded! Saved as ${message}`}
						{status === "error" && message}
					</p>
				</div>
			)}

			{key && (
				<div className="flex flex-col gap-4 rounded-2xl border border-foreground/15 p-6">
					{again && (
						<div className="flex flex-col gap-1">
							<p className="font-medium break-all">{message}</p>
							<p className="text-sm text-foreground/70">Pick the language spoken in the video. {NOT_A_TRANSLATION}</p>
						</div>
					)}
					<div className="flex flex-wrap items-center gap-3">
						<span className="text-sm text-foreground/70">Spoken language</span>
						<LanguagePicker value={language} onChange={setLanguage} defaultCode={defaultLanguage} onSetDefault={setDefaultLanguage} disabled={analyzing} />
						<button
							onClick={() => (again ? setAskAgain(true) : void findSilences())}
							disabled={analyzing}
							className="rounded-lg bg-blue-600 px-4 py-2 font-medium text-white hover:bg-blue-700 disabled:opacity-50"
						>
							{analyzing ? "Listening…" : again ? "Listen again" : "Find silences"}
						</button>
					</div>

					{!again && !analyzing && (
						<button type="button" onClick={() => setShowOptions(true)} className="w-fit text-sm text-foreground/60 underline underline-offset-2 hover:text-foreground">
							Choose what Komoray does
						</button>
					)}

					{again && !analyzing && <p className="text-sm text-foreground/70">This writes the script again and starts over: your fixes, cuts and subtitle settings on this video will be replaced.</p>}

					{analyzing && (
						<p className="text-sm text-foreground/70">
							Listening to your video… longer videos can take a few minutes. The AI studio opens by itself when it&apos;s done.
						</p>
					)}

					{analysisError && <p className="text-sm text-red-500">{analysisError}</p>}

					{askAgain && (
						<Confirm
							title={`Listen again in ${LANGUAGES.find((l) => l.code === language)?.english ?? "this language"}?`}
							body={NOT_A_TRANSLATION}
							// A copy keeps the script as it is now; it is this video that can be listened to again (api/projects: a copy has used its listens).
							warning="Your script, fixes, cuts and subtitle settings on this video will be replaced. To keep them, press Cancel, Duplicate this video in My projects, then come back and listen again here."
							action="Replace and listen"
							danger
							onCancel={() => setAskAgain(false)}
							onConfirm={() => {
								setAskAgain(false);
								void findSilences();
							}}
						/>
					)}

				</div>
			)}
			{/* About two inches under Upload from your phone (coach 2 Dec). */}
			<FeedbackLink className="mt-48" />
		</main>
	);
}
