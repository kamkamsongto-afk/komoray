import { createClient } from "@supabase/supabase-js";
import type { AccessStatus } from "./access";
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "./supabase/config";

// AI keys (coach 3 Dec): a paying user connects their own AI (Claude, ChatGPT…) to Komoray. We never sell the AI; they
// bring theirs, and it works inside their plan's limits like the AI studio does.
// A key: "kmr_" and 43 random letters (32 bytes). Only its SHA-256 fingerprint is kept (supabase/migrations/004_ai_keys.sql);
// the database itself checks a key it is given (ai_key_owner), so no stronger database key lives in the Worker.
export const AI_KEY = { prefix: "kmr_", most: 3, shown: 12, name: 40 };
export const AI_KEY_SHAPE = /^kmr_[A-Za-z0-9_-]{43}$/;
// Who may connect an AI: paid plans (and the admin, to try it).
export const AI_PLANS: AccessStatus["plan"][] = ["starter", "pro", "admin"];

export function newAiKey() {
	const bytes = crypto.getRandomValues(new Uint8Array(32));
	const text = btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
	return AI_KEY.prefix + text;
}

export async function fingerprint(key: string) {
	const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key));
	return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// The AI's side has no signed-in session: the database is asked as nobody, with the key, and answers only for it.
const anon = () => createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });

export type AiOwner = { userId: string; email: string };
// Whose key this is: null for a key of the wrong shape, an unknown one or a revoked one.
export async function aiKeyOwner(key: string): Promise<AiOwner | null> {
	if (!AI_KEY_SHAPE.test(key)) return null;
	const { data, error } = await anon().rpc("ai_key_owner", { ai_key: key });
	if (error) throw new Error(`AI key check failed: ${error.message}`);
	const row = (data as { user_id: string; email: string }[] | null)?.[0];
	return row ? { userId: row.user_id, email: row.email } : null;
}

export type AiProject = { id: string; video_key: string; filename: string; created_at: string };
export async function aiProjects(key: string, most = 30): Promise<AiProject[]> {
	const { data, error } = await anon().rpc("ai_projects", { ai_key: key, most });
	if (error) throw new Error(`AI projects failed: ${error.message}`);
	return (data as AiProject[] | null) ?? [];
}

// Something the person asked their AI for that Komoray can't do yet (supabase/migrations/005_ai_wishes.sql). True when kept.
export async function aiWish(key: string, asked: string, offered?: string, video?: string) {
	const { data, error } = await anon().rpc("ai_wish", { ai_key: key, asked, offered: offered ?? null, video: video ?? null });
	if (error) throw new Error(`AI wish failed: ${error.message}`);
	return data === true;
}

// One of the person's videos by its id (supabase/migrations/006_ai_keys_tighter.sql), however many they have; null if
// it isn't theirs.
export async function aiProject(key: string, id: string): Promise<AiProject | null> {
	const { data, error } = await anon().rpc("ai_project", { ai_key: key, project: id });
	if (error) throw new Error(`AI project failed: ${error.message}`);
	return (data as AiProject[] | null)?.[0] ?? null;
}
