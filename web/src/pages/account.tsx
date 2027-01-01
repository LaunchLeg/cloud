import { useState } from "react";
import { NameFields } from "../components/nameFields.tsx";
import { SignInMethods } from "../components/signInMethods.tsx";
import {
	Button,
	Card,
	Confirm,
	Field,
	PageTitle,
	Problem,
} from "../components/ui.tsx";
import { api, read, useAction } from "../lib/api.ts";
import { useMe } from "../lib/session.tsx";
import { useSite } from "../lib/site.tsx";

export const AccountPage = () => {
	const { me, refresh } = useMe();
	const { inactiveMonths } = useSite();
	const [name, setName] = useState({
		username: me.username,
		displayName: me.displayName ?? "",
	});
	const [saved, setSaved] = useState(false);
	const saving = useAction();
	const leaving = useAction();
	const [asking, setAsking] = useState(false);
	const [typed, setTyped] = useState("");
	const deleting = useAction();
	return (
		<>
			<PageTitle
				actions={
					<Button
						className="lg:hidden"
						disabled={leaving.busy}
						onClick={() =>
							leaving.run(async () => {
								await read(api.logout.$post());
								await refresh();
							})
						}
					>
						Sign out
					</Button>
				}
			>
				Account
			</PageTitle>
			<Problem>{leaving.error}</Problem>
			<Card title="Profile">
				<form
					className="flex flex-col gap-4"
					onSubmit={(event) => {
						event.preventDefault();
						saving.run(async () => {
							await read(api.me.$patch({ json: name }));
							await refresh();
							setSaved(true);
						});
					}}
				>
					<NameFields
						name={name}
						onChange={(next) => {
							setSaved(false);
							setName(next);
						}}
					/>
					<Problem>{saving.error}</Problem>
					<div className="flex items-center gap-3">
						<Button type="submit" variant="primary" disabled={saving.busy}>
							Save
						</Button>
						<span role="status" className="text-fg-subtle">
							{saved && "Saved."}
						</span>
					</div>
				</form>
			</Card>
			<SignInMethods />
			{me.role !== "owner" && (
				<Card title="Delete account">
					<p className="text-fg-muted">
						Deletes your account here with all its save backups and data. What
						is on your computers stays.
					</p>
					{inactiveMonths && (
						<p className="text-fg-muted">
							This also happens by itself once nobody uses the account for{" "}
							{inactiveMonths} months, in a launcher or here.
						</p>
					)}
					<Button
						variant="danger"
						className="self-start"
						onClick={() => setAsking(true)}
					>
						Delete account
					</Button>
				</Card>
			)}
			{asking && (
				<Confirm
					title="Delete your account?"
					action="Delete for good"
					busy={deleting.busy}
					error={deleting.error}
					disabled={typed !== me.username}
					onClose={() => setAsking(false)}
					onConfirm={() =>
						deleting.run(async () => {
							await read(api.me.$delete({ json: { username: typed } }));
							await refresh();
						})
					}
				>
					<p>This can't be undone.</p>
					<Field
						label={`Type ${me.username} to confirm`}
						value={typed}
						onChange={(event) => setTyped(event.target.value)}
						autoComplete="off"
						autoCapitalize="none"
					/>
				</Confirm>
			)}
		</>
	);
};
