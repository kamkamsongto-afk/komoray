import { accessFor } from "./access";
import { aiGuide, GUIDE_VERSION } from "./ai-guide";
import { AI_PLANS, aiKeyOwner, aiProjects, fingerprint } from "./ai-keys";
import { allCuts, fixedWords, type Fix } from "./edit";
import { readGraphics } from "./graphics";
import { getJson, siblingKey } from "./r2";
import type { Cut } from "./silences";
import { keepSegments, toOutSeconds, totalFrames, FPS } from "./timeline";
import type { Word } from "./transcribe";

// Komoray's connector for a user's own AI (coach 3 Dec): the Model Context Protocol (MCP), as Claude, ChatGPT and others
// speak it, over plain HTTP (JSON-RPC 2.0, one answer per request: the "Streamable HTTP" transport without streaming).
// Written by hand: no new package. Every call: the key is checked by the database (ai_key_owner), the plan is checked
// (paid plans only, as the AI studio's own limits apply), and a few calls a second at most per key.
export const MCP_PROTOCOL = "2025-06-18";
const SERVER = { name: "komoray", title: "Komoray", version: GUIDE_VERSION };
const INSTRUCTIONS = "Komoray is an AI studio for talking-to-camera videos. Before anything else, call komoray_guide: it is always current (Komoray adds looks and tools often) and says how to work. Every time is in seconds of the FINAL video, as read_video gives it.";
export const AI_LIMIT = { perMinute: 60, bodyBytes: 256 * 1024 };

type Rpc = { jsonrpc?: string; id?: string | number | null; method?: string; params?: Record<string, unknown> };
type Answer = { jsonrpc: "2.0"; id: string | number | null; result?: unknown; error?: { code: number; message: string } };

// A key used too often in one minute (in this copy of the Worker: a first guard; a Cloudflare rate rule is the real one).
const recent = new Map<string, number[]>();
function tooFast(id: string) {
	const now = Date.now();
	const times = (recent.get(id) ?? []).filter((t) => now - t < 60_000);
	times.push(now);
	recent.set(id, times);
	if (recent.size > 5000) recent.clear();
	return times.length > AI_LIMIT.perMinute;
}

const TOOLS = [
	{
		name: "komoray_guide",
		title: "Read Komoray's guide",
		description: "How to work with Komoray and every look it has, always current. Call it first, each time you connect.",
		inputSchema: { type: "object", properties: {}, additionalProperties: false },
		annotations: { readOnlyHint: true },
	},
	{
		name: "list_videos",
		title: "List my videos",
		description: "The person's videos on Komoray, newest first: id, file name, when it was uploaded.",
		inputSchema: { type: "object", properties: { most: { type: "integer", minimum: 1, maximum: 100, description: "How many (default 20)" } }, additionalProperties: false },
		annotations: { readOnlyHint: true },
	},
	{
		name: "read_video",
		title: "Read a video",
		description: "A video's script, line by line, each with its time in the final video (silences cut), its length, and what is on it already (banners, Topics lists, pointers, highlights).",
		inputSchema: { type: "object", properties: { video_id: { type: "string", description: "The id from list_videos" } }, required: ["video_id"], additionalProperties: false },
		annotations: { readOnlyHint: true },
	},
];

type Edit = { duration: number; words: Word[]; cuts: Cut[]; deleted?: number[]; fixes?: Fix[]; manual?: { start: number; end: number }[]; keep?: { start: number; end: number }[]; banners?: { text: string; start: number; end: number; kind: string }[]; graphics?: unknown; language?: string };

// The script in lines of about a sentence: a line ends at a pause, at . ? ! or after about 6 seconds.
function scriptOf(edit: Edit) {
	const segments = keepSegments(edit.duration, allCuts(edit));
	const words = fixedWords(edit.words, edit.fixes, undefined, edit.deleted).filter((w) => !w.gone);
	const shown = words.filter((w) => segments.some((s) => w.start * FPS >= s.trim && w.start * FPS < s.trim + s.frames)).map((w) => ({ text: w.text, at: toOutSeconds(w.start, segments), end: toOutSeconds(w.end, segments) }));
	const lines: { at: number; end: number; text: string }[] = [];
	for (const w of shown) {
		const last = lines[lines.length - 1];
		if (last && w.at - last.end < 0.6 && w.at - last.at < 6 && !/[.?!]$/.test(last.text)) {
			last.text += /^[฀-๿]/.test(w.text) && /[฀-๿]$/.test(last.text) ? w.text : ` ${w.text}`;
			last.end = w.end;
		} else lines.push({ at: w.at, end: w.end, text: w.text });
	}
	return { seconds: totalFrames(segments) / FPS, lines };
}

const round = (n: number) => Math.round(n * 10) / 10;
const text = (body: string, isError = false) => ({ content: [{ type: "text", text: body }], ...(isError && { isError: true }) });

