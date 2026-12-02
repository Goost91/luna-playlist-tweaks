import React from "react";

import { LunaSettings, LunaSwitchSetting } from "@luna/ui";
import { storage } from "./lib/shared";

type Toggle = "resumePlaylists" | "doubleClickToPlay" | "scrollToPlaying";
/** Switch onChange handler that saves the setting and updates the switch */
const onToggle = (key: Toggle, set: (checked: boolean) => void) => (_: React.ChangeEvent<HTMLInputElement>, checked?: boolean) =>
	set((storage[key] = checked ?? false));

export const Settings = () => {
	const [resumePlaylists, setResumePlaylists] = React.useState(storage.resumePlaylists);
	const [doubleClickToPlay, setDoubleClickToPlay] = React.useState(storage.doubleClickToPlay);
	const [scrollToPlaying, setScrollToPlaying] = React.useState(storage.scrollToPlaying);

	return (
		<LunaSettings>
			<LunaSwitchSetting
				title="Resume playlists"
				desc='Pressing Play on a playlist continues from the last track you played in it. Turn it on per playlist by right clicking it and choosing "Enable resuming playlist from last position".'
				checked={resumePlaylists}
				onChange={onToggle("resumePlaylists", setResumePlaylists)}
			/>
			<LunaSwitchSetting
				title="Double click to play"
				desc="Double clicking a playlist (in the sidebar, grids etc) opens it and presses its Play button."
				checked={doubleClickToPlay}
				onChange={onToggle("doubleClickToPlay", setDoubleClickToPlay)}
			/>
			<LunaSwitchSetting
				title="Scroll to playing track"
				desc='Clicking "Playing from" in the player opens the playlist or album scrolled to the track that is playing.'
				checked={scrollToPlaying}
				onChange={onToggle("scrollToPlaying", setScrollToPlaying)}
			/>
		</LunaSettings>
	);
};
