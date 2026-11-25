// What the server itself remembers of each person's uploads, in R2 where no browser can write. The projects table can't
// be counted alone: a signed-in person may add and delete their own rows straight in the database, so deleting rows
// set "uploads in 24 hours" back to zero and hid their files from "storage used" (security check, 25 Nov).
//   access/uploads/<user id>/<day>/<project id>   one per upload link given out; kept
//   access/folders/<user id>/<project id>         a project folder that is theirs; taken off only once it is empty
import { deleteObject, listObjects, putObject } from "@/lib/r2";

const DAY_MS = 24 * 60 * 60 * 1000;
// Every link that writes into a project folder has died by then (the longest, Cutout's, lasts 2 hours), so a folder
// found empty after this long stays empty and its note can go.
export const FOLDER_SETTLE_MS = 2 * DAY_MS;

const uploadsPrefix = (userId: string, at: number) => `access/uploads/${userId}/${new Date(at).toISOString().slice(0, 10)}/`;
const foldersPrefix = (userId: string) => `access/folders/${userId}/`;
const lastPart = (key: string) => key.slice(key.lastIndexOf("/") + 1);

// The ids of the uploads written down in the last 24 hours (they lie in today's and yesterday's folders).
export async function uploadsToday(userId: string, now = Date.now()) {
	const listed = await Promise.all([now - DAY_MS, now].map((at) => listObjects(uploadsPrefix(userId, at))));
	return new Set(listed.flat().filter((file) => new Date(file.lastModified).getTime() >= now - DAY_MS).map((file) => lastPart(file.key)));
}

// Writes an upload down, then counts. In this order, uploads asked for all at once can't all slip under the limit: the
// last one written sees every one before it. Over the limit, its own note is taken back. false: it may not go on.
export async function takeUpload(userId: string, id: string, limit: number | null) {
	const key = `${uploadsPrefix(userId, Date.now())}${id}`;
	await putObject(key, "{}", "application/json");
	if (limit === null || (await uploadsToday(userId)).size <= limit) return true;
	await deleteObject(key).catch(() => {});
	return false;
}

export async function noteFolder(userId: string, id: string) {
	await putObject(`${foldersPrefix(userId)}${id}`, "{}", "application/json");
}

export async function notedFolders(userId: string) {
	return (await listObjects(foldersPrefix(userId))).map((file) => ({ id: lastPart(file.key), at: new Date(file.lastModified).getTime() }));
}

export async function forgetFolder(userId: string, id: string) {
	await deleteObject(`${foldersPrefix(userId)}${id}`);
}
