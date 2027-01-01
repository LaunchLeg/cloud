import {
	RiArrowDownSLine,
	RiDeleteBinLine,
	RiDownload2Line,
	RiLockLine,
	RiLockUnlockLine,
} from "@remixicon/react";
import { useState } from "react";
import { type api, useAction, useLoaded } from "../lib/api.ts";
import { bytes, date, plural } from "../lib/format.ts";
import {
	Button,
	Card,
	Confirm,
	Field,
	Problem,
	Row,
	Rows,
	Waiting,
} from "./ui.tsx";

export type Backup = Awaited<
	ReturnType<Awaited<ReturnType<typeof api.backups.$get>>["json"]>
>[number];

/** Whose saves they are and how to reach them: one's own, or as the owner someone's. */
export interface BackupSource {
	load: () => Promise<Backup[]>;
	fileUrl: (id: string) => string;
	lock: (id: string, locked: boolean) => Promise<unknown>;
	remove: (id: string) => Promise<unknown>;
	removeGame: (appId: string) => Promise<unknown>;
}

interface Game {
	appId: string;
	name: string;
	size: number;
	backups: Backup[];
}

/** Newest first, as the backups come. */
const gamesOf = (backups: Backup[]) => {
	const games = new Map<string, Game>();
	for (const backup of backups) {
		const { appId, appName } = backup;
		const game = games.get(appId) ?? {
			appId,
			name: appName,
			size: 0,
			backups: [],
		};
		game.size += backup.size;
		game.backups.push(backup);
		games.set(appId, game);
	}
	return [...games.values()];
};

const BackupRow = ({
	backup,
	source,
	onChanged,
	onDelete,
}: {
	backup: Backup;
	source: BackupSource;
	onChanged: () => Promise<void>;
	onDelete: () => void;
}) => {
	const { busy, error, run } = useAction();
	const made = date(backup.madeAt);
	return (
		<Row
			title={backup.name || made}
			actions={
				<>
					<a
						href={source.fileUrl(backup.id)}
						download
						aria-label={`Download the backup of ${made}`}
						title="Download"
						className="flex size-9 items-center justify-center rounded-icon-button text-fg-muted transition-colors hover:bg-tint-strong hover:text-fg"
					>
						<RiDownload2Line className="size-4.5" />
					</a>
					<Button
						variant="ghost"
						aria-label={`Lock the backup of ${made}`}
						aria-pressed={backup.locked}
						title={
							backup.locked ? "Locked: never deleted for a newer one" : "Lock"
						}
						disabled={busy}
						onClick={() =>
							run(async () => {
								await source.lock(backup.id, !backup.locked);
								await onChanged();
							})
						}
					>
						{backup.locked ? <RiLockLine /> : <RiLockUnlockLine />}
					</Button>
					<Button
						variant="ghost"
						aria-label={`Delete the backup of ${made}`}
						title="Delete"
						onClick={onDelete}
					>
						<RiDeleteBinLine />
					</Button>
				</>
			}
		>
			{[
				backup.name && made,
				backup.instanceId,
				backup.computerName,
				bytes(backup.size),
			]
				.filter(Boolean)
				.join(", ")}
			<Problem>{error}</Problem>
		</Row>
	);
};

/** Saves by game. `source` has to stay the same object. */
export const BackupList = ({
	source,
	empty,
	onChanged,
}: {
	source: BackupSource;
	empty: string;
	/** After some were deleted */
	onChanged?: () => Promise<void>;
}) => {
	const { data: backups, error, reload } = useLoaded(source.load);
	const [search, setSearch] = useState("");
	const [asked, setAsked] = useState<Backup | Game>();
	const deleting = useAction();
	if (!backups) return <Waiting error={error} />;
	if (!backups.length)
		return (
			<Card title="No saves yet">
				<p className="text-fg-muted">{empty}</p>
			</Card>
		);

	const games = gamesOf(backups);
	const wanted = search.trim().toLowerCase();
	const shown = games.filter(({ name }) => name.toLowerCase().includes(wanted));
	return (
		<>
			{games.length > 5 && (
				<Field
					label="Find a game"
					type="search"
					value={search}
					onChange={(event) => setSearch(event.target.value)}
				/>
			)}
			{!shown.length && (
				<p className="text-fg-muted">No game has this in its name.</p>
			)}
			{shown.map((game) => (
				<details
					key={game.appId}
					open={games.length === 1 || undefined}
					className="group rounded-card border border-line bg-surface shadow-(--shadow-card)"
				>
					<summary className="flex cursor-pointer list-none items-center gap-3 rounded-card p-4 [&::-webkit-details-marker]:hidden">
						<div className="min-w-0 flex-1">
							<h2 className="font-medium wrap-anywhere">{game.name}</h2>
							<p className="text-fg-subtle">
								{plural(game.backups.length, "backup")}, {bytes(game.size)},
								newest {date(game.backups[0]?.madeAt ?? 0)}
							</p>
						</div>
						<RiArrowDownSLine className="size-5 shrink-0 text-fg-muted transition-transform group-open:rotate-180 motion-reduce:transition-none" />
					</summary>
					<div className="flex flex-col gap-6 border-line-soft border-t p-4">
						<Rows>
							{game.backups.map((backup) => (
								<BackupRow
									key={backup.id}
									backup={backup}
									source={source}
									onChanged={reload}
									onDelete={() => setAsked(backup)}
								/>
							))}
						</Rows>
						<Button
							variant="ghost"
							className="self-start"
							onClick={() => setAsked(game)}
						>
							<RiDeleteBinLine />
							Delete all of this game
						</Button>
					</div>
				</details>
			))}
			{asked && (
				<Confirm
					title={
						"backups" in asked
							? `Delete all saves of ${asked.name}?`
							: "Delete this backup?"
					}
					action="Delete"
					busy={deleting.busy}
					error={deleting.error}
					onClose={() => setAsked(undefined)}
					onConfirm={() =>
						deleting.run(async () => {
							await ("backups" in asked
								? source.removeGame(asked.appId)
								: source.remove(asked.id));
							await Promise.all([reload(), onChanged?.()]);
							setAsked(undefined);
						})
					}
				>
					<p>
						{"backups" in asked
							? `${plural(asked.backups.length, "backup")}, ${bytes(asked.size)}, the locked ones too.`
							: `${asked.appName}, ${date(asked.madeAt)}.`}{" "}
						It can't be undone here. Copies on the computers stay.
					</p>
				</Confirm>
			)}
		</>
	);
};
