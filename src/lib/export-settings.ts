// Make video's Settings (coach 2 Dec): bitrate, frames per second and the sound's sample rate, each from a list or a
// number typed in. Read the same way by read_export in modal_app/render.py (limits, snapping); left out = the default:
// quality-led bitrate (CRF 21), the 30 fps everything is made at, the sound's own rate.
import { FPS } from "./timeline";

export type ExportSettings = { bitrate?: number; fps?: number; rate?: number };

export const EXPORT = { bitrate: { min: 1, max: 60 }, fps: { min: 10, max: 60 } };
// What AAC (the MP4's sound) can carry; a rate typed in becomes the nearest of these.
export const AAC_RATES = [8000, 11025, 12000, 16000, 22050, 24000, 32000, 44100, 48000, 64000, 88200, 96000];

export const BITRATES = [4, 8, 12, 20, 40]; // Mbps
export const FRAME_RATES = [23.976, 24, 25, 29.97, 30, 50, 59.94, 60];
export const SAMPLE_RATES = [44100, 48000];

const nearest = (list: number[], n: number) => list.reduce((best, r) => (Math.abs(r - n) < Math.abs(best - n) || (Math.abs(r - n) === Math.abs(best - n) && r < best) ? r : best));

// Every setting inside its limits; a default (or nonsense) is left out.
export function readExport(raw: unknown): ExportSettings {
	const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
	const number = (name: string, min: number, max: number) => {
		const n = r[name];
		return typeof n === "number" && Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : undefined;
	};
	const bitrate = number("bitrate", EXPORT.bitrate.min, EXPORT.bitrate.max);
	const fps = number("fps", EXPORT.fps.min, EXPORT.fps.max);
	const rate = number("rate", AAC_RATES[0], AAC_RATES[AAC_RATES.length - 1]);
	return {
		...(bitrate !== undefined && { bitrate: Math.round(bitrate * 10) / 10 }),
		...(fps !== undefined && Math.abs(fps - FPS) >= 1e-3 && { fps: Math.round(fps * 1000) / 1000 }),
		...(rate !== undefined && { rate: nearest(AAC_RATES, rate) }),
	};
}

export const exportChanged = (e: ExportSettings) => e.bitrate !== undefined || e.fps !== undefined || e.rate !== undefined;
