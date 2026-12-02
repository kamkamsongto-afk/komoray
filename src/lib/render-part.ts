// Make this part (coach, 14 Nov): Make video for only a stretch of the final video, to check it quickly.
// A part job has files of its own next to the video, apart from the whole video's: so the whole video made before
// (final.mp4) stays and can still be watched, and the admin pages, which read the whole video's files (render.json,
// final.mp4, render-error.json), never see a part (review 14 Nov: a failed part showed there as a failed video).
// render.py makes a part from the same pieces as the whole video, so it looks exactly like that stretch of it.

export type RenderPart = { start: number; end: number }; // seconds of the final video

export const PART_RENDER = { minSeconds: 1 };

// The files of a job: the record written when it starts, the video, its error and its progress.
export type JobFiles = { job: string; out: string; error: string; progress: string };
export const WHOLE_JOB: JobFiles = { job: "render.json", out: "final.mp4", error: "render-error.json", progress: "render-progress.json" };
export const PART_JOB: JobFiles = { job: "part.json", out: "part.mp4", error: "part-error.json", progress: "part-progress.json" };
// Sound only, as an MP3 (coach 2 Dec, Make video's settings): a job of its own too, so the video made before stays.
export const SOUND_JOB: JobFiles = { job: "sound.json", out: "final.mp3", error: "sound-error.json", progress: "sound-progress.json" };
export const ALL_JOBS = [WHOLE_JOB, PART_JOB, SOUND_JOB];
export const jobFiles = (part: RenderPart | null | undefined, sound = false) => (sound ? SOUND_JOB : part ? PART_JOB : WHOLE_JOB);

// History (lib/render-history.ts): the names of what was made before, which carry what each one is and when.
export const HISTORY_KEPT = 10;

export type MadeKind = "video" | "part" | "sound";
export const CURRENT: Record<MadeKind, JobFiles> = { video: WHOLE_JOB, part: PART_JOB, sound: SOUND_JOB };
export const kindOf = (files: JobFiles): MadeKind => (files.out === PART_JOB.out ? "part" : files.out === SOUND_JOB.out ? "sound" : "video");

const OLDER = /^made-(\d{10,16})-(?:(v)\.mp4|p(\d{1,8})-(\d{1,8})\.mp4|(a)\.mp3)$/;

// An older one's name read back, or null if the name isn't one.
export function readMadeName(file: string): { at: number; kind: MadeKind; part?: RenderPart } | null {
	const m = file.match(OLDER);
	if (!m) return null;
	const at = Number(m[1]);
	if (m[2]) return { at, kind: "video" };
	if (m[5]) return { at, kind: "sound" };
	return { at, kind: "part", part: { start: Number(m[3]) / 10, end: Number(m[4]) / 10 } };
}

export function madeName(kind: MadeKind, at: number, part?: RenderPart) {
	if (kind === "sound") return `made-${at}-a.mp3`;
	if (kind === "part") return `made-${at}-p${Math.round((part?.start ?? 0) * 10)}-${Math.round((part?.end ?? 0) * 10)}.mp4`;
	return `made-${at}-v.mp4`;
}

// A part as the browser sent it (or as part.json has it), inside a final video of `total` seconds; null if it isn't one.
export function readRenderPart(value: unknown, total: number): RenderPart | null {
	if (!value || typeof value !== "object") return null;
	const raw = value as { start?: unknown; end?: unknown };
	const start = Math.max(0, Number(raw.start));
	const end = Math.min(total, Number(raw.end));
	if (!Number.isFinite(start) || !Number.isFinite(end) || end - start < PART_RENDER.minSeconds) return null;
	return { start: Math.round(start * 1000) / 1000, end: Math.round(end * 1000) / 1000 };
}
