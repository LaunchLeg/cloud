import { useState } from "react";
import { api, read, useAction, useLoaded } from "../lib/api.ts";
import { arrival } from "../lib/arrival.ts";
import { date } from "../lib/format.ts";
import { useErrorText } from "../lib/i18n.tsx";
import { useMe } from "../lib/session.tsx";
import { loadOffered, ProviderIcon } from "./providers.tsx";
import { Button, Card, Field, Problem, Row, Rows, Waiting } from "./ui.tsx";

const load = async () => {
	const [offered, mine] = await Promise.all([
		loadOffered(),
		read(api.me.methods.$get()),
	]);
	return { offered, mine };
};
type Mine = Awaited<ReturnType<typeof load>>["mine"];

const PasswordForm = ({
	mine,
	onDone,
	onClose,
}: {
	mine: Mine;
	onDone: () => Promise<void>;
	onClose: () => void;
}) => {
	const { me } = useMe();
	const [current, setCurrent] = useState("");
	const [password, setPassword] = useState("");
	const { busy, error, run } = useAction();
	const proof = mine.askCurrent ? { current } : {};
	const save = (work: () => Promise<unknown>) =>
		run(async () => {
			await work();
			await onDone();
			onClose();
		});
	return (
		<form
			className="flex max-w-sm flex-col gap-4 pt-2 text-fg"
			onSubmit={(event) => {
				event.preventDefault();
				save(() =>
					read(api.me.password.$put({ json: { ...proof, password } })),
				);
			}}
		>
			{/* For password managers, to know whose it is */}
			<input
				type="text"
				autoComplete="username"
				value={me.username}
				readOnly
				hidden
			/>
			{mine.askCurrent && (
				<Field
					label="Current password"
					hint="Forgot it? Sign out and in again another way, then change it within 10 minutes."
					type="password"
					autoComplete="current-password"
					value={current}
					onChange={(event) => setCurrent(event.target.value)}
					required
				/>
			)}
			<Field
				label="New password"
				hint="At least 10 characters. Other browsers are signed out."
				type="password"
				autoComplete="new-password"
				value={password}
				onChange={(event) => setPassword(event.target.value)}
				minLength={10}
				maxLength={200}
				required
			/>
			<Problem>{error}</Problem>
			<div className="flex flex-wrap gap-2">
				<Button type="submit" variant="primary" disabled={busy}>
					Save password
				</Button>
				<Button variant="ghost" onClick={onClose}>
					Cancel
				</Button>
				{mine.password && (
					<Button
						variant="ghost"
						disabled={busy || (mine.askCurrent && !current)}
						onClick={() =>
							save(() => read(api.me.password.$delete({ json: proof })))
						}
					>
						Remove password
					</Button>
				)}
			</div>
		</form>
	);
};

/** How someone signs in by themselves: a password, accounts elsewhere. */
export const SignInMethods = () => {
	const { data, error, reload } = useLoaded(load);
	const [editing, setEditing] = useState(false);
	const action = useAction();
	const errorText = useErrorText();
	if (!data)
		return (
			<Card title="Ways to sign in">
				<Waiting error={error} />
			</Card>
		);
	const { offered, mine } = data;
	const linked = new Map(mine.identities.map((one) => [one.provider, one]));
	if (!offered.passwords && !offered.providers.length) return null;
	return (
		<Card title="Ways to sign in">
			{!mine.password && !linked.size && (
				<p className="text-fg-muted">
					Add one, so that you can sign in on any computer without a link.
				</p>
			)}
			<Rows>
				{offered.passwords && (
					<Row
						title="Password"
						actions={
							!editing && (
								<Button onClick={() => setEditing(true)}>
									{mine.password ? "Change" : "Set a password"}
								</Button>
							)
						}
					>
						{editing ? (
							<PasswordForm
								mine={mine}
								onDone={reload}
								onClose={() => setEditing(false)}
							/>
						) : mine.password ? (
							"Set, together with your username"
						) : (
							"Not set"
						)}
					</Row>
				)}
				{offered.providers.map(({ id, name }) => {
					const account = linked.get(id);
					const param = { provider: id };
					return (
						<Row
							key={id}
							title={
								<span className="flex items-center gap-2">
									<ProviderIcon id={id} />
									{name}
								</span>
							}
							actions={
								<Button
									variant={account ? "ghost" : "secondary"}
									aria-label={`${account ? "Unlink" : "Link"} ${name}`}
									disabled={action.busy}
									onClick={() =>
										action.run(async () => {
											arrival.problem = undefined;
											if (account) {
												await read(
													api.me.identities[":provider"].$delete({ param }),
												);
												await reload();
												return;
											}
											const { url } = await read(
												api.me.identities[":provider"].$post({
													param,
													json: { to: "/account" },
												}),
											);
											window.location.href = url;
										})
									}
								>
									{account ? "Unlink" : "Link"}
								</Button>
							}
						>
							{account
								? `${account.name}, since ${date(account.createdAt)}`
								: "Not linked"}
						</Row>
					);
				})}
			</Rows>
			<Problem>
				{action.error ?? (arrival.problem && errorText(arrival.problem))}
			</Problem>
		</Card>
	);
};
