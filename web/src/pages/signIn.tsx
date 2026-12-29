import { useState } from "react";
import { Redirect, useLocation } from "wouter";
import { type Name, NameFields } from "../components/nameFields.tsx";
import { Centered } from "../components/shell.tsx";
import { Button, Field, Problem } from "../components/ui.tsx";
import { api, read, useAction } from "../lib/api.ts";
import { useSession } from "../lib/session.tsx";
import { useLinkToken } from "../lib/token.ts";

/** Nobody is signed in, and there is no link. */
export const SignedOut = () => {
	const { refresh } = useSession();
	const { busy, error, run } = useAction();
	const [code, setCode] = useState("");
	return (
		<Centered title="Sign in">
			<form
				className="flex flex-col gap-4"
				onSubmit={(event) => {
					event.preventDefault();
					run(async () => {
						await read(api.login.code.$post({ json: { code } }));
						await refresh();
					});
				}}
			>
				<Field
					label="Code from another computer"
					hint="Where you are signed in, open Devices and choose Get a code."
					value={code}
					onChange={(event) => setCode(event.target.value)}
					placeholder="XXXXX-XXXXX"
					autoComplete="one-time-code"
					autoCapitalize="characters"
					spellCheck={false}
					maxLength={40}
					required
				/>
				<Problem>{error}</Problem>
				<Button type="submit" variant="primary" disabled={busy}>
					Sign in
				</Button>
			</form>
			<p className="text-fg-muted">
				There are no passwords here. You can also choose{" "}
				<strong className="font-medium text-fg">Open panel</strong> in a
				launcher connected on this computer, or ask the server's owner for a
				sign-in link.
			</p>
		</Centered>
	);
};

/** An address for a link, without one. */
const NoLink = () =>
	useSession().me ? <Redirect to="/" replace /> : <SignedOut />;

/** A sign-in link. Only the button uses it up, so a chat's preview doesn't. */
export const LoginPage = () => {
	const token = useLinkToken();
	const { refresh } = useSession();
	const [, navigate] = useLocation();
	const { busy, error, run } = useAction();
	if (!token) return <NoLink />;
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
	if (!token) return <NoLink />;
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
