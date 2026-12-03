// What the creator asks Komoray to do with a new video, picked in the window that opens when they drop it
// (components/UploadOptions.tsx). Sent with Find silences, kept in analyze.json, copied into edit.json by the
// callback, and used once when the editor first opens the video. Everything can still be changed in the editor.
//   silences   cut the pauses (off: no cuts; Cut Vibe in the AI studio finds them later)
//   badTakes   Claude reads the script and cuts what it thinks were bad takes (lib/bad-takes.ts)
//   zoom       Auto zoom on (the Brand Kit's kind, else "in") or off
//   subtitles  subtitles drawn on the video, or none
//   audio      Audio optimization on (polish_sound in render.py) or off
//   cutout     Cut person: cut the speaker out (Fast, on their own computer) when the studio first opens. Off unless
//              ticked, and only for plans with Cutout (not Free; coach 27 Nov)
//   kit        which Logo the video starts with (api/brand), when the creator has more than one; none: the starred one
//   template   which Template is put on the video when the studio first opens (api/templates), none: no template
export type UploadOptions = { silences: boolean; badTakes: boolean; zoom: boolean; subtitles: boolean; audio: boolean; cutout: boolean; kit?: string; template?: string };

export type UploadToggle = Exclude<keyof UploadOptions, "kit" | "template">;

export const DEFAULT_OPTIONS: UploadOptions = { silences: true, badTakes: true, zoom: true, subtitles: true, audio: true, cutout: false };

// Anything that isn't a yes or no takes the default, field by field.
export function readOptions(value: unknown): UploadOptions | null {
	if (!value || typeof value !== "object") return null;
	const v = value as Partial<Record<keyof UploadOptions, unknown>>;
	const pick = (k: UploadToggle) => (typeof v[k] === "boolean" ? (v[k] as boolean) : DEFAULT_OPTIONS[k]);
	const kit = (value as { kit?: unknown }).kit;
	const template = (value as { template?: unknown }).template;
	return {
		silences: pick("silences"),
		badTakes: pick("badTakes"),
		zoom: pick("zoom"),
		subtitles: pick("subtitles"),
		audio: pick("audio"),
		cutout: pick("cutout"),
		...(typeof kit === "string" && /^[a-z0-9-]{1,40}$/.test(kit) && { kit }),
		...(typeof template === "string" && /^[0-9a-f-]{36}$/.test(template) && { template }),
	};
}
