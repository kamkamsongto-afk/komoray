import { mcpPost } from "@/lib/ai-connect";

// The connector a user's own AI talks to (lib/ai-connect.ts), the key in the Authorization header.
export const POST = (request: Request) => mcpPost(request);
// No server-sent stream: an AI app that asks for one is told so, and goes on with POST alone.
export const GET = () => new Response("Method Not Allowed", { status: 405, headers: { Allow: "POST" } });
