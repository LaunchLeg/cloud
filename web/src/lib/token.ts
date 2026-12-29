import { useState } from "react";

/** The token after the # of a link; it leaves the address bar and the history. */
export const useLinkToken = () => {
	const [token] = useState(() => window.location.hash.slice(1));
	if (token && window.location.hash)
		window.history.replaceState(null, "", window.location.pathname);
	return token;
};
