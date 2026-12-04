"use client";

import type { User } from "@supabase/supabase-js";
import { Bot, BookA, FolderOpen, Images, MessageSquare, Plus, Stamp } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { HomeLogo } from "@/components/HomeLogo";
import { useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/browser";

// undefined = still checking, null = signed out.
export function useUser() {
	const [user, setUser] = useState<User | null | undefined>(undefined);
	useEffect(() => {
		const supabase = supabaseBrowser();
		supabase.auth.getUser().then(({ data }) => setUser(data.user));
		const { data } = supabase.auth.onAuthStateChange((_event, session) => setUser(session?.user ?? null));
		return () => data.subscription.unsubscribe();
	}, []);
	return user;
}

export function signInWithGoogle(next = window.location.pathname + window.location.search) {
	const redirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`;
	return supabaseBrowser().auth.signInWithOAuth({ provider: "google", options: { redirectTo } });
}

export function SignInCard({ title = "Sign in to continue" }: { title?: string }) {
	const [busy, setBusy] = useState(false);
	const [failed, setFailed] = useState(false);
	useEffect(() => setFailed(new URLSearchParams(window.location.search).get("signin") === "failed"), []);
	return (
		<div className="flex flex-col items-center gap-4 rounded-2xl border border-foreground/15 p-8 text-center">
			<h2 className="text-xl font-semibold">{title}</h2>
			<p className="text-sm text-foreground/60">Your videos stay private to your account.</p>
			<button
				onClick={() => {
					setBusy(true);
					void signInWithGoogle();
				}}
				disabled={busy}
				className="flex items-center gap-3 rounded-full border border-foreground/20 bg-white px-5 py-2.5 font-medium text-black shadow-sm disabled:opacity-60"
			>
				<svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
					<path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
					<path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
					<path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
					<path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
				</svg>
				{busy ? "Opening Google…" : "Sign in with Google"}
			</button>
			{failed && <p className="text-sm text-red-600">Sign-in didn&apos;t finish. Please try again.</p>}
		</div>
	);
}

// Top bar on signed-in pages: who you are, three places, sign out. Its links are pills with an icon, the page you are on
// picked (coach 2 Dec: these pages in the same look as the AI studio, easy to read at a glance). Coach 4 Dec: the top
// level is only New video, My projects and Connect your AI; My files, My words and My Logo sit in a second row under
// My projects, shown on those four pages. Feedback is a link at the bottom of each page instead (FeedbackLink). The email
// opens Usage: findable, not in the way.
const NAV = [
	["/upload", "New video", Plus],
	["/projects", "My projects", FolderOpen],
	["/ai", "Connect your AI", Bot],
] as const;
const UNDER_PROJECTS = [
	["/files", "My files", Images],
	["/words", "My words", BookA],
	["/brand", "My Logo", Stamp],
] as const;

export function AccountBar({ user }: { user: User }) {
	const here = usePathname();
	const inProjects = here === "/projects" || UNDER_PROJECTS.some(([href]) => href === here);
	const pill = (href: string, name: string, Icon: (typeof NAV)[number][2], picked: boolean, small = false) => (
		<Link key={href} href={href} aria-current={here === href ? "page" : undefined} className={`g-pill inline-flex items-center gap-1.5 rounded-full px-3 py-1 hover:text-foreground ${small ? "text-[13px]" : ""} ${picked ? "font-semibold text-foreground" : ""}`}>
			<Icon className="h-3.5 w-3.5 shrink-0" aria-hidden />
			{name}
		</Link>
	);
	return (
		<div className="flex flex-col gap-2">
			<div className="g-nav flex flex-wrap items-center justify-between gap-2 text-sm text-foreground/70">
				<div className="flex flex-wrap items-center gap-2">
					<span className="mr-2">
						<HomeLogo />
					</span>
					{NAV.map(([href, name, Icon]) => pill(href, name, Icon, href === "/projects" ? inProjects : here === href))}
				</div>
				<div className="flex items-center gap-3">
					<Link href="/usage" title="Your usage: minutes and storage" className="max-w-[12rem] truncate hover:text-foreground hover:underline">
						{user.email}
					</Link>
					<button
						onClick={async () => {
							await supabaseBrowser().auth.signOut();
							window.location.href = "/upload";
						}}
						className="underline hover:text-foreground"
					>
						Sign out
					</button>
				</div>
			</div>
			{inProjects && (
				<div className="flex flex-wrap items-center gap-2 pl-1 text-sm text-foreground/70" aria-label="Under My projects">
					{UNDER_PROJECTS.map(([href, name, Icon]) => pill(href, name, Icon, here === href, true))}
				</div>
			)}
		</div>
	);
}

// Feedback, at the foot of the signed-in pages (coach 2 Dec: out of the top bar).
export function FeedbackLink({ className = "mt-16" }: { className?: string }) {
	return (
		<p className={`${className} text-center text-sm`}>
			<Link href="/feedback" className="g-link inline-flex items-center gap-1.5 text-foreground/60 underline underline-offset-2 hover:text-foreground">
				<MessageSquare className="h-3.5 w-3.5" aria-hidden />
				Feedback
			</Link>
		</p>
	);
}
