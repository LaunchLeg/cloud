import { createContext, useContext } from "react";
import { api, read } from "./api.ts";

export const loadSite = () => read(api.site.$get());
export type Site = Awaited<ReturnType<typeof loadSite>>;

export const SiteContext = createContext<Site | undefined>(undefined);

/** What the server says about itself, signed in or not. */
export const useSite = () => {
	const site = useContext(SiteContext);
	if (!site) throw new Error("No site around this page");
	return site;
};
