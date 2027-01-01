import { useCallback, useMemo, useState } from "react";
import { useLocation } from "wouter";
import { BackupList, type BackupSource } from "../../components/backups.tsx";
import { Launchers } from "../../components/launchers.tsx";
import { type Name, NameFields } from "../../components/nameFields.tsx";
import {
	GivenPasswordFields,
	generatePassword,
} from "../../components/passwordFields.tsx";
import {
	Badge,
	Button,
	Card,
	Confirm,
	Field,
	LinkToCopy,
	PageTitle,
	Problem,
	Usage,
	Waiting,
} from "../../components/ui.tsx";
import { api, read, useAction, useLoaded } from "../../lib/api.ts";
import { bytes, date, inGb, mbOf } from "../../lib/format.ts";
import { useMe } from "../../lib/session.tsx";

const loadPerson = async (id: string) => {
	const [person, { limits, passwords, providers }] = await Promise.all([
		read(api.admin.users[":id"].$get({ param: { id } })),
		read(api.admin.settings.$get()),
	]);
	return { person, limits, passwords, providers };
};
type Person = Awaited<ReturnType<typeof loadPerson>>["person"];

const savesOf = (id: string): BackupSource => {
	const { backups } = api.admin.users[":id"];
	return {
		load: () => read(backups.$get({ param: { id } })),
		fileUrl: (item) => `/api/panel/admin/users/${id}/backups/${item}/content`,
		lock: (item, locked) =>
			read(backups[":item"].$patch({ param: { id, item }, json: { locked } })),
		remove: (item) => read(backups[":item"].$delete({ param: { id, item } })),
		removeGame: (app) =>
			read(backups.$delete({ param: { id }, query: { app } })),
	};
};

const Space = ({
	person,
	standard,
	onChanged,
}: {
	person: Person;
	standard: number;
	onChanged: () => Promise<void>;
}) => {
	const [quota, setQuota] = useState(inGb(person.quotaBytes));
	const { busy, error, run } = useAction();
	const changed = quota !== inGb(person.quotaBytes);
	return (
		<Card title="Space">
			<Usage used={person.usedBytes} total={person.quotaBytes ?? standard} />
			<form
				className="flex flex-col gap-3"
				onSubmit={(event) => {
					event.preventDefault();
					run(async () => {
						await read(
							api.admin.users[":id"].$patch({
								param: { id: person.id },
								json: { quotaMb: mbOf(quota) },
							}),
						);
						await onChanged();
					});
				}}
			>
				<div className="max-w-xs">
					<Field
						label="Limit in GB"
						hint={`Empty: the server's default, ${bytes(standard)}. A lower limit deletes nothing, it only stops new saves.`}
						type="number"
						min={0.1}
						step={0.1}
						placeholder={inGb(standard)}
						value={quota}
						onChange={(event) => setQuota(event.target.value)}
					/>
				</div>
				<Problem>{error}</Problem>
				<Button
					type="submit"
					className="self-start"
					disabled={busy || !changed}
				>
					Save limit
				</Button>
			</form>
		</Card>
	);
};

const Profile = ({
	person,
	onChanged,
}: {
	person: Person;
	onChanged: () => Promise<void>;
}) => {
	const [name, setName] = useState<Name>({
		username: person.username,
		displayName: person.displayName ?? "",
	});
	const { busy, error, run } = useAction();
	const changed =
		name.username !== person.username ||
		name.displayName !== (person.displayName ?? "");
	return (
		<Card title="Profile">
			<form
				className="flex flex-col gap-4"
				onSubmit={(event) => {
					event.preventDefault();
					run(async () => {
						await read(
							api.admin.users[":id"].$patch({
								param: { id: person.id },
								json: name,
							}),
						);
						await onChanged();
					});
				}}
			>
				<NameFields name={name} onChange={setName} />
				<Problem>{error}</Problem>
				<Button
					type="submit"
					className="self-start"
					disabled={busy || !changed}
				>
					Save profile
				</Button>
			</form>
		</Card>
	);
};

const GivePassword = ({
	person,
	onDone,
	onClose,
}: {
	person: Person;
	onDone: () => Promise<void>;
	onClose: () => void;
}) => {
	const [given, setGiven] = useState(() => ({
		password: generatePassword(),
		temporary: true,
	}));
	const [saved, setSaved] = useState(false);
	const { busy, error, run } = useAction();
	if (saved)
		return (
			<LinkToCopy
				url={given.password}
				hint={`The new password of @${person.username}. Send it only to them, it isn't shown again.`}
			/>
		);
	return (
		<form
			className="flex flex-col gap-4"
			onSubmit={(event) => {
				event.preventDefault();
				run(async () => {
					await read(
						api.admin.users[":id"].password.$put({
							param: { id: person.id },
							json: given,
						}),
					);
					setSaved(true);
					await onDone();
				});
			}}
		>
			<GivenPasswordFields value={given} onChange={setGiven} />
			<p className="text-fg-subtle">
				Their browsers are signed out. Their launchers stay connected.
			</p>
			<Problem>{error}</Problem>
			<div className="flex flex-wrap gap-2">
				<Button type="submit" variant="primary" disabled={busy}>
					Save password
				</Button>
				<Button variant="ghost" onClick={onClose}>
					Cancel
				</Button>
			</div>
		</form>
	);
};

