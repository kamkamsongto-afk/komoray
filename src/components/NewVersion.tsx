"use client";

import { useEffect, useState } from "react";
import { BUILD, isChunkError } from "@/lib/new-version";

// How often an open, showing page asks whether Komoray was released again (one tiny request; also on coming back to the tab).
const ASK_EVERY = 10 * 60_000;

// A bar at the foot of every page once this tab runs an older Komoray than the server (lib/new-version.ts). It never
// reloads by itself: the AI studio may have a change still waiting to be saved, so the person presses Reload.
export function NewVersion() {
	const [stale, setStale] = useState(false);

	useEffect(() => {
		if (BUILD === "dev") return; // next dev has no fixed build
		let gone = false;
		const ask = () => {
			if (gone || document.visibilityState !== "visible") return;
			void fetch("/api/version", { cache: "no-store" })
				.then((r) => (r.ok ? (r.json() as Promise<{ build?: string }>) : null))
				.then((d) => {
					if (!gone && d?.build && d.build !== "dev" && d.build !== BUILD) setStale(true);
				})
				.catch(() => {});
		};
		// A lazy file that is gone: the surest sign (it can also happen before the next ask).
		const failed = (e: Event) => {
			const error = e instanceof PromiseRejectionEvent ? e.reason : (e as ErrorEvent).error ?? (e as ErrorEvent).message;
			if (isChunkError(error)) setStale(true);
		};
		const timer = setInterval(ask, ASK_EVERY);
		document.addEventListener("visibilitychange", ask);
		window.addEventListener("unhandledrejection", failed);
		window.addEventListener("error", failed);
		return () => {
			gone = true;
			clearInterval(timer);
			document.removeEventListener("visibilitychange", ask);
			window.removeEventListener("unhandledrejection", failed);
			window.removeEventListener("error", failed);
		};
	}, []);

	if (!stale) return null;
	return (
		<div role="status" className="fixed bottom-4 left-1/2 z-[9998] flex max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-3 rounded-xl bg-blue-600 px-4 py-2.5 text-sm text-white shadow-lg">
			<span>A new version of Komoray is ready. Reload to use it.</span>
			<button onClick={() => window.location.reload()} className="shrink-0 rounded-lg bg-white px-3 py-1 font-medium text-blue-700 hover:bg-blue-50">
				Reload
			</button>
		</div>
	);
}
