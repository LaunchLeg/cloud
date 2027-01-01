import { useState } from "react";
import { Redirect, useLocation } from "wouter";
import { type Name, NameFields } from "../components/nameFields.tsx";
import { NewPasswordField } from "../components/passwordFields.tsx";
import { loadOffered, ProviderIcon } from "../components/providers.tsx";
import { Centered } from "../components/shell.tsx";
import { Button, Field, Problem, Waiting } from "../components/ui.tsx";
import { api, read, useAction, useLoaded } from "../lib/api.ts";
import { arrival } from "../lib/arrival.ts";
import { useSession } from "../lib/session.tsx";
import { useSite } from "../lib/site.tsx";
import { useLinkToken } from "../lib/token.ts";

const PasswordForm = ({ onTry }: { onTry: () => void }) => {
	const { refresh } = useSession();
	const { busy, error, run } = useAction();
	const [username, setUsername] = useState("");
	const [password, setPassword] = useState("");
	return (
		<form
			className="flex flex-col gap-4"
			onSubmit={(event) => {
				event.preventDefault();
				run(async () => {
					onTry();
					await read(
						api.login.password.$post({ json: { username, password } }),
					);
					await refresh();
				});
			}}
		>
			<Field
				label="Username"
				value={username}
				onChange={(event) => setUsername(event.target.value)}
				autoComplete="username"
				autoCapitalize="none"
				spellCheck={false}
				maxLength={40}
				required
			/>
			<Field
				label="Password"
				type="password"
				value={password}
				onChange={(event) => setPassword(event.target.value)}
				autoComplete="current-password"
				maxLength={200}
				required
			/>
			<Problem>{error}</Problem>
			<Button type="submit" variant="primary" disabled={busy}>
				Sign in
			</Button>
		</form>
	);
};

