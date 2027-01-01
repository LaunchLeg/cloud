import { useState } from "react";
import { Link } from "wouter";
import { type Name, NameFields } from "../../components/nameFields.tsx";
import {
	GivenPasswordFields,
	generatePassword,
} from "../../components/passwordFields.tsx";
import {
	Button,
	Card,
	Choice,
	Field,
	LinkToCopy,
	PageTitle,
	Problem,
	Waiting,
} from "../../components/ui.tsx";
import { api, read, useAction, useLoaded } from "../../lib/api.ts";
import { bytes, inGb, mbOf } from "../../lib/format.ts";
import { useSite } from "../../lib/site.tsx";

const load = () => read(api.admin.settings.$get());
type Settings = Awaited<ReturnType<typeof load>>;

const SpaceField = ({
	value,
	onChange,
	standard,
}: {
	value: string;
	onChange: (value: string) => void;
	standard: number;
}) => (
	<Field
		label="Space in GB (optional)"
		hint={`Empty: the server's default, ${bytes(standard)}.`}
		type="number"
		min={0.1}
		step={0.1}
		placeholder={inGb(standard)}
		value={value}
		onChange={(event) => onChange(event.target.value)}
	/>
);

/** What is sent to the new person, ready to paste into a chat. */
const messageOf = (
	server: string,
	origin: string,
	username: string,
	secret: string,
) =>
	[
		`Your ${server} account is ready.`,
		`Address: ${origin}`,
		`Username: ${username}`,
		secret,
		"In the launcher, open Settings, find Cloud, enter the address and choose Connect. Then sign in in the browser.",
	].join("\n");

interface Made {
	id: string;
	username: string;
	message: string;
	hint: string;
}

const CreateAccount = ({
	settings: { origin, passwords, limits },
	onMade,
}: {
	settings: Settings;
	onMade: (made: Made) => void;
}) => {
	const server = useSite().name;
	const [name, setName] = useState<Name>({ username: "", displayName: "" });
	const [quota, setQuota] = useState("");
	const [way, setWay] = useState(passwords ? "password" : "link");
	const [given, setGiven] = useState(() => ({
		password: generatePassword(),
		temporary: true,
	}));
	const { busy, error, run } = useAction();
	return (
		<form
			className="flex flex-col gap-5"
			onSubmit={(event) => {
				event.preventDefault();
				run(async () => {
					const { id, username, url } = await read(
						api.admin.users.$post({
							json: {
								...name,
								quotaMb: mbOf(quota),
								given: way === "password" ? given : undefined,
							},
						}),
					);
					onMade({
						id,
						username,
						message: messageOf(
							server,
							origin,
							username,
							url
								? `Sign in here first, once, within a day: ${url}`
								: `${given.temporary ? "Temporary password" : "Password"}: ${given.password}`,
						),
						hint: "Send it only to them. It isn't shown again.",
					});
				});
			}}
		>
			<NameFields name={name} onChange={setName} />
			<SpaceField value={quota} onChange={setQuota} standard={limits.quota} />
			{passwords ? (
				<Choice
					label="How they sign in the first time"
					value={way}
					onChange={setWay}
					options={[
						{
							value: "password",
							title: "With a password",
							text: "You give it to them with their username.",
						},
						{
							value: "link",
							title: "With a sign-in link",
							text: "Works once, within a day. They can set a password after.",
						},
					]}
				/>
			) : (
				<p className="text-fg-muted">
					You get a sign-in link for them. To give a password instead, turn
					passwords on with PASSWORDS=true in the server's .env file.
				</p>
			)}
			{way === "password" && (
				<GivenPasswordFields value={given} onChange={setGiven} />
			)}
			<Problem>{error}</Problem>
			<Button
				type="submit"
				variant="primary"
				className="self-start"
				disabled={busy}
			>
				Create account
			</Button>
		</form>
	);
};

const DAYS = [
	{ value: "1", title: "1 day" },
	{ value: "7", title: "7 days" },
	{ value: "30", title: "30 days" },
];

const Invite = ({ settings: { limits } }: { settings: Settings }) => {
	const [note, setNote] = useState("");
	const [quota, setQuota] = useState("");
	const [days, setDays] = useState("7");
	const [made, setMade] = useState<{ url: string; days: string }>();
	const { busy, error, run } = useAction();
	return (
		<form
			className="flex flex-col gap-5"
			onSubmit={(event) => {
				event.preventDefault();
				run(async () => {
					const { url } = await read(
						api.admin.invites.$post({
							json: {
								note,
								quotaMb: mbOf(quota),
								days: Number(days) as 1 | 7 | 30,
							},
						}),
					);
					setMade({ url, days });
					setNote("");
				});
			}}
		>
			<Field
				label="Who is it for? (optional)"
				hint="Only you see it, to tell open invitations apart."
				value={note}
				onChange={(event) => setNote(event.target.value)}
				maxLength={80}
			/>
			<SpaceField value={quota} onChange={setQuota} standard={limits.quota} />
			<Choice
				label="The link works for"
				value={days}
				onChange={setDays}
				options={DAYS}
			/>
			<Problem>{error}</Problem>
			<Button
				type="submit"
				variant="primary"
				className="self-start"
				disabled={busy}
			>
				Create link
			</Button>
			{made && (
				<LinkToCopy
					key={made.url}
					url={made.url}
					hint={`Makes one account, within ${made.days === "1" ? "a day" : `${made.days} days`}. It isn't shown again.`}
				/>
			)}
		</form>
	);
};

export const AddPersonPage = () => {
	const { data: settings, error } = useLoaded(load);
	const [how, setHow] = useState("create");
	const [made, setMade] = useState<Made>();
	return (
		<>
			<PageTitle back={{ to: "/admin/people", label: "People" }}>
				Add someone
			</PageTitle>
			{!settings ? (
				<Waiting error={error} />
			) : made ? (
				<Card title={`@${made.username} has an account`}>
					<p className="text-fg-muted">Send them this:</p>
					<LinkToCopy url={made.message} hint={made.hint} />
					<div className="flex flex-wrap items-center gap-4">
						<Button onClick={() => setMade(undefined)}>Add another</Button>
						<Link
							to={`/admin/people/${made.id}`}
							className="text-highlight hover:underline"
						>
							Open @{made.username}
						</Link>
					</div>
				</Card>
			) : (
				<Card>
					<Choice
						label="How"
						value={how}
						onChange={setHow}
						options={[
							{
								value: "create",
								title: "Create their account",
								text: "You choose the username and how they sign in.",
							},
							{
								value: "invite",
								title: "Send an invitation",
								text: "They choose their own username and password.",
							},
						]}
					/>
					{how === "create" ? (
						<CreateAccount settings={settings} onMade={setMade} />
					) : (
						<Invite settings={settings} />
					)}
				</Card>
			)}
		</>
	);
};
