"use client";

import { Bot, Check, Copy, KeyRound, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { AccountBar, FeedbackLink, SignInCard, useUser } from "@/components/Account";

// Connect your AI (coach 3 Dec): a paying user makes a key, puts Komoray into their own Claude or ChatGPT, and asks it to
// work on their videos (lib/ai-connect.ts). The key shows once; only its first letters are kept to tell keys apart.
type Key = { id: string; name: string; shown: string; created_at: string; last_used_at: string | null };
type Answer = { keys?: Key[]; allowed?: boolean; most?: number; key?: string; error?: string };

function CopyButton({ value, label }: { value: string; label: string }) {
	const [done, setDone] = useState(false);
	return (
		<button
			type="button"
			onClick={() => void navigator.clipboard.writeText(value).then(() => setDone(true))}
			className="inline-flex shrink-0 items-center gap-1 rounded-md border border-foreground/20 px-2 py-1 text-xs hover:bg-foreground/5"
		>
			{done ? <Check className="h-3.5 w-3.5" aria-hidden /> : <Copy className="h-3.5 w-3.5" aria-hidden />}
			{done ? "Copied" : label}
		</button>
	);
}

const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "Never");

export default function AiPage() {
	const user = useUser();
	const [data, setData] = useState<Answer | null>(null);
	const [name, setName] = useState("");
	const [made, setMade] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");

	const ask = useCallback(async (init?: RequestInit, query = "") => {
		setBusy(true);
		setError("");
		const res = await fetch(`/api/ai-keys${query}`, init).catch(() => null);
		const answer = (await res?.json().catch(() => null)) as Answer | null;
		setBusy(false);
		if (!res?.ok || !answer) {
			setError(answer?.error ?? "Could not reach your AI keys. Please try again.");
			return null;
		}
		setData((d) => ({ ...d, ...answer }));
		return answer;
	}, []);
	useEffect(() => {
		if (!user) return;
		void fetch("/api/ai-keys")
			.then((res) => (res.ok ? (res.json() as Promise<Answer>) : null))
			.then((answer) => (answer ? setData(answer) : setError("Could not reach your AI keys. Please try again.")))
			.catch(() => setError("Could not reach your AI keys. Please try again."));
	}, [user]);

	if (user === undefined) return <main className="min-h-screen" />;
	if (user === null)
		return (
			<main className="font-sans mx-auto flex min-h-screen max-w-md flex-col justify-center gap-6 p-4">
				<SignInCard title="Sign in to connect your AI" />
			</main>
		);

	const origin = typeof window === "undefined" ? "" : window.location.origin;
	const keys = data?.keys ?? [];
	return (
		<main className="glass-ui g-page font-sans mx-auto flex min-h-screen max-w-3xl flex-col gap-6 p-4 sm:p-8">
			<AccountBar user={user} />
			<h1 className="flex items-center gap-2 text-3xl font-bold tracking-tight">
				<Bot className="h-7 w-7" aria-hidden /> Connect your AI
			</h1>
			<p className="text-sm text-foreground/70">
				Use the Claude or ChatGPT you already have to work on your Komoray videos: ask it to read a video&apos;s script and suggest banners, Topics lists and more from Komoray&apos;s looks. It works inside your plan, as the AI studio does. You can see and change everything it does in the AI studio.
			</p>

			{data && data.allowed === false && (
				<p className="rounded-lg border border-amber-500/50 bg-amber-500/10 p-3 text-sm">Connecting your own AI comes with a paid plan. See the Pricing page.</p>
			)}

			{made && (
				<section className="flex flex-col gap-3 rounded-2xl border-2 border-blue-600/60 bg-blue-600/5 p-5">
					<h2 className="font-semibold">Your new key: copy it now</h2>
					<p className="text-xs text-foreground/70">It is shown only this once. Keep it like a password: anyone with it can work on your videos. If it is ever shared, revoke it below.</p>
					<div className="flex items-center gap-2">
						<code className="min-w-0 flex-1 truncate rounded-md bg-foreground/5 px-2 py-1 text-sm">{made}</code>
						<CopyButton value={made} label="Copy key" />
					</div>
					<div className="flex flex-col gap-2 text-sm">
						<p className="font-medium">Claude (claude.ai or the Claude app) and ChatGPT: add a custom connector with this address</p>
						<div className="flex items-center gap-2">
							<code className="min-w-0 flex-1 truncate rounded-md bg-foreground/5 px-2 py-1 text-xs">{`${origin}/api/mcp/${made}`}</code>
							<CopyButton value={`${origin}/api/mcp/${made}`} label="Copy address" />
						</div>
						<p className="font-medium">Claude Code, Cursor and others that take a header</p>
						<div className="flex items-center gap-2">
							<code className="min-w-0 flex-1 truncate rounded-md bg-foreground/5 px-2 py-1 text-xs">{`claude mcp add --transport http komoray ${origin}/api/mcp --header "Authorization: Bearer ${made}"`}</code>
							<CopyButton value={`claude mcp add --transport http komoray ${origin}/api/mcp --header "Authorization: Bearer ${made}"`} label="Copy" />
						</div>
						<p className="text-xs text-foreground/60">Then ask your AI: &quot;Read my latest Komoray video and suggest what to add.&quot;</p>
					</div>
					<button type="button" onClick={() => setMade(null)} className="self-start rounded-md border border-foreground/20 px-3 py-1 text-sm hover:bg-foreground/5">
						I&apos;ve copied it
					</button>
				</section>
			)}

			<section className="flex flex-col gap-3 rounded-2xl border border-foreground/15 p-5">
				<h2 className="flex items-center gap-2 font-semibold">
					<KeyRound className="h-4 w-4 text-foreground/60" aria-hidden /> AI keys
				</h2>
				{!data ? (
					<p className="text-sm text-foreground/60">Loading…</p>
				) : keys.length === 0 ? (
					<p className="text-sm text-foreground/60">No keys yet.</p>
				) : (
					<ul className="flex flex-col gap-1.5">
						{keys.map((k) => (
							<li key={k.id} className="flex items-center gap-3 rounded-lg border border-foreground/15 px-3 py-2 text-sm">
								<span className="min-w-0 flex-1 truncate font-medium">{k.name}</span>
								<code className="text-xs text-foreground/60">{k.shown}…</code>
								<span className="hidden text-xs text-foreground/60 sm:inline">Last used {day(k.last_used_at)}</span>
								<button
									type="button"
									disabled={busy}
									onClick={() => window.confirm(`Revoke "${k.name}"? Any AI using it stops working at once.`) && void ask({ method: "DELETE" }, `?id=${k.id}`)}
									className="inline-flex items-center gap-1 rounded-md border border-foreground/20 px-2 py-1 text-xs hover:bg-foreground/5 disabled:opacity-40"
								>
									<Trash2 className="h-3.5 w-3.5" aria-hidden /> Revoke
								</button>
							</li>
						))}
					</ul>
				)}
				{data?.allowed && keys.length < (data.most ?? 5) && (
					<form
						className="flex flex-wrap items-center gap-2"
						onSubmit={(e) => {
							e.preventDefault();
							void ask({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name }) }).then((a) => {
								if (a?.key) {
									setMade(a.key);
									setName("");
								}
							});
						}}
					>
						<input value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder="Name it, e.g. My Claude" aria-label="Key name" className="min-w-0 flex-1 rounded-md border border-foreground/20 bg-background px-2 py-1 text-sm" />
						<button type="submit" disabled={busy} className="rounded-md bg-blue-600 px-3 py-1 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-40">
							Make a key
						</button>
					</form>
				)}
				{error && <p className="text-sm text-amber-600">{error}</p>}
			</section>
			<FeedbackLink />
		</main>
	);
}
