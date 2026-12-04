import { OAUTH, OPEN, makeClientId, openJson, redirectAllowed } from "@/lib/oauth";

// An AI app introduces itself (OAuth dynamic client registration, RFC 7591): its name and where to send people back.
// Nothing is stored: the client id it gets carries both, signed (lib/oauth.ts).
export async function POST(request: Request) {
	const body = (await request.json().catch(() => null)) as { client_name?: unknown; redirect_uris?: unknown; token_endpoint_auth_method?: unknown } | null;
	if (!body || typeof body !== "object") return openJson({ error: "invalid_client_metadata", error_description: "Send JSON." }, 400);
	const redirects = Array.isArray(body.redirect_uris) ? body.redirect_uris : [];
	if (!redirects.length || redirects.length > OAUTH.maxRedirects || !redirects.every((r) => redirectAllowed(r as string)))
		return openJson({ error: "invalid_redirect_uri", error_description: "redirect_uris: 1 to 5 https addresses (or http on localhost)." }, 400);
	const name = typeof body.client_name === "string" ? body.client_name : "";
	const clientId = await makeClientId({ name, redirects: redirects as string[] });
	return openJson(
		{
			client_id: clientId,
			client_id_issued_at: Math.floor(Date.now() / 1000),
			client_name: name.slice(0, OAUTH.maxName) || "AI app",
			redirect_uris: redirects,
			grant_types: ["authorization_code"],
			response_types: ["code"],
			token_endpoint_auth_method: "none",
		},
		201,
	);
}
export const OPTIONS = () => new Response(null, { status: 204, headers: OPEN });
