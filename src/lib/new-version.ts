// Which build of Komoray this page runs (next.config.ts stamps it once per build). A tab left open across a release
// still runs the old build: its next lazy file (a menu, the player…) is gone from the server and the page breaks
// ("Failed to load chunk", seen on staging 4 Dec). The page asks /api/version now and then and, on a new build or such
// an error, shows NewVersion's bar: the person reloads when ready, so nothing waiting to be saved is lost.
export const BUILD = process.env.KOMORAY_BUILD ?? "dev";

// The messages browsers and bundlers give when a lazy file can't be fetched (Turbopack, webpack, Chrome, Safari, Firefox).
const CHUNK_ERROR = /Failed to load chunk|Loading chunk [\w-]+ failed|ChunkLoadError|Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Loading CSS chunk/i;

export function isChunkError(error: unknown) {
	if (!error) return false;
	const e = error as { name?: unknown; message?: unknown };
	return CHUNK_ERROR.test(`${String(e.name ?? "")} ${String(e.message ?? error)}`);
}
