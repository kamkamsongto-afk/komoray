"use client";

import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { FAQ, type FaqItem } from "@/lib/faq";
import { FAQ_SEED } from "@/lib/faq-seed";

// The admin's FAQ tab (coach 4 Dec): add, change, reorder and remove questions and answers; only Published ones show on /faq.
// Nothing is saved until Save. Each question has an id of its own so the page can link to it (/faq#id).
export function AdminFaq() {
	const [items, setItems] = useState<FaqItem[] | null>(null);
	const [saved, setSaved] = useState("[]");
	const [busy, setBusy] = useState(false);
	const [note, setNote] = useState("");

	useEffect(() => {
		void fetch("/api/admin/faq")
			.then((res) => (res.ok ? (res.json() as Promise<{ items: FaqItem[] }>) : null))
			.then((data) => {
				setItems(data?.items ?? null);
				setSaved(JSON.stringify(data?.items ?? []));
				if (!data) setNote("Could not load the FAQ. Please try again.");
			})
			.catch(() => setNote("Could not load the FAQ. Please try again."));
	}, []);

	if (!items) return <p className="text-sm text-foreground/60">{note || "Loading…"}</p>;
	const changed = JSON.stringify(items) !== saved;
	const set = (i: number, part: Partial<FaqItem>) => setItems(items.map((x, k) => (k === i ? { ...x, ...part } : x)));
	const move = (i: number, by: number) => {
		const next = [...items];
		[next[i], next[i + by]] = [next[i + by], next[i]];
		setItems(next);
	};
	const groups = [...new Set(items.map((i) => i.group))];

	async function save() {
		setBusy(true);
		setNote("");
		const res = await fetch("/api/admin/faq", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ items }) }).catch(() => null);
		const data = (await res?.json().catch(() => null)) as { items?: FaqItem[]; error?: string } | null;
		setBusy(false);
		if (!res?.ok || !data?.items) return setNote(data?.error ?? "Could not save. Please try again.");
		setItems(data.items);
		setSaved(JSON.stringify(data.items));
		setNote("Saved. The FAQ page shows the published ones now.");
	}

	const add = (more: Omit<FaqItem, "id">[]) => setItems([...items, ...more.map((m) => ({ ...m, id: crypto.randomUUID() }))]);
	const field = "w-full rounded-md border border-foreground/20 bg-background px-2 py-1 text-sm";
	return (
		<div className="flex flex-col gap-4">
			<p className="text-sm text-foreground/70">
				Questions and answers for the <a href="/faq" target="_blank" rel="noreferrer" className="underline">FAQ page</a>. Only <b>Published</b> ones show there; a Draft stays here. In an answer: a blank line starts a new paragraph, a line starting with &quot;- &quot; is a bullet, and **text** is bold (use it for button names).
			</p>
			<div className="flex flex-wrap items-center gap-2">
				<button onClick={() => add([{ group: groups[groups.length - 1] ?? "General", q: "", a: "", published: false }])} disabled={items.length >= FAQ.max} className="inline-flex items-center gap-1.5 rounded-md border border-foreground/20 px-3 py-1.5 text-sm hover:bg-foreground/5 disabled:opacity-40">
					<Plus className="h-4 w-4" aria-hidden /> Add a question
				</button>
				{items.length === 0 && (
					<button onClick={() => add([...FAQ_SEED])} className="rounded-md border border-foreground/20 px-3 py-1.5 text-sm hover:bg-foreground/5">
						Start from the 10 draft questions
					</button>
				)}
				<button onClick={() => void save()} disabled={!changed || busy} className="rounded-md bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-40">
					{busy ? "Saving…" : "Save"}
				</button>
				{changed && <span className="text-sm text-amber-600">Not saved yet</span>}
				{note && <span className="text-sm text-foreground/70">{note}</span>}
			</div>
			<datalist id="faq-groups">
				{groups.map((g) => (
					<option key={g} value={g} />
				))}
			</datalist>
			{items.map((item, i) => (
				<div key={item.id} className={`flex flex-col gap-2 rounded-xl border p-3 ${item.published ? "border-green-600/40" : "border-foreground/15"}`}>
					<div className="flex flex-wrap items-center gap-2">
						<input value={item.group} list="faq-groups" maxLength={FAQ.group} onChange={(e) => set(i, { group: e.target.value })} aria-label="Group" placeholder="Group" className={`${field} max-w-48`} />
						<label className="flex items-center gap-1.5 text-sm">
							<input type="checkbox" checked={item.published} onChange={(e) => set(i, { published: e.target.checked })} />
							{item.published ? "Published" : "Draft"}
						</label>
						<span className="ml-auto flex items-center gap-1">
							<button onClick={() => move(i, -1)} disabled={i === 0} aria-label="Move up" className="rounded-md border border-foreground/20 p-1 hover:bg-foreground/5 disabled:opacity-30">
								<ArrowUp className="h-4 w-4" aria-hidden />
							</button>
							<button onClick={() => move(i, 1)} disabled={i === items.length - 1} aria-label="Move down" className="rounded-md border border-foreground/20 p-1 hover:bg-foreground/5 disabled:opacity-30">
								<ArrowDown className="h-4 w-4" aria-hidden />
							</button>
							<button onClick={() => window.confirm(`Delete "${item.q || "this question"}"?`) && setItems(items.filter((_, k) => k !== i))} aria-label="Delete question" className="rounded-md border border-foreground/20 p-1 hover:bg-foreground/5 hover:text-red-600">
								<Trash2 className="h-4 w-4" aria-hidden />
							</button>
						</span>
					</div>
					<input value={item.q} maxLength={FAQ.question} onChange={(e) => set(i, { q: e.target.value })} aria-label="Question" placeholder="Question" className={`${field} font-medium`} />
					<textarea value={item.a} maxLength={FAQ.answer} rows={4} onChange={(e) => set(i, { a: e.target.value })} aria-label="Answer" placeholder="Answer" className={field} />
				</div>
			))}
		</div>
	);
}
