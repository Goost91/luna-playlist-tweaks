// Scroll to playing track: clicking "Playing from" in the player opens the playlist or album, then scroll it to the playing track.
// The track list is virtualised (only rows near the viewport exist), so for far away tracks scroll to an
// estimated offset first, let TIDAL render the rows there, then centre the actual row.
import { Tracer, type LunaUnload } from "@luna/core";

import { closestTo, createRunGuard, nextFrame, onDocument, pathMatches } from "../../../shared/helpers";
import { PLAYING_FROM_SELECTOR } from "../../../shared/selectors";
import { currentSourcePosition, type SourcePosition } from "../../../shared/sourcePosition";

export const { trace } = Tracer("[ScrollToPlaying]");

// Functions in unloads are called when the plugin is unloaded
export const unloads = new Set<LunaUnload>();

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
 * Returns false if there's no rendered row with a usable index to measure from
 */
const scrollTowards = (main: HTMLElement, rows: HTMLElement[], index: number) => {
	const anchor = rows[0];
	const anchorIndex = Number(anchor?.dataset.index);
	if (anchor === undefined || Number.isNaN(anchorIndex)) return false;

	const anchorRect = anchor.getBoundingClientRect();
	const anchorTop = anchorRect.top - main.getBoundingClientRect().top;
	const offset = anchorTop + (index - anchorIndex) * (anchorRect.height || 48) - main.clientHeight / 2;
	main.scrollTo({ top: main.scrollTop + offset, behavior: "instant" });
	return true;
};

const getMain = () => document.querySelector<HTMLElement>('main[data-test="main"]') ?? undefined;
const getRows = () => [...document.querySelectorAll<HTMLElement>(ROW_SELECTOR)];
// "instant" overrides any CSS smooth scrolling, which would make every scroll animate
const scrollToCenter = (row: HTMLElement) => row.scrollIntoView({ block: "center", behavior: "instant" });

/** Calls `step` once per frame while `keepGoing()` is true, until `step` returns a value */
const everyFrame = async <T>(keepGoing: () => boolean, step: () => T | undefined): Promise<T | undefined> => {
	while (keepGoing()) {
		await nextFrame();
		if (!keepGoing()) return undefined;
		const result = step();
		if (result !== undefined) return result;
	}
	return undefined;
};

const startRun = createRunGuard();
const scrollToTrack = async (position: SourcePosition) => {
	const { type, id, index, mediaItemId } = position;
	const isCurrent = startRun();
	const deadline = Date.now() + SCROLL_TIMEOUT_MS;
	const inTime = () => isCurrent() && Date.now() < deadline;
	const onPage = () => pathMatches(location.pathname, type, id);

	// 1. Wait for the page to open
	const main = await everyFrame(inTime, () => (onPage() ? getMain() : undefined));
	if (main === undefined) return;

	// 2. Hide it until it's scrolled near the track, so it doesn't visibly jump from the top
	main.style.visibility = "hidden";
	const show = () => (main.style.visibility = "");
	try {
		// 3. Find the track's row. The list only renders rows near the viewport,
		// so until it's there keep scrolling to where it should be
		let estimated = false;
		const row = await everyFrame(
			() => inTime() && onPage(),
			() => {
				const rows = getRows();
				const row = findTrackRow(rows, position);
				if (row !== undefined) return row;

				if (scrollTowards(main, rows, index) && !estimated) {
					// The estimate lands (almost) on the track, show the page once TIDAL has rendered the rows there
					estimated = true;
					requestAnimationFrame(show);
				}
			},
		);
		if (row === undefined) {
			if (inTime() && onPage()) trace.warn(`Couldn't find track ${mediaItemId} (index ${index}) in ${type} ${id}`);
			return;
		}
		scrollToCenter(row);
		show();

		// 4. TIDAL can reset the scroll shortly after navigating (e.g. clicking the link while already on the playlist),
		// so keep the track in view for a moment
		const settleUntil = Date.now() + SETTLE_MS;
		await everyFrame(
			() => isCurrent() && onPage() && Date.now() < settleUntil,
			() => {
				const rows = getRows();
				const row = findTrackRow(rows, position);
				if (row === undefined) scrollTowards(main, rows, index);
				else if (!isInView(row, main)) scrollToCenter(row);
				return undefined;
			},
		);
	} finally {
		show();
	}
};

onDocument(unloads, "click", (ev) => {
	const link = closestTo<HTMLAnchorElement>(ev, `${PLAYING_FROM_SELECTOR} a`);
	if (link === undefined) return;

	// Only when the link goes to the source the current track is playing from
	const position = currentSourcePosition();
	if (position === undefined || !pathMatches(link.getAttribute("href"), position.type, position.id)) return;
	scrollToTrack(position).catch(trace.err.withContext("scrollToTrack", position.type, position.id));
});
