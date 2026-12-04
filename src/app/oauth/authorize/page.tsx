"use client";

import { Bot } from "lucide-react";
import { useEffect, useState } from "react";
import { SignInCard } from "@/components/Account";

// The page an AI app (claude.ai, ChatGPT…) opens when the person presses Connect (lib/oauth.ts, coach 4 Dec). Signed in
// with a paid plan, they press Allow: a key named after the app is made (it shows on the AI keys page, where Revoke stops
// it) and they go back to the app. The app's name is whatever it calls itself, so where they go back to is shown too.
type Check = { stop?: string; back?: string; app?: string; goesTo?: string; signedIn?: boolean; email?: string | null; allowed?: boolean; full?: boolean; most?: number };

const box = "flex flex-col gap-4 rounded-2xl border border-foreground/15 p-6";
const plainButton = "rounded-md border border-foreground/20 px-4 py-2 text-sm hover:bg-foreground/5";

export default function AuthorizePage() {
	const [check, setCheck] = useState<Check | null>(null);
	const [failed, setFailed] = useState(false);
	// The app's request as it came (read once; nothing that uses it is drawn before the check is back, so the server's
	// empty first draw matches).
	const [{ params, tried }] = useState(() => {
		const search = new URLSearchParams(typeof window === "undefined" ? "" : window.location.search);
		const again = search.get("tried") === "1";
		search.delete("tried");
		return { params: [...search.entries()], tried: again };
	});

	useEffect(() => {
		const search = new URLSearchParams(params);
		void fetch(`/api/oauth/authorize?${search.toString()}`)
			.then((res) => (res.ok ? (res.json() as Promise<Check>) : null))
			.then((c) => {
				if (c?.back) window.location.replace(c.back);
				else if (c) setCheck(c);
				else setFailed(true);
			})
			.catch(() => setFailed(true));
	}, [params]);

	const answer = (allow: boolean, label: string, primary = false) => (
		<form method="post" action="/api/oauth/authorize" className="contents">
			{params.map(([k, v]) => (
				<input key={k} type="hidden" name={k} value={v} />
			))}
			<input type="hidden" name="decision" value={allow ? "allow" : "deny"} />
			<button type="submit" className={primary ? "rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700" : plainButton}>
				{label}
			</button>
		</form>
	);

	let body;
	if (failed) body = <p className="text-sm text-foreground/70">Komoray couldn&apos;t be reached. Please try again in a moment.</p>;
	else if (!check) body = <p className="text-sm text-foreground/60">Loading…</p>;
	else if (check.stop) body = <p className="text-sm">{check.stop}</p>;
	else if (!check.signedIn) return (
		<main className="font-sans mx-auto flex min-h-screen max-w-md flex-col justify-center gap-6 p-4">
			<SignInCard title={`Sign in to connect ${check.app}`} />
		</main>
	);
	else if (!check.allowed)
		body = (
			<>
				<p className="text-sm">Connecting your own AI comes with a paid plan.</p>
				<div className="flex flex-wrap gap-2">
					<a href="/pricing" className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700">
						See Pricing
					</a>
					{answer(false, "Cancel")}
				</div>
			</>
		);
	else if (check.full)
		body = (
			<>
				<p className="text-sm">
					You have {check.most} AI keys in use. Revoke one you don&apos;t use on{" "}
					<a href="/ai" target="_blank" rel="noreferrer" className="underline">
						AI keys
					</a>
					, then press Try again.
				</p>
				<div className="flex flex-wrap gap-2">
					<button type="button" onClick={() => window.location.reload()} className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700">
						Try again
					</button>
					{answer(false, "Cancel")}
				</div>
			</>
		);
	else
		body = (
			<>
				<p className="text-sm">
					<b className="font-semibold">{check.app}</b> wants to work on your Komoray videos: read their scripts, and add or remove banners and Topics.
				</p>
				<ul className="list-disc pl-5 text-xs text-foreground/70">
					<li>It works inside your plan, and everything it does shows in the AI studio.</li>
					<li>
						It shows as &quot;{check.app}&quot; on{" "}
						<a href="/ai" target="_blank" rel="noreferrer" className="underline">
							AI keys
						</a>
						. Revoke it there to stop it at once.
					</li>
					<li>
						After you allow, you go back to <b className="font-semibold">{check.goesTo}</b>. If you didn&apos;t start this there, press Cancel.
					</li>
				</ul>
				{tried && <p className="text-sm text-amber-600">That didn&apos;t work. Please try again.</p>}
				<div className="flex flex-wrap gap-2">
					{answer(true, "Allow", true)}
					{answer(false, "Cancel")}
				</div>
				<p className="text-xs text-foreground/50">Signed in as {check.email}</p>
			</>
		);

	return (
		<main className="glass-ui g-page font-sans mx-auto flex min-h-screen max-w-md flex-col justify-center gap-6 p-4">
			<section className={box}>
				<h1 className="flex items-center gap-2 text-xl font-semibold">
					<Bot className="h-6 w-6" aria-hidden /> {check?.app && !check.stop ? `Connect ${check.app} to Komoray` : "Connect your AI to Komoray"}
				</h1>
				{body}
			</section>
		</main>
	);
}
