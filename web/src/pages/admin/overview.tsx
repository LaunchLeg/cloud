import { Link } from "wouter";
import {
	Card,
	PageTitle,
	Row,
	Rows,
	Stat,
	Stats,
	Usage,
	Waiting,
} from "../../components/ui.tsx";
import { api, read, useLoaded } from "../../lib/api.ts";
import { bytes, date } from "../../lib/format.ts";

const load = () => read(api.admin.overview.$get());

export const OverviewPage = () => {
	const { data, error } = useLoaded(load);
	if (!data)
		return (
			<>
				<PageTitle>Server</PageTitle>
				<Waiting error={error} />
			</>
		);
	const { people, invites, saves, limits, disk } = data;
	const launchers = people.reduce((sum, one) => sum + one.launchers, 0);
	const largest = people
		.filter(({ usedBytes }) => usedBytes > 0)
		.sort((a, b) => b.usedBytes - a.usedBytes)
		.slice(0, 5);
	return (
		<>
			<PageTitle>Server</PageTitle>
			<Stats>
				<Stat label="People">
					{limits.accounts === null
						? people.length
						: `${people.length} of ${limits.accounts}`}
				</Stat>
				<Stat label="Open invitations">{invites}</Stat>
				<Stat label="Launchers">{launchers}</Stat>
				<Stat label="Saves">{saves.count}</Stat>
			</Stats>
			<Card title="Space">
				{disk ? (
					<Usage
						label="The server's disk, with everything on it"
						used={disk.totalBytes - disk.freeBytes}
						total={disk.totalBytes}
					/>
				) : null}
				{limits.total === null ? (
					<p className="text-fg-muted">Saves take {bytes(saves.bytes)}.</p>
				) : (
					<Usage label="Saves" used={saves.bytes} total={limits.total} />
				)}
			</Card>
			{largest.length > 0 && (
				<Card title="Who uses the most">
					<Rows>
						{largest.map((person) => (
							<Row
								key={person.id}
								title={
									<Link
										to={`/admin/people/${person.id}`}
										className="hover:underline"
									>
										@{person.username}
									</Link>
								}
								actions={
									<span className="text-fg-muted tabular-nums">
										{bytes(person.usedBytes)}
									</span>
								}
							>
								{person.lastSeenAt
									? `Last seen ${date(person.lastSeenAt)}`
									: "No launcher connected"}
							</Row>
						))}
					</Rows>
				</Card>
			)}
		</>
	);
};
