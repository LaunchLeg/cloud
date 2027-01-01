import { RiCheckLine } from "@remixicon/react";
import { useEffect, useState } from "react";
import { connectSchema, type Scope } from "../../../shared/schemas.ts";
import { Centered } from "../components/shell.tsx";
import { Button, LinkToCopy, Problem } from "../components/ui.tsx";
import { api, read, useAction } from "../lib/api.ts";
import { useSession } from "../lib/session.tsx";
import { useSite } from "../lib/site.tsx";
import { SignedOut } from "./signIn.tsx";

const SCOPE_TEXT: Record<Scope, string> = {
	profile: "See your username and open this panel as you",
	data: "Read and change your settings, registries, collections and play time",
	saves: "Upload and download your save backups",
};

const readRequest = () => {
	const query = new URLSearchParams(window.location.search);
	return connectSchema.safeParse({
		name: query.get("name"),
		challenge: query.get("challenge"),
		state: query.get("state"),
		scheme: query.get("scheme"),
		scopes: query.get("scopes")?.split(" "),
	}).data;
};

/** A launcher asks to be connected. */
export const ConnectPage = () => {
	const { scheme } = useSite();
	const { me, refresh } = useSession();
	const [request] = useState(readRequest);
	const [allowed, setAllowed] = useState<{ code: string; redirect: string }>();
	const { busy, error, run } = useAction();

	// Signed in meanwhile, in another tab
	useEffect(() => {
		if (me) return;
		const check = () => void refresh();
		window.addEventListener("focus", check);
		return () => window.removeEventListener("focus", check);
	}, [me, refresh]);

	if (!request)
		return (
			<Centered title="Connect from the launcher">
				<p className="text-fg-muted">
					This address isn't complete. In the launcher's settings, enter this
					server's address and choose Connect.
				</p>
			</Centered>
		);
	if (scheme && request.scheme !== scheme)
		return (
			<Centered title="This server is for another launcher">
				<p className="text-fg-muted">
					Your launcher can't be connected here. Ask who gave you the address
					which launcher it is for.
				</p>
			</Centered>
		);
	if (!me) return <SignedOut />;
	if (allowed)
		return (
			<Centered title="Go back to the launcher">
				<p className="text-fg-muted">
					If the launcher didn't open,{" "}
					<a href={allowed.redirect} className="text-highlight underline">
						try again
					</a>{" "}
					or paste this code there:
				</p>
				<LinkToCopy
					url={allowed.code}
					hint="Works once, for 5 minutes, and only in the launcher that asked."
				/>
			</Centered>
		);
	return (
		<Centered title="Connect this launcher?">
			<p className="text-fg-muted">
				<strong className="font-medium text-fg wrap-anywhere">
					{request.name}
				</strong>{" "}
				will be connected to{" "}
				<strong className="font-medium text-fg">@{me.username}</strong>. It will
				be able to:
			</p>
			<ul className="flex flex-col gap-2 text-fg-muted">
				{request.scopes.map((scope) => (
					<li key={scope} className="flex gap-2">
						<RiCheckLine className="mt-px size-4.5 shrink-0 text-highlight" />
						{SCOPE_TEXT[scope]}
					</li>
				))}
			</ul>
			<p className="text-fg-subtle">
				Only continue if you just chose Connect in your launcher.
			</p>
			<Problem>{error}</Problem>
			<Button
				variant="primary"
				disabled={busy}
				onClick={() =>
					run(async () => {
						const answer = await read(api.connect.$post({ json: request }));
						setAllowed(answer);
						window.location.href = answer.redirect;
					})
				}
			>
				Connect
			</Button>
		</Centered>
	);
};
