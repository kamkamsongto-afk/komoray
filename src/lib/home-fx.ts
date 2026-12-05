// TEMPORARY (coach 5 Dec, staging only): switches to turn the home page's effects off one at a time, to find on the coach's
// own computer which one makes the page stutter. ?fx=glow,clips turns those two off; ?fx=all turns them all off.
// Remove this file and its uses once the culprit is found.
export const HOME_FX = ["glow", "ring", "mouse", "scroll", "pin", "tilt", "panel", "anim", "clips", "ticker"] as const;
export type HomeFx = (typeof HOME_FX)[number];

let off: Set<string> | null = null;
export function fxOff(name: HomeFx): boolean {
	if (typeof window === "undefined") return false;
	if (!off) off = new Set((new URLSearchParams(window.location.search).get("fx") ?? "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean));
	return off.has("all") || off.has(name);
}
export const fxOffList = () => HOME_FX.filter((n) => fxOff(n));
