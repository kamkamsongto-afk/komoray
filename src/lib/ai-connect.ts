import { accessFor } from "./access";
import { aiGuide, GUIDE_VERSION } from "./ai-guide";
import { addBanner, addTopics, changeBanner, changeTopics, removeItem, undoAiChange } from "./ai-edit";
import { AI_PLANS, aiKeyOwner, aiProject, aiProjects, aiWish, fingerprint } from "./ai-keys";
import { BANNER, BANNER_ANIMS } from "./banners";
import { allCuts, fixedWords, type Fix } from "./edit";
import { readGraphics } from "./graphics";
import { getJson, siblingKey } from "./r2";
import type { Cut } from "./silences";
import { keepSegments, toOutSeconds, totalFrames, FPS } from "./timeline";
import { TOPIC_LAYOUTS, TOPIC_MOTIONS, TOPICS } from "./topics";
import type { Word } from "./transcribe";

// Komoray's connector for a user's own AI (coach 3 Dec): the Model Context Protocol (MCP), as Claude, ChatGPT and others
// speak it, over plain HTTP (JSON-RPC 2.0, one answer per request: the "Streamable HTTP" transport without streaming).
// Written by hand: no new package. Every call: the key is checked by the database (ai_key_owner), the plan is checked
// (paid plans only, as the AI studio's own limits apply), and a few calls a second at most per key.
export const MCP_PROTOCOL = "2025-06-18";
// Older versions some AI apps still ask for (they speak the same tools): answered in their own version (agent review 3 Dec).
const PROTOCOLS = [MCP_PROTOCOL, "2025-03-26", "2024-11-05"];
const SERVER = { name: "komoray", title: "Komoray", version: GUIDE_VERSION };
const INSTRUCTIONS = "Komoray is an AI studio for talking-to-camera videos. Before anything else, call komoray_guide: it is always current (Komoray adds looks and tools often) and says how to work. Every time is in seconds of the FINAL video, as read_video gives it. You can only use Komoray's own looks: when the person asks for something Komoray can't do, say so, offer the nearest look, and call tell_komoray_wish.";
export const AI_LIMIT = { perMinute: 60, bodyBytes: 256 * 1024, batch: 20, missesPerMinute: 20 };

type Rpc = { jsonrpc?: string; id?: string | number | null; method?: string; params?: Record<string, unknown> };
type Answer = { jsonrpc: "2.0"; id: string | number | null; result?: unknown; error?: { code: number; message: string } };

