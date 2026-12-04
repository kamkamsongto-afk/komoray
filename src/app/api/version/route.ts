import { BUILD } from "@/lib/new-version";

// The build this server runs, for open pages to see a release (components/NewVersion.tsx). No login, no storage: one tiny answer.
export function GET() {
	return Response.json({ build: BUILD }, { headers: { "Cache-Control": "no-store" } });
}
