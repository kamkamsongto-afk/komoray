"use client";

import { useEffect } from "react";

// Click a slider's name and it goes back to its normal value (coach 3 Dec, every tool box). One watcher for all of them,
// like RangeFill: a slider says what its normal value is with data-default, and the click is seen here, so no tool box
// has to wire it up. A slider with no data-default is left alone. The value is put in the way a drag would, so the
// box's own onChange runs (and its own limits and saving with it).

// The one slider that a click on `from` is the name of: the nearest ancestor holding any slider, if it holds exactly one.
function sliderOf(from: Element): HTMLInputElement | null {
	for (let node: Element | null = from; node && node !== document.body; node = node.parentElement) {
		const sliders = node.querySelectorAll<HTMLInputElement>('input[type="range"]');
		if (sliders.length === 0) continue;
		// Only a row's own name: the row is a <label>, or the slider sits right in it. A card with a title and one slider
		// somewhere inside must not reset it when its title is clicked.
		const row = node.tagName === "LABEL" || sliders[0].parentElement === node;
		return row && sliders.length === 1 && sliders[0].dataset.default !== undefined ? sliders[0] : null;
	}
	return null;
}

export function SliderReset() {
	useEffect(() => {
		// Read here, not at the top of the file: the server that prepares the page has no HTMLInputElement.
		const PUT = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
		const onClick = (e: MouseEvent) => {
			const target = e.target;
			if (!(target instanceof Element)) return;
			// The slider itself, a button, a field or a link keep their own click; only plain text is a name.
			if (target.closest('input, button, select, textarea, a, [role="radio"], [role="tab"]')) return;
			const slider = sliderOf(target);
			if (!slider || slider.disabled) return;
			const normal = Number(slider.dataset.default);
			if (!Number.isFinite(normal) || Number(slider.value) === normal) {
				e.preventDefault(); // already normal: the label must not also focus the slider
				return;
			}
			e.preventDefault();
			PUT?.call(slider, String(normal));
			slider.dispatchEvent(new Event("input", { bubbles: true }));
		};
		// Says so when the mouse rests on a name (set once per slider, the page keeps adding them).
		const mark = (node: Node) => {
			if (!(node instanceof Element)) return;
			node.querySelectorAll<HTMLInputElement>('input[type="range"][data-default]').forEach((s) => {
				const holder = s.closest("label");
				if (holder && !holder.title) holder.title = "Click the name to go back to the normal value";
			});
		};
		mark(document.body);
		const watch = new MutationObserver((changes) => changes.forEach((c) => c.addedNodes.forEach(mark)));
		watch.observe(document.body, { subtree: true, childList: true });
		document.addEventListener("click", onClick, true);
		return () => {
			watch.disconnect();
			document.removeEventListener("click", onClick, true);
		};
	}, []);
	return null;
}