const SignIn = ({
	person,
	passwords,
	providers,
	onChanged,
}: {
	person: Person;
	passwords: boolean;
	providers: { id: string; name: string }[];
	onChanged: () => Promise<void>;
}) => {
	const [giving, setGiving] = useState(false);
	const [url, setUrl] = useState<string>();
	const { busy, error, run } = useAction();
	const ways = [
		person.password &&
			(person.temporary ? "a temporary password" : "a password"),
		...person.identities.map(
			({ provider }) =>
				providers.find(({ id }) => id === provider)?.name ?? provider,
		),
	].filter(Boolean);
	return (
		<Card
			title="Signing in"
			actions={
				<div className="flex flex-wrap gap-2">
					{passwords && person.role === "member" && !giving && (
						<Button onClick={() => setGiving(true)}>
							{person.password ? "Reset password" : "Give a password"}
						</Button>
					)}
					<Button
						disabled={busy || person.status === "suspended"}
						onClick={() =>
							run(async () => {
								const made = await read(
									api.admin.users[":id"]["login-link"].$post({
										param: { id: person.id },
									}),
								);
								setUrl(made.url);
							})
						}
					>
						Sign-in link
					</Button>
				</div>
			}
		>
			<p className="text-fg-muted">
				{ways.length
					? `Signs in with ${ways.join(", ")}.`
					: "Has no password or linked account, only links and codes."}{" "}
				A sign-in link also lets them set a new password if they forgot theirs.
			</p>
			{giving && (
				<GivePassword
					person={person}
					onDone={onChanged}
					onClose={() => setGiving(false)}
				/>
			)}
			<Problem>{error}</Problem>
			{url && (
				<LinkToCopy
					key={url}
					url={url}
					hint={`Signs in as @${person.username}, once, within a day. Send it only to them.`}
				/>
			)}
		</Card>
	);
};

const Access = ({
	person,
	onChanged,
}: {
	person: Person;
	onChanged: () => Promise<void>;
}) => {
	const [, navigate] = useLocation();
	const [asking, setAsking] = useState(false);
	const [typed, setTyped] = useState("");
	const { busy, error, run } = useAction();
	const deleting = useAction();
	const param = { id: person.id };
	const suspended = person.status === "suspended";
	return (
		<Card title="Access">
			<p className="text-fg-muted">
				{suspended
					? "They are kept out: no launcher syncs and nobody can sign in. Everything of theirs is still here."
					: "Suspending keeps them out and deletes nothing. Deleting takes their account, saves and data for good."}
			</p>
			<Problem>{error}</Problem>
			<div className="flex flex-wrap gap-2">
				<Button
					disabled={busy}
					onClick={() =>
						run(async () => {
							await read(
								api.admin.users[":id"].$patch({
									param,
									json: { status: suspended ? "active" : "suspended" },
								}),
							);
							await onChanged();
						})
					}
				>
					{suspended ? "Let back in" : "Suspend"}
				</Button>
				<Button variant="danger" onClick={() => setAsking(true)}>
					Delete account
				</Button>
			</div>
			{asking && (
				<Confirm
					title={`Delete @${person.username}?`}
					action="Delete for good"
					busy={deleting.busy}
					error={deleting.error}
					disabled={typed !== person.username}
					onClose={() => {
						setAsking(false);
						setTyped("");
					}}
					onConfirm={() =>
						deleting.run(async () => {
							await read(api.admin.users[":id"].$delete({ param }));
							navigate("/admin/people", { replace: true });
						})
					}
				>
					<p>
						Their account, saves ({bytes(person.usedBytes)}) and data go for
						good.
					</p>
					<Field
						label={`Type ${person.username} to confirm`}
						value={typed}
						onChange={(event) => setTyped(event.target.value)}
						autoComplete="off"
						autoCapitalize="none"
					/>
				</Confirm>
			)}
		</Card>
	);
};

const back = { to: "/admin/people", label: "People" };

/** One person, with all the owner can do for them. */
export const PersonPage = ({ id }: { id: string }) => {
	const { me, refresh } = useMe();
	const { data, error, reload } = useLoaded(
		useCallback(() => loadPerson(id), [id]),
	);
	const saves = useMemo(() => savesOf(id), [id]);
	if (!data)
		return (
			<>
				<PageTitle back={back}>Person</PageTitle>
				<Waiting error={error} />
			</>
		);
	const { person, limits, passwords, providers } = data;
	// The owner's own space shows on their side too
	const changed = async () => {
		await Promise.all([reload(), id === me.id && refresh()]);
	};
	const { devices } = api.admin.users[":id"];
	return (
		<>
			<PageTitle back={back}>
				{person.displayName ?? `@${person.username}`}
			</PageTitle>
			<div className="-mt-4 flex flex-wrap items-center gap-2 text-fg-subtle">
				{person.displayName && `@${person.username},`} since{" "}
				{date(person.createdAt)}
				{person.role === "owner" && <Badge>Owner</Badge>}
				{person.status === "suspended" && <Badge danger>Suspended</Badge>}
			</div>
			<Space
				key={person.quotaBytes}
				person={person}
				standard={limits.quota}
				onChanged={changed}
			/>
			<Launchers
				devices={person.devices}
				all="All their launchers and browsers are signed out."
				empty={<p className="text-fg-muted">No launcher is connected.</p>}
				disconnect={async (item) => {
					await read(
						item
							? devices[":item"].$delete({ param: { id, item } })
							: devices.$delete({ param: { id } }),
					);
					await reload();
				}}
			/>
			<SignIn
				person={person}
				passwords={passwords}
				providers={providers}
				onChanged={reload}
			/>
			<Profile
				key={`${person.username} ${person.displayName}`}
				person={person}
				onChanged={changed}
			/>
			{person.role === "member" && (
				<Access person={person} onChanged={reload} />
			)}
			<h2 className="type-label px-0.5 text-[13px] text-fg-subtle">Saves</h2>
			<BackupList
				source={saves}
				empty="No launcher of theirs has uploaded any."
				onChanged={changed}
			/>
		</>
	);
};
