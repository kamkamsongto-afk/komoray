"use client";

import { Settings } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";

export type MakeKind = "video" | "sound" | "both";

const CHOICES: { id: MakeKind; name: string; note: string }[] = [
	{ id: "video", name: "Video (MP4)", note: "The whole video, as the preview shows it" },
	{ id: "sound", name: "Sound only (MP3)", note: "Just the sound of the final video: for a podcast or a voice post" },
	// Coach 2 Dec: the video, then its sound (the MP3 counts as its small share); History opens with both to download.
	{ id: "both", name: "Download both (MP4 + MP3)", note: "The video, then its sound. History opens with both" },
];

// Make video, with its settings behind the gear inside it and History under it (coach 2 Dec; the Export button's
// things moved into the settings). What is picked there shows on the button itself, so nobody makes an MP3 by surprise.
export function MakeButtons({ kind, onKind, label, busy, onMake, onHistory, children }: {
	kind: MakeKind;
	onKind: (kind: MakeKind) => void;
	label: string;
	busy: boolean;
	onMake: () => void;
	onHistory: () => void;
	children?: ReactNode; // the settings that aren't about what is made: subtitle files, notifications
}) {
	const [open, setOpen] = useState(false);
	const ref = useRef<HTMLDivElement>(null);
	useEffect(() => {
		if (!open) return;
		const onDown = (e: PointerEvent) => {
			if (!ref.current?.contains(e.target as Node)) setOpen(false);
		};
		const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
		document.addEventListener("pointerdown", onDown);
		document.addEventListener("keydown", onKey);
		return () => {
			document.removeEventListener("pointerdown", onDown);
			document.removeEventListener("keydown", onKey);
		};
	}, [open]);
	return (
		<div ref={ref} className="relative flex flex-col items-center gap-1.5">
			<div className="g-make flex items-stretch overflow-hidden rounded-full bg-blue-600 text-white">
				<button
					onClick={() => {
						setOpen(false);
						onMake();
					}}
					disabled={busy}
					className="g-link py-2 pr-3 pl-5 font-semibold hover:brightness-110 disabled:opacity-50"
				>
					{label}
				</button>
				<button
					onClick={() => setOpen(!open)}
					aria-expanded={open}
					aria-label="Settings: what to make"
					title="Settings: what to make, subtitle file, notifications"
					className="g-link flex items-center border-l border-current/25 pr-3.5 pl-2.5 hover:brightness-110"
				>
					<Settings className={`h-4 w-4 transition-transform ${open ? "rotate-90" : ""}`} aria-hidden />
				</button>
			</div>
			<button onClick={onHistory} className="g-link text-xs text-foreground/70 underline hover:text-foreground" title="Everything you made from this video: watch, download or delete">
				History
			</button>
			{open && (
				<div className="g-pop absolute top-14 right-0 z-40 flex w-72 max-w-[calc(100vw-2rem)] flex-col gap-3 rounded-lg border border-foreground/15 bg-background p-3 text-left text-sm shadow-xl">
					<fieldset className="flex flex-col gap-2">
						<legend className="mb-1 text-xs font-semibold text-foreground/70">What to make</legend>
						{CHOICES.map((c) => (
							<label key={c.id} className="flex cursor-pointer items-start gap-2">
								<input
									type="radio"
									name="make-kind"
									checked={kind === c.id}
									// Closed at once, so the button's new words are seen.
									onChange={() => {
										onKind(c.id);
										setOpen(false);
									}}
									className="mt-1"
								/>
								<span className="flex flex-col">
									<span className="font-medium">{c.name}</span>
									<span className="text-xs text-foreground/60">{c.note}</span>
								</span>
							</label>
						))}
					</fieldset>
					{children}
				</div>
			)}
		</div>
	);
}
