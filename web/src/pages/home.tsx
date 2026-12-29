import { Link } from "wouter";
import {
	Card,
	PageTitle,
	Row,
	Rows,
	Usage,
	Waiting,
} from "../components/ui.tsx";
import { api, read, useLoaded } from "../lib/api.ts";
import { bytes, date } from "../lib/format.ts";
import { useMe } from "../lib/session.tsx";

const load = async () => {
	const [devices, backups] = await Promise.all([
		read(api.devices.$get()),
		read(api.backups.$get()),
	]);
	// The newest of each game
	const games = new Map<string, (typeof backups)[number]>();
	for (const backup of backups)
		if (!games.has(backup.appId)) games.set(backup.appId, backup);
	return { devices, saves: [...games.values()] };
};

const SHOWN = 5;

const More = ({ to, children }: { to: string; children: string }) => (
	<Link to={to} className="text-highlight hover:underline">
		{children}
	</Link>
);

/** What someone finds when they open the panel. */
export const HomePage = () => {
	const { me } = useMe();
	const { data, error } = useLoaded(load);
	return (
		<>
			<PageTitle>{`Hello, ${me.displayName ?? me.username}`}</PageTitle>
			{/* The sidebar shows it on wide screens */}
			<div className="lg:hidden">
				<Usage used={me.storage.usedBytes} total={me.storage.quotaBytes} />
			</div>
			{!data ? (
				<Waiting error={error} />
			) : (
				<>
					<Card
						title="Launchers"
						actions={<More to="/devices">Manage devices</More>}
					>
						{data.devices.length ? (
							<Rows>
								{data.devices.slice(0, SHOWN).map((device) => (
									<Row key={device.id} title={device.name}>
										Last seen {date(device.lastSeenAt)}
									</Row>
								))}
							</Rows>
						) : (
							<p className="text-fg-muted">
								None yet. Connect one to keep your saves and settings here.
							</p>
						)}
					</Card>
					<Card
						title="Latest saves"
						actions={<More to="/saves">All saves</More>}
					>
						{data.saves.length ? (
							<Rows>
								{data.saves.slice(0, SHOWN).map((backup) => (
									<Row key={backup.id} title={backup.appName}>
										{date(backup.madeAt)}, {backup.computerName},{" "}
										{bytes(backup.size)}
									</Row>
								))}
							</Rows>
						) : (
							<p className="text-fg-muted">
								A connected launcher uploads a game's saves after you play it.
							</p>
						)}
					</Card>
				</>
			)}
		</>
	);
};
