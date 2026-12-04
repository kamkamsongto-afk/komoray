"use client";

import { Settings } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { BITRATES, EXPORT, type ExportSettings, FRAME_RATES, readExport, SAMPLE_RATES } from "@/lib/export-settings";

// What a bitrate is good for, in words anyone knows (coach 2 Dec).
const BITRATE_FOR: Record<number, string> = { 4: "720p HD", 8: "1080p Full HD", 12: "1440p 2K", 20: "2160p 4K", 40: "4K, very high" };

export type MakeKind = "video" | "sound" | "both";

const CHOICES: { id: MakeKind; name: string; note: string }[] = [
	{ id: "video", name: "Video (MP4)", note: "H.264 · the whole video, as the preview shows it" },
	{ id: "sound", name: "Sound only (MP3)", note: "Just the sound of the final video: for a podcast or a voice post" },
	// Coach 2 Dec: the video, then its sound (the MP3 counts as its small share); History opens with both to download.
	{ id: "both", name: "Download both (MP4 + MP3)", note: "The video, then its sound. History opens with both" },
];

// Make video, with its settings behind the gear inside it and History under it (coach 2 Dec; the Export button's
// things moved into the settings). What is picked there shows on the button itself, so nobody makes an MP3 by surprise.
// One setting: a list, its last choice "Custom" opening a box to type a number in (coach 2 Dec). value undefined: the default.
function SettingRow({ label, value, base, choices, unit, min, max, step, onChange, note }: {
	label: string;
	value: number | undefined;
	base: string; // the default's name
	choices: { value: number; name: string }[];
	unit: string;
	min: number;
	max: number;
	step: number;
	onChange: (value: number | undefined) => void;
	note?: string;
}) {
	const listed = value === undefined || choices.some((c) => c.value === value);
	const [typing, setTyping] = useState(!listed);
	const [draft, setDraft] = useState(value === undefined ? "" : String(value));
	const custom = typing || !listed;
	return (
		<label className="flex flex-col gap-1 text-xs text-foreground/80">
			<span className="font-medium">{label}</span>
			<span className="flex items-center gap-1.5">
				<select
					value={custom ? "custom" : value === undefined ? "" : String(value)}
					onChange={(e) => {
						if (e.target.value === "custom") return setTyping(true);
						setTyping(false);
						onChange(e.target.value === "" ? undefined : Number(e.target.value));
					}}
					className="min-w-0 flex-1 rounded-md border border-foreground/20 bg-background px-1.5 py-1"
				>
					<option value="">{base}</option>
					{choices.map((c) => (
						<option key={c.value} value={String(c.value)}>
							{c.name}
						</option>
					))}
					<option value="custom">Custom…</option>
				</select>
				{custom && (
					<>
						<input
							type="number"
							min={min}
							max={max}
							step={step}
							value={draft}
							autoFocus
							onChange={(e) => setDraft(e.target.value)}
							onBlur={() => {
								const n = Number(draft);
								onChange(draft.trim() && Number.isFinite(n) ? n : undefined);
							}}
							onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
							aria-label={`${label}, typed in`}
							className="w-20 rounded-md border border-foreground/20 bg-background px-1.5 py-1 tabular-nums"
						/>
						<span className="text-foreground/60">{unit}</span>
					</>
				)}
			</span>
			{note && <span className="text-[11px] text-foreground/55">{note}</span>}
		</label>
	);
}

export function MakeButtons({ kind, onKind, label, busy, onMake, onHistory, settings, onSettings, children }: {
	kind: MakeKind;
	onKind: (kind: MakeKind) => void;
	label: string;
	busy: boolean;
	onMake: () => void;
	onHistory: () => void;
	settings: ExportSettings; // bitrate, frames per second, sample rate (lib/export-settings.ts)
	onSettings: (settings: ExportSettings) => void;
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
					{/* Locked while one is being made (coach 4 Dec): what was pressed is what is made (makeVideo reads them at the press),
					    so a change then only made the button say something else than what was coming. */}
					{busy && <p className="rounded-md bg-amber-500/10 px-2 py-1 text-xs text-foreground/80">Making now. You can change these when it is done.</p>}
					<fieldset disabled={busy} className="flex flex-col gap-2 disabled:opacity-50">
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
					<fieldset disabled={busy} className="flex flex-col gap-2 border-t border-foreground/10 pt-2 disabled:opacity-50">
						<legend className="sr-only">Quality</legend>
						<SettingRow
							label="Bitrate"
							value={settings.bitrate}
							base="Auto (Standard): the best for its picture"
							choices={BITRATES.map((b) => ({ value: b, name: `${b} Mbps${BITRATE_FOR[b] ? ` (${BITRATE_FOR[b]})` : ""}` }))}
							unit="Mbps"
							min={EXPORT.bitrate.min}
							max={EXPORT.bitrate.max}
							step={0.5}
							onChange={(bitrate) => onSettings(readExport({ ...settings, bitrate }))}
							note={settings.bitrate !== undefined ? `${EXPORT.bitrate.min}–${EXPORT.bitrate.max} Mbps. Higher: a bigger file, not always a sharper one.` : undefined}
						/>
						<SettingRow
							label="Frames per second"
							value={settings.fps}
							base="30 (as it is made)"
							choices={FRAME_RATES.filter((f) => f !== 30).map((f) => ({ value: f, name: `${f}` }))}
							unit="fps"
							min={EXPORT.fps.min}
							max={EXPORT.fps.max}
							step={0.001}
							onChange={(fps) => onSettings(readExport({ ...settings, fps }))}
							note={settings.fps !== undefined ? (settings.fps > 30 ? "Made at 30, then turned to this: frames are repeated, it won't move smoother. Takes a little longer." : "Made at 30, then turned to this. Takes a little longer.") : undefined}
						/>
						<SettingRow
							label="Sample rate (Hz)"
							value={settings.rate}
							base="As recorded"
							choices={SAMPLE_RATES.map((r) => ({ value: r, name: `${r.toLocaleString("en")} Hz` }))}
							unit="Hz"
							min={8000}
							max={96000}
							step={1}
							onChange={(rate) => onSettings(readExport({ ...settings, rate }))}
							note={settings.rate !== undefined && !SAMPLE_RATES.includes(settings.rate) ? `Made at ${settings.rate.toLocaleString("en")} Hz, the nearest a video's sound can carry.` : undefined}
						/>
					</fieldset>
					{children}
				</div>
			)}
		</div>
	);
}