const CodeForm = ({ onTry }: { onTry: () => void }) => {
	const { refresh } = useSession();
	const { busy, error, run } = useAction();
	const [code, setCode] = useState("");
	return (
		<form
			className="flex flex-col gap-4"
			onSubmit={(event) => {
				event.preventDefault();
				run(async () => {
					onTry();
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
	);
};

const ProviderButtons = ({
	providers,
}: {
	providers: Offered["providers"];
}) => {
	const { busy, error, run } = useAction();
	return (
		<div className="flex flex-col gap-2">
			{providers.map(({ id, name }) => (
				<Button
					key={id}
					disabled={busy}
					onClick={() =>
						run(async () => {
							// Back to this page: a launcher may be waiting on it
							const { pathname, search } = window.location;
							const { url } = await read(
								api.oauth[":provider"].$post({
									param: { provider: id },
									json: { to: pathname + search },
								}),
							);
							window.location.href = url;
						})
					}
				>
					<ProviderIcon id={id} />
					Continue with {name}
				</Button>
			))}
			<Problem>{error}</Problem>
		</div>
	);
};

/** What people should know before they have an account. */
const BeforeJoining = () => {
	const { privacyUrl, termsUrl } = useSite();
	const link = (url: string, label: string) => (
		<a
			href={url}
			target="_blank"
			rel="noreferrer"
			className="text-highlight underline"
		>
			{label}
		</a>
	);
	return (
		<div className="flex flex-col gap-2 text-fg-subtle">
			<p>
				Your saves and settings aren't encrypted on the server: whoever runs it
				can read them, and sign in as you.
			</p>
			{termsUrl && privacyUrl ? (
				<p>
					By creating an account you accept the {link(termsUrl, "terms")}. What
					happens with your data is in the {link(privacyUrl, "privacy policy")}.
				</p>
			) : termsUrl ? (
				<p>By creating an account you accept the {link(termsUrl, "terms")}.</p>
			) : privacyUrl ? (
				<p>
					What happens with your data is in the{" "}
					{link(privacyUrl, "privacy policy")}.
				</p>
			) : null}
		</div>
	);
};

type Offered = Awaited<ReturnType<typeof loadOffered>>;

/** Someone new came back from a provider: a username is all that is missing. */
const SignUp = ({
	signup,
	provider,
	onCancelled,
}: {
	signup: NonNullable<Offered["signup"]>;
	provider: string;
	onCancelled: () => Promise<unknown>;
}) => {
	const { refresh } = useSession();
	const { busy, error, run } = useAction();
	const [name, setName] = useState<Name>({
		username: signup.username,
		displayName: "",
	});
	return (
		<Centered title="Create your account">
			<p className="text-fg-muted">
				You will sign in with{" "}
				<strong className="font-medium text-fg wrap-anywhere">
					{signup.name}
				</strong>{" "}
				on {provider}.
			</p>
			<form
				className="flex flex-col gap-4"
				onSubmit={(event) => {
					event.preventDefault();
					run(async () => {
						await read(api.signup.$post({ json: name }));
						// Stays on this page: a launcher may be waiting on it
						await refresh();
					});
				}}
			>
				<NameFields name={name} onChange={setName} />
				<BeforeJoining />
				<Problem>{error}</Problem>
				<Button type="submit" variant="primary" disabled={busy}>
					Create account
				</Button>
			</form>
			<Button
				variant="ghost"
				disabled={busy}
				onClick={() =>
					run(async () => {
						await read(api.signup.$delete());
						await onCancelled();
					})
				}
			>
				Sign in another way
			</Button>
			<p className="text-fg-subtle">
				Already have an account here? Sign in to it another way, then link{" "}
				{provider} under Account.
			</p>
		</Centered>
	);
};

/** Nobody is signed in, and there is no link. */
export const SignedOut = () => {
	const { data: offered, error, reload } = useLoaded(loadOffered);
	const [byCode, setByCode] = useState(false);
	const [problem, setProblem] = useState(arrival.problem);
	const forget = () => {
		arrival.problem = undefined;
		setProblem(undefined);
	};
	if (!offered)
		return (
			<Centered title="Sign in">
				<Waiting error={error} />
			</Centered>
		);
	const { passwords, providers, open, signup } = offered;
	if (signup)
		return (
			<SignUp
				signup={signup}
				provider={
					providers.find(({ id }) => id === signup.provider)?.name ??
					signup.provider
				}
				onCancelled={reload}
			/>
		);
	const others = passwords || providers.length > 0;
	return (
		<Centered title="Sign in">
			<Problem>{problem}</Problem>
			{byCode || !others ? (
				<CodeForm onTry={forget} />
			) : (
				<>
					{passwords && <PasswordForm onTry={forget} />}
					{providers.length > 0 && <ProviderButtons providers={providers} />}
				</>
			)}
			{others && (
				<Button variant="ghost" onClick={() => setByCode(!byCode)}>
					{byCode ? "Sign in another way" : "Use a code from another computer"}
				</Button>
			)}
			{open && !byCode && (
				<p className="text-fg-muted">
					New here? Continue with{" "}
					{new Intl.ListFormat("en", { type: "disjunction" }).format(
						providers.map(({ name }) => name),
					)}{" "}
					to create an account.
				</p>
			)}
			<p className="text-fg-subtle">
				Can't sign in? Choose{" "}
				<strong className="font-medium text-fg-muted">Open panel</strong> in a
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
	const [password, setPassword] = useState("");
	const { data: offered } = useLoaded(loadOffered);
	if (!token) return <NoLink />;
	return (
		<Centered title="Create your account">
			<form
				className="flex flex-col gap-4"
				onSubmit={(event) => {
					event.preventDefault();
					run(async () => {
						await read(
							api.invite.$post({
								json: { token, ...name, password: password || undefined },
							}),
						);
						await refresh();
						// Without a password: where they add a way to sign in next time
						navigate(password ? "/" : "/account", { replace: true });
					});
				}}
			>
				<NameFields name={name} onChange={setName} />
				{offered?.passwords && (
					<NewPasswordField
						label={
							offered.providers.length ? "Password (optional)" : "Password"
						}
						hint={
							offered.providers.length
								? "At least 10 characters. Or link another account in the next step."
								: undefined
						}
						value={password}
						onChange={(event) => setPassword(event.target.value)}
						required={!offered.providers.length}
					/>
				)}
				<BeforeJoining />
				<Problem>{error}</Problem>
				<Button type="submit" variant="primary" disabled={busy}>
					Create account
				</Button>
			</form>
		</Centered>
	);
};
