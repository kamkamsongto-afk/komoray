// History (coach 2 Dec): what Make video and Make this part made before stays, to watch or download again without
// making it again. The newest of each kind keeps its own name (final.mp4, part.mp4, final.mp3: lib/render-part.ts). As
// the next one is started, the one before is copied inside R2 to a name that says what it was and when:
//   made-<ms>-v.mp4                    a whole video
//   made-<ms>-p<from>-<to>.mp4         a part, from and to in tenths of a second of the final video
//   made-<ms>-a.mp3                    the sound only
// <ms>: when it was asked for. The names carry everything, so there is no list that two presses could write over.
// They count toward the person's storage (every file in the folder does); at most HISTORY_KEPT older ones per video,
// so one video pressed all day can't grow without end.
import { copyObject, deleteObject, exists, listObjects, siblingKey } from "./r2";
import { HISTORY_KEPT, type JobFiles, kindOf, madeName, readMadeName, type RenderPart } from "./render-part";

// Before a new one is started: the one it takes the place of goes into History. startedAt: when that one was asked for.
export async function keepInHistory(key: string, files: JobFiles, before: { startedAt?: string; part?: RenderPart } | null) {
	const out = siblingKey(key, files.out);
	if (out === key || !(await exists(out))) return; // nothing made yet (or the upload itself has that name)
	const at = Date.parse(before?.startedAt ?? "") || Date.now();
	await copyObject(out, siblingKey(key, madeName(kindOf(files), at, before?.part)));
	const older = (await listObjects(siblingKey(key, "made-")))
		.map((item) => ({ item, made: readMadeName(item.key.split("/").pop() ?? "") }))
		.filter((x) => x.made && x.item.key !== key)
		.sort((a, b) => b.made!.at - a.made!.at);
	for (const { item } of older.slice(HISTORY_KEPT)) await deleteObject(item.key);
}
