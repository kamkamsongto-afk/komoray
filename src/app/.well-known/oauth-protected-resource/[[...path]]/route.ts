import { OPEN, openJson, protectedResource } from "@/lib/oauth";

// Where an AI app learns who signs it in to the connector (lib/oauth.ts). Also at …/api/mcp after it, as the MCP spec asks.
export const GET = (request: Request) => openJson(protectedResource(new URL(request.url).origin));
export const OPTIONS = () => new Response(null, { status: 204, headers: OPEN });
