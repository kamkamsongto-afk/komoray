import { getCloudflareContext } from "@opennextjs/cloudflare";

// Sign in with Komoray for AI apps (coach 4 Dec, choice A): claude.ai, ChatGPT and other MCP apps press Connect, the
// person signs in to Komoray and presses Allow, and the app gets an AI key of its own (lib/ai-keys.ts) made then and
// named after it. So the plan check, the 3-key limit and Revoke on the AI keys page work for it as for any key.
// OAuth 2.1 with PKCE, as the MCP spec asks: https://modelcontextprotocol.io/specification/2025-06-18/basic/authorization
//
// Nothing new is stored. A client id carries its own name and return addresses, signed; a code carries the new key,
// sealed (AES-GCM), the PKCE challenge and where it may go, for 5 minutes. Both use keys drawn from RENDER_TOKEN, a
// secret the Worker has already, so no new secret is needed; changing RENDER_TOKEN only makes apps connect again.

export const OAUTH = { codeSeconds: 300, maxRedirects: 5, maxRedirectLength: 500, maxName: 40, scope: "komoray" };

export const resourceOf = (origin: string) => `${origin}/api/mcp`;

export function protectedResource(origin: string) {
	return {
		resource: resourceOf(origin),
		authorization_servers: [origin],
		bearer_methods_supported: ["header"],
		scopes_supported: [OAUTH.scope],
		resource_name: "Komoray",
	};
}

export function authorizationServer(origin: string) {
	return {
		issuer: origin,
		authorization_endpoint: `${origin}/oauth/authorize`,
		token_endpoint: `${origin}/api/oauth/token`,
		registration_endpoint: `${origin}/api/oauth/register`,
		response_types_supported: ["code"],
		grant_types_supported: ["authorization_code"],
		code_challenge_methods_supported: ["S256"],
		token_endpoint_auth_methods_supported: ["none"],
		scopes_supported: [OAUTH.scope],
		service_documentation: `${origin}/ai`,
	};
}

// Machines read these from anywhere (an MCP app in a browser too): open to all sites, as they hold nothing private.
export const OPEN = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Authorization, Content-Type, MCP-Protocol-Version", "Access-Control-Allow-Methods": "GET, POST, OPTIONS" };
export const openJson = (body: unknown, status = 200) => Response.json(body, { status, headers: { ...OPEN, "Cache-Control": "no-store" } });

const b64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
function fromB64url(text: string) {
	if (!/^[A-Za-z0-9_-]*$/.test(text)) return null;
	try {
		const raw = atob(text.replace(/-/g, "+").replace(/_/g, "/"));
		return Uint8Array.from(raw, (c) => c.charCodeAt(0));
	} catch {
		return null;
	}
}
const utf8 = (text: string) => new TextEncoder().encode(text);

