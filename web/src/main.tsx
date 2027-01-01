import "@fontsource/roboto/400.css";
import "@fontsource/roboto/500.css";
import "./app.css";
import { StrictMode, useCallback, useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { useTranslations } from "use-intl";
import { Redirect, Route, Switch } from "wouter";
import { Shell } from "./components/shell.tsx";
import { Button, Waiting } from "./components/ui.tsx";
import { RequestError } from "./lib/api.ts";
import { InEnglish, Localized } from "./lib/i18n.tsx";
import { loadMe, type Me, SessionContext } from "./lib/session.tsx";
import { loadSite, type Site, SiteContext } from "./lib/site.tsx";
import { AccountPage } from "./pages/account.tsx";
import { AddPersonPage } from "./pages/admin/add.tsx";
import { OverviewPage } from "./pages/admin/overview.tsx";
import { PeoplePage } from "./pages/admin/people.tsx";
import { PersonPage } from "./pages/admin/person.tsx";
import { SettingsPage } from "./pages/admin/settings.tsx";
import { ChoosePasswordPage } from "./pages/choosePassword.tsx";
import { ConnectPage } from "./pages/connect.tsx";
import { DevicesPage } from "./pages/devices.tsx";
import { HomePage } from "./pages/home.tsx";
import { LibraryPage } from "./pages/library.tsx";
import { SavesPage } from "./pages/saves.tsx";
import { InvitePage, LoginPage, SignedOut } from "./pages/signIn.tsx";

const Pages = ({ me }: { me: Me | undefined }) => (
	<Switch>
		<Route path="/login">
			<Localized>
				<LoginPage />
			</Localized>
		</Route>
		<Route path="/invite">
			<Localized>
				<InvitePage />
			</Localized>
		</Route>
		{me?.choosePassword && (
			<Route>
				<Localized>
					<ChoosePasswordPage />
				</Localized>
			</Route>
		)}
		<Route path="/connect">
			<Localized>
				<ConnectPage />
			</Localized>
		</Route>
		<Route>
			{me ? (
				<Shell>
					<Switch>
						<Route path="/" component={HomePage} />
						<Route path="/devices" component={DevicesPage} />
						<Route path="/saves" component={SavesPage} />
						<Route path="/library" component={LibraryPage} />
						<Route path="/account" component={AccountPage} />
						{me.role === "owner" && (
							<>
								<Route path="/admin" component={OverviewPage} />
								<Route path="/admin/people" component={PeoplePage} />
								<Route path="/admin/people/new" component={AddPersonPage} />
								<Route path="/admin/people/:id">
									{({ id }) => <PersonPage key={id} id={id} />}
								</Route>
								<Route path="/admin/settings" component={SettingsPage} />
							</>
						)}
						<Route>
							<Redirect to="/" replace />
						</Route>
					</Switch>
				</Shell>
			) : (
				<Localized>
					<SignedOut />
				</Localized>
			)}
		</Route>
	</Switch>
);

/** Shown before anything of the server is known, its name too. */
const Broken = ({
	error,
	onRetry,
}: {
	error: unknown;
	onRetry: () => void;
}) => {
	const t = useTranslations("broken");
	return (
		<main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-4 px-4 py-8">
			<h1>{t("title")}</h1>
			<Waiting error={error} />
			<Button onClick={onRetry}>{t("retry")}</Button>
		</main>
	);
};

const App = () => {
	const [site, setSite] = useState<Site>();
	const [me, setMe] = useState<Me>();
	const [ready, setReady] = useState(false);
	const [error, setError] = useState<unknown>();
	const refresh = useCallback(async () => {
		try {
			setSite(await loadSite());
			setMe(await loadMe());
			setError(undefined);
		} catch (err) {
			if (err instanceof RequestError && err.status === 401) setMe(undefined);
			else setError(err);
		}
		setReady(true);
	}, []);
	useEffect(() => {
		void refresh();
	}, [refresh]);
	const session = useMemo(() => ({ me, refresh }), [me, refresh]);

	if (!ready) return null;
	if (!site || (error && !me))
		return (
			<Localized>
				<Broken error={error} onRetry={refresh} />
			</Localized>
		);
	return (
		<SiteContext value={site}>
			<SessionContext value={session}>
				<Pages me={me} />
			</SessionContext>
		</SiteContext>
	);
};

const root = document.getElementById("root");
if (root)
	createRoot(root).render(
		<StrictMode>
			<InEnglish>
				<App />
			</InEnglish>
		</StrictMode>,
	);
