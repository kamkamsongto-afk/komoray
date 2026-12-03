import { mcpPost } from "@/lib/ai-connect";

// The same connector with the key in its address, for AI apps that take only an address (claude.ai and ChatGPT's custom
// connectors, until Komoray signs AI apps in with OAuth). Revoke the key if the address is ever shared.
export async function POST(request: Request, { params }: { params: Promise<{ key: string }> }) {
	return mcpPost(request, (await params).key);
}
export const GET = () => new Response("Method Not Allowed", { status: 405, headers: { Allow: "POST" } });
