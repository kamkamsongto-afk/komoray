import { fetchObject } from "@/lib/r2";

// The home page's clips, read piece by piece (HTTP Range): iPhones and iPads won't play a video
// without it, and static files on this site ignore Range. Only these files can be named here.
// All filmed by the coach (20 Nov: no AI-made pictures on the home page). A new cut gets a new name (-v2…),
// since browsers keep these for a week. cutout: the picture on top, the person's matte below (LandingDemos).
const FILES: Record<string, string> = {
	before: "site/home-before-v1.mp4",
	after: "site/home-after-v4.mp4",
	words: "site/home-words-v1.mp4",
	frame: "site/home-frame-v1.mp4",
	cutout: "site/home-cutout-v1.mp4",
	layout: "site/home-layout-v1.mp4",
	zoo: "site/home-zoo-v1.mp4",
	zoom: "site/home-zoom-v2.mp4",
	banner: "site/home-banner-v1.mp4",
	// The features as Komoray made them (coach 5 Dec): 540 px wide, no sound (HomeMedia's FeatureClip).
	fframe: "site/home-fframe-v1.mp4",
	fcutout: "site/home-fcutout-v1.mp4",
	fcutwide: "site/home-fcutwide-v1.mp4",
	flayout: "site/home-flayout-v1.mp4",
	fside: "site/home-fside-v1.mp4",
	fdrop: "site/home-fdrop-v1.mp4",
	fbanner: "site/home-fbanner-v1.mp4",
	fhighlight: "site/home-fhighlight-v1.mp4",
	fpointer: "site/home-fpointer-v1.mp4",
	ftopics: "site/home-ftopics-v1.mp4",
	// TEMPORARY (?fx=smooth2 / smooth3, lib/home-fx.ts): the writing clips with each frame blended with 1 or 2 before it.
	fframe2: "site/home-fframe-v2.mp4",
	fframe3: "site/home-fframe-v3.mp4",
	flayout2: "site/home-flayout-v2.mp4",
	flayout3: "site/home-flayout-v3.mp4",
};

export async function GET(request: Request) {
	const key = FILES[new URL(request.url).searchParams.get("name") ?? ""];
	if (!key) return new Response("Not found", { status: 404 });
	const res = await fetchObject(key, request.headers.get("range"));
	// A range past the end: say how big the file is, so the player can ask again.
	if (res.status === 416) return new Response(null, { status: 416, headers: { "Content-Range": res.headers.get("Content-Range") ?? "bytes */*" } });
	if (!res.ok) return new Response("Not found", { status: 404 });
	const headers = new Headers({ "Cache-Control": "public, max-age=604800", "Accept-Ranges": "bytes" });
	for (const name of ["Content-Type", "Content-Length", "Content-Range", "ETag"]) {
		const value = res.headers.get(name);
		if (value) headers.set(name, value);
	}
	return new Response(res.body, { status: res.status, headers });
}
