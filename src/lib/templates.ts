// Templates (coach 18 and 26 Nov, changed 2 Dec): a video's look, saved from a finished video to put on another one. It
// keeps the subtitle look and font, the shape and sound, and what sits on the timeline with its times: Banners, Frame Me,
// Layout, Point Out and Topics. Never the script, the cuts, Cutout, the zoom (that follows what each clip says) or the
// logo (that is the Logo, apart). Pictures, clips and fonts are My files, pointed at by id, so a template outlives its
// video. When one is put on a video, each kind can be taken or left (TemplateParts).
// No server imports here: the server (api/templates) and the editor both use it.
import { type Banner, readBanners } from "./banners";
import { type FrameMe, readFrames } from "./frame-me";
import { type Graphic, readGraphics } from "./graphics";
import { readLayouts, type VideoLayout } from "./layout";
import { MY_REF, refId } from "./my-files";
import { fontMetrics, readStyle, type SubtitleStyle, withShapeAndSound, withSubtitleLook, withoutLogoAndZoom, DEFAULT_STYLE } from "./subtitle-style";
import { roomId } from "./topics";

export type TemplateLook = { style: SubtitleStyle; banners: Banner[]; frames: FrameMe[]; layouts: VideoLayout[]; graphics: Graphic[] };
// seconds: how long the video it was saved from runs once cut, which says what sat at its end (fitLook).
export type Template = { id: string; name: string; at: string; updatedAt: string; seconds: number; look: TemplateLook };
// What the list shows. locked: past the plan's count (kept, to delete or rename, but not to use until upgrading).
export type TemplateCard = Pick<Template, "id" | "name" | "at" | "updatedAt"> & { shape: SubtitleStyle["format"]; banners: number; frames: number; layouts: number; graphics: number; locked: boolean };
// What couldn't come along: pictures and clips (kept in one video only, or deleted) and own fonts.
export type LeftOut = { files: number; fonts: number };

export const TEMPLATE = {
	maxName: 40,
	tail: 3, // an item ending this close to the end of the video belongs to the end
	head: 0.5, // starting this close to the start, and ending at the end: it runs through the whole video
	shortest: 0.5, // an item left with less than this on a shorter video is left out
};

export const cleanTemplateName = (name: unknown) => (typeof name === "string" ? name.replace(/[\n\r\t]/g, " ").trim().slice(0, TEMPLATE.maxName) : "");

// A look as sent by a browser or kept in R2, checked field by field. The logo and the zoom are put back to what a new
// video has (a template saved before 2 Dec still carries them; they are never used), splits and spots belong to one
// video's words.
export function readLook(value: unknown): TemplateLook | null {
	if (!value || typeof value !== "object") return null;
	const v = value as { style?: unknown; banners?: unknown; frames?: unknown; layouts?: unknown; graphics?: unknown };
	const style = withoutLogoAndZoom(readStyle(v.style));
	const banners = readBanners(v.banners ?? []);
	const frames = readFrames(v.frames ?? []);
	const layouts = readLayouts(v.layouts ?? []);
	const graphics = readGraphics(v.graphics ?? []);
	return banners && frames && layouts && graphics ? { style, banners, frames, layouts, graphics } : null;
}

// The look with only what can be shown on any video of theirs. file: a My files picture or clip that is there (by its
// reference name); font: a My files id that is there and open on their plan. A banner without its picture goes; Frame Me
// and Layout stay, without it (blurred background, colour). A font that can't be used is Kanit.
export function usableLook(look: TemplateLook, has: { file: (name: string) => boolean; font: (id: string) => boolean }): { look: TemplateLook; left: LeftOut } {
	const left: LeftOut = { files: 0, fonts: 0 };
	const fileThere = (name: string) => MY_REF.test(name) && !!refId(name) && has.file(name);
	const fontGone = (item: { font?: string; ownFont?: { file?: string } }) => {
		const gone = item.font === "own" && !!item.ownFont?.file && !has.font(item.ownFont.file);
		if (gone) left.fonts += 1;
		return gone;
	};
	const style = { ...look.style };
	if (fontGone(style)) {
		style.font = "kanit";
		delete style.ownFont;
	}
	const banners = look.banners.flatMap((b): Banner[] => {
		if (b.kind === "file") {
			if (b.file && fileThere(b.file)) return [b];
			left.files += 1;
			return [];
		}
		if (!fontGone(b)) return [b];
		const { ownFont, ...rest } = b;
		void ownFont;
		return [{ ...rest, font: "kanit" }];
	});
	const frames = look.frames.map((f): FrameMe => {
		if (!f.file || fileThere(f.file)) return f;
		left.files += 1;
		// Everything that belongs to the picture goes with it; the frame itself stays.
		const rest: FrameMe = { ...f, back: f.back === "file" ? "blur" : f.back };
		for (const key of ["file", "media", "volume", "muted", "clipFrom", "backMotion", "backAmount", "backSpeed", "backSize", "backX", "backY", "backRotate"] as const) delete (rest as Record<string, unknown>)[key];
		return rest;
	});
	const layouts = look.layouts.map((l): VideoLayout => {
		if (!l.file || fileThere(l.file)) return l;
		left.files += 1;
		const rest: VideoLayout = { ...l };
		for (const key of ["file", "media", "volume", "muted", "clipFrom", "fileSize", "fileZoom", "fileX", "fileY", "fileRotate", "fileMotion", "fileMotionZoom", "fileMotionSpeed"] as const) delete (rest as Record<string, unknown>)[key];
		return rest;
	});
	// A Topics list in an own font that can't be used is in Kanit; the arrows and lines hold no files.
	const graphics = look.graphics.map((g): Graphic => {
		if (g.kind !== "topics" || !fontGone(g)) return g;
		const { ownFont, ...rest } = g;
		void ownFont;
		return { ...rest, font: "kanit" };
	});
	return { look: { style, banners, frames, layouts, graphics }, left };
}

