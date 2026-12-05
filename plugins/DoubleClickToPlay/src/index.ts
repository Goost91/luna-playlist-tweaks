// Double click to play: double clicking a playlist link (sidebar, grid cards etc) plays it.
// The first click of the double click navigates to the playlist, so wait for that page, then press its
// own Play button. Going through TIDAL's button keeps its UI in sync, and Resume Playlists still applies.
import { Tracer, type LunaUnload } from "@luna/core";
import { redux } from "@luna/lib";

import { closestTo, createRunGuard, onDocument, pathMatches, sleep, waitFor } from "../../../shared/helpers";
import { PLAYING_FROM_SELECTOR } from "../../../shared/selectors";

export const { trace } = Tracer("[DoubleClickToPlay]");

// Functions in unloads are called when the plugin is unloaded
export const unloads = new Set<LunaUnload>();

const PLAY_TIMEOUT_MS = 5000;
/** How long to wait for a Play button click to dispatch ADD_NOW before clicking again */
const CLICK_RESULT_TIMEOUT_MS = 500;
const playlistUuidRegex = /\/playlist\/([0-9a-f-]{36})/i;

/** The playlist a double click is waiting to play */
let pending: { uuid: string; played: boolean } | undefined;

// Right after navigating, the previous playlist's Play button can still be on the page.
// While a double click is pending, block replacing the queue with any other playlist,
// so a click on that stale button does nothing and playPlaylist clicks again.
redux.intercept("playQueue/ADD_NOW", unloads, (payload) => {
	if (pending === undefined || payload.overwritePlayQueue !== true || payload.context?.type !== "playlist") return;
	if (String(payload.context.id) !== pending.uuid) return true;
	pending.played = true;
});

const startRun = createRunGuard();
const playPlaylist = async (uuid: string) => {
	const isCurrent = startRun();
	const thisPending = (pending = { uuid, played: false });
	try {
		const deadline = Date.now() + PLAY_TIMEOUT_MS;
		while (Date.now() < deadline && isCurrent()) {
			const playButton = pathMatches(location.pathname, "playlist", uuid) ? document.querySelector<HTMLButtonElement>('button[data-test="play-all"]') : null;
			if (playButton === null) {
				await sleep(50);
				continue;
			}
			playButton.click();
			if (await waitFor(() => thisPending.played || !isCurrent(), CLICK_RESULT_TIMEOUT_MS)) break;
		}
		if (!isCurrent()) return;
		if (thisPending.played) trace.log(`Playing playlist ${uuid}`);
		else trace.warn(`Timed out waiting for the play button of playlist ${uuid}`);
	} finally {
		if (pending === thisPending) pending = undefined;
	}
};

onDocument(unloads, "dblclick", (ev) => {
	const link = closestTo<HTMLAnchorElement>(ev, 'a[href*="/playlist/"]');
	// The player's "Playing from" link opens what's already playing, playing it would restart it
	if (link === undefined || link.closest(PLAYING_FROM_SELECTOR) !== null) return;

	const uuid = link.getAttribute("href")?.match(playlistUuidRegex)?.[1];
	if (uuid !== undefined) playPlaylist(uuid).catch(trace.err.withContext("playPlaylist", uuid));
});
