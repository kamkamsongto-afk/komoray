"use client";

import { Clapperboard, Download, Film, Music, Play, Trash2, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import type { Made } from "@/app/api/render/history/route";
import { Confirm } from "./ConfirmDelete";

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const size = (bytes: number) => (bytes >= 1e9 ? `${(bytes / 1e9).toFixed(1)} GB` : `${Math.max(0.1, bytes / 1e6).toFixed(1)} MB`);
const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const nameOf = (m: Made) => (m.kind === "sound" ? "Sound (MP3)" : m.kind === "part" ? `Part${m.part ? ` ${clock(m.part.start)}–${clock(m.part.end)}` : ""}` : "Whole video");
const ICONS = { video: Film, part: Clapperboard, sound: Music };

// History (coach 2 Dec): everything made from this video, newest first, to watch or download again without making it
// again, or to delete what isn't needed. onDeleted: the page asks again what its newest one is.
export function HistoryBox({ videoKey, onClose, onDeleted }: { videoKey: string; onClose: () => void; onDeleted: () => void }) {
	const [made, setMade] = useState<Made[] | null>(null);
	const [error, setError] = useState("");
	const [watching, setWatching] = useState<string | null>(null);
	const [removing, setRemoving] = useState<Made | null>(null);
	const [busy, setBusy] = useState(false);
	const load = useCallback(async () => {
		const res = await fetch(`/api/render/history?key=${encodeURIComponent(videoKey)}`).catch(() => null);
		const data = (await res?.json().catch(() => null)) as { made?: Made[]; error?: string } | null;
		if (!res?.ok || !data?.made) return setError(data?.error ?? "Could not load your history. Please try again.");
		setError("");
		setMade(data.made);
	}, [videoKey]);
	useEffect(() => {
		const timer = setTimeout(() => void load(), 0);
		return () => clearTimeout(timer);
	}, [load]);
	useEffect(() => {
		// The question to delete has its own Esc (ConfirmDelete stops it getting here).
		const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
		document.addEventListener("keydown", onKey);
		return () => document.removeEventListener("keydown", onKey);
	}, [onClose]);

	async function remove(m: Made) {
		setRemoving(null);
		setBusy(true);
		const res = await fetch("/api/render/history", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: videoKey, file: m.file }) }).catch(() => null);
		const data = (await res?.json().catch(() => null)) as { error?: string } | null;
		if (!res?.ok) setError(data?.error ?? "Could not delete it. Please try again.");
		else {
			if (watching === m.file) setWatching(null);
			await load();
			onDeleted();
		}
		setBusy(false);
	}

	return (
		// The question sits beside the dark ground, not inside it: a click on it would otherwise reach the ground and close History.
		<>
		<div className="fixed inset-0 z-40 flex items-start justify-center overflow-y-auto bg-black/60 p-4" onClick={onClose}>
			<div role="dialog" aria-modal="true" aria-label="History" onClick={(e) => e.stopPropagation()} className="my-auto flex w-full max-w-2xl flex-col gap-3 rounded-2xl bg-background p-5 shadow-2xl">
				<div className="flex items-center justify-between gap-3">
					<h2 className="text-xl font-semibold tracking-tight">History</h2>
					<button autoFocus onClick={onClose} aria-label="Close" className="rounded-lg p-1.5 text-foreground/50 hover:bg-foreground/5 hover:text-foreground">
						<X className="h-5 w-5" aria-hidden />
					</button>
				</div>
				<p className="text-xs text-foreground/60">What you made from this video. It takes room in your storage: delete what you don&apos;t need. The 10 newest earlier ones are kept, and the latest of each kind.</p>
				{error && <p className="text-sm text-(--bad)">{error}</p>}
				{made === null && !error && <p className="text-sm text-foreground/60">Loading…</p>}
				{made?.length === 0 && <p className="text-sm text-foreground/60">Nothing yet. Press Make video, or pick a part on the timeline and press Make this part.</p>}
				<ul className="flex flex-col gap-2">
					{made?.map((m) => {
						const Icon = ICONS[m.kind];
						return (
							<li key={m.file} className="flex flex-col gap-2 rounded-lg border border-foreground/15 p-2">
								<div className="flex flex-wrap items-center gap-2">
									<Icon className="h-4 w-4 shrink-0 text-foreground/60" aria-hidden />
									<span className="min-w-0 flex-1">
										<span className="block text-sm font-medium">{nameOf(m)}</span>
										<span className="block text-xs text-foreground/60">
											{when(m.at)} · {size(m.bytes)}
										</span>
									</span>
									<button onClick={() => setWatching(watching === m.file ? null : m.file)} aria-expanded={watching === m.file} className="inline-flex items-center gap-1 rounded-md border border-foreground/20 px-2.5 py-1 text-sm hover:bg-foreground/5">
										<Play className="h-3.5 w-3.5" aria-hidden />
										{m.kind === "sound" ? "Listen" : "Watch"}
									</button>
									<a href={m.downloadUrl} className="inline-flex items-center gap-1 rounded-md bg-blue-600 px-2.5 py-1 text-sm font-medium text-white hover:bg-blue-700">
										<Download className="h-3.5 w-3.5" aria-hidden />
										Download
									</a>
									<button onClick={() => setRemoving(m)} disabled={busy} aria-label={`Delete ${nameOf(m)}`} title="Delete" className="rounded p-1.5 text-foreground/50 hover:bg-red-500/10 hover:text-red-600 disabled:opacity-40">
										<Trash2 className="h-4 w-4" aria-hidden />
									</button>
								</div>
								{watching === m.file &&
									(m.kind === "sound" ? (
										<audio src={m.url} controls autoPlay className="w-full" />
									) : (
										<video src={m.url} controls autoPlay playsInline className="max-h-[50vh] w-full rounded-lg bg-black" />
									))}
							</li>
						);
					})}
				</ul>
				<p className="text-xs text-foreground/50">Links last 1 hour: close and open History again for fresh ones.</p>
			</div>
		</div>
		{removing && (
			<Confirm title={`Delete this ${nameOf(removing).toLowerCase()} (${when(removing.at)})?`} body="The file is deleted for good. Your edits stay as they are." action="Delete" danger onCancel={() => setRemoving(null)} onConfirm={() => void remove(removing)} />
		)}
		</>
	);
}
