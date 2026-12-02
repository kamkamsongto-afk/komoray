"use client";

import { Bell, ChevronDown, EyeOff, X } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";

export type Notice = {
	id: string; // the same while it is the same notice: a closed one stays closed
	tone?: "info" | "good" | "warn" | "error";
	text: string; // one line, for the closed box
	body?: ReactNode; // the whole notice with its buttons, in the open box (else the text)
	onClose?: () => void; // what closing it does (an Undo offer goes away); else it is only hidden here
};

const DOT = { info: "bg-sky-500", good: "bg-green-600", warn: "bg-amber-500", error: "bg-red-500" } as const;

// The studio's notices in one box in the top row, in front of Bad takes (coach 2 Dec): no new lines pushing the
// script down. Closed it shows the newest one on a line; a click opens them all, each with its buttons and its X; Hide
// folds the box to a bell until a new notice comes.
export function NoticeBox({ notices }: { notices: Notice[] }) {
	const [closed, setClosed] = useState<string[]>([]);
	const [hiddenAt, setHiddenAt] = useState<string[] | null>(null); // the notices there were when Hide was pressed
	const [open, setOpen] = useState(false);
	const ref = useRef<HTMLDivElement>(null);
	const shown = notices.filter((n) => !closed.includes(n.id));
	const hidden = hiddenAt !== null && shown.every((n) => hiddenAt.includes(n.id));

	useEffect(() => {
		if (!open) return;
		const onDown = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
		const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
		document.addEventListener("pointerdown", onDown);
		document.addEventListener("keydown", onKey);
		return () => {
			document.removeEventListener("pointerdown", onDown);
			document.removeEventListener("keydown", onKey);
		};
	}, [open]);

	if (!shown.length) return <div className="min-w-0 flex-1" />;
	const close = (n: Notice) => {
		if (n.onClose) n.onClose();
		else setClosed((c) => [...c, n.id]);
		if (shown.length === 1) setOpen(false);
	};
	const newest = shown[shown.length - 1];
	if (hidden)
		return (
			<div className="flex min-w-0 flex-1 justify-end">
				<button onClick={() => setHiddenAt(null)} title="Show the notices" aria-label={`Show ${shown.length} notices`} className="relative rounded-full border border-foreground/20 p-2 hover:bg-foreground/5">
					<Bell className="h-3.5 w-3.5" aria-hidden />
					<span className="absolute -top-1 -right-1 rounded-full bg-foreground/70 px-1 text-[10px] leading-4 text-background tabular-nums">{shown.length}</span>
				</button>
			</div>
		);
	return (
		<div ref={ref} className="relative min-w-0 flex-1">
			<div className="g-notice flex min-w-0 items-center gap-1 rounded-full border border-foreground/15 bg-foreground/[0.03] py-1 pr-1 pl-3 text-xs">
				<button onClick={() => setOpen(!open)} aria-expanded={open} className="g-link flex min-w-0 flex-1 items-center gap-2 text-left" title={open ? "Close the notices" : "See every notice"}>
					<span aria-hidden className={`h-2 w-2 shrink-0 rounded-full ${DOT[newest.tone ?? "info"]}`} />
					<span role="status" className="min-w-0 flex-1 truncate">{newest.text}</span>
					{shown.length > 1 && <span className="shrink-0 rounded-full bg-foreground/10 px-1.5 tabular-nums text-foreground/70">+{shown.length - 1}</span>}
					<ChevronDown className={`h-3.5 w-3.5 shrink-0 text-foreground/60 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
				</button>
				<button
					onClick={() => {
						setHiddenAt(shown.map((n) => n.id));
						setOpen(false);
					}}
					title="Hide the notices until a new one comes"
					aria-label="Hide the notices"
					className="g-link shrink-0 rounded-full p-1.5 text-foreground/55 hover:bg-foreground/5 hover:text-foreground"
				>
					<EyeOff className="h-3.5 w-3.5" aria-hidden />
				</button>
			</div>
			{open && (
				<ul className="g-pop absolute top-full right-0 left-0 z-40 mt-2 flex max-h-[60vh] min-w-[18rem] flex-col gap-1 overflow-y-auto rounded-lg border border-foreground/15 bg-background p-2 text-sm shadow-xl">
					{[...shown].reverse().map((n) => (
						<li key={n.id} className="flex items-start gap-2 rounded-lg p-2 hover:bg-foreground/[0.03]">
							<span aria-hidden className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${DOT[n.tone ?? "info"]}`} />
							<div className={`min-w-0 flex-1 ${n.tone === "error" ? "text-red-500" : ""}`}>{n.body ?? n.text}</div>
							<button onClick={() => close(n)} aria-label="Remove this notice" title="Remove this notice" className="g-link shrink-0 rounded p-1 text-foreground/50 hover:bg-foreground/5 hover:text-foreground">
								<X className="h-3.5 w-3.5" aria-hidden />
							</button>
						</li>
					))}
				</ul>
			)}
		</div>
	);
}
