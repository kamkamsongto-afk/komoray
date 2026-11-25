import type { SupabaseClient, User } from "@supabase/supabase-js";
import { isAdmin } from "./supabase/server";
import { takeUpload, uploadsToday } from "./upload-ledger";

// Until paid plans have quotas, this keeps one account from running up the speech-to-text and render bills.
const UPLOADS_PER_DAY = 20;
const DAY_MS = 24 * 60 * 60 * 1000;
const TOO_MANY = `You've reached ${UPLOADS_PER_DAY} uploads in 24 hours. Please try again later, or email hello@komoray.com for more.`;
const NO_CHECK = "Could not check your uploads. Please try again.";

// A message to show if this user has uploaded too much today, else null. Counted two ways, the bigger one standing:
// their rows in the database (which also hold uploads from before the server kept its own count) and the server's own
// notes (lib/upload-ledger.ts), which deleting rows can't take away.
export async function uploadLimitReached(supabase: SupabaseClient, user: User) {
	if (isAdmin(user.email)) return null;
	const since = new Date(Date.now() - DAY_MS).toISOString();
	const [{ count, error }, noted] = await Promise.all([supabase.from("projects").select("id", { count: "exact", head: true }).gte("created_at", since), uploadsToday(user.id).catch(() => null)]);
	if (error || !noted) return NO_CHECK;
	return Math.max(count ?? 0, noted.size) >= UPLOADS_PER_DAY ? TOO_MANY : null;
}

// Right before an upload link is given out: writes the upload down and checks the count again, so asks sent together
// can't all slip through. The message when it may not go on, else null. unlimited: the admin.
export async function countUpload(userId: string, id: string, unlimited: boolean) {
	try {
		return (await takeUpload(userId, id, unlimited ? null : UPLOADS_PER_DAY)) ? null : TOO_MANY;
	} catch {
		return NO_CHECK;
	}
}
