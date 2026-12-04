"use client";

import { useEffect, useState } from "react";
import { projectFileSrc } from "@/lib/media-library";

// The same once, as a promise: undefined when it can't be loaded.
export function mediaRatioOf(file: string, media: "image" | "video"): Promise<number | undefined> {
	return new Promise((done) => {
		const src = projectFileSrc(file);
		if (media === "video") {
			const v = document.createElement("video");
			v.preload = "metadata";
			v.muted = true;
			v.onloadedmetadata = () => done(v.videoHeight ? v.videoWidth / v.videoHeight : undefined);
			v.onerror = () => done(undefined);
			v.src = src;
			return;
		}
		const img = new Image();
		img.onload = () => done(img.naturalHeight ? img.naturalWidth / img.naturalHeight : undefined);
		img.onerror = () => done(undefined);
		img.src = src;
	});
}

// A project picture's or clip's width / height, learnt by loading it (agent review 4 Dec: the Size slider goes up to just filling
// its space, which needs the picture's shape). undefined until known, or when there is no file.
export function useMediaRatio(file: string | undefined, media: "image" | "video" | undefined) {
	const [seen, setSeen] = useState<{ file: string; ratio: number } | null>(null);
	useEffect(() => {
		if (!file) return;
		let done = false;
		const keep = (w: number, h: number) => !done && w && h && setSeen({ file, ratio: w / h });
		const src = projectFileSrc(file);
		if (media === "video") {
			const v = document.createElement("video");
			v.preload = "metadata";
			v.muted = true;
			v.onloadedmetadata = () => keep(v.videoWidth, v.videoHeight);
			v.src = src;
			return () => {
				done = true;
				v.removeAttribute("src");
				v.load();
			};
		}
		const img = new Image();
		img.onload = () => keep(img.naturalWidth, img.naturalHeight);
		img.src = src;
		return () => {
			done = true;
		};
	}, [file, media]);
	return seen && seen.file === file ? seen.ratio : undefined;
}