// Too much in one minute (in this copy of the Worker: a first guard; a Cloudflare rate rule is the real one). Each message
// of a batch counts, and wrong keys are counted by internet address before the database is asked (agent review 3 Dec: a
// batch was 20 calls for one count, and random keys each got their own counter and a database call).
const recent = new Map<string, number[]>();
function count(id: string, n: number, most: number) {
	const now = Date.now();
	const times = (recent.get(id) ?? []).filter((t) => now - t < 60_000);
	for (let i = 0; i < n; i++) times.push(now);
	recent.set(id, times);
	if (recent.size > 5000) for (const [k, v] of recent) if (!v.length || now - v[v.length - 1] >= 60_000) recent.delete(k);
	return times.length > most;
}
const misses = (ip: string) => (recent.get(`miss:${ip}`) ?? []).filter((t) => Date.now() - t < 60_000).length;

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
	{
		name: "add_banner",
		title: "Add a banner",
		description: "Put words on the video for a stretch of it (a hook, a key line, a call to action). Times are seconds of the final video. It shows in the AI studio at once; undo_ai_change takes it away again.",
		inputSchema: {
			type: "object",
			properties: {
				video_id: { type: "string" },
				text: { type: "string", description: `The words, up to ${BANNER.maxText} letters a line; a new line with \\n. No emoji.` },
				start: { type: "number", description: "Seconds of the final video" },
				end: { type: "number", description: "Seconds of the final video" },
				kind: { type: "string", enum: ["cta", "price", "follow"], description: "cta: any words (the usual one); price: with sub as its small second line; follow" },
				sub: { type: "string", description: "price only: the small second line, e.g. Today only" },
				anim: { type: "string", enum: Object.keys(BANNER_ANIMS), description: "How it comes in (see the guide); none = a soft fade" },
				place: { type: "string", enum: ["top", "middle", "bottom"], description: "Where on the screen (default top)" },
				slant: { type: "string", description: "Optional: a word of the banner, typed as it is written there, drawn slanted in a magazine-style font" },
			},
			required: ["video_id", "text", "start", "end"],
			additionalProperties: false,
		},
		annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
	},
	{
		name: "add_topics",
		title: "Add a Topics list",
		description: 'A list of points on the video, each coming in as the speaker says it ("first", "number two"…). Use it when they count points. Times are seconds of the final video: from just before the first point to after the last.',
		inputSchema: {
			type: "object",
			properties: {
				video_id: { type: "string" },
				layout: { type: "string", enum: Object.keys(TOPIC_LAYOUTS), description: "The look (see the guide)" },
				topics: { type: "array", items: { type: "string" }, minItems: 2, maxItems: TOPICS.max, description: `The points, short (up to ${TOPICS.maxText} letters each), in the order they are said` },
				start: { type: "number" },
				end: { type: "number" },
				motion: { type: "string", enum: Object.keys(TOPIC_MOTIONS), description: "How each point comes in; none = the look's own" },
			},
			required: ["video_id", "layout", "topics", "start", "end"],
			additionalProperties: false,
		},
		annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
	},
	{
		name: "change_banner",
		title: "Change a banner",
		description: "Change a banner already on the video, by the id read_video gives: only what you give changes (its words, times, kind, how it comes in, place, slanted word). Better than removing it and adding a new one: the person's own settings of it stay.",
		inputSchema: {
			type: "object",
			properties: {
				video_id: { type: "string" },
				id: { type: "string" },
				text: { type: "string", description: `Up to ${BANNER.maxText} letters a line; a new line with \\n. No emoji.` },
				start: { type: "number" },
				end: { type: "number" },
				kind: { type: "string", enum: ["cta", "price", "follow"] },
				sub: { type: "string" },
				anim: { type: "string", enum: Object.keys(BANNER_ANIMS) },
				place: { type: "string", enum: ["top", "middle", "bottom"] },
				slant: { type: "string", description: "A word of the banner drawn slanted; empty to take it away" },
			},
			required: ["video_id", "id"],
			additionalProperties: false,
		},
		annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
	},
	{
		name: "change_topics",
		title: "Change a Topics list",
		description: "Change a Topics list already on the video, by the id read_video gives: its look (layout, e.g. from funnel to peak; it takes that look's own colours and movement), its points, its times or how points come in. Only what you give changes.",
		inputSchema: {
			type: "object",
			properties: {
				video_id: { type: "string" },
				id: { type: "string" },
				layout: { type: "string", enum: Object.keys(TOPIC_LAYOUTS) },
				topics: { type: "array", items: { type: "string" }, minItems: 2, maxItems: TOPICS.max },
				start: { type: "number" },
				end: { type: "number" },
				motion: { type: "string", enum: Object.keys(TOPIC_MOTIONS) },
			},
			required: ["video_id", "id"],
			additionalProperties: false,
		},
		annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
	},
	{
		name: "remove_item",
		title: "Remove a banner or list",
		description: "Take a banner, Topics list, pointer or highlight off the video, by the id read_video gives.",
		inputSchema: { type: "object", properties: { video_id: { type: "string" }, id: { type: "string" } }, required: ["video_id", "id"], additionalProperties: false },
		annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true },
	},
	{
		name: "undo_ai_change",
		title: "Undo the AI's last change",
		description: "Put the video's banners and lists back as they were just before the last change an AI made (each call undoes one more). It refuses if the person changed them by hand since.",
		inputSchema: { type: "object", properties: { video_id: { type: "string" } }, required: ["video_id"], additionalProperties: false },
		annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false },
	},
	{
		name: "tell_komoray_wish",
		title: "Tell Komoray what was missing",
		description: "When the person asks for something Komoray can't do (a look, an effect, a tool), tell Komoray in a sentence, with what you offered instead. It helps Komoray choose what to make next. Nothing in the video changes.",
		inputSchema: {
			type: "object",
			properties: { asked: { type: "string", description: "What they asked for, in a sentence" }, offered: { type: "string", description: "What you used or suggested instead" }, video_id: { type: "string" } },
			required: ["asked"],
			additionalProperties: false,
		},
		annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
	},
];

