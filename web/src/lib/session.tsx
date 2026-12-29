import { createContext, useContext } from "react";
import { api, read } from "./api.ts";

export const loadMe = () => read(api.me.$get());
export type Me = Awaited<ReturnType<typeof loadMe>>;

interface Session {
	/** Undefined when nobody is signed in */
	me: Me | undefined;
	refresh: () => Promise<void>;
}

export const SessionContext = createContext<Session | undefined>(undefined);

export const useSession = () => {
	const session = useContext(SessionContext);
	if (!session) throw new Error("No session around this page");
	return session;
};

/** For pages only shown to someone signed in. */
export const useMe = () => {
	const { me, refresh } = useSession();
	if (!me) throw new Error("Nobody is signed in");
	return { me, refresh };
};
