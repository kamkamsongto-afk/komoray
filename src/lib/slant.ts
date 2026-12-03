// Slanted words (coach 3 Dec, from Kallaway's "Matter For *Views*"): a word or words of a line drawn in a slanted serif.
// Used by Banners; the twin is slant_parts / SLANT_FONT in modal_app/render.py.

// The slanted words' font: Trirong Italic (Thai and English), as libass finds it on the renderer (Trirong-Italic.ttf), and
// its height in ems (as FONTS in subtitle-style.ts: libass makes the full height the font size).
export const SLANT_FONT = { name: "Trirong", em: 1.734, max: 30 };

// A line cut where its slanted words start and end: their first place in it, found as typed, big or small letters alike where
// that keeps the length. A line with Russian-style letters is left whole (it is drawn in the font that has them).
export function slantParts(line: string, slant: string | undefined): { text: string; slant: boolean }[] {
	const s = (slant ?? "").trim();
	if (!s || /[Ѐ-ԯ]/.test(line)) return [{ text: line, slant: false }];
	const same = line.toLowerCase().length === line.length && s.toLowerCase().length === s.length;
	const at = same ? line.toLowerCase().indexOf(s.toLowerCase()) : line.indexOf(s);
	if (at < 0) return [{ text: line, slant: false }];
	return [
		{ text: line.slice(0, at), slant: false },
		{ text: line.slice(at, at + s.length), slant: true },
		{ text: line.slice(at + s.length), slant: false },
	].filter((p) => p.text);
}