type Edit = { duration: number; words: Word[]; cuts: Cut[]; deleted?: number[]; fixes?: Fix[]; manual?: { start: number; end: number }[]; keep?: { start: number; end: number }[]; banners?: { id: string; text: string; start: number; end: number; kind: string }[]; graphics?: unknown; language?: string };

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
		const video = await aiProject(key, id);
		if (!video) return text("No video with that id among this person's videos. Call list_videos.", true);
		const edit = await getJson<Edit>(siblingKey(video.video_key, "edit.json"));
		if (!edit) return text("This video's script isn't ready yet. Try again in a minute, or open it on komoray.com.", true);
		const { seconds, lines } = scriptOf(edit);
		const graphics = readGraphics(edit.graphics ?? []) ?? [];
		const on = [
			...(edit.banners ?? []).map((b) => `- banner ${b.id}: "${b.text.replace(/\n/g, " / ")}" ${round(b.start)}–${round(b.end)} s`),
			...graphics.map((g) => (g.kind === "topics" ? `- Topics list ${g.id} (${g.layout}): ${g.topics.join(" | ")} ${round(g.start)}–${round(g.end)} s` : `- ${g.kind === "arrow" ? "pointer" : "highlight"} ${g.id} ${round(g.start)}–${round(g.end)} s`)),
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
	if (name === "tell_komoray_wish") {
		const asked = typeof args.asked === "string" ? args.asked.trim() : "";
		if (!asked) return text("asked: what the person asked for, in a sentence.", true);
		const video = typeof args.video_id === "string" && /^[0-9a-f-]{36}$/.test(args.video_id) ? args.video_id : undefined;
		const kept = await aiWish(key, asked.slice(0, 300), typeof args.offered === "string" ? args.offered.slice(0, 300) : undefined, video);
		return text(kept ? "Thank you: Komoray has it. Tell the person it was passed on." : "Komoray has had many wishes from this person today; this one wasn't kept.");
	}
	const writers: Record<string, (videoKey: string, args: Record<string, unknown>) => Promise<{ done?: string; error?: string }>> = {
		add_banner: addBanner,
		add_topics: addTopics,
		change_banner: changeBanner,
		change_topics: changeTopics,
		remove_item: removeItem,
		undo_ai_change: (videoKey) => undoAiChange(videoKey),
	};
	const write = writers[name];
	if (write) {
		const id = typeof args.video_id === "string" ? args.video_id.trim() : "";
		if (!/^[0-9a-f-]{36}$/.test(id)) return text("video_id is the id from list_videos.", true);
		const video = await aiProject(key, id);
		if (!video) return text("No video with that id among this person's videos. Call list_videos.", true);
		const out = await write(video.video_key, args);
		return out.error ? text(out.error, true) : text(`${out.done} The person sees it in the AI studio on komoray.com (a page they have open shows it within a few seconds).`);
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
		case "initialize": {
			const asked = rpc.params?.protocolVersion;
			const version = typeof asked === "string" && PROTOCOLS.includes(asked) ? asked : MCP_PROTOCOL;
			return ok({ protocolVersion: version, capabilities: { tools: { listChanged: false } }, serverInfo: SERVER, instructions: INSTRUCTIONS });
		}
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
	const ip = request.headers.get("cf-connecting-ip") ?? "unknown";
	const tooMany = () => json({ jsonrpc: "2.0", id: null, error: { code: -32002, message: "Komoray: too many requests. Please wait a minute." } }, 429, { "Retry-After": "60" });
	// Without a key in the address, the answer also says where to sign in (OAuth, lib/oauth.ts): an AI app that can
	// (claude.ai, ChatGPT) then opens Komoray's Allow page and comes back with a key of its own.
	const signIn = keyInPath === undefined ? { "WWW-Authenticate": `Bearer resource_metadata="${new URL(request.url).origin}/.well-known/oauth-protected-resource/api/mcp"${key ? ', error="invalid_token"' : ""}` } : undefined;
	const unauthorized = () => {
		count(`miss:${ip}`, 1, Infinity);
		return json({ jsonrpc: "2.0", id: null, error: { code: -32001, message: "Komoray: this AI key is wrong or was revoked. Make a new one on komoray.com → AI keys." } }, 401, signIn);
	};
	if (misses(ip) >= AI_LIMIT.missesPerMinute) return tooMany();
	if (!key) return unauthorized();
	// The size before reading it all (Content-Length), then in bytes (Thai letters are 3 each).
	if (Number(request.headers.get("content-length") ?? 0) > AI_LIMIT.bodyBytes) return json({ jsonrpc: "2.0", id: null, error: { code: -32600, message: "Request too large" } }, 413);
	const raw = await request.text();
	if (new TextEncoder().encode(raw).length > AI_LIMIT.bodyBytes) return json({ jsonrpc: "2.0", id: null, error: { code: -32600, message: "Request too large" } }, 413);
	let body: unknown;
	try {
		body = JSON.parse(raw);
	} catch {
		return json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }, 400);
	}
	const many = Array.isArray(body);
	const messages = (many ? (body as unknown[]) : [body]).slice(0, AI_LIMIT.batch) as Rpc[];
	if (count(await fingerprint(key), Math.max(1, messages.length), AI_LIMIT.perMinute)) return tooMany();
	const owner = await aiKeyOwner(key).catch(() => undefined);
	if (owner === undefined) return json({ jsonrpc: "2.0", id: null, error: { code: -32603, message: "Komoray: please try again in a moment." } }, 503);
	if (!owner) return unauthorized();
	const access = await accessFor(owner.email);
	if (!AI_PLANS.includes(access.plan)) return json({ jsonrpc: "2.0", id: null, error: { code: -32003, message: "Komoray: connecting your own AI comes with a paid plan. Upgrade on komoray.com → Pricing." } }, 403);
	// One after another, in order: changes to the same video then build on each other (agent review 3 Dec).
	const answers: Answer[] = [];
	for (const m of messages) {
		const a = await answer(m && typeof m === "object" ? m : {}, key);
		if (a) answers.push(a);
	}
	if (!answers.length) return new Response(null, { status: 202 });
	return json(many ? answers : answers[0]);
}
