import { messageOf } from "./api.ts";

const query = new URLSearchParams(window.location.search);
const code = query.get("problem");

/** What went wrong at another service, which sends the browser back with a code. */
export const arrival = { problem: code ? messageOf(code) : undefined };

if (code) {
	query.delete("problem");
	const rest = query.size ? `?${query}` : "";
	window.history.replaceState(null, "", window.location.pathname + rest);
}
