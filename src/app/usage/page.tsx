"use client";

import { Clock, HardDrive } from "lucide-react";
import { useEffect, useState } from "react";
import { AccountBar, FeedbackLink, SignInCard, useUser } from "@/components/Account";
import type { AccessStatus } from "@/lib/access";
import { shortDate } from "@/lib/plans";

// Usage (coach 2 Dec): the minutes and the storage used and left, in one place that can be found (the account's email
// in the top bar) without being in the way: seeing it every day could push people to use up minutes, or to think the
// plan isn't worth it.
type Storage = { used: number; files: number; storageGb: number | null };
const GB = 1024 ** 3;
const size = (bytes: number) => (bytes >= GB ? `${(bytes / GB).toFixed(1)} GB` : bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(0, Math.round(bytes / 1024))} KB`);

function Bar({ used, of, label }: { used: number; of: number; label: string }) {
	const share = of > 0 ? Math.min(100, Math.max(0, (used / of) * 100)) : 0;
	return (
		<div className="g-groove h-2.5 w-full overflow-hidden rounded-full bg-foreground/10" role="progressbar" aria-label={label} aria-valuenow={Math.round(share)}>
			<div className="h-full rounded-full bg-blue-600" style={{ width: `${share}%` }} />
		</div>
	);
}

export default function UsagePage() {
	const user = useUser();
	const [access, setAccess] = useState<AccessStatus | null>(null);
	const [storage, setStorage] = useState<Storage | null>(null);
	useEffect(() => {
		if (!user) return;
		void fetch("/api/access")
			.then((res) => (res.ok ? (res.json() as Promise<AccessStatus>) : null))
			.then((data) => data && setAccess(data))
			.catch(() => {});
		void fetch("/api/storage")
			.then((res) => (res.ok ? (res.json() as Promise<Storage>) : null))
			.then((data) => data && setStorage(data))
			.catch(() => {});
	}, [user]);

	if (user === undefined) return <main className="min-h-screen" />;
	if (user === null)
		return (
			<main className="font-sans mx-auto flex min-h-screen max-w-md flex-col justify-center gap-6 p-4">
				<SignInCard title="Sign in to see your usage" />
			</main>
		);

	const minutes = access?.monthly ?? (access ? { used: access.used, limit: access.limit, left: access.left } : null);
	return (
		<main className="glass-ui g-page font-sans mx-auto flex min-h-screen max-w-3xl flex-col gap-6 p-4 sm:p-8">
			<AccountBar user={user} />
			<h1 className="text-3xl font-bold tracking-tight">Usage</h1>

			<section className="flex flex-col gap-3 rounded-2xl border border-foreground/15 p-5">
				<h2 className="flex items-center gap-2 font-semibold">
					<Clock className="h-4 w-4 text-foreground/60" aria-hidden /> Minutes
				</h2>
				{!access ? (
					<p className="text-sm text-foreground/60">Loading…</p>
				) : access.unlimited ? (
					<p className="text-sm text-foreground/70">No limit on your account.</p>
				) : minutes ? (
					<>
						<p className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
							<span>
								<span className="text-lg font-semibold tabular-nums">{minutes.used}</span> of {minutes.limit} minutes used
							</span>
							<span className="tabular-nums text-foreground/70">{minutes.left} left</span>
						</p>
						<Bar used={minutes.used} of={minutes.limit} label="Minutes used" />
						<p className="text-xs text-foreground/60">
							{access.monthly
								? access.monthly.last
									? `Your plan ends ${shortDate(access.monthly.resetsAt)}.`
									: access.monthly.waiting
										? "New minutes open once your payment is confirmed."
										: `New minutes on ${shortDate(access.monthly.resetsAt)}.`
								: "Beta minutes."}
							{access.extra?.left ? ` Plus ${access.extra.left} Extra minutes.` : ""} A video counts its length when it is listened to. Up to {access.perVideo} minutes and {access.maxGb} GB a video.
						</p>
					</>
				) : null}
			</section>

			<section className="flex flex-col gap-3 rounded-2xl border border-foreground/15 p-5">
				<h2 className="flex items-center gap-2 font-semibold">
					<HardDrive className="h-4 w-4 text-foreground/60" aria-hidden /> Storage
				</h2>
				{!storage ? (
					<p className="text-sm text-foreground/60">Loading…</p>
				) : (
					<>
						<p className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
							<span>
								<span className="text-lg font-semibold tabular-nums">{size(storage.used)}</span> used
								{storage.storageGb !== null && ` of ${storage.storageGb} GB`}
							</span>
							<span className="tabular-nums text-foreground/70">{storage.storageGb === null ? "No limit during the beta" : `${size(Math.max(0, storage.storageGb * GB - storage.used))} left`}</span>
						</p>
						{storage.storageGb !== null && <Bar used={storage.used} of={storage.storageGb * GB} label="Storage used" />}
						<p className="text-xs text-foreground/60">
							Videos and what was made from them {size(Math.max(0, storage.used - storage.files))} · My files {size(storage.files)}. See them in My projects and My files.
						</p>
					</>
				)}
			</section>
			<a href="/ai" className="self-start text-sm text-blue-600 underline underline-offset-2 hover:text-blue-700">Connect your own AI (Claude, ChatGPT) to Komoray</a>
			<FeedbackLink />
		</main>
	);
}
