import { OPEN, authorizationServer, openJson } from "@/lib/oauth";

// How an AI app signs in with Komoray (lib/oauth.ts). Also at …/api/mcp after it, for apps on the older MCP spec.
export const GET = (request: Request) => openJson(authorizationServer(new URL(request.url).origin));
export const OPTIONS = () => new Response(null, { status: 204, headers: OPEN });
