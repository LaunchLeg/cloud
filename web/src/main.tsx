import "@fontsource/roboto/400.css";
import "@fontsource/roboto/500.css";
import "./app.css";
import { StrictMode, useCallback, useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { Redirect, Route, Switch } from "wouter";
import { Centered, Shell } from "./components/shell.tsx";
import { Button, Waiting } from "./components/ui.tsx";
import { RequestError } from "./lib/api.ts";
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
		<Route path="/login" component={LoginPage} />
		<Route path="/invite" component={InvitePage} />
		{me?.choosePassword && <Route component={ChoosePasswordPage} />}
		<Route path="/connect" component={ConnectPage} />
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
				<SignedOut />
			)}
		</Route>
	</Switch>
);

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
			<Centered title="The panel can't be shown">
				<Waiting error={error} />
				<Button onClick={refresh}>Try again</Button>
			</Centered>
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
			<App />
		</StrictMode>,
	);
