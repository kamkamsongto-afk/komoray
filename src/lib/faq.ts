import { getJson } from "./r2";

// The FAQ (coach 4 Dec: the admin adds, changes and removes questions and answers on the site itself). One file in R2,
// site/faq.json, { items }. Only published items show on /faq; a new or imported one starts as a draft.
// The answer is plain text: a blank line starts a new paragraph, a line starting "- " is a bullet, **bold** for a button name.
export const FAQ = { key: "site/faq.json", max: 100, question: 200, answer: 3000, group: 40 };
export type FaqItem = { id: string; group: string; q: string; a: string; published: boolean };

const clean = (text: unknown, most: number) => String(text ?? "").replace(/\r\n?/g, "\n").trim().slice(0, most);

// What the admin sends, checked: the items, or what is wrong. An item needs a question and an answer, even as a draft.
export function readFaq(raw: unknown): { items: FaqItem[] } | { error: string } {
	if (!Array.isArray(raw)) return { error: "items must be a list." };
	if (raw.length > FAQ.max) return { error: `At most ${FAQ.max} questions.` };
	const seen = new Set<string>();
	const items: FaqItem[] = [];
	for (const row of raw as Record<string, unknown>[]) {
		const q = clean(row?.q, FAQ.question).replace(/\n+/g, " ");
		const a = clean(row?.a, FAQ.answer);
		if (!q || !a) return { error: "Every question needs both a question and an answer." };
		const given = typeof row.id === "string" && /^[\w-]{1,64}$/.test(row.id) ? row.id : "";
		const id = given && !seen.has(given) ? given : crypto.randomUUID();
		seen.add(id);
		items.push({ id, group: clean(row.group, FAQ.group).replace(/\n+/g, " ") || "General", q, a, published: row.published === true });
	}
	return { items };
}

export async function loadFaq(): Promise<FaqItem[]> {
	const saved = await getJson<{ items?: unknown }>(FAQ.key).catch(() => null);
	const read = readFaq(saved?.items ?? []);
	return "items" in read ? read.items : [];
}
