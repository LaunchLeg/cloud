import { type ReactNode, useState } from "react";
import { useLocale, useTranslations } from "use-intl";
import { Redirect, useLocation } from "wouter";
import { type Name, NameFields } from "../components/nameFields.tsx";
import { NewPasswordField } from "../components/passwordFields.tsx";
import { loadOffered, ProviderIcon } from "../components/providers.tsx";
import { Centered } from "../components/shell.tsx";
import { Button, Field, Problem, Waiting } from "../components/ui.tsx";
import { api, read, useAction, useLoaded } from "../lib/api.ts";
import { arrival } from "../lib/arrival.ts";
import { useErrorText } from "../lib/i18n.tsx";
import { useSession } from "../lib/session.tsx";
import { useSite } from "../lib/site.tsx";
import { useLinkToken } from "../lib/token.ts";

const PasswordForm = ({ onTry }: { onTry: () => void }) => {
	const t = useTranslations("sign_in");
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
				label={t("username")}
				value={username}
				onChange={(event) => setUsername(event.target.value)}
				autoComplete="username"
				autoCapitalize="none"
				spellCheck={false}
				maxLength={40}
				required
			/>
			<Field
				label={t("password")}
				type="password"
				value={password}
				onChange={(event) => setPassword(event.target.value)}
				autoComplete="current-password"
				maxLength={200}
				required
			/>
			<Problem>{error}</Problem>
			<Button type="submit" variant="primary" disabled={busy}>
				{t("button")}
			</Button>
		</form>
	);
};

const CodeForm = ({ onTry }: { onTry: () => void }) => {
	const t = useTranslations("sign_in");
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
				label={t("code")}
				hint={t("code_hint")}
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
				{t("button")}
			</Button>
		</form>
	);
};

const ProviderButtons = ({
	providers,
}: {
	providers: Offered["providers"];
}) => {
	const t = useTranslations("sign_in");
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
					{t("continue_with", { provider: name })}
				</Button>
			))}
			<Problem>{error}</Problem>
		</div>
	);
};

/** What people should know before they have an account. */
const BeforeJoining = () => {
	const t = useTranslations("join");
	const { privacyUrl, termsUrl, inactiveMonths } = useSite();
	const link = (url: string | null) => (text: ReactNode) => (
		<a
			href={url ?? undefined}
			target="_blank"
			rel="noreferrer"
			className="text-highlight underline"
		>
			{text}
		</a>
	);
	return (
		<div className="flex flex-col gap-2 text-fg-subtle">
			<p>{t("not_encrypted")}</p>
			{inactiveMonths && <p>{t("inactive", { months: inactiveMonths })}</p>}
			{termsUrl && <p>{t.rich("terms", { link: link(termsUrl) })}</p>}
			{privacyUrl && <p>{t.rich("privacy", { link: link(privacyUrl) })}</p>}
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
	const t = useTranslations("join");
	const { refresh } = useSession();
	const { busy, error, run } = useAction();
	const [name, setName] = useState<Name>({
		username: signup.username,
		displayName: "",
	});
	return (
		<Centered title={t("title")}>
			<p className="text-fg-muted">
				{t.rich("with", {
					name: signup.name,
					provider,
					b: (text) => (
						<strong className="font-medium text-fg wrap-anywhere">
							{text}
						</strong>
					),
				})}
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
					{t("button")}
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
				{t("another_way")}
			</Button>
			<p className="text-fg-subtle">{t("have_account", { provider })}</p>
		</Centered>
	);
};

/** Nobody is signed in, and there is no link. */
export const SignedOut = () => {
	const t = useTranslations("sign_in");
	const locale = useLocale();
	const errorText = useErrorText();
	const { data: offered, error, reload } = useLoaded(loadOffered);
	const [byCode, setByCode] = useState(false);
	const [problem, setProblem] = useState(arrival.problem);
	const forget = () => {
		arrival.problem = undefined;
		setProblem(undefined);
	};
	if (!offered)
		return (
			<Centered title={t("title")}>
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
		<Centered title={t("title")}>
			<Problem>{problem && errorText(problem)}</Problem>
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
					{byCode ? t("another_way") : t("use_code")}
				</Button>
			)}
			{open && !byCode && (
				<p className="text-fg-muted">
					{t("new_here", {
						providers: new Intl.ListFormat(locale, {
							type: "disjunction",
						}).format(providers.map(({ name }) => name)),
					})}
				</p>
			)}
			<p className="text-fg-subtle">
				{t.rich("help", {
					b: (text) => (
						<strong className="font-medium text-fg-muted">{text}</strong>
					),
				})}
			</p>
		</Centered>
	);
};

/** An address for a link, without one. */
const NoLink = () =>
	useSession().me ? <Redirect to="/" replace /> : <SignedOut />;

/** A sign-in link. Only the button uses it up, so a chat's preview doesn't. */
export const LoginPage = () => {
	const t = useTranslations("sign_in");
	const token = useLinkToken();
	const { refresh } = useSession();
	const [, navigate] = useLocation();
	const { busy, error, run } = useAction();
	if (!token) return <NoLink />;
	return (
		<Centered title={t("title")}>
			<p className="text-fg-muted">{t("link_hint")}</p>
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
				{t("button")}
			</Button>
		</Centered>
	);
};

export const InvitePage = () => {
	const t = useTranslations("join");
	const token = useLinkToken();
	const { refresh } = useSession();
	const [, navigate] = useLocation();
	const { busy, error, run } = useAction();
	const [name, setName] = useState<Name>({ username: "", displayName: "" });
	const [password, setPassword] = useState("");
	const { data: offered } = useLoaded(loadOffered);
	if (!token) return <NoLink />;
	return (
		<Centered title={t("title")}>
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
							offered.providers.length ? t("password_optional") : t("password")
						}
						hint={offered.providers.length ? t("password_hint") : undefined}
						value={password}
						onChange={(event) => setPassword(event.target.value)}
						required={!offered.providers.length}
					/>
				)}
				<BeforeJoining />
				<Problem>{error}</Problem>
				<Button type="submit" variant="primary" disabled={busy}>
					{t("button")}
				</Button>
			</form>
		</Centered>
	);
};
