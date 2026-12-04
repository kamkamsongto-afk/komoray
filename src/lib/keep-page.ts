// Work of the person's that only lives in this page: an upload on its way, a word-fix or Find & replace box still open.
// While any is held, the AI studio doesn't load again by itself when an AI changed the video (agent review 4 Dec: a
// reload dropped a typed word and cut an upload short); it shows the Load again notice instead.
let held = 0;

// Holds the page; call what it returns once the work is done (only the first call counts).
export function holdPage() {
	held += 1;
	let done = false;
	return () => {
		if (done) return;
		done = true;
		held -= 1;
	};
}

export async function holdingPage<T>(work: () => Promise<T>): Promise<T> {
	const release = holdPage();
	try {
		return await work();
	} finally {
		release();
	}
}

export const pageHeld = () => held > 0;
