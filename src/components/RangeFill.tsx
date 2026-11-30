"use client";

import { useEffect } from "react";

// The AI studio's sliders draw their own track (app/edit/glass.css), which has no filled part of its own: --v tells each
// one how far along it is. One watcher for all of them, so no tool box has to remember to say it. React writes a
// slider's value to its attribute too, which is how a change from elsewhere (dragging on the video) is seen.
export function RangeFill() {
	useEffect(() => {
		const paint = (slider: HTMLInputElement) => {
			const min = Number(slider.min || 0);
			const max = Number(slider.max || 100);
			slider.style.setProperty("--v", `${max > min ? ((Number(slider.value) - min) / (max - min)) * 100 : 0}%`);
		};
		const paintIn = (node: Node) => {
			if (!(node instanceof Element)) return;
			if (node instanceof HTMLInputElement) {
				if (node.type === "range") paint(node);
				return;
			}
			node.querySelectorAll<HTMLInputElement>('input[type="range"]').forEach(paint);
		};
		paintIn(document.body);
		const watch = new MutationObserver((changes) => {
			for (const change of changes) {
				if (change.type === "childList") change.addedNodes.forEach(paintIn);
				else if (change.target instanceof HTMLInputElement) paintIn(change.target);
			}
		});
		watch.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["value", "min", "max"] });
		const onInput = (e: Event) => paintIn(e.target as Node);
		document.addEventListener("input", onInput, true);
		return () => {
			watch.disconnect();
			document.removeEventListener("input", onInput, true);
		};
	}, []);
	return null;
}
