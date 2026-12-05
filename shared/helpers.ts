import type { LunaUnload } from "@luna/core";

export const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
export const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve));

/** Polls `condition` until it's true (returns true) or `timeoutMs` passes (returns false) */
export const waitFor = async (condition: () => boolean, timeoutMs: number, intervalMs = 20) => {
	const deadline = Date.now() + timeoutMs;
	while (!condition()) {
		if (Date.now() >= deadline) return false;
		await sleep(intervalMs);
	}
	return true;
};

/**
 * For long running tasks where a newer run replaces older ones.
 * `const isCurrent = startRun()` at the start of a run, `isCurrent()` turns false once another run starts.
 */
export const createRunGuard = () => {
	let latest = 0;
	return () => {
		const run = ++latest;
		return () => run === latest;
	};
};

/**
 * Whether `path` is the `type` page for `id`, comparing whole segments so album 123 doesn't match album 1234.
 * The id isn't always right after the type, album pages include a name slug: `/album/<slug>/<id>`
 */
export const pathMatches = (path: string | null | undefined, type: string, id: string) => {
	const segments = (path ?? "").split(/[?#]/)[0].split("/");
	const typeIndex = segments.indexOf(type);
	return typeIndex >= 0 && segments.indexOf(id, typeIndex + 1) > typeIndex;
};

/** Listens for `type` on the document (capture phase) until the plugin unloads */
export const onDocument = <K extends keyof DocumentEventMap>(unloads: Set<LunaUnload>, type: K, listener: (ev: DocumentEventMap[K]) => void) => {
	document.addEventListener(type, listener, true);
	unloads.add(() => document.removeEventListener(type, listener, true));
};

/** The closest `selector` match from an event's target, if any */
export const closestTo = <T extends Element>(ev: Event, selector: string) => (ev.target as Element | null)?.closest?.<T>(selector) ?? undefined;
