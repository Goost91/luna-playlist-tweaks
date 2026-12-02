// Scroll to playing track: clicking "Playing from" in the player opens the playlist or album, then scroll it to the playing track.
// The track list is virtualised (only rows near the viewport exist), so for far away tracks scroll to an
// estimated offset first, let TIDAL render the rows there, then centre the actual row.
import { closestTo, createRunGuard, nextFrame, onDocument, pathMatches } from "../lib/helpers";
import { PLAYING_FROM_SELECTOR, storage, trace } from "../lib/shared";
import { currentSourcePosition, type SourcePosition } from "../lib/sourcePosition";

const ROW_SELECTOR = '[data-test="tracklist-row"]';
const SCROLL_TIMEOUT_MS = 5000;
/** How long to keep the track in view after finding it, in case TIDAL resets the scroll */
const SETTLE_MS = 500;

/** The row of the playing track. Matches on the track id, so it's found even if the list is sorted differently from the queue */
const findTrackRow = (rows: HTMLElement[], { index, mediaItemId }: SourcePosition) =>
	rows.find((row) => row.dataset.trackId === mediaItemId && row.dataset.index === String(index)) ??
	rows.find((row) => row.dataset.trackId === mediaItemId);

const isInView = (elem: Element, container: Element) => {
	const elemRect = elem.getBoundingClientRect();
	const containerRect = container.getBoundingClientRect();
	return elemRect.top >= containerRect.top && elemRect.bottom <= containerRect.bottom;
};

/**
 * Scrolls `main` to where row `index` should be, measured from a rendered row (rows have a fixed height).
 * Returns false if the rendered rows have no usable index
 */
const scrollTowards = (main: HTMLElement, rows: HTMLElement[], index: number) => {
	const anchor = rows[0];
	const anchorIndex = Number(anchor.dataset.index);
	if (Number.isNaN(anchorIndex)) return false;

	const anchorRect = anchor.getBoundingClientRect();
	const anchorTop = anchorRect.top - main.getBoundingClientRect().top;
	const offset = anchorTop + (index - anchorIndex) * (anchorRect.height || 48) - main.clientHeight / 2;
	// "instant" overrides any CSS smooth scrolling, which would make every step animate
	main.scrollTo({ top: main.scrollTop + offset, behavior: "instant" });
	return true;
};

const startRun = createRunGuard();
const scrollToTrack = async (position: SourcePosition) => {
	const { type, id, index, mediaItemId } = position;
	const isCurrent = startRun();
	const start = Date.now();

	// When each step first happened, logged if it fails to see where it got stuck
	const steps = new Map<string, number>();
	/** Records `step`, returns true the first time it happens */
	const reached = (step: string) => {
		if (steps.has(step)) return false;
		steps.set(step, Date.now() - start);
		return true;
	};

	// The page is hidden until it's scrolled near the track, so it doesn't visibly jump from the top
	let hiddenMain: HTMLElement | undefined;
	const show = () => {
		if (hiddenMain === undefined) return;
		hiddenMain.style.visibility = "";
		hiddenMain = undefined;
		reached("shown");
	};

	let foundAt: number | undefined;
	try {
		while (Date.now() - start < SCROLL_TIMEOUT_MS) {
			await nextFrame();
			if (!isCurrent()) return;
			if (!pathMatches(location.pathname, type, id)) {
				// Navigated away after the page opened
				if (steps.has("page")) return;
				continue;
			}

			const main = document.querySelector<HTMLElement>('main[data-test="main"]');
			if (main === null) continue;
			if (reached("page")) {
				hiddenMain = main;
				main.style.visibility = "hidden";
			}

			const rows = [...document.querySelectorAll<HTMLElement>(ROW_SELECTOR)];
			if (rows.length === 0) continue;
			reached("rows");

			const row = findTrackRow(rows, position);
			if (row !== undefined) {
				if (foundAt === undefined || !isInView(row, main)) row.scrollIntoView({ block: "center", behavior: "instant" });
				foundAt ??= Date.now();
				reached("found");
				show();
				// TIDAL can reset the scroll shortly after navigating (e.g. clicking the link while already on the playlist),
				// so keep watching for a moment and scroll back if that happens
				if (Date.now() - foundAt > SETTLE_MS) return;
				continue;
			}
			if (foundAt !== undefined) {
				// Was found but scrolled out of the rendered rows, seek again
				foundAt = undefined;
				reached("lost");
			}

			if (!scrollTowards(main, rows, index)) continue;
			if (reached("estimated")) {
				// The estimate lands (almost) on the track, give TIDAL a frame to render the rows there, then show the page
				await nextFrame();
				show();
			}
		}
		if (foundAt === undefined) {
			const stepTimes = [...steps].map(([step, ms]) => `${step} ${ms}ms`).join(", ");
			trace.warn(`Couldn't scroll to track ${mediaItemId} (index ${index}) in ${type} ${id}: ${stepTimes}`);
		}
	} finally {
		show();
	}
};

onDocument("click", (ev) => {
	if (!storage.scrollToPlaying) return;
	const link = closestTo<HTMLAnchorElement>(ev, `${PLAYING_FROM_SELECTOR} a`);
	if (link === undefined) return;

	// Only when the link goes to the source the current track is playing from
	const position = currentSourcePosition();
	if (position === undefined || !pathMatches(link.getAttribute("href"), position.type, position.id)) return;
	scrollToTrack(position).catch(trace.err.withContext("scrollToTrack", position.type, position.id));
});
