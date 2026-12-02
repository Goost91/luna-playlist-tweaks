// Each feature registers its own listeners and intercepts on import
import "./features/resume";
import "./features/doubleClickToPlay";
import "./features/scrollToPlaying";

export { trace, unloads } from "./lib/shared";
export { Settings } from "./Settings";
