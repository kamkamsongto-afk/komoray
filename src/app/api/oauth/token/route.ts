import { OPEN, OAUTH, VERIFIER_SHAPE, challengeOf, openCode, openJson } from "@/lib/oauth";

// The AI app swaps the code from /oauth/authorize for its AI key (lib/oauth.ts). PKCE: only the app that started the
// sign-in has the verifier. The key doesn't run out; the person revokes it on the AI keys page. No refresh token.
const fail = (error: string, error_description: string, status = 400) => openJson({ error, error_description }, status);

export async function POST(request: Request) {
	const text = await request.text().catch(() => "");
	if (text.length > 20000) return fail("invalid_request", "Too large.");
	const type = request.headers.get("content-type") ?? "";
	let form: URLSearchParams;
	if (type.includes("application/json")) {
		const raw = (() => {
			try {
				return JSON.parse(text) as Record<string, unknown>;
			} catch {
				return {};
			}
		})();
		form = new URLSearchParams(Object.entries(raw).flatMap(([k, v]) => (typeof v === "string" ? [[k, v]] : [])));
	} else form = new URLSearchParams(text);
	if (form.get("grant_type") !== "authorization_code") return fail("unsupported_grant_type", "Only authorization_code.");
	const verifier = form.get("code_verifier") ?? "";
	if (!VERIFIER_SHAPE.test(verifier)) return fail("invalid_request", "code_verifier missing or malformed.");
	const sealed = await openCode(form.get("code"));
	if (!sealed) return fail("invalid_grant", "The code is wrong or too old. Connect again.");
	const clientId = form.get("client_id");
	if (clientId !== sealed.client) return fail("invalid_grant", "The code is for another app (or client_id is missing).");
	const redirect = form.get("redirect_uri");
	if (redirect && redirect !== sealed.redirect) return fail("invalid_grant", "redirect_uri doesn't match.");
	if ((await challengeOf(verifier)) !== sealed.challenge) return fail("invalid_grant", "code_verifier doesn't match.");
	return openJson({ access_token: sealed.key, token_type: "Bearer", scope: OAUTH.scope });
}
export const OPTIONS = () => new Response(null, { status: 204, headers: OPEN });
