import {
	RiDeleteBinLine,
	RiDownload2Line,
	RiLockLine,
	RiLockUnlockLine,
} from "@remixicon/react";
import { useState } from "react";
import {
	Button,
	Card,
	Confirm,
	Problem,
	Row,
	Rows,
	Waiting,
} from "../components/ui.tsx";
import { api, read, useAction, useLoaded } from "../lib/api.ts";
import { bytes, date } from "../lib/format.ts";
import { useMe } from "../lib/session.tsx";

const load = () => read(api.backups.$get());
type Backup = Awaited<ReturnType<typeof load>>[number];

const Usage = () => {
	const { usedBytes, quotaBytes } = useMe().me.storage;
	const share = Math.min(100, (usedBytes / quotaBytes) * 100);
	return (
		<div className="flex flex-col gap-2">
			<div className="flex justify-between text-fg-muted">
				<span>Used space</span>
				<span className="tabular-nums">
					{bytes(usedBytes)} of {bytes(quotaBytes)}
				</span>
			</div>
			{/* biome-ignore lint/a11y/useSemanticElements: browsers each draw a meter their own way */}
			<div
				role="meter"
				aria-label="Used space"
				aria-valuemin={0}
				aria-valuemax={quotaBytes}
				aria-valuenow={usedBytes}
				className="h-2 overflow-hidden rounded-full bg-tint-hover"
			>
				<div
					className={`h-full ${share > 90 ? "bg-danger-hover" : "bg-focus"}`}
					style={{ width: `${share}%` }}
				/>
			</div>
		</div>
	);
};

export const SavesPage = () => {
	const { data: backups, error, reload } = useLoaded(load);
	const { refresh } = useMe();
	const [asked, setAsked] = useState<Backup>();
	const deleting = useAction();
	const locking = useAction();
	if (!backups) return <Waiting error={error} />;

	const games = new Map<string, Backup[]>();
	for (const backup of backups)
		games.set(backup.appId, [...(games.get(backup.appId) ?? []), backup]);

	return (
		<>
			<Usage />
			<Problem>{locking.error}</Problem>
			{!backups.length && (
				<Card title="No saves yet">
					<p className="text-fg-muted">
						A connected launcher uploads a game's saves after you play it.
					</p>
				</Card>
			)}
			{[...games].map(([appId, list]) => (
				<Card key={appId} title={list[0]?.appName}>
					<Rows>
						{list.map((backup) => {
							const made = date(backup.madeAt);
							return (
								<Row
									key={backup.id}
									title={backup.name || made}
									actions={
										<>
											<a
												href={`/api/panel/backups/${backup.id}/content`}
												download
												aria-label={`Download the backup of ${made}`}
												title="Download"
												className="flex size-9 items-center justify-center rounded-control text-fg-muted transition-colors hover:bg-tint hover:text-fg"
											>
												<RiDownload2Line className="size-4.5" />
											</a>
											<Button
												variant="ghost"
												aria-label={`Lock the backup of ${made}`}
												aria-pressed={backup.locked}
												title={
													backup.locked
														? "Locked: never deleted for a newer one"
														: "Lock"
												}
												disabled={locking.busy}
												onClick={() =>
													locking.run(async () => {
														await read(
															api.backups[":id"].$patch({
																param: { id: backup.id },
																json: { locked: !backup.locked },
															}),
														);
														await reload();
													})
												}
											>
												{backup.locked ? <RiLockLine /> : <RiLockUnlockLine />}
											</Button>
											<Button
												variant="ghost"
												aria-label={`Delete the backup of ${made}`}
												title="Delete"
												onClick={() => setAsked(backup)}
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
								</Row>
							);
						})}
					</Rows>
				</Card>
			))}
			{asked && (
				<Confirm
					title="Delete this backup?"
					action="Delete"
					busy={deleting.busy}
					error={deleting.error}
					onClose={() => setAsked(undefined)}
					onConfirm={() =>
						deleting.run(async () => {
							await read(
								api.backups[":id"].$delete({ param: { id: asked.id } }),
							);
							await Promise.all([reload(), refresh()]);
							setAsked(undefined);
						})
					}
				>
					<p>
						{asked.appName}, {date(asked.madeAt)}. It can't be brought back from
						here. Copies on your computers stay.
					</p>
				</Confirm>
			)}
		</>
	);
};
