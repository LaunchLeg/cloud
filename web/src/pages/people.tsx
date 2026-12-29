import { RiCloseLine, RiUserAddLine } from "@remixicon/react";
import { useState } from "react";
import {
	Button,
	Card,
	Confirm,
	Field,
	LinkToCopy,
	Problem,
	Row,
	Rows,
	Waiting,
} from "../components/ui.tsx";
import { api, read, useAction, useLoaded } from "../lib/api.ts";
import { bytes, date } from "../lib/format.ts";

const MB = 1024 * 1024;

const load = async () => {
	const [users, invites] = await Promise.all([
		read(api.users.$get()),
		read(api.invites.$get()),
	]);
	return { users, invites };
};
type Person = Awaited<ReturnType<typeof load>>["users"][number];

const Invite = ({ onMade }: { onMade: () => Promise<void> }) => {
	const [note, setNote] = useState("");
	const [url, setUrl] = useState<string>();
	const { busy, error, run } = useAction();
	return (
		<Card title="Invite someone">
			<form
				className="flex flex-wrap items-end gap-3"
				onSubmit={(event) => {
					event.preventDefault();
					run(async () => {
						const made = await read(api.invites.$post({ json: { note } }));
						setUrl(made.url);
						setNote("");
						await onMade();
					});
				}}
			>
				<div className="min-w-0 flex-1 basis-60">
					<Field
						label="Who is it for? (optional)"
						value={note}
						onChange={(event) => setNote(event.target.value)}
						maxLength={80}
					/>
				</div>
				<Button type="submit" variant="primary" disabled={busy}>
					<RiUserAddLine />
					Create link
				</Button>
			</form>
			<Problem>{error}</Problem>
			{url && (
				<LinkToCopy
					url={url}
					hint="Makes one account, within a day. It isn't shown again."
				/>
			)}
		</Card>
	);
};

const PersonRow = ({
	person,
	onChanged,
	onDelete,
}: {
	person: Person;
	onChanged: () => Promise<void>;
	onDelete: () => void;
}) => {
	const [url, setUrl] = useState<string>();
	const [quota, setQuota] = useState<string>();
	const { busy, error, run } = useAction();
	const param = { id: person.id };
	const suspended = person.status === "suspended";
	const change = (json: {
		status?: Person["status"];
		quotaMb?: number | null;
	}) =>
		run(async () => {
			await read(api.users[":id"].$patch({ param, json }));
			await onChanged();
			setQuota(undefined);
		});
	return (
		<Row
			title={
				<>
					{person.displayName ? `${person.displayName} ` : ""}
					<span className={person.displayName ? "text-fg-subtle" : ""}>
						@{person.username}
					</span>
				</>
			}
			actions={
				<>
					<Button
						variant="ghost"
						disabled={busy || suspended}
						onClick={() =>
							run(async () => {
								const made = await read(
									api.users[":id"]["login-link"].$post({ param }),
								);
								setUrl(made.url);
							})
						}
					>
						Sign-in link
					</Button>
					{person.role === "member" && (
						<>
							<Button
								variant="ghost"
								disabled={busy}
								onClick={() =>
									setQuota(
										quota === undefined
											? String(Math.round((person.quotaBytes ?? 0) / MB) || "")
											: undefined,
									)
								}
							>
								Space
							</Button>
							<Button
								variant="ghost"
								disabled={busy}
								onClick={() =>
									change({ status: suspended ? "active" : "suspended" })
								}
							>
								{suspended ? "Let back in" : "Suspend"}
							</Button>
							<Button variant="ghost" disabled={busy} onClick={onDelete}>
								Delete
							</Button>
						</>
					)}
				</>
			}
		>
			<div className="flex flex-col gap-2">
				<span>
					{[
						person.role === "owner" && "Owner",
						suspended && "Suspended",
						`${bytes(person.usedBytes)}${person.quotaBytes ? ` of ${bytes(person.quotaBytes)}` : ""} used`,
						`since ${date(person.createdAt)}`,
					]
						.filter(Boolean)
						.join(", ")}
				</span>
				<Problem>{error}</Problem>
				{quota !== undefined && (
					<form
						className="flex flex-wrap items-end gap-2 text-fg"
						onSubmit={(event) => {
							event.preventDefault();
							change({ quotaMb: quota ? Number(quota) : null });
						}}
					>
						<div className="w-60">
							<Field
								label="Space in MB (empty: the default)"
								type="number"
								min={1}
								step={1}
								value={quota}
								onChange={(event) => setQuota(event.target.value)}
							/>
						</div>
						<Button type="submit" disabled={busy}>
							Save
						</Button>
					</form>
				)}
				{url && (
					<LinkToCopy
						url={url}
						hint={`Signs in as @${person.username}, once, within a day. Send it only to them.`}
					/>
				)}
			</div>
		</Row>
	);
};

export const PeoplePage = () => {
	const { data, error, reload } = useLoaded(load);
	const [asked, setAsked] = useState<Person>();
	const action = useAction();
	const revoking = useAction();
	if (!data) return <Waiting error={error} />;
	return (
		<>
			<Invite onMade={reload} />
			{data.invites.length > 0 && (
				<Card title="Open invitations">
					<Rows>
						{data.invites.map(({ id, note, expiresAt }) => (
							<Row
								key={id}
								title={note || "No name"}
								actions={
									<Button
										variant="ghost"
										aria-label={`Cancel the invitation: ${note || "no name"}`}
										disabled={revoking.busy}
										onClick={() =>
											revoking.run(async () => {
												await read(
													api.invites[":id"].$delete({ param: { id } }),
												);
												await reload();
											})
										}
									>
										<RiCloseLine />
										Cancel
									</Button>
								}
							>
								Until {date(expiresAt)}
							</Row>
						))}
					</Rows>
					<Problem>{revoking.error}</Problem>
				</Card>
			)}
			<Card title="People">
				<Rows>
					{data.users.map((person) => (
						<PersonRow
							key={person.id}
							person={person}
							onChanged={reload}
							onDelete={() => setAsked(person)}
						/>
					))}
				</Rows>
			</Card>
			{asked && (
				<Confirm
					title={`Delete @${asked.username}?`}
					action="Delete for good"
					busy={action.busy}
					error={action.error}
					onClose={() => setAsked(undefined)}
					onConfirm={() =>
						action.run(async () => {
							await read(api.users[":id"].$delete({ param: { id: asked.id } }));
							await reload();
							setAsked(undefined);
						})
					}
				>
					<p>
						Their account, save backups ({bytes(asked.usedBytes)}) and data go
						for good. To only keep them out, suspend them instead.
					</p>
				</Confirm>
			)}
		</>
	);
};
