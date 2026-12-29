import { useState } from "react";
import { useLocation } from "wouter";
import { type Name, NameFields } from "../components/nameFields.tsx";
import { Centered } from "../components/shell.tsx";
import { Button, Problem } from "../components/ui.tsx";
import { api, read, useAction } from "../lib/api.ts";
import { useSession } from "../lib/session.tsx";
import { useLinkToken } from "../lib/token.ts";

/** Nobody is signed in, and there is no link. */
export const SignedOut = () => (
	<Centered title="Sign in with a link">
		<p className="text-fg-muted">There are no passwords here. To sign in:</p>
		<ul className="flex list-disc flex-col gap-2 pl-5 text-fg-muted">
			<li>
				In a connected launcher, open Settings and choose{" "}
				<strong className="font-medium text-fg">Open panel</strong>.
			</li>
			<li>Or ask the server's owner for a sign-in link.</li>
		</ul>
	</Centered>
);

/** A sign-in link. Only the button uses it up, so a chat's preview doesn't. */
export const LoginPage = () => {
	const token = useLinkToken();
	const { refresh } = useSession();
	const [, navigate] = useLocation();
	const { busy, error, run } = useAction();
	if (!token) return <SignedOut />;
	return (
		<Centered title="Sign in">
			<p className="text-fg-muted">
				The link works once. This browser then stays signed in.
			</p>
			<Problem>{error}</Problem>
			<Button
				variant="primary"
				disabled={busy}
				onClick={() =>
					run(async () => {
						await read(api.login.$post({ json: { token } }));
						await refresh();
						navigate("/", { replace: true });
					})
				}
			>
				Sign in
			</Button>
		</Centered>
	);
};

export const InvitePage = () => {
	const token = useLinkToken();
	const { refresh } = useSession();
	const [, navigate] = useLocation();
	const { busy, error, run } = useAction();
	const [name, setName] = useState<Name>({ username: "", displayName: "" });
	if (!token) return <SignedOut />;
	return (
		<Centered title="Create your account">
			<form
				className="flex flex-col gap-4"
				onSubmit={(event) => {
					event.preventDefault();
					run(async () => {
						await read(api.invite.$post({ json: { token, ...name } }));
						await refresh();
						navigate("/", { replace: true });
					});
				}}
			>
				<NameFields name={name} onChange={setName} />
				<Problem>{error}</Problem>
				<Button type="submit" variant="primary" disabled={busy}>
					Create account
				</Button>
			</form>
		</Centered>
	);
};