async function secretBytes(label: string) {
	const token = (getCloudflareContext().env as unknown as { RENDER_TOKEN?: string }).RENDER_TOKEN;
	if (!token) throw new Error("RENDER_TOKEN missing");
	const base = await crypto.subtle.importKey("raw", utf8(token), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
	return new Uint8Array(await crypto.subtle.sign("HMAC", base, utf8(`komoray-oauth-v1:${label}`)));
}
async function sign(text: string) {
	const key = await crypto.subtle.importKey("raw", await secretBytes("client"), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
	return b64url(new Uint8Array(await crypto.subtle.sign("HMAC", key, utf8(text))).slice(0, 18));
}
const sealKey = async (use: "encrypt" | "decrypt") => crypto.subtle.importKey("raw", await secretBytes("code"), "AES-GCM", false, [use]);

// Where an app may be sent back: https anywhere, http only to this computer (Claude Code, Codex, MCP Inspector), or an
// app's own scheme (cursor://…). Never javascript:, data: or the like.
const BLOCKED_SCHEMES = new Set(["javascript:", "data:", "vbscript:", "file:", "blob:", "about:", "ftp:", "ws:", "wss:", "chrome:", "filesystem:"]);
export function redirectAllowed(uri: string) {
	if (typeof uri !== "string" || !uri || uri.length > OAUTH.maxRedirectLength) return false;
	let url: URL;
	try {
		url = new URL(uri);
	} catch {
		return false;
	}
	if (url.hash || url.username || url.password) return false;
	if (url.protocol === "https:") return Boolean(url.hostname);
	if (url.protocol === "http:") return ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
	return /^[a-z][a-z0-9+.-]*:$/.test(url.protocol) && !BLOCKED_SCHEMES.has(url.protocol);
}

export type Client = { name: string; redirects: string[] };
const cleanName = (name: unknown) => (typeof name === "string" ? name.replace(/[\u0000-\u001f\u007f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, OAUTH.maxName) : "") || "AI app";

export async function makeClientId(client: Client) {
	const body = b64url(utf8(JSON.stringify({ n: cleanName(client.name), r: client.redirects })));
	return `kc_${body}.${await sign(body)}`;
}
export async function readClientId(id: unknown): Promise<Client | null> {
	if (typeof id !== "string" || id.length > 4000) return null;
	const m = id.match(/^kc_([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)$/);
	if (!m || (await sign(m[1])) !== m[2]) return null;
	const bytes = fromB64url(m[1]);
	try {
		const raw = JSON.parse(new TextDecoder().decode(bytes ?? new Uint8Array())) as { n?: unknown; r?: unknown };
		const redirects = Array.isArray(raw.r) ? raw.r.filter((r): r is string => redirectAllowed(r as string)) : [];
		return redirects.length ? { name: cleanName(raw.n), redirects } : null;
	} catch {
		return null;
	}
}

type Sealed = { key: string; client: string; redirect: string; challenge: string; until: number };
export async function sealCode(code: Omit<Sealed, "until">) {
	const iv = crypto.getRandomValues(new Uint8Array(12));
	const body = utf8(JSON.stringify({ ...code, until: Date.now() + OAUTH.codeSeconds * 1000 }));
	const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await sealKey("encrypt"), body));
	return `${b64url(iv)}.${b64url(sealed)}`;
}
// null for a code that is wrong, changed or too old.
export async function openCode(code: unknown): Promise<Sealed | null> {
	if (typeof code !== "string" || code.length > 8000) return null;
	const [iv, body] = code.split(".").map(fromB64url);
	if (!iv || !body || iv.length !== 12) return null;
	try {
		const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, await sealKey("decrypt"), body);
		const sealed = JSON.parse(new TextDecoder().decode(plain)) as Sealed;
		return sealed.until > Date.now() ? sealed : null;
	} catch {
		return null;
	}
}

export async function challengeOf(verifier: string) {
	return b64url(new Uint8Array(await crypto.subtle.digest("SHA-256", utf8(verifier))));
}
export const VERIFIER_SHAPE = /^[A-Za-z0-9._~-]{43,128}$/;
export const CHALLENGE_SHAPE = /^[A-Za-z0-9_-]{43}$/;

// An authorize request, checked. "stop": shown on Komoray's page, never sent back (the app or its address can't be
// trusted). "back": sent back to the app as ?error=… with its state.
export type AuthorizeAsk = { client: Client; clientId: string; redirect: string; state: string; challenge: string };
export async function checkAuthorize(params: URLSearchParams, origin: string): Promise<{ ok: AuthorizeAsk } | { stop: string } | { back: string; redirect: string; state: string }> {
	const client = await readClientId(params.get("client_id"));
	if (!client) return { stop: "This app isn't set up to connect to Komoray. Remove the connector in your AI app and add it again." };
	const asked = params.get("redirect_uri");
	const redirect = asked ?? (client.redirects.length === 1 ? client.redirects[0] : "");
	if (!redirect || !client.redirects.includes(redirect)) return { stop: "This app asked to go back to an address it didn't register. Remove the connector in your AI app and add it again." };
	const state = (params.get("state") ?? "").slice(0, 1000);
	if (params.get("response_type") !== "code") return { back: "unsupported_response_type", redirect, state };
	const challenge = params.get("code_challenge") ?? "";
	if (params.get("code_challenge_method") !== "S256" || !CHALLENGE_SHAPE.test(challenge)) return { back: "invalid_request", redirect, state };
	const resource = params.get("resource");
	if (resource && resource.replace(/\/+$/, "") !== resourceOf(origin) && resource.replace(/\/+$/, "") !== origin) return { back: "invalid_target", redirect, state };
	return { ok: { client, clientId: params.get("client_id") as string, redirect, state, challenge } };
}

export function backTo(redirect: string, answer: Record<string, string>, origin: string) {
	const url = new URL(redirect);
	for (const [k, v] of Object.entries({ ...answer, iss: origin })) if (v) url.searchParams.set(k, v);
	return url.toString();
}
