import {
	RiDiscordLine,
	RiGithubLine,
	RiGoogleLine,
	RiShieldKeyholeLine,
} from "@remixicon/react";
import { api, read } from "../lib/api.ts";

const ICONS: Record<string, typeof RiGithubLine> = {
	discord: RiDiscordLine,
	github: RiGithubLine,
	google: RiGoogleLine,
};

export const ProviderIcon = ({ id }: { id: string }) => {
	const Icon = ICONS[id] ?? RiShieldKeyholeLine;
	return <Icon className="size-4.5" />;
};

/** The ways to sign in that this server has. */
export const loadOffered = () => read(api["sign-in"].$get());
