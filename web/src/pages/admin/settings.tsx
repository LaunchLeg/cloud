import { type ReactNode, useState } from "react";
import {
	Button,
	Card,
	Choice,
	Field,
	PageTitle,
	Problem,
	Row,
	Rows,
	Waiting,
} from "../../components/ui.tsx";
import { api, read, useAction, useLoaded } from "../../lib/api.ts";
import { inGb, inMb, mbOf } from "../../lib/format.ts";
import { useMe } from "../../lib/session.tsx";
import { useSite } from "../../lib/site.tsx";

const load = () => read(api.admin.settings.$get());
type Settings = Awaited<ReturnType<typeof load>>;

const Limits = ({
	settings: { own, defaults },
	onSaved,
}: {
	settings: Settings;
	onSaved: () => Promise<unknown>;
}) => {
	const [quota, setQuota] = useState(inGb(own.quota));
	const [largest, setLargest] = useState(inMb(own.maxBackup));
	const [keep, setKeep] = useState(own.keep ? String(own.keep) : "");
	const [total, setTotal] = useState(inGb(own.total));
	const [accounts, setAccounts] = useState(
		own.accounts ? String(own.accounts) : "",
	);
	const [saved, setSaved] = useState(false);
	const { busy, error, run } = useAction();
	const edit = (set: (value: string) => void) => (value: string) => {
		setSaved(false);
		set(value);
	};
	return (
		<Card title="Limits">
			<form
				className="flex flex-col gap-4"
				onSubmit={(event) => {
					event.preventDefault();
					run(async () => {
						await read(
							api.admin.settings.$put({
								json: {
									quotaMb: mbOf(quota),
									maxBackupMb: largest ? Number(largest) : null,
									keep: keep ? Number(keep) : null,
									totalMb: mbOf(total),
									accounts: accounts ? Number(accounts) : null,
								},
							}),
						);
						await onSaved();
						setSaved(true);
					});
				}}
			>
				<p className="text-fg-muted">
					They count from the next backup or account on. An empty field is the
					server's default, shown in grey.
				</p>
				<div className="grid gap-4 sm:grid-cols-2">
					<Field
						label="Space per person, GB"
						hint="Unless they have a limit of their own."
						type="number"
						min={0.1}
						step={0.1}
						placeholder={inGb(defaults.quota)}
						value={quota}
						onChange={(event) => edit(setQuota)(event.target.value)}
					/>
					<Field
						label="Space for everyone, GB"
						hint="All saves together. Nobody can back up once it is full."
						type="number"
						min={0.1}
						step={0.1}
						placeholder={inGb(defaults.total) || "No limit"}
						value={total}
						onChange={(event) => edit(setTotal)(event.target.value)}
					/>
					<Field
						label="Largest backup, MB"
						hint="5000 at most."
						type="number"
						min={1}
						max={5000}
						step={1}
						placeholder={inMb(defaults.maxBackup)}
						value={largest}
						onChange={(event) => edit(setLargest)(event.target.value)}
					/>
					<Field
						label="Backups kept"
						hint="Of each version of a game. Locked ones don't count."
						type="number"
						min={1}
						max={1000}
						step={1}
						placeholder={String(defaults.keep)}
						value={keep}
						onChange={(event) => edit(setKeep)(event.target.value)}
					/>
					<Field
						label="Accounts"
						hint="Once there are this many, only you can add people."
						type="number"
						min={1}
						max={1000000}
						step={1}
						placeholder={
							defaults.accounts ? String(defaults.accounts) : "No limit"
						}
						value={accounts}
						onChange={(event) => edit(setAccounts)(event.target.value)}
					/>
				</div>
				<Problem>{error}</Problem>
				<div className="flex items-center gap-3">
					<Button type="submit" variant="primary" disabled={busy}>
						Save
					</Button>
					<span role="status" className="text-fg-subtle">
						{saved && "Saved."}
					</span>
				</div>
			</form>
		</Card>
	);
};

const Registration = ({
	settings: { registration, providers },
	onSaved,
}: {
	settings: Settings;
	onSaved: () => Promise<unknown>;
}) => {
	const { busy, error, run } = useAction();
	return (
		<Card title="New accounts">
			<fieldset disabled={busy}>
				<Choice
					label="Who can make an account"
					value={registration}
					onChange={(value) =>
						run(async () => {
							await read(
								api.admin.settings.registration.$put({
									json: { registration: value === "open" ? "open" : "invite" },
								}),
							);
							await onSaved();
						})
					}
					options={[
						{
							value: "invite",
							title: "Only people you invite",
							text: "You add them, or send them an invitation.",
						},
						{
							value: "open",
							title: "Anyone",
							text: providers.length
								? "They sign in with an account elsewhere and choose a username. Invitations still work."
								: "Needs a way to sign in with an account elsewhere, set in the server's .env file.",
						},
					]}
				/>
			</fieldset>
			<Problem>{error}</Problem>
		</Card>
	);
};

const Fixed = ({ title, children }: { title: string; children: ReactNode }) => (
	<Row title={title}>{children}</Row>
);

export const SettingsPage = () => {
	const { inactiveMonths } = useSite();
	const { refresh } = useMe();
	const { data, error, reload } = useLoaded(load);
	return (
		<>
			<PageTitle>Server settings</PageTitle>
			{!data ? (
				<Waiting error={error} />
			) : (
				<>
					<Limits
						settings={data}
						onSaved={() => Promise.all([reload(), refresh()])}
					/>
					<Registration settings={data} onSaved={reload} />
					<Card title="Set on the server">
						<p className="text-fg-muted">
							These have secrets or need a restart, so they are only changed in
							the server's .env file.
						</p>
						<Rows>
							<Fixed title="Address">{data.origin}</Fixed>
							<Fixed title="Files">
								{data.storage === "s3" ? "An S3 bucket" : "The server's disk"}
							</Fixed>
							<Fixed title="Passwords">{data.passwords ? "On" : "Off"}</Fixed>
							<Fixed title="Accounts elsewhere">
								{data.providers.map(({ name }) => name).join(", ") || "None"}
							</Fixed>
							<Fixed title="Unused accounts">
								{inactiveMonths
									? `Deleted after ${inactiveMonths} months`
									: "Kept"}
							</Fixed>
						</Rows>
					</Card>
				</>
			)}
		</>
	);
};