async function callTool(name: string, args: Record<string, unknown>, key: string) {
	if (name === "komoray_guide") return text(aiGuide());
	if (name === "list_videos") {
		const most = typeof args.most === "number" ? Math.min(100, Math.max(1, Math.round(args.most))) : 20;
		const videos = await aiProjects(key, most);
		if (!videos.length) return text("No videos yet. Upload one on komoray.com first (My projects → Upload).");
		return text(videos.map((v) => `- id ${v.id} · ${v.filename} · uploaded ${v.created_at.slice(0, 10)}`).join("\n"));
	}
	if (name === "read_video") {
		const id = typeof args.video_id === "string" ? args.video_id.trim() : "";
		if (!/^[0-9a-f-]{36}$/.test(id)) return text("video_id is the id from list_videos.", true);
		const video = (await aiProjects(key, 200)).find((v) => v.id === id);
		if (!video) return text("No video with that id among this person's videos. Call list_videos.", true);
		const edit = await getJson<Edit>(siblingKey(video.video_key, "edit.json"));
		if (!edit) return text("This video's script isn't ready yet. Try again in a minute, or open it on komoray.com.", true);
		const { seconds, lines } = scriptOf(edit);
		const graphics = readGraphics(edit.graphics ?? []) ?? [];
		const on = [
			...(edit.banners ?? []).map((b) => `- banner "${b.text.replace(/\n/g, " / ")}" ${round(b.start)}–${round(b.end)} s`),
			...graphics.map((g) => (g.kind === "topics" ? `- Topics list (${g.layout}): ${g.topics.join(" | ")} ${round(g.start)}–${round(g.end)} s` : `- ${g.kind === "arrow" ? "pointer" : "highlight"} ${round(g.start)}–${round(g.end)} s`)),
		];
		return text(
			[
				`Video ${video.filename} (id ${video.id}), ${round(seconds)} s once its silences are cut${edit.language ? `, spoken in ${edit.language}` : ""}.`,
				"",
				"Script (seconds of the final video):",
				...lines.map((l) => `[${round(l.at)}–${round(l.end)}] ${l.text}`),
				"",
				on.length ? "Already on it:" : "Nothing added on it yet.",
				...on,
			].join("\n"),
		);
	}
	return null;
}

async function answer(rpc: Rpc, key: string): Promise<Answer | null> {
	const id = rpc.id ?? null;
	const ok = (result: unknown): Answer => ({ jsonrpc: "2.0", id, result });
	const fail = (code: number, message: string): Answer => ({ jsonrpc: "2.0", id, error: { code, message } });
	if (rpc.jsonrpc !== "2.0" || typeof rpc.method !== "string") return fail(-32600, "Invalid request");
	if (rpc.id === undefined) return null; // a notification (notifications/initialized…): nothing to answer
	switch (rpc.method) {
		case "initialize":
			return ok({ protocolVersion: MCP_PROTOCOL, capabilities: { tools: { listChanged: false } }, serverInfo: SERVER, instructions: INSTRUCTIONS });
		case "ping":
			return ok({});
		case "tools/list":
			return ok({ tools: TOOLS });
		case "tools/call": {
			const name = typeof rpc.params?.name === "string" ? rpc.params.name : "";
			const args = rpc.params?.arguments && typeof rpc.params.arguments === "object" ? (rpc.params.arguments as Record<string, unknown>) : {};
			try {
				const result = await callTool(name, args, key);
				return result ? ok(result) : fail(-32602, `Unknown tool: ${name}`);
			} catch {
				return ok(text("Komoray couldn't do that just now. Please try again in a moment.", true));
			}
		}
		default:
			return fail(-32601, `Unknown method: ${rpc.method}`);
	}
}

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) => Response.json(body, { status, headers: { "Cache-Control": "no-store", ...headers } });

// The whole door: the key from "Authorization: Bearer kmr_…" or the connector's own address (/api/mcp/kmr_…, for AI apps
// that only take an address), then one JSON-RPC message or a batch of them.
export async function mcpPost(request: Request, keyInPath?: string) {
	const header = request.headers.get("authorization") ?? "";
	const key = (header.match(/^Bearer\s+(\S+)$/i)?.[1] ?? keyInPath ?? "").trim();
	const unauthorized = () => json({ jsonrpc: "2.0", id: null, error: { code: -32001, message: "Komoray: this AI key is wrong or was revoked. Make a new one on komoray.com → AI keys." } }, 401);
	if (!key) return unauthorized();
	const id = await fingerprint(key);
	if (tooFast(id)) return json({ jsonrpc: "2.0", id: null, error: { code: -32002, message: "Komoray: too many requests. Please wait a minute." } }, 429, { "Retry-After": "60" });
	const owner = await aiKeyOwner(key).catch(() => undefined);
	if (owner === undefined) return json({ jsonrpc: "2.0", id: null, error: { code: -32603, message: "Komoray: please try again in a moment." } }, 503);
	if (!owner) return unauthorized();
	const access = await accessFor(owner.email);
	if (!AI_PLANS.includes(access.plan)) return json({ jsonrpc: "2.0", id: null, error: { code: -32003, message: "Komoray: connecting your own AI comes with a paid plan. Upgrade on komoray.com → Pricing." } }, 403);
	const raw = await request.text();
	if (raw.length > AI_LIMIT.bodyBytes) return json({ jsonrpc: "2.0", id: null, error: { code: -32600, message: "Request too large" } }, 413);
	let body: unknown;
	try {
		body = JSON.parse(raw);
	} catch {
		return json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }, 400);
	}
	const many = Array.isArray(body);
	const messages = (many ? (body as unknown[]) : [body]).slice(0, 20) as Rpc[];
	const answers = (await Promise.all(messages.map((m) => answer(m && typeof m === "object" ? m : {}, key)))).filter((a): a is Answer => a !== null);
	if (!answers.length) return new Response(null, { status: 202 });
	return json(many ? answers : answers[0]);
}
