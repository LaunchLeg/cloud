import { RiHistoryLine } from "@remixicon/react";
import { type ReactNode, useCallback, useState } from "react";
import {
	Badge,
	Button,
	Card,
	Confirm,
	PageTitle,
	Problem,
	Row,
	Rows,
	Stat,
	Stats,
	Waiting,
} from "../components/ui.tsx";
import { api, read, useAction, useLoaded } from "../lib/api.ts";
import { date, plural, played as time } from "../lib/format.ts";

const load = () => read(api.library.$get());
type Loaded = Awaited<ReturnType<typeof load>>;
type Library = NonNullable<Loaded["library"]>;
type Version = Loaded["versions"][number];

const SHOWN = 5;

/** The first few rows of a card, and the rest when asked for. */
const Some = <T,>({
	items,
	empty,
	children,
}: {
	items: T[];
	empty: string;
	children: (item: T) => ReactNode;
}) => {
	const [all, setAll] = useState(false);
	if (!items.length) return <p className="text-fg-muted">{empty}</p>;
	return (
		<>
			<Rows>{(all ? items : items.slice(0, SHOWN)).map(children)}</Rows>
			{items.length > SHOWN && (
				<Button className="self-start" onClick={() => setAll(!all)}>
					{all ? "Show fewer" : `Show all ${items.length}`}
				</Button>
			)}
		</>
	);
};

const Contents = ({ library }: { library: Library }) => {
	const { played, favourites, collections, registries, settings } = library;
	return (
		<>
			<Card title="Most played">
				<Some
					items={played}
					empty="Games show up here once you played them from a launcher."
				>
					{(game) => (
						<Row
							key={game.id}
							title={game.name}
							actions={
								<span className="text-fg-muted tabular-nums">
									{time(game.seconds)}
								</span>
							}
						>
							{plural(game.launches, "launch", "launches")}
							{game.lastAt && `, last ${date(game.lastAt)}`}
						</Row>
					)}
				</Some>
			</Card>
			<Card title="Favourites and collections">
				<Some
					items={[
						...(favourites.length
							? [{ id: "", name: "Favourites", games: favourites }]
							: []),
						...collections,
					]}
					empty="None yet. Make them in the launcher's library."
				>
					{({ id, name, games }) => (
						<Row
							key={id}
							title={name}
							actions={
								<span className="text-fg-muted tabular-nums">
									{plural(games.length, "game")}
								</span>
							}
						>
							{games.join(", ")}
						</Row>
					)}
				</Some>
			</Card>
			<Card title="Registries">
				<Some
					items={registries}
					empty="None were added besides the launcher's own."
				>
					{({ name, url }) => (
						<Row key={url} title={name || url}>
							{name && url}
						</Row>
					)}
				</Some>
			</Card>
			<Card title="Launcher settings">
				<Some items={settings} empty="All are at their defaults.">
					{({ key, name, value }) => (
						<Row
							key={key}
							title={name}
							actions={<span className="text-fg-muted">{value}</span>}
						/>
					)}
				</Some>
			</Card>
		</>
	);
};

const from = ({ device, restoredFrom }: Version) =>
	restoredFrom
		? `Restored here, from ${date(restoredFrom)}`
		: (device ?? "A disconnected launcher");

const Restore = ({
	version,
	newest,
	onDone,
	onClose,
}: {
	version: Version;
	newest: number;
	onDone: () => Promise<void>;
	onClose: () => void;
}) => {
	const { data: changes, error: failed } = useLoaded(
		useCallback(
			() =>
				read(
					api.library[":revision"].changes.$get({
						param: { revision: String(version.revision) },
					}),
				),
			[version.revision],
		),
	);
	const { busy, error, run } = useAction();
	return (
		<Confirm
			title={`Go back to ${date(version.createdAt)}?`}
			action="Restore"
			variant="primary"
			error={error}
			busy={busy}
			disabled={!changes?.length}
			onClose={onClose}
			onConfirm={() =>
				run(async () => {
					await read(
						api.library[":revision"].restore.$post({
							param: { revision: String(version.revision) },
							json: { newest },
						}),
					);
					await onDone();
				})
			}
		>
			{!changes ? (
				<Waiting error={failed} />
			) : changes.length ? (
				<>
					<ul className="flex max-h-72 flex-col gap-2 overflow-y-auto">
						{changes.map(({ about, change }) => (
							<li key={`${about} ${change}`} className="wrap-anywhere">
								<span className="font-medium text-fg">{about}</span> {change}
							</li>
						))}
					</ul>
					<p>
						Your launchers take this in the next time they sync. Play time stays
						as it is now, and you can undo this the same way.
					</p>
				</>
			) : (
				<p>
					Nothing would change: apart from play time, it is the same as now.
				</p>
			)}
		</Confirm>
	);
};

const History = ({
	versions,
	reload,
}: {
	versions: Version[];
	reload: () => Promise<void>;
}) => {
	const [asked, setAsked] = useState<Version>();
	const newest = versions[0]?.revision ?? 0;
	return (
		<Card title="Earlier versions">
			<p className="text-fg-muted">
				The last 10, and the last one of each day for 2 weeks. Go back to one if
				a collection or a setting got lost.
			</p>
			<Some items={versions} empty="None yet.">
				{(version) => (
					<Row
						key={version.revision}
						title={date(version.createdAt)}
						actions={
							version.revision === newest ? (
								<Badge>Now</Badge>
							) : (
								<Button
									aria-label={`Restore the version of ${date(version.createdAt)}`}
									onClick={() => setAsked(version)}
								>
									<RiHistoryLine />
									Restore
								</Button>
							)
						}
					>
						{from(version)}
					</Row>
				)}
			</Some>
			{asked && (
				<Restore
					key={asked.revision}
					version={asked}
					newest={newest}
					onClose={() => setAsked(undefined)}
					onDone={async () => {
						await reload();
						setAsked(undefined);
					}}
				/>
			)}
		</Card>
	);
};

export const LibraryPage = () => {
	const { data, error, reload } = useLoaded(load);
	const newest = data?.versions[0];
	return (
		<>
			<PageTitle>Library and settings</PageTitle>
			{!data ? (
				<Waiting error={error} />
			) : !data.library || !newest ? (
				<Card>
					<p className="text-fg-muted">
						Nothing is synced yet. In a connected launcher, open Settings, find
						Cloud and turn on Settings and library.
					</p>
				</Card>
			) : (
				<>
					<Problem>{(error as Error | undefined)?.message}</Problem>
					<p className="text-fg-muted">
						The same in every connected launcher. Last changed{" "}
						{date(newest.createdAt)}: {from(newest)}.
					</p>
					<Stats>
						<Stat label="Play time">
							{time(
								data.library.played.reduce(
									(sum, { seconds }) => sum + seconds,
									0,
								),
							)}
						</Stat>
						<Stat label="Games played">{data.library.played.length}</Stat>
						<Stat label="Collections">{data.library.collections.length}</Stat>
						<Stat label="Registries">{data.library.registries.length}</Stat>
					</Stats>
					<Contents library={data.library} />
					<History versions={data.versions} reload={reload} />
				</>
			)}
		</>
	);
};
