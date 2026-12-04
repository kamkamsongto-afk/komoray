"use client";

import { Check, Copy } from "lucide-react";
import { useState, type ReactNode } from "react";

// How to put Komoray into each AI app, step by step (coach 3 Dec: he got lost finding the menu and pasting the address,
// so a customer would too). Button names are written as each app shows them; the Claude steps were tried on 3 Dec 2026.
// With a key just made, every address and command has it in already; without one, they show where it goes.

export function CopyButton({ value, label, big }: { value: string; label: string; big?: boolean }) {
	const [done, setDone] = useState(false);
	return (
		<button
			type="button"
			onClick={() => void navigator.clipboard.writeText(value).then(() => setDone(true))}
			className={
				big
					? "inline-flex shrink-0 items-center gap-1.5 rounded-md bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700"
					: "inline-flex shrink-0 items-center gap-1 rounded-md border border-foreground/20 px-2 py-1 text-xs hover:bg-foreground/5"
			}
		>
			{done ? <Check className="h-3.5 w-3.5" aria-hidden /> : <Copy className="h-3.5 w-3.5" aria-hidden />}
			{done ? "Copied" : label}
		</button>
	);
}

const FIRST_MESSAGE = "Use Komoray: read my latest video, then suggest a banner for the hook and a Topics list, using Komoray's looks.";
const APPS = ["Claude", "Claude Code", "ChatGPT", "Codex", "Gemini", "Other"] as const;
type App = (typeof APPS)[number];
// A plain text sign beside each name (coach 3 Dec), not the companies' logos: those need their permission. Each sign is a
// different letter shape from whatever font the device has, so each is scaled to look about the same size.
const MARKS: Partial<Record<App, { sign: string; scale: number }>> = {
	Claude: { sign: "❋", scale: 1 },
	"Claude Code": { sign: "⏣", scale: 1.3 },
	ChatGPT: { sign: "֎", scale: 0.75 },
	Codex: { sign: ">_", scale: 0.8 },
	Gemini: { sign: "✧", scale: 1.1 },
};

function Line({ value, label }: { value: string; label: string }) {
	return (
		<div className="flex items-center gap-2">
			<code className="min-w-0 flex-1 truncate rounded-md bg-foreground/5 px-2 py-1 text-xs">{value}</code>
			<CopyButton value={value} label={label} />
		</div>
	);
}

function Steps({ children }: { children: ReactNode }) {
	return <ol className="flex list-decimal flex-col gap-2 pl-5 text-sm marker:text-foreground/50">{children}</ol>;
}

const b = (s: string) => <b className="font-semibold">{s}</b>;