const round = (n: number) => Math.round(n * 100) / 100;

// When an item shows on a video of `to` seconds, taken from one of `from` seconds (coach 26 Nov: what sits at the end
// sticks to the new end). Through the whole video: still the whole video. Ending near the end: the same length, as far
// from the new end. Anything else: the same time from the start, cut at the end. null: no room for it.
export function fitTimes(item: { start: number; end: number }, from: number, to: number): { start: number; end: number } | null {
	const after = Math.max(0, from - item.end);
	let { start, end } = item;
	if (after <= TEMPLATE.tail) {
		end = to - after;
		if (item.start > TEMPLATE.head) start = end - (item.end - item.start);
	}
	start = round(Math.max(0, start));
	end = round(Math.min(to, end));
	return end - start >= Math.min(TEMPLATE.shortest, item.end - item.start) - 0.001 && end > start ? { start, end } : null;
}

// The whole look on a video of `to` seconds. dropped: how many items had no room.
export function fitLook(look: TemplateLook, from: number, to: number): { look: TemplateLook; dropped: number } {
	let dropped = 0;
	const fit = <T extends { start: number; end: number }>(items: T[]) =>
		items.flatMap((item) => {
			const times = fitTimes(item, from, to);
			if (!times) dropped += 1;
			return times ? [{ ...item, ...times }] : [];
		});
	return { look: { style: look.style, banners: fit(look.banners), frames: fit(look.frames), layouts: fit(look.layouts), graphics: fit(look.graphics) }, dropped };
}

// Which kinds of a template are put on a video (coach 2 Dec: all, or only some). style: the subtitle look and font;
// shape: the video's shape, the subtitles' height and the sound setting.
export type TemplateParts = { style: boolean; shape: boolean; banners: boolean; frames: boolean; layouts: boolean; graphics: boolean };
export const ALL_PARTS: TemplateParts = { style: true, shape: true, banners: true, frames: true, layouts: true, graphics: true };

// A Frame Me item that belongs to a Topics list (Make room): it goes and comes with its list, not with the other frames.
export const isRoom = (frame: { id: string }, graphics: Graphic[]) => graphics.some((g) => g.kind === "topics" && roomId(g) === frame.id);

// The same look with ids of its own, so a video takes them as new items. A Make room frame keeps its link to its list.
export function renewIds(look: TemplateLook): TemplateLook {
	const graphics = look.graphics.map((g) => ({ ...g, id: crypto.randomUUID() }));
	const rooms = new Map(look.graphics.flatMap((g, i) => (g.kind === "topics" ? [[roomId(g), roomId(graphics[i])] as const] : [])));
	const fresh = <T extends { id: string }>(items: T[]) => items.map((item) => ({ ...item, id: crypto.randomUUID() }));
	return { style: look.style, banners: fresh(look.banners), frames: look.frames.map((f) => ({ ...f, id: rooms.get(f.id) ?? crypto.randomUUID() })), layouts: fresh(look.layouts), graphics };
}

// A template put on a video: only the kinds in `parts` change, each replacing what the video had of that kind; the rest
// of the video stays. from / to: how long the template's video and this one run (what sat at the end goes to the new
// end). thai: this video is in Thai, so a font with no Thai letters is Kanit. dropped: items that had no room.
export function putTemplateOn(video: TemplateLook, template: TemplateLook, parts: TemplateParts, from: number, to: number, thai: boolean): { look: TemplateLook; dropped: number } {
	const { look: fitted, dropped } = fitLook(template, from, to);
	const theirs = renewIds(fitted);
	let style = video.style;
	if (parts.style) style = withSubtitleLook(style, theirs.style);
	if (parts.shape) style = withShapeAndSound(style, theirs.style);
	if (parts.style && thai && !fontMetrics(style).thai) style = { ...style, font: DEFAULT_STYLE.font, ownFont: undefined };
	const split = (look: TemplateLook) => ({ rooms: look.frames.filter((f) => isRoom(f, look.graphics)), plain: look.frames.filter((f) => !isRoom(f, look.graphics)) });
	const mine = split(video);
	const their = split(theirs);
	return {
		look: {
			style,
			banners: parts.banners ? theirs.banners : video.banners,
			frames: [...(parts.frames ? their.plain : mine.plain), ...(parts.graphics ? their.rooms : mine.rooms)],
			layouts: parts.layouts ? theirs.layouts : video.layouts,
			graphics: parts.graphics ? theirs.graphics : video.graphics,
		},
		dropped,
	};
}

// What to say about the things that didn't come along, or "".
export function leftOutText(left: LeftOut, dropped = 0) {
	return [
		dropped ? `${dropped} item${dropped > 1 ? "s" : ""} didn't fit this shorter video.` : "",
		left.files ? `${left.files} picture${left.files > 1 ? "s or clips aren't" : " or clip isn't"} included: not in My files (deleted, or uploaded to one video before My files).` : "",
		left.fonts ? "A font you can't use here is now the standard font." : "",
	]
		.filter(Boolean)
		.join(" ");
}