export function ConnectSteps({ origin, made }: { origin: string; made: string | null }) {
	const [app, setApp] = useState<App>("Claude");
	const key = made ?? "YOUR_KEY";
	const address = `${origin}/api/mcp/${key}`;
	// Claude and ChatGPT sign in with Komoray (OAuth, lib/oauth.ts, coach 4 Dec): the plain address, no key to copy. Komoray
	// makes the app's key itself when the person presses Allow.
	const signIn = app === "Claude" || app === "ChatGPT";
	const plain = `${origin}/api/mcp`;
	const firstMessage = (
		<li>
			Ask it: <span className="italic">&quot;{FIRST_MESSAGE}&quot;</span> <CopyButton value={FIRST_MESSAGE} label="Copy first message" />
		</li>
	);
	return (
		<section className="flex flex-col gap-3 rounded-2xl border border-foreground/15 p-5">
			<h2 className="font-semibold">How to connect</h2>
			{signIn ? (
				<p className="text-xs text-foreground/60">No key needed: {app} asks you to sign in to Komoray and press Allow, and it shows under AI keys.</p>
			) : (
				!made && <p className="text-xs text-foreground/60">Make a key first: then the address and commands below come with your key in, ready to copy.</p>
			)}
			<div className="flex flex-wrap gap-1" role="tablist">
				{APPS.map((a) => (
					<button
						key={a}
						type="button"
						role="tab"
						aria-selected={app === a}
						onClick={() => setApp(a)}
						className={`inline-flex items-center rounded-full px-3 py-1 text-sm ${app === a ? "bg-blue-600 text-white" : "border border-foreground/20 hover:bg-foreground/5"}`}
					>
						{MARKS[a] && (
							<span aria-hidden className="mr-1.5 inline-flex w-4 justify-center font-mono leading-none" style={{ fontSize: `${MARKS[a].scale}em` }}>
								{MARKS[a].sign}
							</span>
						)}
						{a}
					</button>
				))}
			</div>

			{app === "Claude" && (
				<Steps>
					<li>
						<div className="flex flex-wrap items-center gap-2">
							Copy your Komoray address: <CopyButton value={plain} label="Copy address" big />
						</div>
					</li>
					<li>
						On claude.ai: {b("Settings")} → {b("Plugins")} → {b("Browse plugins")} → {b("Add")} → {b("Add custom connector")}.
					</li>
					<li>
						Name it {b("Komoray")}, paste the address, then {b("Continue")}. Leave the sign-in as it is (not {b("No sign in")}), then {b("Add")}.
					</li>
					<li>
						Press {b("Connect")}: Komoray opens. Sign in if it asks, then press {b("Allow")}.
					</li>
					<li>
						Start a new chat, press {b("+")} under the message box and switch {b("Komoray")} on.
					</li>
					{firstMessage}
				</Steps>
			)}

			{app === "ChatGPT" && (
				<Steps>
					<li>
						<div className="flex flex-wrap items-center gap-2">
							Copy your Komoray address: <CopyButton value={plain} label="Copy address" big />
						</div>
					</li>
					<li>
						In ChatGPT&apos;s {b("Settings")}, open {b("Plugins")} (on some plans {b("Apps")}) and add your own, by address. Some plans ask you to turn on {b("Developer mode")} first.
					</li>
					<li>
						Name it {b("Komoray")}, paste the address, and choose {b("OAuth")} for sign-in. Komoray opens: sign in if it asks, then press {b("Allow")}.
					</li>
					<li>In a new chat, turn Komoray on from the tools menu.</li>
					{firstMessage}
				</Steps>
			)}

			{app === "Claude Code" && (
				<Steps>
					<li>
						<div className="flex flex-col gap-1.5">
						Run this in a terminal:
						<Line value={`claude mcp add --transport http komoray ${origin}/api/mcp --header "Authorization: Bearer ${key}"`} label="Copy" />
						</div>
					</li>
					<li>Start Claude Code again, then type {b("/mcp")}: Komoray should be there.</li>
					{firstMessage}
				</Steps>
			)}

			{app === "Codex" && (
				<Steps>
					<li>
						<div className="flex flex-col gap-1.5">
						Keep your key where Codex can read it (Windows; on a Mac or Linux use <code>export KOMORAY_AI_KEY=…</code> in your shell profile):
						<Line value={`setx KOMORAY_AI_KEY "${key}"`} label="Copy" />
						</div>
					</li>
					<li>
						<div className="flex flex-col gap-1.5">
						Open a new terminal and run:
						<Line value={`codex mcp add komoray --url ${origin}/api/mcp --bearer-token-env-var KOMORAY_AI_KEY`} label="Copy" />
						</div>
					</li>
					<li>Start Codex and type {b("/mcp")}: Komoray should be there.</li>
					{firstMessage}
				</Steps>
			)}

			{app === "Gemini" && (
				<Steps>
					<li>
						<div className="flex flex-col gap-1.5">
							Gemini CLI: add this to your <code>~/.gemini/settings.json</code> (inside it if the file is already there):
							<Line value={`{ "mcpServers": { "komoray": { "httpUrl": "${origin}/api/mcp", "headers": { "Authorization": "Bearer ${key}" } } } }`} label="Copy" />
						</div>
					</li>
					<li>Start Gemini CLI again and type {b("/mcp")}: Komoray should be there.</li>
					{firstMessage}
					<li className="text-xs text-foreground/60">The Gemini app on the web and phone can&apos;t add your own tools like this yet, as far as we know.</li>
				</Steps>
			)}

			{app === "Other" && (
				<div className="flex flex-col gap-2 text-sm">
					<p>Any AI app or agent that can use an MCP server (Streamable HTTP) can connect. Use one of these:</p>
					<p className="text-xs text-foreground/70">An address with the key in, for apps that only take an address:</p>
					<Line value={address} label="Copy" />
					<p className="text-xs text-foreground/70">Or the address and a header, for apps that take headers (safer: the key isn&apos;t in the address):</p>
					<Line value={`${origin}/api/mcp`} label="Copy" />
					<Line value={`Authorization: Bearer ${key}`} label="Copy" />
				</div>
			)}
		</section>
	);
}
